(function (global) {
    // 4 阶段反死锁地图生成管道（锚点锁定 -> 主干预雕 -> 带水域约束与防环检测的机关投放 -> BFS 验图器）
    var MapGenerator = {};

    MapGenerator.generate = function (world, stageCfg, rng) {
        var T = CFG.TILE_TYPE;
        var mode = stageCfg.mode;
        var quotas = stageCfg.quotas || {};

        world.resetEmpty();
        world.allyBaseMaxHp = 110 + stageCfg.stage * 18;
        world.allyBaseHp = world.allyBaseMaxHp;
        world.enemyBaseMaxHp = 180 + stageCfg.stage * 50;
        world.enemyBaseHp = world.enemyBaseMaxHp;

        world.enemySpawns = [
            { c: 2, r: 13 },
            { c: 12, r: 13 },
            { c: 22, r: 13 }
        ];

        // 锚点保护集合（不可被随机砖墙/机关覆盖）
        var locked = {};
        function lock(c, r) { locked[c + "," + r] = true; }
        function isLocked(c, r) { return !!locked[c + "," + r]; }

        function setSym(c, r, type) {
            if (!isLocked(c, r)) world.setTile(c, r, type, true);
            var mc = CFG.COLS - 1 - c;
            if (!isLocked(mc, r)) world.setTile(mc, r, type, true);
        }

        // ====== 阶段 1：锁定核心锚点 ======
        var playerSpawns = [{ c: 9, r: 1 }, { c: 15, r: 1 }];
        var safeSpots = [
            { c: 8, r: 1 }, { c: 9, r: 1 }, { c: 10, r: 1 }, { c: 9, r: 2 },
            { c: 14, r: 1 }, { c: 15, r: 1 }, { c: 16, r: 1 }, { c: 15, r: 2 },
            { c: 2, r: 13 }, { c: 2, r: 12 }, { c: 3, r: 13 },
            { c: 12, r: 13 }, { c: 12, r: 12 },
            { c: 22, r: 13 }, { c: 22, r: 12 }, { c: 21, r: 13 }
        ];
        for (var s = 0; s < safeSpots.length; s++) {
            lock(safeSpots[s].c, safeSpots[s].r);
        }

        var requiredTargets = [];

        if (mode === CFG.LEVEL_MODE.DEFEND) {
            world.setTile(12, 1, T.BASE_ALLY, true);
            lock(12, 1);
            var wallRing = [[11, 0], [12, 0], [13, 0], [11, 1], [13, 1], [11, 2], [12, 2], [13, 2]];
            for (var w = 0; w < wallRing.length; w++) {
                world.setTile(wallRing[w][0], wallRing[w][1], T.BRICK, true);
                lock(wallRing[w][0], wallRing[w][1]);
            }
            lock(12, 3);
            requiredTargets.push({ c: 2, r: 13 }, { c: 12, r: 13 }, { c: 22, r: 13 });
        } else if (mode === CFG.LEVEL_MODE.ASSAULT) {
            world.setTile(12, 13, T.BASE_ENEMY, true);
            lock(12, 13);
            var coreWalls = [[11, 13], [13, 13], [11, 12], [12, 12], [13, 12]];
            for (var cw = 0; cw < coreWalls.length; cw++) {
                world.setTile(coreWalls[cw][0], coreWalls[cw][1], T.BRICK, true);
                lock(coreWalls[cw][0], coreWalls[cw][1]);
            }
            world.setTile(10, 12, T.STEEL, true); lock(10, 12);
            world.setTile(14, 12, T.STEEL, true); lock(14, 12);
            world.enemySpawns = [{ c: 2, r: 13 }, { c: 7, r: 13 }, { c: 17, r: 13 }, { c: 22, r: 13 }];
            lock(7, 13); lock(7, 12); lock(17, 13); lock(17, 12);
            requiredTargets.push({ c: 12, r: 13 });

            // 第 4 关等带副电站护盾
            if (stageCfg.subPowers >= 2) {
                world.setTile(4, 10, T.SUB_POWER, true); lock(4, 10);
                world.setTile(20, 10, T.SUB_POWER, true); lock(20, 10);
                requiredTargets.push({ c: 4, r: 10 }, { c: 20, r: 10 });
            }
        } else if (mode === CFG.LEVEL_MODE.BOSS) {
            for (var br = 10; br <= 13; br++) {
                for (var bc = 9; bc <= 15; bc++) {
                    lock(bc, br);
                }
            }
            requiredTargets.push({ c: 12, r: 11 }, { c: 2, r: 13 }, { c: 22, r: 13 });
        }

        // ====== 阶段 2：主干河道（带可破坏木桥）+ 随机掩体骨架 ======
        var waterCells = [];
        var waterRow = rng.int(6, 8);
        if (mode === CFG.LEVEL_MODE.BOSS) {
            // Boss 竞技场两侧战略水域 + 掩体
            for (var bwc = 2; bwc <= 4; bwc++) {
                setSym(bwc, 7, T.WATER);
                waterCells.push({ c: bwc, r: 7 }, { c: CFG.COLS - 1 - bwc, r: 7 });
            }
            setSym(5, 7, T.BRIDGE);
            for (var m = 4; m <= 7; m++) {
                setSym(m, 4, T.BRICK);
                setSym(m, 9, T.BRICK);
            }
            setSym(7, 5, T.STEEL);
            setSym(7, 8, T.STEEL);
            setSym(9, 5, T.GRASS);
            setSym(10, 5, T.GRASS);
        } else {
            var style = rng.int(0, 2);
            if (style === 0) {
                // 横向双河段 + 两座可破坏木桥
                for (var wc = 3; wc <= 9; wc++) {
                    if (wc === 6) {
                        setSym(wc, waterRow, T.BRIDGE);
                    } else {
                        setSym(wc, waterRow, T.WATER);
                        waterCells.push({ c: wc, r: waterRow }, { c: CFG.COLS - 1 - wc, r: waterRow });
                    }
                }
            } else if (style === 1) {
                // 纵向双湖泊 + 中腰木桥
                for (var wr = 5; wr <= 9; wr++) {
                    if (wr === 7) {
                        setSym(6, wr, T.BRIDGE);
                        setSym(7, wr, T.BRIDGE);
                    } else {
                        setSym(6, wr, T.WATER);
                        setSym(7, wr, T.WATER);
                        waterCells.push({ c: 6, r: wr }, { c: 7, r: wr }, { c: CFG.COLS - 7, r: wr }, { c: CFG.COLS - 8, r: wr });
                    }
                }
            } else {
                // 中央大水池 + 两侧桥道
                for (var wc2 = 8; wc2 <= 12; wc2++) {
                    if (wc2 === 9) {
                        setSym(wc2, 7, T.BRIDGE);
                    } else {
                        setSym(wc2, 7, T.WATER);
                        waterCells.push({ c: wc2, r: 7 });
                        if (wc2 !== 12) waterCells.push({ c: CFG.COLS - 1 - wc2, r: 7 });
                    }
                }
            }

            // 铺设对称随机砖墙、钢墙、草丛（保持 c=5, 10, 12 主通道稀疏防卡死）
            for (var r = 3; r <= 11; r++) {
                for (var c = 2; c <= 12; c++) {
                    if (isLocked(c, r) || world.getTile(c, r).type !== T.EMPTY) continue;
                    if (c === 5 || c === 10 || (c === 12 && r >= 4 && r <= 10 && r !== 7)) continue;
                    var roll = rng.next();
                    if (roll < 0.22) setSym(c, r, T.BRICK);
                    else if (roll < 0.26 && r >= 5 && r <= 10) setSym(c, r, T.STEEL);
                    else if (roll < 0.35) setSym(c, r, T.GRASS);
                }
            }
        }

        // ====== 阶段 3：带邻域约束 & 防环检测的战术机关配额投放 ======
        // 3.1 水域旁强制保底配对：至少 1 个液氮罐 + 1 个高压电箱紧邻水面！
        var waterNeighbors = [];
        var seenWN = {};
        var dirs4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
        for (var wi = 0; wi < waterCells.length; wi++) {
            for (var d = 0; d < 4; d++) {
                var nc = waterCells[wi].c + dirs4[d][0];
                var nr = waterCells[wi].r + dirs4[d][1];
                var key = nc + "," + nr;
                if (world.inBounds(nc, nr) && !seenWN[key] && !isLocked(nc, nr)) {
                    var ct = world.getTile(nc, nr).type;
                    if (ct === T.EMPTY || ct === T.BRICK || ct === T.GRASS) {
                        seenWN[key] = true;
                        waterNeighbors.push({ c: nc, r: nr });
                    }
                }
            }
        }

        function pickFreeCells(minR, maxR) {
            var res = [];
            for (var rr = minR; rr <= maxR; rr++) {
                for (var cc = 2; cc <= CFG.COLS - 3; cc++) {
                    if (!isLocked(cc, rr) && world.getTile(cc, rr).type === T.EMPTY) {
                        res.push({ c: cc, r: rr });
                    }
                }
            }
            return res;
        }

        function placeFromPool(pool, type, count) {
            var placed = 0;
            var attempts = 0;
            while (placed < count && pool.length > 0 && attempts < 120) {
                attempts++;
                var idx = rng.int(0, pool.length - 1);
                var pt = pool.splice(idx, 1)[0];
                if (isLocked(pt.c, pt.r)) continue;
                world.setTile(pt.c, pt.r, type, true);
                lock(pt.c, pt.r);
                placed++;
            }
            return placed;
        }

        var cryoNeed = quotas.cryo || 2;
        var teslaNeed = quotas.tesla || 2;
        if (waterNeighbors.length >= 2) {
            cryoNeed -= placeFromPool(waterNeighbors, T.CRYO_TANK, 1);
            teslaNeed -= placeFromPool(waterNeighbors, T.TESLA_BOX, 1);
        }
        var midPool = pickFreeCells(3, 11);
        if (cryoNeed > 0) placeFromPool(midPool, T.CRYO_TANK, cryoNeed);
        if (teslaNeed > 0) placeFromPool(midPool, T.TESLA_BOX, teslaNeed);

        // 3.2 投放红色油桶、地雷区、敌/中立炮台、黄金箱
        placeFromPool(midPool, T.BARREL, quotas.barrels || 5);
        placeFromPool(midPool, T.MINE, quotas.mines || 4);
        placeFromPool(pickFreeCells(8, 12), T.TURRET_ENEMY, quotas.turretsEnemy || 0);
        placeFromPool(pickFreeCells(3, 6), T.TURRET_NEUTRAL, quotas.turretsNeutral || 1);
        placeFromPool(pickFreeCells(6, 11), T.CRATE_GOLD, quotas.goldCrates || 1);

        // 3.3 投放防死循环传送带段（长 2~3 格，出口必须非钢墙/边界且绝不形成闭环！）
        var convCount = quotas.conveyors || 2;
        var convPlaced = 0;
        for (var ca = 0; ca < 80 && convPlaced < convCount; ca++) {
            var dir = rng.int(0, 3);
            var vec = CFG.DIR_VEC[dir];
            var len = rng.int(2, 3);
            var sc = rng.int(3, CFG.COLS - 4);
            var sr = rng.int(3, 11);
            var ok = true;
            var seg = [];
            for (var k = 0; k < len; k++) {
                var tc = sc + vec.x * k;
                var tr = sr + vec.y * k;
                if (!world.inBounds(tc, tr) || isLocked(tc, tr) || world.getTile(tc, tr).type !== T.EMPTY) {
                    ok = false; break;
                }
                seg.push({ c: tc, r: tr });
            }
            // 检查出口格必须是合法陆地空地/草丛/砖墙，防止推入钢墙/水坑/其他传送带闭环
            var ec = sc + vec.x * len;
            var er = sr + vec.y * len;
            if (!ok || !world.inBounds(ec, er)) continue;
            var exitType = world.getTile(ec, er).type;
            if (exitType !== T.EMPTY && exitType !== T.GRASS && exitType !== T.BRICK) continue;

            for (var sk = 0; sk < seg.length; sk++) {
                world.setTile(seg[sk].c, seg[sk].r, T.CONVEYOR_U + dir, true);
                lock(seg[sk].c, seg[sk].r);
            }
            lock(ec, er);
            convPlaced++;
        }

        // ====== 阶段 4：BFS 连通性验图器（确保 100% 无死图）======
        MapGenerator.ensureConnectivity(world, playerSpawns[0], requiredTargets);
        world.recomputeWaterRegions();
        world.dirtyFlow = true;
    };

    // 判断常规坦克是否可到达（砖墙/机关/炮台可被摧毁均视为可打通；钢墙/纯水域视为死阻挡）
    MapGenerator.isPassableOrBreakable = function (world, c, r) {
        if (!world.inBounds(c, r)) return false;
        var t = world.grid[r][c].type;
        var T = CFG.TILE_TYPE;
        return t !== T.STEEL && t !== T.WATER;
    };

    MapGenerator.bfsReachable = function (world, start) {
        var visited = new Uint8Array(CFG.COLS * CFG.ROWS);
        var qC = [start.c];
        var qR = [start.r];
        visited[start.r * CFG.COLS + start.c] = 1;
        var head = 0;
        var dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
        while (head < qC.length) {
            var c = qC[head], r = qR[head];
            head++;
            for (var d = 0; d < 4; d++) {
                var nc = c + dirs[d][0], nr = r + dirs[d][1];
                if (!world.inBounds(nc, nr)) continue;
                var idx = nr * CFG.COLS + nc;
                if (visited[idx]) continue;
                if (MapGenerator.isPassableOrBreakable(world, nc, nr)) {
                    visited[idx] = 1;
                    qC.push(nc);
                    qR.push(nr);
                }
            }
        }
        return visited;
    };

    MapGenerator.ensureConnectivity = function (world, start, targets) {
        var T = CFG.TILE_TYPE;
        var reached = MapGenerator.bfsReachable(world, start);
        for (var i = 0; i < targets.length; i++) {
            var tg = targets[i];
            if (!reached[tg.r * CFG.COLS + tg.c]) {
                // 自动沿 L 形通道破开死钢墙/搭木桥保证 100% 可通关！
                var cc = start.c, rr = start.r;
                while (cc !== tg.c || rr !== tg.r) {
                    if (cc !== tg.c) cc += (tg.c > cc ? 1 : -1);
                    else if (rr !== tg.r) rr += (tg.r > rr ? 1 : -1);
                    var cur = world.getTile(cc, rr).type;
                    if (cur === T.STEEL) world.setTile(cc, rr, T.BRICK, true);
                    else if (cur === T.WATER) world.setTile(cc, rr, T.BRIDGE, true);
                }
                reached = MapGenerator.bfsReachable(world, start);
            }
        }
    };

    // 验证地图是否无传送带死环（用于无头千图压测）
    MapGenerator.hasConveyorLoop = function (world) {
        for (var r = 0; r < CFG.ROWS; r++) {
            for (var c = 0; c < CFG.COLS; c++) {
                var t = world.grid[r][c].type;
                if (!CFG.isConveyor(t)) continue;
                var seen = {};
                var cc = c, rr = r;
                while (world.inBounds(cc, rr) && CFG.isConveyor(world.grid[rr][cc].type)) {
                    var k = cc + "," + rr;
                    if (seen[k]) return true;
                    seen[k] = true;
                    var v = CFG.DIR_VEC[CFG.conveyorDir(world.grid[rr][cc].type)];
                    cc += v.x;
                    rr += v.y;
                }
            }
        }
        return false;
    };

    global.MapGenerator = MapGenerator;
    if (typeof module !== "undefined" && module.exports) {
        module.exports = MapGenerator;
    }
})(typeof window !== "undefined" ? window : global);
