(function (global) {
    var Physics = {};

    // 检查实体 AABB 是否与地图不可通行格重叠，返回碰撞格列表
    Physics.querySolidTiles = function (world, x, y, half, canHoverWater, canCrushWalls) {
        var pad = half - 1;
        var minC = Math.floor((x - pad) / CFG.TILE);
        var maxC = Math.floor((x + pad) / CFG.TILE);
        var minR = Math.floor((y - pad) / CFG.TILE);
        var maxR = Math.floor((y + pad) / CFG.TILE);
        var hits = [];
        for (var r = minR; r <= maxR; r++) {
            for (var c = minC; c <= maxC; c++) {
                if (world.isSolidForTank(c, r, canHoverWater)) {
                    hits.push({ c: c, r: r });
                }
            }
        }
        return hits;
    };

    // 单轴位移 + 可碾碎破壁 + 经典 FC 拐弯自动滑移（<=10px）
    Physics.moveTankSeparatingAxis = function (tank, dx, dy, dt, sim) {
        var world = sim.world;
        var half = tank.half;
        var canHover = tank.isTransformed && tank.isTransformed() && tank.getActiveForm().hoverWater;
        var canCrush = tank.isTransformed && tank.isTransformed() && tank.getActiveForm().crushWalls;
        var moved = false;

        function tryCrushOrBlock(hits) {
            if (!hits.length) return false;
            if (!canCrush) return true;
            var stillBlocked = false;
            for (var i = 0; i < hits.length; i++) {
                var cell = world.getTile(hits[i].c, hits[i].r);
                if (!cell) { stillBlocked = true; continue; }
                var T = CFG.TILE_TYPE;
                if (cell.type === T.BRICK || cell.type === T.STEEL || cell.type === T.BARREL ||
                    cell.type === T.CRYO_TANK || cell.type === T.TESLA_BOX || cell.type === T.MINE || cell.type === T.CRATE_GOLD) {
                    world.crushTileByMech(hits[i].c, hits[i].r, tank, sim);
                } else {
                    stillBlocked = true;
                }
            }
            return stillBlocked;
        }

        // 1. 先解 X 轴
        if (Math.abs(dx) > 1e-4) {
            var nx = Math.max(half + 1, Math.min(CFG.BOARD_W - half - 1, tank.x + dx));
            var hitsX = Physics.querySolidTiles(world, nx, tank.y, half, canHover, canCrush);
            if (!tryCrushOrBlock(hitsX)) {
                tank.x = nx;
                moved = true;
            } else if (!tank.isBoss && Math.abs(dy) < 1e-4) {
                // 拐弯自动滑移：尝试上下 ±10px 探测畅通通道
                var slideStep = Math.abs(dx);
                var upHits = Physics.querySolidTiles(world, nx, tank.y + 10, half, canHover, false);
                var downHits = Physics.querySolidTiles(world, nx, tank.y - 10, half, canHover, false);
                if (!upHits.length && downHits.length) {
                    var nyU = Math.min(CFG.BOARD_H - half - 1, tank.y + slideStep);
                    if (!Physics.querySolidTiles(world, tank.x, nyU, half, canHover, false).length) {
                        tank.y = nyU;
                        moved = true;
                    }
                } else if (!downHits.length && upHits.length) {
                    var nyD = Math.max(half + 1, tank.y - slideStep);
                    if (!Physics.querySolidTiles(world, tank.x, nyD, half, canHover, false).length) {
                        tank.y = nyD;
                        moved = true;
                    }
                }
            }
        }

        // 2. 再解 Y 轴
        if (Math.abs(dy) > 1e-4) {
            var ny = Math.max(half + 1, Math.min(CFG.BOARD_H - half - 1, tank.y + dy));
            var hitsY = Physics.querySolidTiles(world, tank.x, ny, half, canHover, canCrush);
            if (!tryCrushOrBlock(hitsY)) {
                tank.y = ny;
                moved = true;
            } else if (!tank.isBoss && Math.abs(dx) < 1e-4) {
                var slideStepY = Math.abs(dy);
                var rightHits = Physics.querySolidTiles(world, tank.x + 10, ny, half, canHover, false);
                var leftHits = Physics.querySolidTiles(world, tank.x - 10, ny, half, canHover, false);
                if (!rightHits.length && leftHits.length) {
                    var nxR = Math.min(CFG.BOARD_W - half - 1, tank.x + slideStepY);
                    if (!Physics.querySolidTiles(world, nxR, tank.y, half, canHover, false).length) {
                        tank.x = nxR;
                        moved = true;
                    }
                } else if (!leftHits.length && rightHits.length) {
                    var nxL = Math.max(half + 1, tank.x - slideStepY);
                    if (!Physics.querySolidTiles(world, nxL, tank.y, half, canHover, false).length) {
                        tank.x = nxL;
                        moved = true;
                    }
                }
            }
        }

        return moved;
    };

    // Amanatides & Woo 快速精确网格光线步进 (DDA)
    // 支持任意单位方向 (dirX, dirY)，返回精确交点、法线及途径格子
    Physics.raycastGridDDA = function (world, startX, startY, dirX, dirY, maxDist, stopPredicate) {
        var tile = CFG.TILE;
        var len = Math.hypot(dirX, dirY) || 1;
        dirX /= len;
        dirY /= len;

        var c = Math.floor(startX / tile);
        var r = Math.floor(startY / tile);
        var stepX = dirX > 0 ? 1 : (dirX < 0 ? -1 : 0);
        var stepY = dirY > 0 ? 1 : (dirY < 0 ? -1 : 0);

        var tDeltaX = stepX !== 0 ? Math.abs(tile / dirX) : 1e9;
        var tDeltaY = stepY !== 0 ? Math.abs(tile / dirY) : 1e9;

        var nextBoundaryX = stepX > 0 ? (c + 1) * tile : c * tile;
        var nextBoundaryY = stepY > 0 ? (r + 1) * tile : r * tile;
        var tMaxX = stepX !== 0 ? (nextBoundaryX - startX) / dirX : 1e9;
        var tMaxY = stepY !== 0 ? (nextBoundaryY - startY) / dirY : 1e9;

        var dist = 0;
        var normalX = 0, normalY = 0;
        var visited = [];
        var hitTile = null;
        var hitDist = maxDist;

        for (var iter = 0; iter < 96; iter++) {
            if (!world.inBounds(c, r)) {
                hitDist = Math.min(dist, maxDist);
                break;
            }
            var cell = world.getTile(c, r);
            visited.push({ c: c, r: r, cell: cell, dist: dist, nx: normalX, ny: normalY });

            if (iter > 0 && stopPredicate && stopPredicate(c, r, cell)) {
                hitTile = { c: c, r: r, cell: cell };
                hitDist = Math.min(dist, maxDist);
                break;
            }

            if (tMaxX < tMaxY) {
                dist = tMaxX;
                if (dist > maxDist) { hitDist = maxDist; break; }
                c += stepX;
                tMaxX += tDeltaX;
                normalX = -stepX;
                normalY = 0;
            } else {
                dist = tMaxY;
                if (dist > maxDist) { hitDist = maxDist; break; }
                r += stepY;
                tMaxY += tDeltaY;
                normalX = 0;
                normalY = -stepY;
            }
        }

        return {
            startX: startX,
            startY: startY,
            endX: startX + dirX * hitDist,
            endY: startY + dirY * hitDist,
            dist: hitDist,
            normalX: normalX,
            normalY: normalY,
            hitTile: hitTile,
            visited: visited
        };
    };

    // 射线与 AABB 的 Slab 求交算法，返回命中距离 t 或 -1
    Physics.rayIntersectAABB = function (ox, oy, dx, dy, maxDist, minX, minY, maxX, maxY) {
        var tMin = 0;
        var tMax = maxDist;

        if (Math.abs(dx) < 1e-8) {
            if (ox < minX || ox > maxX) return -1;
        } else {
            var invD = 1 / dx;
            var t1 = (minX - ox) * invD;
            var t2 = (maxX - ox) * invD;
            if (t1 > t2) { var tmp = t1; t1 = t2; t2 = tmp; }
            tMin = Math.max(tMin, t1);
            tMax = Math.min(tMax, t2);
            if (tMin > tMax) return -1;
        }

        if (Math.abs(dy) < 1e-8) {
            if (oy < minY || oy > maxY) return -1;
        } else {
            var invDy = 1 / dy;
            var ty1 = (minY - oy) * invDy;
            var ty2 = (maxY - oy) * invDy;
            if (ty1 > ty2) { var tmpY = ty1; ty1 = ty2; ty2 = tmpY; }
            tMin = Math.max(tMin, ty1);
            tMax = Math.min(tMax, ty2);
            if (tMin > tMax) return -1;
        }

        return tMin >= 0 && tMin <= maxDist ? tMin : -1;
    };

    global.Physics = Physics;
    if (typeof module !== "undefined" && module.exports) {
        module.exports = Physics;
    }
})(typeof window !== "undefined" ? window : global);
