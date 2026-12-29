(function (global) {
    // 版本化本地存档管理器：生涯记录、三大像素图鉴（12超武/5机甲/9敌军）、4款成就底盘与视听操控偏好
    var STORAGE_KEY = "PIXEL_TANK_ROGUELIKE_SAVE_V1";
    var SCHEMA_VERSION = 1;

    function createDefaultData() {
        return {
            version: SCHEMA_VERSION,
            selectedChassis: "standard",
            unlockedChassis: { standard: true },
            stats: {
                runs: 0,
                maxStage: 1,
                clears: 0,
                bestScore: 0,
                bestClearSec: 0,
                totalKills: 0,
                totalTerrainKills: 0,
                bossKills: 0,
                flawlessFastClears: 0,
                dailyDate: "",
                dailyBestScore: 0
            },
            codex: {
                superWeapons: {}, // { [awakeId]: true }
                mechs: {},        // { [formId]: true }
                enemies: {}       // { [enemyType]: { seen: true, kills: n } }
            },
            settings: {
                crt: false,
                padMode: "dpad",  // "dpad" | "stick"
                autoFire: false,
                bgmMuted: false,
                sfxMuted: false
            }
        };
    }

    function deepMergeDefaults(raw) {
        var def = createDefaultData();
        if (!raw || typeof raw !== "object") return def;
        if (raw.selectedChassis && def.unlockedChassis) def.selectedChassis = raw.selectedChassis;
        if (raw.unlockedChassis && typeof raw.unlockedChassis === "object") {
            for (var k in raw.unlockedChassis) if (raw.unlockedChassis[k]) def.unlockedChassis[k] = true;
        }
        if (raw.stats && typeof raw.stats === "object") {
            for (var s in def.stats) {
                if (raw.stats[s] !== undefined) def.stats[s] = raw.stats[s];
            }
        }
        if (raw.codex && typeof raw.codex === "object") {
            if (raw.codex.superWeapons) def.codex.superWeapons = raw.codex.superWeapons;
            if (raw.codex.mechs) def.codex.mechs = raw.codex.mechs;
            if (raw.codex.enemies) def.codex.enemies = raw.codex.enemies;
        }
        if (raw.settings && typeof raw.settings === "object") {
            for (var g in def.settings) {
                if (raw.settings[g] !== undefined) def.settings[g] = raw.settings[g];
            }
        }
        if (!def.unlockedChassis[def.selectedChassis]) {
            def.selectedChassis = "standard";
        }
        def.version = SCHEMA_VERSION;
        return def;
    }

    function getTodayTag() {
        var d = new Date();
        return d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate();
    }

    var memoryStore = {};
    function getStorage() {
        try {
            if (typeof window !== "undefined" && window.localStorage) {
                return window.localStorage;
            }
        } catch (e) {}
        return {
            getItem: function (k) { return Object.prototype.hasOwnProperty.call(memoryStore, k) ? memoryStore[k] : null; },
            setItem: function (k, v) { memoryStore[k] = String(v); },
            removeItem: function (k) { delete memoryStore[k]; }
        };
    }

    var SaveManager = {
        data: createDefaultData(),
        _loaded: false,

        load: function () {
            var store = getStorage();
            try {
                var rawStr = store.getItem(STORAGE_KEY);
                if (rawStr) {
                    this.data = deepMergeDefaults(JSON.parse(rawStr));
                } else {
                    this.data = createDefaultData();
                }
            } catch (e) {
                // 存档损坏时安全回退默认结构，不崩游戏
                this.data = createDefaultData();
            }
            this._loaded = true;
            return this.data;
        },

        save: function () {
            var store = getStorage();
            try {
                store.setItem(STORAGE_KEY, JSON.stringify(this.data));
            } catch (e) {}
            return this.data;
        },

        reset: function () {
            this.data = createDefaultData();
            this.save();
            return this.data;
        },

        ensureLoaded: function () {
            if (!this._loaded) this.load();
            return this.data;
        },

        getSettings: function () {
            return this.ensureLoaded().settings;
        },

        updateSetting: function (key, value) {
            this.ensureLoaded().settings[key] = value;
            this.save();
            return this.data.settings;
        },

        selectChassis: function (chassisId) {
            var d = this.ensureLoaded();
            if (!d.unlockedChassis[chassisId]) return false;
            d.selectedChassis = chassisId;
            this.save();
            return true;
        },

        getSelectedChassis: function () {
            return this.ensureLoaded().selectedChassis || "standard";
        },

        unlockChassis: function (chassisId) {
            var d = this.ensureLoaded();
            if (d.unlockedChassis[chassisId]) return false;
            d.unlockedChassis[chassisId] = true;
            this.save();
            return true;
        },

        evaluateChassisUnlocks: function () {
            var d = this.ensureLoaded();
            var newly = [];
            var s = d.stats;
            // 疾风幽灵号：到达第 3 关 或 完成 1 次无伤速通
            if (!d.unlockedChassis.ghost && (s.maxStage >= 3 || s.flawlessFastClears >= 1)) {
                d.unlockedChassis.ghost = true;
                newly.push("ghost");
            }
            // 爆破工兵号：累计纯地形击杀 >= 15 或 解锁战地工程机甲
            if (!d.unlockedChassis.sapper && (s.totalTerrainKills >= 15 || d.codex.mechs.engineer)) {
                d.unlockedChassis.sapper = true;
                newly.push("sapper");
            }
            // 过载实验号：觉醒任意 1 把 Lv.4 超武 或 击败任意 Boss
            var awakeCount = Object.keys(d.codex.superWeapons).length;
            if (!d.unlockedChassis.overdrive && (awakeCount >= 1 || s.bossKills >= 1)) {
                d.unlockedChassis.overdrive = true;
                newly.push("overdrive");
            }
            if (newly.length) this.save();
            return newly;
        },

        recordRunStart: function () {
            var d = this.ensureLoaded();
            d.stats.runs++;
            this.save();
        },

        recordStageReached: function (stageNum) {
            var d = this.ensureLoaded();
            if (stageNum > d.stats.maxStage) {
                d.stats.maxStage = stageNum;
                this.evaluateChassisUnlocks();
                this.save();
            }
        },

        recordEnemySeen: function (enemyType) {
            if (!enemyType) return;
            var d = this.ensureLoaded();
            if (!d.codex.enemies[enemyType]) {
                d.codex.enemies[enemyType] = { seen: true, kills: 0 };
                this.save();
            }
        },

        recordEnemyKill: function (enemyType, isBoss, isTerrain) {
            var d = this.ensureLoaded();
            d.stats.totalKills++;
            if (isBoss) d.stats.bossKills++;
            if (isTerrain) d.stats.totalTerrainKills++;
            if (enemyType) {
                if (!d.codex.enemies[enemyType]) d.codex.enemies[enemyType] = { seen: true, kills: 0 };
                d.codex.enemies[enemyType].seen = true;
                d.codex.enemies[enemyType].kills++;
            }
            this.evaluateChassisUnlocks();
            this.save();
        },

        recordSuperWeapon: function (awakeId) {
            if (!awakeId) return;
            var d = this.ensureLoaded();
            d.codex.superWeapons[awakeId] = true;
            this.evaluateChassisUnlocks();
            this.save();
        },

        recordMechUnlocked: function (formId) {
            if (!formId) return;
            var d = this.ensureLoaded();
            d.codex.mechs[formId] = true;
            this.evaluateChassisUnlocks();
            this.save();
        },

        recordFlawlessFastClear: function () {
            var d = this.ensureLoaded();
            d.stats.flawlessFastClears++;
            this.evaluateChassisUnlocks();
            this.save();
        },

        // 结算并生成像素通关/战败勋章战报
        finalizeRun: function (sim, isVictory) {
            var d = this.ensureLoaded();
            var elapsedSec = Math.max(1, Math.round(sim.elapsed || 0));
            if (sim.stage > d.stats.maxStage) d.stats.maxStage = sim.stage;
            if (sim.score > d.stats.bestScore) d.stats.bestScore = sim.score;

            if (sim.isDaily) {
                var today = getTodayTag();
                if (d.stats.dailyDate !== today) {
                    d.stats.dailyDate = today;
                    d.stats.dailyBestScore = sim.score;
                } else if (sim.score > d.stats.dailyBestScore) {
                    d.stats.dailyBestScore = sim.score;
                }
            }

            if (isVictory) {
                d.stats.clears++;
                if (d.stats.bestClearSec === 0 || elapsedSec < d.stats.bestClearSec) {
                    d.stats.bestClearSec = elapsedSec;
                }
            }

            var newChassis = this.evaluateChassisUnlocks();
            this.save();

            // 收集本局亮眼装备与勋章
            var p0 = sim.players && sim.players[0];
            var awakeNames = [];
            if (p0 && p0.weapons && typeof WEAPONS_DATA !== "undefined") {
                for (var i = 0; i < p0.weapons.length; i++) {
                    var info = WEAPONS_DATA.getDisplayInfo(p0.weapons[i]);
                    if (info.isAwake) awakeNames.push(info.name);
                }
            }
            var mechNames = [];
            if (p0 && p0.unlockedForms) {
                for (var m = 0; m < p0.unlockedForms.length; m++) {
                    var f = CFG.FORMS[p0.unlockedForms[m]];
                    if (f) mechNames.push(f.shortName);
                }
            }

            var rank = "B";
            if (isVictory && (awakeNames.length >= 1 || sim.score >= 8000)) rank = "S";
            else if (isVictory || sim.stage >= 5) rank = "A";
            else if (sim.stage <= 2) rank = "C";

            var ch = CFG.CHASSIS[sim.chassisId || "standard"] || CFG.CHASSIS.standard;
            return {
                victory: !!isVictory,
                rank: rank,
                stage: sim.stage,
                score: sim.score,
                elapsedSec: elapsedSec,
                seed: sim.seed % 100000,
                isDaily: !!sim.isDaily,
                chassisName: ch.name,
                awakeNames: awakeNames,
                mechNames: mechNames,
                newChassis: newChassis,
                bestScore: d.stats.bestScore,
                clears: d.stats.clears,
                bestClearSec: d.stats.bestClearSec
            };
        },

        // 统计三大图鉴收集进度
        getCodexSummary: function () {
            var d = this.ensureLoaded();
            var swCount = Object.keys(d.codex.superWeapons).length;
            var mechCount = Object.keys(d.codex.mechs).length;
            var enemyCount = Object.keys(d.codex.enemies).length;
            return {
                superWeapons: swCount, superWeaponsTotal: 12,
                mechs: mechCount, mechsTotal: 5,
                enemies: enemyCount, enemiesTotal: 9
            };
        }
    };

    SaveManager.load();

    global.SaveManager = SaveManager;
    if (typeof module !== "undefined" && module.exports) {
        module.exports = SaveManager;
    }
})(typeof window !== "undefined" ? window : global);
