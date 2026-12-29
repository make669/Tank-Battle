// Node.js 无头（Headless）Phase 1 自动化压测与回归验证
const assert = require("assert");
const path = require("path");

const root = path.join(__dirname, "..");
require(path.join(root, "src/core/prng.js"));
require(path.join(root, "src/core/eventBus.js"));
require(path.join(root, "src/core/trialTracker.js"));
require(path.join(root, "src/data/config.js"));
require(path.join(root, "src/data/weaponsData.js"));
require(path.join(root, "src/data/enemiesData.js"));
require(path.join(root, "src/data/stagesData.js"));
require(path.join(root, "src/sim/physics.js"));
require(path.join(root, "src/sim/tileWorld.js"));
require(path.join(root, "src/sim/mapGenerator.js"));
require(path.join(root, "src/sim/flowField.js"));
require(path.join(root, "src/sim/weaponPipeline.js"));
require(path.join(root, "src/sim/bossController.js"));
require(path.join(root, "src/sim/simEngine.js"));

const T = CFG.TILE_TYPE;
const t0 = Date.now();

// 1. 千图连通性 & 防环 & 水域机关配对压测（1000 种子 x 6 关 = 6000 张地图！）
let totalMaps = 0;
let waterMaps = 0;
let waterPairedMaps = 0;
let conveyorLoops = 0;
let unreachableCount = 0;

for (let seed = 1; seed <= 1000; seed++) {
    for (let s = 0; s < STAGES_DATA.length; s++) {
        totalMaps++;
        const world = new TileWorld(new EventBus());
        const rng = new PRNG((seed * 131 + s * 7919) >>> 0);
        MapGenerator.generate(world, STAGES_DATA[s], rng);

        // 1.1 检查传送带无死环
        if (MapGenerator.hasConveyorLoop(world)) conveyorLoops++;

        // 1.2 BFS 连通性检查
        const reach = MapGenerator.bfsReachable(world, { c: 9, r: 1 });
        if (STAGES_DATA[s].mode === "ASSAULT") {
            if (!reach[13 * CFG.COLS + 12]) unreachableCount++;
            if (STAGES_DATA[s].subPowers >= 2) {
                if (!reach[10 * CFG.COLS + 4] || !reach[10 * CFG.COLS + 20]) unreachableCount++;
            }
        } else if (STAGES_DATA[s].mode === "DEFEND") {
            if (!reach[13 * CFG.COLS + 2] || !reach[13 * CFG.COLS + 22]) unreachableCount++;
        }

        // 1.3 检查有水域时是否配对了液氮罐或高压电箱
        let hasWater = false;
        let hasCryoOrTeslaNearWater = false;
        for (let r = 0; r < CFG.ROWS; r++) {
            for (let c = 0; c < CFG.COLS; c++) {
                if (world.grid[r][c].type === T.WATER) {
                    hasWater = true;
                    const dirs = [[1,0],[-1,0],[0,1],[0,-1]];
                    for (const [dc, dr] of dirs) {
                        const nb = world.getTile(c + dc, r + dr);
                        if (nb && (nb.type === T.CRYO_TANK || nb.type === T.TESLA_BOX)) {
                            hasCryoOrTeslaNearWater = true;
                        }
                    }
                }
            }
        }
        if (hasWater) {
            waterMaps++;
            if (hasCryoOrTeslaNearWater) waterPairedMaps++;
        }
    }
}

assert.strictEqual(conveyorLoops, 0, "发现传送带死环!");
assert.strictEqual(unreachableCount, 0, "发现不可达死图!");
console.log(`[PASS] 6,000 张随机地图压测: 0 死图, 0 传送带闭环, 水域机关紧邻配对率 ${((waterPairedMaps / waterMaps) * 100).toFixed(1)}% (${Date.now() - t0}ms)`);

// 2. 多米诺满铺油桶防爆栈测试
{
    const sim = new SimEngine({ seed: 42 });
    sim.world.resetEmpty();
    for (let r = 5; r <= 9; r++) {
        for (let c = 5; c <= 12; c++) {
            sim.world.setTile(c, r, T.BARREL, true);
        }
    }
    sim.world.triggerDevice(5, 5, 0, null, sim);
    for (let step = 0; step < 120; step++) sim.world.update(CFG.FIXED_DT, sim);
    let left = 0;
    for (let r = 5; r <= 9; r++) {
        for (let c = 5; c <= 12; c++) {
            if (sim.world.grid[r][c].type === T.BARREL) left++;
        }
    }
    assert.strictEqual(left, 0, "40 格满铺油桶应通过多米诺延迟队列全部安全引爆");
    console.log("[PASS] 40 格满铺油桶多米诺延迟爆破: 0 递归爆栈，全部引爆完成");
}

// 3. 破冰沉敌测试（普通敌坦即死，Boss 安全弹回陆地）
{
    const sim = new SimEngine({ seed: 77 });
    sim.world.resetEmpty();
    sim.enemies = [];
    sim.world.setTile(10, 8, T.ICE, true);
    sim.world.setTile(11, 8, T.ICE, true);
    const scout = sim.spawnEnemy("scout", 10, 8);
    const boss = sim.spawnEnemy("boss_titan", 11, 8);
    const bossHpBefore = boss.hp;

    sim.world.hitTile(10, 8, { isFire: true, owner: sim.players[0] }, sim);
    sim.world.hitTile(11, 8, { isFire: true, owner: sim.players[0] }, sim);

    assert.strictEqual(scout.alive, false, "普通敌坦冰桥融化应沉水即死");
    assert.strictEqual(boss.alive, true, "Boss 应免疫地形即死");
    assert.ok(boss.hp < bossHpBefore, "Boss 冰裂应受到重创伤害");
    const bg = sim.world.worldToGrid(boss.x, boss.y);
    assert.notStrictEqual(sim.world.getTile(bg.c, bg.r).type, T.WATER, "Boss 冰裂后应被弹回陆地格");
    console.log("[PASS] 破冰沉敌: 普通敌坦即死，Boss 重创并安全弹回陆地");
}

// 4. DDA 网格射线精确法线测试
{
    const sim = new SimEngine({ seed: 99 });
    sim.world.resetEmpty();
    sim.world.setTile(10, 5, T.STEEL, true); // 钢墙在 x=[320..352], y=[160..192]
    const ray = Physics.raycastGridDDA(sim.world, 100, 176, 1, 0, 500, (c, r, cell) => cell && cell.type === T.STEEL);
    assert.strictEqual(ray.hitTile.c, 10);
    assert.strictEqual(ray.hitTile.r, 5);
    assert.strictEqual(ray.normalX, -1, "从左向右撞钢墙，法线应精确为 (-1, 0)");
    assert.strictEqual(ray.normalY, 0);
    assert.ok(Math.abs(ray.endX - 320) < 0.01, "交点 X 应精确落在 320");
    console.log("[PASS] DDA 精确网格光线步进: 交点与钢墙法线 (-1, 0) 精确无误");
}

// 5. 零 GC Dial 桶流场 + 7 大兵种模拟运行 5 秒无异常
{
    const sim = new SimEngine({ seed: 2026 });
    sim.startStage(4);
    const allRoles = ["scout", "shield", "bomber", "pyro", "sniper", "mortar", "medic"];
    allRoles.forEach((role, idx) => sim.spawnEnemy(role, 4 + idx * 2, 11));
    for (let f = 0; f < 300; f++) {
        sim.stepFrame(CFG.FIXED_DT, [{ dir: CFG.DIR.UP, fire: f % 20 === 0 }]);
    }
    assert.ok(sim.tick >= 300);
    console.log("[PASS] 7 大兵种 + Dial 桶流场 + 6 步物理管线无头模拟 300 帧零异常");
}

// 6. 确定性种子复现校验
{
    const s1 = new SimEngine({ seed: 888888 });
    const s2 = new SimEngine({ seed: 888888 });
    for (let r = 0; r < CFG.ROWS; r++) {
        for (let c = 0; c < CFG.COLS; c++) {
            assert.strictEqual(s1.world.grid[r][c].type, s2.world.grid[r][c].type);
        }
    }
    console.log("[PASS] Mulberry32 确定性种子复现校验: 逐格完全一致");
}
