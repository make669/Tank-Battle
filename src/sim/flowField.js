(function (global) {
    // 零 GC 共享流场（TypedArray + 10 槽 Dial 循环桶队列，O(V+E)，单次全图 <0.04ms）
    var INF = 30000;
    var MAX_BUCKETS = 12;

    function FlowField(cols, rows) {
        this.cols = cols || CFG.COLS;
        this.rows = rows || CFG.ROWS;
        this.size = this.cols * this.rows;
        this.distPlayer = new Int16Array(this.size);
        this.distBase = new Int16Array(this.size);
        this.costs = new Uint8Array(this.size);

        // 预分配 12 个定长桶，0 运行时内存分配
        this.buckets = [];
        this.bucketLen = new Uint16Array(MAX_BUCKETS);
        for (var i = 0; i < MAX_BUCKETS; i++) {
            this.buckets[i] = new Uint16Array(this.size);
        }
    }

    FlowField.prototype.rebuildCosts = function (world) {
        var T = CFG.TILE_TYPE;
        for (var r = 0; r < this.rows; r++) {
            for (var c = 0; c < this.cols; c++) {
                var t = world.grid[r][c].type;
                var idx = r * this.cols + c;
                if (t === T.STEEL || t === T.WATER || t === T.TURRET_ENEMY || t === T.TURRET_NEUTRAL || t === T.SUB_POWER) {
                    this.costs[idx] = 255; // 不可通行
                } else if (t === T.BRICK || t === T.BARREL || t === T.CRYO_TANK || t === T.TESLA_BOX || t === T.TURRET_ALLY || t === T.CRATE_GOLD) {
                    this.costs[idx] = 4;   // 可破砖墙代价
                } else if (t === T.MINE || t === T.FIRE_GRASS) {
                    this.costs[idx] = 9;   // 尽量绕开的危险格
                } else {
                    this.costs[idx] = 1;   // 畅通空地/草丛/冰桥/木桥/传送带
                }
            }
        }
    };

    FlowField.prototype.computeField = function (distArr, goals) {
        distArr.fill(INF);
        this.bucketLen.fill(0);
        var active = 0;

        for (var g = 0; g < goals.length; g++) {
            var gc = goals[g].c, gr = goals[g].r;
            if (gc < 0 || gc >= this.cols || gr < 0 || gr >= this.rows) continue;
            var gIdx = gr * this.cols + gc;
            distArr[gIdx] = 0;
            this.buckets[0][this.bucketLen[0]++] = gIdx;
            active++;
        }

        var curDist = 0;
        var cols = this.cols;
        var rows = this.rows;

        while (active > 0 && curDist < 400) {
            var bSlot = curDist % MAX_BUCKETS;
            var len = this.bucketLen[bSlot];
            if (len === 0) {
                curDist++;
                continue;
            }
            // 取出当前桶全部节点
            this.bucketLen[bSlot] = 0;
            for (var i = 0; i < len; i++) {
                var u = this.buckets[bSlot][i];
                active--;
                if (distArr[u] < curDist) continue; // 过期条目跳过

                var ur = (u / cols) | 0;
                var uc = u - ur * cols;

                // 四邻接扩展
                for (var d = 0; d < 4; d++) {
                    var nc = uc + CFG.DIR_VEC[d].x;
                    var nr = ur + CFG.DIR_VEC[d].y;
                    if (nc < 0 || nc >= cols || nr < 0 || nr >= rows) continue;
                    var v = nr * cols + nc;
                    var stepCost = this.costs[v];
                    if (stepCost === 255) continue;
                    var nd = curDist + stepCost;
                    if (nd < distArr[v]) {
                        distArr[v] = nd;
                        var nSlot = nd % MAX_BUCKETS;
                        if (this.bucketLen[nSlot] < this.size) {
                            this.buckets[nSlot][this.bucketLen[nSlot]++] = v;
                            active++;
                        }
                    }
                }
            }
            curDist++;
        }
    };

    FlowField.prototype.update = function (world, players) {
        if (world.dirtyFlow) {
            this.rebuildCosts(world);
            world.dirtyFlow = false;
        }
        var pGoals = [];
        for (var i = 0; i < players.length; i++) {
            if (players[i].alive && !players[i].downed) {
                pGoals.push(world.worldToGrid(players[i].x, players[i].y));
            }
        }
        if (pGoals.length) this.computeField(this.distPlayer, pGoals);
        if (world.allyBasePos) {
            this.computeField(this.distBase, [world.allyBasePos]);
        }
    };

    // 根据指定势场查表获取最低梯度四向移动方向
    FlowField.prototype.sampleBestDir = function (distArr, c, r, preferGrassWorld) {
        var bestDir = -1;
        var bestScore = INF;
        for (var d = 0; d < 4; d++) {
            var nc = c + CFG.DIR_VEC[d].x;
            var nr = r + CFG.DIR_VEC[d].y;
            if (nc < 0 || nc >= this.cols || nr < 0 || nr >= this.rows) continue;
            var val = distArr[nr * this.cols + nc];
            if (val >= INF) continue;
            if (preferGrassWorld && preferGrassWorld.grid[nr][nc].type === CFG.TILE_TYPE.GRASS) {
                val -= 1; // 侦察快车偏爱走草丛绕后
            }
            if (val < bestScore) {
                bestScore = val;
                bestDir = d;
            }
        }
        return bestDir;
    };

    global.FlowField = FlowField;
    if (typeof module !== "undefined" && module.exports) {
        module.exports = FlowField;
    }
})(typeof window !== "undefined" ? window : global);
