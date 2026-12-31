function hexColor(hex, alpha) {
    hex = hex.replace("#", "");
    var r = parseInt(hex.substring(0, 2), 16);
    var g = parseInt(hex.substring(2, 4), 16);
    var b = parseInt(hex.substring(4, 6), 16);
    return cc.color(r, g, b, alpha !== undefined ? alpha : 255);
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

function makeScreen(parent) {
    const canvas = document.createElement("canvas");
    canvas.width = 960;
    canvas.height = 540;
    const texture = new cc.Texture2D();
    texture.initWithElement(canvas);
    texture.handleLoadedTexture();
    texture.setAliasTexParameters();
    const node = new cc.Sprite(texture);
    node.setAnchorPoint(0, 0);
    parent.addChild(node, 30);
    return PixelTheme(canvas.getContext("2d"));
}
var TitleScene = cc.Scene.extend({
    onEnter: function () {
        this._super();
        AudioEngine.setMode("title");
        this.view = makeScreen(this);
        this.customSeed = null;
        this.friendlyFire = false;
        this.pvpMode = false;
        this.lanClient = null;
        this.lanInputCode = "";
        this.lanStatus = "同一局域网内创建或加入房间";
        this.screen = "home";
        this.index = 0;
        this.seedText = "";
        this.paint();
        let self = this;
        cc.eventManager.addListener(
            {
                event: cc.EventListener.TOUCH_ONE_BY_ONE,
                swallowTouches: true,
                onTouchBegan(t) {
                    AudioFX.unlock();
                    let p = t.getLocation();
                    return self.view.press(p.x, 540 - p.y);
                }
            },
            this
        );
        cc.eventManager.addListener(
            {
                event: cc.EventListener.KEYBOARD,
                onKeyPressed(keyCode) {
                    AudioFX.unlock();
                    self.key(keyCode);
                }
            },
            this
        );
    },
    onExit: function () {
        if (this.lanClient && !this._lanHandedOff) this.lanClient.disconnect();
        this._super();
    },
    go: function (screen) {
        if (this.screen === "lan" && screen !== "lan" && this.lanClient) {
            this.lanClient.disconnect();
            this.lanClient = null;
            this.lanStatus = "同一局域网内创建或加入房间";
        }
        this.fromDaily = this.screen === "daily" && screen === "entry";
        this.screen = screen;
        this.index = screen === "chassis" ? CFG.CHASSIS_IDS.indexOf(SaveManager.getSelectedChassis()) : 0;
        if (screen === "seed") this.seedText = String(this.customSeed || "");
        this.paint();
    },
    play: function (mode) {
        AudioFX.cardPick();
        let two = mode === "coop";
        cc.director.runScene(
            new GameScene({
                twoPlayerMode: two,
                pvpMode: two && this.pvpMode,
                friendlyFire: two && !this.pvpMode && this.friendlyFire,
                chassisId: SaveManager.getSelectedChassis(),
                seed: mode === "daily" ? PRNG.dailySeed() : this.customSeed || undefined,
                isDaily: mode === "daily"
            })
        );
    },
    openLanLobby: function () {
        var self = this;
        if (!this.lanClient && typeof NetClient !== "undefined") {
            this.lanClient = new NetClient();
            this.lanClient.on("open", function () {
                self.lanStatus = "已连接到局域网房间服！请创建房间或输入 4 位房号加入";
                self.renderLanLobby();
            });
            this.lanClient.on("room_created", function (msg) {
                self.lanStatus =
                    "房间 [" + msg.roomCode + "] 已创建！请让队友在同一 Wi-Fi 打开本页输入房号加入";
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
                cc.director.runScene(
                    new GameScene({
                        twoPlayerMode: true,
                        pvpMode: !!msg.pvpMode,
                        isOnline: true,
                        netRole: self.lanClient.role,
                        netClient: self.lanClient,
                        seed: msg.seed,
                        friendlyFire: !!msg.friendlyFire,
                        chassisId: msg.hostChassis || "standard",
                        p2ChassisId: msg.guestChassis || "standard"
                    })
                );
            });
            this.lanClient.connect();
        }
        this.screen = "lan";
        this.renderLanLobby();
    },

    renderLanLobby: function () {
        if (this.screen === "lan") this.paint();
    },
    key: function (keyCode) {
        let self = this,
            isDev = location.search.includes("dev=1");
        if (isDev && keyCode === 115 && typeof SaveManager !== "undefined") {
            // F4: 解锁全底盘与示例图鉴预览
            ["ghost", "sapper", "overdrive"].forEach(function (c) {
                SaveManager.unlockChassis(c);
            });
            SaveManager.recordSuperWeapon("metal_storm");
            SaveManager.recordSuperWeapon("prismatic_deathray");
            SaveManager.recordSuperWeapon("storm_matrix");
            SaveManager.recordMechUnlocked("mech");
            SaveManager.recordMechUnlocked("god_mech");
            SaveManager.recordEnemyKill("boss_titan", true, false);
            SaveManager.recordEnemyKill("boss_mothership", true, false);
            AudioFX.awaken();
            self.paint();
            return;
        }

        if (keyCode === 27) return this.go("home");
        let digit =
            keyCode >= 48 && keyCode <= 57
                ? keyCode - 48
                : keyCode >= 96 && keyCode <= 105
                  ? keyCode - 96
                  : -1;
        if (this.screen === "lan" || this.screen === "seed") {
            if (keyCode === 13) return this.submit();
            if (digit >= 0 || keyCode === 8) this.typeDigit(digit < 0 ? "删" : digit);
            return;
        }
        if (this.screen === "entry" && (keyCode === 13 || keyCode === 32))
            return this.play(this.fromDaily ? "daily" : undefined);
        if (this.screen === "home") {
            if (keyCode === 13 || keyCode === 32 || digit === 1) this.play();
            if (digit === 2) this.play("coop");
            if (digit === 3) this.play("daily");
        }
        if (["weapons", "mechs", "enemies"].includes(this.screen) && digit >= 1 && digit <= 3)
            this.go(["weapons", "mechs", "enemies"][digit - 1]);
    },
    typeDigit: function (v) {
        let seed = this.screen === "seed",
            key = seed ? "seedText" : "lanInputCode";
        let s = this[key];
        this[key] = v === "清" ? "" : v === "删" ? s.slice(0, -1) : (s + v).slice(0, seed ? 6 : 4);
        this.paint();
    },
    submit: function () {
        if (this.screen === "seed") {
            this.customSeed = Number(this.seedText) || null;
            this.go("home");
            return;
        }
        if (this.lanClient.role) return;
        if (this.lanInputCode.length === 4)
            this.lanClient.joinRoom(this.lanInputCode, SaveManager.getSelectedChassis());
        else {
            this.lanStatus = "请先输入完整的四位房间号";
            this.paint();
        }
    },
    paint: function () {
        let {
            start,
            land,
            dim,
            r,
            text,
            mid,
            btn,
            hero,
            pane,
            area,
            wrap,
            sprite,
            tank,
            tile,
            gun,
            c,
            I,
            K,
            D,
            S,
            G,
            Y,
            B,
            A,
            R,
            P,
            names
        } = this.view;
        const screen = this.screen,
            go = (s) => () => this.go(s),
            save = SaveManager.ensureLoaded(),
            stats = save.stats,
            ch = SaveManager.getSelectedChassis(),
            idx = CFG.CHASSIS_IDS.indexOf(ch),
            u = CFG.CHASSIS[ch],
            nc = this.lanClient;
        const labels = {
            seed: "好友种子码",
            chassis: "底盘选择",
            daily: "每日挑战",
            coop: "同屏双人",
            lan: "局域网联机",
            settings: "游戏设置",
            controls: "操作设置",
            career: "生涯记录",
            weapons: "超武图鉴",
            mechs: "机甲试炼",
            enemies: "敌军档案",
            entry: "准备出击"
        };
        let preview = screen === "entry" ? this.index : 0;
        start(preview + 1);
        land(preview);
        if (screen === "home") {
            dim(0.23);
            r(0, 0, 365, 423, "#081120e8");
            text("像素铁甲", 29, 75, 64, K);
            text("像素铁甲", 24, 69, 64, I);
            text("▸  肉 鸽 坦 克  ◂", 33, 129, 21, G);
            ["单人闯关", "同屏双人", "局域网联机", "每日挑战"].forEach((s, k) =>
                btn(
                    28,
                    170 + 60 * k,
                    302,
                    48,
                    s,
                    [go("entry"), go("coop"), () => this.openLanLobby(), go("daily")][k],
                    k ? null : G
                )
            );
            [this.customSeed ? "#" + this.customSeed : "种子码", "图鉴", "生涯", "设置"].forEach((s, k) =>
                btn(505 + 110 * k, 20, 99, 41, s, go(["seed", "weapons", "career", "settings"][k]))
            );
            hero(401, 130, 6, idx);
            r(0, 447, 960, 93, K);
            text(u.name, 30, 490, 24, G);
            text("耐久 " + u.maxHp + "   移速 " + u.speed, 216, 491, 18);
            btn(494, 463, 176, 53, "切换底盘", go("chassis"));
            btn(688, 463, 243, 53, "开始出击  »", () => this.play(), G);
            return;
        }
        if (screen === "entry") {
            hero(504, 230, 4, idx);
            text("0" + (preview + 1) + "   /   06", 44, 61, 24, I);
            text(names[preview], 49, 168, preview === 5 ? 54 : 66, K);
            text(names[preview], 44, 162, preview === 5 ? 54 : 66, I);
            pane(44, 224, 355, 51, K, K);
            text(STAGES_DATA[preview].name, 60, 249, 22, this.view.accent());
            btn(40, 465, 134, 48, "返回", go(this.fromDaily ? "daily" : "home"));
            if (this.fromDaily) {
                mid("战役预览   ·   从第一关开始挑战", 480, 488, 18);
                btn(664, 465, 252, 48, "开始挑战", () => this.play("daily"), G);
            } else btn(664, 465, 252, 48, "开始出击", () => this.play(), G);
            return;
        }
        dim(0.68);
        r(0, 0, 960, 70, K);
        btn(19, 14, 91, 40, "‹ 返回", go("home"));
        text(labels[screen], 137, 35, 27);
        text("像素铁甲   /   " + u.name, 927, 35, 16, G, "right");
        if (screen === "chassis") {
            CFG.CHASSIS_IDS.forEach((id, k) => {
                let unit = CFG.CHASSIS[id],
                    x = 26 + k * 230,
                    unlocked = save.unlockedChassis[id];
                pane(x, 108, 214, 224, k === this.index ? G : S);
                c.globalAlpha = unlocked ? 1 : 0.45;
                hero(x + 17, 144, 2, k);
                c.globalAlpha = 1;
                mid(unit.name, x + 107, 271, 21, k === this.index ? G : I);
                mid(
                    unlocked ? "HP " + unit.maxHp + "   /   移速 " + unit.speed : "未解锁",
                    x + 107,
                    303,
                    15,
                    B
                );
                area(x, 108, 214, 224, () => {
                    this.index = k;
                    this.paint();
                });
            });
            let unit = CFG.CHASSIS[CFG.CHASSIS_IDS[this.index]],
                ok = save.unlockedChassis[unit.id];
            text(unit.desc, 33, 389, 18);
            text("解锁条件    " + unit.unlockHint, 33, 437, 16, A);
            btn(
                683,
                413,
                242,
                64,
                ok ? "确认底盘" : "尚未解锁",
                () => {
                    if (ok) {
                        SaveManager.selectChassis(unit.id);
                        this.go("home");
                    } else AudioFX.steelHit();
                },
                ok ? G : null
            );
            return;
        }
        if (screen === "daily") {
            text("点击关卡预览主题", 677, 129, 18, A);
            text("今日种子   #" + PRNG.dailySeed(), 42, 128, 24, Y);
            names.forEach((name, j) => {
                let x = 42 + j * 149;
                if (j < 5) r(x + 80, 252, 115, 5, B);
                pane(x, 201, 118, 113, j === 0 ? G : S);
                sprite(x + 27, 211, 64, () =>
                    j % 3 === 2 ? tank(j === 2 ? 12 : 13) : tile(j % 3 === 0 ? 9 : 8)
                );
                mid("0" + (j + 1), x + 59, 294, 16);
                mid(name, x + 59, 349, 16);
                area(x, 201, 118, 170, () => {
                    this.go("entry");
                    this.index = j;
                    this.paint();
                });
            });
            btn(332, 419, 296, 59, "开始挑战", () => this.play("daily"), G);
            return;
        }
        if (screen === "lan" || screen === "seed") {
            let seed = screen === "seed",
                room = nc && nc.roomCode,
                host = nc && nc.role === "host";
            if (!seed) mid(this.lanStatus, 480, 95, 17, this.lanStatus.includes("错误") ? R : A, 900);
            if (!seed && room) {
                mid("房间号   " + room, 480, 149, 34, Y);
                hero(90, 200, 3);
                if (!host || nc.guestJoined) hero(580, 200, 3, 1, true);
                else mid("等待队友加入…", 689, 270, 23, A);
                mid("1P   房主", 222, 379, 21, G);
                mid(!host || nc.guestJoined ? "2P   已加入" : "2P   空位", 708, 379, 21, A);
                if (host) {
                    this.friendlyButton(70, 426);
                    btn(
                        550,
                        426,
                        300,
                        56,
                        nc.guestJoined ? (this.pvpMode ? "1v1 开战" : "合作出击") : "等待加入",
                        () => {
                            if (nc.guestJoined)
                                nc.startMatch(
                                    this.customSeed || (Date.now() & 0xffffff) >>> 0,
                                    this.friendlyFire,
                                    this.pvpMode
                                );
                        },
                        nc.guestJoined ? G : null
                    );
                } else mid("等待房主开始游戏", 480, 450, 22, A);
            } else {
                pane(36, 119, 422, 364, G);
                mid(seed ? "输入 1 至 6 位数字" : "1P   创建队伍", 247, 155, 21, G);
                hero(112, 187, 3, idx);
                if (seed) {
                    mid("留空恢复随机地图", 247, 371, 17);
                    btn(96, 408, 298, 50, "随机", () => {
                        this.seedText = "";
                        this.paint();
                    });
                } else {
                    this.friendlyButton(93, 347);
                    btn(96, 410, 298, 51, "创建房间", () => nc.createRoom(ch, this.friendlyFire, this.pvpMode), G);
                }
                pane(490, 119, 430, 364, A);
                mid(
                    (seed ? "种子  #" : "房间号   ") + ((seed ? this.seedText : this.lanInputCode) || "—"),
                    705,
                    158,
                    24,
                    A
                );
                "123456789清0删"
                    .split("")
                    .forEach((v, j) =>
                        btn(542 + (j % 3) * 112, 193 + Math.floor(j / 3) * 52, 100, 43, v, () =>
                            this.typeDigit(v)
                        )
                    );
                btn(542, 408, 325, 51, seed ? "确认" : "加入房间", () => this.submit(), G);
            }
            mid(
                seed ? "数字键输入   ·   回车确认   ·   ESC 返回" : "同一局域网   " + location.origin,
                480,
                512,
                16,
                B
            );
            return;
        }

        if (["career", "coop", "settings", "controls"].includes(screen)) {
            hero(47, 200, 4, screen === "career" ? 5 : idx);
            pane(452, 96, 476, 316);
            if (screen === "career") {
                [
                    "出击次数   " + stats.runs,
                    "最高关卡   " + stats.maxStage,
                    "通关次数   " + stats.clears,
                    "历史最高分   " + stats.bestScore
                ].forEach((s, k) => text(s, 500, 144 + 68 * k, 23, k === 3 ? Y : I));
                btn(618, 440, 304, 58, "查看图鉴", go("weapons"), G);
            } else if (screen === "coop") {
                [
                    "动作          1P           2P",
                    "移动         WASD      方向键",
                    "开火         J / 空格      N / 1",
                    "变身         K               M / 2",
                    "切枪         L               , / 3"
                ].forEach((s, k) => text(s, 500, 133 + k * 57, 20, k ? I : A));
                this.friendlyButton(54, 444);
                btn(618, 440, 304, 58, this.pvpMode ? "1v1 开战" : "双人出击", () => this.play("coop"), G);
            } else if (screen === "settings") {
                let st = save.settings;
                ["音乐", "音效", "CRT 滤镜", "自动连射"].forEach((s, k) => {
                    let on = [!AudioEngine.isMuted(), !AudioFX.isMuted(), st.crt, st.autoFire][k];
                    text(s, 488, 146 + k * 69, 20);
                    btn(
                        790,
                        123 + k * 69,
                        99,
                        44,
                        on ? "开" : "关",
                        () => {
                            [
                                () => AudioEngine.toggleMute(),
                                () => AudioFX.toggleMute(),
                                toggleCrtFilter,
                                () => SaveManager.updateSetting("autoFire", !on)
                            ][k]();
                            this.paint();
                        },
                        on ? G : null
                    );
                });
                btn(618, 440, 304, 58, "操作设置", go("controls"), G);
            } else {
                ["复古十字键", "滑控摇杆"].forEach((s, k) => {
                    let mode = k ? "stick" : "dpad";
                    btn(
                        492,
                        122 + k * 66,
                        390,
                        51,
                        s,
                        () => {
                            SaveManager.updateSetting("padMode", mode);
                            this.paint();
                        },
                        (save.settings.padMode || "dpad") === mode ? G : null
                    );
                });
                wrap(
                    "WASD 移动    J / 空格 开火    L 切枪\nK 变身或终结    V 切换机甲\n触屏左侧移动，右侧开火、变身与切枪",
                    690,
                    290,
                    420,
                    18
                );
                btn(618, 440, 304, 58, "确认", go("settings"), G);
            }
            return;
        }
        let tabs = ["weapons", "mechs", "enemies"],
            tab = tabs.indexOf(screen),
            total = [12, 5, 9][tab],
            cols = tab ? 3 : 4,
            sum = SaveManager.getCodexSummary();
        tabs.forEach((s, k) =>
            btn(
                29 + k * 162,
                92,
                152,
                44,
                ["武器", "机甲", "敌军"][k] +
                    " " +
                    [sum.superWeapons, sum.mechs, sum.enemies][k] +
                    "/" +
                    [12, 5, 9][k],
                go(s),
                k === tab ? G : null
            )
        );
        function info(j) {
            if (tab === 0) {
                let def = WEAPONS_DATA[WEAPONS_DATA.IDS[j >> 1]],
                    br = def.branches[j % 2 ? "B" : "A"],
                    a = br.awake,
                    got = save.codex.superWeapons[a.id];
                return [
                    a.name,
                    br.name + " + " + WEAPONS_DATA.MOD_TITLES[br.resonanceMod],
                    got ? a.desc : "局内达成共鸣觉醒后点亮",
                    got
                ];
            }
            if (tab === 1) {
                let m = Object.values(CFG.FORMS)[j],
                    got = save.codex.mechs[m.id];
                return [m.name, got ? "已点亮试炼勋章" : "试炼未完成", m.trialDesc, got];
            }
            let en = Object.values(ENEMIES_DATA)[j],
                rec = save.codex.enemies[en.id];
            return [
                en.name,
                "HP " + en.hp + "   分值 " + en.score + "   击杀 " + (rec ? rec.kills : 0),
                [
                    "高速游击，擅长绕后",
                    "正面重盾减伤，宜绕后攻击",
                    "冲锋自爆，可炸毁砖墙",
                    "喷火点燃草丛，能融化冰面",
                    "红线锁定，激光可穿砖",
                    "隔墙轰炸，避开地面红圈",
                    "追踪低血量友军并修复",
                    "正面重甲，冲锋结束后攻击尾部",
                    "多部位解体，注意激光和传送带反转"
                ][j],
                rec && rec.seen
            ];
        }
        const icon = (j) => (tab ? tank(tab === 1 ? 14 + j : 5 + j) : gun(j >> 1, 4 + (j % 2)));
        for (let j = 0; j < total; j++) {
            let x = 31 + (j % cols) * 118,
                y = 161 + Math.floor(j / cols) * 117;
            pane(x, y, 103, 100, j === this.index ? G : S);
            c.globalAlpha = info(j)[3] ? 1 : 0.46;
            sprite(x + 11, y + 9, 80, () => icon(j));
            c.globalAlpha = 1;
            area(x, y, 103, 100, () => {
                this.index = j;
                this.paint();
            });
        }
        let [name, tag, desc, got] = info(this.index);
        pane(518, 99, 412, 402);
        sprite(636, 123, 176, () => icon(this.index));
        mid(name, 724, 340, 26, got ? Y : I);
        mid(tag, 724, 387, 17, A, 378);
        wrap(desc, 724, 430, 371, 16);
    },
    friendlyButton: function (x, y) {
        this.view.btn(
            x,
            y,
            146,
            48,
            this.pvpMode ? "1v1 对决" : "合作闯关",
            () => {
                this.pvpMode = !this.pvpMode;
                this.paint();
            },
            this.pvpMode ? this.view.A : null
        );
        this.view.btn(
            x + 154,
            y,
            146,
            48,
            this.pvpMode ? "每人 3 命" : "友伤 " + (this.friendlyFire ? "开" : "关"),
            () => {
                if (this.pvpMode) return;
                this.friendlyFire = !this.friendlyFire;
                this.paint();
            },
            !this.pvpMode && this.friendlyFire ? this.view.Y : null
        );
    }
});
var GameUI = function (sceneLayer, sim, inputMgr) {
    this.sceneLayer = sceneLayer;
    this.sim = sim;
    this.inputMgr = inputMgr;
    this.root = new cc.Node();
    sceneLayer.addChild(this.root, 30);

    this.showGamepad = !!cc.sys.isMobile || ("ontouchstart" in window && window.innerWidth <= 1024);
    this.padMode = typeof SaveManager !== "undefined" ? SaveManager.getSettings().padMode || "stick" : "stick";
    this.lastStickDir = -1;
    this._domCleanups = [];

    this.view = makeScreen(this.root);
    this.draft = null;
    this.shop = null;
    this.lastStage = 0;
    this.nextDraw = 0;
    this.bindTouchEvents();
    this.bindDomPad();
    sim.bus.on("WEAPON_AWAKENED", (ev) =>
        this.flash("超武觉醒  ·  " + WEAPONS_DATA[ev.weaponId].branches[ev.branchKey].awake.name)
    );
    if (sceneLayer.netClient) {
        sceneLayer.netClient.on("peer_disconnected", () => (this.peerLost = true));
        sceneLayer.netClient.on("guest_reconnected", () => (this.peerLost = false));
    }
    this.refresh();
};
GameUI.prototype.flash = function (s) {
    this.notice = s;
    this.until = Date.now() + 1550;
    this.nextDraw = 0;
};
GameUI.prototype.blocking = function () {
    return !!(this.menu || this.result || this.draft || this.shop);
};
GameUI.prototype.toggleMenu = function () {
    if (this.blocking() && !this.menu) return;
    this.menu = !this.menu;
    this.refresh(true);
};
GameUI.prototype.showWorkshop = function (data, buy, leave) {
    this.shop = data;
    this.buy = buy;
    this.leave = leave;
    this.menu = false;
    this.refresh(true);
};
GameUI.prototype.hideWorkshop = function () {
    this.shop = null;
    this.view.start(this.sim.stage);
    this.nextDraw = 0;
};
GameUI.prototype.showRoguelikeCards = function (cards, pick, title) {
    this.menu = false;
    this.isDualDraftMode = false;
    this.draft = { cards, pick, title };
    this.refresh(true);
};
GameUI.prototype.showDualDraftCards = function (rows, mask, pick, title) {
    this.menu = false;
    this.isDualDraftMode = true;
    this.draft = { rows, mask, pick, title };
    this.refresh(true);
};
GameUI.prototype.showDraftWaiting = function (msg) {
    this.draft = { msg };
    this.refresh(true);
};
GameUI.prototype.hideRoguelikeCards = function () {
    this.isDualDraftMode = false;
    this.view.start(this.sim.stage);
    this.draft = null;
    this.nextDraw = 0;
};
GameUI.prototype.showEndModal = function (title, summary, won, report) {
    this.menu = false;
    this.result = { title, summary, won, report };
    this.refresh(true);
};
GameUI.prototype.hud = function () {
    let { r, pane, mid, sprite, tank, gun, wrap, btn, c, disk, I, K, G, B, S, D, Y, R, A, accent, names } =
        this.view;
    let s = this.sim,
        w = s.world,
        b = s.getActiveBoss(),
        count = s.enemiesToSpawn + s.enemies.length;
    let goal,
        ratio,
        color = G;
    if (b) {
        let extra =
            b.enemyType === "boss_titan"
                ? b.bossState === "TELEGRAPH_CHARGE"
                    ? "冲锋预警"
                    : b.bossState === "OVERHEAT_STUN"
                      ? "过热！攻击尾部"
                      : b.armorBrokenTimer > 0
                        ? "破甲"
                        : ""
                : "P" +
                  b.bossPhase +
                  (b.parts && (b.parts.left.alive || b.parts.right.alive) ? " 护盾85%" : " 终焉核心");
        goal = ENEMIES_DATA[b.enemyType].name + "  " + extra + "  " + Math.ceil(b.hp) + "/" + b.maxHp;
        ratio = b.hp / b.maxHp;
        color = R;
    } else if (s.mode === "ASSAULT") {
        let shield = w.isEnemyBaseShielded();
        goal =
            (shield ? "先毁副电站 × " + w.subPowerCount : "摧毁核心或全歼") +
            "   核心 " +
            Math.ceil(w.enemyBaseHp) +
            " / " +
            w.enemyBaseMaxHp;
        ratio = w.enemyBaseHp / w.enemyBaseMaxHp;
        color = shield ? A : R;
    } else if (s.mode === "DEFEND") {
        goal =
            (s.prepTimer > 0 ? "布防 " + s.prepTimer.toFixed(1) + "s   占领炮台" : "守卫老鹰") +
            "   基地 " +
            Math.ceil(w.allyBaseHp) +
            " / " +
            w.allyBaseMaxHp;
        ratio = w.allyBaseHp / w.allyBaseMaxHp;
    } else {
        goal = "清除剩余敌军";
        ratio = 0;
    }
    let nc = this.sceneLayer.netClient;
    let netTag = nc ? (nc.p2pReady ? "P2P" : "WS") : "";
    let pingText = nc ? "  " + netTag + (nc.rttMs ? " " + nc.rttMs + "ms" : "") : "";
    let pingColor = nc && nc.rttMs ? (nc.rttMs < 90 ? G : nc.rttMs < 180 ? Y : R) : (nc && nc.p2pReady ? G : Y);
    r(0, 0, 960, 48, K);
    r(0, 0, 68, 43, s.pvpMode ? A : accent());
    if (s.pvpMode) {
        let l0 = s.players[0] ? s.players[0].lives || 0 : 0;
        let l1 = s.players[1] ? s.players[1].lives || 0 : 0;
        let h0 = "♥".repeat(Math.max(0, l0)) + "·".repeat(Math.max(0, 3 - l0));
        let h1 = "♥".repeat(Math.max(0, l1)) + "·".repeat(Math.max(0, 3 - l1));
        mid("1v1", 34, 22, 18, K);
        mid("随机竞技场", 151, 22, 18, A, 156);
        mid("1P " + h0 + "   VS   " + h1 + " 2P", 415, 22, 18, I, 352);
        mid((pingText ? pingText.trim() : "每人3命 · 纯对决"), 713, 22, 15, pingColor, 215);
    } else {
        mid("0" + s.stage + "/06", 34, 22, 18, K);
        mid(names[s.stage - 1], 151, 22, 19, accent(), 156);
        mid(goal, 415, 18, 16, I, 352);
        r(242, 33, 346, 6, S);
        r(242, 33, Math.round(346 * Math.max(0, Math.min(1, ratio))), 6, color);
        mid("敌 " + count + "   分 " + s.score + (pingText || "   废铁 " + (s.scrap || 0)), 713, 22, 15, pingText ? pingColor : Y, 215);
    }
    btn(831, 4, 65, 36, this.showGamepad ? "收起" : "手柄", () => {
        this.showGamepad = !this.showGamepad;
        this.refresh(true);
    });
    btn(904, 4, 49, 36, this.sceneLayer.netClient ? "设置" : "Ⅱ", () => this.toggleMenu());
    for (let i = 0; i < s.players.length; i++) {
        let p = s.players[i],
            x = i ? 886 : 6,
            q = i ? A : G,
            form = p.getActiveForm(),
            active = p.isTransformed(),
            energy =
                active && form
                    ? p.transformTimer / (form.duration + p.transformBonusDur)
                    : p.energy / p.maxEnergy;
        pane(x, 51, 68, 221, S);
        r(x + 4, 55, 60, 25, q);
        mid(i + 1 + "P", x + 34, 68, 17, K);
        sprite(x + 10, 85, 48, () =>
            tank(
                active && form
                    ? 14 + Object.keys(CFG.FORMS).indexOf(form.id)
                    : i
                      ? 4
                      : Math.max(0, CFG.CHASSIS_IDS.indexOf(p.chassisId))
            )
        );
        mid(p.downed ? "待救援" : "HP " + Math.ceil(p.hp), x + 34, 148, 14, p.downed ? R : I, 62);
        for (let j = 0; j < 8; j++) {
            r(x + 7 + 7 * j, 162, 5, 10, j / 8 < p.hp / p.maxHp ? q : S);
            r(x + 7 + 7 * j, 204, 5, 8, j / 8 < energy ? A : S);
        }
        mid(p.shieldHp > 0 ? "盾 " + Math.ceil(p.shieldHp) : "能量", x + 34, 189, 14, A, 62);
        mid(active ? p.transformTimer.toFixed(1) + "s" : Math.floor(p.energy) + "%", x + 34, 230, 15, A);
        mid(
            s.pvpMode
                ? (p.invulnTimer > 0 ? "无敌中" : "命 " + (p.lives || 0) + "/3")
                : active
                  ? "可终结"
                  : form
                    ? form.shortName + (energy >= 1 ? "就绪" : "")
                    : "试炼中",
            x + 34,
            254,
            13,
            s.pvpMode && p.invulnTimer > 0 ? A : Y,
            64
        );
        if (i || s.twoPlayerMode) {
            p.weapons.forEach((v, k) => {
                let d = WEAPONS_DATA.getDisplayInfo(v);
                mid(d.shortName + " " + v.level, x + 34, 293 + k * 22, 13, k === p.weaponIdx ? q : I, 70);
            });
        }
    }
    if (!s.twoPlayerMode) {
        let p = s.players[0];
        for (let j = 0; j < 3; j++) {
            let v = p.weapons[j];
            pane(888, 51 + 76 * j, 64, 68, j === p.weaponIdx ? G : S);
            if (!v) {
                mid("+", 920, 84 + 76 * j, 25, B);
                continue;
            }
            sprite(896, 52 + 76 * j, 48, () =>
                gun(
                    WEAPONS_DATA.IDS.indexOf(v.id),
                    v.level < 3 ? v.level - 1 : (v.level === 3 ? 2 : 4) + (v.branch === "B" ? 1 : 0)
                )
            );
            mid(
                WEAPONS_DATA.getDisplayInfo(v).shortName + " " + v.level,
                920,
                106 + 76 * j,
                13,
                v.level === 4 ? Y : I,
                61
            );
        }
        let mods = Object.keys(WEAPONS_DATA.MOD_TITLES).filter((k) => p.mods[k.slice(4)]);
        mods.forEach((k, j) =>
            mid(WEAPONS_DATA.MOD_TITLES[k] + " " + p.mods[k.slice(4)], 920, 300 + j * 23, 13, A, 71)
        );
        wrap(s.trials ? s.trials.getTopHint() : "", 40, 298, 69, 12, B);
    }
};
GameUI.prototype.cards = function () {
    const { mid, pane, wrap, sprite, gun, drop, tile, area, btn, I, G, A, Y, B, S, R, P } = this.view;
    let shop = this.shop,
        d = this.draft || {},
        dual = !shop && this.isDualDraftMode;
    if (!shop && d.msg) {
        pane(160, 186, 640, 158, A);
        mid(d.msg, 480, 264, 24, I, 594);
        return;
    }
    let rows = shop ? [this.shop.items] : dual ? d.rows : [d.cards];
    let title = shop
        ? "战地工坊    /    废铁 " + this.shop.scrap
        : dual
          ? "双人强化   ·   " + Math.ceil(this.sim.draftTimeout) + " s"
          : d.title || "选择一项强化";
    mid(title, 480, 58, 28, I, 879);
    rows.forEach((row, i) => {
        let width = Math.floor((dual ? 840 : 884) / row.length),
            y = dual ? 101 + i * 208 : 123,
            h = dual ? 184 : 303,
            ready = dual && d.mask & (1 << i);
        if (dual) mid(i ? "2P" : "1P", 31, y + 81, 20, i ? A : G);
        row.forEach((card, j) => {
            let x = (dual ? 67 : 46) + width * j,
                w = width - 15,
                cx = x + w / 2,
                off = shop && this.shop.scrap < card.cost,
                aw = card.type === "weapon_awake",
                branch = card.type === "weapon_branch",
                upgrade = card.type === "weapon_upgrade",
                q =
                    off || ready
                        ? S
                        : aw
                          ? Y
                          : branch
                            ? P
                            : upgrade
                              ? A
                              : shop
                                ? card.color
                                : card.rarity === "epic"
                                  ? Y
                                  : card.rarity === "rare"
                                    ? A
                                    : B;
            pane(x, y, w, h, q);
            mid((i ? 7 : 1) + j, x + 20, y + 21, 18, I);
            let sz = dual ? 56 : 96;
            sprite(Math.floor(cx - sz / 2), y + 10, sz, () => {
                if (shop) {
                    if (j === 0) drop(0);
                    if (j === 1) gun(0, 2);
                    if (j === 2) tile(22);
                    if (j === 3) drop(2);
                } else if (card.weaponId)
                    gun(
                        WEAPONS_DATA.IDS.indexOf(card.weaponId),
                        aw || branch ? (aw ? 4 : 2) + (card.branchKey === "B" ? 1 : 0) : upgrade ? 1 : 0
                    );
                else if (card.id === "mod_armor" || card.id === "mod_vamp") drop(0);
                else if (card.id === "mod_turbo") drop(1);
                else drop(2);
            });
            mid(card.title, cx, y + (dual ? 74 : 124), dual ? 17 : 20, off ? B : I, w - 14);
            wrap(card.desc, cx, y + (dual ? 101 : 160), w - 20, dual ? 13 : 15, I);
            if (card.recipeHint) wrap(card.recipeHint, cx, y + (dual ? 148 : 233), w - 20, dual ? 11 : 13, A);
            if (!dual)
                mid(
                    shop
                        ? card.cost + " 齿轮" + (off ? "  ·  差 " + (card.cost - this.shop.scrap) : "")
                        : aw
                          ? "觉醒 Lv.4"
                          : branch
                            ? "分支 Lv.3"
                            : upgrade
                              ? "晋升 Lv.2"
                              : card.weaponId
                                ? "获得武器"
                                : "强化词条",
                    cx,
                    y + h - 22,
                    16,
                    off ? R : Y
                );
            if (!ready && !off)
                area(x, y, w, h, () => {
                    if (shop) this.buy(j);
                    else if (dual) d.pick(i, j);
                    else d.pick(j);
                });
        });
        if (ready) {
            pane(300, y + 55, 360, 70, G);
            mid(i + 1 + "P 已选定", 480, y + 90, 24, G);
        }
    });
    if (shop) btn(337, 457, 286, 54, "继续出击   ↵", this.leave, G);
    else if (!dual) mid("按数字键或点击卡牌选择", 480, 481, 18, B);
};

GameUI.prototype.refresh = function (force) {
    let now = Date.now(),
        s = this.sim,
        v = this.view;
    if (!force && now < this.nextDraw) return;
    this.nextDraw = now + (this.blocking() ? 140 : 65);
    this.syncDomPad();
    const { start, mid, wrap, hero, land, pane, btn, dim, r, I, G, Y, A, B, R, K, names, accent } = v;
    start(s.stage, Math.floor(now / 140) % 8);
    if (this.result) {
        let { title, summary, won, report: d } = this.result;
        land(s.stage - 1);
        dim(0.61);
        hero(46, 196, 4, won ? 5 : 4);
        if (!won) v.sprite(137, 140, 128, () => v.flame(8, 14, 3));
        mid(title, 219, 108, 40, won ? Y : R, 407);
        mid(summary, 223, 408, 16, I, 421);
        pane(460, 53, 462, 363, accent());
        if (d) {
            mid(
                "评级  " + d.rank + "    /    第 " + s.stage + " 关    " + (d.isDaily ? "每日挑战" : ""),
                691,
                98,
                24,
                Y
            );
            mid(
                d.chassisName + "    " + Math.floor(d.elapsedSec / 60) + " 分 " + (d.elapsedSec % 60) + " 秒",
                691,
                149,
                18
            );
            mid("得分 " + d.score + "   最高 " + d.bestScore + "   通关 " + d.clears, 691, 193, 18, I, 413);
            wrap("超武   " + (d.awakeNames.join(" · ") || "未觉醒"), 691, 238, 407, 16, Y);
            wrap("机甲   " + (d.mechNames.join(" · ") || "本局未解锁"), 691, 294, 407, 16, A);
            if (d.newChassis && d.newChassis.length)
                wrap(
                    "已解锁 " + d.newChassis.map((id) => CFG.CHASSIS[id].name).join(" "),
                    691,
                    357,
                    406,
                    16,
                    G
                );
        } else if (s.pvpMode) {
            let l0 = s.players[0] ? s.players[0].lives || 0 : 0;
            let l1 = s.players[1] ? s.players[1].lives || 0 : 0;
            mid("1v1 随机地图对决", 691, 175, 24, A);
            mid("剩余命数   1P " + l0 + "  :  " + l1 + " 2P", 691, 240, 24, Y);
        } else mid("本局得分   " + s.score, 691, 234, 28, Y);
        btn(
            470,
            443,
            202,
            56,
            this.sceneLayer.netClient ? "返回大厅" : "再来一局",
            () =>
                cc.director.runScene(
                    this.sceneLayer.netClient
                        ? new TitleScene()
                        : new GameScene({ twoPlayerMode: s.twoPlayerMode, pvpMode: s.pvpMode, chassisId: s.chassisId })
                ),
            G
        );
        btn(700, 443, 213, 56, "返回主菜单", () => cc.director.runScene(new TitleScene()));
        return;
    }
    if (this.lastStage !== s.stage) {
        this.lastStage = s.stage;
        this.flash(
            s.pvpMode
                ? "1v1 随机竞技场   ·   每人 3 条命"
                : "0" + s.stage + "  " + names[s.stage - 1] + "   ·   " + s.stageCfg.name
        );
    }
    let p = s.players[0],
        forms = p.unlockedForms.length;
    if (forms > this.forms) this.flash("试炼达成  ·  " + CFG.FORMS[p.unlockedForms[forms - 1]].name);
    if (s.fusionActive && !this.fused) this.flash("双人合体   1P 驾驶  /  2P 炮塔");
    if (p.isTransformed() && !this.transformed) this.flash("机甲变身  ·  " + p.getActiveForm().name);
    this.forms = forms;
    this.fused = s.fusionActive;
    this.transformed = p.isTransformed();
    if (this.draft || this.shop) {
        let next = this.shop || this.draftContext === "stage_clear";
        if (next && s.stage < 6) {
            land(s.stage);
            dim(0.57);
            mid("下一关    0" + (s.stage + 1) + "  /  " + names[s.stage], 480, 87, 16, Y);
        } else dim();
        this.cards();
        return;
    }
    if (this.menu) {
        dim();
        pane(184, 55, 592, 426, accent());
        mid(this.sceneLayer.netClient ? "联机设置 · 战斗继续" : "战斗暂停", 480, 101, 29);
        mid("种子 #" + s.seed + "    /    " + s.stageCfg.name, 480, 144, 17, A);
        ["音乐", "音效", "CRT 滤镜", "自动连射"].forEach((label, i) => {
            let on = [
                !AudioEngine.isMuted(),
                !AudioFX.isMuted(),
                SaveManager.getSettings().crt,
                this.inputMgr.autoFire
            ][i];
            btn(
                235 + (i % 2) * 263,
                181 + Math.floor(i / 2) * 73,
                224,
                54,
                label + "   " + (on ? "开" : "关"),
                () => {
                    [
                        () => AudioEngine.toggleMute(),
                        () => AudioFX.toggleMute(),
                        toggleCrtFilter,
                        () => this.inputMgr.toggleAutoFire()
                    ][i]();
                    this.refresh(true);
                },
                on ? G : null
            );
        });
        mid("移动 WASD   ·   开火 J   ·   变身 K   ·   切枪 L   ·   切形态 V", 480, 348, 16, B);
        btn(235, 389, 224, 55, "继续游戏", () => this.toggleMenu(), G);
        btn(498, 389, 224, 55, "返回主菜单", () => cc.director.runScene(new TitleScene()));
        return;
    }
    this.hud();
    let lost = this.sceneLayer.netClient && (!this.sceneLayer.netClient.connected || this.peerLost);
    let note = lost
        ? "联机中断   ·   等待重新连接"
        : s.players.some((a) => a.downed)
          ? "队友倒地   ·   靠近救援"
          : now < this.until
            ? this.notice
            : null;
    if (note) {
        r(256, 49, 448, 30, K);
        mid(note, 480, 64, 16, lost ? R : accent(), 438);
    }
};
GameUI.prototype.bindTouchEvents = function () {
    var self = this;
    cc.eventManager.addListener(
        {
            event: cc.EventListener.TOUCH_ONE_BY_ONE,
            swallowTouches: false,
            onTouchBegan: function (touch) {
                AudioFX.unlock();
                var loc = touch.getLocation();
                return !!self.view.press(loc.x, CFG.H - loc.y);
            }
        },
        this.root
    );
};

GameUI.prototype.bindDomPad = function () {
    if (typeof document === "undefined") return;
    var pad = document.getElementById("mobilePad");
    if (!pad) return;

    var self = this;
    var leftZone = document.getElementById("mpLeftZone");
    var stickBase = document.getElementById("mpStickBase");
    var stickKnob = document.getElementById("mpStickKnob");
    var dpad = document.getElementById("mpDpad");
    var fireBtn = document.getElementById("mpFire");
    var tfBtn = document.getElementById("mpTransform");
    var swBtn = document.getElementById("mpSwap");
    var modeBtn = document.getElementById("mpModeBtn");
    var autoBtn = document.getElementById("mpAutoBtn");
    var fsBtn = document.getElementById("mpFsBtn");

    var arrows = stickBase ? stickBase.querySelectorAll(".dir-arrow") : [];
    var dkeys = dpad ? dpad.querySelectorAll(".mp-dkey") : [];
    var dirClasses = ["up", "right", "down", "left"];

    var leftTouchId = null;
    var leftMouse = false;
    var originX = 0;
    var originY = 0;
    var dpadTouchId = null;
    var dpadMouse = false;
    var fireTouchId = null;
    var fireMouse = false;

    function on(el, evt, fn, opts) {
        if (!el) return;
        el.addEventListener(evt, fn, opts || false);
        self._domCleanups.push(function () {
            el.removeEventListener(evt, fn, opts || false);
        });
    }

    function setLit(list, dir) {
        for (var i = 0; i < list.length; i++) {
            var cls = dirClasses[dir];
            list[i].classList.toggle("lit", dir !== -1 && list[i].classList.contains(cls));
        }
    }

    function resetLeft() {
        leftTouchId = null;
        leftMouse = false;
        dpadTouchId = null;
        dpadMouse = false;
        self.lastStickDir = -1;
        self.inputMgr.padState.dir = -1;
        if (stickBase) {
            stickBase.classList.remove("engaged");
            stickBase.style.left = "";
            stickBase.style.top = "";
            stickBase.style.bottom = "";
        }
        if (stickKnob) stickKnob.style.transform = "translate3d(0,0,0)";
        setLit(arrows, -1);
        setLit(dkeys, -1);
    }

    function resetFire() {
        fireTouchId = null;
        fireMouse = false;
        self.inputMgr.padState.fire = false;
        if (fireBtn) fireBtn.classList.remove("pressed");
    }

    this._resetDomPad = function () {
        resetLeft();
        resetFire();
    };

    function isPadRotated() {
        return !!(cc.view && cc.view._isRotated) || (window.innerHeight > window.innerWidth);
    }

    function toPadLocal(clientX, clientY) {
        if (isPadRotated()) {
            return { x: clientY, y: window.innerWidth - clientX };
        }
        return { x: clientX, y: clientY };
    }

    function padBounds() {
        if (isPadRotated()) {
            return { w: window.innerHeight, h: window.innerWidth };
        }
        return { w: window.innerWidth, h: window.innerHeight };
    }

    function syncPadOrientation() {
        var rot = isPadRotated();
        pad.classList.toggle("rotated", rot);
        if (rot) {
            pad.style.left = window.innerWidth + "px";
            pad.style.top = "0px";
            pad.style.width = window.innerHeight + "px";
            pad.style.height = window.innerWidth + "px";
        } else {
            pad.style.left = "0px";
            pad.style.top = "0px";
            pad.style.width = "100%";
            pad.style.height = "100%";
        }
    }
    this._syncPadOrientation = syncPadOrientation;
    on(window, "resize", syncPadOrientation);
    on(window, "orientationchange", syncPadOrientation);

    function beginStick(clientX, clientY) {
        AudioFX.unlock();
        var pt = toPadLocal(clientX, clientY);
        var b = padBounds();
        var r = (stickBase && stickBase.offsetWidth ? stickBase.offsetWidth / 2 : 68);
        var minX = r + 8;
        var maxX = Math.max(minX, b.w * 0.46 - r);
        var minY = 90 + r;
        var maxY = Math.max(minY, b.h - r - 8);
        originX = Math.max(minX, Math.min(maxX, pt.x));
        originY = Math.max(minY, Math.min(maxY, pt.y));
        if (stickBase) {
            // stickBase 是 #mpLeftZone (top:86px) 的子元素，需要扣除 leftZone.offsetTop
            var zoneTop = leftZone ? leftZone.offsetTop : 86;
            stickBase.style.left = (originX - r) + "px";
            stickBase.style.top = (originY - zoneTop - r) + "px";
            stickBase.style.bottom = "auto";
            stickBase.classList.add("engaged");
        }
        moveStick(clientX, clientY);
    }

    function moveStick(clientX, clientY) {
        var pt = toPadLocal(clientX, clientY);
        var dx = pt.x - originX;
        var dy = pt.y - originY;
        var dist = Math.hypot(dx, dy);
        var baseR = (stickBase && stickBase.offsetWidth ? stickBase.offsetWidth / 2 : 68);
        var maxR = Math.max(36, baseR * 0.62);
        var clamped = Math.min(maxR, dist);
        var ang = Math.atan2(dy, dx);
        var kx = dist > 0 ? Math.cos(ang) * clamped : 0;
        var ky = dist > 0 ? Math.sin(ang) * clamped : 0;
        if (stickKnob) stickKnob.style.transform = "translate3d(" + kx.toFixed(1) + "px," + ky.toFixed(1) + "px,0)";
        var sDir = InputManager.computeStickDir(dx, -dy, self.lastStickDir);
        self.lastStickDir = sDir;
        self.inputMgr.padState.dir = sDir;
        setLit(arrows, sDir);
    }

    function updateDpad(clientX, clientY) {
        if (!dpad) return;
        var rect = dpad.getBoundingClientRect();
        var centerPt = toPadLocal(rect.left + rect.width / 2, rect.top + rect.height / 2);
        var pt = toPadLocal(clientX, clientY);
        var dx = pt.x - centerPt.x;
        var dy = pt.y - centerPt.y;
        var dir = -1;
        if (Math.hypot(dx, dy) >= 14) {
            dir = Math.abs(dx) >= Math.abs(dy)
                ? (dx > 0 ? CFG.DIR.RIGHT : CFG.DIR.LEFT)
                : (dy < 0 ? CFG.DIR.UP : CFG.DIR.DOWN);
        }
        self.inputMgr.padState.dir = dir;
        setLit(dkeys, dir);
    }

    // 左半屏浮动摇杆：Touch + Mouse
    on(leftZone, "touchstart", function (e) {
        e.preventDefault();
        if (leftTouchId !== null) return;
        var t = e.changedTouches[0];
        if (!t) return;
        leftTouchId = t.identifier;
        beginStick(t.clientX, t.clientY);
    }, { passive: false });

    on(leftZone, "touchmove", function (e) {
        e.preventDefault();
        if (leftTouchId === null) return;
        for (var i = 0; i < e.changedTouches.length; i++) {
            var t = e.changedTouches[i];
            if (t.identifier === leftTouchId) {
                moveStick(t.clientX, t.clientY);
                break;
            }
        }
    }, { passive: false });

    function endStickTouch(e) {
        if (leftTouchId === null) return;
        for (var i = 0; i < e.changedTouches.length; i++) {
            if (e.changedTouches[i].identifier === leftTouchId) {
                resetLeft();
                break;
            }
        }
    }
    on(leftZone, "touchend", endStickTouch, { passive: false });
    on(leftZone, "touchcancel", endStickTouch, { passive: false });

    on(leftZone, "mousedown", function (e) {
        e.preventDefault();
        leftMouse = true;
        beginStick(e.clientX, e.clientY);
    });
    on(window, "mousemove", function (e) {
        if (leftMouse) moveStick(e.clientX, e.clientY);
        if (dpadMouse) updateDpad(e.clientX, e.clientY);
    });
    on(window, "mouseup", function () {
        if (leftMouse || dpadMouse) resetLeft();
        if (fireMouse) resetFire();
    });

    // 大号滑动十字键：Touch + Mouse
    on(dpad, "touchstart", function (e) {
        e.preventDefault();
        AudioFX.unlock();
        if (dpadTouchId !== null) return;
        var t = e.changedTouches[0];
        if (!t) return;
        dpadTouchId = t.identifier;
        updateDpad(t.clientX, t.clientY);
    }, { passive: false });
    on(dpad, "touchmove", function (e) {
        e.preventDefault();
        if (dpadTouchId === null) return;
        for (var i = 0; i < e.changedTouches.length; i++) {
            var t = e.changedTouches[i];
            if (t.identifier === dpadTouchId) {
                updateDpad(t.clientX, t.clientY);
                break;
            }
        }
    }, { passive: false });
    function endDpadTouch(e) {
        if (dpadTouchId === null) return;
        for (var i = 0; i < e.changedTouches.length; i++) {
            if (e.changedTouches[i].identifier === dpadTouchId) {
                resetLeft();
                break;
            }
        }
    }
    on(dpad, "touchend", endDpadTouch, { passive: false });
    on(dpad, "touchcancel", endDpadTouch, { passive: false });
    on(dpad, "mousedown", function (e) {
        e.preventDefault();
        AudioFX.unlock();
        dpadMouse = true;
        updateDpad(e.clientX, e.clientY);
    });

    // 右手超大开火键：按住连发 + 独立 Touch ID
    on(fireBtn, "touchstart", function (e) {
        e.preventDefault();
        AudioFX.unlock();
        if (fireTouchId !== null) return;
        var t = e.changedTouches[0];
        if (!t) return;
        fireTouchId = t.identifier;
        self.inputMgr.padState.fire = true;
        fireBtn.classList.add("pressed");
    }, { passive: false });
    function endFireTouch(e) {
        if (fireTouchId === null) return;
        for (var i = 0; i < e.changedTouches.length; i++) {
            if (e.changedTouches[i].identifier === fireTouchId) {
                resetFire();
                break;
            }
        }
    }
    on(fireBtn, "touchend", endFireTouch, { passive: false });
    on(fireBtn, "touchcancel", endFireTouch, { passive: false });
    on(fireBtn, "mousedown", function (e) {
        e.preventDefault();
        AudioFX.unlock();
        fireMouse = true;
        self.inputMgr.padState.fire = true;
        fireBtn.classList.add("pressed");
    });

    // 次要动作键：变身 / 切枪
    function bindTapBtn(btnEl, action) {
        if (!btnEl) return;
        function trigger(e) {
            e.preventDefault();
            AudioFX.unlock();
            self.inputMgr.triggerPadAction(action);
            btnEl.classList.add("pressed");
            setTimeout(function () { btnEl.classList.remove("pressed"); }, 110);
        }
        on(btnEl, "touchstart", trigger, { passive: false });
        on(btnEl, "mousedown", trigger);
    }
    bindTapBtn(tfBtn, "transform");
    bindTapBtn(swBtn, "swap");

    // 顶部小胶囊：摇杆/十字键、自动连射
    function toggleMode(e) {
        e.preventDefault();
        AudioFX.unlock();
        resetLeft();
        self.padMode = self.padMode === "stick" ? "dpad" : "stick";
        if (typeof SaveManager !== "undefined") SaveManager.updateSetting("padMode", self.padMode);
        self.syncDomPad();
    }
    on(modeBtn, "touchstart", toggleMode, { passive: false });
    on(modeBtn, "click", function (e) { e.preventDefault(); });
    on(modeBtn, "mousedown", toggleMode);

    function toggleAuto(e) {
        e.preventDefault();
        AudioFX.unlock();
        self.inputMgr.toggleAutoFire();
        self.syncDomPad();
    }
    on(autoBtn, "touchstart", toggleAuto, { passive: false });
    on(autoBtn, "click", function (e) { e.preventDefault(); });
    on(autoBtn, "mousedown", toggleAuto);

    function toggleFs(e) {
        e.preventDefault();
        AudioFX.unlock();
        if (typeof window.toggleGameFullscreen === "function") {
            window.toggleGameFullscreen();
        }
    }
    on(fsBtn, "touchstart", toggleFs, { passive: false });
    on(fsBtn, "click", function (e) { e.preventDefault(); });
    on(fsBtn, "mousedown", toggleFs);
    on(document, "fullscreenchange", function () { self.syncDomPad(); });
    on(document, "webkitfullscreenchange", function () { self.syncDomPad(); });

    this.syncDomPad();
};

GameUI.prototype.syncDomPad = function () {
    if (typeof document === "undefined") return;
    var pad = document.getElementById("mobilePad");
    if (!pad) return;
    var active = !!(this.showGamepad && !this.blocking());
    if (this._syncPadOrientation) this._syncPadOrientation();
    pad.classList.toggle("active", active);
    pad.classList.toggle("mode-dpad", this.padMode === "dpad");
    if (!active) {
        if (this._resetDomPad) this._resetDomPad();
        return;
    }
    var modeBtn = document.getElementById("mpModeBtn");
    var autoBtn = document.getElementById("mpAutoBtn");
    var fsBtn = document.getElementById("mpFsBtn");
    var tfBtn = document.getElementById("mpTransform");
    var swBtn = document.getElementById("mpSwap");
    if (modeBtn) modeBtn.textContent = this.padMode === "stick" ? "摇杆" : "十字键";
    if (autoBtn) {
        autoBtn.textContent = this.inputMgr.autoFire ? "连射 开" : "连射 关";
        autoBtn.classList.toggle("on", !!this.inputMgr.autoFire);
    }
    if (fsBtn) {
        var isFs = !!(document.fullscreenElement || document.webkitFullscreenElement);
        fsBtn.textContent = isFs ? "退出全屏" : "全屏";
        fsBtn.classList.toggle("on", isFs);
    }
    var s = this.sim;
    var myP = s.players[this.sceneLayer.netRole === "guest" ? 1 : 0] || s.players[0];
    if (tfBtn) {
        var hideTf = !!(s.pvpMode && (!myP || !myP.hasUnlockedForm()));
        tfBtn.classList.toggle("hidden", hideTf);
    }
    if (swBtn) {
        var hideSw = !!(s.pvpMode && (!myP || !myP.weapons || myP.weapons.length <= 1));
        swBtn.classList.toggle("hidden", hideSw);
    }
};

GameUI.prototype.destroy = function () {
    if (this._resetDomPad) this._resetDomPad();
    if (typeof document !== "undefined") {
        var pad = document.getElementById("mobilePad");
        if (pad) pad.classList.remove("active");
    }
    if (this._domCleanups) {
        for (var i = 0; i < this._domCleanups.length; i++) this._domCleanups[i]();
        this._domCleanups = [];
    }
};
