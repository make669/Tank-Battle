(function (global) {
    // 零依赖局域网联机客户端：房主权威 25Hz 紧凑快照 + 客机 3 帧环形缓冲插值 + 3s 防冲雷 + 断线重连 FULL_SYNC
    function RingSnapBuffer(capacity) {
        this.capacity = capacity || 3;
        this.items = [];
    }

    RingSnapBuffer.prototype.push = function (snap) {
        if (!Array.isArray(snap) || snap[0] !== 5) return;
        this.items.push({ tick: snap[1], snap: snap });
        if (this.items.length > this.capacity) {
            this.items.shift();
        }
    };

    // 滞后 1.5 tick（~60ms）在相邻两帧快照之间线性插值坦克位置，顺滑零抖动！
    RingSnapBuffer.prototype.sampleInterpolated = function (renderTick) {
        if (!this.items.length) return null;
        if (this.items.length === 1) return this.items[0].snap;

        var prev = this.items[0];
        var next = this.items[this.items.length - 1];
        for (var i = 0; i < this.items.length - 1; i++) {
            if (this.items[i].tick <= renderTick && this.items[i + 1].tick >= renderTick) {
                prev = this.items[i];
                next = this.items[i + 1];
                break;
            }
        }
        var span = Math.max(1, next.tick - prev.tick);
        var alpha = Math.max(0, Math.min(1, (renderTick - prev.tick) / span));

        // 构造插值后的紧凑快照副本
        var prevTankMap = {};
        var pTanks = prev.snap[2] || [];
        for (var j = 0; j < pTanks.length; j++) prevTankMap[pTanks[j][0]] = pTanks[j];

        var interpTanks = [];
        var nTanks = next.snap[2] || [];
        for (var k = 0; k < nTanks.length; k++) {
            var nt = nTanks[k].slice();
            var pt = prevTankMap[nt[0]];
            if (pt && Math.hypot(nt[3] - pt[3], nt[4] - pt[4]) < 96) {
                nt[3] = Math.round(pt[3] + (nt[3] - pt[3]) * alpha);
                nt[4] = Math.round(pt[4] + (nt[4] - pt[4]) * alpha);
            }
            interpTanks.push(nt);
        }

        return [5, Math.round(renderTick), interpTanks, next.snap[3], next.snap[4], next.snap[5]];
    };

    function NetClient(opts) {
        opts = opts || {};
        this.wsFactory = opts.wsFactory || null;
        this.ws = null;
        this.connected = false;
        this.role = null;       // "host" | "guest"
        this.roomCode = null;
        this.sessionToken = null;
        this.friendlyFire = false;
        this.pvpMode = false;
        this.guestJoined = false;
        this.hostChassis = "standard";
        this.guestChassis = "standard";

        this.sim = null;
        this.callbacks = {};

        // 房主侧：25Hz 快照发射器 + 客机远程输入 + 3s 断线防冲雷看门狗
        this.snapTimer = 0;
        this.remoteGuestInput = { dir: -1, fire: false, transform: false, swap: false, cycleForm: false };
        this.lastGuestInputTime = 0;
        this.guestWatchdogSec = 3.0;

        // 客机侧：3 帧环形插值缓冲 + 输入节流保活（100ms）
        this.snapBuffer = new RingSnapBuffer(3);
        this.renderTick = 0;
        this.lastSentInputKey = "";
        this.inputKeepAliveTimer = 0;
        this.pingTimer = 0;
        this.rttMs = 0;

        // WebRTC P2P 低延迟直连（类 UDP 无阻塞 DataChannel + WS 自动兜底）
        this.pc = null;
        this.dcFast = null;
        this.p2pReady = false;
        this._pendingIce = [];
    }

    NetClient.prototype.on = function (evt, fn) {
        this.callbacks[evt] = fn;
    };

    NetClient.prototype._emit = function (evt, payload) {
        if (this.callbacks[evt]) this.callbacks[evt](payload);
    };

    NetClient.prototype.connect = function (url) {
        var self = this;
        var wsUrl = url;
        if (!wsUrl && typeof window !== "undefined" && window.location) {
            var proto = window.location.protocol === "https:" ? "wss://" : "ws://";
            wsUrl = proto + window.location.host;
        }
        if (this.ws) {
            try { this.ws.close(); } catch (e) {}
        }
        var WS = this.wsFactory || (typeof WebSocket !== "undefined" ? WebSocket : null);
        if (!WS) {
            this._emit("error", { message: "当前环境不支持 WebSocket" });
            return;
        }
        this.ws = typeof this.wsFactory === "function" ? this.wsFactory(wsUrl) : new WS(wsUrl);
        this.ws.onopen = function () {
            self.connected = true;
            self._emit("open", {});
        };
        this.ws.onmessage = function (ev) {
            self.handleMessage(typeof ev.data === "string" ? ev.data : String(ev.data));
        };
        this.ws.onclose = function () {
            self.connected = false;
            self._emit("close", {});
        };
        this.ws.onerror = function () {
            self._emit("error", { message: "局域网联机连接失败" });
        };
    };

    NetClient.prototype.send = function (obj) {
        if (!this.ws || this.ws.readyState !== 1) return false;
        try {
            this.ws.send(JSON.stringify(obj));
            return true;
        } catch (e) {
            return false;
        }
    };

    // 高频实时包优先走 WebRTC P2P（类 UDP 零队头阻塞），未打通时自动回退 WebSocket
    NetClient.prototype.sendFast = function (obj) {
        if (this.p2pReady && this.dcFast && this.dcFast.readyState === "open") {
            try {
                this.dcFast.send(JSON.stringify(obj));
                return true;
            } catch (e) {
                this.p2pReady = false;
            }
        }
        return this.send(obj);
    };

    NetClient.prototype._closeRtc = function () {
        this.p2pReady = false;
        this._pendingIce = [];
        if (this.dcFast) {
            try { this.dcFast.close(); } catch (e) {}
            this.dcFast = null;
        }
        if (this.pc) {
            try { this.pc.close(); } catch (e) {}
            this.pc = null;
        }
    };

    NetClient.prototype._createPeerConnection = function () {
        if (typeof RTCPeerConnection === "undefined") return null;
        this._closeRtc();
        var self = this;
        var pc = new RTCPeerConnection({
            iceServers: [
                { urls: "stun:stun.miwifi.com:3478" },
                { urls: "stun:stun.qq.com:3478" },
                { urls: "stun:stun.cloudflare.com:3478" },
                { urls: "stun:stun.l.google.com:19302" }
            ]
        });
        pc.onicecandidate = function (ev) {
            if (ev.candidate) {
                self.send({ type: "RTC_SIGNAL", kind: "ice", candidate: ev.candidate });
            }
        };
        pc.onconnectionstatechange = function () {
            var st = pc.connectionState;
            if (st === "failed" || st === "disconnected" || st === "closed") {
                self.p2pReady = false;
            }
        };
        this.pc = pc;
        return pc;
    };

    NetClient.prototype._bindFastChannel = function (dc) {
        var self = this;
        this.dcFast = dc;
        dc.onopen = function () {
            self.p2pReady = true;
            self.pingTimer = 2.0; // 立刻测一次 P2P 延迟
        };
        dc.onclose = function () {
            self.p2pReady = false;
        };
        dc.onerror = function () {
            self.p2pReady = false;
        };
        dc.onmessage = function (ev) {
            self.handleMessage(typeof ev.data === "string" ? ev.data : String(ev.data));
        };
    };

    NetClient.prototype._startRtcHost = function () {
        var pc = this._createPeerConnection();
        if (!pc) return;
        var self = this;
        try {
            var dc = pc.createDataChannel("game-fast", { ordered: false, maxRetransmits: 0 });
            this._bindFastChannel(dc);
            pc.createOffer().then(function (offer) {
                return pc.setLocalDescription(offer).then(function () {
                    self.send({ type: "RTC_SIGNAL", kind: "offer", sdp: offer });
                });
            }).catch(function () {});
        } catch (e) {}
    };

    NetClient.prototype._handleRtcSignal = function (msg) {
        if (typeof RTCPeerConnection === "undefined" || !msg) return;
        var self = this;
        if (msg.kind === "offer" && this.role === "guest") {
            var pc = this._createPeerConnection();
            if (!pc) return;
            pc.ondatachannel = function (ev) {
                if (ev.channel) self._bindFastChannel(ev.channel);
            };
            pc.setRemoteDescription(new RTCSessionDescription(msg.sdp)).then(function () {
                self._flushPendingIce();
                return pc.createAnswer();
            }).then(function (answer) {
                return pc.setLocalDescription(answer).then(function () {
                    self.send({ type: "RTC_SIGNAL", kind: "answer", sdp: answer });
                });
            }).catch(function () {});
        } else if (msg.kind === "answer" && this.role === "host" && this.pc) {
            this.pc.setRemoteDescription(new RTCSessionDescription(msg.sdp)).then(function () {
                self._flushPendingIce();
            }).catch(function () {});
        } else if (msg.kind === "ice" && msg.candidate) {
            if (this.pc && this.pc.remoteDescription) {
                this.pc.addIceCandidate(new RTCIceCandidate(msg.candidate)).catch(function () {});
            } else {
                this._pendingIce.push(msg.candidate);
            }
        }
    };

    NetClient.prototype._flushPendingIce = function () {
        if (!this.pc || !this.pc.remoteDescription) return;
        while (this._pendingIce.length) {
            var c = this._pendingIce.shift();
            this.pc.addIceCandidate(new RTCIceCandidate(c)).catch(function () {});
        }
    };

    NetClient.prototype.createRoom = function (chassisId, friendlyFire, pvpMode) {
        this.hostChassis = chassisId || "standard";
        this.friendlyFire = !!friendlyFire;
        this.pvpMode = !!pvpMode;
        this.send({ type: "CREATE_ROOM", chassisId: this.hostChassis, friendlyFire: this.friendlyFire, pvpMode: this.pvpMode });
    };

    NetClient.prototype.joinRoom = function (roomCode, chassisId, sessionToken) {
        this.guestChassis = chassisId || "standard";
        this.send({ type: "JOIN_ROOM", roomCode: String(roomCode).trim(), chassisId: this.guestChassis, sessionToken: sessionToken || this.sessionToken });
    };

    NetClient.prototype.startMatch = function (seed, friendlyFire, pvpMode) {
        if (this.role !== "host") return;
        this.friendlyFire = !!friendlyFire;
        this.pvpMode = !!pvpMode;
        this.send({ type: "START_MATCH", seed: seed || ((Date.now() & 0xFFFFFF) >>> 0), friendlyFire: this.friendlyFire, pvpMode: this.pvpMode });
    };

    // 将房主权威 SimEngine 绑定到网络广播器
    NetClient.prototype.attachHostSim = function (sim) {
        this.sim = sim;
        this.lastGuestInputTime = Date.now();
        var self = this;

        sim.bus.on("TILE_CHANGED", function (ev) {
            self.send([3, ev.c, ev.r, ev.type, Math.round(ev.hp || 0)]);
        });
        sim.bus.on("FX", function (ev) {
            // 仅转发高频关键视效，避免带宽浪费
            if (ev.kind === "ring" || ev.kind === "beam" || ev.kind === "text" || ev.kind === "crater") {
                self.sendFast([4, ev.kind, Math.round(ev.x || ev.x1 || 0), Math.round(ev.y || ev.y1 || 0), ev]);
            }
        });
        sim.bus.on("SFX", function (ev) {
            self.sendFast([4, "sfx", 0, 0, ev]);
        });
        sim.bus.on("STAGE_STARTED", function () {
            self.sendFullSync();
        });
        sim.bus.on("SHOW_DRAFT", function (ev) {
            self.send([7, "draft_open", ev]);
        });
        sim.bus.on("DRAFT_PLAYER_READY", function (ev) {
            self.send([7, "draft_ready", { playerIndex: ev.playerIndex, readyMask: ev.readyMask }]);
        });
        sim.bus.on("DRAFT_COMPLETE", function () {
            self.send([7, "draft_done", {}]);
        });
        sim.bus.on("GAME_OVER", function (ev) {
            self.send([7, "game_over", ev]);
        });
        sim.bus.on("CAMPAIGN_VICTORY", function (ev) {
            self.send([7, "victory", ev]);
        });
        sim.bus.on("PVP_VICTORY", function (ev) {
            self.send([7, "pvp_victory", ev]);
        });

        this.sendFullSync();
    };

    NetClient.prototype.attachGuestSim = function (sim) {
        this.sim = sim;
    };

    NetClient.prototype.sendFullSync = function () {
        if (this.role !== "host" || !this.sim) return;
        this.send([6, this.sim.exportFullSync()]);
    };

    NetClient.prototype._tickPing = function (dt) {
        if (!this.connected && !this.p2pReady) return;
        this.pingTimer += dt;
        if (this.pingTimer >= 2.0) {
            this.pingTimer = 0;
            if (this.p2pReady) this.sendFast([8, Date.now()]);
            else this.send({ type: "PING", t: Date.now() });
        }
    };

    // 房主帧更新：30Hz 广播紧凑快照 + 3s 断线防冲雷看门狗 + 延迟探测
    NetClient.prototype.hostTick = function (dt, nowMs) {
        if (this.role !== "host" || !this.sim) return;
        this._tickPing(dt);
        var now = nowMs !== undefined ? nowMs : Date.now();
        if (this.lastGuestInputTime > 0 && (now - this.lastGuestInputTime) > this.guestWatchdogSec * 1000) {
            // >3s 未收到客机输入包：立即清零 2P 输入，防止冲进地雷区！
            this.remoteGuestInput.dir = -1;
            this.remoteGuestInput.fire = false;
            this.remoteGuestInput.transform = false;
            this.remoteGuestInput.swap = false;
        }
        this.snapTimer += dt;
        if (this.snapTimer >= 0.033) { // 30Hz
            this.snapTimer = 0;
            this.sendFast(this.sim.exportCompactSnap());
        }
    };

    NetClient.prototype.consumeGuestInputForHost = function () {
        var inp = {
            dir: this.remoteGuestInput.dir,
            fire: this.remoteGuestInput.fire,
            transform: this.remoteGuestInput.transform,
            swap: this.remoteGuestInput.swap,
            cycleForm: this.remoteGuestInput.cycleForm
        };
        this.remoteGuestInput.transform = false;
        this.remoteGuestInput.swap = false;
        this.remoteGuestInput.cycleForm = false;
        return inp;
    };

    // 客机帧更新：0ms 本地移动与转向预测 + 平滑纠偏 + 3 帧环形缓冲插值 + 子弹外推
    NetClient.prototype.guestTick = function (dt, localInput) {
        if (this.role !== "guest" || !this.sim) return;
        this._tickPing(dt);
        localInput = localInput || { dir: -1, fire: false, transform: false, swap: false, cycleForm: false };

        // 0ms 本地转向 + 移动预测（高延迟公网下 2P 走位依然跟手！）
        var p2 = this.sim.players[1];
        var predicted = false;
        var predX = 0, predY = 0;
        if (p2) {
            if (localInput.dir !== -1) {
                p2.dir = localInput.dir;
                if (this.sim.fusionActive) this.sim.fusionTurretDir = localInput.dir;
            }
            if (p2.alive && !p2.downed && !p2.fused && !this.sim.fusionActive && !this.sim.paused && !this.sim.ended && this.sim.applyTankMovement) {
                this.sim.applyTankMovement(p2, localInput.dir, dt);
                predX = p2.x;
                predY = p2.y;
                predicted = true;
            }
        }

        // 输入变化即发 + 100ms 保活心跳
        this.inputKeepAliveTimer += dt;
        var key = [localInput.dir, localInput.fire ? 1 : 0, localInput.transform ? 1 : 0, localInput.swap ? 1 : 0, localInput.cycleForm ? 1 : 0].join(",");
        if (key !== this.lastSentInputKey || this.inputKeepAliveTimer >= 0.10) {
            this.lastSentInputKey = key;
            this.inputKeepAliveTimer = 0;
            this.sendFast([1, localInput.dir, localInput.fire ? 1 : 0, localInput.transform ? 1 : 0, localInput.swap ? 1 : 0, localInput.cycleForm ? 1 : 0]);
        }

        // 3 帧环形缓冲插值推进（滞后最新 tick 1.2 帧，降低公网体感延迟）
        if (this.snapBuffer.items.length > 0) {
            var latestTick = this.snapBuffer.items[this.snapBuffer.items.length - 1].tick;
            var targetTick = Math.max(0, latestTick - 1.2);
            if (this.renderTick === 0 || Math.abs(targetTick - this.renderTick) > 12) {
                this.renderTick = targetTick;
            } else {
                this.renderTick += (targetTick - this.renderTick) * Math.min(1, dt * 18) + dt * 60 * 0.25;
                if (this.renderTick > latestTick) this.renderTick = latestTick;
            }
            var interp = this.snapBuffer.sampleInterpolated(this.renderTick);
            if (interp) {
                this.sim.applyCompactSnap(interp);
                // 对 2P 位置做平滑权威纠偏：小误差温柔拉回，大误差（如复活传送）直接对齐
                if (predicted && p2 && p2.alive && !p2.downed && !p2.fused && !this.sim.fusionActive) {
                    var authX = p2.x, authY = p2.y;
                    var err = Math.hypot(authX - predX, authY - predY);
                    if (err <= 72) {
                        var blend = localInput.dir === -1 ? Math.min(1, dt * 14) : Math.min(1, dt * 5.5);
                        p2.x = predX + (authX - predX) * blend;
                        p2.y = predY + (authY - predY) * blend;
                    }
                    if (localInput.dir !== -1) p2.dir = localInput.dir;
                }
            }
        }

        // 子弹按 (vx, vy) 本地外推（平滑无顿挫）
        for (var i = 0; i < this.sim.bullets.length; i++) {
            var b = this.sim.bullets[i];
            if (b.alive) {
                b.x += b.vx * dt;
                b.y += b.vy * dt;
            }
        }
        this.sim.elapsed += dt;
    };

    NetClient.prototype.sendGuestDraftPick = function (cardIdx) {
        if (this.role !== "guest") return;
        this.send([7, "guest_draft_pick", { cardIdx: cardIdx }]);
    };

    NetClient.prototype.handleMessage = function (raw) {
        var msg;
        try {
            msg = JSON.parse(raw);
        } catch (e) {
            return;
        }

        // 紧凑数组游戏协议包 [1..7]
        if (Array.isArray(msg)) {
            var tag = msg[0];
            if (tag === 1 && this.role === "host") { // Guest -> Host INPUT
                this.lastGuestInputTime = Date.now();
                this.remoteGuestInput.dir = msg[1];
                this.remoteGuestInput.fire = !!msg[2];
                if (msg[3]) this.remoteGuestInput.transform = true;
                if (msg[4]) this.remoteGuestInput.swap = true;
                if (msg[5]) this.remoteGuestInput.cycleForm = true;
            } else if (tag === 3 && this.role === "guest" && this.sim) { // TILE_DELTA
                this.sim.world.setTile(msg[1], msg[2], msg[3], false);
            } else if (tag === 4 && this.role === "guest" && this.sim) { // FX_EVENT
                if (msg[1] === "sfx") this.sim.bus.emit("SFX", msg[4]);
                else this.sim.bus.emit("FX", msg[4]);
            } else if (tag === 5 && this.role === "guest") { // 25Hz SNAP
                this.snapBuffer.push(msg);
            } else if (tag === 6 && this.role === "guest" && this.sim) { // FULL_SYNC
                this.snapBuffer = new RingSnapBuffer(3);
                this.renderTick = 0;
                this.sim.applyFullSync(msg[1]);
                this._emit("full_sync", msg[1]);
            } else if (tag === 7) { // DRAFT / END SYNC
                var sub = msg[1], data = msg[2];
                if (sub === "guest_draft_pick" && this.role === "host" && this.sim) {
                    this.sim.pickRoguelikeCardForPlayer(1, data.cardIdx);
                } else if (sub === "draft_open" && this.role === "guest" && this.sim) {
                    this.sim.paused = true;
                    this.sim.bus.emit("SHOW_DRAFT", data);
                } else if (sub === "draft_ready" && this.role === "guest" && this.sim) {
                    this.sim.bus.emit("DRAFT_PLAYER_READY", data);
                } else if (sub === "draft_done" && this.role === "guest" && this.sim) {
                    this.sim.paused = false;
                    this.sim.bus.emit("DRAFT_COMPLETE", {});
                } else if (sub === "game_over" && this.role === "guest" && this.sim) {
                    this.sim.ended = true;
                    this.sim.bus.emit("GAME_OVER", data);
                } else if (sub === "victory" && this.role === "guest" && this.sim) {
                    this.sim.ended = true;
                    this.sim.victory = true;
                    this.sim.bus.emit("CAMPAIGN_VICTORY", data);
                } else if (sub === "pvp_victory" && this.role === "guest" && this.sim) {
                    this.sim.ended = true;
                    this.sim.victory = true;
                    this.sim.pvpWinner = data.winnerIndex;
                    this.sim.bus.emit("PVP_VICTORY", data);
                }
            } else if (tag === 8) { // P2P PING -> 立刻回 PONG
                this.sendFast([9, msg[1]]);
            } else if (tag === 9) { // P2P PONG
                var p2pSample = Math.max(1, Date.now() - (msg[1] || Date.now()));
                this.rttMs = this.rttMs ? Math.round(this.rttMs * 0.65 + p2pSample * 0.35) : p2pSample;
            }
            return;
        }

        // 房间控制信令
        if (msg.type === "ROOM_CREATED") {
            this.role = "host";
            this.roomCode = msg.roomCode;
            this.sessionToken = msg.sessionToken;
            this.pvpMode = !!msg.pvpMode;
            this._emit("room_created", msg);
        } else if (msg.type === "ROOM_JOINED") {
            this.role = "guest";
            this.roomCode = msg.roomCode;
            this.sessionToken = msg.sessionToken;
            this.friendlyFire = !!msg.friendlyFire;
            this.pvpMode = !!msg.pvpMode;
            this.hostChassis = msg.hostChassis || "standard";
            this._emit("room_joined", msg);
        } else if (msg.type === "GUEST_JOINED") {
            this.guestJoined = true;
            this.guestChassis = msg.guestChassis || "standard";
            this._startRtcHost();
            this._emit("guest_joined", msg);
        } else if (msg.type === "GUEST_RECONNECTED") {
            this.guestJoined = true;
            this.lastGuestInputTime = Date.now();
            this.sendFullSync(); // 断线重连瞬间补发全量状态！
            this._startRtcHost();
            this._emit("guest_reconnected", msg);
        } else if (msg.type === "RTC_SIGNAL") {
            this._handleRtcSignal(msg);
        } else if (msg.type === "MATCH_STARTED") {
            this._emit("match_started", msg);
        } else if (msg.type === "PEER_DISCONNECTED") {
            if (this.role === "host") {
                this.remoteGuestInput.dir = -1;
                this.remoteGuestInput.fire = false;
            }
            this._emit("peer_disconnected", msg);
        } else if (msg.type === "ROOM_ERROR") {
            this._emit("room_error", msg);
        } else if (msg.type === "PONG") {
            var sample = Math.max(1, Date.now() - (msg.t || Date.now()));
            this.rttMs = this.rttMs ? Math.round(this.rttMs * 0.65 + sample * 0.35) : sample;
        }
    };

    NetClient.prototype.disconnect = function () {
        this._closeRtc();
        if (this.ws) {
            try { this.ws.close(); } catch (e) {}
            this.ws = null;
        }
        this.connected = false;
    };

    NetClient.RingSnapBuffer = RingSnapBuffer;
    global.NetClient = NetClient;
    if (typeof module !== "undefined" && module.exports) {
        module.exports = NetClient;
    }
})(typeof window !== "undefined" ? window : global);
