const http = require("http");
const fs = require("fs");
const path = require("path");
const os = require("os");
const crypto = require("crypto");
const zlib = require("zlib");

const DEFAULT_PORT = Number(process.env.PORT) || 8080;
const DEFAULT_HOST = process.env.HOST || "0.0.0.0";
const ROOT = __dirname;
const WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";

const MIME = {
    ".html": "text/html; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".ico": "image/x-icon",
    ".svg": "image/svg+xml"
};

const COMPRESSIBLE_EXT = new Set([".html", ".js", ".json", ".css", ".svg"]);
const BLOCKED_PREFIXES = ["/tests/", "/scripts/", "/server.js", "/package.json", "/dockerfile"];

// ====== 零依赖原生 RFC 6455 WebSocket 编解码（支持半包/粘包、126/127 三档长度、客户端掩码解包、Ping/Pong/Close） ======
function encodeWsFrame(payload, opcode) {
    opcode = opcode !== undefined ? opcode : 0x1; // 默认文本帧
    const buf = Buffer.isBuffer(payload) ? payload : Buffer.from(String(payload), "utf8");
    const len = buf.length;
    let header;
    if (len < 126) {
        header = Buffer.alloc(2);
        header[0] = 0x80 | (opcode & 0x0f);
        header[1] = len; // 服务端下行严格 MASK = 0
    } else if (len < 65536) {
        header = Buffer.alloc(4);
        header[0] = 0x80 | (opcode & 0x0f);
        header[1] = 126;
        header.writeUInt16BE(len, 2);
    } else {
        header = Buffer.alloc(10);
        header[0] = 0x80 | (opcode & 0x0f);
        header[1] = 127;
        header.writeUInt32BE(Math.floor(len / 4294967296), 2);
        header.writeUInt32BE(len >>> 0, 6);
    }
    return Buffer.concat([header, buf]);
}

function parseWsFrames(rxBuffer) {
    const frames = [];
    let offset = 0;
    while (rxBuffer.length - offset >= 2) {
        const b0 = rxBuffer[offset];
        const b1 = rxBuffer[offset + 1];
        const opcode = b0 & 0x0f;
        const masked = (b1 & 0x80) !== 0;
        let payloadLen = b1 & 0x7f;
        let headerLen = 2;

        if (payloadLen === 126) {
            if (rxBuffer.length - offset < 4) break;
            payloadLen = rxBuffer.readUInt16BE(offset + 2);
            headerLen = 4;
        } else if (payloadLen === 127) {
            if (rxBuffer.length - offset < 10) break;
            payloadLen = rxBuffer.readUInt32BE(offset + 2) * 4294967296 + rxBuffer.readUInt32BE(offset + 6);
            headerLen = 10;
        }

        const maskLen = masked ? 4 : 0;
        const totalLen = headerLen + maskLen + payloadLen;
        if (rxBuffer.length - offset < totalLen) break; // 半包：等待下次 TCP 分片到达

        const dataStart = offset + headerLen + maskLen;
        const payload = Buffer.allocUnsafe(payloadLen);
        if (masked) {
            const maskOff = offset + headerLen;
            for (let i = 0; i < payloadLen; i++) {
                payload[i] = rxBuffer[dataStart + i] ^ rxBuffer[maskOff + (i & 3)];
            }
        } else {
            rxBuffer.copy(payload, 0, dataStart, dataStart + payloadLen);
        }

        frames.push({ opcode, payload });
        offset += totalLen;
    }
    return { frames, remaining: offset > 0 ? rxBuffer.subarray(offset) : rxBuffer };
}

function createGameServer() {
    const rooms = new Map(); // roomCode -> { code, host, guest, hostToken, guestToken, createdAt, cleanupTimer }
    const clients = new Set();

    function makeRoomCode() {
        for (let i = 0; i < 100; i++) {
            const code = String(Math.floor(1000 + Math.random() * 9000));
            if (!rooms.has(code)) return code;
        }
        return String(Math.floor(10000 + Math.random() * 89999));
    }

    function makeToken() {
        return crypto.randomBytes(8).toString("hex");
    }

    function sendJson(client, obj) {
        if (!client || client.closed || !client.socket || client.socket.destroyed) return false;
        try {
            client.socket.write(encodeWsFrame(JSON.stringify(obj), 0x1));
            return true;
        } catch (e) {
            return false;
        }
    }

    function sendRawText(client, str) {
        if (!client || client.closed || !client.socket || client.socket.destroyed) return false;
        try {
            client.socket.write(encodeWsFrame(str, 0x1));
            return true;
        } catch (e) {
            return false;
        }
    }

    function handleClientMessage(client, text) {
        let msg;
        try {
            msg = JSON.parse(text);
        } catch (e) {
            return;
        }

        // 紧凑数组协议包（游戏同步包 [1..7]）：按角色极速零拷贝转发给同房对手
        if (Array.isArray(msg)) {
            const room = client.roomCode ? rooms.get(client.roomCode) : null;
            if (!room) return;
            const peer = client.role === "host" ? room.guest : room.host;
            if (peer && !peer.closed) sendRawText(peer, text);
            return;
        }

        if (!msg || typeof msg !== "object") return;

        if (msg.type === "CREATE_ROOM") {
            const code = makeRoomCode();
            const token = makeToken();
            const room = {
                code,
                host: client,
                guest: null,
                hostToken: token,
                guestToken: makeToken(),
                friendlyFire: !!msg.friendlyFire,
                pvpMode: !!msg.pvpMode,
                hostChassis: msg.chassisId || "standard",
                guestChassis: "standard",
                createdAt: Date.now(),
                cleanupTimer: null
            };
            rooms.set(code, room);
            client.roomCode = code;
            client.role = "host";
            client.token = token;
            sendJson(client, {
                type: "ROOM_CREATED",
                roomCode: code,
                sessionToken: token,
                role: "host",
                friendlyFire: room.friendlyFire,
                pvpMode: room.pvpMode
            });
            return;
        }

        if (msg.type === "JOIN_ROOM") {
            const code = String(msg.roomCode || "").trim();
            const room = rooms.get(code);
            if (!room) {
                sendJson(client, { type: "ROOM_ERROR", message: "房间号不存在：" + code });
                return;
            }
            // 支持客机凭 sessionToken 断线重连！
            const isReconnect = !!(msg.sessionToken && msg.sessionToken === room.guestToken);
            if (room.guest && !room.guest.closed && !isReconnect) {
                sendJson(client, { type: "ROOM_ERROR", message: "房间已满（2/2）" });
                return;
            }
            if (room.cleanupTimer) {
                clearTimeout(room.cleanupTimer);
                room.cleanupTimer = null;
            }
            room.guest = client;
            room.guestChassis = msg.chassisId || room.guestChassis || "standard";
            client.roomCode = code;
            client.role = "guest";
            client.token = room.guestToken;

            sendJson(client, {
                type: "ROOM_JOINED",
                roomCode: code,
                sessionToken: room.guestToken,
                role: "guest",
                reconnected: isReconnect,
                friendlyFire: room.friendlyFire,
                pvpMode: room.pvpMode,
                hostChassis: room.hostChassis
            });
            if (room.host && !room.host.closed) {
                sendJson(room.host, {
                    type: isReconnect ? "GUEST_RECONNECTED" : "GUEST_JOINED",
                    roomCode: code,
                    guestChassis: room.guestChassis
                });
            }
            return;
        }

        if (msg.type === "START_MATCH") {
            const room = client.roomCode ? rooms.get(client.roomCode) : null;
            if (!room || client.role !== "host") return;
            room.friendlyFire = !!msg.friendlyFire;
            room.pvpMode = !!msg.pvpMode;
            const payload = {
                type: "MATCH_STARTED",
                roomCode: room.code,
                seed: msg.seed,
                friendlyFire: room.friendlyFire,
                pvpMode: room.pvpMode,
                hostChassis: room.hostChassis,
                guestChassis: room.guestChassis
            };
            sendJson(room.host, payload);
            if (room.guest && !room.guest.closed) sendJson(room.guest, payload);
            return;
        }

        if (msg.type === "PING") {
            sendJson(client, { type: "PONG", t: msg.t || Date.now() });
            return;
        }

        // WebRTC P2P 信令透传（Offer / Answer / ICE 候选）
        if (msg.type === "RTC_SIGNAL") {
            const room = client.roomCode ? rooms.get(client.roomCode) : null;
            if (!room) return;
            const peer = client.role === "host" ? room.guest : room.host;
            if (peer && !peer.closed) sendJson(peer, msg);
            return;
        }
    }

    function cleanupClient(client) {
        if (client.closed) return;
        client.closed = true;
        clients.delete(client);
        const room = client.roomCode ? rooms.get(client.roomCode) : null;
        if (!room) return;
        const peer = client.role === "host" ? room.guest : room.host;
        if (peer && !peer.closed) {
            sendJson(peer, { type: "PEER_DISCONNECTED", role: client.role });
        }
        // 45 秒重连宽限窗口，若双方都离线则立即清理房间
        const hostDead = !room.host || room.host.closed;
        const guestDead = !room.guest || room.guest.closed;
        if (hostDead && guestDead) {
            rooms.delete(room.code);
        } else if (client.role === "guest") {
            room.cleanupTimer = setTimeout(() => {
                if (room.guest && room.guest.closed && (!room.host || room.host.closed)) {
                    rooms.delete(room.code);
                }
            }, 45000);
            if (room.cleanupTimer.unref) room.cleanupTimer.unref();
        }
    }

    const server = http.createServer((req, res) => {
        const cleanUrl = decodeURIComponent((req.url || "/").split("?")[0]);

        // 云平台健康检查探针（适配 Render / Hugging Face Spaces / Koyeb / 负载均衡）
        if (cleanUrl === "/healthz") {
            res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
            res.end(JSON.stringify({ ok: true, rooms: rooms.size }));
            return;
        }

        const lowerUrl = cleanUrl.toLowerCase();
        if (
            cleanUrl.split("/").some(seg => seg.startsWith(".") && seg.length > 1) ||
            BLOCKED_PREFIXES.some(p => lowerUrl === p || lowerUrl.startsWith(p))
        ) {
            res.writeHead(403);
            res.end("Forbidden");
            return;
        }

        const relPath = cleanUrl === "/" ? "index.html" : cleanUrl.replace(/^\/+/, "");
        const filePath = path.resolve(ROOT, relPath);
        if (filePath !== ROOT && !filePath.startsWith(ROOT + path.sep)) {
            res.writeHead(403);
            res.end("Forbidden");
            return;
        }

        fs.readFile(filePath, (err, data) => {
            if (err) {
                res.writeHead(404);
                res.end("Not Found: " + cleanUrl);
                return;
            }
            const ext = path.extname(filePath).toLowerCase();
            // 引擎底层文件开启 7 天强缓存加速手机加载；业务代码与入口使用 no-cache 保障热更新
            const isEngine = relPath.replace(/\\/g, "/").startsWith("frameworks/");
            const headers = {
                "Content-Type": MIME[ext] || "application/octet-stream",
                "Cache-Control": isEngine ? "public, max-age=604800" : "no-cache",
                "Vary": "Accept-Encoding"
            };

            const acceptEnc = String(req.headers["accept-encoding"] || "");
            if (COMPRESSIBLE_EXT.has(ext) && data.length > 512 && acceptEnc.includes("gzip")) {
                zlib.gzip(data, (gErr, zipped) => {
                    if (!gErr && zipped.length < data.length) {
                        headers["Content-Encoding"] = "gzip";
                        res.writeHead(200, headers);
                        res.end(zipped);
                    } else {
                        res.writeHead(200, headers);
                        res.end(data);
                    }
                });
                return;
            }

            res.writeHead(200, headers);
            res.end(data);
        });
    });

    // 原生 RFC 6455 HTTP Upgrade 握手
    server.on("upgrade", (req, socket) => {
        const key = req.headers["sec-websocket-key"];
        if (!key || String(req.headers.upgrade || "").toLowerCase() !== "websocket") {
            socket.write("HTTP/1.1 400 Bad Request\r\n\r\n");
            socket.destroy();
            return;
        }
        const accept = crypto.createHash("sha1").update(key + WS_GUID).digest("base64");
        socket.write(
            "HTTP/1.1 101 Switching Protocols\r\n" +
            "Upgrade: websocket\r\n" +
            "Connection: Upgrade\r\n" +
            "Sec-WebSocket-Accept: " + accept + "\r\n\r\n"
        );
        socket.setNoDelay(true);

        const client = {
            socket,
            rxBuffer: Buffer.alloc(0),
            roomCode: null,
            role: null,
            token: null,
            lastPong: Date.now(),
            closed: false
        };
        clients.add(client);

        socket.on("data", (chunk) => {
            client.rxBuffer = Buffer.concat([client.rxBuffer, chunk]);
            const parsed = parseWsFrames(client.rxBuffer);
            client.rxBuffer = Buffer.from(parsed.remaining);
            for (const f of parsed.frames) {
                if (f.opcode === 0x8) { // Close
                    try { socket.write(encodeWsFrame(Buffer.alloc(0), 0x8)); } catch (e) {}
                    socket.end();
                    cleanupClient(client);
                    return;
                } else if (f.opcode === 0x9) { // Ping -> 回复 Pong
                    try { socket.write(encodeWsFrame(f.payload, 0xA)); } catch (e) {}
                } else if (f.opcode === 0xA) { // Pong
                    client.lastPong = Date.now();
                } else if (f.opcode === 0x1) { // Text
                    handleClientMessage(client, f.payload.toString("utf8"));
                }
            }
        });

        socket.on("close", () => cleanupClient(client));
        socket.on("error", () => cleanupClient(client));
    });

    // 10 秒心跳保活
    const heartbeat = setInterval(() => {
        for (const c of clients) {
            if (c.closed || c.socket.destroyed) continue;
            try { c.socket.write(encodeWsFrame("hb", 0x9)); } catch (e) {}
        }
    }, 10000);
    if (heartbeat.unref) heartbeat.unref();

    server.on("close", () => clearInterval(heartbeat));
    server.rooms = rooms;
    return server;
}

if (require.main === module) {
    const server = createGameServer();
    server.listen(DEFAULT_PORT, DEFAULT_HOST, () => {
        console.log("========================================");
        console.log(" Pixel Tank Roguelike (Cocos2d-JS + WS) 已启动");
        console.log(" 监听端口: " + DEFAULT_HOST + ":" + DEFAULT_PORT);
        console.log(" 电脑访问: http://localhost:" + DEFAULT_PORT);
        const nets = os.networkInterfaces();
        const skipPattern = /vmware|vmnet|vethernet|wsl|hyper-v|meta|clash|mihomo|tun|tap|virtual|docker|loopback|tailscale|zerotier/i;
        const realList = [];
        const fallbackList = [];
        for (const name of Object.keys(nets)) {
            for (const net of nets[name]) {
                if (net.family === "IPv4" && !net.internal) {
                    const entry = { name, ip: net.address };
                    if (skipPattern.test(name) || net.address.startsWith("198.18.")) {
                        fallbackList.push(entry);
                    } else {
                        realList.push(entry);
                    }
                }
            }
        }
        const list = realList.length ? realList : fallbackList;
        for (const item of list) {
            console.log(" 手机局域网访问 [" + item.name + "]: http://" + item.ip + ":" + DEFAULT_PORT);
        }
        console.log(" 健康检查: http://localhost:" + DEFAULT_PORT + "/healthz");
        console.log(" 原生 RFC 6455 WebSocket 联机房间服已就绪");
        console.log("========================================");
    });
}

module.exports = { createGameServer, encodeWsFrame, parseWsFrames };
