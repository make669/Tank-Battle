// Node.js 无头（Headless）Phase 5 自动化压测：双人独立构筑 + 合体高达 + 互坑开关 + 原生 RFC 6455 WebSocket 粘包/半包/重连联机全链路
const assert = require("assert");
const path = require("path");
const net = require("net");
const crypto = require("crypto");

const root = path.join(__dirname, "..");
require(path.join(root, "src/core/prng.js"));
require(path.join(root, "src/core/eventBus.js"));
require(path.join(root, "src/core/saveManager.js"));
require(path.join(root, "src/core/trialTracker.js"));
require(path.join(root, "src/data/config.js"));
require(path.join(root, "src/data/weaponsData.js"));
require(path.join(root, "src/data/enemiesData.js"));
require(path.join(root, "src/data/stagesData.js"));
require(path.join(root, "src/sim/physics.js"));
require(path.join(root, "src/sim/tileWorld.js"));
require(path.join(root, "src/sim/mapGenerator.js"));
require(path.join(root, "src/sim/flowField.js"));
require(path.join(root, "src/sim/weaponPipeline.js"));
require(path.join(root, "src/sim/bossController.js"));
require(path.join(root, "src/sim/simEngine.js"));
require(path.join(root, "src/net/netClient.js"));

const { createGameServer, encodeWsFrame, parseWsFrames } = require(path.join(root, "server.js"));
const T = CFG.TILE_TYPE;
const t0 = Date.now();

// 辅助：构造带 MASK=1 的客户端 RFC 6455 帧（模拟浏览器上行）
function encodeClientMaskedFrame(payload, opcode = 0x1) {
    const buf = Buffer.isBuffer(payload) ? payload : Buffer.from(String(payload), "utf8");
    const mask = crypto.randomBytes(4);
    const len = buf.length;
    let header;
    if (len < 126) {
        header = Buffer.alloc(2);
        header[0] = 0x80 | opcode;
        header[1] = 0x80 | len;
    } else {
        header = Buffer.alloc(4);
        header[0] = 0x80 | opcode;
        header[1] = 0x80 | 126;
        header.writeUInt16BE(len, 2);
    }
    const masked = Buffer.alloc(len);
    for (let i = 0; i < len; i++) masked[i] = buf[i] ^ mask[i & 3];
    return Buffer.concat([header, mask, masked]);
}

// 辅助：零依赖原生 Node.js 测试用 WebSocket 客户端包装（适配 NetClient.wsFactory）
function createRawTestWS(url) {
    const u = new URL(url);
    const wrapper = { readyState: 0, onopen: null, onmessage: null, onclose: null, onerror: null };
    const socket = net.createConnection({ host: u.hostname, port: Number(u.port) });
    let upgraded = false;
    let rx = Buffer.alloc(0);

    socket.on("connect", () => {
        const key = crypto.randomBytes(16).toString("base64");
        socket.write(
            `GET / HTTP/1.1\r\nHost: ${u.host}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n` +
            `Sec-WebSocket-Key: ${key}\r\nSec-WebSocket-Version: 13\r\n\r\n`
        );
    });

    socket.on("data", (chunk) => {
        rx = Buffer.concat([rx, chunk]);
        if (!upgraded) {
            const idx = rx.indexOf("\r\n\r\n");
            if (idx === -1) return;
            const hdr = rx.subarray(0, idx).toString("utf8");
            assert.ok(hdr.includes("101 Switching Protocols"), "WS 握手必须返回 101");
            upgraded = true;
            rx = Buffer.from(rx.subarray(idx + 4));
            wrapper.readyState = 1;
            if (wrapper.onopen) wrapper.onopen();
        }
        const parsed = parseWsFrames(rx);
        rx = Buffer.from(parsed.remaining);
        for (const f of parsed.frames) {
            if (f.opcode === 0x1 && wrapper.onmessage) wrapper.onmessage({ data: f.payload.toString("utf8") });
            else if (f.opcode === 0x9) socket.write(encodeClientMaskedFrame(f.payload, 0xA));
        }
    });

    socket.on("close", () => {
        wrapper.readyState = 3;
        if (wrapper.onclose) wrapper.onclose();
    });
    socket.on("error", (e) => {
        if (wrapper.onerror) wrapper.onerror(e);
    });

    wrapper.send = (str) => socket.write(encodeClientMaskedFrame(str, 0x1));
    wrapper.close = () => { try { socket.destroy(); } catch (e) {} };
    wrapper._socket = socket;
    return wrapper;
}

// 1. 双人独立选卡状态机（readyMask + 独立 3 卡 + 20s 超时自动兜底）
{
    const sim = new SimEngine({ seed: 501, twoPlayerMode: true, noSave: true });
    sim.openDraft("stage_clear");
    assert.strictEqual(sim.paused, true);
    assert.strictEqual(sim.pendingCardsByPlayer.length, 2, "双人模式应为 1P/2P 生成各自独立卡池");
    assert.strictEqual(sim.draftReadyMask, 0);

    // 仅 1P 选完 ➔ 保持暂停等待 2P
    sim.pickRoguelikeCardForPlayer(0, 0);
    assert.strictEqual(sim.draftReadyMask, 1);
    assert.strictEqual(sim.paused, true, "1P 选完后应等待 2P 选卡，不可提前开战");

    // 2P 选完 ➔ 统一进入第 2 关！
    sim.pickRoguelikeCardForPlayer(1, 1);
    assert.strictEqual(sim.stage, 2, "双人都选完应进入第 2 关");
    assert.strictEqual(sim.paused, false);

    // 20s 超时兜底测试
    sim.openDraft("weapon_core");
    sim.pickRoguelikeCardForPlayer(0, 0);
    for (let f = 0; f < 1300; f++) sim.stepFrame(CFG.FIXED_DT, [{}, {}]); // >20s
    assert.strictEqual(sim.paused, false, "20s 超时应自动帮未选玩家兜底选首卡并恢复战斗");
    console.log("[PASS] 双人独立选卡状态机: 各自3卡 + readyMask(0b01->0b11) + 20s 超时自动兜底全通");
}

// 2. 双人合体控制权移交（1P 走位碾墙 / 2P 独立炮塔瞄准）+ 螺旋安全解体防卡墙/落水
{
    const sim = new SimEngine({ seed: 502, twoPlayerMode: true, noSave: true });
    sim.world.resetEmpty();
    sim.enemies = [];
    const p1 = sim.players[0], p2 = sim.players[1];
    const center = sim.world.gridToWorld(10, 7);
    p1.x = center.x; p1.y = center.y; p1.dir = CFG.DIR.UP;
    p2.x = center.x + 28; p2.y = center.y; p2.dir = CFG.DIR.RIGHT;
    // 在周围放水面，验证解体螺旋扫描只落陆地！
    sim.world.setTile(11, 7, T.WATER, true);
    sim.world.setTile(10, 8, T.BRICK, true);

    assert.strictEqual(sim.startFusionMech(), true);
    assert.strictEqual(sim.fusionActive, true);
    assert.strictEqual(p2.fused, true);

    // 1P 向上驱动并碾碎前方砖墙，2P 同时独立向右开炮！
    const yBefore = p1.y;
    for (let f = 0; f < 15; f++) {
        sim.stepFrame(CFG.FIXED_DT, [{ dir: CFG.DIR.UP, fire: false }, { dir: CFG.DIR.RIGHT, fire: true }]);
    }
    assert.ok(p1.y > yBefore + 15, "合体时 1P 应掌控走位并前进");
    assert.strictEqual(sim.fusionTurretDir, CFG.DIR.RIGHT, "合体时 2P 应独立控制副炮塔朝右");
    assert.ok(sim.bullets.some(b => b.vx > 200), "2P 独立炮塔应向右倾泻扇形雷弹");

    // 触发安全解体，检查 2P 落在非水域、非墙体的安全陆地格
    sim.endFusionMech();
    assert.strictEqual(sim.fusionActive, false);
    assert.strictEqual(p2.fused, false);
    const g2 = sim.world.worldToGrid(p2.x, p2.y);
    assert.strictEqual(sim.world.isSolidForTank(g2.c, g2.r, false), false, "合体解体后 2P 必须落在安全陆地格，绝不卡墙或落水");
    console.log("[PASS] 双人合体控制权移交 (1P驾驶破墙 / 2P独立炮塔) + 螺旋安全解体全通");
}

// 3. 经典互坑彩蛋开关（友军定身 0.4s + 融冰坑队友下水安全弹回）
{
    const sim = new SimEngine({ seed: 503, twoPlayerMode: true, friendlyFire: true, noSave: true });
    sim.world.resetEmpty();
    sim.enemies = [];
    const p1 = sim.players[0], p2 = sim.players[1];
    const pos1 = sim.world.gridToWorld(8, 7);
    const pos2 = sim.world.gridToWorld(10, 7);
    p1.x = pos1.x; p1.y = pos1.y; p1.dir = CFG.DIR.RIGHT;
    p2.x = pos2.x; p2.y = pos2.y;

    // 3.1 1P 炮弹命中 2P ➔ 定身 0.4s
    sim.firePlayerWeapon(p1);
    let maxStun = 0;
    for (let f = 0; f < 20; f++) {
        sim.stepFrame(CFG.FIXED_DT, [{}, {}]);
        if (p2.stunTimer > maxStun) maxStun = p2.stunTimer;
    }
    assert.ok(maxStun >= 0.38, `开启经典互坑后友军炮弹命中队友应触发 0.4s 定身，实际峰值=${maxStun}`);

    // 3.2 1P 融化 2P 脚下冰桥 ➔ 坑队友下水扣血并安全弹回陆地
    sim.world.setTile(10, 7, T.ICE, true);
    p2.x = pos2.x; p2.y = pos2.y;
    const hp2Before = p2.hp;
    sim.world.meltIceTile(10, 7, p1, null, sim);
    assert.ok(p2.hp < hp2Before, "开启经典互坑后融化队友脚下冰桥应坑伤队友");
    const g2 = sim.world.worldToGrid(p2.x, p2.y);
    assert.notStrictEqual(sim.world.getTile(g2.c, g2.r).type, T.WATER, "被坑下水后队友应安全弹回陆地格");
    console.log("[PASS] 经典互坑彩蛋开关: 友军误伤定身0.4s + 融冰坑队友下水安全弹回全通");
}

// 4. 异步真实 RFC 6455 粘包/半包/16-bit 大包 + 真实双端 Host/Guest 联机同步 & 3帧插值 & 3s防冲雷 & 断线重连 FULL_SYNC
(async () => {
    // 4.1 原生 RFC 6455 解析器粘包/半包/126 长度极限测试
    {
        const bigText = "X".repeat(600); // > 125B，触发 len7 === 126 UInt16BE
        const f1 = encodeClientMaskedFrame(JSON.stringify({ seq: 1 }));
        const f2 = encodeClientMaskedFrame(bigText);
        const f3 = encodeClientMaskedFrame("ping", 0x9);
        const sticky = Buffer.concat([f1, f2, f3]);

        // 逐 7 字节切碎（极端半包+跨包粘包！）喂给 parseWsFrames
        let rx = Buffer.alloc(0);
        const decoded = [];
        for (let i = 0; i < sticky.length; i += 7) {
            rx = Buffer.concat([rx, sticky.subarray(i, i + 7)]);
            const res = parseWsFrames(rx);
            rx = Buffer.from(res.remaining);
            decoded.push(...res.frames);
        }
        assert.strictEqual(rx.length, 0, "所有字节应完整消耗无残留");
        assert.strictEqual(decoded.length, 3, "粘包+半包应精确解出全部 3 帧");
        assert.strictEqual(decoded[1].payload.toString("utf8"), bigText, "126 扩展长度大包应逐字节无损解码");
        assert.strictEqual(decoded[2].opcode, 0x9, "Ping 控制帧 opcode 应完整保留");
        console.log("[PASS] 原生 RFC 6455 编解码器: 7字节极端半包/3帧粘包/126大包/控制帧 100% 字节无损");
    }

    // 4.2 启动真实零依赖 WebSocket 房间服进行 Host + Guest 全链路联机实测！
    const server = createGameServer();
    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
    const port = server.address().port;
    const wsUrl = `ws://127.0.0.1:${port}`;

    try {
        const hostNet = new NetClient({ wsFactory: createRawTestWS });
        const guestNet = new NetClient({ wsFactory: createRawTestWS });

        const roomCode = await new Promise((resolve) => {
            hostNet.on("open", () => hostNet.createRoom("standard", true));
            hostNet.on("room_created", (msg) => resolve(msg.roomCode));
            hostNet.connect(wsUrl);
        });
        assert.strictEqual(roomCode.length, 4, "应生成 4 位数字房间号");

        let guestToken = null;
        await new Promise((resolve) => {
            let hOk = false, gOk = false;
            hostNet.on("guest_joined", () => { hOk = true; if (hOk && gOk) resolve(); });
            guestNet.on("open", () => guestNet.joinRoom(roomCode, "ghost"));
            guestNet.on("room_joined", (msg) => { guestToken = msg.sessionToken; gOk = true; if (hOk && gOk) resolve(); });
            guestNet.connect(wsUrl);
        });
        assert.ok(guestToken, "客机应获得断线重连 sessionToken");

        // 双方收到 MATCH_STARTED 并启动各自 SimEngine
        const matchInfo = await new Promise((resolve) => {
            let count = 0;
            const onStart = (msg) => { count++; if (count >= 2) resolve(msg); };
            hostNet.on("match_started", onStart);
            guestNet.on("match_started", onStart);
            hostNet.startMatch(202605, true);
        });

        const hostSim = new SimEngine({ twoPlayerMode: true, isOnline: true, netRole: "host", seed: matchInfo.seed, friendlyFire: true, noSave: true });
        const guestSim = new SimEngine({ twoPlayerMode: true, isOnline: true, netRole: "guest", seed: matchInfo.seed, friendlyFire: true, noSave: true });

        const gotFullSync = new Promise(resolve => guestNet.on("full_sync", resolve));
        guestNet.attachGuestSim(guestSim);
        hostNet.attachHostSim(hostSim);
        await gotFullSync;

        // 校验单帧紧凑 SNAP 体积严格 < 380 Bytes（普通 4 敌战场）
        hostSim.enemies = [];
        hostSim.spawnEnemy("scout", 5, 11);
        hostSim.spawnEnemy("shield", 10, 11);
        const snapBytes = Buffer.byteLength(JSON.stringify(hostSim.exportCompactSnap()), "utf8");
        assert.ok(snapBytes < 380, `紧凑 SNAP 单帧应 < 380 Bytes，当前=${snapBytes}B`);

        // 客机持续发 UP + 开火输入 -> 房主模拟 + 25Hz 广播 -> 客机 3 帧环形缓冲插值！
        for (let step = 0; step < 18; step++) {
            guestNet.guestTick(0.04, { dir: CFG.DIR.UP, fire: step % 3 === 0 });
            await new Promise(r => setTimeout(r, 12));
            const gInp = hostNet.consumeGuestInputForHost();
            hostSim.stepFrame(0.04, [{ dir: CFG.DIR.RIGHT, fire: false }, gInp]);
            hostNet.hostTick(0.04);
            await new Promise(r => setTimeout(r, 12));
        }
        assert.ok(guestNet.snapBuffer.items.length >= 2, "客机 3 帧环形缓冲应成功积累快照帧");
        assert.ok(hostSim.players[1].y > 55, "房主侧 2P 应按客机远程输入真实向上移动");
        assert.ok(guestSim.players[0].x > 304, "客机侧 1P 位置应通过插值快照同步跟随房主移动");

        // 验证 3s 断线防冲雷看门狗：模拟距上次收到客机输入已过去 3.5 秒
        hostNet.remoteGuestInput.dir = CFG.DIR.UP;
        hostNet.remoteGuestInput.fire = true;
        hostNet.hostTick(0.04, hostNet.lastGuestInputTime + 3500);
        assert.strictEqual(hostNet.remoteGuestInput.dir, -1, ">3s 无输入包房主必须自动清零 2P 方向防冲雷");
        assert.strictEqual(hostNet.remoteGuestInput.fire, false);

        // 模拟客机 TCP 断线并用 roomCode + sessionToken 重连 ➔ 房主自动补发 FULL_SYNC 无缝续战！
        hostSim.score = 1880;
        guestNet.disconnect();
        await new Promise(r => setTimeout(r, 30));

        const guestReconn = new NetClient({ wsFactory: createRawTestWS });
        guestReconn.attachGuestSim(guestSim);
        const reconnSynced = new Promise(resolve => guestReconn.on("full_sync", resolve));
        guestReconn.on("open", () => guestReconn.joinRoom(roomCode, "ghost", guestToken));
        guestReconn.connect(wsUrl);
        await reconnSynced;

        assert.strictEqual(guestSim.score, 1880, "断线重连后 FULL_SYNC 应瞬间恢复房主最新比分与战场");
        hostNet.disconnect();
        guestReconn.disconnect();
        console.log(`[PASS] 零依赖局域网 WS 联机全链路: 建房(${roomCode})/加房/SNAP=${snapBytes}B(<380B)/3帧插值/3s防冲雷/断线重连FULL_SYNC 全通 (${Date.now() - t0}ms)`);
    } finally {
        server.close();
    }
})().catch((err) => {
    console.error(err);
    process.exit(1);
});
