(function (global) {
    // 因果溯源试炼追踪器：监听 EventBus 精准判定 5 大极难变身机甲试炼
    var TERRAIN_CAUSES = {
        barrel: true,
        mine: true,
        cryo: true,
        tesla_box: true,
        water_shock: true,
        ice_drown: true,
        bridge_drown: true,
        fire_grass: true,
        turret: true
    };

    var WATER_ICE_CAUSES = {
        water_shock: true,
        ice_drown: true,
        bridge_drown: true
    };

    function TrialTracker(bus, sim) {
        this.bus = bus;
        this.sim = sim;
        this.reset();
        this.bindEvents();
    }

    TrialTracker.prototype.reset = function () {
        this.stats = {
            bricksBroken: 0,
            steelsBroken: 0,
            maxChainKills: 0,
            waterIceKills: 0,
            terrainKills: 0,
            flawlessFastClears: 0,
            defendFullBaseClears: 0,
            titanBossDefeated: false,
            flawlessBossKill: false,
            revivesUsed: 0,
            hasAwakeWeapon: false
        };
        this.stageDamageTaken = 0;
        this.stageStartTime = 0;
        this.unlocked = {};
    };

    TrialTracker.prototype.bindEvents = function () {
        var self = this;

        this.bus.on("STAGE_STARTED", function () {
            self.stageDamageTaken = 0;
            self.stageStartTime = self.sim ? self.sim.elapsed : 0;
        });

        this.bus.on("TILE_BROKEN", function (ev) {
            if (!ev) return;
            if (ev.type === "brick") self.stats.bricksBroken++;
            else if (ev.type === "steel") self.stats.steelsBroken++;
            self.evaluateAll();
        });

        this.bus.on("PLAYER_DAMAGED", function (ev) {
            if (ev && ev.amount > 0) self.stageDamageTaken += ev.amount;
        });

        this.bus.on("PLAYER_REVIVED", function () {
            self.stats.revivesUsed++;
        });

        this.bus.on("WEAPON_AWAKENED", function () {
            self.stats.hasAwakeWeapon = true;
            self.evaluateAll();
        });

        this.bus.on("ENEMY_KILLED", function (ev) {
            if (!ev) return;
            var cause = ev.cause || "";
            var chainId = ev.chainId || 0;

            if (chainId && self.sim && self.sim.world && self.sim.world.chains[chainId]) {
                var chain = self.sim.world.chains[chainId];
                if (chain.kills > self.stats.maxChainKills) {
                    self.stats.maxChainKills = chain.kills;
                }
                if (TERRAIN_CAUSES[chain.rootCause]) {
                    cause = chain.rootCause;
                }
            }

            if (WATER_ICE_CAUSES[ev.cause] || WATER_ICE_CAUSES[cause]) {
                self.stats.waterIceKills++;
            }
            if (TERRAIN_CAUSES[ev.cause] || TERRAIN_CAUSES[cause]) {
                self.stats.terrainKills++;
            }

            if (ev.enemy && ev.enemy.isBoss) {
                if (ev.enemy.enemyType === "boss_titan") {
                    self.stats.titanBossDefeated = true;
                }
                if (self.stageDamageTaken === 0 && self.stats.revivesUsed === 0) {
                    self.stats.flawlessBossKill = true;
                }
            }

            self.evaluateAll();
        });

        this.bus.on("STAGE_CLEARED", function (ev) {
            if (!ev) return;
            var dur = (self.sim ? self.sim.elapsed : 0) - self.stageStartTime;
            // 无伤速通一关（未受到伤害且 <= 48 秒）
            if (self.stageDamageTaken === 0 && dur <= 48) {
                self.stats.flawlessFastClears++;
                if (self.sim && !self.sim.noSave && typeof SaveManager !== "undefined") {
                    SaveManager.recordFlawlessFastClear();
                }
            }
            // 防护关己方老鹰基地 100% 满血通关
            if (ev.mode === CFG.LEVEL_MODE.DEFEND && self.sim && self.sim.world &&
                self.sim.world.allyBaseHp >= self.sim.world.allyBaseMaxHp) {
                self.stats.defendFullBaseClears++;
            }
            self.evaluateAll();
        });
    };

    TrialTracker.prototype.unlockForm = function (formId) {
        if (this.unlocked[formId]) return false;
        this.unlocked[formId] = true;
        var formCfg = CFG.FORMS[formId];
        if (this.sim && this.sim.grantUnlockedForm) {
            this.sim.grantUnlockedForm(formId);
        }
        this.bus.emit("TRIAL_UNLOCKED", { formId: formId, form: formCfg });
        return true;
    };

    TrialTracker.prototype.evaluateAll = function () {
        var s = this.stats;

        // 1. 重装双足机甲：单局摧毁 120+ 砖墙与 15+ 钢墙，且单条连锁爆炸同时消灭 >= 4 台敌坦
        if (!this.unlocked.mech && s.bricksBroken >= 120 && s.steelsBroken >= 15 && s.maxChainKills >= 4) {
            this.unlockForm("mech");
        }

        // 2. 悬浮雷霆战车：水域导电或破冰沉敌击杀 >= 8 台敌军，且无伤速通一关
        if (!this.unlocked.hover && s.waterIceKills >= 8 && s.flawlessFastClears >= 1) {
            this.unlockForm("hover");
        }

        // 3. 攻城要塞巨炮：防护关老鹰基地 100% 满血通关，且击败第 3 关泰坦 Boss
        if (!this.unlocked.siege && s.defendFullBaseClears >= 1 && s.titanBossDefeated) {
            this.unlockForm("siege");
        }

        // 4. 战地工程机甲：纯地形手段累计击杀 >= 15 台敌军
        if (!this.unlocked.engineer && s.terrainKills >= 15) {
            this.unlockForm("engineer");
        }

        // 5. 终极隐藏：像素神机·终焉高达（拥有 Lv.4 金色超武 + 无复活无伤斩杀 Boss）
        if (!this.unlocked.god_mech && s.hasAwakeWeapon && s.flawlessBossKill && s.revivesUsed === 0) {
            this.unlockForm("god_mech");
        }
    };

    // 返回给 HUD 展示的最接近完成的试炼提示
    TrialTracker.prototype.getTopHint = function () {
        var s = this.stats;
        var items = [
            { id: "engineer", pct: Math.min(1, s.terrainKills / 15), text: "工程试炼\n地形杀 " + s.terrainKills + "/15" },
            { id: "hover", pct: (Math.min(1, s.waterIceKills / 8) + Math.min(1, s.flawlessFastClears)) / 2, text: "雷霆试炼\n水冰杀 " + s.waterIceKills + "/8" },
            { id: "mech", pct: (Math.min(1, s.bricksBroken / 120) + Math.min(1, s.steelsBroken / 15) + Math.min(1, s.maxChainKills / 4)) / 3, text: "重装试炼\n连锁 " + s.maxChainKills + "/4" },
            { id: "siege", pct: (Math.min(1, s.defendFullBaseClears) + (s.titanBossDefeated ? 1 : 0)) / 2, text: "要塞试炼\n满血守家" },
            { id: "god_mech", pct: ((s.hasAwakeWeapon ? 0.5 : 0) + (s.flawlessBossKill ? 0.5 : 0)), text: "神机试炼\n超武无伤王" }
        ];
        var best = null;
        for (var i = 0; i < items.length; i++) {
            if (this.unlocked[items[i].id]) continue;
            if (!best || items[i].pct > best.pct) best = items[i];
        }
        return best ? best.text : "全机甲试炼\n已达成!";
    };

    global.TrialTracker = TrialTracker;
    if (typeof module !== "undefined" && module.exports) {
        module.exports = TrialTracker;
    }
})(typeof window !== "undefined" ? window : global);
