// 极简 Cocos 桥接场景：将 SimEngine、GameRenderer、InputManager、GameUI 串联起来
var GameScene = cc.Scene.extend({
    ctor: function (opts) {
        this._super();
        this.opts = (typeof opts === "boolean") ? { twoPlayerMode: opts } : (opts || {});
    },

    onEnter: function () {
        this._super();
        this.addChild(new GameLayer(this.opts));
    }
});

var GameLayer = cc.LayerColor.extend({
    ctor: function (opts) {
        this._super(cc.color(15, 19, 28, 255), CFG.W, CFG.H);
        opts = opts || {};
        this.netClient = opts.netClient || null;
        this.netRole = opts.netRole || "local"; // "local" | "host" | "guest"

        this.sim = new SimEngine(opts);
        // 联机客机与房主各自用熟悉的 1P 键位/掌机操作自己角色
        this.inputMgr = new InputManager(this.sim.twoPlayerMode && this.netRole === "local");
        this.renderer = new GameRenderer(this, this.sim);
        this.ui = new GameUI(this, this.sim, this.inputMgr);

        var self = this;
        if (typeof AudioEngine !== "undefined") {
            AudioEngine.setMode(this.sim.mode === CFG.LEVEL_MODE.BOSS ? "boss" : "battle");
        }
        this.sim.bus.on("STAGE_STARTED", function (ev) {
            if (typeof AudioEngine !== "undefined") {
                var isHigh = ev.cfg && (ev.cfg.mode === CFG.LEVEL_MODE.BOSS || ev.stage === 5);
                AudioEngine.setMode(isHigh ? "boss" : "battle");
            }
        });
        this.sim.bus.on("BOSS_PHASE_CHANGED", function (ev) {
            if (typeof AudioEngine !== "undefined" && ev) {
                if (ev.phase >= 3) AudioEngine.setMode("boss_p3", ev.bpm || 165);
                else if (ev.bpm) AudioEngine.setBpm(ev.bpm);
            }
        });
        this.sim.bus.on("SHOW_DRAFT", function (ev) {
            self.ui.draftContext = ev.context;
            self.ui.hideWorkshop();
            if (ev.twoPlayerDraft && self.netRole === "local") {
                self.ui.showDualDraftCards(ev.cardsByPlayer, ev.readyMask || 0, function (pIdx, cIdx) {
                    self.sim.pickRoguelikeCardForPlayer(pIdx, cIdx);
                }, ev.title);
            } else if (ev.twoPlayerDraft && self.netRole === "guest") {
                var myCards = (ev.cardsByPlayer && ev.cardsByPlayer[1]) ? ev.cardsByPlayer[1] : ev.cards;
                self.ui.showRoguelikeCards(myCards, function (idx) {
                    self.ui.showDraftWaiting("✓ 2P 已选定，等待房主 1P 选卡...");
                    if (self.netClient) self.netClient.sendGuestDraftPick(idx);
                }, "2P 独立选卡（按 1/2/3 或点击 · 20s 超时兜底）");
            } else if (ev.twoPlayerDraft && self.netRole === "host") {
                var hostCards = (ev.cardsByPlayer && ev.cardsByPlayer[0]) ? ev.cardsByPlayer[0] : ev.cards;
                self.ui.showRoguelikeCards(hostCards, function (idx) {
                    self.ui.showDraftWaiting("✓ 1P 已选定，等待队友 2P 选卡...");
                    self.sim.pickRoguelikeCardForPlayer(0, idx);
                }, "1P 独立选卡（按 1/2/3 或点击 · 20s 超时兜底）");
            } else {
                self.ui.showRoguelikeCards(ev.cards, function (idx) {
                    self.ui.hideRoguelikeCards();
                    self.sim.pickRoguelikeCard(idx);
                }, ev.title);
            }
        });
        this.sim.bus.on("DRAFT_PLAYER_READY", function (ev) {
            if (self.netRole === "local" && self.sim.pendingCardsByPlayer && self.ui.draft) {
                self.ui.showDualDraftCards(self.sim.pendingCardsByPlayer, ev.readyMask, function (pIdx, cIdx) {
                    self.sim.pickRoguelikeCardForPlayer(pIdx, cIdx);
                });
            }
        });
        this.sim.bus.on("DRAFT_COMPLETE", function () {
            self.ui.hideRoguelikeCards();
        });
        this.sim.bus.on("SHOW_WORKSHOP", function (ev) {
            self.ui.hideRoguelikeCards();
            self.ui.showWorkshop(ev, function (idx) {
                self.sim.buyWorkshopItem(idx);
            }, function () {
                self.sim.leaveWorkshop();
            });
        });
        this.sim.bus.on("HIDE_WORKSHOP", function () {
            self.ui.hideWorkshop();
        });
        this.sim.bus.on("GAME_OVER", function (ev) {
            self.ui.showEndModal("战斗失败", ev.reason + "  |  第 " + ev.stage + "/6 关 · 总分 " + ev.score, false, ev.report);
        });
        this.sim.bus.on("CAMPAIGN_VICTORY", function (ev) {
            self.ui.showEndModal("魔鬼战役通关！", "成功征服全部 6 关 · 总分 " + ev.score + " · 种子 #" + (self.sim.seed % 100000), true, ev.report);
        });
        this.sim.bus.on("PVP_VICTORY", function (ev) {
            var winner = (ev && ev.winnerLabel) || "1P";
            var l0 = (ev && ev.lives && ev.lives[0] !== undefined) ? ev.lives[0] : 0;
            var l1 = (ev && ev.lives && ev.lives[1] !== undefined) ? ev.lives[1] : 0;
            self.ui.showEndModal(winner + " 获胜！", "1v1 对决结束  |  剩余命数 1P " + l0 + " : " + l1 + " 2P", true, null);
        });

        if (this.netClient) {
            if (this.netRole === "host") this.netClient.attachHostSim(this.sim);
            else if (this.netRole === "guest") this.netClient.attachGuestSim(this.sim);
        }

        this.bindKeyboard();
        this.scheduleUpdate();
    },

    onExit: function () {
        if (this.ui && this.ui.destroy) this.ui.destroy();
        if (this.netClient) this.netClient.disconnect();
        this._super();
    },

    bindKeyboard: function () {
        var self = this;
        var isDev = (typeof window !== "undefined" && window.location && window.location.search.indexOf("dev=1") !== -1);
        var devCycle = 0;
        cc.eventManager.addListener({
            event: cc.EventListener.KEYBOARD,
            onKeyPressed: function (keyCode) {
                AudioFX.unlock();
                if (keyCode === cc.KEY.escape) {
                    self.ui.toggleMenu();
                    return;
                }
                if (self.ui.menu || self.ui.result) return;
                if (self.ui.draft) {
                    if (self.ui.draft.msg) return;
                    var pickSingle = function (idx) {
                        if (self.netRole === "guest") {
                            self.ui.showDraftWaiting("✓ 2P 已选定，等待房主 1P 选卡...");
                            if (self.netClient) self.netClient.sendGuestDraftPick(idx);
                        } else if (self.netRole === "host") {
                            self.ui.showDraftWaiting("✓ 1P 已选定，等待队友 2P 选卡...");
                            self.sim.pickRoguelikeCardForPlayer(0, idx);
                        } else if (self.ui.isDualDraftMode) {
                            self.sim.pickRoguelikeCardForPlayer(0, idx);
                        } else {
                            self.ui.hideRoguelikeCards();
                            self.sim.pickRoguelikeCard(idx);
                        }
                    };
                    if (keyCode === 49 || keyCode === 97) pickSingle(0);
                    else if (keyCode === 50 || keyCode === 98) pickSingle(1);
                    else if (keyCode === 51 || keyCode === 99) pickSingle(2);
                    else if (self.ui.isDualDraftMode && (keyCode === 55 || keyCode === 103)) self.sim.pickRoguelikeCardForPlayer(1, 0);
                    else if (self.ui.isDualDraftMode && (keyCode === 56 || keyCode === 104)) self.sim.pickRoguelikeCardForPlayer(1, 1);
                    else if (self.ui.isDualDraftMode && (keyCode === 57 || keyCode === 105)) self.sim.pickRoguelikeCardForPlayer(1, 2);
                    return;
                }
                if (self.ui.shop) {
                    if (keyCode === 49 || keyCode === 97) self.sim.buyWorkshopItem(0);
                    else if (keyCode === 50 || keyCode === 98) self.sim.buyWorkshopItem(1);
                    else if (keyCode === 51 || keyCode === 99) self.sim.buyWorkshopItem(2);
                    else if (keyCode === 52 || keyCode === 100) self.sim.buyWorkshopItem(3);
                    else if (keyCode === cc.KEY.space || keyCode === cc.KEY.enter) self.sim.leaveWorkshop();
                    return;
                }
                if (isDev) {
                    var p = self.sim.players[0];
                    if (keyCode === 114 && self.sim.twoPlayerMode) { // F3: 预览双人合体像素高达
                        self.sim.startFusionMech();
                        return;
                    }
                    if (keyCode === 116) { // F5: 预览 S 级通关勋章战报
                        self.sim.stage = 6;
                        self.sim.score = Math.max(self.sim.score, 9600);
                        p.equipOrUpgradeWeapon("cannon", 4, "A");
                        p.unlockForm("god_mech");
                        self.sim.onStageVictory();
                        return;
                    }
                    if (keyCode === 117) { // F6: 循环体验 第3关泰坦Boss -> 战地工坊 -> 第6关终焉母舰
                        devCycle = (devCycle + 1) % 3;
                        if (devCycle === 1) {
                            self.sim.startStage(3);
                        } else if (devCycle === 2) {
                            self.sim.scrap = Math.max(self.sim.scrap, 140);
                            self.sim.stage = 3;
                            self.sim.openWorkshop();
                        } else {
                            self.sim.startStage(6);
                        }
                        return;
                    } else if (keyCode === 118) { // F7: 三槽位 + Lv.3 分支选卡预览
                        p.weapons = [
                            { id: "cannon", level: 2, branch: null, awakeId: null },
                            { id: "laser", level: 3, branch: "A", awakeId: null },
                            { id: "tesla", level: 3, branch: "A", awakeId: null }
                        ];
                        p.weaponIdx = 0;
                        self.sim.openDraft("weapon_core");
                        return;
                    } else if (keyCode === 119) { // F8: 补齐共鸣词条 + Lv.4 金色超武觉醒选卡预览
                        p.mods.rapid = Math.max(1, p.mods.rapid);
                        p.mods.bounce = Math.max(1, p.mods.bounce);
                        p.mods.triple = Math.max(1, p.mods.triple);
                        if (p.weapons[0].level < 3) { p.weapons[0].level = 3; p.weapons[0].branch = "A"; }
                        self.sim.openDraft("weapon_core");
                        return;
                    } else if (keyCode === 120) { // F9: 3 槽满觉醒金色超武实战测试
                        p.weapons = [
                            { id: "cannon", level: 4, branch: "A", awakeId: "metal_storm" },
                            { id: "laser", level: 4, branch: "A", awakeId: "prismatic_deathray" },
                            { id: "tesla", level: 4, branch: "A", awakeId: "storm_matrix" }
                        ];
                        p.weaponIdx = 1;
                        self.sim.bus.emit("SFX", { name: "awaken" });
                        self.sim.bus.emit("FX", { kind: "ring", x: p.x, y: p.y, r: 90, color: "#ffd166" });
                        return;
                    } else if (keyCode === 121) { // F10: 一键解锁全部 5 大试炼机甲并满能
                        var forms = ["mech", "hover", "siege", "engineer", "god_mech"];
                        for (var fi = 0; fi < forms.length; fi++) p.unlockForm(forms[fi]);
                        p.formId = "god_mech";
                        p.formIdx = 4;
                        p.energy = p.maxEnergy;
                        self.sim.bus.emit("SFX", { name: "awaken" });
                        self.sim.bus.emit("FX", { kind: "text", x: p.x, y: p.y + 24, text: "全5机甲解锁! 按K变身 V切换", color: "#ffd166" });
                        return;
                    }
                }
                self.inputMgr.onKeyDown(keyCode);
            },
            onKeyReleased: function (keyCode) {
                self.inputMgr.onKeyUp(keyCode);
            }
        }, this);
    },

    update: function (dt) {
        if (this.ui.menu && this.netRole === "local") return;
        dt = Math.min(dt, 0.05);
        if (this.renderer.hitstopTimer > 0) {
            this.renderer.hitstopTimer -= dt;
            this.renderer.render(dt);
            this.ui.refresh();
            return;
        }
        var inputs = this.inputMgr.consumeFrameInputs();
        if (this.netRole === "host" && this.netClient) {
            var gInp = this.netClient.consumeGuestInputForHost();
            this.sim.stepFrame(dt, [inputs[0], gInp]);
            this.netClient.hostTick(dt);
        } else if (this.netRole === "guest" && this.netClient) {
            this.netClient.guestTick(dt, inputs[0]);
        } else {
            this.sim.stepFrame(dt, inputs);
        }
        this.renderer.render(dt);
        this.ui.refresh();
    }
});
