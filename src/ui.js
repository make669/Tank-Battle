function hexColor(hex, alpha) {
    hex = hex.replace("#", "");
    var r = parseInt(hex.substring(0, 2), 16);
    var g = parseInt(hex.substring(2, 4), 16);
    var b = parseInt(hex.substring(4, 6), 16);
    return cc.color(r, g, b, alpha !== undefined ? alpha : 255);
}

// 脏值比对文本更新（手机端省 40%+ CPU！）
function setLabelDirty(label, text) {
    if (label._cachedStr !== text) {
        label._cachedStr = text;
        label.setString(text);
    }
}

function toggleCrtFilter() {
    var on = false;
    if (typeof SaveManager !== "undefined") {
        on = !SaveManager.getSettings().crt;
        SaveManager.updateSetting("crt", on);
    } else if (typeof document !== "undefined" && document.body) {
        on = !document.body.classList.contains("crt-on");
    }
    if (typeof document !== "undefined" && document.body) {
        document.body.classList.toggle("crt-on", on);
    }
    return on;
}

// ==========================================
// 1. 像素标题界面（1P / 2P / 今日种子 / 4款底盘 / 三大图鉴 / CRT & BGM）
// ==========================================
var TitleScene = cc.Scene.extend({
    onEnter: function () {
        this._super();
        if (typeof AudioEngine !== "undefined") AudioEngine.setMode("title");
        this.layer = new cc.LayerColor(cc.color(15, 19, 28, 255), CFG.W, CFG.H);
        this.addChild(this.layer);
        this.customSeed = null;
        this.friendlyFire = false;
        this.codexTab = "weapons";
        this.codexLayer = new cc.LayerColor(cc.color(8, 12, 22, 244), CFG.W, CFG.H);
        this.codexLayer.setVisible(false);
        this.addChild(this.codexLayer, 40);

        this.lanLayer = new cc.LayerColor(cc.color(8, 12, 24, 246), CFG.W, CFG.H);
        this.lanLayer.setVisible(false);
        this.addChild(this.lanLayer, 42);
        this.lanClient = null;
        this.lanInputCode = "";
        this.lanStatus = "可点击「创建房间」做 1P 房主，或输入 4 位房号做 2P 客机";

        this.rebuildTitleUI();
        this.bindEvents();
    },

    onExit: function () {
        if (this.lanClient && !this._lanHandedOff) this.lanClient.disconnect();
        this._super();
    },

    rebuildTitleUI: function () {
        var layer = this.layer;
        layer.removeAllChildren();
        this.buttons = [];
        var self = this;
        var save = (typeof SaveManager !== "undefined") ? SaveManager.ensureLoaded() : null;
        var selectedCh = (typeof SaveManager !== "undefined") ? SaveManager.getSelectedChassis() : "standard";
        var st = save ? save.settings : { crt: false, bgmMuted: false };

        var bg = new cc.DrawNode();
        for (var x = 0; x <= CFG.W; x += 32) bg.drawSegment(cc.p(x, 0), cc.p(x, CFG.H), 1, cc.color(26, 33, 48, 110));
        for (var y = 0; y <= CFG.H; y += 32) bg.drawSegment(cc.p(0, y), cc.p(CFG.W, y), 1, cc.color(26, 33, 48, 110));
        bg.drawRect(cc.p(16, 16), cc.p(CFG.W - 16, CFG.H - 16), cc.color(0, 0, 0, 0), 3, cc.color(255, 209, 102, 195));
        layer.addChild(bg);

        // 右上工具栏：经典互坑开关 / 三大图鉴 / CRT滤镜 / 芯片BGM / 好友种子码
        this.makeSmallBtn(layer, 530, 502, 82, 28, self.friendlyFire ? "互坑:开" : "互坑:关", self.friendlyFire ? "#ff7b00" : "#495057", function () {
            AudioFX.unlock(); AudioFX.pickup();
            self.friendlyFire = !self.friendlyFire;
            self.rebuildTitleUI();
        });
        this.makeSmallBtn(layer, 622, 502, 88, 28, "像素图鉴", "#c77dff", function () {
            AudioFX.unlock(); AudioFX.cardPick();
            self.openCodex("weapons");
        });
        this.makeSmallBtn(layer, 714, 502, 74, 28, st.crt ? "CRT:开" : "CRT:关", st.crt ? "#38b000" : "#495057", function () {
            AudioFX.unlock(); AudioFX.pickup();
            toggleCrtFilter();
            self.rebuildTitleUI();
        });
        var bgmMuted = (typeof AudioEngine !== "undefined") ? AudioEngine.isMuted() : false;
        this.makeSmallBtn(layer, 794, 502, 74, 28, bgmMuted ? "BGM:关" : "BGM:开", bgmMuted ? "#d90429" : "#0096c7", function () {
            AudioFX.unlock();
            if (typeof AudioEngine !== "undefined") AudioEngine.toggleMute();
            self.rebuildTitleUI();
        });
        this.makeSmallBtn(layer, 888, 502, 96, 28, self.customSeed ? ("#" + self.customSeed) : "好友种子码", "#ff9f1c", function () {
            AudioFX.unlock(); AudioFX.pickup();
            var inp = (typeof window !== "undefined" && window.prompt) ? window.prompt("输入 6 位数字好友挑战码（留空恢复随机）：", self.customSeed ? String(self.customSeed) : "") : "";
            if (inp && /^\d+$/.test(inp.trim())) {
                self.customSeed = parseInt(inp.trim(), 10) % 1000000;
            } else {
                self.customSeed = null;
            }
            self.rebuildTitleUI();
        });

        var sp1 = PixelArt.sprite("p1_" + selectedCh); sp1.setScale(1.85); sp1.setRotation(90); sp1.setPosition(112, 444); layer.addChild(sp1);
        var spGod = PixelArt.sprite("form_god_mech"); spGod.setScale(1.65); spGod.setRotation(-90); spGod.setPosition(CFG.W - 112, 442); layer.addChild(spGod);

        var title = new cc.LabelTTF("像素铁甲：肉鸽坦克", "Microsoft YaHei", 36);
        title.setColor(cc.color(255, 209, 102));
        title.setPosition(CFG.W / 2, 456);
        layer.addChild(title);

        var careerStr = "6关魔鬼战役 · 四阶超武 · 5大试炼机甲 · NES芯片战歌";
        if (save) {
            var cs = SaveManager.getCodexSummary();
            careerStr = "生涯: " + save.stats.runs + "局 · 最高第" + save.stats.maxStage + "关 · 通关" + save.stats.clears + "次 · 最高分" + save.stats.bestScore +
                "  |  图鉴 超武" + cs.superWeapons + "/12 机甲" + cs.mechs + "/5 敌军" + cs.enemies + "/9";
        }
        var sub = new cc.LabelTTF(careerStr, "Microsoft YaHei", 13);
        sub.setColor(cc.color(144, 224, 239));
        sub.setPosition(CFG.W / 2, 416);
        layer.addChild(sub);

        // 主模式入口（4 按钮：1P / 同屏2P / 局域网联机 / 今日种子）
        this.makeButton(layer, 168, 356, 192, 48, "单人闯关 (1P)", "#38b000", function () {
            AudioFX.unlock(); AudioFX.cardPick();
            var opts = { twoPlayerMode: false, chassisId: selectedCh };
            if (self.customSeed) opts.seed = self.customSeed;
            cc.director.runScene(new GameScene(opts));
        });
        this.makeButton(layer, 376, 356, 192, 48, "同屏双人 (2P)", "#0096c7", function () {
            AudioFX.unlock(); AudioFX.cardPick();
            var opts = { twoPlayerMode: true, friendlyFire: self.friendlyFire, chassisId: selectedCh };
            if (self.customSeed) opts.seed = self.customSeed;
            cc.director.runScene(new GameScene(opts));
        });
        this.makeButton(layer, 584, 356, 192, 48, "局域网联机", "#7209b7", function () {
            AudioFX.unlock(); AudioFX.cardPick();
            self.openLanLobby();
        });
        this.makeButton(layer, 792, 356, 192, 48, "今日魔鬼种子", "#d90429", function () {
            AudioFX.unlock(); AudioFX.cardPick();
            cc.director.runScene(new GameScene({ twoPlayerMode: false, chassisId: selectedCh, seed: PRNG.dailySeed(), isDaily: true }));
        });

        // 4 款差异化成就底盘选择器
        var chTitle = new cc.LabelTTF("选择出战底盘（成就解锁 · 差异化流派，无数值碾压）", "Microsoft YaHei", 13);
        chTitle.setColor(cc.color(255, 209, 102));
        chTitle.setPosition(CFG.W / 2, 306);
        layer.addChild(chTitle);

        var chIds = CFG.CHASSIS_IDS || ["standard", "ghost", "sapper", "overdrive"];
        var cw = 212, chH = 148, cGap = 14;
        var cStartX = CFG.W / 2 - (cw * 4 + cGap * 3) / 2 + cw / 2;
        for (var ci = 0; ci < chIds.length; ci++) {
            (function (cid, idx) {
                var cfg = CFG.CHASSIS[cid];
                var unlocked = !save || !!save.unlockedChassis[cid];
                var isSel = (selectedCh === cid);
                var cx = cStartX + idx * (cw + cGap), cy = 218;
                var borderHex = isSel ? "#ffd166" : (unlocked ? cfg.color : "#495057");

                var cdn = new cc.DrawNode();
                cdn.drawRect(cc.p(cx - cw / 2, cy - chH / 2), cc.p(cx + cw / 2, cy + chH / 2), isSel ? cc.color(36, 44, 62, 245) : cc.color(20, 26, 40, 230), isSel ? 3 : 2, hexColor(borderHex));
                layer.addChild(cdn);

                var tsp = PixelArt.sprite("p1_" + cid);
                tsp.setScale(1.3);
                tsp.setPosition(cx - 68, cy + 36);
                if (!unlocked) tsp.setOpacity(95);
                layer.addChild(tsp);

                var nm = new cc.LabelTTF(cfg.name, "Microsoft YaHei", 14);
                nm.setColor(unlocked ? hexColor(cfg.color) : cc.color(140, 148, 160));
                nm.setAnchorPoint(0, 0.5);
                nm.setPosition(cx - 40, cy + 46);
                layer.addChild(nm);

                var badge = new cc.LabelTTF(isSel ? "★ 当前出战" : (unlocked ? "点击选用" : "🔒 未解锁"), "Microsoft YaHei", 11);
                badge.setColor(isSel ? cc.color(255, 209, 102) : (unlocked ? cc.color(144, 224, 239) : cc.color(210, 105, 110)));
                badge.setAnchorPoint(0, 0.5);
                badge.setPosition(cx - 40, cy + 25);
                layer.addChild(badge);

                var desc = new cc.LabelTTF(unlocked ? cfg.desc : ("解锁：" + cfg.unlockHint), "Microsoft YaHei", 11, cc.size(cw - 18, 66), cc.TEXT_ALIGNMENT_CENTER, cc.VERTICAL_TEXT_ALIGNMENT_CENTER);
                desc.setColor(unlocked ? cc.color(215, 225, 238) : cc.color(170, 178, 192));
                desc.setPosition(cx, cy - 34);
                layer.addChild(desc);

                self.buttons.push({
                    rect: cc.rect(cx - cw / 2, cy - chH / 2, cw, chH),
                    onClick: function () {
                        AudioFX.unlock();
                        if (unlocked && typeof SaveManager !== "undefined") {
                            SaveManager.selectChassis(cid);
                            AudioFX.cardPick();
                            self.rebuildTitleUI();
                        } else {
                            AudioFX.steelHit();
                        }
                    }
                });
            })(chIds[ci], ci);
        }

        // 底部简明操控栏
        var infoBg = new cc.DrawNode();
        infoBg.drawRect(cc.p(38, 30), cc.p(CFG.W - 38, 126), cc.color(22, 28, 42, 230), 2, cc.color(72, 202, 228, 145));
        layer.addChild(infoBg);

        var tips = [
            "【电脑】1P: WASD移动 · J/空格开火 · K变身/过载终结 · L切枪 · V切机甲  |  2P: 方向键 · N/1开火 · M/2变身 · ,/3切枪",
            "【手机】横屏自动启用掌机模式（支持十字键/防抽搐滞后摇杆切换 + 自动连射）；右上角随时开关 CRT 扫描线与 NES 芯片战歌",
            "【硬核法则】开局纯净坦克无白送机甲，达成5大试炼解锁重装/雷霆/要塞/工程/像素神机；受击扣25%能量，第3关后进战地工坊"
        ];
        for (var i = 0; i < tips.length; i++) {
            var lb = new cc.LabelTTF(tips[i], "Microsoft YaHei", 12);
            lb.setColor(i < 2 ? cc.color(225, 232, 240) : cc.color(255, 209, 102));
            lb.setPosition(CFG.W / 2, 104 - i * 28);
            layer.addChild(lb);
        }
    },

    // ====== 局域网双人 WebSocket 联机大厅（4 位房号建房/加入 + 内置数字键盘 + 互坑开关） ======
    openLanLobby: function () {
        var self = this;
        if (!this.lanClient && typeof NetClient !== "undefined") {
            this.lanClient = new NetClient();
            this.lanClient.on("open", function () {
                self.lanStatus = "已连接到局域网房间服！请创建房间或输入 4 位房号加入";
                self.renderLanLobby();
            });
            this.lanClient.on("room_created", function (msg) {
                self.lanStatus = "房间 [" + msg.roomCode + "] 已创建！请让队友在同一 Wi-Fi 打开本页输入房号加入";
                self.renderLanLobby();
            });
            this.lanClient.on("guest_joined", function () {
                AudioFX.awaken();
                self.lanStatus = "★ 2P 队友已加入房间！点击「开始联机出击」即可开战";
                self.renderLanLobby();
            });
            this.lanClient.on("room_joined", function (msg) {
                AudioFX.cardPick();
                self.lanStatus = "★ 已加入房间 [" + msg.roomCode + "]（2P 客机），等待房主点击开始...";
                self.renderLanLobby();
            });
            this.lanClient.on("room_error", function (msg) {
                AudioFX.steelHit();
                self.lanStatus = "错误：" + (msg.message || "加入失败");
                self.renderLanLobby();
            });
            this.lanClient.on("error", function (msg) {
                self.lanStatus = "连接失败：" + (msg.message || "请确认已运行 node server.js");
                self.renderLanLobby();
            });
            this.lanClient.on("match_started", function (msg) {
                self._lanHandedOff = true;
                AudioFX.awaken();
                cc.director.runScene(new GameScene({
                    twoPlayerMode: true,
                    isOnline: true,
                    netRole: self.lanClient.role,
                    netClient: self.lanClient,
                    seed: msg.seed,
                    friendlyFire: !!msg.friendlyFire,
                    chassisId: msg.hostChassis || "standard",
                    p2ChassisId: msg.guestChassis || "standard"
                }));
            });
            this.lanClient.connect();
        }
        this.lanLayer.setVisible(true);
        this.renderLanLobby();
    },

    renderLanLobby: function () {
        this.lanLayer.removeAllChildren();
        this.lanButtons = [];
        var self = this;
        var nc = this.lanClient;
        var ch = (typeof SaveManager !== "undefined") ? SaveManager.getSelectedChassis() : "standard";

        var dn = new cc.DrawNode();
        this.lanLayer.addChild(dn, 1);

        var title = new cc.LabelTTF("⚡ 局域网双人 WebSocket 联机大厅", "Microsoft YaHei", 26);
        title.setColor(cc.color(255, 209, 102));
        title.setPosition(CFG.W / 2, 496);
        this.lanLayer.addChild(title, 2);

        var statusLb = new cc.LabelTTF(this.lanStatus, "Microsoft YaHei", 14);
        statusLb.setColor(cc.color(144, 224, 239));
        statusLb.setPosition(CFG.W / 2, 456);
        this.lanLayer.addChild(statusLb, 2);

        // 左栏：创建房间（房主 1P）
        dn.drawRect(cc.p(46, 114), cc.p(462, 426), cc.color(20, 26, 42, 240), 2, cc.color(255, 209, 102, 200));
        var hTitle = new cc.LabelTTF("方案 A：创建房间（1P 房主权威）", "Microsoft YaHei", 18);
        hTitle.setColor(cc.color(255, 209, 102));
        hTitle.setPosition(254, 396);
        this.lanLayer.addChild(hTitle, 2);

        var codeStr = (nc && nc.role === "host" && nc.roomCode) ? nc.roomCode : "----";
        dn.drawRect(cc.p(134, 290), cc.p(374, 362), cc.color(12, 16, 26, 245), 2, cc.color(72, 202, 228));
        var codeLb = new cc.LabelTTF("房间号: " + codeStr, "Courier New", 28);
        codeLb.setColor(cc.color(255, 224, 102));
        codeLb.setPosition(254, 326);
        this.lanLayer.addChild(codeLb, 2);

        var hostInfo = new cc.LabelTTF(
            (nc && nc.role === "host")
                ? (nc.guestJoined ? "★ 2P 队友已就绪！随时可发车" : "正在等待 2P 队友输入房号加入...")
                : "手机+手机 / 电脑+手机 同 Wi-Fi 直连\n25Hz 紧凑快照 + 3帧插值 + 断线重连",
            "Microsoft YaHei", 13, cc.size(360, 54), cc.TEXT_ALIGNMENT_CENTER, cc.VERTICAL_TEXT_ALIGNMENT_CENTER
        );
        hostInfo.setColor(cc.color(215, 225, 238));
        hostInfo.setPosition(254, 250);
        this.lanLayer.addChild(hostInfo, 2);

        if (!nc || nc.role !== "host") {
            this.makeLanBtn(254, 184, 236, 44, "创建联机房间", "#38b000", function () {
                AudioFX.cardPick();
                if (nc) nc.createRoom(ch, self.friendlyFire);
            });
        } else {
            this.makeLanBtn(254, 184, 236, 44, nc.guestJoined ? "★ 开始联机出击!" : "等待 2P 加入中...", nc.guestJoined ? "#ff9f1c" : "#495057", function () {
                if (nc && nc.guestJoined) {
                    AudioFX.awaken();
                    nc.startMatch(self.customSeed || ((Date.now() & 0xFFFFFF) >>> 0), self.friendlyFire);
                } else {
                    AudioFX.steelHit();
                }
            });
        }

        this.makeLanBtn(254, 134, 236, 30, "经典互坑彩蛋：" + (self.friendlyFire ? "已开启 (友军定身/坑下水)" : "已关闭 (友军免伤)"), self.friendlyFire ? "#e85d04" : "#343a40", function () {
            AudioFX.pickup();
            self.friendlyFire = !self.friendlyFire;
            self.renderLanLobby();
        });

        // 右栏：加入房间（客机 2P）+ 内置 0~9 像素软键盘
        dn.drawRect(cc.p(498, 114), cc.p(914, 426), cc.color(20, 26, 42, 240), 2, cc.color(72, 202, 228, 200));
        var gTitle = new cc.LabelTTF("方案 B：输入房号加入（2P 客机）", "Microsoft YaHei", 18);
        gTitle.setColor(cc.color(144, 224, 239));
        gTitle.setPosition(706, 396);
        this.lanLayer.addChild(gTitle, 2);

        dn.drawRect(cc.p(586, 326), cc.p(826, 368), cc.color(12, 16, 26, 245), 2, cc.color(255, 209, 102));
        var inpLb = new cc.LabelTTF(this.lanInputCode ? this.lanInputCode : "输入 4 位数字", "Courier New", 22);
        inpLb.setColor(this.lanInputCode ? cc.color(255, 255, 255) : cc.color(115, 128, 148));
        inpLb.setPosition(706, 347);
        this.lanLayer.addChild(inpLb, 2);

        var padKeys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "清", "0", "删"];
        for (var pk = 0; pk < padKeys.length; pk++) {
            (function (label, idx) {
                var col = idx % 3, row = Math.floor(idx / 3);
                var kx = 626 + col * 80, ky = 294 - row * 34;
                self.makeLanBtn(kx, ky, 70, 28, label, (label === "清" || label === "删") ? "#6c757d" : "#2b3954", function () {
                    AudioFX.pickup();
                    if (label === "清") self.lanInputCode = "";
                    else if (label === "删") self.lanInputCode = self.lanInputCode.slice(0, -1);
                    else if (self.lanInputCode.length < 4) self.lanInputCode += label;
                    self.renderLanLobby();
                });
            })(padKeys[pk], pk);
        }

        this.makeLanBtn(706, 144, 236, 40, "加入该房间 (2P)", "#0096c7", function () {
            AudioFX.cardPick();
            if (nc && self.lanInputCode.length >= 4) nc.joinRoom(self.lanInputCode, ch);
            else {
                self.lanStatus = "请先输入完整的 4 位数字房间号！";
                self.renderLanLobby();
            }
        });

        var addr = (typeof window !== "undefined" && window.location) ? window.location.origin : "http://localhost:8080";
        var foot = new cc.LabelTTF("当前联机地址：" + addr + " （同一 Wi-Fi 下手机扫码/输入局域网 IP 即可连入）", "Microsoft YaHei", 12);
        foot.setColor(cc.color(190, 205, 224));
        foot.setPosition(360, 62);
        this.lanLayer.addChild(foot, 2);

        this.makeLanBtn(820, 62, 160, 38, "返回主菜单 (ESC)", "#d90429", function () {
            AudioFX.pickup();
            if (self.lanClient) { self.lanClient.disconnect(); self.lanClient = null; }
            self.lanLayer.setVisible(false);
        });
    },

    makeLanBtn: function (x, y, w, h, text, hex, onClick) {
        var dn = new cc.DrawNode();
        dn.drawRect(cc.p(x - w / 2, y - h / 2), cc.p(x + w / 2, y + h / 2), hexColor(hex, 225), 2, cc.color(255, 255, 255, 215));
        this.lanLayer.addChild(dn, 2);
        var lb = new cc.LabelTTF(text, "Microsoft YaHei", h >= 38 ? 15 : 12);
        lb.setColor(cc.color(255, 255, 255));
        lb.setPosition(x, y);
        this.lanLayer.addChild(lb, 3);
        this.lanButtons.push({ rect: cc.rect(x - w / 2, y - h / 2, w, h), onClick: onClick });
    },

    openCodex: function (tab) {
        this.codexTab = tab || "weapons";
        this.codexLayer.removeAllChildren();
        this.codexButtons = [];
        var self = this;
        var save = (typeof SaveManager !== "undefined") ? SaveManager.ensureLoaded() : { codex: { superWeapons: {}, mechs: {}, enemies: {} } };
        var sum = (typeof SaveManager !== "undefined") ? SaveManager.getCodexSummary() : { superWeapons: 0, mechs: 0, enemies: 0 };

        var title = new cc.LabelTTF("★ 像素档案图鉴", "Microsoft YaHei", 24);
        title.setColor(cc.color(255, 209, 102));
        title.setPosition(136, 502);
        this.codexLayer.addChild(title);

        var tabs = [
            { id: "weapons", label: "超武兵器谱 (" + sum.superWeapons + "/12)", x: 356 },
            { id: "mechs", label: "机甲试炼墙 (" + sum.mechs + "/5)", x: 544 },
            { id: "enemies", label: "敌军档案 (" + sum.enemies + "/9)", x: 722 }
        ];
        for (var t = 0; t < tabs.length; t++) {
            (function (tb) {
                var active = self.codexTab === tb.id;
                self.makeCodexBtn(tb.x, 502, 174, 32, tb.label, active ? "#ff9f1c" : "#2b354a", function () {
                    AudioFX.pickup();
                    self.openCodex(tb.id);
                });
            })(tabs[t]);
        }
        this.makeCodexBtn(884, 502, 96, 32, "关闭 ESC", "#d90429", function () {
            AudioFX.pickup();
            self.codexLayer.setVisible(false);
        });

        var dn = new cc.DrawNode();
        this.codexLayer.addChild(dn, 1);

        if (this.codexTab === "weapons") {
            // 12 把金色超武（4列 × 3行）
            var list = [];
            for (var wi = 0; wi < WEAPONS_DATA.IDS.length; wi++) {
                var wDef = WEAPONS_DATA[WEAPONS_DATA.IDS[wi]];
                var bks = ["A", "B"];
                for (var bi = 0; bi < bks.length; bi++) {
                    var br = wDef.branches[bks[bi]];
                    list.push({
                        id: br.awake.id,
                        name: br.awake.name,
                        recipe: br.name + " + " + (WEAPONS_DATA.MOD_TITLES[br.resonanceMod] || ""),
                        desc: br.awake.desc
                    });
                }
            }
            var wW = 216, wH = 132, wGapX = 12, wGapY = 12;
            var startX = CFG.W / 2 - (wW * 4 + wGapX * 3) / 2 + wW / 2;
            for (var i = 0; i < list.length; i++) {
                var item = list[i];
                var col = i % 4, row = Math.floor(i / 4);
                var cx = startX + col * (wW + wGapX), cy = 398 - row * (wH + wGapY);
                var got = !!save.codex.superWeapons[item.id];
                dn.drawRect(cc.p(cx - wW / 2, cy - wH / 2), cc.p(cx + wW / 2, cy + wH / 2), got ? cc.color(42, 34, 18, 240) : cc.color(20, 26, 38, 225), 2, got ? cc.color(255, 209, 102) : cc.color(75, 90, 112));

                var nLb = new cc.LabelTTF((got ? "★ " : "？ ") + item.name, "Microsoft YaHei", 14);
                nLb.setColor(got ? cc.color(255, 224, 102) : cc.color(160, 170, 188));
                nLb.setPosition(cx, cy + 44);
                this.codexLayer.addChild(nLb, 2);

                var rLb = new cc.LabelTTF(item.recipe, "Microsoft YaHei", 11);
                rLb.setColor(got ? cc.color(144, 224, 239) : cc.color(120, 134, 154));
                rLb.setPosition(cx, cy + 18);
                this.codexLayer.addChild(rLb, 2);

                var dLb = new cc.LabelTTF(got ? item.desc : "局内达成共鸣觉醒后点亮兵器谱", "Microsoft YaHei", 11, cc.size(wW - 18, 62), cc.TEXT_ALIGNMENT_CENTER, cc.VERTICAL_TEXT_ALIGNMENT_CENTER);
                dLb.setColor(got ? cc.color(220, 228, 240) : cc.color(125, 135, 150));
                dLb.setPosition(cx, cy - 28);
                this.codexLayer.addChild(dLb, 2);
            }
        } else if (this.codexTab === "mechs") {
            // 5 大试炼机甲勋章墙
            var fIds = ["mech", "hover", "siege", "engineer", "god_mech"];
            var mW = 172, mH = 340, mGap = 12;
            var mStartX = CFG.W / 2 - (mW * 5 + mGap * 4) / 2 + mW / 2;
            for (var m = 0; m < fIds.length; m++) {
                var fid = fIds[m];
                var fc = CFG.FORMS[fid];
                var unlocked = !!save.codex.mechs[fid];
                var mx = mStartX + m * (mW + mGap), my = 252;
                dn.drawRect(cc.p(mx - mW / 2, my - mH / 2), cc.p(mx + mW / 2, my + mH / 2), unlocked ? cc.color(30, 38, 56, 245) : cc.color(18, 22, 34, 230), unlocked ? 3 : 2, unlocked ? hexColor(fc.color) : cc.color(75, 86, 108));

                var sp = PixelArt.sprite("form_" + fid);
                sp.setScale(2.0);
                sp.setPosition(mx, my + 100);
                if (!unlocked) sp.setOpacity(85);
                this.codexLayer.addChild(sp, 2);

                var mn = new cc.LabelTTF(fc.name, "Microsoft YaHei", 14);
                mn.setColor(unlocked ? hexColor(fc.color) : cc.color(155, 165, 180));
                mn.setPosition(mx, my + 34);
                this.codexLayer.addChild(mn, 2);

                var mb = new cc.LabelTTF(unlocked ? "★ 试炼勋章已点亮" : "🔒 试炼未完成", "Microsoft YaHei", 11);
                mb.setColor(unlocked ? cc.color(255, 209, 102) : cc.color(200, 100, 110));
                mb.setPosition(mx, my + 8);
                this.codexLayer.addChild(mb, 2);

                var md = new cc.LabelTTF("试炼条件：\n" + (fc.trialDesc || ""), "Microsoft YaHei", 11, cc.size(mW - 18, 120), cc.TEXT_ALIGNMENT_CENTER, cc.VERTICAL_TEXT_ALIGNMENT_CENTER);
                md.setColor(cc.color(210, 222, 238));
                md.setPosition(mx, my - 78);
                this.codexLayer.addChild(md, 2);
            }
        } else {
            // 9 大敌军与 Boss 档案（3列 × 3行）
            var eIds = ["scout", "shield", "bomber", "pyro", "sniper", "mortar", "medic", "boss_titan", "boss_mothership"];
            var eW = 290, eH = 132, eGapX = 14, eGapY = 12;
            var eStartX = CFG.W / 2 - (eW * 3 + eGapX * 2) / 2 + eW / 2;
            for (var ei = 0; ei < eIds.length; ei++) {
                var eid = eIds[ei];
                var ec = ENEMIES_DATA[eid];
                var rec = save.codex.enemies[eid];
                var seen = !!rec;
                var colE = ei % 3, rowE = Math.floor(ei / 3);
                var ex = eStartX + colE * (eW + eGapX), ey = 398 - rowE * (eH + eGapY);
                dn.drawRect(cc.p(ex - eW / 2, ey - eH / 2), cc.p(ex + eW / 2, ey + eH / 2), seen ? cc.color(24, 32, 48, 240) : cc.color(18, 22, 32, 225), 2, seen ? hexColor(ec.color) : cc.color(70, 82, 102));

                var esp = PixelArt.sprite("enemy_" + eid);
                esp.setScale(ec.isBoss ? 0.95 : 1.5);
                esp.setPosition(ex - 104, ey + 6);
                if (!seen) esp.setOpacity(75);
                this.codexLayer.addChild(esp, 2);

                var enLb = new cc.LabelTTF(ec.name + (ec.isBoss ? " [BOSS]" : ""), "Microsoft YaHei", 15);
                enLb.setColor(seen ? hexColor(ec.color) : cc.color(145, 155, 170));
                enLb.setAnchorPoint(0, 0.5);
                enLb.setPosition(ex - 62, ey + 34);
                this.codexLayer.addChild(enLb, 2);

                var statLb = new cc.LabelTTF("HP:" + ec.hp + " · 分值:" + ec.score + " · 击杀:" + (rec ? rec.kills : 0), "Microsoft YaHei", 11);
                statLb.setColor(cc.color(255, 209, 102));
                statLb.setAnchorPoint(0, 0.5);
                statLb.setPosition(ex - 62, ey + 8);
                this.codexLayer.addChild(statLb, 2);

                var roleDesc = eid === "scout" ? "高速游击、草丛侧翼绕后"
                    : (eid === "shield" ? "正面重盾减伤75%，宜跳弹打背"
                    : (eid === "bomber" ? "红白警报高速冲锋3×3自爆拆墙"
                    : (eid === "pyro" ? "喷火点燃草丛、引爆油桶并融冰"
                    : (eid === "sniper" ? "1.2s红线锁定穿砖瞬发激光"
                    : (eid === "mortar" ? "隔墙抛物线轰炸，地面红圈预警"
                    : (eid === "medic" ? "追踪低血友军持续加血套盾"
                    : (eid === "boss_titan" ? "正面0.2x厚甲/尾部2.0x弱点/推墙冲锋" : "三部位解体/传送带反转/12连爆")))))));
                var edLb = new cc.LabelTTF(roleDesc, "Microsoft YaHei", 11, cc.size(196, 46), cc.TEXT_ALIGNMENT_LEFT, cc.VERTICAL_TEXT_ALIGNMENT_CENTER);
                edLb.setColor(cc.color(205, 218, 232));
                edLb.setAnchorPoint(0, 0.5);
                edLb.setPosition(ex - 62, ey - 28);
                this.codexLayer.addChild(edLb, 2);
            }
        }

        this.codexLayer.setVisible(true);
    },

    makeCodexBtn: function (x, y, w, h, text, hex, onClick) {
        var dn = new cc.DrawNode();
        dn.drawRect(cc.p(x - w / 2, y - h / 2), cc.p(x + w / 2, y + h / 2), hexColor(hex, 225), 2, cc.color(255, 255, 255, 220));
        this.codexLayer.addChild(dn, 2);
        var lb = new cc.LabelTTF(text, "Microsoft YaHei", 13);
        lb.setColor(cc.color(255, 255, 255));
        lb.setPosition(x, y);
        this.codexLayer.addChild(lb, 3);
        this.codexButtons.push({ rect: cc.rect(x - w / 2, y - h / 2, w, h), onClick: onClick });
    },

    makeSmallBtn: function (parent, x, y, w, h, text, hex, onClick) {
        var dn = new cc.DrawNode();
        dn.drawRect(cc.p(x - w / 2, y - h / 2), cc.p(x + w / 2, y + h / 2), hexColor(hex, 215), 2, cc.color(255, 255, 255, 210));
        parent.addChild(dn);
        var lb = new cc.LabelTTF(text, "Microsoft YaHei", 12);
        lb.setColor(cc.color(255, 255, 255));
        lb.setPosition(x, y);
        parent.addChild(lb);
        this.buttons.push({ rect: cc.rect(x - w / 2, y - h / 2, w, h), onClick: onClick });
    },

    makeButton: function (parent, x, y, w, h, text, hex, onClick) {
        var dn = new cc.DrawNode();
        var col = hexColor(hex);
        dn.drawRect(cc.p(x - w / 2, y - h / 2), cc.p(x + w / 2, y + h / 2), cc.color(col.r, col.g, col.b, 220), 3, cc.color(255, 255, 255, 230));
        parent.addChild(dn);
        var lb = new cc.LabelTTF(text, "Microsoft YaHei", 19);
        lb.setColor(cc.color(255, 255, 255));
        lb.setPosition(x, y);
        parent.addChild(lb);
        this.buttons.push({ rect: cc.rect(x - w / 2, y - h / 2, w, h), onClick: onClick });
    },

    bindEvents: function () {
        var self = this;
        var isDev = (typeof window !== "undefined" && window.location && window.location.search.indexOf("dev=1") !== -1);
        cc.eventManager.addListener({
            event: cc.EventListener.TOUCH_ONE_BY_ONE,
            swallowTouches: true,
            onTouchBegan: function (touch) {
                var loc = touch.getLocation();
                if (self.lanLayer.isVisible()) {
                    for (var l = 0; l < self.lanButtons.length; l++) {
                        if (cc.rectContainsPoint(self.lanButtons[l].rect, loc)) {
                            self.lanButtons[l].onClick();
                            return true;
                        }
                    }
                    return true;
                }
                if (self.codexLayer.isVisible()) {
                    for (var c = 0; c < self.codexButtons.length; c++) {
                        if (cc.rectContainsPoint(self.codexButtons[c].rect, loc)) {
                            self.codexButtons[c].onClick();
                            return true;
                        }
                    }
                    return true;
                }
                for (var j = 0; j < self.buttons.length; j++) {
                    if (cc.rectContainsPoint(self.buttons[j].rect, loc)) {
                        self.buttons[j].onClick();
                        return true;
                    }
                }
                return false;
            }
        }, this);

        cc.eventManager.addListener({
            event: cc.EventListener.KEYBOARD,
            onKeyPressed: function (keyCode) {
                AudioFX.unlock();
                if (self.lanLayer.isVisible()) {
                    if (keyCode === cc.KEY.escape) {
                        if (self.lanClient) { self.lanClient.disconnect(); self.lanClient = null; }
                        self.lanLayer.setVisible(false);
                    } else if (keyCode >= 48 && keyCode <= 57 && self.lanInputCode.length < 4) {
                        self.lanInputCode += String(keyCode - 48);
                        self.renderLanLobby();
                    } else if (keyCode >= 96 && keyCode <= 105 && self.lanInputCode.length < 4) {
                        self.lanInputCode += String(keyCode - 96);
                        self.renderLanLobby();
                    } else if (keyCode === cc.KEY.backspace) {
                        self.lanInputCode = self.lanInputCode.slice(0, -1);
                        self.renderLanLobby();
                    }
                    return;
                }
                if (self.codexLayer.isVisible()) {
                    if (keyCode === cc.KEY.escape) self.codexLayer.setVisible(false);
                    else if (keyCode === 49) self.openCodex("weapons");
                    else if (keyCode === 50) self.openCodex("mechs");
                    else if (keyCode === 51) self.openCodex("enemies");
                    return;
                }
                if (isDev && keyCode === 115 && typeof SaveManager !== "undefined") { // F4: 解锁全底盘与示例图鉴预览
                    ["ghost", "sapper", "overdrive"].forEach(function (c) { SaveManager.unlockChassis(c); });
                    SaveManager.recordSuperWeapon("metal_storm");
                    SaveManager.recordSuperWeapon("prismatic_deathray");
                    SaveManager.recordSuperWeapon("storm_matrix");
                    SaveManager.recordMechUnlocked("mech");
                    SaveManager.recordMechUnlocked("god_mech");
                    SaveManager.recordEnemyKill("boss_titan", true, false);
                    SaveManager.recordEnemyKill("boss_mothership", true, false);
                    AudioFX.awaken();
                    self.rebuildTitleUI();
                    return;
                }
                var ch = (typeof SaveManager !== "undefined") ? SaveManager.getSelectedChassis() : "standard";
                if (keyCode === cc.KEY.enter || keyCode === cc.KEY.space || keyCode === 49) {
                    AudioFX.cardPick();
                    cc.director.runScene(new GameScene({ twoPlayerMode: false, chassisId: ch, seed: self.customSeed || undefined }));
                } else if (keyCode === 50) {
                    AudioFX.cardPick();
                    cc.director.runScene(new GameScene({ twoPlayerMode: true, friendlyFire: self.friendlyFire, chassisId: ch, seed: self.customSeed || undefined }));
                } else if (keyCode === 51) {
                    AudioFX.cardPick();
                    cc.director.runScene(new GameScene({ twoPlayerMode: false, chassisId: ch, seed: PRNG.dailySeed(), isDaily: true }));
                }
            }
        }, this);
    }
});

// ==========================================
// 2. 战斗 HUD（Dirty Check）+ 掌机触控 + 选卡/结算弹窗
// ==========================================
var GameUI = function (sceneLayer, sim, inputMgr) {
    this.sceneLayer = sceneLayer;
    this.sim = sim;
    this.inputMgr = inputMgr;
    this.root = new cc.Node();
    sceneLayer.addChild(this.root, 30);

    this.showGamepad = !!cc.sys.isMobile || ("ontouchstart" in window && window.innerWidth <= 1024);
    this.padMode = (typeof SaveManager !== "undefined") ? (SaveManager.getSettings().padMode || "dpad") : "dpad";
    this.stickCenter = { x: 96, y: 112 };
    this.stickKnob = { x: 96, y: 112 };
    this.lastStickDir = -1;
    this.activeTouches = {};

    this.buildHUD();
    this.buildGamepad();
    this.buildModals();
    this.bindTouchEvents();
};

GameUI.prototype.buildHUD = function () {
    var frame = new cc.DrawNode();
    frame.drawRect(cc.p(0, 492), cc.p(CFG.W, CFG.H), cc.color(14, 18, 28, 245), 0);
    frame.drawRect(cc.p(0, 0), cc.p(80, 492), cc.color(16, 21, 32, 245), 0);
    frame.drawRect(cc.p(880, 0), cc.p(CFG.W, 492), cc.color(16, 21, 32, 245), 0);
    frame.drawRect(cc.p(80, 0), cc.p(880, 12), cc.color(14, 18, 28, 245), 0);
    frame.drawRect(cc.p(CFG.BOARD_X - 2, CFG.BOARD_Y - 2), cc.p(CFG.BOARD_X + CFG.BOARD_W + 2, CFG.BOARD_Y + CFG.BOARD_H + 2), cc.color(0, 0, 0, 0), 2, cc.color(72, 202, 228, 180));
    this.root.addChild(frame, 1);

    this.lblStage = new cc.LabelTTF("", "Microsoft YaHei", 16);
    this.lblStage.setColor(cc.color(255, 209, 102));
    this.lblStage.setAnchorPoint(0, 0.5);
    this.lblStage.setPosition(14, 516);
    this.root.addChild(this.lblStage, 2);

    this.lblGoal = new cc.LabelTTF("", "Microsoft YaHei", 14);
    this.lblGoal.setColor(cc.color(144, 224, 239));
    this.lblGoal.setPosition(CFG.W / 2, 516);
    this.root.addChild(this.lblGoal, 2);

    this.lblScore = new cc.LabelTTF("", "Microsoft YaHei", 13);
    this.lblScore.setColor(cc.color(255, 255, 255));
    this.lblScore.setAnchorPoint(1, 0.5);
    this.lblScore.setPosition(764, 516);
    this.root.addChild(this.lblScore, 2);

    this.btnPadToggleRect = cc.rect(772, 501, 44, 28);
    this.btnCrtRect = cc.rect(820, 501, 42, 28);
    this.btnBgmRect = cc.rect(866, 501, 42, 28);
    this.btnMuteRect = cc.rect(912, 501, 42, 28);
    this.topBtnsDraw = new cc.DrawNode();
    this.root.addChild(this.topBtnsDraw, 2);

    this.lblPadBtn = new cc.LabelTTF("掌机", "Microsoft YaHei", 11);
    this.lblPadBtn.setPosition(794, 515);
    this.root.addChild(this.lblPadBtn, 3);

    this.lblCrtBtn = new cc.LabelTTF("CRT", "Microsoft YaHei", 11);
    this.lblCrtBtn.setPosition(841, 515);
    this.root.addChild(this.lblCrtBtn, 3);

    this.lblBgmBtn = new cc.LabelTTF("音乐", "Microsoft YaHei", 11);
    this.lblBgmBtn.setPosition(887, 515);
    this.root.addChild(this.lblBgmBtn, 3);

    this.lblMuteBtn = new cc.LabelTTF("音效", "Microsoft YaHei", 11);
    this.lblMuteBtn.setPosition(933, 515);
    this.root.addChild(this.lblMuteBtn, 3);

    this.sideDraw = new cc.DrawNode();
    this.root.addChild(this.sideDraw, 2);

    this.lblP1 = new cc.LabelTTF("1P", "Microsoft YaHei", 12);
    this.lblP1.setColor(cc.color(112, 224, 0));
    this.lblP1.setPosition(40, 470);
    this.root.addChild(this.lblP1, 3);

    this.lblP1Info = new cc.LabelTTF("", "Microsoft YaHei", 10);
    this.lblP1Info.setColor(cc.color(230, 235, 240));
    this.lblP1Info.setPosition(40, 326);
    this.root.addChild(this.lblP1Info, 3);

    this.lblP2 = new cc.LabelTTF("词条", "Microsoft YaHei", 12);
    this.lblP2.setColor(cc.color(72, 202, 228));
    this.lblP2.setPosition(920, 470);
    this.root.addChild(this.lblP2, 3);

    this.lblP2Info = new cc.LabelTTF("", "Microsoft YaHei", 10);
    this.lblP2Info.setColor(cc.color(230, 235, 240));
    this.lblP2Info.setPosition(920, 326);
    this.root.addChild(this.lblP2Info, 3);

    this.bossBarDraw = new cc.DrawNode();
    this.root.addChild(this.bossBarDraw, 4);
    this.lblBossBar = new cc.LabelTTF("", "Microsoft YaHei", 12);
    this.lblBossBar.setPosition(CFG.W / 2, 473);
    this.root.addChild(this.lblBossBar, 5);
};

GameUI.prototype.buildGamepad = function () {
    this.padNode = new cc.Node();
    this.root.addChild(this.padNode, 10);

    // 十字键子层 & 滑控滞后摇杆子层（可一键切换！）
    this.dpadNode = new cc.Node();
    this.padNode.addChild(this.dpadNode, 1);
    var dn = new cc.DrawNode();
    this.dpadNode.addChild(dn);

    var cx = this.stickCenter.x, cy = this.stickCenter.y, s = 46;
    this.dpadRects = [
        { dir: CFG.DIR.UP, rect: cc.rect(cx - s / 2, cy + s / 2, s, s), label: "▲" },
        { dir: CFG.DIR.RIGHT, rect: cc.rect(cx + s / 2, cy - s / 2, s, s), label: "▶" },
        { dir: CFG.DIR.DOWN, rect: cc.rect(cx - s / 2, cy - s * 1.5, s, s), label: "▼" },
        { dir: CFG.DIR.LEFT, rect: cc.rect(cx - s * 1.5, cy - s / 2, s, s), label: "◀" }
    ];
    for (var i = 0; i < this.dpadRects.length; i++) {
        var r = this.dpadRects[i].rect;
        dn.drawRect(cc.p(r.x, r.y), cc.p(r.x + r.width, r.y + r.height), cc.color(30, 38, 56, 155), 2, cc.color(144, 224, 239, 180));
        var lb = new cc.LabelTTF(this.dpadRects[i].label, "Microsoft YaHei", 18);
        lb.setColor(cc.color(255, 255, 255, 210));
        lb.setPosition(r.x + r.width / 2, r.y + r.height / 2);
        this.dpadNode.addChild(lb);
    }

    // 四向滞后摇杆动态绘制层
    this.stickDraw = new cc.DrawNode();
    this.padNode.addChild(this.stickDraw, 2);

    // 左侧模式切换小胶囊（十字 / 摇杆）
    this.btnPadModeRect = cc.rect(52, 198, 88, 24);
    this.padDynDraw = new cc.DrawNode();
    this.padNode.addChild(this.padDynDraw, 3);
    this.lblPadMode = new cc.LabelTTF("十字键", "Microsoft YaHei", 11);
    this.lblPadMode.setPosition(96, 210);
    this.padNode.addChild(this.lblPadMode, 4);

    // 右侧技能区：开火 / 变身（蓄满脉冲发光）/ 切枪 / 自动连射
    var rdn = new cc.DrawNode();
    this.padNode.addChild(rdn, 1);
    this.actionBtns = [
        { id: "fire", x: 874, y: 92, r: 36, label: "开火", color: "#e63946" },
        { id: "transform", x: 802, y: 146, r: 28, label: "变身", color: "#ff9f1c" },
        { id: "swap", x: 886, y: 176, r: 26, label: "切枪", color: "#0096c7" }
    ];
    for (var j = 0; j < this.actionBtns.length; j++) {
        var b = this.actionBtns[j];
        rdn.drawDot(cc.p(b.x, b.y), b.r, hexColor(b.color, 175));
        rdn.drawCircle(cc.p(b.x, b.y), b.r, 0, 20, false, 2, cc.color(255, 255, 255, 210));
        var bl = new cc.LabelTTF(b.label, "Microsoft YaHei", b.id === "fire" ? 17 : 12);
        bl.setColor(cc.color(255, 255, 255));
        bl.setPosition(b.x, b.y);
        this.padNode.addChild(bl, 4);
        if (b.id === "swap") this.lblSwapBtn = bl;
    }

    this.btnAutoFireRect = cc.rect(818, 212, 92, 24);
    this.lblAutoFire = new cc.LabelTTF("自动连射", "Microsoft YaHei", 11);
    this.lblAutoFire.setPosition(864, 224);
    this.padNode.addChild(this.lblAutoFire, 4);

    this.dpadNode.setVisible(this.padMode === "dpad");
    this.padNode.setVisible(this.showGamepad);
};

GameUI.prototype.buildModals = function () {
    this.cardLayer = new cc.LayerColor(cc.color(8, 11, 18, 215), CFG.W, CFG.H);
    this.cardLayer.setVisible(false);
    this.root.addChild(this.cardLayer, 20);
    this.cardRects = [];

    this.workshopLayer = new cc.LayerColor(cc.color(10, 14, 24, 230), CFG.W, CFG.H);
    this.workshopLayer.setVisible(false);
    this.root.addChild(this.workshopLayer, 22);
    this.workshopRects = [];
    this.workshopLeaveRect = null;

    this.endLayer = new cc.LayerColor(cc.color(8, 11, 18, 220), CFG.W, CFG.H);
    this.endLayer.setVisible(false);
    this.root.addChild(this.endLayer, 25);
    this.endBtnRects = [];
};

GameUI.prototype.showWorkshop = function (data, onBuy, onLeave) {
    this.workshopLayer.removeAllChildren();
    this.workshopRects = [];
    this.onWorkshopBuy = onBuy;
    this.onWorkshopLeave = onLeave;

    var title = new cc.LabelTTF("⚙ 战地工坊休整站 · 第 " + (data.stage || 3) + " 关战后整备", "Microsoft YaHei", 24);
    title.setColor(cc.color(255, 209, 102));
    title.setPosition(CFG.W / 2, 480);
    this.workshopLayer.addChild(title);

    var scrapLb = new cc.LabelTTF("当前废铁齿轮：⚙ " + (data.scrap || 0) + "  （点击卡片 或 按 1~4 购买）", "Microsoft YaHei", 16);
    scrapLb.setColor(cc.color(144, 224, 239));
    scrapLb.setPosition(CFG.W / 2, 444);
    this.workshopLayer.addChild(scrapLb);

    var items = data.items || [];
    var cardW = 200, cardH = 264, gap = 18;
    var startX = CFG.W / 2 - (cardW * items.length + gap * (items.length - 1)) / 2 + cardW / 2;

    for (var i = 0; i < items.length; i++) {
        var it = items[i];
        var canAfford = (data.scrap || 0) >= it.cost;
        var cx = startX + i * (cardW + gap), cy = 278;
        var borderHex = canAfford ? (it.color || "#ffd166") : "#495057";

        var dn = new cc.DrawNode();
        dn.drawRect(cc.p(cx - cardW / 2, cy - cardH / 2), cc.p(cx + cardW / 2, cy + cardH / 2), canAfford ? cc.color(24, 32, 48, 245) : cc.color(20, 22, 28, 220), 3, hexColor(borderHex));
        dn.drawRect(cc.p(cx - cardW / 2 + 12, cy + 68), cc.p(cx + cardW / 2 - 12, cy + 108), hexColor(borderHex, canAfford ? 65 : 30), 1, hexColor(borderHex, 190));
        this.workshopLayer.addChild(dn);

        var costLb = new cc.LabelTTF("⚙ " + it.cost + (canAfford ? "" : " (不足)"), "Microsoft YaHei", 15);
        costLb.setColor(canAfford ? cc.color(255, 209, 102) : cc.color(170, 90, 95));
        costLb.setPosition(cx, cy + 88);
        this.workshopLayer.addChild(costLb);

        var nameLb = new cc.LabelTTF(it.title, "Microsoft YaHei", 17);
        nameLb.setColor(canAfford ? cc.color(255, 255, 255) : cc.color(140, 148, 160));
        nameLb.setPosition(cx, cy + 36);
        this.workshopLayer.addChild(nameLb);

        var descLb = new cc.LabelTTF(it.desc, "Microsoft YaHei", 12, cc.size(cardW - 24, 100), cc.TEXT_ALIGNMENT_CENTER, cc.VERTICAL_TEXT_ALIGNMENT_CENTER);
        descLb.setColor(cc.color(200, 214, 230));
        descLb.setPosition(cx, cy - 30);
        this.workshopLayer.addChild(descLb);

        var keyLb = new cc.LabelTTF("按 " + (i + 1) + " 购买", "Microsoft YaHei", 12);
        keyLb.setColor(canAfford ? hexColor(borderHex) : cc.color(110, 118, 130));
        keyLb.setPosition(cx, cy - 108);
        this.workshopLayer.addChild(keyLb);

        this.workshopRects.push(cc.rect(cx - cardW / 2, cy - cardH / 2, cardW, cardH));
    }

    var bx = CFG.W / 2, by = 78, bw = 290, bh = 50;
    var bdn = new cc.DrawNode();
    bdn.drawRect(cc.p(bx - bw / 2, by - bh / 2), cc.p(bx + bw / 2, by + bh / 2), cc.color(56, 176, 0, 230), 3, cc.color(255, 255, 255, 235));
    this.workshopLayer.addChild(bdn);
    var blb = new cc.LabelTTF("整备完毕 · 进军第 " + ((data.stage || 3) + 1) + " 关 (空格)", "Microsoft YaHei", 17);
    blb.setColor(cc.color(255, 255, 255));
    blb.setPosition(bx, by);
    this.workshopLayer.addChild(blb);
    this.workshopLeaveRect = cc.rect(bx - bw / 2, by - bh / 2, bw, bh);

    this.workshopLayer.setVisible(true);
};

GameUI.prototype.hideWorkshop = function () {
    this.workshopLayer.setVisible(false);
};

GameUI.prototype.showRoguelikeCards = function (cards, onPick, titleText) {
    this.isDualDraftMode = false;
    this.dualCardHits = [];
    this.cardLayer.removeAllChildren();
    this.cardRects = [];
    this.onCardPick = onPick;

    var title = new cc.LabelTTF(titleText || "关卡突破！选择一项肉鸽强化（点击卡片 或 按 1 / 2 / 3）", "Microsoft YaHei", 22);
    title.setColor(cc.color(255, 209, 102));
    title.setPosition(CFG.W / 2, 476);
    this.cardLayer.addChild(title);

    var cardW = 258, cardH = 336, gap = 24;
    var startX = CFG.W / 2 - (cardW * 3 + gap * 2) / 2 + cardW / 2;

    for (var i = 0; i < cards.length; i++) {
        var c = cards[i];
        var cx = startX + i * (cardW + gap), cy = 264;
        var isAwake = c.type === "weapon_awake" || c.rarity === "legendary";
        var isBranch = c.type === "weapon_branch" || c.rarity === "branch";
        var isUpgrade = c.type === "weapon_upgrade" || c.rarity === "upgrade";

        var borderHex = isAwake ? "#ffd166"
            : (isBranch ? "#c77dff"
            : (isUpgrade ? "#4cc9f0"
            : (c.rarity === "epic" ? "#ff9f1c" : (c.rarity === "rare" ? "#4cc9f0" : "#adb5bd"))));

        var tagText = isAwake ? "【★ 金色超武觉醒 Lv.4】"
            : (isBranch ? "【Lv.3 分支进化】"
            : (isUpgrade ? "【Lv.2 精良进阶】"
            : (c.type === "weapon" ? "【解锁特色武器】" : (c.type === "form" ? "【变身形态】" : "【肉鸽词条】"))));

        var dn = new cc.DrawNode();
        var bgCol = isAwake ? cc.color(42, 32, 16, 250) : cc.color(22, 28, 42, 245);
        dn.drawRect(cc.p(cx - cardW / 2, cy - cardH / 2), cc.p(cx + cardW / 2, cy + cardH / 2), bgCol, isAwake ? 4 : 3, hexColor(borderHex));
        if (isAwake) {
            dn.drawRect(cc.p(cx - cardW / 2 - 4, cy - cardH / 2 - 4), cc.p(cx + cardW / 2 + 4, cy + cardH / 2 + 4), cc.color(0, 0, 0, 0), 2, cc.color(255, 224, 102, 165));
        }
        dn.drawRect(cc.p(cx - cardW / 2 + 12, cy + 94), cc.p(cx + cardW / 2 - 12, cy + 138), hexColor(borderHex, isAwake ? 85 : 50), 1, hexColor(borderHex, 190));

        // 底部超武共鸣配方条
        if (c.recipeHint) {
            var hotRecipe = c.recipeHint.indexOf("★") === 0 || c.recipeHint.indexOf("⚡") === 0;
            dn.drawRect(
                cc.p(cx - cardW / 2 + 10, cy - 124),
                cc.p(cx + cardW / 2 - 10, cy - 72),
                hotRecipe ? cc.color(62, 46, 16, 230) : cc.color(16, 22, 34, 220),
                1,
                hotRecipe ? cc.color(255, 209, 102, 220) : cc.color(90, 115, 145, 150)
            );
        }
        this.cardLayer.addChild(dn);

        var idxLb = new cc.LabelTTF("按 " + (i + 1) + " 选择", "Microsoft YaHei", 13);
        idxLb.setColor(isAwake ? cc.color(255, 209, 102) : cc.color(200, 210, 225));
        idxLb.setPosition(cx, cy - 144);
        this.cardLayer.addChild(idxLb);

        var tagLb = new cc.LabelTTF(tagText, "Microsoft YaHei", 13);
        tagLb.setColor(hexColor(borderHex));
        tagLb.setPosition(cx, cy + 116);
        this.cardLayer.addChild(tagLb);

        var nameLb = new cc.LabelTTF(c.title, "Microsoft YaHei", 19);
        nameLb.setColor(isAwake ? cc.color(255, 232, 133) : cc.color(255, 255, 255));
        nameLb.setPosition(cx, cy + 56);
        this.cardLayer.addChild(nameLb);

        var descLb = new cc.LabelTTF(c.desc, "Microsoft YaHei", 13, cc.size(cardW - 30, 96), cc.TEXT_ALIGNMENT_CENTER, cc.VERTICAL_TEXT_ALIGNMENT_CENTER);
        descLb.setColor(cc.color(210, 222, 236));
        descLb.setPosition(cx, cy - 12);
        this.cardLayer.addChild(descLb);

        if (c.recipeHint) {
            var hot = c.recipeHint.indexOf("★") === 0 || c.recipeHint.indexOf("⚡") === 0;
            var recLb = new cc.LabelTTF(c.recipeHint, "Microsoft YaHei", 11, cc.size(cardW - 28, 46), cc.TEXT_ALIGNMENT_CENTER, cc.VERTICAL_TEXT_ALIGNMENT_CENTER);
            recLb.setColor(hot ? cc.color(255, 209, 102) : cc.color(144, 224, 239));
            recLb.setPosition(cx, cy - 98);
            this.cardLayer.addChild(recLb);
        }

        this.cardRects.push(cc.rect(cx - cardW / 2, cy - cardH / 2, cardW, cardH));
    }
    this.cardLayer.setVisible(true);
};

// 双人本地独立三选一界面（上排 1P 按 1/2/3，下排 2P 按 7/8/9，各自独立构筑！）
GameUI.prototype.showDualDraftCards = function (cardsByPlayer, readyMask, onDualPick, titleText) {
    this.isDualDraftMode = true;
    this.cardLayer.removeAllChildren();
    this.cardRects = [];
    this.dualCardHits = [];
    this.onDualCardPick = onDualPick;

    var title = new cc.LabelTTF(titleText || "双人独立构筑！1P (1/2/3) 与 2P (7/8/9) 各自三选一", "Microsoft YaHei", 20);
    title.setColor(cc.color(255, 209, 102));
    title.setPosition(CFG.W / 2, 506);
    this.cardLayer.addChild(title);

    var rows = [
        { pIdx: 0, label: "1P 独立选卡（按 1 / 2 / 3 或点击）", keys: ["1", "2", "3"], y: 368, col: "#70e000" },
        { pIdx: 1, label: "2P 独立选卡（按 7 / 8 / 9 或点击）", keys: ["7", "8", "9"], y: 142, col: "#48cae4" }
    ];
    var cardW = 264, cardH = 162, gap = 22;
    var startX = CFG.W / 2 - (cardW * 3 + gap * 2) / 2 + cardW / 2;

    for (var r = 0; r < rows.length; r++) {
        var row = rows[r];
        var isReady = !!((readyMask || 0) & (1 << row.pIdx));
        var hdr = new cc.LabelTTF(isReady ? ("✓ " + (row.pIdx + 1) + "P 已选定，等待队友...") : row.label, "Microsoft YaHei", 14);
        hdr.setColor(isReady ? cc.color(255, 209, 102) : hexColor(row.col));
        hdr.setPosition(CFG.W / 2, row.y + 98);
        this.cardLayer.addChild(hdr);

        var list = (cardsByPlayer && cardsByPlayer[row.pIdx]) || [];
        for (var i = 0; i < list.length; i++) {
            var c = list[i];
            var cx = startX + i * (cardW + gap), cy = row.y;
            var isAwake = c.type === "weapon_awake" || c.rarity === "legendary";
            var isBranch = c.type === "weapon_branch" || c.rarity === "branch";
            var borderHex = isReady ? "#495057" : (isAwake ? "#ffd166" : (isBranch ? "#c77dff" : row.col));

            var dn = new cc.DrawNode();
            dn.drawRect(cc.p(cx - cardW / 2, cy - cardH / 2), cc.p(cx + cardW / 2, cy + cardH / 2), isReady ? cc.color(18, 22, 30, 195) : cc.color(22, 30, 46, 242), 2.5, hexColor(borderHex));
            this.cardLayer.addChild(dn);

            var nLb = new cc.LabelTTF("[" + row.keys[i] + "] " + c.title, "Microsoft YaHei", 15);
            nLb.setColor(isReady ? cc.color(120, 128, 140) : (isAwake ? cc.color(255, 224, 102) : cc.color(255, 255, 255)));
            nLb.setPosition(cx, cy + 52);
            this.cardLayer.addChild(nLb);

            var dLb = new cc.LabelTTF(c.desc, "Microsoft YaHei", 11, cc.size(cardW - 22, 54), cc.TEXT_ALIGNMENT_CENTER, cc.VERTICAL_TEXT_ALIGNMENT_CENTER);
            dLb.setColor(isReady ? cc.color(105, 112, 126) : cc.color(205, 218, 232));
            dLb.setPosition(cx, cy + 4);
            this.cardLayer.addChild(dLb);

            if (c.recipeHint) {
                var rLb = new cc.LabelTTF(c.recipeHint, "Microsoft YaHei", 10, cc.size(cardW - 20, 34), cc.TEXT_ALIGNMENT_CENTER, cc.VERTICAL_TEXT_ALIGNMENT_CENTER);
                rLb.setColor(isReady ? cc.color(95, 102, 116) : cc.color(255, 209, 102));
                rLb.setPosition(cx, cy - 52);
                this.cardLayer.addChild(rLb);
            }

            if (!isReady) {
                this.dualCardHits.push({ rect: cc.rect(cx - cardW / 2, cy - cardH / 2, cardW, cardH), pIdx: row.pIdx, cIdx: i });
            }
        }
    }
    this.cardLayer.setVisible(true);
};

GameUI.prototype.showDraftWaiting = function (msg) {
    this.cardLayer.removeAllChildren();
    this.cardRects = [];
    this.dualCardHits = [];
    var lb = new cc.LabelTTF(msg || "✓ 已选定，等待队友选卡...", "Microsoft YaHei", 24);
    lb.setColor(cc.color(255, 209, 102));
    lb.setPosition(CFG.W / 2, CFG.H / 2);
    this.cardLayer.addChild(lb);
    this.cardLayer.setVisible(true);
};

GameUI.prototype.hideRoguelikeCards = function () {
    this.isDualDraftMode = false;
    this.cardLayer.setVisible(false);
};

GameUI.prototype.showEndModal = function (titleText, subText, isVictory, report) {
    this.endLayer.removeAllChildren();
    this.endBtnRects = [];

    var dn = new cc.DrawNode();
    this.endLayer.addChild(dn, 1);

    var t = new cc.LabelTTF(titleText, "Microsoft YaHei", 36);
    t.setColor(isVictory ? cc.color(255, 209, 102) : cc.color(255, 77, 109));
    t.setPosition(CFG.W / 2, 466);
    this.endLayer.addChild(t, 2);

    var s = new cc.LabelTTF(subText, "Microsoft YaHei", 15);
    s.setColor(cc.color(220, 230, 242));
    s.setPosition(CFG.W / 2, 424);
    this.endLayer.addChild(s, 2);

    // 专属像素勋章战报卡
    if (report) {
        var bx1 = 156, by1 = 186, bx2 = CFG.W - 156, by2 = 398;
        dn.drawRect(cc.p(bx1, by1), cc.p(bx2, by2), cc.color(20, 26, 40, 245), 3, isVictory ? cc.color(255, 209, 102) : cc.color(72, 202, 228));
        // 左侧像素评级勋章
        var rankCol = report.rank === "S" ? "#ffd166" : (report.rank === "A" ? "#c77dff" : (report.rank === "B" ? "#4cc9f0" : "#adb5bd"));
        dn.drawRect(cc.p(186, 234), cc.p(306, 354), hexColor(rankCol, 55), 3, hexColor(rankCol));
        var rLb = new cc.LabelTTF(report.rank, "Courier New", 64);
        rLb.setColor(hexColor(rankCol));
        rLb.setPosition(246, 304);
        this.endLayer.addChild(rLb, 2);
        var rSub = new cc.LabelTTF(isVictory ? "★ 通关勋章" : "战役评级", "Microsoft YaHei", 13);
        rSub.setColor(cc.color(255, 255, 255));
        rSub.setPosition(246, 252);
        this.endLayer.addChild(rSub, 2);

        var mins = Math.floor(report.elapsedSec / 60), secs = report.elapsedSec % 60;
        var timeStr = mins + "分" + (secs < 10 ? "0" : "") + secs + "秒";
        var lines = [
            "出战底盘：" + report.chassisName + "   |   耗时：" + timeStr + (report.isDaily ? "  [今日魔鬼种子]" : ""),
            "本局得分：" + report.score + "   |   历史最高：" + report.bestScore + "   |   累计通关：" + report.clears + "次",
            "觉醒超武：" + (report.awakeNames.length ? report.awakeNames.join("、") : "未觉醒（冲刺共鸣词条！）"),
            "试炼机甲：" + (report.mechNames.length ? report.mechNames.join("、") : "未解锁（挑战 5 大试炼！）")
        ];
        if (report.newChassis && report.newChassis.length) {
            var names = report.newChassis.map(function (c) { return CFG.CHASSIS[c] ? CFG.CHASSIS[c].name : c; });
            lines.push("★ 新解锁出战底盘：" + names.join("、") + "！");
        }
        for (var li = 0; li < lines.length; li++) {
            var lb = new cc.LabelTTF(lines[li], "Microsoft YaHei", 14);
            lb.setAnchorPoint(0, 0.5);
            lb.setColor(li === 4 ? cc.color(255, 209, 102) : cc.color(228, 236, 245));
            lb.setPosition(334, 362 - li * 36);
            this.endLayer.addChild(lb, 2);
        }
    }

    var btns = [
        { label: "再来一局", x: CFG.W / 2 - 125, y: 112, w: 204, h: 50, col: "#38b000", action: "restart" },
        { label: "返回主菜单", x: CFG.W / 2 + 125, y: 112, w: 204, h: 50, col: "#495057", action: "menu" }
    ];
    for (var i = 0; i < btns.length; i++) {
        var b = btns[i];
        dn.drawRect(cc.p(b.x - b.w / 2, b.y - b.h / 2), cc.p(b.x + b.w / 2, b.y + b.h / 2), hexColor(b.col, 230), 2, cc.color(255, 255, 255));
        var blb = new cc.LabelTTF(b.label, "Microsoft YaHei", 19);
        blb.setColor(cc.color(255, 255, 255)); blb.setPosition(b.x, b.y); this.endLayer.addChild(blb, 2);
        this.endBtnRects.push({ rect: cc.rect(b.x - b.w / 2, b.y - b.h / 2, b.w, b.h), action: b.action });
    }
    this.endLayer.setVisible(true);
};

GameUI.prototype.bindTouchEvents = function () {
    var self = this;

    // 严格左右半屏 Touch ID 锁区 + 12px 死区 / ±8° 滞后角滑控摇杆计算
    function recomputePad() {
        self.inputMgr.padState.dir = -1;
        self.inputMgr.padState.fire = false;
        var hasLeftTouch = false;
        for (var id in self.activeTouches) {
            var entry = self.activeTouches[id];
            if (!entry) continue;
            var loc = entry.loc;
            if (entry.zone === "left") {
                hasLeftTouch = true;
                if (self.padMode === "stick") {
                    var dx = loc.x - self.stickCenter.x;
                    var dy = loc.y - self.stickCenter.y;
                    var dist = Math.hypot(dx, dy);
                    var clamped = Math.min(44, dist);
                    var ang = Math.atan2(dy, dx);
                    self.stickKnob.x = self.stickCenter.x + (dist > 0 ? Math.cos(ang) * clamped : 0);
                    self.stickKnob.y = self.stickCenter.y + (dist > 0 ? Math.sin(ang) * clamped : 0);
                    var sDir = InputManager.computeStickDir(dx, dy, self.lastStickDir);
                    self.lastStickDir = sDir;
                    self.inputMgr.padState.dir = sDir;
                } else {
                    for (var i = 0; i < self.dpadRects.length; i++) {
                        var r = self.dpadRects[i].rect;
                        var expanded = cc.rect(r.x - 10, r.y - 10, r.width + 20, r.height + 20);
                        if (cc.rectContainsPoint(expanded, loc)) self.inputMgr.padState.dir = self.dpadRects[i].dir;
                    }
                }
            } else {
                var fireBtn = self.actionBtns[0];
                if (cc.pDistance(loc, cc.p(fireBtn.x, fireBtn.y)) <= fireBtn.r + 12) self.inputMgr.padState.fire = true;
            }
        }
        if (!hasLeftTouch) {
            self.stickKnob.x = self.stickCenter.x;
            self.stickKnob.y = self.stickCenter.y;
            self.lastStickDir = -1;
        }
    }

    cc.eventManager.addListener({
        event: cc.EventListener.TOUCH_ONE_BY_ONE,
        swallowTouches: false,
        onTouchBegan: function (touch) {
            AudioFX.unlock();
            var loc = touch.getLocation();

            if (self.endLayer.isVisible()) {
                for (var e = 0; e < self.endBtnRects.length; e++) {
                    if (cc.rectContainsPoint(self.endBtnRects[e].rect, loc)) {
                        if (self.endBtnRects[e].action === "restart") {
                            cc.director.runScene(new GameScene({ twoPlayerMode: self.sim.twoPlayerMode, chassisId: self.sim.chassisId }));
                        } else {
                            cc.director.runScene(new TitleScene());
                        }
                        return true;
                    }
                }
                return true;
            }

            if (self.cardLayer.isVisible()) {
                if (self.isDualDraftMode && self.dualCardHits) {
                    for (var d = 0; d < self.dualCardHits.length; d++) {
                        if (cc.rectContainsPoint(self.dualCardHits[d].rect, loc) && self.onDualCardPick) {
                            self.onDualCardPick(self.dualCardHits[d].pIdx, self.dualCardHits[d].cIdx);
                            return true;
                        }
                    }
                    return true;
                }
                for (var c = 0; c < self.cardRects.length; c++) {
                    if (cc.rectContainsPoint(self.cardRects[c], loc) && self.onCardPick) {
                        self.onCardPick(c);
                        return true;
                    }
                }
                return true;
            }

            if (self.workshopLayer.isVisible()) {
                for (var w = 0; w < self.workshopRects.length; w++) {
                    if (cc.rectContainsPoint(self.workshopRects[w], loc) && self.onWorkshopBuy) {
                        self.onWorkshopBuy(w);
                        return true;
                    }
                }
                if (self.workshopLeaveRect && cc.rectContainsPoint(self.workshopLeaveRect, loc) && self.onWorkshopLeave) {
                    self.onWorkshopLeave();
                    return true;
                }
                return true;
            }

            if (cc.rectContainsPoint(self.btnPadToggleRect, loc)) {
                self.showGamepad = !self.showGamepad;
                self.padNode.setVisible(self.showGamepad);
                return true;
            }
            if (cc.rectContainsPoint(self.btnCrtRect, loc)) {
                toggleCrtFilter();
                return true;
            }
            if (cc.rectContainsPoint(self.btnBgmRect, loc)) {
                if (typeof AudioEngine !== "undefined") AudioEngine.toggleMute();
                return true;
            }
            if (cc.rectContainsPoint(self.btnMuteRect, loc)) {
                AudioFX.toggleMute();
                return true;
            }

            if (!self.showGamepad) return false;

            if (cc.rectContainsPoint(self.btnPadModeRect, loc)) {
                self.padMode = self.padMode === "dpad" ? "stick" : "dpad";
                self.dpadNode.setVisible(self.padMode === "dpad");
                if (typeof SaveManager !== "undefined") SaveManager.updateSetting("padMode", self.padMode);
                return true;
            }
            if (cc.rectContainsPoint(self.btnAutoFireRect, loc)) {
                self.inputMgr.toggleAutoFire();
                return true;
            }

            var tfBtn = self.actionBtns[1];
            if (cc.pDistance(loc, cc.p(tfBtn.x, tfBtn.y)) <= tfBtn.r + 10) {
                self.inputMgr.triggerPadAction("transform");
                return true;
            }
            var swBtn = self.actionBtns[2];
            if (cc.pDistance(loc, cc.p(swBtn.x, swBtn.y)) <= swBtn.r + 10) {
                self.inputMgr.triggerPadAction("swap");
                return true;
            }

            // 锁定左右半屏归属
            var zone = loc.x < CFG.W / 2 ? "left" : "right";
            self.activeTouches[touch.getID()] = { zone: zone, loc: loc };
            recomputePad();
            return true;
        },
        onTouchMoved: function (touch) {
            var entry = self.activeTouches[touch.getID()];
            if (entry) {
                entry.loc = touch.getLocation();
                recomputePad();
            }
        },
        onTouchEnded: function (touch) {
            delete self.activeTouches[touch.getID()];
            recomputePad();
        },
        onTouchCancelled: function (touch) {
            delete self.activeTouches[touch.getID()];
            recomputePad();
        }
    }, this.root);
};

GameUI.prototype.refresh = function () {
    var sim = this.sim;
    var modeName = sim.mode === CFG.LEVEL_MODE.ASSAULT ? "进攻关" : (sim.mode === CFG.LEVEL_MODE.DEFEND ? "防护关" : "BOSS决战");
    setLabelDirty(this.lblStage, "第 " + sim.stage + "/6 关 · " + modeName);

    var remain = sim.enemiesToSpawn + sim.enemies.length;
    if (sim.prepTimer > 0) {
        setLabelDirty(this.lblGoal, "战前布防 " + sim.prepTimer.toFixed(1) + "s！快去占领炮台或炸桥改道");
    } else if (sim.mode === CFG.LEVEL_MODE.ASSAULT) {
        var shieldTip = sim.world.isEnemyBaseShielded() ? ("先毁副电站(" + sim.world.subPowerCount + ")破盾") : "摧毁敌方核心 或 全歼敌军";
        setLabelDirty(this.lblGoal, "目标：" + shieldTip + " (余 " + remain + ")");
    } else if (sim.mode === CFG.LEVEL_MODE.DEFEND) {
        setLabelDirty(this.lblGoal, "目标：守卫老鹰基地 [" + Math.ceil(sim.world.allyBaseHp) + "HP] · 剩余敌军 " + remain);
    } else {
        setLabelDirty(this.lblGoal, "目标：击败 " + (sim.stage === 3 ? "泰坦重装堡垒" : "终焉钢铁母舰") + "！");
    }
    setLabelDirty(this.lblScore, "分 " + sim.score + " · ⚙" + (sim.scrap || 0));

    var crtOn = (typeof document !== "undefined" && document.body && document.body.classList.contains("crt-on"));
    var bgmMuted = (typeof AudioEngine !== "undefined") ? AudioEngine.isMuted() : false;
    this.topBtnsDraw.clear();
    this.topBtnsDraw.drawRect(cc.p(772, 501), cc.p(816, 529), this.showGamepad ? cc.color(56, 176, 0, 185) : cc.color(45, 52, 68, 220), 1, cc.color(144, 224, 239));
    this.topBtnsDraw.drawRect(cc.p(820, 501), cc.p(862, 529), crtOn ? cc.color(56, 176, 0, 185) : cc.color(45, 52, 68, 220), 1, cc.color(199, 125, 255));
    this.topBtnsDraw.drawRect(cc.p(866, 501), cc.p(908, 529), bgmMuted ? cc.color(180, 40, 60, 200) : cc.color(45, 52, 68, 220), 1, cc.color(114, 239, 221));
    this.topBtnsDraw.drawRect(cc.p(912, 501), cc.p(954, 529), AudioFX.isMuted() ? cc.color(180, 40, 60, 200) : cc.color(45, 52, 68, 220), 1, cc.color(255, 209, 102));
    setLabelDirty(this.lblBgmBtn, bgmMuted ? "静乐" : "音乐");
    setLabelDirty(this.lblMuteBtn, AudioFX.isMuted() ? "静音" : "音效");

    // 掌机动态渲染：滑控滞后摇杆 + 自动连射状态 + 蓄满变身脉冲发光！
    if (this.showGamepad && this.padDynDraw) {
        this.stickDraw.clear();
        if (this.padMode === "stick") {
            var sc = this.stickCenter, sk = this.stickKnob;
            this.stickDraw.drawDot(cc.p(sc.x, sc.y), 54, cc.color(22, 30, 46, 145));
            this.stickDraw.drawCircle(cc.p(sc.x, sc.y), 54, 0, 24, false, 2, cc.color(144, 224, 239, 180));
            this.stickDraw.drawCircle(cc.p(sc.x, sc.y), InputManager.DEADZONE, 0, 12, false, 1, cc.color(255, 255, 255, 90));
            this.stickDraw.drawDot(cc.p(sk.x, sk.y), 20, cc.color(76, 201, 240, 215));
            this.stickDraw.drawCircle(cc.p(sk.x, sk.y), 20, 0, 16, false, 2, cc.color(255, 255, 255, 230));
        }
        this.padDynDraw.clear();
        this.padDynDraw.drawRect(cc.p(52, 198), cc.p(140, 222), cc.color(26, 34, 52, 205), 1, cc.color(144, 224, 239, 190));
        this.padDynDraw.drawRect(cc.p(818, 212), cc.p(910, 236), this.inputMgr.autoFire ? cc.color(56, 176, 0, 210) : cc.color(26, 34, 52, 205), 1, this.inputMgr.autoFire ? cc.color(255, 255, 255) : cc.color(255, 209, 102, 180));
        setLabelDirty(this.lblPadMode, this.padMode === "stick" ? "滑控摇杆" : "复古十字");
        setLabelDirty(this.lblAutoFire, this.inputMgr.autoFire ? "连射:开" : "连射:关");

        var p0 = sim.players[0];
        if (p0 && p0.hasUnlockedForm() && (p0.energy >= p0.maxEnergy || p0.isTransformed())) {
            var tfB = this.actionBtns[1];
            var pulse = 3 + Math.sin(sim.elapsed * 12) * 3;
            this.padDynDraw.drawCircle(cc.p(tfB.x, tfB.y), tfB.r + pulse, 0, 20, false, 3, cc.color(255, 209, 102, 240));
        }
    }

    this.sideDraw.clear();
    var p1 = sim.players[0];
    if (p1) {
        this.drawPlayerBar(12, 434, 56, p1.hp / p1.maxHp, "#70e000");
        var eRatio = p1.isTransformed() ? (p1.transformTimer / (p1.getActiveForm().duration + p1.transformBonusDur)) : (p1.energy / p1.maxEnergy);
        this.drawPlayerBar(12, 412, 56, eRatio, p1.isTransformed() ? "#ff9f1c" : (p1.energy >= p1.maxEnergy ? "#ffbe0b" : "#00f5d4"));
        var w1 = p1.getCurrentWeapon();
        var f1 = p1.getActiveForm();
        var slotLines = [];
        for (var si = 0; si < p1.weapons.length; si++) {
            var sw = WEAPONS_DATA.getDisplayInfo(p1.weapons[si]);
            var mark = si === p1.weaponIdx ? "▶" : " ";
            var lvStr = sw.isAwake ? "★" : ("L" + sw.level);
            slotLines.push(mark + sw.shortName + lvStr);
        }
        var mechLine;
        if (p1.isTransformed() && f1) {
            mechLine = "[" + f1.shortName + "] " + p1.transformTimer.toFixed(1) + "s\n按K终结!";
        } else if (p1.hasUnlockedForm() && f1) {
            mechLine = p1.energy >= p1.maxEnergy
                ? ("按K变身!\n[" + f1.shortName + "]")
                : ("能量 " + Math.floor(p1.energy) + "%\n[" + f1.shortName + "]");
        } else {
            mechLine = (sim.trials ? sim.trials.getTopHint() : "试炼未解锁");
        }
        var shieldLine = p1.shieldHp > 0 ? ("\n护盾 " + Math.ceil(p1.shieldHp)) : "";
        setLabelDirty(this.lblP1Info,
            "HP " + Math.ceil(p1.hp) + shieldLine + "\n" +
            mechLine +
            "\n\n武器槽(" + p1.weapons.length + "/3)\n" + slotLines.join("\n")
        );
        if (this.lblSwapBtn) {
            setLabelDirty(this.lblSwapBtn, w1.shortName + "\n" + (w1.isAwake ? "★超武" : ("Lv." + w1.level)));
        }
    }

    if (sim.twoPlayerMode && sim.players[1]) {
        var p2 = sim.players[1];
        setLabelDirty(this.lblP2, "2P");
        this.drawPlayerBar(892, 434, 56, p2.hp / p2.maxHp, "#48cae4");
        var e2 = p2.isTransformed() ? (p2.transformTimer / (p2.getActiveForm().duration + p2.transformBonusDur)) : (p2.energy / p2.maxEnergy);
        this.drawPlayerBar(892, 412, 56, e2, p2.isTransformed() ? "#ff9f1c" : (p2.energy >= p2.maxEnergy ? "#ffbe0b" : "#00f5d4"));
        var w2 = p2.getCurrentWeapon();
        setLabelDirty(this.lblP2Info,
            (p2.downed ? "待抢修!" : ("HP " + Math.ceil(p2.hp))) + "\n\n" +
            (p2.isTransformed() ? ("变身中\n" + p2.transformTimer.toFixed(1) + "s") : (p2.energy >= p2.maxEnergy ? "按2变身!" : "能量 " + Math.floor(p2.energy) + "%")) +
            "\n\n武器\n" + w2.shortName + "\n" + (w2.tierLabel || "Lv.1")
        );
    } else {
        setLabelDirty(this.lblP2, "词条");
        var mods = [];
        if (p1) {
            if (p1.mods.triple) mods.push("三叉+" + p1.mods.triple);
            if (p1.mods.pierce) mods.push("穿甲+" + p1.mods.pierce);
            if (p1.mods.bounce) mods.push("跳弹+" + p1.mods.bounce);
            if (p1.mods.blast) mods.push("高爆");
            if (p1.mods.rapid) mods.push("射速+" + p1.mods.rapid);
            if (p1.mods.damage) mods.push("火力+" + p1.mods.damage);
            if (p1.mods.vamp) mods.push("回收+" + p1.mods.vamp);
        }
        setLabelDirty(this.lblP2Info, mods.length ? mods.join("\n") : "种子\n#" + (sim.seed % 100000) + "\n\nK 变身\nL 切枪");
    }

    this.bossBarDraw.clear();
    var boss = sim.getActiveBoss();
    if (boss) {
        var bName = ENEMIES_DATA[boss.enemyType].name;
        var extra = "";
        if (boss.enemyType === "boss_titan") {
            extra = boss.bossState === "TELEGRAPH_CHARGE" ? " [冲锋预警!]" : (boss.bossState === "OVERHEAT_STUN" ? " [过热打尾部!]" : (boss.armorBrokenTimer > 0 ? " [破甲!]" : ""));
        } else if (boss.enemyType === "boss_mothership") {
            extra = " [P" + boss.bossPhase + ((boss.parts && (boss.parts.left.alive || boss.parts.right.alive)) ? "·护盾85%" : "·终焉核心") + "]";
        }
        this.drawTopObjectiveBar(boss.hp / boss.maxHp, "#e63946", bName + extra + "  " + Math.ceil(boss.hp) + "/" + boss.maxHp);
    } else if (sim.mode === CFG.LEVEL_MODE.ASSAULT && sim.world.enemyBasePos) {
        var tag = sim.world.isEnemyBaseShielded() ? "[护盾] 敌方核心 " : "敌方指挥部核心 ";
        this.drawTopObjectiveBar(sim.world.enemyBaseHp / sim.world.enemyBaseMaxHp, sim.world.isEnemyBaseShielded() ? "#4cc9f0" : "#ff4d6d", tag + Math.ceil(sim.world.enemyBaseHp) + " / " + sim.world.enemyBaseMaxHp);
    } else {
        setLabelDirty(this.lblBossBar, "");
    }
};

GameUI.prototype.drawPlayerBar = function (x, y, w, ratio, hex) {
    ratio = Math.max(0, Math.min(1, ratio));
    this.sideDraw.drawRect(cc.p(x, y), cc.p(x + w, y + 10), cc.color(30, 36, 50, 255), 1, cc.color(90, 105, 130));
    if (ratio > 0) this.sideDraw.drawRect(cc.p(x + 1, y + 1), cc.p(x + 1 + (w - 2) * ratio, y + 9), hexColor(hex), 0);
};

GameUI.prototype.drawTopObjectiveBar = function (ratio, hex, text) {
    ratio = Math.max(0, Math.min(1, ratio));
    var bw = 340, bh = 18, bx = CFG.W / 2 - bw / 2, by = 467;
    this.bossBarDraw.drawRect(cc.p(bx, by), cc.p(bx + bw, by + bh), cc.color(18, 22, 32, 235), 1, cc.color(255, 255, 255, 190));
    if (ratio > 0) this.bossBarDraw.drawRect(cc.p(bx + 1, by + 1), cc.p(bx + 1 + (bw - 2) * ratio, by + bh - 1), hexColor(hex, 200), 0);
    setLabelDirty(this.lblBossBar, text);
};
