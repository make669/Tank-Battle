// Node.js 无头（Headless）Phase 2 自动化压测与四阶武器/12超武/6大钩子回归验证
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

// 1. 全量 36 种武器态回归（6 基础 × Lv.1 + 6 Lv.2 + 12 Lv.3 分支 + 12 Lv.4 金色超武）
{
    const allStates = WEAPONS_DATA.getAllStates();
    assert.strictEqual(allStates.length, 36, "应精确包含 36 种四阶武器形态");
    let totalDamageDealt = 0;

    for (const wState of allStates) {
        const sim = new SimEngine({ seed: 2026 });
        sim.world.resetEmpty();
        sim.enemies = [];
        sim.enemiesToSpawn = 0;

        // 布置复合试验场：砖墙、钢墙、水面、冰桥、草丛 + 3 台目标敌坦
        sim.world.setTile(10, 6, T.BRICK, true);
        sim.world.setTile(10, 10, T.STEEL, true);
        sim.world.setTile(11, 8, T.WATER, true);
        sim.world.setTile(9, 8, T.ICE, true);
        sim.world.setTile(10, 7, T.GRASS, true);

        const p = sim.players[0];
        const startPos = sim.world.gridToWorld(10, 3);
        p.x = startPos.x;
        p.y = startPos.y;
        p.dir = CFG.DIR.UP;
        p.weapons = [{ id: wState.id, level: wState.level, branch: wState.branch, awakeId: wState.awakeId }];
        p.weaponIdx = 0;

        const e1 = sim.spawnEnemy("shield", 10, 8);
        const e2 = sim.spawnEnemy("scout", 11, 9);
        const e3 = sim.spawnEnemy("scout", 9, 9);
        const hpBefore = e1.hp + e2.hp + e3.hp;

        // 校验纯函数 resolveFireSpec 输出完整合法
        const spec = WeaponPipeline.resolveFireSpec(p, p.getCurrentWeaponSlot(), 1.0);
        assert.ok(spec.damage > 0 && spec.cooldown > 0 && spec.range > 0, `spec 字段非法: ${JSON.stringify(wState)}`);

        // 连射并模拟 90 帧（1.5 秒）
        for (let f = 0; f < 90; f++) {
            sim.stepFrame(CFG.FIXED_DT, [{ dir: CFG.DIR.UP, fire: true }]);
        }

        const hpAfter = (e1.alive ? e1.hp : 0) + (e2.alive ? e2.hp : 0) + (e3.alive ? e3.hp : 0);
        totalDamageDealt += (hpBefore - hpAfter);
    }

    assert.ok(totalDamageDealt > 0, "全量 36 种武器应能正常造成战斗伤害");
    console.log(`[PASS] 全量 36 种武器态（6武器 × Lv.1~4 × 12分支 × 12金色超武）无头连射 90 帧零异常 (${Date.now() - t0}ms)`);
}

// 2. DDA 棱镜折射激光：精确钢墙法线 ±45° 裂变 + 三向七彩折射 + 严格递归深度 <= 2（钢箱防死循环）
{
    const sim = new SimEngine({ seed: 101 });
    sim.world.resetEmpty();
    sim.enemies = [];
    // 用钢墙围成一个密闭钢盒，测试绝对不死循环！
    for (let c = 6; c <= 14; c++) {
        sim.world.setTile(c, 4, T.STEEL, true);
        sim.world.setTile(c, 10, T.STEEL, true);
    }
    for (let r = 4; r <= 10; r++) {
        sim.world.setTile(6, r, T.STEEL, true);
        sim.world.setTile(14, r, T.STEEL, true);
    }
    // 在 45° 折角位置放一台绕墙敌坦（玩家直视被钢墙挡住，靠棱镜折射命中！）
    const flankEnemy = sim.spawnEnemy("scout", 11, 9);
    const hpBefore = flankEnemy.hp;

    const p = sim.players[0];
    const pPos = sim.world.gridToWorld(9, 7);
    p.x = pPos.x; p.y = pPos.y; p.dir = CFG.DIR.RIGHT;

    // 2.1 测试 Lv.3 棱镜折射炮（2 路 ±45°）
    p.weapons = [{ id: "laser", level: 3, branch: "A", awakeId: null }];
    const resLv3 = WeaponPipeline.fire(p, p.getCurrentWeaponSlot(), sim);
    assert.ok(resLv3.rays.length >= 3, "Lv.3 棱镜命中钢墙应至少分裂出主光束+2条折射子光束");
    assert.strictEqual(resLv3.rays[0].normalX, -1, "向右撞钢墙主射线法线应精确为 (-1, 0)");
    const maxDepthLv3 = Math.max(...resLv3.rays.map(r => r.depth));
    assert.ok(maxDepthLv3 <= 2, "棱镜递归深度必须严格 <= 2，防死循环");
    assert.ok(!flankEnemy.alive || flankEnemy.hp < hpBefore, "45° 折射子光束应命中折角敌坦");

    // 2.2 测试 Lv.4 七彩折射死光（3 路 -45°/0°/+45°）
    p.weapons = [{ id: "laser", level: 4, branch: "A", awakeId: "prismatic_deathray" }];
    const resLv4 = WeaponPipeline.fire(p, p.getCurrentWeaponSlot(), sim);
    assert.ok(resLv4.rays.length >= 4, "Lv.4 七彩折射死光应裂变出 3 向折射子射线");
    const maxDepthLv4 = Math.max(...resLv4.rays.map(r => r.depth));
    assert.ok(maxDepthLv4 <= 2, "Lv.4 棱镜折射在密闭钢盒中递归深度也必须严格 <= 2");
    console.log(`[PASS] DDA 棱镜折射与七彩死光: 钢墙法线 (-1,0) 精准 ±45° 裂变击中折角敌坦，密闭钢盒递归深度=${maxDepthLv4} <= 2`);
}

// 3. 6 大生命周期钩子专项精确验证
{
    // 3.1 onHitWall: 分裂星弹撞墙按 ±22° 一分二裂变
    const sim = new SimEngine({ seed: 301 });
    sim.world.resetEmpty();
    sim.enemies = [];
    sim.world.setTile(12, 7, T.STEEL, true);
    const p = sim.players[0];
    const pPos = sim.world.gridToWorld(10, 7);
    p.x = pPos.x; p.y = pPos.y; p.dir = CFG.DIR.RIGHT;
    p.weapons = [{ id: "ricochet", level: 3, branch: "A", awakeId: null }];
    WeaponPipeline.fire(p, p.getCurrentWeaponSlot(), sim);
    assert.strictEqual(sim.bullets.length, 1);
    let peakBullets = 1;
    for (let f = 0; f < 40; f++) {
        sim.stepFrame(CFG.FIXED_DT, [{}]);
        if (sim.bullets.length > peakBullets) peakBullets = sim.bullets.length;
    }
    assert.ok(peakBullets >= 3, `分裂星弹撞墙应裂变出子跳弹，当前峰值=${peakBullets}`);

    // 3.2 onTick: 雷神电浆球每 0.22s 对 96px 内敌坦劈雷并触发水域导电
    const sim2 = new SimEngine({ seed: 302 });
    sim2.world.resetEmpty();
    sim2.enemies = [];
    sim2.world.setTile(11, 8, T.WATER, true);
    sim2.world.setTile(12, 8, T.WATER, true);
    sim2.world.recomputeWaterRegions();
    const sideEnemy = sim2.spawnEnemy("shield", 10, 9);
    const hpSideBefore = sideEnemy.hp;
    const p2 = sim2.players[0];
    const p2Pos = sim2.world.gridToWorld(8, 7);
    p2.x = p2Pos.x; p2.y = p2Pos.y; p2.dir = CFG.DIR.RIGHT;
    p2.weapons = [{ id: "tesla", level: 3, branch: "A", awakeId: null }];
    WeaponPipeline.fire(p2, p2.getCurrentWeaponSlot(), sim2);
    for (let f = 0; f < 60; f++) sim2.stepFrame(CFG.FIXED_DT, [{}]);
    assert.ok(sideEnemy.hp < hpSideBefore, "雷神电浆球经过 96px 范围应触发持续劈雷/水域导电伤害");

    // 3.3 onHitEnemy: 重锤巨球成长与击退冲量
    const sim3 = new SimEngine({ seed: 303 });
    sim3.world.resetEmpty();
    sim3.enemies = [];
    const kbEnemy = sim3.spawnEnemy("shield", 12, 7);
    kbEnemy.baseSpeed = 0; // 静止靶机，精确测定击退位移
    const xBefore = kbEnemy.x;
    const p3 = sim3.players[0];
    const p3Pos = sim3.world.gridToWorld(8, 7);
    p3.x = p3Pos.x; p3.y = p3Pos.y; p3.dir = CFG.DIR.RIGHT;
    p3.weapons = [{ id: "ricochet", level: 3, branch: "B", awakeId: null }];
    const fireOrb = WeaponPipeline.fire(p3, p3.getCurrentWeaponSlot(), sim3);
    const initSize = fireOrb.bullets[0].size;
    let maxSize = initSize;
    for (let f = 0; f < 45; f++) {
        sim3.stepFrame(CFG.FIXED_DT, [{}]);
        if (fireOrb.bullets[0] && fireOrb.bullets[0].size > maxSize) maxSize = fireOrb.bullets[0].size;
    }
    assert.ok(maxSize > initSize, "重锤巨球飞行中应动态成长变大");
    assert.ok(kbEnemy.x > xBefore + 5, "重锤巨球命中应产生明显击退位移");

    // 3.4 onKillEnemy: 冰雕碎裂新星 / 绝对零度击杀爆出 8 向冰刺
    const sim4 = new SimEngine({ seed: 304 });
    sim4.world.resetEmpty();
    sim4.enemies = [];
    const targetF = sim4.spawnEnemy("scout", 11, 7);
    targetF.hp = 10;
    targetF.frozenTimer = 2.0;
    const bystander = sim4.spawnEnemy("scout", 11, 9);
    const byHpBefore = bystander.hp;
    const p4 = sim4.players[0];
    const p4Pos = sim4.world.gridToWorld(8, 7);
    p4.x = p4Pos.x; p4.y = p4Pos.y; p4.dir = CFG.DIR.RIGHT;
    p4.weapons = [{ id: "frost", level: 4, branch: "A", awakeId: "absolute_zero" }];
    WeaponPipeline.fire(p4, p4.getCurrentWeaponSlot(), sim4);
    let sawShards = false;
    for (let f = 0; f < 50; f++) {
        sim4.stepFrame(CFG.FIXED_DT, [{}]);
        if (sim4.bullets.filter(b => b.isShard).length >= 6) sawShards = true;
    }
    assert.strictEqual(targetF.alive, false, "目标敌坦应被绝对零度击杀");
    assert.ok(sawShards, "击杀冻结敌坦应爆出 8 向冰刺子弹");
    assert.ok(!bystander.alive || bystander.hp < byHpBefore, "爆出的 8 向冰刺应击伤周围敌坦");

    // 3.5 onExpire: 末日陨星炎龙射程尽头触发 3×3 爆燃并铺设火海
    const sim5 = new SimEngine({ seed: 305 });
    sim5.world.resetEmpty();
    sim5.enemies = [];
    const p5 = sim5.players[0];
    const p5Pos = sim5.world.gridToWorld(3, 7);
    p5.x = p5Pos.x; p5.y = p5Pos.y; p5.dir = CFG.DIR.RIGHT;
    p5.weapons = [{ id: "flame", level: 4, branch: "B", awakeId: "doomsday_meteor" }];
    WeaponPipeline.fire(p5, p5.getCurrentWeaponSlot(), sim5);
    for (let f = 0; f < 90; f++) sim5.stepFrame(CFG.FIXED_DT, [{}]);
    assert.ok(sim5.fireZones.length > 0, "末日陨星炎龙落点/尽头应引爆并铺设持久火海");

    console.log("[PASS] 6 大武器生命周期钩子专项验证: 分裂星弹/电浆球/重锤巨球/绝对零度8向冰刺/末日陨星火海全通");
}

// 4. 三武器槽位 + 四阶晋升 + 共鸣配方提示 + 黄金核心战场选卡（不跳关）+ 金色超武觉醒流程
{
    const sim = new SimEngine({ seed: 404 });
    const p = sim.players[0];

    // 槽位管理：最多 3 把，第 4 把替换当前激活槽
    p.equipOrUpgradeWeapon("ricochet", 1);
    p.equipOrUpgradeWeapon("laser", 1);
    assert.strictEqual(p.weapons.length, 3, "玩家应支持 3 个武器槽位");
    p.weaponIdx = 2;
    p.equipOrUpgradeWeapon("frost", 1);
    assert.strictEqual(p.weapons.length, 3, "满 3 槽装备新武器应替换当前激活槽");
    assert.strictEqual(p.weapons[2].id, "frost");

    // 晋升流：cannon Lv.1 -> Lv.2 -> Lv.3 (A: 重型加特林) + mod_rapid -> 自动推送 Lv.4 金色超武觉醒卡！
    p.weaponIdx = 0;
    p.equipOrUpgradeWeapon("cannon", 2);
    sim.openDraft("weapon_core");
    assert.strictEqual(sim.paused, true);
    assert.strictEqual(sim.stage, 1, "黄金核心选卡不应跳关");
    const hasBranchA = sim.pendingCards.some(c => c.type === "weapon_branch" && c.branchKey === "A");
    const hasBranchB = sim.pendingCards.some(c => c.type === "weapon_branch" && c.branchKey === "B");
    assert.ok(hasBranchA && hasBranchB, "持有 Lv.2 武器时应同时展示 A/B 双分支进化卡");
    assert.ok(sim.pendingCards[0].recipeHint && sim.pendingCards[0].recipeHint.includes("金属风暴火神炮"), "分支卡底部应直显超武融合配方提示");

    // 选分支 A（重型加特林），应恢复第 1 关战斗（不跳到第 2 关）
    const idxA = sim.pendingCards.findIndex(c => c.type === "weapon_branch" && c.branchKey === "A");
    sim.pickRoguelikeCard(idxA);
    assert.strictEqual(sim.stage, 1, "黄金核心选卡后应无缝恢复当前第 1 关");
    assert.strictEqual(sim.paused, false);
    assert.strictEqual(p.weapons[0].level, 3);
    assert.strictEqual(p.weapons[0].branch, "A");

    // 尚未持有 mod_rapid 时，防卡手卡池应优先补齐 mod_rapid 并高亮配方提示
    sim.openDraft("weapon_core");
    const rapidCard = sim.pendingCards.find(c => c.id === "mod_rapid");
    assert.ok(rapidCard, "Lv.3 缺共鸣词条时应防卡手推送对应共鸣词条");
    assert.ok(rapidCard.recipeHint.includes("金属风暴火神炮"), "词条卡应高亮提示对应的超武觉醒配方");
    sim.pickRoguelikeCard(sim.pendingCards.indexOf(rapidCard));
    assert.strictEqual(p.canAwakenSlot(p.weapons[0]), true, "补齐共鸣词条后应满足金色超武觉醒条件");

    // 下一次选卡首张必须推送 Lv.4 金色超武觉醒卡！
    sim.openDraft("weapon_core");
    assert.strictEqual(sim.pendingCards[0].type, "weapon_awake", "满足共鸣时应优先推送 Lv.4 金色超武觉醒卡");
    assert.strictEqual(sim.pendingCards[0].title, "金属风暴火神炮");
    sim.pickRoguelikeCard(0);
    assert.strictEqual(p.weapons[0].level, 4);
    assert.strictEqual(p.weapons[0].awakeId, "metal_storm");
    assert.strictEqual(p.getCurrentWeapon().isAwake, true);

    console.log("[PASS] 三武器槽位 + 四阶晋升 + 防卡手共鸣配方 + 黄金核心不跳关 + 金色超武觉醒全链路验证通过");
}
