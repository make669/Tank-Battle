(function (global) {
    var nextEntityId = 1;

    function SimTank(opts) {
        this.id = nextEntityId++;
        this.isPlayer = !!opts.isPlayer;
        this.playerIndex = opts.playerIndex || 0;
        this.enemyType = opts.enemyType || null;
        this.isBoss = !!opts.isBoss;

        this.x = opts.x;
        this.y = opts.y;
        this.vx = 0;
        this.vy = 0;
        this.dir = opts.dir !== undefined ? opts.dir : CFG.DIR.UP;
        this.size = opts.size || 26;
        this.half = this.size / 2;

        this.alive = true;
        this.lives = opts.lives !== undefined ? opts.lives : 3;
        this.invulnTimer = 0;
        this.downed = false;
        this.downedTimer = 0;
        this.reviveProgress = 0;
        this.fused = false;
        this.fireCd = 0;
        this.flashTimer = 0;
        this.slowTimer = 0;
        this.stunTimer = 0;
        this.freezeMeter = 0;
        this.frozenTimer = 0;
        this.recoilOffset = 0;
        this.trackDist = 0;
        this.inGrass = false;
        this.armorBrokenTimer = 0;
        this.shieldHp = 0;

        if (this.isPlayer) {
            var chId = opts.chassisId || "standard";
            var chCfg = (CFG.CHASSIS && CFG.CHASSIS[chId]) || CFG.CHASSIS.standard;
            this.chassisId = chCfg.id;
            this.maxHp = chCfg.maxHp;
            this.hp = chCfg.maxHp;
            this.baseSpeed = chCfg.speed;
            // 3 武器槽位四阶晋升状态：{ id, level: 1..4, branch: null|'A'|'B', awakeId: null|string }
            this.weapons = [{ id: chCfg.startWeapon || "cannon", level: 1, branch: null, awakeId: null }];
            this.weaponIdx = 0;
            // 硬核试炼底线：开局为纯净硬核坦克，机甲绝不白送，需局内试炼达成解锁！
            this.unlockedForms = [];
            this.formId = null;
            this.formIdx = 0;
            this.energy = chCfg.startEnergy !== undefined ? chCfg.startEnergy : 25;
            this.maxEnergy = 100;
            this.transformTimer = 0;
            this.transformBonusDur = 0;
            this.mechShotCount = 0;
            this.repairAuraTimer = 0;
            var sm = chCfg.startMods || {};
            this.mods = {
                triple: sm.triple || 0, pierce: sm.pierce || 0, bounce: sm.bounce || 0, blast: sm.blast || 0,
                rapid: sm.rapid || 0, damage: sm.damage || 0, turbo: sm.turbo || 0, vamp: sm.vamp || 0, breakSteel: !!sm.breakSteel
            };
        } else {
            var eCfg = ENEMIES_DATA[this.enemyType];
            var scale = opts.hpScale || 1;
            this.role = eCfg.role;
            this.maxHp = Math.round(eCfg.hp * scale);
            this.hp = this.maxHp;
            this.baseSpeed = eCfg.speed;
            this.fireCdMax = eCfg.fireCd;
            this.bulletSpeed = eCfg.bulletSpeed || 260;
            this.damage = Math.round(eCfg.damage * (0.9 + scale * 0.12));
            this.score = eCfg.score;
            this.energyReward = eCfg.energy;
            this.isPyro = !!eCfg.isPyro;
            this.frontArmorMult = eCfg.frontArmorMult || 1;
            this.backCritMult = eCfg.backCritMult || 1;
            this.blastRadius = eCfg.blastRadius || 0;
            this.healAmount = eCfg.healAmount || 0;
            this.healRange = eCfg.healRange || 0;

            // AI 状态字段
            this.aiDecisionTimer = 0.2;
            this.sniperLockTimer = 0;
            this.sniperTargetX = 0;
            this.sniperTargetY = 0;
            this.sniperDir = CFG.DIR.DOWN;
            this.medicTargetId = 0;
            this.medicBeamTimer = 0;
            this.bossSkillTimer = 3.5;
            this.bomberFuseTimer = 0;
        }
    }

    SimTank.prototype.getCurrentWeaponSlot = function () {
        if (!this.weapons || !this.weapons.length) {
            this.weapons = [{ id: "cannon", level: 1, branch: null, awakeId: null }];
            this.weaponIdx = 0;
        }
        var slot = this.weapons[this.weaponIdx] || this.weapons[0];
        if (typeof slot === "string") {
            slot = { id: slot, level: 1, branch: null, awakeId: null };
            this.weapons[this.weaponIdx] = slot;
        }
        return slot;
    };

    SimTank.prototype.getCurrentWeapon = function () {
        var slot = this.getCurrentWeaponSlot();
        if (typeof WEAPONS_DATA !== "undefined" && WEAPONS_DATA.getDisplayInfo) {
            return WEAPONS_DATA.getDisplayInfo(slot);
        }
        return CFG.WEAPONS[slot.id || "cannon"];
    };

    SimTank.prototype.findWeaponSlot = function (weaponId) {
        if (!this.weapons) return null;
        for (var i = 0; i < this.weapons.length; i++) {
            var s = this.weapons[i];
            if (typeof s === "string") {
                s = { id: s, level: 1, branch: null, awakeId: null };
                this.weapons[i] = s;
            }
            if (s.id === weaponId) return s;
        }
        return null;
    };

    SimTank.prototype.hasMod = function (modId) {
        if (!this.mods) return false;
        if (modId === "mod_triple") return this.mods.triple > 0;
        if (modId === "mod_pierce") return this.mods.pierce > 0;
        if (modId === "mod_bounce") return this.mods.bounce > 0;
        if (modId === "mod_blast") return this.mods.blast > 0;
        if (modId === "mod_rapid") return this.mods.rapid > 0;
        if (modId === "mod_damage") return this.mods.damage > 0;
        if (modId === "mod_turbo") return this.mods.turbo > 0;
        if (modId === "mod_vamp") return this.mods.vamp > 0;
        if (modId === "mod_armor") return this.maxHp > 130;
        return false;
    };

    SimTank.prototype.canAwakenSlot = function (slot) {
        if (!slot || slot.level !== 3 || !slot.branch || slot.awakeId) return false;
        if (typeof WEAPONS_DATA === "undefined") return false;
        var def = WEAPONS_DATA[slot.id];
        var br = def && def.branches && def.branches[slot.branch];
        return !!(br && br.awake && this.hasMod(br.resonanceMod));
    };

    SimTank.prototype.equipOrUpgradeWeapon = function (weaponId, targetLevel, branchKey) {
        var slot = this.findWeaponSlot(weaponId);
        if (!slot) {
            slot = { id: weaponId, level: targetLevel || 1, branch: branchKey || null, awakeId: null };
            if (this.weapons.length < 3) {
                this.weapons.push(slot);
                this.weaponIdx = this.weapons.length - 1;
            } else {
                this.weapons[this.weaponIdx] = slot;
            }
        } else {
            slot.level = Math.max(slot.level, targetLevel || Math.min(4, slot.level + 1));
            if (branchKey) slot.branch = branchKey;
            this.weaponIdx = this.weapons.indexOf(slot);
        }
        if (slot.level >= 4 && slot.branch && typeof WEAPONS_DATA !== "undefined") {
            var def = WEAPONS_DATA[slot.id];
            if (def && def.branches && def.branches[slot.branch] && def.branches[slot.branch].awake) {
                slot.awakeId = def.branches[slot.branch].awake.id;
            }
        }
        return slot;
    };

    SimTank.prototype.isTransformed = function () {
        return this.isPlayer && this.transformTimer > 0 && !!this.formId;
    };

    SimTank.prototype.hasUnlockedForm = function () {
        return this.isPlayer && this.unlockedForms && this.unlockedForms.length > 0 && !!this.formId;
    };

    SimTank.prototype.getActiveForm = function () {
        if (!this.formId) return null;
        return CFG.FORMS[this.formId] || null;
    };

    SimTank.prototype.unlockForm = function (formId) {
        if (!this.isPlayer || !CFG.FORMS[formId]) return false;
        if (this.unlockedForms.indexOf(formId) === -1) {
            this.unlockedForms.push(formId);
        }
        this.formId = formId;
        this.formIdx = this.unlockedForms.indexOf(formId);
        this.energy = this.maxEnergy;
        return true;
    };

    SimTank.prototype.cycleForm = function () {
        if (!this.isPlayer || this.isTransformed() || !this.unlockedForms || this.unlockedForms.length <= 1) return false;
        this.formIdx = (this.formIdx + 1) % this.unlockedForms.length;
        this.formId = this.unlockedForms[this.formIdx];
        return true;
    };

    SimTank.prototype.addEnergy = function (val) {
        if (!this.isPlayer || this.downed || this.isTransformed()) return;
        var mult = 1 + this.mods.turbo * 0.35;
        this.energy = Math.min(this.maxEnergy, this.energy + val * mult);
    };

    // ====== 核心模拟引擎 ======
    function SimEngine(opts) {
        opts = opts || {};
        this.pvpMode = !!opts.pvpMode;
        this.pvpWinner = -1;
        this.twoPlayerMode = this.pvpMode || !!opts.twoPlayerMode;
        this.friendlyFire = !!opts.friendlyFire; // 经典互坑彩蛋开关（默认关闭）
        this.isOnline = !!opts.isOnline;
        this.netRole = opts.netRole || "local";  // "local" | "host" | "guest"
        this.isDaily = !!opts.isDaily;
        this.noSave = this.pvpMode || !!opts.noSave;
        this.chassisId = opts.chassisId || ((typeof SaveManager !== "undefined") ? SaveManager.getSelectedChassis() : "standard");
        this.p2ChassisId = opts.p2ChassisId || "standard";
        this.seed = (opts.seed >>> 0) || ((Date.now() & 0xFFFFFFFF) >>> 0);
        this.mapRng = new PRNG(this.seed);
        this.draftRng = new PRNG(this.seed ^ 0x9E3779B9);

        this.bus = new EventBus();
        this.world = new TileWorld(this.bus);
        this.flow = new FlowField(CFG.COLS, CFG.ROWS);
        this.trials = (typeof TrialTracker !== "undefined") ? new TrialTracker(this.bus, this) : null;

        this.tick = 0;
        this.elapsed = 0;
        this.accumulator = 0;
        this.timeScale = 1.0;
        this.slowMoTimer = 0;
        this.stage = 1;
        this.stageCfg = STAGES_DATA[0];
        this.mode = CFG.LEVEL_MODE.ASSAULT;
        this.score = 0;
        var chInit = (CFG.CHASSIS && CFG.CHASSIS[this.chassisId]) || CFG.CHASSIS.standard;
        this.scrap = chInit.startScrap || 0;
        this.paused = false;
        this.ended = false;
        this.victory = false;
        this.endReason = "";
        this.inWorkshop = false;
        this.workshopItems = null;
        this.lastReport = null;

        // 双人合体高达状态机（1P 控移动破墙，2P 独立控炮塔倾泻）
        this.fusionActive = false;
        this.fusionTimer = 0;
        this.fusionTurretDir = CFG.DIR.UP;
        this.fusionTurretCd = 0;

        this.players = [];
        this.enemies = [];
        this.bullets = [];
        this.mortarShells = [];
        this.fireZones = [];
        this.drops = [];
        this.pendingCards = null;
        this.pendingCardsByPlayer = null;
        this.draftReadyMask = 0;
        this.draftTimeout = 0;
        this.draftContext = "stage_clear";

        this.enemiesToSpawn = 0;
        this.maxConcurrent = 3;
        this.spawnTimer = 0;
        this.prepTimer = 0;
        this.flowTimer = 0;
        this.nextBulletId = 1;

        this.initPlayers();
        if (!this.noSave && typeof SaveManager !== "undefined") {
            SaveManager.recordRunStart();
        }
        this.startStage(1);
    }

    SimEngine.prototype.initPlayers = function () {
        var p1Pos = this.world.gridToWorld(9, 1);
        this.players = [
            new SimTank({ isPlayer: true, playerIndex: 0, chassisId: this.chassisId, x: p1Pos.x, y: p1Pos.y, dir: CFG.DIR.UP })
        ];
        if (this.twoPlayerMode) {
            var p2Pos = this.world.gridToWorld(15, 1);
            this.players.push(new SimTank({ isPlayer: true, playerIndex: 1, chassisId: this.p2ChassisId, x: p2Pos.x, y: p2Pos.y, dir: CFG.DIR.UP }));
        }
    };

    SimEngine.prototype.startStage = function (stageNum) {
        this.stage = stageNum;
        if (this.pvpMode) {
            this.stageCfg = {
                stage: 1,
                name: "1v1 随机竞技场",
                mode: "PVP",
                totalEnemies: 0,
                maxConcurrent: 0,
                quotas: { barrel: 4, grass: 8, ice: 2, mine: 2 }
            };
        } else {
            var idx = Math.min(STAGES_DATA.length - 1, Math.max(0, stageNum - 1));
            this.stageCfg = STAGES_DATA[idx];
        }
        this.mode = this.stageCfg.mode;
        this.paused = false;
        this.inWorkshop = false;
        this.workshopItems = null;
        this.pendingCards = null;
        this.pendingCardsByPlayer = null;
        this.draftReadyMask = 0;
        this.draftTimeout = 0;
        this.fusionActive = false;
        this.fusionTimer = 0;
        this.timeScale = 1.0;
        this.slowMoTimer = 0;

        this.enemies = [];
        this.bullets = [];
        this.mortarShells = [];
        this.fireZones = [];
        this.drops = [];

        // 用确定性流按关卡派生子种子，保障可复现
        var stageRng = new PRNG((this.seed + stageNum * 7919) >>> 0);
        this.mapRng = stageRng;
        MapGenerator.generate(this.world, this.stageCfg, stageRng);

        if (this.pvpMode) {
            this.pvpSpawns = [
                { c: 2, r: 1, dir: CFG.DIR.RIGHT },
                { c: 22, r: 13, dir: CFG.DIR.LEFT }
            ];
            for (var sIdx = 0; sIdx < this.pvpSpawns.length; sIdx++) {
                var sc = this.pvpSpawns[sIdx];
                for (var dr = -1; dr <= 1; dr++) {
                    for (var dc = -1; dc <= 1; dc++) {
                        if (this.world.inBounds(sc.c + dc, sc.r + dr)) {
                            this.world.setTile(sc.c + dc, sc.r + dr, CFG.TILE_TYPE.EMPTY, true);
                        }
                    }
                }
            }
            this.world.recomputeWaterRegions();
            for (var i = 0; i < this.players.length; i++) {
                var p = this.players[i];
                var spCfg = this.pvpSpawns[i] || this.pvpSpawns[0];
                var spPos = this.world.gridToWorld(spCfg.c, spCfg.r);
                p.x = spPos.x;
                p.y = spPos.y;
                p.vx = 0;
                p.vy = 0;
                p.dir = spCfg.dir;
                p.downed = false;
                p.downedTimer = 0;
                p.fused = false;
                p.alive = true;
                p.lives = 3;
                p.invulnTimer = 1.5;
                p.hp = p.maxHp;
            }
            this.enemiesToSpawn = 0;
            this.maxConcurrent = 0;
            this.prepTimer = 0;
            this.spawnTimer = 0;
            this.flowTimer = 0;
            this.flow.update(this.world, this.players);
            this.bus.emit("STAGE_STARTED", { stage: this.stage, cfg: this.stageCfg });
            return;
        }

        var spawns = [this.world.gridToWorld(9, 1), this.world.gridToWorld(15, 1)];
        for (var i = 0; i < this.players.length; i++) {
            var p = this.players[i];
            p.x = spawns[i].x;
            p.y = spawns[i].y;
            p.vx = 0;
            p.vy = 0;
            p.dir = CFG.DIR.UP;
            p.downed = false;
            p.downedTimer = 0;
            p.fused = false;
            p.alive = true;
            p.hp = Math.min(p.maxHp, Math.max(p.hp, Math.round(p.maxHp * 0.55)) + 25);
        }

        var coopMult = this.twoPlayerMode ? 1.45 : 1.0;
        this.enemiesToSpawn = Math.round(this.stageCfg.totalEnemies * coopMult);
        this.maxConcurrent = this.stageCfg.maxConcurrent + (this.twoPlayerMode ? 1 : 0);
        this.prepTimer = this.stageCfg.prepTime || 0;
        this.spawnTimer = 0.8;
        this.flowTimer = 0;

        if (this.mode === CFG.LEVEL_MODE.BOSS) {
            this.spawnEnemy(this.stageCfg.bossId || "boss_titan", 12, 11);
        }

        this.flow.update(this.world, this.players);
        if (!this.noSave && typeof SaveManager !== "undefined") {
            SaveManager.recordStageReached(this.stage);
        }
        this.bus.emit("STAGE_STARTED", { stage: this.stage, cfg: this.stageCfg });
    };

    SimEngine.prototype.spawnEnemy = function (type, c, r) {
        var eCfg = ENEMIES_DATA[type];
        if (!eCfg) return null;
        var pos = this.world.gridToWorld(c, r);
        var scale = (this.stageCfg.hpScale || 1) * (this.twoPlayerMode ? 1.25 : 1.0);
        var en = new SimTank({
            isPlayer: false,
            enemyType: type,
            isBoss: !!eCfg.isBoss,
            size: eCfg.size || 26,
            hpScale: scale,
            x: pos.x,
            y: pos.y,
            dir: CFG.DIR.DOWN
        });
        if (en.isBoss && typeof BossController !== "undefined") {
            BossController.initBoss(en, scale);
        }
        this.enemies.push(en);
        if (!this.noSave && typeof SaveManager !== "undefined") {
            SaveManager.recordEnemySeen(type);
        }
        this.bus.emit("FX", { kind: "ring", x: pos.x, y: pos.y, r: 28, color: eCfg.color });
        return en;
    };

    SimEngine.prototype.pickWeightedEnemyType = function () {
        var w = this.stageCfg.enemyWeights || { scout: 1 };
        var total = 0;
        for (var k in w) total += w[k];
        var roll = this.mapRng.next() * total;
        var acc = 0;
        for (var key in w) {
            acc += w[key];
            if (roll <= acc) return key;
        }
        return "scout";
    };

    SimEngine.prototype.spawnBullet = function (cfg) {
        var b = {
            id: this.nextBulletId++,
            x: cfg.x,
            y: cfg.y,
            vx: cfg.vx,
            vy: cfg.vy,
            damage: cfg.damage,
            traveled: 0,
            range: cfg.range || 480,
            bounces: cfg.bounces || 0,
            bounceCount: cfg.bounceCount || 0,
            pierce: cfg.pierce || 0,
            breakSteel: !!cfg.breakSteel,
            blast: !!cfg.blast,
            blastRadius: cfg.blastRadius || 46,
            isFire: !!cfg.isFire,
            isTesla: !!cfg.isTesla,
            isFrost: !!cfg.isFrost,
            isEnemy: !!cfg.isEnemy,
            isAwake: !!cfg.isAwake,
            isShard: !!cfg.isShard,
            cause: cfg.cause || "bullet",
            owner: cfg.owner || null,
            color: cfg.color || "#ffd166",
            size: cfg.size || 6,
            visualKind: cfg.visualKind || "normal",
            hooks: cfg.hooks ? cfg.hooks.slice() : [],
            splitDepth: cfg.splitDepth || 0,
            knockback: cfg.knockback || 0,
            gravityRadius: cfg.gravityRadius || 0,
            napalmDur: cfg.napalmDur || 0,
            napalmDps: cfg.napalmDps || 0,
            napalmRadius: cfg.napalmRadius || 0,
            chainJumps: cfg.chainJumps || 2,
            chainRange: cfg.chainRange || 140,
            stunDur: cfg.stunDur || 0.75,
            auraRadius: cfg.auraRadius || 96,
            auraInterval: cfg.auraInterval || 0.22,
            auraDamage: cfg.auraDamage || 24,
            freezeBuild: cfg.freezeBuild || 40,
            shatterCount: cfg.shatterCount || 8,
            shatterDamage: cfg.shatterDamage || 28,
            alwaysShatter: !!cfg.alwaysShatter,
            wideFreeze: cfg.wideFreeze || 0,
            hitIds: {},
            alive: true
        };
        this.bullets.push(b);
        return b;
    };

    SimEngine.prototype.spawnFireZone = function (x, y, radius, dps, dur, owner, color) {
        if (this.fireZones.length >= 60) {
            this.fireZones.shift();
        }
        this.fireZones.push({
            id: nextEntityId++,
            x: x, y: y,
            radius: radius || 24,
            dps: dps || 20,
            life: dur || 3.5,
            maxLife: dur || 3.5,
            tickTimer: 0.1,
            owner: owner || null,
            color: color || "#ff7b00"
        });
    };

    SimEngine.prototype.updateFireZones = function (dt) {
        var T = CFG.TILE_TYPE;
        for (var i = this.fireZones.length - 1; i >= 0; i--) {
            var z = this.fireZones[i];
            z.life -= dt;
            if (z.life <= 0) {
                this.fireZones.splice(i, 1);
                continue;
            }
            z.tickTimer -= dt;
            if (z.tickTimer <= 0) {
                z.tickTimer = 0.25;
                this.damageEnemiesInRadius(z.x, z.y, z.radius, z.dps * 0.25, z.owner, { cause: "napalm" });
                var g = this.world.worldToGrid(z.x, z.y);
                var cell = this.world.getTile(g.c, g.r);
                var pIdx = (z.owner && z.owner.isPlayer) ? z.owner.playerIndex : -1;
                if (cell && cell.type === T.GRASS) {
                    this.world.setTile(g.c, g.r, T.FIRE_GRASS);
                } else if (cell && cell.type === T.ICE) {
                    var cid = this.world.newChain(pIdx, "ice_drown", this.tick);
                    this.world.meltIceTile(g.c, g.r, z.owner, cid, this);
                }
            }
        }
    };

    SimEngine.prototype.spawnDrop = function (x, y, kind) {
        this.drops.push({ id: nextEntityId++, x: x, y: y, kind: kind, life: 13 });
    };

    // 固定步长入口（dt 可来自 Cocos update 或 Node 无头循环，支持终焉母舰解体慢动作）
    SimEngine.prototype.stepFrame = function (dt, inputs) {
        dt = Math.min(dt, 0.05);
        if (this.slowMoTimer > 0) {
            this.slowMoTimer = Math.max(0, this.slowMoTimer - dt);
            if (this.slowMoTimer <= 0) this.timeScale = 1.0;
        }
        var scaled = dt * (this.timeScale || 1.0);
        this.accumulator += scaled;
        while (this.accumulator >= CFG.FIXED_DT) {
            this.fixedUpdate(CFG.FIXED_DT, inputs || []);
            this.accumulator -= CFG.FIXED_DT;
        }
    };

    SimEngine.prototype.grantUnlockedForm = function (formId) {
        var form = CFG.FORMS[formId];
        if (!form) return;
        for (var i = 0; i < this.players.length; i++) {
            this.players[i].unlockForm(formId);
        }
        if (!this.noSave && typeof SaveManager !== "undefined") {
            SaveManager.recordMechUnlocked(formId);
        }
        var p0 = this.players[0];
        this.bus.emit("SFX", { name: "awaken" });
        this.bus.emit("FX", { kind: "shake", power: 11 });
        this.bus.emit("FX", { kind: "hitstop", dur: 0.16 });
        if (p0) {
            this.bus.emit("FX", { kind: "ring", x: p0.x, y: p0.y, r: 105, color: form.color });
            this.bus.emit("FX", { kind: "text", x: p0.x, y: p0.y + 30, text: "★ 试炼解锁机甲: " + form.name + "!", color: form.color, size: 17 });
        }
    };

    // ====== 严格 6 步固定步长核心模拟 ======
    SimEngine.prototype.fixedUpdate = function (dt, inputs) {
        this.tick++;
        this.elapsed += dt;
        // 双人独立选卡 20s 联机超时自动兜底选首卡，绝不卡死双方！
        if (this.paused && this.pendingCardsByPlayer && this.draftTimeout > 0) {
            this.draftTimeout -= dt;
            if (this.draftTimeout <= 0) {
                for (var pi = 0; pi < this.players.length; pi++) {
                    if ((this.draftReadyMask & (1 << pi)) === 0) {
                        this.pickRoguelikeCardForPlayer(pi, 0);
                    }
                }
            }
            return;
        }
        if (this.paused || this.ended) return;

        // 防护关战前 4 秒布防期
        if (this.prepTimer > 0) {
            this.prepTimer = Math.max(0, this.prepTimer - dt);
        }

        // 每 0.35s 刷新一次 Dial 零 GC 共享流场
        this.flowTimer -= dt;
        if (this.flowTimer <= 0 || this.world.dirtyFlow) {
            this.flowTimer = 0.35;
            this.flow.update(this.world, this.players);
        }

        // Step 1 ~ Step 3：玩家输入（含双人合体高达控制权移交：1P 控走位破墙，2P 独立控主副炮塔！）
        if (this.fusionActive && this.players.length >= 2) {
            this.updateFusionMech(inputs[0] || {}, inputs[1] || {}, dt);
        } else {
            for (var p = 0; p < this.players.length; p++) {
                this.updatePlayerTank(this.players[p], inputs[p] || {}, dt);
            }
        }

        // 刷怪（布防期结束后才开始出怪）
        this.updateSpawning(dt);

        // 7 大兵种共享流场 AI 与分轴位移
        for (var e = this.enemies.length - 1; e >= 0; e--) {
            if (!this.enemies[e].alive) {
                this.enemies.splice(e, 1);
            } else {
                this.updateEnemyTank(this.enemies[e], dt);
            }
        }

        // Step 4：实体间最小分离轴 (MTV) & 悬浮雷霆冲撞
        this.resolveTankSeparations(dt);

        // Step 5：触发器结算（踩地雷 0.5s 倒计时、拾取掉落、双人抢修与充能）
        this.updateTriggersAndCoop(dt);

        // Step 6：子弹 Sub-step CCD -> 迫击炮落点 -> 火海持续灼烧 -> 多米诺延迟队列与地形更新
        this.updateBulletsCCD(dt);
        this.updateMortarShells(dt);
        this.updateFireZones(dt);
        this.world.update(dt, this);
    };

    SimEngine.prototype.applyTankMovement = function (tank, wantDir, dt) {
        if (tank.stunTimer > 0 || tank.downed) return false;
        var g = this.world.worldToGrid(tank.x, tank.y);
        var cell = this.world.getTile(g.c, g.r);
        var tType = cell ? cell.type : CFG.TILE_TYPE.EMPTY;

        tank.inGrass = (tType === CFG.TILE_TYPE.GRASS);
        var onIce = (tType === CFG.TILE_TYPE.ICE);
        var canHover = tank.isTransformed && tank.isTransformed() && tank.getActiveForm().hoverWater;

        // 火焰草丛灼烧非浮空敌坦
        if (tType === CFG.TILE_TYPE.FIRE_GRASS && !tank.isPlayer && !canHover) {
            this.damageTank(tank, 14 * dt, null, { cause: "fire_grass" });
        }

        var spd = tank.baseSpeed;
        if (tank.isPlayer) {
            spd *= (1 + tank.mods.turbo * 0.2);
            if (tank.isTransformed()) spd *= tank.getActiveForm().speedMult;
        }
        if (tank.slowTimer > 0) spd *= 0.48;

        if (wantDir !== -1) {
            tank.dir = wantDir;
            var v = CFG.DIR_VEC[wantDir];
            if (onIce) {
                tank.vx += (v.x * spd - tank.vx) * Math.min(1, dt * 8);
                tank.vy += (v.y * spd - tank.vy) * Math.min(1, dt * 8);
            } else {
                tank.vx = v.x * spd;
                tank.vy = v.y * spd;
            }
        } else {
            if (onIce) {
                var decay = Math.exp(-7 * dt);
                tank.vx *= decay;
                tank.vy *= decay;
                if (Math.abs(tank.vx) < 4) tank.vx = 0;
                if (Math.abs(tank.vy) < 4) tank.vy = 0;
            } else {
                tank.vx = 0;
                tank.vy = 0;
            }
        }

        // 叠加传送带速度（浮空机甲免疫）
        var envVx = 0, envVy = 0;
        if (!canHover && CFG.isConveyor(tType)) {
            var cv = CFG.DIR_VEC[CFG.conveyorDir(tType)];
            envVx = cv.x * CFG.CONVEYOR_SPEED;
            envVy = cv.y * CFG.CONVEYOR_SPEED;
        }

        var dx = (tank.vx + envVx) * dt;
        var dy = (tank.vy + envVy) * dt;
        var oldX = tank.x, oldY = tank.y;
        var moved = Physics.moveTankSeparatingAxis(tank, dx, dy, dt, this);

        var dist = Math.hypot(tank.x - oldX, tank.y - oldY);
        if (dist > 0.2) {
            tank.trackDist += dist;
            if (tank.trackDist >= 10 && !canHover) {
                tank.trackDist = 0;
                this.bus.emit("FX", { kind: "track", x: tank.x, y: tank.y, dir: tank.dir });
            }
        }
        return moved;
    };

    SimEngine.prototype.updatePlayerTank = function (p, inp, dt) {
        if (!p.alive) return;
        if (p.invulnTimer > 0) p.invulnTimer = Math.max(0, p.invulnTimer - dt);
        if (p.fireCd > 0) p.fireCd -= dt;
        if (p.flashTimer > 0) p.flashTimer -= dt;
        if (p.slowTimer > 0) p.slowTimer -= dt;
        if (p.stunTimer > 0) p.stunTimer -= dt;
        if (p.recoilOffset > 0) p.recoilOffset = Math.max(0, p.recoilOffset - dt * 28);

        if (p.transformTimer > 0) {
            p.transformTimer -= dt;
            var activeForm = p.getActiveForm();
            // 悬浮雷霆 / 像素神机 飞过水面自动触发导电！
            if (activeForm && activeForm.hoverWater) {
                var hg = this.world.worldToGrid(p.x, p.y);
                var hcell = this.world.getTile(hg.c, hg.r);
                if (hcell && hcell.type === CFG.TILE_TYPE.WATER) {
                    this.world.electrifyWater(hg.c, hg.r, 26, p, null, this);
                }
            }
            // 战地工程机甲修补光环：修补老鹰基地与周围受损砖墙！
            if (activeForm && activeForm.repairAura) {
                p.repairAuraTimer -= dt;
                if (p.repairAuraTimer <= 0) {
                    p.repairAuraTimer = 0.65;
                    if (this.world.allyBasePos && this.world.allyBaseHp < this.world.allyBaseMaxHp) {
                        this.world.allyBaseHp = Math.min(this.world.allyBaseMaxHp, this.world.allyBaseHp + 14);
                        var abp = this.world.gridToWorld(this.world.allyBasePos.c, this.world.allyBasePos.r);
                        this.bus.emit("FX", { kind: "beam", x1: p.x, y1: p.y, x2: abp.x, y2: abp.y, width: 3, color: "#70e000" });
                        this.bus.emit("FX", { kind: "text", x: abp.x, y: abp.y + 14, text: "+14 修补基地", color: "#70e000" });
                    }
                    var rg = this.world.worldToGrid(p.x, p.y);
                    for (var dr = -2; dr <= 2; dr++) {
                        for (var dc = -2; dc <= 2; dc++) {
                            var nc = rg.c + dc, nr = rg.r + dr;
                            var rcell = this.world.getTile(nc, nr);
                            if (rcell && rcell.type === CFG.TILE_TYPE.BRICK && rcell.hp < rcell.maxHp) {
                                rcell.hp = rcell.maxHp;
                                this.bus.emit("TILE_CHANGED", { c: nc, r: nr, type: rcell.type, hp: rcell.hp, maxHp: rcell.maxHp });
                            }
                        }
                    }
                }
            }
            if (p.transformTimer <= 0) {
                p.transformTimer = 0;
                this.bus.emit("FX", { kind: "particles", x: p.x, y: p.y, color: "#ffffff", count: 12 });
            }
        }

        if (p.downed) return;

        if (inp.swap) this.cyclePlayerWeapon(p);
        if (inp.cycleForm && p.cycleForm()) {
            var nf = p.getActiveForm();
            this.bus.emit("SFX", { name: "pickup" });
            this.bus.emit("FX", { kind: "text", x: p.x, y: p.y + 20, text: "切换机甲: " + nf.shortName, color: nf.color });
        }
        if (inp.transform) this.tryTransformPlayer(p);

        var wantDir = (inp.dir !== undefined && inp.dir !== -1) ? inp.dir : -1;
        this.applyTankMovement(p, wantDir, dt);
        if (inp.fire) this.firePlayerWeapon(p);
    };

    SimEngine.prototype.cyclePlayerWeapon = function (p) {
        if (!p || p.downed || p.weapons.length <= 1) return;
        p.weaponIdx = (p.weaponIdx + 1) % p.weapons.length;
        var w = p.getCurrentWeapon();
        this.bus.emit("SFX", { name: "pickup" });
        this.bus.emit("FX", { kind: "text", x: p.x, y: p.y + 18, text: "切换: " + w.shortName + " " + (w.tierLabel || ""), color: w.color });
    };

    SimEngine.prototype.triggerTransformFinisher = function (p) {
        if (!p || !p.isTransformed() || p.downed) return false;
        var form = p.getActiveForm();
        var v = CFG.DIR_VEC[p.dir];
        p.transformTimer = 0;
        // 过载冲锋终结技：高速冲刺 150px 沿途粉碎障碍并引爆终结能量环！
        for (var step = 0; step < 12; step++) {
            var nx = Math.max(p.half + 2, Math.min(CFG.BOARD_W - p.half - 2, p.x + v.x * 12));
            var ny = Math.max(p.half + 2, Math.min(CFG.BOARD_H - p.half - 2, p.y + v.y * 12));
            var hits = Physics.querySolidTiles(this.world, nx, ny, p.half, true, true);
            var blocked = false;
            for (var h = 0; h < hits.length; h++) {
                var hc = hits[h].c, hr = hits[h].r;
                var cell = this.world.getTile(hc, hr);
                if (cell && (cell.type === CFG.TILE_TYPE.BRICK || cell.type === CFG.TILE_TYPE.STEEL || cell.type === CFG.TILE_TYPE.BARREL || cell.type === CFG.TILE_TYPE.MINE)) {
                    this.world.crushTileByMech(hc, hr, p, this);
                } else {
                    blocked = true;
                }
            }
            if (blocked) break;
            p.x = nx; p.y = ny;
        }
        this.bus.emit("SFX", { name: "explosion", big: true });
        this.bus.emit("FX", { kind: "shake", power: 13 });
        this.bus.emit("FX", { kind: "hitstop", dur: 0.15 });
        this.bus.emit("FX", { kind: "ring", x: p.x, y: p.y, r: 108, color: form.color });
        this.bus.emit("FX", { kind: "particles", x: p.x, y: p.y, color: "#ffd166", count: 28 });
        this.bus.emit("FX", { kind: "text", x: p.x, y: p.y + 26, text: "★ 过载冲锋终结!", color: form.color, size: 17 });
        this.damageEnemiesInRadius(p.x, p.y, 110, 125, p, { cause: "mech_finisher", stun: 1.5, breakBossArmor: true });
        return true;
    };

    // ====== 双人合体像素高达控制权移交：1P 控走位碾墙，2P 独立控炮塔倾泻 ======
    SimEngine.prototype.startFusionMech = function () {
        if (!this.twoPlayerMode || this.players.length < 2 || this.fusionActive) return false;
        var p1 = this.players[0], p2 = this.players[1];
        if (!p1.alive || p1.downed || !p2.alive || p2.downed) return false;
        this.fusionActive = true;
        this.fusionTimer = 11.0;
        this.fusionTurretDir = p2.dir;
        this.fusionTurretCd = 0;
        p1.unlockForm("god_mech");
        p2.unlockForm("god_mech");
        p1.energy = 0;
        p2.energy = 0;
        p1.transformTimer = 11.0;
        p2.transformTimer = 11.0;
        p2.fused = true;
        p2.x = p1.x;
        p2.y = p1.y;
        this.bus.emit("SFX", { name: "awaken" });
        this.bus.emit("FX", { kind: "shake", power: 13 });
        this.bus.emit("FX", { kind: "hitstop", dur: 0.20 });
        this.bus.emit("FX", { kind: "ring", x: p1.x, y: p1.y, r: 120, color: "#ffd166" });
        this.bus.emit("FX", { kind: "text", x: p1.x, y: p1.y + 30, text: "★ 双人合体·像素高达! 1P驾驶/2P炮塔!", color: "#ffd166", size: 17 });
        return true;
    };

    SimEngine.prototype.updateFusionMech = function (inp1, inp2, dt) {
        var p1 = this.players[0], p2 = this.players[1];
        this.fusionTimer -= dt;
        p1.transformTimer = Math.max(0, this.fusionTimer);
        p2.transformTimer = Math.max(0, this.fusionTimer);
        if (this.fusionTurretCd > 0) this.fusionTurretCd -= dt;
        if (p1.fireCd > 0) p1.fireCd -= dt;
        if (p1.flashTimer > 0) p1.flashTimer -= dt;

        // 1P 负责走位、破墙、主神光与终结技
        if (inp1.transform && this.fusionTimer < 9.5) {
            this.endFusionMech();
            this.triggerTransformFinisher(p1);
            return;
        }
        var d1 = (inp1.dir !== undefined && inp1.dir !== -1) ? inp1.dir : -1;
        this.applyTankMovement(p1, d1, dt);
        if (inp1.fire) this.firePlayerWeapon(p1);

        // 2P 挂载在合体机体上，独立用方向键旋转副炮塔并朝任意方向倾泻火力！
        p2.x = p1.x;
        p2.y = p1.y;
        if (inp2.dir !== undefined && inp2.dir !== -1) {
            this.fusionTurretDir = inp2.dir;
            p2.dir = inp2.dir;
        }
        if (inp2.fire && this.fusionTurretCd <= 0) {
            this.fusionTurretCd = 0.16;
            var tv = CFG.DIR_VEC[this.fusionTurretDir];
            var dmgMult = 1 + p2.mods.damage * 0.30;
            this.bus.emit("SFX", { name: "shoot", weaponId: "tesla" });
            this.fireFanBullets(p2, p1.x + tv.x * 20, p1.y + tv.y * 20, tv, 3, {
                speed: 520, damage: Math.round(32 * dmgMult), range: 520,
                breakSteel: true, blast: true, isTesla: true,
                hooks: ["tesla_chain"], color: "#4cc9f0", size: 8
            });
        }

        if (this.fusionTimer <= 0) {
            this.endFusionMech();
        }
    };

    // 安全解体：螺旋扫描最近安全陆地格放置 2P，杜绝卡墙或落水！
    SimEngine.prototype.endFusionMech = function () {
        if (!this.fusionActive) return;
        this.fusionActive = false;
        this.fusionTimer = 0;
        var p1 = this.players[0], p2 = this.players[1];
        if (p1) p1.transformTimer = 0;
        if (p2) {
            p2.transformTimer = 0;
            p2.fused = false;
            var g1 = this.world.worldToGrid(p1.x, p1.y);
            var safe = this.findNearestLandCell(g1.c, g1.r);
            if (safe) {
                var sp = this.world.gridToWorld(safe.c, safe.r);
                p2.x = sp.x;
                p2.y = sp.y;
            }
            this.bus.emit("FX", { kind: "ring", x: p2.x, y: p2.y, r: 44, color: "#4cc9f0" });
            this.bus.emit("FX", { kind: "text", x: p2.x, y: p2.y + 18, text: "合体解除!", color: "#4cc9f0" });
        }
    };

    SimEngine.prototype.tryTransformPlayer = function (p) {
        if (!p || p.downed) return false;
        // 变身中再按变身键 ➔ 释放过载冲锋终结技！
        if (p.isTransformed()) {
            return this.triggerTransformFinisher(p);
        }
        // 双人合作：若队友已在变身中且自身能量 >= 50%，直接触发双人合体像素高达！
        if (!this.pvpMode && this.twoPlayerMode && this.players.length >= 2 && !this.fusionActive) {
            var mate = this.players[p.playerIndex === 0 ? 1 : 0];
            if (mate && mate.isTransformed() && p.energy >= 50) {
                return this.startFusionMech();
            }
        }
        if (!p.hasUnlockedForm()) {
            this.bus.emit("SFX", { name: "steelHit" });
            this.bus.emit("FX", { kind: "text", x: p.x, y: p.y + 20, text: "尚未解锁机甲!完成试炼解锁", color: "#ffd166" });
            return false;
        }
        if (p.energy < p.maxEnergy) return false;

        var form = p.getActiveForm();
        p.energy = 0;
        p.transformTimer = form.duration + p.transformBonusDur;
        p.mechShotCount = 0;
        p.repairAuraTimer = 0.2;
        // 变身瞬间震碎 135px 内敌方弹幕（保命反杀！）
        for (var i = 0; i < this.bullets.length; i++) {
            var b = this.bullets[i];
            if (b.isEnemy && Math.hypot(b.x - p.x, b.y - p.y) <= 135) {
                b.alive = false;
                this.bus.emit("FX", { kind: "particles", x: b.x, y: b.y, color: form.color, count: 4 });
            }
        }
        this.bus.emit("SFX", { name: "transform" });
        this.bus.emit("FX", { kind: "shake", power: 11 });
        this.bus.emit("FX", { kind: "hitstop", dur: 0.20 });
        this.bus.emit("FX", { kind: "ring", x: p.x, y: p.y, r: 96, color: form.color });
        this.bus.emit("FX", { kind: "text", x: p.x, y: p.y + 24, text: form.name + " 变身!", color: form.color, size: 16 });
        return true;
    };

    // 变身机甲继承当前主武器元素属性（火/冰/电/跳弹/破钢）
    SimEngine.prototype.getInheritedElement = function (p) {
        var wid = p.getCurrentWeaponSlot().id;
        return {
            isFire: wid === "flame",
            isFrost: wid === "frost",
            isTesla: wid === "tesla",
            bounces: wid === "ricochet" ? 2 : 0,
            hooks: wid === "frost" ? ["frost_build"] : (wid === "tesla" ? ["tesla_chain"] : [])
        };
    };

    SimEngine.prototype.firePlayerWeapon = function (p) {
        if (p.fireCd > 0 || p.stunTimer > 0 || p.downed) return;
        var vec = CFG.DIR_VEC[p.dir];
        var mx = p.x + vec.x * (p.half + 5);
        var my = p.y + vec.y * (p.half + 5);
        p.recoilOffset = 4;

        var syncBoost = this.isSyncOverdrive() ? 1.5 : 1.0;
        var rapidMult = (1 + p.mods.rapid * 0.25) * syncBoost;
        var dmgMult = 1 + p.mods.damage * 0.30;

        if (p.isTransformed()) {
            var fid = p.getActiveForm().id;
            var elem = this.getInheritedElement(p);
            p.mechShotCount = (p.mechShotCount || 0) + 1;

            if (fid === "mech") {
                // 重装双足机甲：双臂加特林 + 每 3 发肩部追踪导弹（继承元素）
                p.fireCd = 0.16 / rapidMult;
                this.bus.emit("SFX", { name: "shoot", weaponId: "cannon" });
                var px = -vec.y * 8, py = vec.x * 8;
                this.spawnBullet({ x: mx + px, y: my + py, vx: vec.x * 470, vy: vec.y * 470, damage: Math.round(28 * dmgMult), range: 540, owner: p, color: "#ffbe0b", breakSteel: true, blast: true, isFire: elem.isFire, isFrost: elem.isFrost, isTesla: elem.isTesla, bounces: elem.bounces, hooks: elem.hooks, size: 7 });
                this.spawnBullet({ x: mx - px, y: my - py, vx: vec.x * 470, vy: vec.y * 470, damage: Math.round(28 * dmgMult), range: 540, owner: p, color: "#ffbe0b", breakSteel: true, blast: true, isFire: elem.isFire, isFrost: elem.isFrost, isTesla: elem.isTesla, bounces: elem.bounces, hooks: elem.hooks, size: 7 });
                if (p.mechShotCount % 3 === 0) {
                    var mHooks = ["homing_bounce"].concat(elem.hooks);
                    this.spawnBullet({ x: p.x + px * 1.4, y: p.y + py * 1.4, vx: vec.x * 360 + px * 12, vy: vec.y * 360 + py * 12, damage: Math.round(36 * dmgMult), range: 620, owner: p, color: "#ff4d6d", blast: true, bounceCount: 1, isFire: elem.isFire, isFrost: elem.isFrost, isTesla: elem.isTesla, hooks: mHooks, size: 8 });
                    this.spawnBullet({ x: p.x - px * 1.4, y: p.y - py * 1.4, vx: vec.x * 360 - px * 12, vy: vec.y * 360 - py * 12, damage: Math.round(36 * dmgMult), range: 620, owner: p, color: "#ff4d6d", blast: true, bounceCount: 1, isFire: elem.isFire, isFrost: elem.isFrost, isTesla: elem.isTesla, hooks: mHooks, size: 8 });
                }
                return;
            } else if (fid === "hover") {
                p.fireCd = 0.21 / rapidMult;
                this.bus.emit("SFX", { name: "shoot", weaponId: "tesla" });
                this.fireFanBullets(p, mx, my, vec, 3, { speed: 470, damage: Math.round(28 * dmgMult), range: 390, color: "#72efdd", isTesla: true, isFire: elem.isFire, isFrost: elem.isFrost, bounces: 1 + elem.bounces, hooks: ["tesla_chain"].concat(elem.hooks), size: 7 });
                return;
            } else if (fid === "siege") {
                p.fireCd = 0.40 / rapidMult;
                this.bus.emit("SFX", { name: "shoot", weaponId: "laser" });
                this.bus.emit("FX", { kind: "shake", power: 7 });
                this.fireLaserDDA(p, mx, my, vec.x, vec.y, Math.round(78 * dmgMult), 680, 20, "#ff4d6d", true, false, elem.isFire);
                return;
            } else if (fid === "engineer") {
                // 战地工程机甲：工兵重炮 + 自动部署友方炮台与连环地雷！
                p.fireCd = 0.26 / rapidMult;
                this.bus.emit("SFX", { name: "shoot", weaponId: "cannon" });
                this.spawnBullet({ x: mx, y: my, vx: vec.x * 420, vy: vec.y * 420, damage: Math.round(30 * dmgMult), range: 480, owner: p, color: "#70e000", blast: true, isFire: elem.isFire, isFrost: elem.isFrost, isTesla: elem.isTesla, hooks: elem.hooks, size: 7 });
                if (p.mechShotCount % 3 === 0) {
                    this.deployEngineerGadget(p);
                }
                return;
            } else if (fid === "god_mech") {
                // 像素神机·终焉高达：超宽金色神光 + 双追踪导弹！
                p.fireCd = 0.26 / rapidMult;
                this.bus.emit("SFX", { name: "shoot", weaponId: "laser" });
                this.bus.emit("FX", { kind: "shake", power: 7 });
                this.fireLaserDDA(p, mx, my, vec.x, vec.y, Math.round(86 * dmgMult), 740, 24, "#ffd166", true, false, true);
                var gpx = -vec.y * 12, gpy = vec.x * 12;
                this.spawnBullet({ x: p.x + gpx, y: p.y + gpy, vx: vec.x * 420 + gpx * 10, vy: vec.y * 420 + gpy * 10, damage: Math.round(44 * dmgMult), range: 680, owner: p, color: "#ffd166", breakSteel: true, blast: true, isAwake: true, bounceCount: 1, hooks: ["homing_bounce", "tesla_chain"], size: 9 });
                this.spawnBullet({ x: p.x - gpx, y: p.y - gpy, vx: vec.x * 420 - gpx * 10, vy: vec.y * 420 - gpy * 10, damage: Math.round(44 * dmgMult), range: 680, owner: p, color: "#ffd166", breakSteel: true, blast: true, isAwake: true, bounceCount: 1, hooks: ["homing_bounce", "tesla_chain"], size: 9 });
                return;
            }
        }

        if (typeof WeaponPipeline !== "undefined" && WeaponPipeline.fire) {
            WeaponPipeline.fire(p, p.getCurrentWeaponSlot(), this);
            return;
        }

        var w = p.getCurrentWeapon();
        p.fireCd = (w.cooldown || 0.34) / rapidMult;
        this.bus.emit("SFX", { name: "shoot", weaponId: w.id });

        if (w.id === "laser") {
            var bw = 7 + p.mods.triple * 4;
            this.fireLaserDDA(p, mx, my, vec.x, vec.y, Math.round((w.damage || 46) * dmgMult), (w.range || 480) + 90, bw, w.color, true, false);
            return;
        }

        var count = 1 + p.mods.triple * 2;
        var speed = (w.speed || 370) * (1 + p.mods.rapid * 0.15);
        this.fireFanBullets(p, mx, my, vec, count, {
            speed: speed,
            damage: Math.round((w.damage || 28) * dmgMult),
            range: w.range || 520,
            bounces: (w.bounces || 0) + p.mods.bounce * 2,
            pierce: (w.pierce || 0) + p.mods.pierce,
            breakSteel: w.breakSteel || p.mods.breakSteel,
            blast: p.mods.blast > 0,
            isFire: w.id === "flame",
            isTesla: w.id === "tesla",
            isFrost: w.id === "frost",
            color: w.color,
            size: w.id === "flame" ? 9 : 6
        });
    };

    // 战地工程机甲部署：优先在身旁空地部署友方自动炮台（上限2座），否则布设连环地雷！
    SimEngine.prototype.deployEngineerGadget = function (p) {
        var T = CFG.TILE_TYPE;
        var g = this.world.worldToGrid(p.x, p.y);
        var v = CFG.DIR_VEC[p.dir];
        var cand = [
            { c: g.c - v.x, r: g.r - v.y },
            { c: g.c + v.y, r: g.r - v.x },
            { c: g.c - v.y, r: g.r + v.x }
        ];
        var allyTurrets = 0;
        for (var r = 0; r < CFG.ROWS; r++) {
            for (var c = 0; c < CFG.COLS; c++) {
                if (this.world.grid[r][c].type === T.TURRET_ALLY) allyTurrets++;
            }
        }
        for (var i = 0; i < cand.length; i++) {
            var tc = cand[i].c, tr = cand[i].r;
            var cell = this.world.getTile(tc, tr);
            if (cell && cell.type === T.EMPTY) {
                var pos = this.world.gridToWorld(tc, tr);
                if (allyTurrets < 2) {
                    this.world.setTile(tc, tr, T.TURRET_ALLY);
                    this.bus.emit("FX", { kind: "text", x: pos.x, y: pos.y + 14, text: "部署友方炮台!", color: "#70e000" });
                } else {
                    this.world.setTile(tc, tr, T.MINE);
                    this.bus.emit("FX", { kind: "text", x: pos.x, y: pos.y + 14, text: "布设地雷!", color: "#ffd166" });
                }
                this.bus.emit("SFX", { name: "pickup" });
                return true;
            }
        }
        return false;
    };

    SimEngine.prototype.fireFanBullets = function (owner, mx, my, vec, count, cfg) {
        var baseAng = Math.atan2(vec.y, vec.x);
        var spread = 0.16;
        var start = -((count - 1) / 2) * spread;
        for (var i = 0; i < count; i++) {
            var ang = baseAng + start + i * spread;
            this.spawnBullet({
                x: mx, y: my,
                vx: Math.cos(ang) * cfg.speed,
                vy: Math.sin(ang) * cfg.speed,
                damage: cfg.damage, range: cfg.range,
                bounces: cfg.bounces || 0, pierce: cfg.pierce || 0,
                breakSteel: !!cfg.breakSteel, blast: !!cfg.blast,
                isFire: !!cfg.isFire, isTesla: !!cfg.isTesla, isFrost: !!cfg.isFrost,
                isEnemy: !!cfg.isEnemy, owner: owner, hooks: cfg.hooks || [],
                color: cfg.color, size: cfg.size || 6
            });
        }
    };

    // 精确 DDA 网格射线激光（零穿透 + 精准法线 + Slab 坦克求交）
    SimEngine.prototype.fireLaserDDA = function (owner, startX, startY, dx, dy, damage, maxDist, width, colorHex, breakSteel, isEnemy, isFire) {
        var T = CFG.TILE_TYPE;
        var ray = Physics.raycastGridDDA(this.world, startX, startY, dx, dy, maxDist, function (c, r, cell) {
            if (!cell) return true;
            if (cell.type === T.STEEL && !breakSteel) return true;
            if (cell.type === T.BASE_ENEMY || cell.type === T.BASE_ALLY) return true;
            return false;
        });

        // 沿途破坏途径可破格（砖墙/油桶/钢墙/副电站等）
        for (var i = 0; i < ray.visited.length; i++) {
            var v = ray.visited[i];
            if (!v.cell || v.cell.type === T.EMPTY || v.cell.type === T.WATER || CFG.isConveyor(v.cell.type)) continue;
            if ((v.cell.type === T.GRASS || v.cell.type === T.ICE) && !isFire) continue;
            this.world.hitTile(v.c, v.r, { damage: damage, breakSteel: breakSteel, isFire: !!isFire, isEnemy: isEnemy, owner: owner }, this);
        }

        // 对敌方或我方坦克执行 Slab 求交
        var len = Math.hypot(dx, dy) || 1;
        var ux = dx / len, uy = dy / len;
        var targets = isEnemy ? this.players : this.enemies;
        var hitList = [];
        for (var t = 0; t < targets.length; t++) {
            var tg = targets[t];
            if (!tg.alive || tg.downed) continue;
            var pad = tg.half + width * 0.45;
            var hitT = Physics.rayIntersectAABB(startX, startY, ux, uy, ray.dist, tg.x - pad, tg.y - pad, tg.x + pad, tg.y + pad);
            if (hitT >= 0) hitList.push({ tank: tg, t: hitT });
        }
        hitList.sort(function (a, b) { return a.t - b.t; });
        for (var h = 0; h < hitList.length; h++) {
            this.damageTank(hitList[h].tank, damage, owner, { cause: "laser", vx: ux, vy: uy, breakSteel: breakSteel });
            this.bus.emit("FX", { kind: "particles", x: hitList[h].tank.x, y: hitList[h].tank.y, color: colorHex, count: 8 });
        }

        this.bus.emit("FX", { kind: "beam", x1: startX, y1: startY, x2: ray.endX, y2: ray.endY, width: width, color: colorHex });
        return ray;
    };

    // ====== 7 大战术兵种共享流场 AI + 多部位 Boss FSM ======
    SimEngine.prototype.updateEnemyTank = function (en, dt) {
        if (en.isBoss && typeof BossController !== "undefined" && BossController.update(en, dt, this)) {
            return;
        }
        if (en.fireCd > 0) en.fireCd -= dt;
        if (en.flashTimer > 0) en.flashTimer -= dt;
        if (en.slowTimer > 0) en.slowTimer -= dt;
        if (en.stunTimer > 0) en.stunTimer -= dt;
        if (en.frozenTimer > 0) en.frozenTimer = Math.max(0, en.frozenTimer - dt);
        if (en.freezeMeter > 0) en.freezeMeter = Math.max(0, en.freezeMeter - 6 * dt);
        if (en.armorBrokenTimer > 0) en.armorBrokenTimer -= dt;
        if (en.medicBeamTimer > 0) en.medicBeamTimer -= dt;
        if (en.recoilOffset > 0) en.recoilOffset = Math.max(0, en.recoilOffset - dt * 28);
        if (en.stunTimer > 0) return;

        // 1. 激光狙击坦：正在拉红线瞄准中（锁定时原地停稳，1.2s 到瞬发致命红激光！）
        if (en.role === "sniper" && en.sniperLockTimer > 0) {
            en.sniperLockTimer -= dt;
            var sv = CFG.DIR_VEC[en.sniperDir];
            var preview = Physics.raycastGridDDA(this.world, en.x, en.y, sv.x, sv.y, 440, function (c, r, cell) {
                return cell && cell.type === CFG.TILE_TYPE.STEEL;
            });
            en.sniperTargetX = preview.endX;
            en.sniperTargetY = preview.endY;
            if (en.sniperLockTimer <= 0) {
                en.fireCd = en.fireCdMax;
                this.bus.emit("SFX", { name: "shoot", weaponId: "laser" });
                this.fireLaserDDA(en, en.x + sv.x * 16, en.y + sv.y * 16, sv.x, sv.y, en.damage, 440, 8, "#ff4d6d", false, true);
            }
            return;
        }

        var g = this.world.worldToGrid(en.x, en.y);
        var nearestP = this.findNearestPlayer(en.x, en.y, 9999, true); // 尊重草丛隐蔽！

        // 2. 爆破自爆车：贴近玩家或老鹰基地护墙直接红闪自爆！
        if (en.role === "suicide") {
            var nearPlayer = nearestP && Math.hypot(nearestP.x - en.x, nearestP.y - en.y) < 42;
            var nearBase = this.world.allyBasePos && Math.hypot(this.world.gridToWorld(this.world.allyBasePos.c, this.world.allyBasePos.r).x - en.x, this.world.gridToWorld(this.world.allyBasePos.c, this.world.allyBasePos.r).y - en.y) < 58;
            if (nearPlayer || nearBase) {
                this.detonateBomber(en);
                return;
            }
        }

        // 3. 战地维修车：寻找受伤队友持续奶血加盾
        if (en.role === "medic") {
            var hurtAlly = this.findMostHurtAlly(en, 240);
            if (hurtAlly) {
                var dAlly = Math.hypot(hurtAlly.x - en.x, hurtAlly.y - en.y);
                if (dAlly <= en.healRange && en.fireCd <= 0) {
                    en.fireCd = en.fireCdMax;
                    en.medicTargetId = hurtAlly.id;
                    en.medicBeamTimer = 0.55;
                    hurtAlly.hp = Math.min(hurtAlly.maxHp, hurtAlly.hp + en.healAmount);
                    hurtAlly.shieldHp = Math.min(35, hurtAlly.shieldHp + 15);
                    this.bus.emit("FX", { kind: "beam", x1: en.x, y1: en.y, x2: hurtAlly.x, y2: hurtAlly.y, width: 4, color: "#00f5d4" });
                    this.bus.emit("FX", { kind: "text", x: hurtAlly.x, y: hurtAlly.y + 16, text: "+" + en.healAmount + " 维修", color: "#00f5d4" });
                }
                if (dAlly > 68) {
                    var dxM = hurtAlly.x - en.x, dyM = hurtAlly.y - en.y;
                    var dirM = Math.abs(dxM) > Math.abs(dyM) ? (dxM > 0 ? CFG.DIR.RIGHT : CFG.DIR.LEFT) : (dyM > 0 ? CFG.DIR.UP : CFG.DIR.DOWN);
                    this.applyTankMovement(en, dirM, dt);
                    return;
                }
            }
        }

        // 4. 共享流场驱动导航
        en.aiDecisionTimer -= dt;
        var wantDir = en.dir;
        if (en.aiDecisionTimer <= 0) {
            en.aiDecisionTimer = 0.28 + this.mapRng.next() * 0.25;
            var useBaseField = (this.mode === CFG.LEVEL_MODE.DEFEND && this.world.allyBasePos && (en.role === "suicide" || en.role === "frontline" || this.mapRng.chance(0.45)));
            var field = useBaseField ? this.flow.distBase : this.flow.distPlayer;
            var sampled = this.flow.sampleBestDir(field, g.c, g.r, en.role === "flank" ? this.world : null);

            // 狙击与迫击炮保持 6~10 格理想距离
            if ((en.role === "sniper" || en.role === "mortar") && nearestP) {
                var dp = Math.hypot(nearestP.x - en.x, nearestP.y - en.y);
                if (dp < 165) {
                    // 太近就后撤一步
                    var rx = en.x - nearestP.x, ry = en.y - nearestP.y;
                    sampled = Math.abs(rx) > Math.abs(ry) ? (rx > 0 ? CFG.DIR.RIGHT : CFG.DIR.LEFT) : (ry > 0 ? CFG.DIR.UP : CFG.DIR.DOWN);
                } else if (dp <= 310) {
                    sampled = -1; // 在舒适射程内停稳瞄准
                }
            }
            if (sampled !== -1) wantDir = sampled;
        }

        var moved = (wantDir !== -1) ? this.applyTankMovement(en, wantDir, dt) : false;
        // 如果被砖墙挡路，顺手开一炮砸墙开路！
        if (!moved && en.role !== "suicide" && en.role !== "mortar" && en.fireCd <= 0) {
            var ahead = CFG.DIR_VEC[en.dir];
            var fg = this.world.worldToGrid(en.x + ahead.x * (en.half + 10), en.y + ahead.y * (en.half + 10));
            var fCell = this.world.getTile(fg.c, fg.r);
            if (fCell && (fCell.type === CFG.TILE_TYPE.BRICK || fCell.type === CFG.TILE_TYPE.BASE_ALLY)) {
                this.fireEnemyWeapon(en, nearestP);
            } else {
                en.dir = (en.dir + 1 + (this.mapRng.chance(0.5) ? 0 : 2)) % 4;
            }
        }

        // 5. 各兵种专属攻击触发
        if (en.fireCd <= 0 && nearestP && en.role !== "suicide") {
            if (en.role === "sniper") {
                // 同行或同列且无钢墙遮挡 ➔ 开启 1.2s 红线狙击锁定！
                var alignedX = Math.abs(nearestP.x - en.x) < 24;
                var alignedY = Math.abs(nearestP.y - en.y) < 24;
                if (alignedX || alignedY) {
                    var sDir = alignedX ? (nearestP.y > en.y ? CFG.DIR.UP : CFG.DIR.DOWN) : (nearestP.x > en.x ? CFG.DIR.RIGHT : CFG.DIR.LEFT);
                    var sVec = CFG.DIR_VEC[sDir];
                    var los = Physics.raycastGridDDA(this.world, en.x, en.y, sVec.x, sVec.y, 440, function (c, r, cell) {
                        return cell && cell.type === CFG.TILE_TYPE.STEEL;
                    });
                    if (los.dist >= Math.hypot(nearestP.x - en.x, nearestP.y - en.y) - 18) {
                        en.dir = sDir;
                        en.sniperDir = sDir;
                        en.sniperLockTimer = 1.2;
                        en.sniperTargetX = los.endX;
                        en.sniperTargetY = los.endY;
                        this.bus.emit("SFX", { name: "steelHit" });
                        return;
                    }
                }
            } else if (en.role === "mortar") {
                // 迫击炮隔墙抛物线轰炸（带地面红圈预警！）
                var dMortar = Math.hypot(nearestP.x - en.x, nearestP.y - en.y);
                if (dMortar <= 420) {
                    en.fireCd = en.fireCdMax;
                    this.mortarShells.push({
                        x: en.x, y: en.y,
                        tx: nearestP.x + (this.mapRng.next() * 24 - 12),
                        ty: nearestP.y + (this.mapRng.next() * 24 - 12),
                        timer: 1.35, maxTimer: 1.35,
                        radius: 56, damage: en.damage, owner: en
                    });
                    this.bus.emit("SFX", { name: "shoot", weaponId: "cannon" });
                }
            } else {
                var aligned = (Math.abs(nearestP.x - en.x) < 28 || Math.abs(nearestP.y - en.y) < 28);
                if (aligned) {
                    if (Math.abs(nearestP.x - en.x) < 28) en.dir = nearestP.y > en.y ? CFG.DIR.UP : CFG.DIR.DOWN;
                    else en.dir = nearestP.x > en.x ? CFG.DIR.RIGHT : CFG.DIR.LEFT;
                    this.fireEnemyWeapon(en, nearestP);
                } else if (this.mapRng.chance(0.025)) {
                    this.fireEnemyWeapon(en, nearestP);
                }
            }
        }

        // Boss 技能
        if (en.isBoss) {
            en.bossSkillTimer -= dt;
            if (en.bossSkillTimer <= 0) {
                en.bossSkillTimer = 4.4;
                this.bus.emit("SFX", { name: "transform" });
                for (var bd = 0; bd < 4; bd++) {
                    var bv = CFG.DIR_VEC[bd];
                    this.spawnBullet({
                        x: en.x + bv.x * 32, y: en.y + bv.y * 32,
                        vx: bv.x * 235, vy: bv.y * 235,
                        damage: en.damage, range: 580, owner: en, isEnemy: true,
                        color: "#ffbe0b", size: 8
                    });
                }
                if (this.enemies.length < 4) {
                    this.spawnEnemy("scout", 2, 13);
                }
            }
        }
    };

    SimEngine.prototype.fireEnemyWeapon = function (en) {
        en.fireCd = en.fireCdMax;
        var v = CFG.DIR_VEC[en.dir];
        var mx = en.x + v.x * (en.half + 5);
        var my = en.y + v.y * (en.half + 5);
        en.recoilOffset = 3;

        if (en.isBoss) {
            this.bus.emit("SFX", { name: "shoot", weaponId: "cannon" });
            this.fireFanBullets(en, mx, my, v, 3, { speed: en.bulletSpeed, damage: en.damage, range: 560, isEnemy: true, color: "#ff4d6d", size: 8 });
        } else {
            this.bus.emit("SFX", { name: "shoot", weaponId: en.isPyro ? "flame" : "cannon" });
            this.spawnBullet({
                x: mx, y: my, vx: v.x * en.bulletSpeed, vy: v.y * en.bulletSpeed,
                damage: en.damage, range: 460, owner: en, isEnemy: true,
                isFire: en.isPyro, color: en.isPyro ? "#ff7b00" : "#ffd166", size: 6
            });
        }
    };

    SimEngine.prototype.detonateBomber = function (en) {
        if (!en.alive) return;
        en.alive = false;
        this.bus.emit("SFX", { name: "explosion", big: true });
        this.bus.emit("FX", { kind: "shake", power: 10 });
        this.bus.emit("FX", { kind: "crater", x: en.x, y: en.y, r: 18 });
        this.bus.emit("FX", { kind: "ring", x: en.x, y: en.y, r: en.blastRadius, color: "#ff4d6d" });
        this.bus.emit("FX", { kind: "particles", x: en.x, y: en.y, color: "#ff7b00", count: 22 });
        this.bus.emit("FX", { kind: "text", x: en.x, y: en.y + 12, text: "自爆突袭!", color: "#ff4d6d" });

        this.damagePlayersInRadius(en.x, en.y, en.blastRadius, en.damage * 0.65);
        var g = this.world.worldToGrid(en.x, en.y);
        for (var dr = -1; dr <= 1; dr++) {
            for (var dc = -1; dc <= 1; dc++) {
                var nc = g.c + dc, nr = g.r + dr;
                if (!this.world.inBounds(nc, nr)) continue;
                var cell = this.world.getTile(nc, nr);
                if (cell.type === CFG.TILE_TYPE.BRICK || cell.type === CFG.TILE_TYPE.BASE_ALLY || cell.type === CFG.TILE_TYPE.BARREL || cell.type === CFG.TILE_TYPE.MINE) {
                    this.world.hitTile(nc, nr, { damage: 60, isEnemy: true, isExplosion: true, owner: en }, this);
                }
            }
        }
        this.onEnemyKilled(en, null, { cause: "suicide" });
    };

    SimEngine.prototype.resolveTankSeparations = function (dt) {
        var all = this.players.concat(this.enemies);
        for (var i = 0; i < all.length; i++) {
            var a = all[i];
            if (!a.alive || a.downed || a.fused) continue;
            for (var j = i + 1; j < all.length; j++) {
                var b = all[j];
                if (!b.alive || b.downed || b.fused) continue;
                var dx = b.x - a.x, dy = b.y - a.y;
                var overlapX = (a.half + b.half - 2) - Math.abs(dx);
                var overlapY = (a.half + b.half - 2) - Math.abs(dy);
                if (overlapX > 0 && overlapY > 0) {
                    // 悬浮雷霆 / 像素神机 变身撞飞敌人！
                    if (a.isPlayer && !b.isPlayer && a.isTransformed() && a.getActiveForm().hoverWater) {
                        this.damageTank(b, 260 * dt, a, { cause: "hover_ram" });
                        b.stunTimer = Math.max(b.stunTimer, 0.5);
                        continue;
                    }
                    if (overlapX < overlapY) {
                        var pushX = (dx >= 0 ? 1 : -1) * overlapX * 0.5;
                        Physics.moveTankSeparatingAxis(a, -pushX, 0, dt, this);
                        Physics.moveTankSeparatingAxis(b, pushX, 0, dt, this);
                    } else {
                        var pushY = (dy >= 0 ? 1 : -1) * overlapY * 0.5;
                        Physics.moveTankSeparatingAxis(a, 0, -pushY, dt, this);
                        Physics.moveTankSeparatingAxis(b, 0, pushY, dt, this);
                    }
                }
            }
        }
    };

    SimEngine.prototype.updateTriggersAndCoop = function (dt) {
        var T = CFG.TILE_TYPE;
        var all = this.players.concat(this.enemies);

        // 踩中地雷 ➔ 触发 0.5s 嘀嘀红闪倒计时
        for (var i = 0; i < all.length; i++) {
            var tk = all[i];
            if (!tk.alive || tk.downed) continue;
            var canHover = tk.isTransformed && tk.isTransformed() && tk.getActiveForm().hoverWater;
            if (canHover) continue;
            var g = this.world.worldToGrid(tk.x, tk.y);
            var cell = this.world.getTile(g.c, g.r);
            if (cell && cell.type === T.MINE && !cell.mineArmed) {
                cell.mineArmed = true;
                cell.mineTimer = 0.5;
                this.bus.emit("SFX", { name: "steelHit" });
            }
        }

        // 拾取掉落物
        for (var d = this.drops.length - 1; d >= 0; d--) {
            var drop = this.drops[d];
            drop.life -= dt;
            var picked = false;
            for (var p = 0; p < this.players.length; p++) {
                var pl = this.players[p];
                if (!pl.alive || pl.downed) continue;
                if (Math.hypot(pl.x - drop.x, pl.y - drop.y) < 26) {
                    this.bus.emit("SFX", { name: "pickup" });
                    if (drop.kind === "heal") {
                        pl.hp = Math.min(pl.maxHp, pl.hp + 30);
                        this.bus.emit("FX", { kind: "text", x: drop.x, y: drop.y + 12, text: "+30 HP", color: "#70e000" });
                    } else if (drop.kind === "weapon_core") {
                        this.bus.emit("FX", { kind: "ring", x: drop.x, y: drop.y, r: 58, color: "#ffd166" });
                        this.bus.emit("FX", { kind: "text", x: drop.x, y: drop.y + 16, text: "★ 武器晋升核心!", color: "#ffd166" });
                        this.openDraft("weapon_core");
                    } else {
                        pl.addEnergy(28);
                        this.bus.emit("FX", { kind: "text", x: drop.x, y: drop.y + 12, text: "+28 能量", color: "#00f5d4" });
                    }
                    picked = true;
                    break;
                }
            }
            if (picked || drop.life <= 0) this.drops.splice(d, 1);
        }

        // 双人合作：15 秒倒地待修抢修复活 & 靠近互充能量
        if (this.twoPlayerMode && this.players.length >= 2 && !this.fusionActive) {
            var p1 = this.players[0], p2 = this.players[1];
            var dist = Math.hypot(p1.x - p2.x, p1.y - p2.y);
            if (p1.downed && !p2.downed) {
                if (dist < 56) {
                    p1.reviveProgress += dt;
                    if (p1.reviveProgress >= 2.0) {
                        p1.downed = false; p1.downedTimer = 0; p1.hp = Math.round(p1.maxHp * 0.6);
                        this.bus.emit("PLAYER_REVIVED", { playerIndex: 0 });
                        this.bus.emit("SFX", { name: "pickup" });
                        this.bus.emit("FX", { kind: "text", x: p1.x, y: p1.y + 20, text: "焊枪抢修复活!", color: "#70e000" });
                    }
                } else if (p1.downedTimer > 0) {
                    p1.downedTimer -= dt;
                    if (p1.downedTimer <= 0) {
                        p1.downed = false; p1.hp = Math.round(p1.maxHp * 0.45);
                        var bPos1 = this.world.gridToWorld(9, 1);
                        p1.x = bPos1.x; p1.y = bPos1.y;
                        this.bus.emit("FX", { kind: "text", x: p1.x, y: p1.y + 18, text: "基地应急归队!", color: "#ffd166" });
                    }
                }
            } else if (p2.downed && !p1.downed) {
                if (dist < 56) {
                    p2.reviveProgress += dt;
                    if (p2.reviveProgress >= 2.0) {
                        p2.downed = false; p2.downedTimer = 0; p2.hp = Math.round(p2.maxHp * 0.6);
                        this.bus.emit("PLAYER_REVIVED", { playerIndex: 1 });
                        this.bus.emit("SFX", { name: "pickup" });
                        this.bus.emit("FX", { kind: "text", x: p2.x, y: p2.y + 20, text: "焊枪抢修复活!", color: "#48cae4" });
                    }
                } else if (p2.downedTimer > 0) {
                    p2.downedTimer -= dt;
                    if (p2.downedTimer <= 0) {
                        p2.downed = false; p2.hp = Math.round(p2.maxHp * 0.45);
                        var bPos2 = this.world.gridToWorld(15, 1);
                        p2.x = bPos2.x; p2.y = bPos2.y;
                        this.bus.emit("FX", { kind: "text", x: p2.x, y: p2.y + 18, text: "基地应急归队!", color: "#ffd166" });
                    }
                }
            } else if (!p1.downed && !p2.downed && dist < 130) {
                p1.addEnergy(5 * dt);
                p2.addEnergy(5 * dt);
            }
        }
    };

    // 子弹防穿墙 Sub-step CCD（步长 <= 8px）+ 6 生命周期钩子零硬编码调度
    SimEngine.prototype.updateBulletsCCD = function (dt) {
        var hasPipe = typeof WeaponPipeline !== "undefined";
        for (var i = this.bullets.length - 1; i >= 0; i--) {
            var b = this.bullets[i];
            if (!b.alive) { this.bullets.splice(i, 1); continue; }

            if (hasPipe) WeaponPipeline.onTick(b, dt, this);
            if (!b.alive) { this.bullets.splice(i, 1); continue; }

            var totalDx = b.vx * dt;
            var totalDy = b.vy * dt;
            var totalDist = Math.hypot(totalDx, totalDy);
            var steps = Math.max(1, Math.ceil(totalDist / 8));
            var subDx = totalDx / steps;
            var subDy = totalDy / steps;

            for (var s = 0; s < steps && b.alive; s++) {
                var nx = b.x + subDx;
                var ny = b.y + subDy;
                b.traveled += totalDist / steps;
                if (b.traveled >= b.range) {
                    b.alive = false;
                    if (hasPipe) WeaponPipeline.onExpire(b, this);
                    break;
                }

                // 边界反弹或销毁
                if (nx < 2 || nx > CFG.BOARD_W - 2) {
                    var bNormX = nx < 2 ? 1 : -1;
                    nx = Math.max(2, Math.min(CFG.BOARD_W - 2, nx));
                    b.x = nx;
                    if (b.bounces > 0) {
                        b.vx = -b.vx; subDx = -subDx; b.bounces--; b.bounceCount++; b.damage = Math.round(b.damage * 1.3);
                        this.bus.emit("SFX", { name: "bounce" });
                        if (hasPipe) WeaponPipeline.onHitWall(b, { boundary: true, didBounce: true }, { x: bNormX, y: 0 }, this);
                    } else {
                        if (hasPipe) WeaponPipeline.onHitWall(b, { boundary: true, didBounce: false }, { x: bNormX, y: 0 }, this);
                        b.alive = false;
                        if (hasPipe) WeaponPipeline.onExpire(b, this);
                        break;
                    }
                }
                if (ny < 2 || ny > CFG.BOARD_H - 2) {
                    var bNormY = ny < 2 ? 1 : -1;
                    ny = Math.max(2, Math.min(CFG.BOARD_H - 2, ny));
                    b.y = ny;
                    if (b.bounces > 0) {
                        b.vy = -b.vy; subDy = -subDy; b.bounces--; b.bounceCount++; b.damage = Math.round(b.damage * 1.3);
                        this.bus.emit("SFX", { name: "bounce" });
                        if (hasPipe) WeaponPipeline.onHitWall(b, { boundary: true, didBounce: true }, { x: 0, y: bNormY }, this);
                    } else {
                        if (hasPipe) WeaponPipeline.onHitWall(b, { boundary: true, didBounce: false }, { x: 0, y: bNormY }, this);
                        b.alive = false;
                        if (hasPipe) WeaponPipeline.onExpire(b, this);
                        break;
                    }
                }

                // 地形交互
                var g = this.world.worldToGrid(nx, ny);
                var res = this.world.hitTile(g.c, g.r, {
                    damage: b.damage, breakSteel: b.breakSteel, isFire: b.isFire,
                    isFrost: b.isFrost, isTesla: b.isTesla, isEnemy: b.isEnemy, owner: b.owner
                }, this);

                if (res.blocked) {
                    var pg = this.world.worldToGrid(b.x, b.y);
                    var wallNorm = { x: 0, y: 0 };
                    if (pg.c !== g.c) wallNorm.x = pg.c < g.c ? -1 : 1;
                    if (pg.r !== g.r) wallNorm.y = pg.r < g.r ? -1 : 1;
                    if (wallNorm.x === 0 && wallNorm.y === 0) {
                        wallNorm.x = b.vx >= 0 ? -1 : 1;
                    }
                    if (b.blast && !b.isEnemy && !b.meteorDetonated) this.triggerBulletBlast(nx, ny, b.damage * 0.65, b.owner, b.blastRadius);
                    if (b.bounces > 0 && !b.isFrost && !b.isTesla) {
                        if (pg.c !== g.c) { b.vx = -b.vx; subDx = -subDx; }
                        if (pg.r !== g.r) { b.vy = -b.vy; subDy = -subDy; }
                        b.bounces--; b.bounceCount++; b.damage = Math.round(b.damage * 1.3);
                        this.bus.emit("SFX", { name: "bounce" });
                        if (hasPipe) WeaponPipeline.onHitWall(b, { c: g.c, r: g.r, isSteel: !!res.isSteel, didBounce: true }, wallNorm, this);
                    } else {
                        if (hasPipe) WeaponPipeline.onHitWall(b, { c: g.c, r: g.r, isSteel: !!res.isSteel, didBounce: false }, wallNorm, this);
                        b.alive = false;
                        if (hasPipe) WeaponPipeline.onExpire(b, this);
                        break;
                    }
                } else {
                    b.x = nx;
                    b.y = ny;
                }

                // 命中坦克（含攻城要塞/像素神机护盾弹反 + 终焉母舰宽幅三部位命中检测）
                var targets = b.isEnemy ? this.players : this.enemies;
                for (var t = 0; t < targets.length; t++) {
                    var tg = targets[t];
                    if (!tg.alive || tg.downed || tg.fused || b.hitIds[tg.id]) continue;
                    var hitRadY = tg.half + Math.max(4, (b.size || 6) * 0.55);
                    var hitRadX = tg.parts ? (hitRadY + 26) : hitRadY;
                    if (Math.abs(b.x - tg.x) < hitRadX && Math.abs(b.y - tg.y) < hitRadY) {
                        // 攻城要塞 / 像素神机 护盾弹反普通敌方炮弹！
                        if (b.isEnemy && tg.isPlayer && tg.isTransformed() && tg.getActiveForm().deflectBullets) {
                            b.isEnemy = false;
                            b.owner = tg;
                            b.vx = -b.vx * 1.45;
                            b.vy = -b.vy * 1.45;
                            b.damage = Math.round(b.damage * 2.2);
                            b.traveled = 0;
                            b.color = "#ffd166";
                            b.hitIds = {};
                            this.bus.emit("SFX", { name: "bounce" });
                            this.bus.emit("FX", { kind: "particles", x: b.x, y: b.y, color: "#ffd166", count: 8 });
                            this.bus.emit("FX", { kind: "text", x: tg.x, y: tg.y + 20, text: "护盾弹反!", color: "#ffd166" });
                            break;
                        }

                        b.hitIds[tg.id] = true;
                        var wasAlive = tg.alive;
                        if (b.isFrost) tg.slowTimer = Math.max(tg.slowTimer, 2.8);
                        this.damageTank(tg, b.damage, b.owner, { cause: b.cause, vx: b.vx, vy: b.vy, hitX: b.x, hitY: b.y, breakSteel: b.breakSteel });
                        this.bus.emit("FX", { kind: "particles", x: b.x, y: b.y, color: b.color, count: 6 });

                        if (hasPipe) {
                            WeaponPipeline.onHitEnemy(b, tg, this);
                            if (wasAlive && !tg.alive && !b.isEnemy) {
                                WeaponPipeline.onKillEnemy(b, tg, this);
                            }
                        } else if (b.isTesla && !b.isEnemy) {
                            this.chainLightning(tg, b.damage * 0.7, b.owner);
                        }
                        if (b.blast && !b.isEnemy && !b.meteorDetonated) this.triggerBulletBlast(b.x, b.y, b.damage * 0.65, b.owner, b.blastRadius);

                        if (b.pierce > 0) b.pierce--;
                        else { b.alive = false; break; }
                    }
                }

                // 1v1 对决模式：玩家炮弹命中对手造成真实伤害
                if (b.alive && !b.isEnemy && this.pvpMode) {
                    for (var pp = 0; pp < this.players.length; pp++) {
                        var foe = this.players[pp];
                        if (!foe.alive || foe.downed || foe === b.owner || b.hitIds[foe.id]) continue;
                        if (Math.abs(b.x - foe.x) < foe.half + 3 && Math.abs(b.y - foe.y) < foe.half + 3) {
                            b.hitIds[foe.id] = true;
                            this.damageTank(foe, b.damage, b.owner, {
                                cause: "pvp_bullet",
                                vx: b.vx,
                                vy: b.vy,
                                breakSteel: b.breakSteel
                            });
                            if (b.blast) {
                                this.triggerBulletBlast(b.x, b.y, Math.round(b.damage * 0.55), b.owner, b.blastRadius);
                            }
                            this.bus.emit("SFX", { name: "explosion", big: false });
                            this.bus.emit("FX", { kind: "particles", x: b.x, y: b.y, color: b.color || "#ffd166", count: 8 });
                            if (b.pierce > 0) b.pierce--;
                            else { b.alive = false; break; }
                        }
                    }
                }

                // 经典互坑彩蛋开关：开启时友军炮弹命中队友定身 0.4s（致敬 FC 坦克大战！）
                if (b.alive && !b.isEnemy && !this.pvpMode && this.friendlyFire && this.twoPlayerMode && !this.fusionActive) {
                    for (var fp = 0; fp < this.players.length; fp++) {
                        var mate = this.players[fp];
                        if (!mate.alive || mate.downed || mate === b.owner) continue;
                        if (Math.abs(b.x - mate.x) < mate.half + 3 && Math.abs(b.y - mate.y) < mate.half + 3) {
                            mate.stunTimer = Math.max(mate.stunTimer, 0.4);
                            b.alive = false;
                            this.bus.emit("SFX", { name: "steelHit" });
                            this.bus.emit("FX", { kind: "particles", x: mate.x, y: mate.y, color: "#ffd166", count: 8 });
                            this.bus.emit("FX", { kind: "text", x: mate.x, y: mate.y + 18, text: "友军误伤! 定身0.4s", color: "#ffd166" });
                            break;
                        }
                    }
                }
            }
            if (!b.alive) this.bullets.splice(i, 1);
        }
    };

    SimEngine.prototype.updateMortarShells = function (dt) {
        for (var i = this.mortarShells.length - 1; i >= 0; i--) {
            var m = this.mortarShells[i];
            m.timer -= dt;
            if (m.timer <= 0) {
                this.mortarShells.splice(i, 1);
                this.bus.emit("SFX", { name: "explosion", big: true });
                this.bus.emit("FX", { kind: "shake", power: 7 });
                this.bus.emit("FX", { kind: "crater", x: m.tx, y: m.ty, r: 16 });
                this.bus.emit("FX", { kind: "ring", x: m.tx, y: m.ty, r: m.radius, color: "#9b5de5" });
                this.bus.emit("FX", { kind: "particles", x: m.tx, y: m.ty, color: "#ff7b00", count: 16 });
                this.damagePlayersInRadius(m.tx, m.ty, m.radius, m.damage);
                var g = this.world.worldToGrid(m.tx, m.ty);
                if (this.world.inBounds(g.c, g.r)) {
                    this.world.hitTile(g.c, g.r, { damage: 40, isEnemy: true, isExplosion: true, owner: m.owner }, this);
                }
            }
        }
    };

    SimEngine.prototype.damageTank = function (tank, dmg, source, opts) {
        if (!tank.alive || tank.downed) return;
        if (tank.dying) return;
        if (tank.isPlayer && tank.invulnTimer > 0) {
            this.bus.emit("SFX", { name: "steelHit" });
            return;
        }
        opts = opts || {};

        // 终焉钢铁母舰：三部位路由受击判定（左烈焰塔 / 右寒冰塔 / 核心85%减伤护盾）
        if (tank.isBoss && tank.parts && typeof BossController !== "undefined") {
            var routed = BossController.routeMothershipHit(tank, dmg, source, opts, this);
            if (!routed.appliedToHull) return;
            dmg = routed.dmg;
        }

        // 护盾优先吸收
        if (tank.shieldHp > 0) {
            var absorb = Math.min(tank.shieldHp, dmg);
            tank.shieldHp -= absorb;
            dmg -= absorb;
            if (dmg <= 0) {
                this.bus.emit("SFX", { name: "steelHit" });
                return;
            }
        }

        // 重甲盾坦 / 泰坦 Boss 方向入射点积装甲判定！
        if (!tank.isPlayer && (tank.frontArmorMult < 1 || tank.backCritMult > 1) && !opts.breakSteel && tank.armorBrokenTimer <= 0 && (opts.vx || opts.vy)) {
            var bLen = Math.hypot(opts.vx, opts.vy) || 1;
            var fVec = CFG.DIR_VEC[tank.dir];
            var dot = (opts.vx / bLen) * fVec.x + (opts.vy / bLen) * fVec.y;
            if (dot < -0.45 && tank.frontArmorMult < 1) {
                dmg = Math.max(2, Math.round(dmg * tank.frontArmorMult));
                this.bus.emit("SFX", { name: "steelHit" });
                this.bus.emit("FX", { kind: "particles", x: tank.x, y: tank.y, color: "#ffffff", count: 5 });
            } else if (dot > 0.45 && tank.backCritMult > 1) {
                dmg = Math.round(dmg * tank.backCritMult);
                this.bus.emit("FX", { kind: "text", x: tank.x, y: tank.y + 18, text: "尾部弱点暴击!", color: "#ffbe0b" });
            }
        }

        if (opts.breakBossArmor && tank.isBoss) {
            tank.armorBrokenTimer = 5.0;
            this.bus.emit("FX", { kind: "text", x: tank.x, y: tank.y + 28, text: "重甲击碎! 5s", color: "#ffbe0b" });
        }

        if (tank.isPlayer) {
            if (tank.isTransformed()) {
                dmg = Math.max(1, Math.round(dmg * (1 - tank.getActiveForm().damageReduce)));
            } else {
                // 硬核设计：受击扣掉 25% 变身能量！
                tank.energy = Math.max(0, tank.energy - 25);
            }
            this.bus.emit("PLAYER_DAMAGED", { playerIndex: tank.playerIndex, amount: dmg });
        }

        tank.hp -= dmg;
        tank.flashTimer = 0.11;

        if (tank.hp <= 0) {
            // 终焉钢铁母舰核心归零 ➔ 触发 12 连环大爆 + 0.5s 慢动作终结演出！
            if (tank.isBoss && tank.enemyType === "boss_mothership" && typeof BossController !== "undefined") {
                BossController.startMothershipDeathSequence(tank, source, opts, this);
                return;
            }
            tank.hp = 0;
            if (tank.isPlayer) {
                if (this.pvpMode) {
                    tank.lives = Math.max(0, (tank.lives || 1) - 1);
                    this.bus.emit("SFX", { name: "explosion", big: true });
                    this.bus.emit("FX", { kind: "shake", power: 10 });
                    this.bus.emit("FX", { kind: "crater", x: tank.x, y: tank.y, r: 16 });
                    this.bus.emit("FX", { kind: "ring", x: tank.x, y: tank.y, r: 42, color: "#ff9f1c" });
                    this.bus.emit("FX", { kind: "particles", x: tank.x, y: tank.y, color: "#ffba08", count: 22 });
                    if (tank.lives > 0) {
                        var spCfg = (this.pvpSpawns && this.pvpSpawns[tank.playerIndex]) || { c: tank.playerIndex === 0 ? 2 : 22, r: tank.playerIndex === 0 ? 1 : 13, dir: tank.playerIndex === 0 ? CFG.DIR.RIGHT : CFG.DIR.LEFT };
                        var spPos = this.world.gridToWorld(spCfg.c, spCfg.r);
                        tank.x = spPos.x;
                        tank.y = spPos.y;
                        tank.vx = 0;
                        tank.vy = 0;
                        tank.dir = spCfg.dir;
                        tank.hp = tank.maxHp;
                        tank.stunTimer = 0;
                        tank.slowTimer = 0;
                        tank.invulnTimer = 1.5;
                        this.bus.emit("FX", { kind: "ring", x: tank.x, y: tank.y, r: 36, color: "#4cc9f0" });
                        this.bus.emit("FX", { kind: "text", x: tank.x, y: tank.y + 20, text: (tank.playerIndex + 1) + "P 复活! 剩" + tank.lives + "命", color: "#ffd166" });
                    } else {
                        tank.alive = false;
                        this.onPvpVictory(tank.playerIndex === 0 ? 1 : 0);
                    }
                } else if (this.twoPlayerMode) {
                    if (this.fusionActive) this.endFusionMech();
                    tank.downed = true;
                    tank.downedTimer = 15.0;
                    tank.reviveProgress = 0;
                    tank.transformTimer = 0;
                    this.bus.emit("SFX", { name: "explosion", big: false });
                    this.bus.emit("FX", { kind: "text", x: tank.x, y: tank.y + 18, text: "队友待抢修!", color: "#ffd166" });
                    this.checkAllPlayersDown();
                } else {
                    tank.alive = false;
                    this.bus.emit("SFX", { name: "explosion", big: true });
                    this.bus.emit("FX", { kind: "shake", power: 12 });
                    this.bus.emit("FX", { kind: "crater", x: tank.x, y: tank.y, r: 18 });
                    this.onDefeat("你的坦克已被摧毁！");
                }
            } else {
                if (tank.role === "suicide" && opts.cause !== "suicide") {
                    this.detonateBomber(tank);
                    return;
                }
                tank.alive = false;
                this.bus.emit("SFX", { name: "explosion", big: tank.isBoss });
                this.bus.emit("FX", { kind: "shake", power: tank.isBoss ? 14 : 5 });
                this.bus.emit("FX", { kind: "crater", x: tank.x, y: tank.y, r: tank.isBoss ? 24 : 14 });
                this.bus.emit("FX", { kind: "ring", x: tank.x, y: tank.y, r: tank.isBoss ? 68 : 30, color: "#ff9f1c" });
                this.bus.emit("FX", { kind: "particles", x: tank.x, y: tank.y, color: "#ffba08", count: tank.isBoss ? 32 : 16 });
                this.score += tank.score;
                this.scrap += Math.max(8, Math.round(tank.score / 18));

                if (opts.chainId && this.world.chains[opts.chainId]) {
                    this.world.chains[opts.chainId].kills++;
                }

                if (source && source.isPlayer) {
                    source.addEnergy(tank.energyReward);
                    if (source.mods.vamp > 0) {
                        source.hp = Math.min(source.maxHp, source.hp + 5 * source.mods.vamp);
                        source.addEnergy(8 * source.mods.vamp);
                    }
                } else {
                    for (var i = 0; i < this.players.length; i++) this.players[i].addEnergy(tank.energyReward);
                }

                if (this.mapRng.chance(tank.isBoss ? 1.0 : 0.25)) {
                    this.spawnDrop(tank.x, tank.y, this.mapRng.chance(0.5) ? "heal" : "energy");
                }
                this.onEnemyKilled(tank, source, opts);
            }
        }
    };

    // 破冰沉敌 / 炸桥落水判定（普通敌坦即死，Boss 冰裂重创弹回陆地防卡死！）
    SimEngine.prototype.checkDrownAtCell = function (c, r, owner, chainId) {
        var pos = this.world.gridToWorld(c, r);
        for (var i = 0; i < this.enemies.length; i++) {
            var en = this.enemies[i];
            if (!en.alive) continue;
            var g = this.world.worldToGrid(en.x, en.y);
            if (g.c === c && g.r === r) {
                if (en.isBoss) {
                    // Boss 免疫地形秒杀，受巨额冰裂重创并弹回最近可通行陆地
                    this.damageTank(en, 160, owner, { cause: "ice_drown", chainId: chainId, breakBossArmor: true });
                    var safe = this.findNearestLandCell(c, r);
                    if (safe) {
                        var sp = this.world.gridToWorld(safe.c, safe.r);
                        en.x = sp.x; en.y = sp.y;
                    }
                    this.bus.emit("FX", { kind: "text", x: en.x, y: en.y + 24, text: "冰裂重创!", color: "#90e0ef" });
                } else {
                    this.bus.emit("FX", { kind: "ring", x: pos.x, y: pos.y, r: 34, color: "#48cae4" });
                    this.bus.emit("FX", { kind: "text", x: pos.x, y: pos.y + 14, text: "破冰沉敌!", color: "#48cae4" });
                    this.damageTank(en, 99999, owner, { cause: "ice_drown", chainId: chainId });
                }
            }
        }
        // 经典互坑彩蛋开关 / 1v1 对决：融冰/炸桥时若玩家正站在格上，落水扣血并弹回最近陆地！
        if ((this.friendlyFire || this.pvpMode) && this.twoPlayerMode) {
            for (var p = 0; p < this.players.length; p++) {
                var pl = this.players[p];
                if (!pl.alive || pl.downed || pl.fused) continue;
                var canH = pl.isTransformed() && pl.getActiveForm().hoverWater;
                if (canH) continue;
                var pg = this.world.worldToGrid(pl.x, pl.y);
                if (pg.c === c && pg.r === r) {
                    this.damageTank(pl, 22, null, { cause: "friendly_drown" });
                    var land = this.findNearestLandCell(c, r);
                    if (land) {
                        var lp = this.world.gridToWorld(land.c, land.r);
                        pl.x = lp.x; pl.y = lp.y;
                    }
                    this.bus.emit("FX", { kind: "ring", x: pos.x, y: pos.y, r: 34, color: "#48cae4" });
                    this.bus.emit("FX", { kind: "text", x: pos.x, y: pos.y + 18, text: "被队友坑下水!", color: "#ffd166" });
                }
            }
        }
    };

    SimEngine.prototype.findNearestLandCell = function (c, r) {
        for (var rad = 1; rad <= 4; rad++) {
            for (var dr = -rad; dr <= rad; dr++) {
                for (var dc = -rad; dc <= rad; dc++) {
                    var nc = c + dc, nr = r + dr;
                    if (this.world.inBounds(nc, nr) && !this.world.isSolidForTank(nc, nr, false)) {
                        return { c: nc, r: nr };
                    }
                }
            }
        }
        return null;
    };

    SimEngine.prototype.damageEnemiesInRadius = function (cx, cy, radius, dmg, owner, opts) {
        opts = opts || {};
        for (var i = 0; i < this.enemies.length; i++) {
            var en = this.enemies[i];
            if (!en.alive) continue;
            if (Math.hypot(en.x - cx, en.y - cy) <= radius + en.half) {
                if (opts.stun) en.stunTimer = Math.max(en.stunTimer, opts.stun);
                if (opts.slow) en.slowTimer = Math.max(en.slowTimer, opts.slow);
                this.damageTank(en, dmg, owner, opts);
            }
        }
    };

    SimEngine.prototype.damagePlayersInRadius = function (cx, cy, radius, dmg) {
        for (var i = 0; i < this.players.length; i++) {
            var p = this.players[i];
            if (!p.alive || p.downed) continue;
            if (Math.hypot(p.x - cx, p.y - cy) <= radius + p.half) {
                this.damageTank(p, dmg, null, { cause: "explosion" });
            }
        }
    };

    SimEngine.prototype.chainLightning = function (origin, dmg, owner) {
        var jumps = 0;
        for (var i = 0; i < this.enemies.length && jumps < 2; i++) {
            var other = this.enemies[i];
            if (!other.alive || other === origin) continue;
            if (Math.hypot(other.x - origin.x, other.y - origin.y) <= 135) {
                jumps++;
                other.stunTimer = Math.max(other.stunTimer, 0.75);
                this.damageTank(other, dmg, owner, { cause: "tesla" });
                this.bus.emit("FX", { kind: "beam", x1: origin.x, y1: origin.y, x2: other.x, y2: other.y, width: 3, color: "#72efdd" });
            }
        }
    };

    SimEngine.prototype.triggerBulletBlast = function (x, y, dmg, owner, radius) {
        var r = radius || 46;
        this.bus.emit("FX", { kind: "ring", x: x, y: y, r: r, color: "#ff9f1c" });
        this.damageEnemiesInRadius(x, y, r, dmg, owner, { cause: "blast" });
        if (this.pvpMode) {
            for (var pi = 0; pi < this.players.length; pi++) {
                var pl = this.players[pi];
                if (!pl.alive || pl.downed || pl === owner) continue;
                if (Math.hypot(pl.x - x, pl.y - y) <= r + pl.half) {
                    this.damageTank(pl, dmg, owner, { cause: "pvp_blast" });
                }
            }
        }
        var g = this.world.worldToGrid(x, y);
        var dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
        for (var i = 0; i < 4; i++) {
            var cell = this.world.getTile(g.c + dirs[i][0], g.r + dirs[i][1]);
            if (cell && cell.type === CFG.TILE_TYPE.BRICK) {
                this.world.hitTile(g.c + dirs[i][0], g.r + dirs[i][1], { damage: 25, owner: owner, isExplosion: true }, this);
            }
        }
    };

    SimEngine.prototype.updateSpawning = function (dt) {
        if (this.prepTimer > 0 || this.enemiesToSpawn <= 0 || this.enemies.length >= this.maxConcurrent) return;
        this.spawnTimer -= dt;
        if (this.spawnTimer <= 0) {
            this.spawnTimer = this.stageCfg.spawnInterval || 2.2;
            var sp = this.mapRng.pick(this.world.enemySpawns);
            var eType = this.pickWeightedEnemyType();
            this.spawnEnemy(eType, sp.c, sp.r);
            this.enemiesToSpawn--;
        }
    };

    SimEngine.prototype.findNearestPlayer = function (x, y, maxDist, respectGrass) {
        var best = null, bestD = maxDist || 99999;
        for (var i = 0; i < this.players.length; i++) {
            var p = this.players[i];
            if (!p.alive || p.downed) continue;
            var d = Math.hypot(p.x - x, p.y - y);
            // 草丛隐蔽：距离 > 90px 时敌坦失去锁敌！
            if (respectGrass && p.inGrass && d > 90) continue;
            if (d < bestD) { bestD = d; best = p; }
        }
        return best;
    };

    SimEngine.prototype.findNearestEnemy = function (x, y, maxDist) {
        var best = null, bestD = maxDist || 99999;
        for (var i = 0; i < this.enemies.length; i++) {
            var e = this.enemies[i];
            if (!e.alive) continue;
            var d = Math.hypot(e.x - x, e.y - y);
            if (d < bestD) { bestD = d; best = e; }
        }
        return best;
    };

    SimEngine.prototype.findMostHurtAlly = function (medic, maxDist) {
        var best = null, bestRatio = 1.0;
        for (var i = 0; i < this.enemies.length; i++) {
            var e = this.enemies[i];
            if (!e.alive || e === medic) continue;
            if (Math.hypot(e.x - medic.x, e.y - medic.y) > maxDist) continue;
            var ratio = e.hp / e.maxHp;
            if (ratio < bestRatio || (e.isBoss && ratio < 0.99)) {
                bestRatio = ratio;
                best = e;
            }
        }
        return best;
    };

    SimEngine.prototype.getActiveBoss = function () {
        for (var i = 0; i < this.enemies.length; i++) {
            if (this.enemies[i].alive && this.enemies[i].isBoss) return this.enemies[i];
        }
        return null;
    };

    SimEngine.prototype.isSyncOverdrive = function () {
        return this.twoPlayerMode && this.players.length >= 2 && this.players[0].isTransformed() && this.players[1].isTransformed();
    };

    SimEngine.prototype.onEnemyKilled = function (enemy, source, opts) {
        opts = opts || {};
        this.bus.emit("ENEMY_KILLED", { enemy: enemy, source: source, cause: opts.cause, chainId: opts.chainId });
        if (!this.noSave && typeof SaveManager !== "undefined") {
            var terrainCauses = { barrel: 1, mine: 1, cryo: 1, tesla_box: 1, water_shock: 1, ice_drown: 1, bridge_drown: 1, fire_grass: 1, turret: 1 };
            var isTerr = !!terrainCauses[opts.cause];
            if (!isTerr && opts.chainId && this.world.chains[opts.chainId]) {
                isTerr = !!terrainCauses[this.world.chains[opts.chainId].rootCause];
            }
            SaveManager.recordEnemyKill(enemy.enemyType, !!enemy.isBoss, isTerr);
        }
        if (this.mode === CFG.LEVEL_MODE.BOSS && enemy.isBoss) {
            this.onStageVictory();
            return;
        }
        var aliveCount = 0;
        for (var i = 0; i < this.enemies.length; i++) if (this.enemies[i].alive) aliveCount++;
        if (this.enemiesToSpawn <= 0 && aliveCount === 0) {
            this.onStageVictory();
        }
    };

    SimEngine.prototype.checkAllPlayersDown = function () {
        for (var i = 0; i < this.players.length; i++) {
            if (this.players[i].alive && !this.players[i].downed) return;
        }
        this.onDefeat("所有英雄坦克均已阵亡！");
    };

    // 构造防卡手的智能 3 选 1 卡池（含 Lv.2 进阶、Lv.3 分支、Lv.4 金色超武觉醒与词条配方提示）
    SimEngine.prototype.buildModRecipeHint = function (modId, player) {
        if (typeof WEAPONS_DATA === "undefined" || !WEAPONS_DATA.getRecipesForMod) return "";
        var recipes = WEAPONS_DATA.getRecipesForMod(modId);
        if (!recipes.length) return "";
        // 优先高亮与玩家已持有武器共鸣的配方
        for (var i = 0; i < recipes.length; i++) {
            var r = recipes[i];
            var slot = player.findWeaponSlot(r.weaponId);
            if (slot && slot.level === 3 && slot.branch === r.branchKey && !slot.awakeId) {
                return "★ 立即激活超武觉醒：" + r.awakeName + "!";
            }
        }
        for (var j = 0; j < recipes.length; j++) {
            var r2 = recipes[j];
            if (player.findWeaponSlot(r2.weaponId)) {
                return "⚡ 共鸣[" + r2.branchName + "] ➔ 超武：" + r2.awakeName;
            }
        }
        return "配方：" + recipes[0].branchName + " ➔ " + recipes[0].awakeName;
    };

    SimEngine.prototype.generateDraftCards = function (context, playerObj) {
        var p = playerObj || this.players[0];
        var picked = [];
        var usedIds = {};

        function tryPush(card) {
            if (!card || usedIds[card.id] || picked.length >= 3) return false;
            usedIds[card.id] = true;
            picked.push(card);
            return true;
        }

        if (typeof WEAPONS_DATA !== "undefined") {
            // 1. 最高优先级：Lv.4 金色超武觉醒卡（已持 Lv.3 分支 + 对应共鸣词条！）
            for (var a = 0; a < p.weapons.length; a++) {
                var sA = p.weapons[a];
                if (p.canAwakenSlot(sA)) {
                    var defA = WEAPONS_DATA[sA.id];
                    var brA = defA.branches[sA.branch];
                    tryPush({
                        id: "awake_" + sA.id + "_" + sA.branch,
                        type: "weapon_awake",
                        weaponId: sA.id,
                        branchKey: sA.branch,
                        rarity: "legendary",
                        title: brA.awake.name,
                        desc: brA.awake.desc,
                        recipeHint: "★ 共鸣达成 [" + brA.name + " + " + WEAPONS_DATA.MOD_TITLES[brA.resonanceMod] + "]"
                    });
                }
            }

            // 2. Lv.3 分支进化卡（当拥有 Lv.2 武器时，同时展示或优先推送 A/B 分支）
            var lv2Slots = [];
            for (var b = 0; b < p.weapons.length; b++) {
                if (p.weapons[b].level === 2) lv2Slots.push(p.weapons[b]);
            }
            if (lv2Slots.length > 0 && picked.length < 3) {
                var activeSlot = p.getCurrentWeaponSlot();
                var targetLv2 = (activeSlot.level === 2) ? activeSlot : lv2Slots[0];
                var defB = WEAPONS_DATA[targetLv2.id];
                var keys = ["A", "B"];
                for (var bk = 0; bk < keys.length; bk++) {
                    var br = defB.branches[keys[bk]];
                    var hasRes = p.hasMod(br.resonanceMod);
                    var modName = WEAPONS_DATA.MOD_TITLES[br.resonanceMod] || "";
                    tryPush({
                        id: "branch_" + targetLv2.id + "_" + keys[bk],
                        type: "weapon_branch",
                        weaponId: targetLv2.id,
                        branchKey: keys[bk],
                        rarity: "branch",
                        title: br.name,
                        desc: br.desc,
                        recipeHint: (hasRes ? "★ 已持共鸣[" + modName + "] ➔ " : "共鸣 +" + modName + " ➔ ") + br.awake.name
                    });
                }
            }

            // 3. 若有 Lv.3 武器缺少共鸣词条，防卡手优先补出该词条卡！
            for (var m = 0; m < p.weapons.length && picked.length < 3; m++) {
                var sM = p.weapons[m];
                if (sM.level === 3 && sM.branch && !sM.awakeId) {
                    var brM = WEAPONS_DATA[sM.id].branches[sM.branch];
                    if (brM && !p.hasMod(brM.resonanceMod)) {
                        for (var ci = 0; ci < CFG.ROGUELIKE_CARDS.length; ci++) {
                            if (CFG.ROGUELIKE_CARDS[ci].id === brM.resonanceMod) {
                                var baseMod = CFG.ROGUELIKE_CARDS[ci];
                                tryPush({
                                    id: baseMod.id, type: baseMod.type, rarity: baseMod.rarity,
                                    title: baseMod.title, desc: baseMod.desc,
                                    recipeHint: "★ 补齐共鸣 [" + brM.name + "] ➔ 觉醒 " + brM.awake.name
                                });
                                break;
                            }
                        }
                    }
                }
            }

            // 4. Lv.2 精良进阶卡（武器核心或过关保底加速晋升节奏）
            var lv1Slots = [];
            for (var u = 0; u < p.weapons.length; u++) {
                if (p.weapons[u].level === 1) lv1Slots.push(p.weapons[u]);
            }
            if (lv1Slots.length > 0 && picked.length < 3 && (context === "weapon_core" || context === "boss_core" || context === "workshop_core" || this.draftRng.chance(0.75))) {
                var targetU = lv1Slots[this.draftRng.int(0, lv1Slots.length - 1)];
                var defU = WEAPONS_DATA[targetU.id];
                tryPush({
                    id: "upg_" + targetU.id + "_lv2",
                    type: "weapon_upgrade",
                    weaponId: targetU.id,
                    rarity: "upgrade",
                    title: defU.lv2.name + " (Lv.2)",
                    desc: defU.lv2.desc,
                    recipeHint: "Lv.3 可选分支：" + defU.branches.A.shortName + " / " + defU.branches.B.shortName
                });
            }
        }

        // 5. 从通用卡池补齐至 3 张（并附加词条配方提示与武器槽位状态）
        var pool = CFG.ROGUELIKE_CARDS.slice();
        while (picked.length < 3 && pool.length > 0) {
            var idx = this.draftRng.int(0, pool.length - 1);
            var raw = pool.splice(idx, 1)[0];
            if (usedIds[raw.id]) continue;
            if (raw.type === "weapon") {
                var existing = p.findWeaponSlot(raw.weaponId);
                if (existing) continue;
                var wDef = (typeof WEAPONS_DATA !== "undefined") ? WEAPONS_DATA[raw.weaponId] : null;
                var slotTip = p.weapons.length < 3 ? ("装入槽位 " + (p.weapons.length + 1) + "/3") : "槽位已满：将替换当前武器";
                tryPush({
                    id: raw.id, type: "weapon", weaponId: raw.weaponId, rarity: raw.rarity,
                    title: raw.title, desc: raw.desc,
                    recipeHint: wDef ? (slotTip + " · 分支:" + wDef.branches.A.shortName + "/" + wDef.branches.B.shortName) : slotTip
                });
            } else if (raw.type === "mod") {
                tryPush({
                    id: raw.id, type: "mod", rarity: raw.rarity,
                    title: raw.title, desc: raw.desc,
                    recipeHint: this.buildModRecipeHint(raw.id, p)
                });
            } else {
                tryPush({
                    id: raw.id, type: raw.type, formId: raw.formId, rarity: raw.rarity,
                    title: raw.title, desc: raw.desc,
                    recipeHint: "变身能量满 100% 按 K 释放"
                });
            }
        }

        return picked;
    };

    // ====== 战地工坊（第 3 关泰坦 Boss 后的废铁齿轮休整站） ======
    SimEngine.prototype.openWorkshop = function () {
        this.paused = true;
        this.inWorkshop = true;
        this.workshopItems = [
            { id: "repair", title: "装甲紧急抢修", cost: 30, desc: "全队恢复 50% 最大生命，并附加 40 点能量护盾", color: "#70e000" },
            { id: "promote", title: "武器晋升锻造", cost: 55, desc: "消耗齿轮开启武器核心锻造（进阶/分支/超武觉醒）", color: "#ffd166" },
            { id: "mod_roll", title: "定向词条补给", cost: 40, desc: "优先补齐 Lv.3 武器缺少的共鸣词条，否则随机强化", color: "#4cc9f0" },
            { id: "shield_pack", title: "超载能量护盾", cost: 35, desc: "全队获得 +60 点临时护盾与 +50% 变身能量", color: "#c77dff" }
        ];
        this.bus.emit("SHOW_WORKSHOP", { scrap: this.scrap, items: this.workshopItems, stage: this.stage });
    };

    SimEngine.prototype.buyWorkshopItem = function (idx) {
        if (!this.inWorkshop || !this.workshopItems || !this.workshopItems[idx]) return false;
        var item = this.workshopItems[idx];
        if (this.scrap < item.cost) {
            this.bus.emit("SFX", { name: "steelHit" });
            return false;
        }
        this.scrap -= item.cost;
        this.bus.emit("SFX", { name: "cardPick" });

        if (item.id === "repair") {
            for (var i = 0; i < this.players.length; i++) {
                var p = this.players[i];
                p.hp = Math.min(p.maxHp, p.hp + Math.round(p.maxHp * 0.5));
                p.shieldHp = Math.min(120, p.shieldHp + 40);
            }
        } else if (item.id === "promote") {
            this.inWorkshop = false;
            this.openDraft("workshop_core");
            return true;
        } else if (item.id === "mod_roll") {
            var p0 = this.players[0];
            var targetMod = null;
            if (typeof WEAPONS_DATA !== "undefined") {
                for (var w = 0; w < p0.weapons.length; w++) {
                    var sl = p0.weapons[w];
                    if (sl.level === 3 && sl.branch && !sl.awakeId) {
                        var br = WEAPONS_DATA[sl.id].branches[sl.branch];
                        if (br && !p0.hasMod(br.resonanceMod)) { targetMod = br.resonanceMod; break; }
                    }
                }
            }
            if (!targetMod) {
                var modIds = ["mod_rapid", "mod_damage", "mod_pierce", "mod_blast", "mod_triple", "mod_bounce", "mod_turbo", "mod_vamp"];
                targetMod = this.draftRng.pick(modIds);
            }
            this.applyModToAllPlayers(targetMod);
            this.bus.emit("FX", { kind: "text", x: p0.x, y: p0.y + 24, text: "获得词条: " + (WEAPONS_DATA.MOD_TITLES[targetMod] || targetMod), color: "#4cc9f0" });
        } else if (item.id === "shield_pack") {
            for (var s = 0; s < this.players.length; s++) {
                this.players[s].shieldHp = Math.min(140, this.players[s].shieldHp + 60);
                this.players[s].addEnergy(50);
            }
        }

        this.bus.emit("SHOW_WORKSHOP", { scrap: this.scrap, items: this.workshopItems, stage: this.stage });
        return true;
    };

    SimEngine.prototype.leaveWorkshop = function () {
        if (!this.inWorkshop) return;
        this.inWorkshop = false;
        this.workshopItems = null;
        this.bus.emit("HIDE_WORKSHOP", {});
        this.startStage(this.stage + 1);
    };

    SimEngine.prototype.applyModToAllPlayers = function (modId) {
        for (var i = 0; i < this.players.length; i++) {
            var p = this.players[i];
            if (modId === "mod_triple") p.mods.triple += 1;
            else if (modId === "mod_pierce") { p.mods.pierce += 1; p.mods.breakSteel = true; }
            else if (modId === "mod_bounce") p.mods.bounce += 1;
            else if (modId === "mod_blast") p.mods.blast += 1;
            else if (modId === "mod_rapid") p.mods.rapid += 1;
            else if (modId === "mod_damage") p.mods.damage += 1;
            else if (modId === "mod_armor") { p.maxHp += 40; p.hp = Math.min(p.maxHp, p.hp + 50); }
            else if (modId === "mod_turbo") p.mods.turbo += 1;
            else if (modId === "mod_vamp") p.mods.vamp += 1;
        }
    };

    SimEngine.prototype.openDraft = function (context) {
        this.paused = true;
        this.draftContext = context || "stage_clear";
        this.draftReadyMask = 0;
        this.draftTimeout = this.twoPlayerMode ? 20.0 : 0;

        if (this.twoPlayerMode && this.players.length >= 2) {
            var c1 = this.generateDraftCards(this.draftContext, this.players[0]);
            var c2 = this.generateDraftCards(this.draftContext, this.players[1]);
            this.pendingCardsByPlayer = [c1, c2];
            this.pendingCards = c1;
            var dualTitle = (this.draftContext === "weapon_core" || this.draftContext === "workshop_core")
                ? "★ 双人独立武器核心！1P(1/2/3) 与 2P(7/8/9) 各自选择进化"
                : ("第 " + this.stage + " 关双人独立构筑！1P 与 2P 各自三选一");
            this.bus.emit("SHOW_DRAFT", {
                cards: c1,
                cardsByPlayer: [c1, c2],
                twoPlayerDraft: true,
                readyMask: 0,
                context: this.draftContext,
                title: dualTitle
            });
            return;
        }

        var picked = this.generateDraftCards(this.draftContext, this.players[0]);
        this.pendingCards = picked;
        this.pendingCardsByPlayer = [picked];
        var title = (this.draftContext === "weapon_core" || this.draftContext === "workshop_core")
            ? "★ 黄金武器核心！选择武器晋升、分支进化或超武觉醒（1/2/3）"
            : (this.draftContext === "boss_core"
                ? "★ Boss 必掉武器晋升核心！选择分支进化或金色超武觉醒（1/2/3）"
                : ("第 " + this.stage + " 关突破！选择肉鸽强化（点击卡片 或 按 1 / 2 / 3）"));
        this.bus.emit("SHOW_DRAFT", { cards: picked, cardsByPlayer: [picked], twoPlayerDraft: false, readyMask: 0, context: this.draftContext, title: title });
    };

    SimEngine.prototype.onStageVictory = function () {
        if (this.paused || this.ended) return;
        this.scrap += 35;
        this.bus.emit("STAGE_CLEARED", { stage: this.stage, mode: this.mode });
        if (this.stage >= STAGES_DATA.length) {
            this.ended = true;
            this.victory = true;
            this.paused = true;
            this.lastReport = (!this.noSave && typeof SaveManager !== "undefined") ? SaveManager.finalizeRun(this, true) : null;
            this.bus.emit("SFX", { name: "stageClear" });
            this.bus.emit("CAMPAIGN_VICTORY", { score: this.score, stage: this.stage, report: this.lastReport });
            return;
        }
        this.bus.emit("SFX", { name: "stageClear" });
        if (this.mode === CFG.LEVEL_MODE.BOSS) {
            this.openDraft("boss_core");
        } else {
            this.openDraft("stage_clear");
        }
    };

    SimEngine.prototype.applyCardToPlayer = function (p, card) {
        if (!p || !card) return;
        if (card.type === "weapon") {
            p.equipOrUpgradeWeapon(card.weaponId, 1, null);
        } else if (card.type === "weapon_upgrade") {
            p.equipOrUpgradeWeapon(card.weaponId, 2, null);
            this.bus.emit("FX", { kind: "text", x: p.x, y: p.y + 22, text: "武器进阶 Lv.2!", color: "#4cc9f0" });
        } else if (card.type === "weapon_branch") {
            p.equipOrUpgradeWeapon(card.weaponId, 3, card.branchKey);
            this.bus.emit("FX", { kind: "ring", x: p.x, y: p.y, r: 62, color: "#c77dff" });
            this.bus.emit("FX", { kind: "text", x: p.x, y: p.y + 24, text: "分支进化: " + card.title + "!", color: "#c77dff" });
        } else if (card.type === "weapon_awake") {
            var awSlot = p.equipOrUpgradeWeapon(card.weaponId, 4, card.branchKey);
            if (!this.noSave && typeof SaveManager !== "undefined" && awSlot && awSlot.awakeId) {
                SaveManager.recordSuperWeapon(awSlot.awakeId);
            }
            this.bus.emit("WEAPON_AWAKENED", { weaponId: card.weaponId, branchKey: card.branchKey, awakeId: awSlot && awSlot.awakeId, playerIndex: p.playerIndex });
            this.bus.emit("FX", { kind: "shake", power: 10 });
            this.bus.emit("FX", { kind: "hitstop", dur: 0.14 });
            this.bus.emit("FX", { kind: "ring", x: p.x, y: p.y, r: 95, color: "#ffd166" });
            this.bus.emit("FX", { kind: "text", x: p.x, y: p.y + 28, text: "★ 金色超武觉醒: " + card.title + "!", color: "#ffd166", size: 17 });
        } else if (card.type === "form") {
            p.unlockForm(card.formId);
        } else if (card.type === "mod") {
            if (card.id === "mod_triple") p.mods.triple += 1;
            else if (card.id === "mod_pierce") { p.mods.pierce += 1; p.mods.breakSteel = true; }
            else if (card.id === "mod_bounce") p.mods.bounce += 1;
            else if (card.id === "mod_blast") p.mods.blast += 1;
            else if (card.id === "mod_rapid") p.mods.rapid += 1;
            else if (card.id === "mod_damage") p.mods.damage += 1;
            else if (card.id === "mod_armor") { p.maxHp += 40; p.hp = Math.min(p.maxHp, p.hp + 50); }
            else if (card.id === "mod_turbo") p.mods.turbo += 1;
            else if (card.id === "mod_vamp") p.mods.vamp += 1;
        }
    };

    SimEngine.prototype.pickRoguelikeCardForPlayer = function (playerIdx, cardIdx) {
        if (!this.pendingCardsByPlayer || !this.pendingCardsByPlayer[playerIdx]) return false;
        var bit = 1 << playerIdx;
        if (this.draftReadyMask & bit) return false;
        var card = this.pendingCardsByPlayer[playerIdx][cardIdx];
        if (!card) return false;

        this.bus.emit("SFX", { name: card.type === "weapon_awake" ? "awaken" : "cardPick" });
        this.applyCardToPlayer(this.players[playerIdx], card);
        this.draftReadyMask |= bit;
        this.bus.emit("DRAFT_PLAYER_READY", { playerIndex: playerIdx, readyMask: this.draftReadyMask, card: card });

        var allMask = this.twoPlayerMode ? 3 : 1;
        if (this.draftReadyMask < allMask) return true;

        var ctx = this.draftContext;
        this.pendingCards = null;
        this.pendingCardsByPlayer = null;
        this.draftReadyMask = 0;
        this.draftTimeout = 0;
        this.bus.emit("DRAFT_COMPLETE", { context: ctx });

        if (ctx === "weapon_core") {
            this.paused = false;
        } else if (ctx === "workshop_core") {
            this.openWorkshop();
        } else if (ctx === "boss_core") {
            this.openDraft("stage_clear");
        } else if (this.stage === 3) {
            this.openWorkshop();
        } else {
            this.startStage(this.stage + 1);
        }
        return true;
    };

    SimEngine.prototype.pickRoguelikeCard = function (idx) {
        return this.pickRoguelikeCardForPlayer(0, idx);
    };

    // ====== 联机房主紧凑快照导出（全整数化，单帧 < 380 Bytes！）与断线重连 FULL_SYNC ======
    SimEngine.prototype.exportCompactSnap = function () {
        var tanks = [];
        for (var i = 0; i < this.players.length; i++) {
            var p = this.players[i];
            tanks.push([
                p.id, 1, p.playerIndex, Math.round(p.x), Math.round(p.y), p.dir,
                Math.round(p.hp), Math.round(p.energy), p.isTransformed() ? 1 : 0,
                p.downed ? 1 : 0, p.fused ? 1 : 0, Math.round(p.shieldHp),
                p.lives !== undefined ? p.lives : 3, p.invulnTimer > 0 ? 1 : 0
            ]);
        }
        for (var e = 0; e < this.enemies.length; e++) {
            var en = this.enemies[e];
            if (!en.alive) continue;
            tanks.push([
                en.id, 0, en.enemyType, Math.round(en.x), Math.round(en.y), en.dir,
                Math.round(en.hp), en.bossPhase || 0, en.bossState || "",
                en.frozenTimer > 0 ? 1 : 0, en.stunTimer > 0 ? 1 : 0, en.flashTimer > 0 ? 1 : 0
            ]);
        }
        var bullets = [];
        for (var b = 0; b < Math.min(20, this.bullets.length); b++) {
            var bl = this.bullets[b];
            if (!bl.alive) continue;
            bullets.push([bl.id, Math.round(bl.x), Math.round(bl.y), Math.round(bl.vx), Math.round(bl.vy), bl.size, bl.isEnemy ? 1 : 0, bl.color]);
        }
        var bossMeta = null;
        var boss = this.getActiveBoss();
        if (boss && boss.parts) {
            bossMeta = [
                boss.bossPhase,
                boss.parts.left.alive ? Math.round(boss.parts.left.hp) : 0,
                boss.parts.right.alive ? Math.round(boss.parts.right.hp) : 0
            ];
        }
        return [5, this.tick, tanks, bullets, bossMeta, [this.score, this.scrap, Math.round(this.world.allyBaseHp), Math.round(this.world.enemyBaseHp), this.fusionActive ? 1 : 0, this.fusionTurretDir]];
    };

    SimEngine.prototype.exportFullSync = function () {
        var gridFlat = [];
        for (var r = 0; r < CFG.ROWS; r++) {
            for (var c = 0; c < CFG.COLS; c++) {
                gridFlat.push(this.world.grid[r][c].type);
            }
        }
        return {
            stage: this.stage,
            mode: this.mode,
            seed: this.seed,
            tick: this.tick,
            score: this.score,
            scrap: this.scrap,
            pvpMode: this.pvpMode,
            friendlyFire: this.friendlyFire,
            allyBaseHp: this.world.allyBaseHp,
            enemyBaseHp: this.world.enemyBaseHp,
            enemiesToSpawn: this.enemiesToSpawn,
            fusionActive: this.fusionActive,
            fusionTimer: this.fusionTimer,
            fusionTurretDir: this.fusionTurretDir,
            grid: gridFlat,
            players: this.players.map(function (p) {
                return {
                    id: p.id, playerIndex: p.playerIndex, chassisId: p.chassisId,
                    x: Math.round(p.x), y: Math.round(p.y), dir: p.dir,
                    hp: Math.round(p.hp), maxHp: p.maxHp, shieldHp: Math.round(p.shieldHp),
                    lives: p.lives !== undefined ? p.lives : 3, invulnTimer: p.invulnTimer || 0,
                    energy: Math.round(p.energy), formId: p.formId, unlockedForms: p.unlockedForms.slice(),
                    transformTimer: p.transformTimer, downed: p.downed, fused: p.fused,
                    weapons: p.weapons.map(function (w) { return { id: w.id, level: w.level, branch: w.branch, awakeId: w.awakeId }; }),
                    weaponIdx: p.weaponIdx, mods: Object.assign({}, p.mods)
                };
            }),
            snap: this.exportCompactSnap()
        };
    };

    SimEngine.prototype.applyFullSync = function (state) {
        if (!state) return;
        this.stage = state.stage;
        this.stageCfg = STAGES_DATA[Math.min(STAGES_DATA.length - 1, Math.max(0, this.stage - 1))];
        this.mode = state.mode;
        this.seed = state.seed;
        this.tick = state.tick;
        this.score = state.score;
        this.scrap = state.scrap;
        this.pvpMode = !!state.pvpMode;
        this.friendlyFire = !!state.friendlyFire;
        this.enemiesToSpawn = state.enemiesToSpawn || 0;
        this.fusionActive = !!state.fusionActive;
        this.fusionTimer = state.fusionTimer || 0;
        this.fusionTurretDir = state.fusionTurretDir || CFG.DIR.UP;

        this.world.resetEmpty();
        if (state.grid && state.grid.length === CFG.ROWS * CFG.COLS) {
            for (var r = 0; r < CFG.ROWS; r++) {
                for (var c = 0; c < CFG.COLS; c++) {
                    this.world.setTile(c, r, state.grid[r * CFG.COLS + c], true);
                }
            }
        }
        this.world.allyBaseHp = state.allyBaseHp;
        this.world.enemyBaseHp = state.enemyBaseHp;
        this.world.recomputeWaterRegions();

        if (state.players && state.players.length) {
            for (var i = 0; i < state.players.length && i < this.players.length; i++) {
                var sp = state.players[i], tp = this.players[i];
                tp.chassisId = sp.chassisId; tp.x = sp.x; tp.y = sp.y; tp.dir = sp.dir;
                tp.hp = sp.hp; tp.maxHp = sp.maxHp; tp.shieldHp = sp.shieldHp;
                if (sp.lives !== undefined) tp.lives = sp.lives;
                tp.invulnTimer = sp.invulnTimer || 0;
                tp.energy = sp.energy; tp.formId = sp.formId; tp.unlockedForms = sp.unlockedForms || [];
                tp.transformTimer = sp.transformTimer || 0; tp.downed = !!sp.downed; tp.fused = !!sp.fused;
                tp.weapons = sp.weapons || tp.weapons; tp.weaponIdx = sp.weaponIdx || 0;
                tp.mods = sp.mods || tp.mods;
            }
        }
        this.bus.emit("STAGE_STARTED", { stage: this.stage, cfg: this.stageCfg });
        if (state.snap) this.applyCompactSnap(state.snap);
    };

    SimEngine.prototype.applyCompactSnap = function (snap) {
        if (!Array.isArray(snap) || snap[0] !== 5) return;
        this.tick = snap[1];
        var tanks = snap[2] || [];
        var bullets = snap[3] || [];
        var bossMeta = snap[4];
        var meta = snap[5] || [];

        if (meta.length >= 4) {
            this.score = meta[0];
            this.scrap = meta[1];
            this.world.allyBaseHp = meta[2];
            this.world.enemyBaseHp = meta[3];
            this.fusionActive = !!meta[4];
            this.fusionTurretDir = meta[5] || 0;
        }

        var seenEnemyIds = {};
        for (var i = 0; i < tanks.length; i++) {
            var row = tanks[i];
            if (row[1] === 1) {
                var pl = this.players[row[2]];
                if (pl) {
                    pl.x = row[3]; pl.y = row[4]; pl.dir = row[5];
                    pl.hp = row[6]; pl.energy = row[7];
                    pl.transformTimer = row[8] ? Math.max(pl.transformTimer, 1.0) : 0;
                    pl.downed = !!row[9]; pl.fused = !!row[10]; pl.shieldHp = row[11] || 0;
                    if (row[12] !== undefined) pl.lives = row[12];
                    pl.invulnTimer = row[13] ? 0.5 : 0;
                }
            } else {
                var eid = row[0];
                seenEnemyIds[eid] = true;
                var en = null;
                for (var e = 0; e < this.enemies.length; e++) {
                    if (this.enemies[e].id === eid) { en = this.enemies[e]; break; }
                }
                if (!en) {
                    var eCfg = ENEMIES_DATA[row[2]] || ENEMIES_DATA.scout;
                    en = new SimTank({ isPlayer: false, enemyType: row[2], isBoss: !!eCfg.isBoss, size: eCfg.size || 26, x: row[3], y: row[4], dir: row[5] });
                    en.id = eid;
                    if (en.isBoss && typeof BossController !== "undefined") BossController.initBoss(en, 1);
                    this.enemies.push(en);
                }
                en.x = row[3]; en.y = row[4]; en.dir = row[5]; en.hp = row[6];
                en.bossPhase = row[7]; en.bossState = row[8];
                en.frozenTimer = row[9] ? 0.5 : 0;
                en.stunTimer = row[10] ? 0.5 : 0;
                en.flashTimer = row[11] ? 0.08 : 0;
                if (en.parts && bossMeta) {
                    en.bossPhase = bossMeta[0];
                    en.parts.left.hp = bossMeta[1]; en.parts.left.alive = bossMeta[1] > 0;
                    en.parts.right.hp = bossMeta[2]; en.parts.right.alive = bossMeta[2] > 0;
                }
            }
        }
        for (var k = this.enemies.length - 1; k >= 0; k--) {
            if (!seenEnemyIds[this.enemies[k].id]) this.enemies.splice(k, 1);
        }

        this.bullets = [];
        for (var b = 0; b < bullets.length; b++) {
            var br = bullets[b];
            this.bullets.push({
                id: br[0], x: br[1], y: br[2], vx: br[3], vy: br[4],
                size: br[5], isEnemy: !!br[6], color: br[7], alive: true
            });
        }
    };

    SimEngine.prototype.onPvpVictory = function (winnerIndex) {
        if (this.ended) return;
        this.ended = true;
        this.paused = true;
        this.victory = true;
        this.pvpWinner = winnerIndex;
        var lives = this.players.map(function (p) { return p.lives || 0; });
        this.bus.emit("SFX", { name: "victory" });
        this.bus.emit("PVP_VICTORY", {
            winnerIndex: winnerIndex,
            winnerLabel: (winnerIndex + 1) + "P",
            lives: lives,
            elapsedSec: Math.round(this.elapsed)
        });
    };

    SimEngine.prototype.onDefeat = function (reason) {
        if (this.ended) return;
        this.ended = true;
        this.paused = true;
        this.endReason = reason;
        this.lastReport = (!this.noSave && typeof SaveManager !== "undefined") ? SaveManager.finalizeRun(this, false) : null;
        this.bus.emit("SFX", { name: "gameOver" });
        this.bus.emit("GAME_OVER", { reason: reason, stage: this.stage, score: this.score, report: this.lastReport });
    };

    global.SimTank = SimTank;
    global.SimEngine = SimEngine;
    if (typeof module !== "undefined" && module.exports) {
        module.exports = { SimTank: SimTank, SimEngine: SimEngine };
    }
})(typeof window !== "undefined" ? window : global);
