(function (global) {
    // 纯逻辑地形状态机：多米诺延迟队列、水域连通块缓存、破冰沉敌、地雷/机关罐/炮台、因果溯源表
    function TileWorld(eventBus) {
        this.bus = eventBus || new EventBus();
        this.cols = CFG.COLS;
        this.rows = CFG.ROWS;
        this.grid = [];
        this.waterRegion = new Int16Array(this.cols * this.rows);
        this.regionCells = {};
        this.regionCooldown = {};

        this.delayQueue = []; // 多米诺延迟爆破队列（杜绝递归爆栈）
        this.chains = {};     // 因果溯源表 chainId -> { playerIdx, cause, kills, tick }
        this.nextChainId = 1;

        this.fireSpreadTimer = 0;
        this.allyBasePos = null;
        this.enemyBasePos = null;
        this.allyBaseHp = 100;
        this.allyBaseMaxHp = 100;
        this.enemyBaseHp = 200;
        this.enemyBaseMaxHp = 200;
        this.subPowerCount = 0;
        this.enemySpawns = [];
        this.dirtyFlow = true;

        this.resetEmpty();
    }

    TileWorld.prototype.resetEmpty = function () {
        this.grid = [];
        this.delayQueue = [];
        this.regionCooldown = {};
        this.allyBasePos = null;
        this.enemyBasePos = null;
        this.subPowerCount = 0;
        for (var r = 0; r < this.rows; r++) {
            this.grid[r] = [];
            for (var c = 0; c < this.cols; c++) {
                this.grid[r][c] = {
                    type: CFG.TILE_TYPE.EMPTY,
                    hp: 0,
                    maxHp: 0,
                    burnTimer: 0,
                    mineArmed: false,
                    mineTimer: 0,
                    turretCd: 0,
                    captureProg: 0
                };
            }
        }
        this.recomputeWaterRegions();
        this.dirtyFlow = true;
    };

    TileWorld.prototype.inBounds = function (c, r) {
        return c >= 0 && c < this.cols && r >= 0 && r < this.rows;
    };

    TileWorld.prototype.getTile = function (c, r) {
        if (!this.inBounds(c, r)) return null;
        return this.grid[r][c];
    };

    TileWorld.prototype.worldToGrid = function (x, y) {
        return { c: Math.floor(x / CFG.TILE), r: Math.floor(y / CFG.TILE) };
    };

    TileWorld.prototype.gridToWorld = function (c, r) {
        return { x: c * CFG.TILE + CFG.TILE / 2, y: r * CFG.TILE + CFG.TILE / 2 };
    };

    TileWorld.prototype.newChain = function (playerIdx, rootCause, tick) {
        var id = this.nextChainId++;
        this.chains[id] = {
            id: id,
            playerIdx: playerIdx !== undefined ? playerIdx : -1,
            cause: rootCause || "env",
            kills: 0,
            tick: tick || 0
        };
        return id;
    };

    TileWorld.prototype.setTile = function (c, r, type, silent) {
        if (!this.inBounds(c, r)) return;
        var cell = this.grid[r][c];
        var oldType = cell.type;
        if (oldType === CFG.TILE_TYPE.SUB_POWER && type !== CFG.TILE_TYPE.SUB_POWER) {
            this.subPowerCount = Math.max(0, this.subPowerCount - 1);
        }

        cell.type = type;
        cell.burnTimer = (type === CFG.TILE_TYPE.FIRE_GRASS) ? 6.0 : 0;
        cell.mineArmed = false;
        cell.mineTimer = 0;
        cell.turretCd = 0.8;
        cell.captureProg = 0;

        var T = CFG.TILE_TYPE;
        if (type === T.BRICK) { cell.hp = 40; cell.maxHp = 40; }
        else if (type === T.STEEL) { cell.hp = 95; cell.maxHp = 95; }
        else if (type === T.BARREL || type === T.CRYO_TANK || type === T.TESLA_BOX) { cell.hp = 16; cell.maxHp = 16; }
        else if (type === T.BRIDGE) { cell.hp = 36; cell.maxHp = 36; }
        else if (type === T.MINE) { cell.hp = 10; cell.maxHp = 10; }
        else if (type === T.TURRET_ENEMY) { cell.hp = 75; cell.maxHp = 75; }
        else if (type === T.TURRET_ALLY) { cell.hp = 90; cell.maxHp = 90; }
        else if (type === T.SUB_POWER) { cell.hp = 90; cell.maxHp = 90; this.subPowerCount++; }
        else if (type === T.CRATE_GOLD) { cell.hp = 24; cell.maxHp = 24; }
        else if (type === T.BASE_ALLY) { cell.hp = this.allyBaseMaxHp; cell.maxHp = this.allyBaseMaxHp; this.allyBasePos = { c: c, r: r }; }
        else if (type === T.BASE_ENEMY) { cell.hp = this.enemyBaseMaxHp; cell.maxHp = this.enemyBaseMaxHp; this.enemyBasePos = { c: c, r: r }; }
        else { cell.hp = 0; cell.maxHp = 0; }

        if (oldType === T.WATER || type === T.WATER || oldType === T.ICE || type === T.ICE) {
            this.recomputeWaterRegions();
        }
        this.dirtyFlow = true;

        if (!silent) {
            this.bus.emit("TILE_CHANGED", { c: c, r: r, type: type, hp: cell.hp, maxHp: cell.maxHp });
        }
    };

    // 水域连通分量缓存（375 格耗时 < 0.04ms）
    TileWorld.prototype.recomputeWaterRegions = function () {
        this.waterRegion.fill(0);
        this.regionCells = {};
        var regId = 0;
        var T = CFG.TILE_TYPE;
        var queueC = [];
        var queueR = [];

        for (var r = 0; r < this.rows; r++) {
            for (var c = 0; c < this.cols; c++) {
                var idx = r * this.cols + c;
                if (this.grid[r][c].type === T.WATER && this.waterRegion[idx] === 0) {
                    regId++;
                    var list = [];
                    this.waterRegion[idx] = regId;
                    queueC.length = 0;
                    queueR.length = 0;
                    queueC.push(c);
                    queueR.push(r);
                    var head = 0;
                    while (head < queueC.length) {
                        var cc0 = queueC[head];
                        var rr0 = queueR[head];
                        head++;
                        list.push({ c: cc0, r: rr0 });
                        var dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
                        for (var d = 0; d < 4; d++) {
                            var nc = cc0 + dirs[d][0];
                            var nr = rr0 + dirs[d][1];
                            if (this.inBounds(nc, nr)) {
                                var nIdx = nr * this.cols + nc;
                                if (this.grid[nr][nc].type === T.WATER && this.waterRegion[nIdx] === 0) {
                                    this.waterRegion[nIdx] = regId;
                                    queueC.push(nc);
                                    queueR.push(nr);
                                }
                            }
                        }
                    }
                    this.regionCells[regId] = list;
                }
            }
        }
    };

    TileWorld.prototype.isSolidForTank = function (c, r, canHoverWater) {
        if (!this.inBounds(c, r)) return true;
        var t = this.grid[r][c].type;
        var T = CFG.TILE_TYPE;
        if (t === T.BRICK || t === T.STEEL || t === T.BARREL || t === T.CRYO_TANK || t === T.TESLA_BOX ||
            t === T.BASE_ALLY || t === T.BASE_ENEMY || t === T.TURRET_ENEMY || t === T.TURRET_NEUTRAL ||
            t === T.TURRET_ALLY || t === T.SUB_POWER || t === T.CRATE_GOLD) {
            return true;
        }
        if (t === T.WATER && !canHoverWater) return true;
        return false;
    };

    TileWorld.prototype.isEnemyBaseShielded = function () {
        return this.subPowerCount > 0;
    };

    // 机甲直接碾碎挡路地形
    TileWorld.prototype.crushTileByMech = function (c, r, tank, sim) {
        var cell = this.getTile(c, r);
        if (!cell) return;
        var T = CFG.TILE_TYPE;
        var pos = this.gridToWorld(c, r);
        if (cell.type === T.BARREL || cell.type === T.CRYO_TANK || cell.type === T.TESLA_BOX || cell.type === T.MINE) {
            this.triggerDevice(c, r, tank.playerIndex, null, sim);
            return;
        }
        if (cell.type === T.CRATE_GOLD) {
            this.openGoldCrate(c, r, tank, sim);
            return;
        }
        var wasSteel = cell.type === T.STEEL;
        this.setTile(c, r, T.EMPTY);
        this.bus.emit("FX", { kind: "particles", x: pos.x, y: pos.y, color: wasSteel ? "#e9ecef" : "#b84a27", count: 10 });
        this.bus.emit("SFX", { name: "brickHit" });
        this.bus.emit("TILE_BROKEN", { type: wasSteel ? "steel" : "brick", playerIdx: tank.playerIndex });
    };

    // 炮弹/激光命中地形的核心交互矩阵
    TileWorld.prototype.hitTile = function (c, r, opts, sim) {
        if (!this.inBounds(c, r)) return { blocked: true };
        var cell = this.grid[r][c];
        var T = CFG.TILE_TYPE;
        var pos = this.gridToWorld(c, r);
        var pIdx = (opts.owner && opts.owner.isPlayer) ? opts.owner.playerIndex : -1;

        // 1. 水面互动
        if (cell.type === T.WATER) {
            if (opts.isFrost) {
                this.setTile(c, r, T.ICE);
                this.bus.emit("SFX", { name: "freeze" });
                this.bus.emit("FX", { kind: "particles", x: pos.x, y: pos.y, color: "#caf0f8", count: 10 });
                this.bus.emit("FX", { kind: "text", x: pos.x, y: pos.y + 10, text: "冰桥冻结!", color: "#90e0ef" });
                return { blocked: true };
            }
            if (opts.isTesla) {
                var cid = opts.chainId || this.newChain(pIdx, "water_shock", sim.tick);
                this.electrifyWater(c, r, opts.damage || 28, opts.owner, cid, sim);
                return { blocked: true };
            }
            return { blocked: false };
        }

        // 2. 冰桥遇火/爆炸 ➔ 融化还原为水面并触发破冰沉敌！
        if (cell.type === T.ICE) {
            if (opts.isFire || opts.isExplosion) {
                var drownChain = opts.chainId || this.newChain(pIdx, "ice_drown", sim.tick);
                this.meltIceTile(c, r, opts.owner, drownChain, sim);
                return { blocked: false };
            }
            return { blocked: false };
        }

        // 3. 草丛遇火 ➔ 燃烧蔓延
        if (cell.type === T.GRASS) {
            if (opts.isFire) {
                this.setTile(c, r, T.FIRE_GRASS);
                this.bus.emit("FX", { kind: "particles", x: pos.x, y: pos.y, color: "#ff7b00", count: 8 });
            }
            return { blocked: false };
        }

        // 4. 可破坏木桥：遇爆炸或炮火可炸断，变回水面！
        if (cell.type === T.BRIDGE) {
            if (opts.isExplosion || opts.isFire || opts.damage >= 24) {
                cell.hp -= (opts.damage || 20);
                if (cell.hp <= 0) {
                    this.setTile(c, r, T.WATER);
                    this.bus.emit("SFX", { name: "explosion", big: false });
                    this.bus.emit("FX", { kind: "particles", x: pos.x, y: pos.y, color: "#a47148", count: 14 });
                    this.bus.emit("FX", { kind: "text", x: pos.x, y: pos.y + 10, text: "木桥炸断!", color: "#f4a261" });
                    sim.checkDrownAtCell(c, r, opts.owner, opts.chainId || this.newChain(pIdx, "bridge_drown", sim.tick));
                }
            }
            return { blocked: false };
        }

        // 5. 地雷被炮火远程点爆
        if (cell.type === T.MINE) {
            this.triggerDevice(c, r, pIdx, opts.chainId, sim);
            return { blocked: true };
        }

        // 6. 空地、传送带、燃烧草丛不阻挡炮弹
        if (cell.type === T.EMPTY || cell.type === T.FIRE_GRASS || CFG.isConveyor(cell.type)) {
            return { blocked: false };
        }

        // 7. 三种环境机关罐（油桶 / 液氮罐 / 高压电箱）
        if (cell.type === T.BARREL || cell.type === T.CRYO_TANK || cell.type === T.TESLA_BOX) {
            this.triggerDevice(c, r, pIdx, opts.chainId, sim);
            return { blocked: true };
        }

        // 8. 黄金武器补给箱
        if (cell.type === T.CRATE_GOLD) {
            if (!opts.isEnemy) {
                cell.hp -= (opts.damage || 25);
                if (cell.hp <= 0) {
                    this.openGoldCrate(c, r, opts.owner, sim);
                }
            }
            return { blocked: true };
        }

        // 9. 砖墙
        if (cell.type === T.BRICK) {
            cell.hp -= (opts.damage || 25);
            this.bus.emit("SFX", { name: "brickHit" });
            this.bus.emit("FX", { kind: "particles", x: pos.x, y: pos.y, color: "#d96b38", count: 6 });
            if (cell.hp <= 0) {
                this.setTile(c, r, T.EMPTY);
                this.bus.emit("FX", { kind: "particles", x: pos.x, y: pos.y, color: "#b84a27", count: 12 });
                this.bus.emit("TILE_BROKEN", { type: "brick", playerIdx: pIdx });
                if (opts.owner && opts.owner.isPlayer) opts.owner.addEnergy(4);
                if (sim.mapRng.chance(0.14)) {
                    sim.spawnDrop(pos.x, pos.y, sim.mapRng.chance(0.45) ? "heal" : "energy");
                }
            } else {
                this.bus.emit("TILE_CHANGED", { c: c, r: r, type: cell.type, hp: cell.hp, maxHp: cell.maxHp });
            }
            return { blocked: true };
        }

        // 10. 钢墙
        if (cell.type === T.STEEL) {
            if (opts.breakSteel) {
                cell.hp -= (opts.damage || 35) * 1.25;
                this.bus.emit("SFX", { name: "brickHit" });
                this.bus.emit("FX", { kind: "particles", x: pos.x, y: pos.y, color: "#e9ecef", count: 8 });
                if (cell.hp <= 0) {
                    this.setTile(c, r, T.EMPTY);
                    this.bus.emit("FX", { kind: "particles", x: pos.x, y: pos.y, color: "#ced4da", count: 14 });
                    this.bus.emit("FX", { kind: "text", x: pos.x, y: pos.y + 8, text: "钢墙击碎!", color: "#ffd166" });
                    this.bus.emit("TILE_BROKEN", { type: "steel", playerIdx: pIdx });
                    if (sim.mapRng.chance(0.45)) sim.spawnDrop(pos.x, pos.y, "energy");
                }
            } else {
                this.bus.emit("SFX", { name: "steelHit" });
                this.bus.emit("FX", { kind: "particles", x: pos.x, y: pos.y, color: "#ffffff", count: 5 });
            }
            return { blocked: true, isSteel: true };
        }

        // 11. 敌方自动哨戒炮 / 副电站
        if (cell.type === T.TURRET_ENEMY || cell.type === T.SUB_POWER) {
            if (!opts.isEnemy) {
                cell.hp -= (opts.damage || 25);
                this.bus.emit("SFX", { name: "brickHit" });
                this.bus.emit("FX", { kind: "particles", x: pos.x, y: pos.y, color: "#ff4d6d", count: 7 });
                if (cell.hp <= 0) {
                    var wasSub = cell.type === T.SUB_POWER;
                    this.setTile(c, r, T.EMPTY);
                    this.bus.emit("SFX", { name: "explosion", big: true });
                    this.bus.emit("FX", { kind: "crater", x: pos.x, y: pos.y, r: 16 });
                    this.bus.emit("FX", { kind: "ring", x: pos.x, y: pos.y, r: 44, color: "#ff4d6d" });
                    this.bus.emit("FX", { kind: "text", x: pos.x, y: pos.y + 12, text: wasSub ? (this.subPowerCount === 0 ? "护盾已解除!" : "副电站摧毁!") : "哨戒炮摧毁!", color: "#ffd166" });
                    sim.score += wasSub ? 300 : 180;
                    sim.scrap = (sim.scrap || 0) + (wasSub ? 30 : 18);
                    sim.spawnDrop(pos.x, pos.y, "energy");
                }
            }
            return { blocked: true };
        }

        // 12. 友方炮台受敌攻击
        if (cell.type === T.TURRET_ALLY) {
            if (opts.isEnemy) {
                cell.hp -= (opts.damage || 18);
                if (cell.hp <= 0) {
                    this.setTile(c, r, T.EMPTY);
                    this.bus.emit("SFX", { name: "explosion", big: false });
                    this.bus.emit("FX", { kind: "particles", x: pos.x, y: pos.y, color: "#4cc9f0", count: 14 });
                }
            }
            return { blocked: true };
        }

        if (cell.type === T.TURRET_NEUTRAL) {
            return { blocked: true };
        }

        // 13. 己方老鹰基地
        if (cell.type === T.BASE_ALLY) {
            if (opts.isEnemy) {
                this.allyBaseHp = Math.max(0, this.allyBaseHp - (opts.damage || 18));
                this.bus.emit("SFX", { name: "explosion", big: false });
                this.bus.emit("FX", { kind: "shake", power: 7 });
                this.bus.emit("FX", { kind: "particles", x: pos.x, y: pos.y, color: "#ffd166", count: 12 });
                this.bus.emit("FX", { kind: "text", x: pos.x, y: pos.y + 14, text: "基地受击!", color: "#ff4d6d" });
                if (this.allyBaseHp <= 0) {
                    this.setTile(c, r, T.EMPTY);
                    this.bus.emit("SFX", { name: "explosion", big: true });
                    sim.onDefeat("己方老鹰基地被摧毁！");
                }
            }
            return { blocked: true };
        }

        // 14. 敌方指挥部核心（有副电站时处于护盾保护！）
        if (cell.type === T.BASE_ENEMY) {
            if (!opts.isEnemy) {
                if (this.isEnemyBaseShielded()) {
                    this.bus.emit("SFX", { name: "steelHit" });
                    this.bus.emit("FX", { kind: "particles", x: pos.x, y: pos.y, color: "#4cc9f0", count: 6 });
                    this.bus.emit("FX", { kind: "text", x: pos.x, y: pos.y + 14, text: "护盾保护!先毁副电站", color: "#4cc9f0" });
                    return { blocked: true, isSteel: true };
                }
                this.enemyBaseHp = Math.max(0, this.enemyBaseHp - (opts.damage || 25));
                this.bus.emit("SFX", { name: "brickHit" });
                this.bus.emit("FX", { kind: "shake", power: 4 });
                this.bus.emit("FX", { kind: "particles", x: pos.x, y: pos.y, color: "#ff4d6d", count: 10 });
                if (this.enemyBaseHp <= 0) {
                    this.setTile(c, r, T.EMPTY);
                    this.bus.emit("SFX", { name: "explosion", big: true });
                    this.bus.emit("FX", { kind: "shake", power: 13 });
                    this.bus.emit("FX", { kind: "crater", x: pos.x, y: pos.y, r: 22 });
                    this.bus.emit("FX", { kind: "text", x: pos.x, y: pos.y, text: "敌方核心摧毁!", color: "#ffd166" });
                    sim.onStageVictory();
                }
            }
            return { blocked: true };
        }

        return { blocked: false };
    };

    TileWorld.prototype.openGoldCrate = function (c, r, owner, sim) {
        var pos = this.gridToWorld(c, r);
        this.setTile(c, r, CFG.TILE_TYPE.EMPTY);
        this.bus.emit("SFX", { name: "pickup" });
        this.bus.emit("FX", { kind: "particles", x: pos.x, y: pos.y, color: "#ffd166", count: 22 });
        this.bus.emit("FX", { kind: "ring", x: pos.x, y: pos.y, r: 46, color: "#ffd166" });
        this.bus.emit("FX", { kind: "text", x: pos.x, y: pos.y + 14, text: "黄金武器核心掉落!", color: "#ffd166" });
        sim.score += 250;
        sim.scrap = (sim.scrap || 0) + 25;
        sim.spawnDrop(pos.x, pos.y, "weapon_core");
        for (var i = 0; i < sim.players.length; i++) {
            var p = sim.players[i];
            if (p.alive && !p.downed) {
                p.hp = Math.min(p.maxHp, p.hp + 20);
                p.addEnergy(30);
            }
        }
    };

    // 统一引爆机关罐与地雷（立即置空 + 多米诺 0.07s 延迟连锁，0 递归爆栈！）
    TileWorld.prototype.triggerDevice = function (c, r, playerIdx, chainId, sim) {
        if (!this.inBounds(c, r)) return;
        var cell = this.grid[r][c];
        var type = cell.type;
        var T = CFG.TILE_TYPE;
        if (type !== T.BARREL && type !== T.CRYO_TANK && type !== T.TESLA_BOX && type !== T.MINE) return;

        // 立刻置空防止死循环！
        this.setTile(c, r, T.EMPTY);
        var pos = this.gridToWorld(c, r);
        var cause = type === T.MINE ? "mine" : (type === T.CRYO_TANK ? "cryo" : (type === T.TESLA_BOX ? "tesla_box" : "barrel"));
        var cid = chainId || this.newChain(playerIdx, cause, sim.tick);
        var owner = (playerIdx >= 0 && sim.players[playerIdx]) ? sim.players[playerIdx] : null;

        if (type === T.BARREL || type === T.MINE) {
            var isBarrel = type === T.BARREL;
            this.bus.emit("SFX", { name: "explosion", big: isBarrel });
            this.bus.emit("FX", { kind: "shake", power: isBarrel ? 10 : 8 });
            this.bus.emit("FX", { kind: "crater", x: pos.x, y: pos.y, r: isBarrel ? 18 : 14 });
            this.bus.emit("FX", { kind: "ring", x: pos.x, y: pos.y, r: isBarrel ? 76 : 62, color: isBarrel ? "#ff7b00" : "#ff4d6d" });
            this.bus.emit("FX", { kind: "particles", x: pos.x, y: pos.y, color: "#ffba08", count: isBarrel ? 22 : 16 });
            this.bus.emit("FX", { kind: "text", x: pos.x, y: pos.y + 12, text: isBarrel ? "BOOM!" : "地雷引爆!", color: "#ffba08" });

            sim.damageEnemiesInRadius(pos.x, pos.y, isBarrel ? 84 : 68, isBarrel ? 76 : 64, owner, { cause: cause, chainId: cid, breakBossArmor: true });
            // 地雷若由玩家踩爆，也会炸伤玩家（红闪 0.5s 躲避机制）
            if (!isBarrel) {
                sim.damagePlayersInRadius(pos.x, pos.y, 48, 22);
            }

            // 3x3 影响周围砖墙/木桥/草丛/冰桥，其它机关推入 0.07s 多米诺队列
            for (var dr = -1; dr <= 1; dr++) {
                for (var dc = -1; dc <= 1; dc++) {
                    if (dr === 0 && dc === 0) continue;
                    var nc = c + dc, nr = r + dr;
                    if (!this.inBounds(nc, nr)) continue;
                    var nt = this.grid[nr][nc].type;
                    if (nt === T.BARREL || nt === T.CRYO_TANK || nt === T.TESLA_BOX || nt === T.MINE) {
                        this.enqueueDelay(0.07, nc, nr, playerIdx, cid);
                    } else if (nt === T.BRICK) {
                        this.setTile(nc, nr, T.EMPTY);
                        var bp = this.gridToWorld(nc, nr);
                        this.bus.emit("FX", { kind: "particles", x: bp.x, y: bp.y, color: "#b84a27", count: 6 });
                        this.bus.emit("TILE_BROKEN", { type: "brick", playerIdx: playerIdx });
                    } else if (nt === T.GRASS) {
                        this.setTile(nc, nr, T.FIRE_GRASS);
                    } else if (nt === T.ICE) {
                        this.meltIceTile(nc, nr, owner, cid, sim);
                    } else if (nt === T.BRIDGE) {
                        this.setTile(nc, nr, T.WATER);
                        sim.checkDrownAtCell(nc, nr, owner, cid);
                    }
                }
            }
        } else if (type === T.CRYO_TANK) {
            this.bus.emit("SFX", { name: "freeze" });
            this.bus.emit("FX", { kind: "shake", power: 6 });
            this.bus.emit("FX", { kind: "ring", x: pos.x, y: pos.y, r: 86, color: "#90e0ef" });
            this.bus.emit("FX", { kind: "particles", x: pos.x, y: pos.y, color: "#caf0f8", count: 22 });
            this.bus.emit("FX", { kind: "text", x: pos.x, y: pos.y + 12, text: "液氮急冻!", color: "#90e0ef" });
            sim.damageEnemiesInRadius(pos.x, pos.y, 92, 34, owner, { slow: 4.0, stun: 1.5, cause: "cryo", chainId: cid });

            // 将 5x5 内邻近水面直接冻成冰桥！
            for (var dr2 = -2; dr2 <= 2; dr2++) {
                for (var dc2 = -2; dc2 <= 2; dc2++) {
                    var nc2 = c + dc2, nr2 = r + dr2;
                    if (!this.inBounds(nc2, nr2)) continue;
                    var nt2 = this.grid[nr2][nc2].type;
                    if (nt2 === T.WATER) {
                        this.setTile(nc2, nr2, T.ICE);
                    } else if (nt2 === T.FIRE_GRASS) {
                        this.setTile(nc2, nr2, T.EMPTY);
                    } else if ((Math.abs(dr2) <= 1 && Math.abs(dc2) <= 1) && (nt2 === T.CRYO_TANK)) {
                        this.enqueueDelay(0.07, nc2, nr2, playerIdx, cid);
                    }
                }
            }
        } else if (type === T.TESLA_BOX) {
            this.bus.emit("SFX", { name: "shock" });
            this.bus.emit("FX", { kind: "shake", power: 7 });
            this.bus.emit("FX", { kind: "ring", x: pos.x, y: pos.y, r: 90, color: "#72efdd" });
            this.bus.emit("FX", { kind: "particles", x: pos.x, y: pos.y, color: "#72efdd", count: 22 });
            this.bus.emit("FX", { kind: "text", x: pos.x, y: pos.y + 12, text: "高压脉冲!", color: "#72efdd" });
            sim.damageEnemiesInRadius(pos.x, pos.y, 96, 46, owner, { stun: 2.0, cause: "tesla_box", chainId: cid });

            // 若周围 2 格内有水面，立刻触发全连通水域导电！
            for (var dr3 = -2; dr3 <= 2; dr3++) {
                for (var dc3 = -2; dc3 <= 2; dc3++) {
                    var nc3 = c + dc3, nr3 = r + dr3;
                    if (!this.inBounds(nc3, nr3)) continue;
                    var nt3 = this.grid[nr3][nc3].type;
                    if (nt3 === T.WATER) {
                        this.electrifyWater(nc3, nr3, 42, owner, cid, sim);
                    } else if ((Math.abs(dr3) <= 1 && Math.abs(dc3) <= 1) && (nt3 === T.BARREL || nt3 === T.TESLA_BOX)) {
                        this.enqueueDelay(0.07, nc3, nr3, playerIdx, cid);
                    }
                }
            }
        }
    };

    TileWorld.prototype.enqueueDelay = function (delay, c, r, playerIdx, chainId) {
        this.delayQueue.push({ timer: delay, c: c, r: r, playerIdx: playerIdx, chainId: chainId });
    };

    TileWorld.prototype.meltIceTile = function (c, r, owner, chainId, sim) {
        if (!this.inBounds(c, r) || this.grid[r][c].type !== CFG.TILE_TYPE.ICE) return;
        this.setTile(c, r, CFG.TILE_TYPE.WATER);
        var pos = this.gridToWorld(c, r);
        this.bus.emit("FX", { kind: "particles", x: pos.x, y: pos.y, color: "#48cae4", count: 10 });
        sim.checkDrownAtCell(c, r, owner, chainId);
    };

    // 查连通块缓存触发全水域导电（带 0.35s Region 防抖冷却）
    TileWorld.prototype.electrifyWater = function (c, r, damage, owner, chainId, sim) {
        if (!this.inBounds(c, r)) return;
        var regId = this.waterRegion[r * this.cols + c];
        if (!regId) return;
        if (this.regionCooldown[regId] && this.regionCooldown[regId] > 0) return;
        this.regionCooldown[regId] = 0.35;

        var cells = this.regionCells[regId] || [];
        var center = this.gridToWorld(c, r);
        this.bus.emit("SFX", { name: "shock" });
        this.bus.emit("FX", { kind: "text", x: center.x, y: center.y + 12, text: "全水域导电!", color: "#72efdd" });

        for (var i = 0; i < cells.length; i++) {
            var wp = this.gridToWorld(cells[i].c, cells[i].r);
            this.bus.emit("FX", { kind: "particles", x: wp.x, y: wp.y, color: "#72efdd", count: 4 });
            sim.damageEnemiesInRadius(wp.x, wp.y, 48, damage * 1.45, owner, { stun: 1.6, cause: "water_shock", chainId: chainId });
        }
    };

    TileWorld.prototype.update = function (dt, sim) {
        // 1. 水域防抖冷却递减
        for (var rid in this.regionCooldown) {
            if (this.regionCooldown[rid] > 0) this.regionCooldown[rid] -= dt;
        }

        // 2. 处理多米诺延迟爆破队列
        for (var q = this.delayQueue.length - 1; q >= 0; q--) {
            var item = this.delayQueue[q];
            item.timer -= dt;
            if (item.timer <= 0) {
                this.delayQueue.splice(q, 1);
                this.triggerDevice(item.c, item.r, item.playerIdx, item.chainId, sim);
            }
        }

        // 3. 草丛燃烧蔓延、地雷 0.5s 倒计时、地图自动炮台索敌与中立炮台占领
        this.fireSpreadTimer += dt;
        var spreadNow = false;
        if (this.fireSpreadTimer >= 0.85) {
            this.fireSpreadTimer = 0;
            spreadNow = true;
        }

        var T = CFG.TILE_TYPE;
        var toIgnite = [];

        for (var r = 0; r < this.rows; r++) {
            for (var c = 0; c < this.cols; c++) {
                var cell = this.grid[r][c];
                if (cell.type === T.FIRE_GRASS) {
                    cell.burnTimer -= dt;
                    if (spreadNow) {
                        var posF = this.gridToWorld(c, r);
                        sim.damageEnemiesInRadius(posF.x, posF.y, 26, 12, null, { cause: "fire_grass" });
                        var dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
                        for (var d = 0; d < 4; d++) {
                            var nc = c + dirs[d][0], nr = r + dirs[d][1];
                            if (this.inBounds(nc, nr) && this.grid[nr][nc].type === T.GRASS && sim.mapRng.chance(0.45)) {
                                toIgnite.push({ c: nc, r: nr });
                            }
                        }
                    }
                    if (cell.burnTimer <= 0) {
                        this.setTile(c, r, T.EMPTY);
                    }
                } else if (cell.type === T.MINE && cell.mineArmed) {
                    cell.mineTimer -= dt;
                    if (cell.mineTimer <= 0) {
                        this.triggerDevice(c, r, -1, null, sim);
                    }
                } else if (cell.type === T.TURRET_ENEMY || cell.type === T.TURRET_ALLY) {
                    cell.turretCd -= dt;
                    if (cell.turretCd <= 0) {
                        var isAlly = cell.type === T.TURRET_ALLY;
                        var tPos = this.gridToWorld(c, r);
                        var target = isAlly ? sim.findNearestEnemy(tPos.x, tPos.y, 260) : sim.findNearestPlayer(tPos.x, tPos.y, 240);
                        if (target) {
                            cell.turretCd = isAlly ? 1.15 : 1.75;
                            var ang = Math.atan2(target.y - tPos.y, target.x - tPos.x);
                            var spd = isAlly ? 340 : 250;
                            sim.spawnBullet({
                                x: tPos.x + Math.cos(ang) * 16,
                                y: tPos.y + Math.sin(ang) * 16,
                                vx: Math.cos(ang) * spd,
                                vy: Math.sin(ang) * spd,
                                damage: isAlly ? 24 : 15,
                                range: 320,
                                isEnemy: !isAlly,
                                cause: isAlly ? "turret" : "enemy_turret",
                                owner: null,
                                color: isAlly ? "#4cc9f0" : "#ff4d6d",
                                size: 6
                            });
                            this.bus.emit("SFX", { name: "shoot", weaponId: "cannon" });
                        } else {
                            cell.turretCd = 0.25;
                        }
                    }
                } else if (cell.type === T.TURRET_NEUTRAL) {
                    var nPos = this.gridToWorld(c, r);
                    var capturing = false;
                    for (var p = 0; p < sim.players.length; p++) {
                        var pl = sim.players[p];
                        if (pl.alive && !pl.downed && Math.hypot(pl.x - nPos.x, pl.y - nPos.y) <= 52) {
                            capturing = true;
                            break;
                        }
                    }
                    if (capturing) {
                        cell.captureProg += dt;
                        if (cell.captureProg >= 1.6) {
                            this.setTile(c, r, T.TURRET_ALLY);
                            this.bus.emit("SFX", { name: "pickup" });
                            this.bus.emit("FX", { kind: "ring", x: nPos.x, y: nPos.y, r: 38, color: "#4cc9f0" });
                            this.bus.emit("FX", { kind: "text", x: nPos.x, y: nPos.y + 16, text: "炮台已收编!", color: "#4cc9f0" });
                        }
                    } else if (cell.captureProg > 0) {
                        cell.captureProg = Math.max(0, cell.captureProg - dt * 0.5);
                    }
                }
            }
        }

        for (var i = 0; i < toIgnite.length; i++) {
            this.setTile(toIgnite[i].c, toIgnite[i].r, T.FIRE_GRASS);
        }
    };

    global.TileWorld = TileWorld;
    if (typeof module !== "undefined" && module.exports) {
        module.exports = TileWorld;
    }
})(typeof window !== "undefined" ? window : global);
