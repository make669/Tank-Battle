(function (global) {
    // 多部位 Boss 复合状态机控制器：
    // 1. 第 3 关 · 泰坦重装堡垒：PATROL_AIM -> TELEGRAPH_CHARGE (0.9s) -> BULLDOZE_RUSH -> OVERHEAT_STUN (2.0s)
    // 2. 第 6 关 · 终焉钢铁母舰：Hull + 3 BossPart (烈焰左塔 / 寒冰右塔 / 激光核心) 三阶段解体 + 全图传送带反转 + 12连爆
    var BossController = {};

    BossController.initBoss = function (boss, scale) {
        scale = scale || 1;
        boss.bossPhase = 1;
        boss.bossState = "PATROL_AIM";
        boss.bossStateTimer = 3.2;
        boss.chargeDir = CFG.DIR.DOWN;
        boss.chargeEndX = boss.x;
        boss.chargeEndY = boss.y;
        boss.dying = false;
        boss.deathBurstCount = 0;
        boss.deathBurstTimer = 0;

        if (boss.enemyType === "boss_mothership") {
            boss.bossState = "PHASE_1";
            boss.bossStateTimer = 2.6;
            boss.cruiseDir = 1; // 顶部横向巡航方向
            boss.coreLaserTimer = 3.2;
            boss.coreLaserLock = 0;
            boss.coreLaserAngles = [];
            boss.summonTimer = 5.5;
            boss.leftFireCd = 1.6;
            boss.rightFireCd = 2.1;

            var partHp = Math.round(320 * scale);
            boss.parts = {
                left: { id: "left", name: "烈焰副塔", ox: -36, oy: -10, radius: 18, hp: partHp, maxHp: partHp, alive: true, color: "#ff7b00" },
                right: { id: "right", name: "寒冰副塔", ox: 36, oy: -10, radius: 18, hp: partHp, maxHp: partHp, alive: true, color: "#4cc9f0" },
                core: { id: "core", name: "中央激光核", ox: 0, oy: -4, radius: 22, alive: true, color: "#ff4d6d" }
            };
        }
    };

    // 反转全图所有传送带方向（母舰 Phase 2 核心战场机关！）
    BossController.reverseAllConveyors = function (sim) {
        var T = CFG.TILE_TYPE;
        var map = {};
        map[T.CONVEYOR_U] = T.CONVEYOR_D;
        map[T.CONVEYOR_D] = T.CONVEYOR_U;
        map[T.CONVEYOR_L] = T.CONVEYOR_R;
        map[T.CONVEYOR_R] = T.CONVEYOR_L;

        var count = 0;
        for (var r = 0; r < CFG.ROWS; r++) {
            for (var c = 0; c < CFG.COLS; c++) {
                var cell = sim.world.grid[r][c];
                if (map[cell.type] !== undefined) {
                    sim.world.setTile(c, r, map[cell.type], false);
                    count++;
                }
            }
        }
        sim.bus.emit("FX", { kind: "shake", power: 10 });
        sim.bus.emit("FX", { kind: "text", x: CFG.BOARD_W / 2, y: CFG.BOARD_H / 2 + 24, text: "警报! 全图传送带方向反转!", color: "#ffbe0b", size: 20 });
        return count;
    };

    // 终焉母舰部位受击分配：根据命中坐标路由到左烈焰塔、右寒冰塔或中央激光核（双副塔全毁前享 85% 减伤）
    BossController.routeMothershipHit = function (boss, dmg, source, opts, sim) {
        if (!boss.parts || boss.dying) return { appliedToHull: true, dmg: dmg };
        opts = opts || {};

        var hitX = opts.hitX !== undefined ? opts.hitX : boss.x;
        var hitY = opts.hitY !== undefined ? opts.hitY : boss.y;

        // 判断命中左/右存活副塔
        var targets = [];
        if (boss.parts.left.alive) targets.push(boss.parts.left);
        if (boss.parts.right.alive) targets.push(boss.parts.right);

        var chosen = null;
        if (opts.targetPart && boss.parts[opts.targetPart] && boss.parts[opts.targetPart].alive) {
            chosen = boss.parts[opts.targetPart];
        } else if (targets.length > 0 && opts.hitX !== undefined) {
            var bestD = 30;
            for (var i = 0; i < targets.length; i++) {
                var pt = targets[i];
                var d = Math.hypot(hitX - (boss.x + pt.ox), hitY - (boss.y + pt.oy));
                if (d < bestD) { bestD = d; chosen = pt; }
            }
        }

        if (chosen) {
            chosen.hp = Math.max(0, chosen.hp - dmg);
            boss.flashTimer = 0.10;
            sim.bus.emit("SFX", { name: "brickHit" });
            sim.bus.emit("FX", { kind: "particles", x: boss.x + chosen.ox, y: boss.y + chosen.oy, color: chosen.color, count: 8 });
            if (chosen.hp <= 0) {
                BossController.destroyMothershipPart(boss, chosen, source, sim);
            }
            // 对本体也造成少量溅射（不致死，直到核心归零）
            return { appliedToHull: false, part: chosen.id, dmg: 0 };
        }

        // 未命中副塔 ➔ 命中中央核心：双副塔尚有存活时享受 85% 核心护盾减伤！
        var aliveSub = (boss.parts.left.alive ? 1 : 0) + (boss.parts.right.alive ? 1 : 0);
        if (aliveSub > 0) {
            var reduced = Math.max(2, Math.round(dmg * 0.15));
            sim.bus.emit("SFX", { name: "steelHit" });
            if (sim.tick % 12 === 0) {
                sim.bus.emit("FX", { kind: "text", x: boss.x, y: boss.y + 34, text: "核心减伤85%!先毁副塔", color: "#4cc9f0" });
            }
            return { appliedToHull: true, dmg: reduced };
        }

        return { appliedToHull: true, dmg: dmg };
    };

    BossController.destroyMothershipPart = function (boss, part, source, sim) {
        if (!part.alive) return;
        part.alive = false;
        part.hp = 0;
        var px = boss.x + part.ox, py = boss.y + part.oy;
        sim.bus.emit("SFX", { name: "explosion", big: true });
        sim.bus.emit("FX", { kind: "shake", power: 12 });
        sim.bus.emit("FX", { kind: "hitstop", dur: 0.14 });
        sim.bus.emit("FX", { kind: "ring", x: px, y: py, r: 68, color: part.color });
        sim.bus.emit("FX", { kind: "particles", x: px, y: py, color: "#ffd166", count: 26 });
        sim.bus.emit("FX", { kind: "text", x: px, y: py + 16, text: part.name + " 摧毁!", color: "#ffd166", size: 16 });
        sim.score += 650;
        sim.scrap += 45;

        var aliveSub = (boss.parts.left.alive ? 1 : 0) + (boss.parts.right.alive ? 1 : 0);
        if (aliveSub === 1 && boss.bossPhase < 2) {
            boss.bossPhase = 2;
            boss.bossState = "PHASE_2";
            BossController.reverseAllConveyors(sim);
            sim.bus.emit("BOSS_PHASE_CHANGED", { bossId: boss.enemyType, phase: 2, bpm: 150 });
        } else if (aliveSub === 0 && boss.bossPhase < 3) {
            boss.bossPhase = 3;
            boss.bossState = "PHASE_3";
            boss.coreLaserTimer = 1.6;
            sim.bus.emit("FX", { kind: "shake", power: 14 });
            sim.bus.emit("FX", { kind: "text", x: boss.x, y: boss.y + 38, text: "核心护盾破碎! 终焉阶段!", color: "#ff4d6d", size: 18 });
            sim.bus.emit("BOSS_PHASE_CHANGED", { bossId: boss.enemyType, phase: 3, bpm: 165 });
        }
    };

    // 母舰核心归零 ➔ 启动 12 连环大爆 + 0.5s 慢动作终结演出！
    BossController.startMothershipDeathSequence = function (boss, source, opts, sim) {
        if (boss.dying) return;
        boss.dying = true;
        boss.hp = 1; // 演出期间保留载体直到 12 连爆完毕
        boss.deathBurstCount = 0;
        boss.deathBurstTimer = 0.01;
        boss.deathSource = source || null;
        boss.deathOpts = opts || {};
        sim.slowMoTimer = 0.55;
        sim.timeScale = 0.45;
        sim.bus.emit("SFX", { name: "explosion", big: true });
        sim.bus.emit("FX", { kind: "shake", power: 15 });
        sim.bus.emit("FX", { kind: "text", x: boss.x, y: boss.y + 36, text: "★ 终焉母舰解体! 12连环大爆!", color: "#ffd166", size: 19 });
    };

    // Boss 每帧状态机主更新（返回 true 表示已由 BossController 完全接管本帧行为）
    BossController.update = function (boss, dt, sim) {
        if (boss.fireCd > 0) boss.fireCd -= dt;
        if (boss.flashTimer > 0) boss.flashTimer -= dt;
        if (boss.slowTimer > 0) boss.slowTimer -= dt;
        if (boss.stunTimer > 0) boss.stunTimer -= dt;
        if (boss.frozenTimer > 0) boss.frozenTimer = Math.max(0, boss.frozenTimer - dt);
        if (boss.freezeMeter > 0) boss.freezeMeter = Math.max(0, boss.freezeMeter - 6 * dt);
        if (boss.armorBrokenTimer > 0) boss.armorBrokenTimer -= dt;
        if (boss.recoilOffset > 0) boss.recoilOffset = Math.max(0, boss.recoilOffset - dt * 28);

        if (boss.enemyType === "boss_titan") {
            BossController.updateTitan(boss, dt, sim);
            return true;
        }
        if (boss.enemyType === "boss_mothership") {
            BossController.updateMothership(boss, dt, sim);
            return true;
        }
        return false;
    };

    // ====== 第 3 关：泰坦重装堡垒 FSM ======
    BossController.updateTitan = function (boss, dt, sim) {
        if (boss.stunTimer > 0 && boss.bossState !== "OVERHEAT_STUN") return;
        var target = sim.findNearestPlayer(boss.x, boss.y, 9999, false);

        if (boss.bossState === "PATROL_AIM") {
            boss.bossStateTimer -= dt;
            // 朝玩家流场移动与转向
            if (target) {
                var dx = target.x - boss.x, dy = target.y - boss.y;
                var wantDir = Math.abs(dx) > Math.abs(dy)
                    ? (dx > 0 ? CFG.DIR.RIGHT : CFG.DIR.LEFT)
                    : (dy > 0 ? CFG.DIR.UP : CFG.DIR.DOWN);
                sim.applyTankMovement(boss, wantDir, dt);
                if (boss.fireCd <= 0) {
                    sim.fireEnemyWeapon(boss);
                }
            }
            if (boss.bossStateTimer <= 0 && target) {
                // 锁定冲锋轴向进入 0.9s 红闪蓄力预警！
                var cdx = target.x - boss.x, cdy = target.y - boss.y;
                boss.chargeDir = Math.abs(cdx) > Math.abs(cdy)
                    ? (cdx > 0 ? CFG.DIR.RIGHT : CFG.DIR.LEFT)
                    : (cdy > 0 ? CFG.DIR.UP : CFG.DIR.DOWN);
                boss.dir = boss.chargeDir;
                boss.bossState = "TELEGRAPH_CHARGE";
                boss.bossStateTimer = 0.9;
                var cv = CFG.DIR_VEC[boss.chargeDir];
                var ray = Physics.raycastGridDDA(sim.world, boss.x, boss.y, cv.x, cv.y, 340, function (c, r, cell) {
                    return !cell || cell.type === CFG.TILE_TYPE.STEEL || cell.type === CFG.TILE_TYPE.WATER;
                });
                boss.chargeEndX = ray.endX;
                boss.chargeEndY = ray.endY;
                sim.bus.emit("SFX", { name: "transform" });
                sim.bus.emit("FX", { kind: "text", x: boss.x, y: boss.y + 34, text: "泰坦冲锋蓄力!", color: "#ff4d6d" });
            }
            return;
        }

        if (boss.bossState === "TELEGRAPH_CHARGE") {
            boss.bossStateTimer -= dt;
            var tv = CFG.DIR_VEC[boss.chargeDir];
            var prev = Physics.raycastGridDDA(sim.world, boss.x, boss.y, tv.x, tv.y, 340, function (c, r, cell) {
                return !cell || cell.type === CFG.TILE_TYPE.STEEL || cell.type === CFG.TILE_TYPE.WATER;
            });
            boss.chargeEndX = prev.endX;
            boss.chargeEndY = prev.endY;
            if (boss.bossStateTimer <= 0) {
                boss.bossState = "BULLDOZE_RUSH";
                boss.bossStateTimer = 1.05;
                sim.bus.emit("SFX", { name: "explosion", big: false });
                sim.bus.emit("FX", { kind: "shake", power: 8 });
            }
            return;
        }

        if (boss.bossState === "BULLDOZE_RUSH") {
            boss.bossStateTimer -= dt;
            var rv = CFG.DIR_VEC[boss.chargeDir];
            var step = 285 * dt;
            var nx = Math.max(boss.half + 2, Math.min(CFG.BOARD_W - boss.half - 2, boss.x + rv.x * step));
            var ny = Math.max(boss.half + 2, Math.min(CFG.BOARD_H - boss.half - 2, boss.y + rv.y * step));

            // 推平沿途砖墙；撞上油桶/地雷直接炸穿重甲并眩晕；撞钢墙/水域提前结束冲锋
            var T = CFG.TILE_TYPE;
            var hits = Physics.querySolidTiles(sim.world, nx, ny, boss.half, false, false);
            var blocked = false;
            var hitExplosive = false;

            for (var i = 0; i < hits.length; i++) {
                var hc = hits[i].c, hr = hits[i].r;
                var cell = sim.world.getTile(hc, hr);
                if (!cell) { blocked = true; continue; }
                if (cell.type === T.BRICK || cell.type === T.GRASS || cell.type === T.CRATE_GOLD) {
                    sim.world.setTile(hc, hr, T.EMPTY);
                    var bp = sim.world.gridToWorld(hc, hr);
                    sim.bus.emit("FX", { kind: "particles", x: bp.x, y: bp.y, color: "#b84a27", count: 8 });
                    sim.bus.emit("SFX", { name: "brickHit" });
                } else if (cell.type === T.BARREL || cell.type === T.MINE) {
                    sim.world.triggerDevice(hc, hr, 0, null, sim);
                    hitExplosive = true;
                } else {
                    blocked = true;
                }
            }

            // 也检查脚下地雷
            var cg = sim.world.worldToGrid(nx, ny);
            var under = sim.world.getTile(cg.c, cg.r);
            if (under && under.type === T.MINE) {
                sim.world.triggerDevice(cg.c, cg.r, 0, null, sim);
                hitExplosive = true;
            }

            if (!blocked) {
                boss.x = nx;
                boss.y = ny;
                sim.bus.emit("FX", { kind: "track", x: boss.x, y: boss.y, dir: boss.dir });
            }

            // 冲撞伤害玩家
            for (var p = 0; p < sim.players.length; p++) {
                var pl = sim.players[p];
                if (pl.alive && !pl.downed && Math.hypot(pl.x - boss.x, pl.y - boss.y) < boss.half + pl.half + 2) {
                    sim.damageTank(pl, 34, boss, { cause: "titan_rush" });
                    blocked = true;
                }
            }

            if (hitExplosive) {
                boss.armorBrokenTimer = 5.0;
                boss.bossState = "OVERHEAT_STUN";
                boss.bossStateTimer = 2.6;
                sim.bus.emit("FX", { kind: "text", x: boss.x, y: boss.y + 38, text: "撞雷破甲! 尾部暴露!", color: "#ffd166", size: 16 });
                return;
            }

            if (blocked || boss.bossStateTimer <= 0 || nx <= boss.half + 2 || nx >= CFG.BOARD_W - boss.half - 2 || ny <= boss.half + 2 || ny >= CFG.BOARD_H - boss.half - 2) {
                boss.bossState = "OVERHEAT_STUN";
                boss.bossStateTimer = 2.0;
                sim.bus.emit("FX", { kind: "shake", power: 7 });
                sim.bus.emit("FX", { kind: "text", x: boss.x, y: boss.y + 36, text: "引擎过热 2s! 绕后打尾部!", color: "#ffbe0b" });
            }
            return;
        }

        if (boss.bossState === "OVERHEAT_STUN") {
            boss.bossStateTimer -= dt;
            if (boss.bossStateTimer <= 0) {
                boss.bossState = "PATROL_AIM";
                boss.bossStateTimer = 3.4;
                // 恢复巡逻时顺手放一圈弹幕防贴脸
                for (var bd = 0; bd < 4; bd++) {
                    var bv = CFG.DIR_VEC[bd];
                    sim.spawnBullet({
                        x: boss.x + bv.x * 32, y: boss.y + bv.y * 32,
                        vx: bv.x * 240, vy: bv.y * 240,
                        damage: boss.damage, range: 540, owner: boss, isEnemy: true,
                        color: "#ffbe0b", size: 8
                    });
                }
            }
        }
    };

    // ====== 第 6 关：终焉钢铁母舰三部位解体 FSM ======
    BossController.updateMothership = function (boss, dt, sim) {
        // 12 连环大爆终结演出！
        if (boss.dying) {
            boss.deathBurstTimer -= dt;
            if (boss.deathBurstTimer <= 0) {
                boss.deathBurstTimer = 0.085;
                boss.deathBurstCount++;
                var ox = (sim.mapRng.next() * 2 - 1) * 44;
                var oy = (sim.mapRng.next() * 2 - 1) * 34;
                sim.bus.emit("SFX", { name: "explosion", big: boss.deathBurstCount % 3 === 0 });
                sim.bus.emit("FX", { kind: "shake", power: 11 });
                sim.bus.emit("FX", { kind: "crater", x: boss.x + ox, y: boss.y + oy, r: 16 });
                sim.bus.emit("FX", { kind: "ring", x: boss.x + ox, y: boss.y + oy, r: 42 + boss.deathBurstCount * 4, color: boss.deathBurstCount % 2 === 0 ? "#ffd166" : "#ff4d6d" });
                sim.bus.emit("FX", { kind: "particles", x: boss.x + ox, y: boss.y + oy, color: "#ff9f1c", count: 14 });
                if (boss.deathBurstCount >= 12) {
                    boss.alive = false;
                    boss.hp = 0;
                    sim.timeScale = 1.0;
                    sim.slowMoTimer = 0;
                    sim.score += boss.score;
                    sim.scrap += 120;
                    sim.onEnemyKilled(boss, boss.deathSource, boss.deathOpts || {});
                }
            }
            return;
        }

        // 顶部区域横向巡航（Phase 越高移速越快！）
        var cruiseSpd = boss.bossPhase === 3 ? 92 : (boss.bossPhase === 2 ? 72 : 54);
        var nextX = boss.x + boss.cruiseDir * cruiseSpd * dt;
        if (nextX < 150) { nextX = 150; boss.cruiseDir = 1; }
        else if (nextX > CFG.BOARD_W - 150) { nextX = CFG.BOARD_W - 150; boss.cruiseDir = -1; }
        boss.x = nextX;
        boss.y = Math.max(330, Math.min(CFG.BOARD_H - 76, boss.y));
        boss.dir = CFG.DIR.DOWN;

        var target = sim.findNearestPlayer(boss.x, boss.y, 9999, false);

        // 1. 左烈焰副塔：存活时喷射烈焰三连弹（可点燃草丛/融化冰桥）
        if (boss.parts.left.alive) {
            boss.leftFireCd -= dt;
            if (boss.leftFireCd <= 0 && target) {
                boss.leftFireCd = boss.bossPhase >= 2 ? 1.55 : 2.05;
                var lx = boss.x + boss.parts.left.ox, ly = boss.y + boss.parts.left.oy;
                var lang = Math.atan2(target.y - ly, target.x - lx);
                for (var li = -1; li <= 1; li++) {
                    var a = lang + li * 0.22;
                    sim.spawnBullet({
                        x: lx, y: ly, vx: Math.cos(a) * 265, vy: Math.sin(a) * 265,
                        damage: 18, range: 520, owner: boss, isEnemy: true,
                        isFire: true, color: "#ff7b00", size: 8
                    });
                }
                sim.bus.emit("SFX", { name: "shoot", weaponId: "flame" });
            }
        }

        // 2. 右寒冰副塔：存活时发射寒冰冰矛扇形弹幕
        if (boss.parts.right.alive) {
            boss.rightFireCd -= dt;
            if (boss.rightFireCd <= 0 && target) {
                boss.rightFireCd = boss.bossPhase >= 2 ? 1.65 : 2.15;
                var rx = boss.x + boss.parts.right.ox, ry = boss.y + boss.parts.right.oy;
                var rang = Math.atan2(target.y - ry, target.x - rx);
                for (var ri = -1; ri <= 1; ri++) {
                    var ra = rang + ri * 0.24;
                    sim.spawnBullet({
                        x: rx, y: ry, vx: Math.cos(ra) * 285, vy: Math.sin(ra) * 285,
                        damage: 18, range: 540, owner: boss, isEnemy: true,
                        isFrost: true, color: "#4cc9f0", size: 8
                    });
                }
                sim.bus.emit("SFX", { name: "shoot", weaponId: "frost" });
            }
        }

        // 3. Phase 2 & Phase 3 中央激光核预警扫射 / 四向旋转轮盘！
        if (boss.bossPhase >= 2) {
            if (boss.coreLaserLock > 0) {
                boss.coreLaserLock -= dt;
                if (boss.coreLaserLock <= 0) {
                    sim.bus.emit("SFX", { name: "shoot", weaponId: "laser" });
                    sim.bus.emit("FX", { kind: "shake", power: 8 });
                    var cx = boss.x + boss.parts.core.ox, cy = boss.y + boss.parts.core.oy;
                    for (var k = 0; k < boss.coreLaserAngles.length; k++) {
                        var ang = boss.coreLaserAngles[k];
                        sim.fireLaserDDA(boss, cx, cy, Math.cos(ang), Math.sin(ang), boss.bossPhase === 3 ? 30 : 26, 620, 12, "#ff4d6d", false, true);
                    }
                    boss.coreLaserAngles = [];
                    boss.coreLaserTimer = boss.bossPhase === 3 ? 2.4 : 3.4;
                }
            } else {
                boss.coreLaserTimer -= dt;
                if (boss.coreLaserTimer <= 0 && target) {
                    var baseAng = Math.atan2(target.y - boss.y, target.x - boss.x);
                    boss.coreLaserLock = 1.05;
                    if (boss.bossPhase === 3) {
                        // Phase 3：四向激光轮盘红线预警！
                        boss.coreLaserAngles = [baseAng - 0.55, baseAng - 0.18, baseAng + 0.18, baseAng + 0.55];
                    } else {
                        // Phase 2：双束锁定红线预警
                        boss.coreLaserAngles = [baseAng - 0.18, baseAng + 0.18];
                    }
                    sim.bus.emit("SFX", { name: "steelHit" });
                }
            }
        }

        // 4. 空投自爆车 / 精锐护卫
        boss.summonTimer -= dt;
        if (boss.summonTimer <= 0) {
            boss.summonTimer = boss.bossPhase === 3 ? 4.8 : 6.4;
            if (sim.enemies.length < 4) {
                var sp = sim.mapRng.pick(sim.world.enemySpawns);
                var summonType = boss.bossPhase === 3 ? sim.mapRng.pick(["bomber", "sniper", "medic"]) : "bomber";
                sim.spawnEnemy(summonType, sp.c, sp.r);
                sim.bus.emit("FX", { kind: "text", x: boss.x, y: boss.y - 26, text: "空投增援!", color: "#ff4d6d" });
            }
        }
    };

    global.BossController = BossController;
    if (typeof module !== "undefined" && module.exports) {
        module.exports = BossController;
    }
})(typeof window !== "undefined" ? window : global);
