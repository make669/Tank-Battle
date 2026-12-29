(function (global) {
    // 武器四阶晋升管线：纯函数参数解析 + 6 大生命周期钩子 + DDA 棱镜折射激光
    var WeaponPipeline = {};

    function mergeShallow(base, patch) {
        var out = {};
        for (var k in base) {
            if (Object.prototype.hasOwnProperty.call(base, k)) {
                out[k] = Array.isArray(base[k]) ? base[k].slice() : base[k];
            }
        }
        if (patch) {
            for (var p in patch) {
                if (Object.prototype.hasOwnProperty.call(patch, p)) {
                    out[p] = Array.isArray(patch[p]) ? patch[p].slice() : patch[p];
                }
            }
        }
        return out;
    }

    // 1. 纯函数参数解析：Lv.1 -> Lv.2 -> Lv.3 分支 -> Lv.4 超武 -> 通用肉鸽词条叠加
    WeaponPipeline.resolveFireSpec = function (tank, wState, syncBoost) {
        if (typeof wState === "string") wState = { id: wState, level: 1, branch: null, awakeId: null };
        var id = (wState && wState.id) || "cannon";
        var def = WEAPONS_DATA[id] || WEAPONS_DATA.cannon;
        var level = (wState && wState.level) || 1;
        var branchKey = wState && wState.branch;
        var br = (branchKey && def.branches) ? def.branches[branchKey] : null;
        var info = WEAPONS_DATA.getDisplayInfo(wState);

        var spec = mergeShallow(def.lv1, null);
        spec.weaponId = id;
        spec.level = level;
        spec.branch = branchKey || null;
        spec.awakeId = (level >= 4 && br && br.awake) ? br.awake.id : null;
        spec.isAwake = (level >= 4 && !!spec.awakeId);
        spec.color = info.color;
        spec.name = info.name;

        if (level >= 2 && def.lv2 && def.lv2.patch) {
            spec = mergeShallow(spec, def.lv2.patch);
        }
        if (level >= 3 && br && br.patch) {
            spec = mergeShallow(spec, br.patch);
        }
        if (level >= 4 && br && br.awake && br.awake.patch) {
            spec = mergeShallow(spec, br.awake.patch);
        }

        // 叠加玩家通用肉鸽词条
        var mods = (tank && tank.mods) ? tank.mods : {
            triple: 0, pierce: 0, bounce: 0, blast: 0,
            rapid: 0, damage: 0, turbo: 0, vamp: 0, breakSteel: false
        };
        var boost = syncBoost || 1.0;
        var rapidMult = (1 + (mods.rapid || 0) * 0.25) * boost;
        var dmgMult = 1 + (mods.damage || 0) * 0.30;

        spec.cooldown = Math.max(0.055, spec.cooldown / rapidMult);
        spec.speed = spec.speed > 0 ? Math.round(spec.speed * (1 + (mods.rapid || 0) * 0.15)) : 0;
        spec.damage = Math.max(1, Math.round(spec.damage * dmgMult));
        spec.bounces = (spec.bounces || 0) + (mods.bounce || 0) * 2;
        spec.pierce = (spec.pierce || 0) + (mods.pierce || 0);
        spec.breakSteel = !!(spec.breakSteel || mods.breakSteel);
        spec.blast = !!(spec.blast || (mods.blast || 0) > 0);
        spec.blastRadius = Math.max(spec.blastRadius || 46, (mods.blast || 0) > 0 ? 46 + ((mods.blast || 0) - 1) * 10 : 0);

        if (spec.fireMode === "laser") {
            spec.laserWidth = (spec.laserWidth || 7) + (mods.triple || 0) * 3;
            // 棱镜激光保留钢墙作为光学折射面（不拆毁镜面），而热熔/普通激光则保持穿钢特性
            if (spec.prismReflect) {
                spec.breakSteel = false;
            }
        } else {
            var extraShots = (mods.triple || 0) * 2;
            if (extraShots > 0) {
                spec.count = (spec.count || 1) + extraShots;
                if (spec.pattern === "single") spec.pattern = "fan";
            }
            spec.count = Math.min(7, spec.count || 1);
            spec.spread = spec.spread || 0.16;
        }

        if (!spec.hooks) spec.hooks = [];
        return spec;
    };

    // 2. 6 大子弹生命周期钩子注册表（彻底解耦，无 weaponId 硬编码）
    var HOOKS = {
        // 分裂星弹 / 万弹归宗：撞墙按反射角 ±22° 一分二裂变
        split_on_wall: {
            onHitWall: function (b, tileInfo, normal, sim) {
                if (!tileInfo || !tileInfo.didBounce) return;
                if (!b.splitDepth || b.splitDepth <= 0 || sim.bullets.length >= 180) return;
                var baseAng = Math.atan2(b.vy, b.vx);
                var spd = Math.hypot(b.vx, b.vy) || 380;
                var delta = 0.384; // 约 22°
                var offsets = [-delta, delta];
                for (var i = 0; i < offsets.length; i++) {
                    var ang = baseAng + offsets[i];
                    var child = sim.spawnBullet({
                        x: b.x + normal.x * 3,
                        y: b.y + normal.y * 3,
                        vx: Math.cos(ang) * spd,
                        vy: Math.sin(ang) * spd,
                        damage: Math.max(8, Math.round(b.damage * 0.78)),
                        range: Math.max(260, (b.range - b.traveled) * 0.85),
                        bounces: Math.max(1, b.bounces),
                        pierce: b.pierce,
                        breakSteel: b.breakSteel,
                        blast: b.blast,
                        blastRadius: b.blastRadius,
                        owner: b.owner,
                        color: b.isAwake ? "#ffd166" : "#72efdd",
                        size: Math.max(4, b.size - 1),
                        isAwake: b.isAwake,
                        splitDepth: b.splitDepth - 1,
                        bounceCount: (b.bounceCount || 0) + 1,
                        hooks: b.hooks.slice()
                    });
                    WeaponPipeline.onSpawn(child, sim);
                }
                sim.bus.emit("FX", { kind: "particles", x: b.x, y: b.y, color: b.color, count: 6 });
            }
        },

        // 星穹万弹归宗：弹射后追踪锁敌制导
        homing_bounce: {
            onTick: function (b, dt, sim) {
                if ((b.bounceCount || 0) < 1) return;
                var target = sim.findNearestEnemy(b.x, b.y, 280);
                if (!target) return;
                var spd = Math.hypot(b.vx, b.vy) || 400;
                var curAng = Math.atan2(b.vy, b.vx);
                var wantAng = Math.atan2(target.y - b.y, target.x - b.x);
                var diff = wantAng - curAng;
                while (diff > Math.PI) diff -= Math.PI * 2;
                while (diff < -Math.PI) diff += Math.PI * 2;
                var maxTurn = 5.4 * dt;
                var nextAng = curAng + Math.max(-maxTurn, Math.min(maxTurn, diff));
                b.vx = Math.cos(nextAng) * spd;
                b.vy = Math.sin(nextAng) * spd;
            }
        },

        // 重锤巨球 / 引力破城陨球：随飞行与弹射变大，命中击退敌坦并震碎砖墙
        grow_and_knockback: {
            onSpawn: function (b) {
                b.baseSize = b.size || 10;
                b.visualKind = "orb";
            },
            onTick: function (b, dt) {
                var growth = Math.min(1.85, 1 + (b.traveled / 420) * 0.65 + (b.bounceCount || 0) * 0.14);
                b.size = Math.min(22, b.baseSize * growth);
            },
            onHitWall: function (b, tileInfo, normal, sim) {
                sim.bus.emit("FX", { kind: "ring", x: b.x, y: b.y, r: b.isAwake ? 56 : 36, color: b.color });
                if (tileInfo && tileInfo.c !== undefined) {
                    var dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
                    for (var i = 0; i < 4; i++) {
                        var nc = tileInfo.c + dirs[i][0], nr = tileInfo.r + dirs[i][1];
                        var cell = sim.world.getTile(nc, nr);
                        if (cell && cell.type === CFG.TILE_TYPE.BRICK) {
                            sim.world.hitTile(nc, nr, { damage: 30, owner: b.owner, isExplosion: true }, sim);
                        }
                    }
                }
            },
            onHitEnemy: function (b, enemy, sim) {
                var len = Math.hypot(b.vx, b.vy) || 1;
                var kb = (b.knockback || 36) * (enemy.isBoss ? 0.2 : 1.0);
                Physics.moveTankSeparatingAxis(enemy, (b.vx / len) * kb, (b.vy / len) * kb, CFG.FIXED_DT, sim);
                enemy.stunTimer = Math.max(enemy.stunTimer, enemy.isBoss ? 0.08 : 0.22);
                sim.bus.emit("FX", { kind: "ring", x: enemy.x, y: enemy.y, r: 28, color: b.color });
            }
        },

        // 引力破城陨球：飞行牵引附近敌坦
        gravity_pull: {
            onTick: function (b, dt, sim) {
                var rad = b.gravityRadius || 110;
                for (var i = 0; i < sim.enemies.length; i++) {
                    var en = sim.enemies[i];
                    if (!en.alive || en.isBoss) continue;
                    var dx = b.x - en.x, dy = b.y - en.y;
                    var d = Math.hypot(dx, dy);
                    if (d > 14 && d <= rad) {
                        var pull = 125 * dt;
                        Physics.moveTankSeparatingAxis(en, (dx / d) * pull, (dy / d) * pull, dt, sim);
                    }
                }
            }
        },

        // 穿甲狙击炮 / 天基轨道电磁炮：贯通命中时沿途爆发电磁震荡波
        railgun_shockwave: {
            onHitEnemy: function (b, enemy, sim) {
                var rad = b.isAwake ? 66 : 42;
                sim.bus.emit("FX", { kind: "ring", x: enemy.x, y: enemy.y, r: rad, color: b.isAwake ? "#72efdd" : "#ffbe0b" });
                sim.damageEnemiesInRadius(enemy.x, enemy.y, rad, Math.round(b.damage * 0.45), b.owner, {
                    cause: "railgun", stun: b.isAwake ? 0.55 : 0
                });
            }
        },

        // 凝固汽油弹 / 凝固汽油墙 / 焦土炼狱领主：沿途留火海封路
        napalm_trail: {
            onSpawn: function (b) {
                b.napalmTimer = 0.04;
            },
            onTick: function (b, dt, sim) {
                b.napalmTimer -= dt;
                if (b.napalmTimer <= 0) {
                    b.napalmTimer = b.isAwake ? 0.09 : 0.12;
                    sim.spawnFireZone(
                        b.x, b.y,
                        b.napalmRadius || 24,
                        b.napalmDps || 18,
                        b.napalmDur || 3.4,
                        b.owner,
                        b.isAwake ? "#ffd166" : "#ff7b00"
                    );
                }
            }
        },

        // 爆燃火龙炮 / 末日陨星炎龙：命中或到达射程尽头触发 3×3 高爆与火海
        meteor_expire: {
            onHitWall: function (b, tileInfo, normal, sim) {
                WeaponPipeline.triggerMeteorDetonation(b, sim);
            },
            onHitEnemy: function (b, enemy, sim) {
                WeaponPipeline.triggerMeteorDetonation(b, sim);
            },
            onExpire: function (b, sim) {
                WeaponPipeline.triggerMeteorDetonation(b, sim);
            }
        },

        // 磁暴电弧 / 高压链闪枪 / 宙斯裁决天雷：多段连锁跳跃电击
        tesla_chain: {
            onHitEnemy: function (b, enemy, sim) {
                if (b.isEnemy) return;
                var jumps = b.chainJumps || 2;
                var range = b.chainRange || 140;
                var stunDur = b.stunDur || 0.75;
                var visited = {};
                visited[enemy.id] = true;
                var cur = enemy;
                var dmg = Math.round(b.damage * 0.72);
                for (var j = 0; j < jumps; j++) {
                    var next = null, bestD = range;
                    for (var i = 0; i < sim.enemies.length; i++) {
                        var cand = sim.enemies[i];
                        if (!cand.alive || visited[cand.id]) continue;
                        var d = Math.hypot(cand.x - cur.x, cand.y - cur.y);
                        if (d <= bestD) { bestD = d; next = cand; }
                    }
                    if (!next) break;
                    visited[next.id] = true;
                    next.stunTimer = Math.max(next.stunTimer, stunDur);
                    sim.damageTank(next, dmg, b.owner, { cause: "tesla" });
                    sim.bus.emit("FX", { kind: "beam", x1: cur.x, y1: cur.y, x2: next.x, y2: next.y, width: b.isAwake ? 5 : 3.5, color: b.color });
                    cur = next;
                }
            }
        },

        // 雷神电浆球 / 风暴雷池矩阵：每 0.22s 对 96px 内敌坦与水面劈雷
        plasma_aura: {
            onSpawn: function (b) {
                b.auraTimer = 0.05;
                b.visualKind = "plasma";
            },
            onTick: function (b, dt, sim) {
                b.auraTimer -= dt;
                if (b.auraTimer > 0) return;
                b.auraTimer = b.auraInterval || 0.22;
                var rad = b.auraRadius || 96;
                var dmg = b.auraDamage || 24;
                var zapped = 0;
                for (var i = 0; i < sim.enemies.length && zapped < 3; i++) {
                    var en = sim.enemies[i];
                    if (!en.alive) continue;
                    if (Math.hypot(en.x - b.x, en.y - b.y) <= rad + en.half) {
                        zapped++;
                        en.stunTimer = Math.max(en.stunTimer, 0.55);
                        sim.damageTank(en, dmg, b.owner, { cause: "tesla" });
                        sim.bus.emit("FX", { kind: "beam", x1: b.x, y1: b.y, x2: en.x, y2: en.y, width: 3.5, color: b.color });
                    }
                }
                // 扫描电浆球周边水域，触及即触发全水域导电！
                var g = sim.world.worldToGrid(b.x, b.y);
                var span = Math.ceil(rad / CFG.TILE);
                for (var dr = -span; dr <= span; dr++) {
                    for (var dc = -span; dc <= span; dc++) {
                        var nc = g.c + dc, nr = g.r + dr;
                        var cell = sim.world.getTile(nc, nr);
                        if (cell && cell.type === CFG.TILE_TYPE.WATER) {
                            var wp = sim.world.gridToWorld(nc, nr);
                            if (Math.hypot(wp.x - b.x, wp.y - b.y) <= rad) {
                                var pIdx = (b.owner && b.owner.isPlayer) ? b.owner.playerIndex : -1;
                                var cid = sim.world.newChain(pIdx, "water_shock", sim.tick);
                                sim.world.electrifyWater(nc, nr, dmg, b.owner, cid, sim);
                                sim.bus.emit("FX", { kind: "beam", x1: b.x, y1: b.y, x2: wp.x, y2: wp.y, width: 3, color: "#72efdd" });
                                dr = span + 1;
                                break;
                            }
                        }
                    }
                }
            },
            onExpire: function (b, sim) {
                sim.bus.emit("FX", { kind: "ring", x: b.x, y: b.y, r: b.auraRadius || 96, color: b.color });
            }
        },

        // 宙斯裁决天雷 / 轨道电磁炮：命中目标降下高伤天雷光柱
        zeus_smite: {
            onHitEnemy: function (b, enemy, sim) {
                if (b.isEnemy) return;
                sim.bus.emit("SFX", { name: "shock" });
                sim.bus.emit("FX", { kind: "shake", power: 5 });
                sim.bus.emit("FX", { kind: "beam", x1: enemy.x, y1: CFG.BOARD_H, x2: enemy.x, y2: enemy.y, width: 10, color: "#ffd166" });
                sim.bus.emit("FX", { kind: "ring", x: enemy.x, y: enemy.y, r: 58, color: "#72efdd" });
                sim.damageEnemiesInRadius(enemy.x, enemy.y, 58, Math.round(b.damage * 0.55), b.owner, { cause: "zeus_smite", stun: 1.0, breakSteel: true });
                var g = sim.world.worldToGrid(enemy.x, enemy.y);
                var dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
                for (var i = 0; i < 4; i++) {
                    var cell = sim.world.getTile(g.c + dirs[i][0], g.r + dirs[i][1]);
                    if (cell && (cell.type === CFG.TILE_TYPE.BRICK || cell.type === CFG.TILE_TYPE.STEEL)) {
                        sim.world.hitTile(g.c + dirs[i][0], g.r + dirs[i][1], { damage: 45, breakSteel: true, owner: b.owner }, sim);
                    }
                }
            }
        },

        // 寒冰全系：叠加冻结槽，叠满 100 进入冰封状态
        frost_build: {
            onHitEnemy: function (b, enemy, sim) {
                if (b.isEnemy) return;
                enemy.slowTimer = Math.max(enemy.slowTimer, 3.0);
                enemy.freezeMeter = (enemy.freezeMeter || 0) + (b.freezeBuild || 40);
                if (enemy.freezeMeter >= 100) {
                    enemy.freezeMeter = 0;
                    var fDur = enemy.isBoss ? 0.85 : 2.6;
                    enemy.frozenTimer = Math.max(enemy.frozenTimer || 0, fDur);
                    enemy.stunTimer = Math.max(enemy.stunTimer, fDur);
                    sim.bus.emit("SFX", { name: "freeze" });
                    sim.bus.emit("FX", { kind: "ring", x: enemy.x, y: enemy.y, r: 34, color: "#caf0f8" });
                    sim.bus.emit("FX", { kind: "text", x: enemy.x, y: enemy.y + 18, text: "冰封!", color: "#caf0f8" });
                }
            }
        },

        // 冰雕碎裂新星 / 绝对零度崩解：击杀冻结目标 8 向爆裂冰刺二次清场
        frost_shatter: {
            onKillEnemy: function (b, enemy, sim) {
                if (b.isShard || sim.bullets.length >= 190) return;
                var shouldShatter = !!(b.alwaysShatter || (enemy.frozenTimer && enemy.frozenTimer > 0) || enemy.slowTimer > 0);
                if (!shouldShatter) return;
                var count = b.shatterCount || 8;
                var dmg = b.shatterDamage || 30;
                sim.bus.emit("SFX", { name: "shatter" });
                sim.bus.emit("FX", { kind: "ring", x: enemy.x, y: enemy.y, r: 58, color: "#90e0ef" });
                sim.bus.emit("FX", { kind: "particles", x: enemy.x, y: enemy.y, color: "#caf0f8", count: 16 });
                sim.bus.emit("FX", { kind: "text", x: enemy.x, y: enemy.y + 16, text: "冰雕碎裂!", color: "#90e0ef" });
                for (var i = 0; i < count; i++) {
                    var ang = (Math.PI * 2 * i) / count;
                    var shard = sim.spawnBullet({
                        x: enemy.x + Math.cos(ang) * 10,
                        y: enemy.y + Math.sin(ang) * 10,
                        vx: Math.cos(ang) * 390,
                        vy: Math.sin(ang) * 390,
                        damage: dmg,
                        range: 175,
                        pierce: 1,
                        isFrost: true,
                        freezeBuild: 55,
                        isShard: true,
                        owner: b.owner,
                        color: b.isAwake ? "#ffd166" : "#caf0f8",
                        size: 5,
                        hooks: ["frost_build"]
                    });
                    shard.hitIds[enemy.id] = true;
                    WeaponPipeline.onSpawn(shard, sim);
                }
            }
        },

        // 极地造桥者 / 凛冬永冻冰川：宽幅冻结沿途水面造桥
        wide_bridge: {
            onTick: function (b, dt, sim) {
                var span = b.wideFreeze || 1;
                var g = sim.world.worldToGrid(b.x, b.y);
                for (var dr = -span; dr <= span; dr++) {
                    for (var dc = -span; dc <= span; dc++) {
                        if (Math.abs(dc) + Math.abs(dr) > span + 1) continue;
                        var nc = g.c + dc, nr = g.r + dr;
                        var cell = sim.world.getTile(nc, nr);
                        if (cell && cell.type === CFG.TILE_TYPE.WATER) {
                            sim.world.setTile(nc, nr, CFG.TILE_TYPE.ICE);
                            var wp = sim.world.gridToWorld(nc, nr);
                            sim.bus.emit("FX", { kind: "particles", x: wp.x, y: wp.y, color: "#caf0f8", count: 4 });
                        }
                    }
                }
            }
        }
    };

    WeaponPipeline.triggerMeteorDetonation = function (b, sim) {
        if (b.meteorDetonated) return;
        b.meteorDetonated = true;
        var rad = b.blastRadius || 66;
        var dmg = Math.round(b.damage * (b.isAwake ? 0.95 : 0.72));
        sim.bus.emit("SFX", { name: "explosion", big: true });
        sim.bus.emit("FX", { kind: "shake", power: b.isAwake ? 9 : 6 });
        sim.bus.emit("FX", { kind: "crater", x: b.x, y: b.y, r: b.isAwake ? 20 : 14 });
        sim.bus.emit("FX", { kind: "ring", x: b.x, y: b.y, r: rad, color: b.isAwake ? "#ffd166" : "#ff6d00" });
        sim.bus.emit("FX", { kind: "particles", x: b.x, y: b.y, color: "#ff9f1c", count: b.isAwake ? 22 : 14 });
        sim.damageEnemiesInRadius(b.x, b.y, rad, dmg, b.owner, { cause: "meteor", breakSteel: b.breakSteel });

        var g = sim.world.worldToGrid(b.x, b.y);
        var pIdx = (b.owner && b.owner.isPlayer) ? b.owner.playerIndex : -1;
        var cid = sim.world.newChain(pIdx, "meteor", sim.tick);
        for (var dr = -1; dr <= 1; dr++) {
            for (var dc = -1; dc <= 1; dc++) {
                var nc = g.c + dc, nr = g.r + dr;
                if (!sim.world.inBounds(nc, nr)) continue;
                var cell = sim.world.getTile(nc, nr);
                if (!cell) continue;
                var T = CFG.TILE_TYPE;
                if (cell.type === T.BRICK || (b.breakSteel && cell.type === T.STEEL) ||
                    cell.type === T.BARREL || cell.type === T.MINE || cell.type === T.GRASS ||
                    cell.type === T.ICE || cell.type === T.BRIDGE) {
                    sim.world.hitTile(nc, nr, {
                        damage: b.isAwake ? 60 : 34,
                        breakSteel: b.breakSteel,
                        isFire: true,
                        isExplosion: true,
                        owner: b.owner,
                        chainId: cid
                    }, sim);
                }
            }
        }
        if (b.napalmDur || b.isAwake) {
            sim.spawnFireZone(b.x, b.y, b.napalmRadius || 42, b.napalmDps || 34, b.napalmDur || 4.8, b.owner, "#ff7b00");
        }
    };

    function dispatch(method, b, arg1, arg2, arg3) {
        if (!b || !b.hooks || !b.hooks.length) return;
        for (var i = 0; i < b.hooks.length; i++) {
            var h = HOOKS[b.hooks[i]];
            if (h && h[method]) h[method](b, arg1, arg2, arg3);
        }
    }

    WeaponPipeline.onSpawn = function (b, sim) { dispatch("onSpawn", b, sim); };
    WeaponPipeline.onTick = function (b, dt, sim) { dispatch("onTick", b, dt, sim); };
    WeaponPipeline.onHitWall = function (b, tileInfo, normal, sim) { dispatch("onHitWall", b, tileInfo, normal, sim); };
    WeaponPipeline.onHitEnemy = function (b, enemy, sim) { dispatch("onHitEnemy", b, enemy, sim); };
    WeaponPipeline.onKillEnemy = function (b, enemy, sim) { dispatch("onKillEnemy", b, enemy, sim); };
    WeaponPipeline.onExpire = function (b, sim) { dispatch("onExpire", b, sim); };

    // 3. DDA 精确激光 + 棱镜钢墙折射裂变（递归深度严格 <= 2，杜绝无限反射！）
    var RAINBOW_COLORS = ["#ff4d6d", "#ffbe0b", "#72efdd", "#4cc9f0", "#c77dff", "#70e000"];

    WeaponPipeline.fireLaserSpec = function (owner, startX, startY, dx, dy, spec, sim, depth, outRays) {
        depth = depth || 0;
        outRays = outRays || [];
        var T = CFG.TILE_TYPE;
        var maxDepth = Math.min(2, spec.prismDepth || 2);
        var isPrism = !!spec.prismReflect;
        var stopOnSteel = isPrism || !spec.breakSteel;
        var range = depth === 0 ? spec.range : Math.round(spec.range * Math.pow(0.75, depth));
        var dmg = depth === 0 ? spec.damage : Math.max(12, Math.round(spec.damage * Math.pow(0.76, depth)));
        var width = Math.max(4, (spec.laserWidth || 7) - depth * 1.5);

        var ray = Physics.raycastGridDDA(sim.world, startX, startY, dx, dy, range, function (c, r, cell) {
            if (!cell) return true;
            if (cell.type === T.STEEL && stopOnSteel) return true;
            if (cell.type === T.BASE_ENEMY || cell.type === T.BASE_ALLY) return true;
            return false;
        });
        // 在沿途破坏地形前先记录命中格原始类型（防止钢墙被击碎后丢失棱镜反射判定）
        var hitTileType = (ray.hitTile && ray.hitTile.cell) ? ray.hitTile.cell.type : T.EMPTY;

        // 沿途地形交互（砖墙/机关/草丛燃烧/冰桥融化/钢墙破坏）
        var pIdx = (owner && owner.isPlayer) ? owner.playerIndex : -1;
        for (var i = 0; i < ray.visited.length; i++) {
            var v = ray.visited[i];
            if (!v.cell || v.cell.type === T.EMPTY || v.cell.type === T.WATER || CFG.isConveyor(v.cell.type)) continue;
            if (v.cell.type === T.GRASS && !spec.isFire) continue;
            if (v.cell.type === T.ICE && !spec.isFire) continue;
            var hitSteel = (v.cell.type === T.STEEL && (spec.breakSteel || spec.prismDamageSteel));
            if (v.cell.type === T.STEEL && !hitSteel) continue;
            sim.world.hitTile(v.c, v.r, {
                damage: dmg,
                breakSteel: hitSteel,
                isFire: !!spec.isFire,
                isEnemy: false,
                owner: owner
            }, sim);
            if (spec.solarFlare && i % 3 === 0) {
                var wp = sim.world.gridToWorld(v.c, v.r);
                sim.spawnFireZone(wp.x, wp.y, 32, 30, 3.8, owner, "#ffd166");
                sim.bus.emit("FX", { kind: "ring", x: wp.x, y: wp.y, r: 38, color: "#ff9f1c" });
            }
        }

        // 沿途敌坦 Slab 求交
        var len = Math.hypot(dx, dy) || 1;
        var ux = dx / len, uy = dy / len;
        var hitList = [];
        for (var t = 0; t < sim.enemies.length; t++) {
            var tg = sim.enemies[t];
            if (!tg.alive || tg.downed) continue;
            var padY = tg.half + width * 0.48;
            var padX = tg.parts ? (padY + 26) : padY;
            var hitT = Physics.rayIntersectAABB(startX, startY, ux, uy, ray.dist, tg.x - padX, tg.y - padY, tg.x + padX, tg.y + padY);
            if (hitT >= 0) hitList.push({ tank: tg, t: hitT });
        }
        hitList.sort(function (a, b) { return a.t - b.t; });
        for (var h = 0; h < hitList.length; h++) {
            var hx = startX + ux * hitList[h].t;
            var hy = startY + uy * hitList[h].t;
            sim.damageTank(hitList[h].tank, dmg, owner, { cause: "laser", vx: ux, vy: uy, hitX: hx, hitY: hy, breakSteel: true });
            sim.bus.emit("FX", { kind: "particles", x: hx, y: hy, color: spec.color, count: 8 });
            if (spec.solarFlare) {
                sim.spawnFireZone(hx, hy, 36, 32, 4.0, owner, "#ffd166");
            }
        }

        var beamColor = spec.prismRainbow ? RAINBOW_COLORS[(outRays.length + depth) % RAINBOW_COLORS.length] : spec.color;
        sim.bus.emit("FX", { kind: "beam", x1: startX, y1: startY, x2: ray.endX, y2: ray.endY, width: width, color: beamColor });
        outRays.push({
            depth: depth, startX: startX, startY: startY, endX: ray.endX, endY: ray.endY,
            dx: ux, dy: uy, normalX: ray.normalX, normalY: ray.normalY, hitTile: ray.hitTile
        });

        // 棱镜折射裂变：命中钢墙从精确交点按法线切向 ±45°（超武为三向 0°/±45°）裂变子射线！
        if (isPrism && hitTileType === T.STEEL && depth < maxDepth) {
            var nx = ray.normalX, ny = ray.normalY;
            if (nx === 0 && ny === 0) { nx = -ux; ny = -uy; }
            var normAng = Math.atan2(ny, nx);
            var angles = (spec.prismWays >= 3)
                ? [normAng - Math.PI / 4, normAng, normAng + Math.PI / 4]
                : [normAng - Math.PI / 4, normAng + Math.PI / 4];
            var ox = ray.endX + nx * 2.5;
            var oy = ray.endY + ny * 2.5;
            sim.bus.emit("SFX", { name: "bounce" });
            sim.bus.emit("FX", { kind: "ring", x: ray.endX, y: ray.endY, r: 24, color: beamColor });
            for (var a = 0; a < angles.length; a++) {
                WeaponPipeline.fireLaserSpec(owner, ox, oy, Math.cos(angles[a]), Math.sin(angles[a]), spec, sim, depth + 1, outRays);
            }
        }

        return outRays;
    };

    // 4. 统一开火入口（由 SimEngine.firePlayerWeapon 调用）
    WeaponPipeline.fire = function (owner, wState, sim) {
        var syncBoost = sim.isSyncOverdrive ? (sim.isSyncOverdrive() ? 1.5 : 1.0) : 1.0;
        var spec = WeaponPipeline.resolveFireSpec(owner, wState, syncBoost);
        var vec = CFG.DIR_VEC[owner.dir];
        var mx = owner.x + vec.x * (owner.half + 5);
        var my = owner.y + vec.y * (owner.half + 5);

        owner.fireCd = spec.cooldown;
        owner.recoilOffset = spec.isAwake ? 5.5 : 4;
        sim.bus.emit("SFX", { name: "shoot", weaponId: spec.weaponId });
        if (spec.isAwake) sim.bus.emit("FX", { kind: "shake", power: spec.fireMode === "laser" ? 6 : 2.5 });

        if (spec.fireMode === "laser") {
            return { spec: spec, rays: WeaponPipeline.fireLaserSpec(owner, mx, my, vec.x, vec.y, spec, sim, 0, []) };
        }

        var spawned = [];
        var baseAng = Math.atan2(vec.y, vec.x);
        var count = spec.count || 1;
        var perpX = -vec.y, perpY = vec.x;

        for (var i = 0; i < count; i++) {
            var sx = mx, sy = my, ang = baseAng;
            if (spec.pattern === "parallel" && count === 2) {
                var side = (i === 0 ? -1 : 1) * 7;
                sx = mx + perpX * side;
                sy = my + perpY * side;
            } else if (count > 1) {
                var start = -((count - 1) / 2) * (spec.spread || 0.16);
                ang = baseAng + start + i * (spec.spread || 0.16);
            }
            if (spec.jitter) {
                ang += (sim.mapRng.next() * 2 - 1) * spec.jitter;
            }

            var b = sim.spawnBullet({
                x: sx, y: sy,
                vx: Math.cos(ang) * spec.speed,
                vy: Math.sin(ang) * spec.speed,
                damage: spec.damage,
                range: spec.range,
                bounces: spec.bounces,
                pierce: spec.pierce,
                breakSteel: spec.breakSteel,
                blast: spec.blast,
                blastRadius: spec.blastRadius,
                isFire: !!spec.isFire,
                isTesla: !!spec.isTesla,
                isFrost: !!spec.isFrost,
                isEnemy: false,
                owner: owner,
                color: spec.color,
                size: spec.size || 6,
                isAwake: spec.isAwake,
                hooks: spec.hooks.slice(),
                // 钩子配置字段透传
                splitDepth: spec.splitDepth || 0,
                knockback: spec.knockback || 0,
                gravityRadius: spec.gravityRadius || 0,
                napalmDur: spec.napalmDur || 0,
                napalmDps: spec.napalmDps || 0,
                napalmRadius: spec.napalmRadius || 0,
                chainJumps: spec.chainJumps || 2,
                chainRange: spec.chainRange || 140,
                stunDur: spec.stunDur || 0.75,
                auraRadius: spec.auraRadius || 96,
                auraInterval: spec.auraInterval || 0.22,
                auraDamage: spec.auraDamage || 24,
                freezeBuild: spec.freezeBuild || 40,
                shatterCount: spec.shatterCount || 8,
                shatterDamage: spec.shatterDamage || 28,
                alwaysShatter: !!spec.alwaysShatter,
                wideFreeze: spec.wideFreeze || 0
            });
            WeaponPipeline.onSpawn(b, sim);
            spawned.push(b);
        }

        return { spec: spec, bullets: spawned };
    };

    WeaponPipeline.HOOKS = HOOKS;

    global.WeaponPipeline = WeaponPipeline;
    if (typeof module !== "undefined" && module.exports) {
        module.exports = WeaponPipeline;
    }
})(typeof window !== "undefined" ? window : global);
