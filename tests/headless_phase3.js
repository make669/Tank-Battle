// Node.js 无头（Headless）Phase 3 自动化压测：双Boss复合FSM + 5大因果试炼机甲 + 战地工坊全链路回归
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

// 1. 第 3 关 · 泰坦重装堡垒：方向点积装甲（正面0.2x / 尾部2.0x）+ 4态冲锋推砖/撞桶破甲 FSM
{
    const sim = new SimEngine({ seed: 3001 });
    sim.world.resetEmpty();
    sim.enemies = [];
    sim.enemiesToSpawn = 0;

    const boss = sim.spawnEnemy("boss_titan", 12, 10);
    boss.dir = CFG.DIR.DOWN; // 面向下 (0, -1)

    // 1.1 正面炮弹向上射中车头 (dot = -1 < -0.45) ➔ 伤害 ×0.2
    const hp0 = boss.hp;
    sim.damageTank(boss, 100, sim.players[0], { vx: 0, vy: 1 });
    const frontDmg = hp0 - boss.hp;
    assert.strictEqual(frontDmg, 20, `泰坦正面重甲应减伤至 0.2x (20)，实际=${frontDmg}`);

    // 1.2 绕后炮弹向下射中尾部散热口 (dot = +1 > 0.45) ➔ 伤害 ×2.0
    const hp1 = boss.hp;
    sim.damageTank(boss, 100, sim.players[0], { vx: 0, vy: -1 });
    const backDmg = hp1 - boss.hp;
    assert.strictEqual(backDmg, 200, `泰坦尾部弱点应触发 2.0x 暴击 (200)，实际=${backDmg}`);

    // 1.3 FSM 完整流转：PATROL_AIM -> TELEGRAPH_CHARGE -> BULLDOZE_RUSH(推平砖墙+撞油桶破甲) -> OVERHEAT_STUN
    const p = sim.players[0];
    const pPos = sim.world.gridToWorld(12, 2);
    p.x = pPos.x; p.y = pPos.y;
    sim.world.setTile(12, 8, T.BRICK, true);
    sim.world.setTile(12, 6, T.BARREL, true);

    boss.bossState = "PATROL_AIM";
    boss.bossStateTimer = 0.05;
    boss.fireCd = 5.0; // 禁止巡逻开炮提前打爆油桶，精准测试冲锋推砖撞桶破甲
    const seenStates = new Set([boss.bossState]);

    for (let f = 0; f < 220; f++) {
        sim.stepFrame(CFG.FIXED_DT, [{}]);
        seenStates.add(boss.bossState);
    }

    assert.ok(seenStates.has("TELEGRAPH_CHARGE"), "泰坦应进入 TELEGRAPH_CHARGE 冲锋预警态");
    assert.ok(seenStates.has("BULLDOZE_RUSH"), "泰坦应进入 BULLDOZE_RUSH 高速推墙冲锋态");
    assert.ok(seenStates.has("OVERHEAT_STUN"), "泰坦冲锋后应进入 OVERHEAT_STUN 过热尾部暴露态");
    assert.strictEqual(sim.world.getTile(12, 8).type, T.EMPTY, "泰坦冲锋应推平沿途砖墙");
    assert.strictEqual(sim.world.getTile(12, 6).type, T.EMPTY, "泰坦冲进油桶应引爆油桶");
    assert.ok(boss.armorBrokenTimer > 0, "泰坦冲进油桶应触发 5s 重甲破防");
    console.log("[PASS] 第 3 关泰坦重装堡垒: 点积装甲(0.2x/2.0x) + 4态冲锋FSM + 推砖/撞桶破甲全通");
}

// 2. 第 6 关 · 终焉钢铁母舰：三部位解体 + 核心85%减伤 + 全图传送带反转 + Phase3轮盘 + 12连爆慢动作通关
{
    const sim = new SimEngine({ seed: 6001 });
    sim.startStage(6);
    const boss = sim.getActiveBoss();
    assert.ok(boss && boss.enemyType === "boss_mothership", "第 6 关应生成终焉钢铁母舰");
    assert.strictEqual(boss.bossPhase, 1);

    // 放 2 格传送带校验 Phase 2 反转
    sim.world.setTile(5, 5, T.CONVEYOR_U, true);
    sim.world.setTile(6, 5, T.CONVEYOR_R, true);

    // 2.1 双副塔完好时命中核心享受 85% 减伤
    const coreBefore = boss.hp;
    sim.damageTank(boss, 100, sim.players[0], { hitX: boss.x, hitY: boss.y });
    assert.strictEqual(coreBefore - boss.hp, 15, "双副塔完好时核心应享 85% 减伤（仅扣 15）");

    // 2.2 击毁左烈焰副塔 ➔ 进入 Phase 2 且全图传送带全部反转！
    let phaseEvents = [];
    sim.bus.on("BOSS_PHASE_CHANGED", ev => phaseEvents.push(ev));
    sim.damageTank(boss, 9999, sim.players[0], { targetPart: "left" });
    assert.strictEqual(boss.parts.left.alive, false, "左烈焰副塔应被摧毁");
    assert.strictEqual(boss.bossPhase, 2, "摧毁首座副塔应切换至 Phase 2");
    assert.strictEqual(sim.world.getTile(5, 5).type, T.CONVEYOR_D, "Phase 2 应将向上传送带反转为向下");
    assert.strictEqual(sim.world.getTile(6, 5).type, T.CONVEYOR_L, "Phase 2 应将向右传送带反转为向左");

    // 2.3 再击毁右寒冰副塔 ➔ 进入 Phase 3 (165 BPM 狂暴) 且核心不再减伤！
    sim.damageTank(boss, 9999, sim.players[0], { targetPart: "right" });
    assert.strictEqual(boss.parts.right.alive, false, "右寒冰副塔应被摧毁");
    assert.strictEqual(boss.bossPhase, 3, "双副塔全毁应进入 Phase 3");
    assert.ok(phaseEvents.some(e => e.phase === 3 && e.bpm === 165), "Phase 3 应广播 165 BPM 提速事件");

    const coreP3Before = boss.hp;
    sim.damageTank(boss, 100, sim.players[0], { hitX: boss.x, hitY: boss.y });
    assert.strictEqual(coreP3Before - boss.hp, 100, "双副塔全毁后核心应承受 100% 全额伤害");

    // 2.4 核心归零 ➔ 12 连环大爆 + 0.5s 慢动作结算 -> 最终 CAMPAIGN_VICTORY！
    let victoryFired = false;
    sim.bus.on("CAMPAIGN_VICTORY", () => { victoryFired = true; });
    sim.damageTank(boss, 99999, sim.players[0], { hitX: boss.x, hitY: boss.y });
    assert.strictEqual(boss.dying, true, "母舰核心归零应先进入 12 连爆解体演出");
    assert.ok(sim.timeScale < 1.0, "母舰解体应触发慢动作时间缩放");

    for (let f = 0; f < 160 && !victoryFired; f++) {
        sim.stepFrame(CFG.FIXED_DT, [{}]);
    }
    assert.strictEqual(boss.deathBurstCount, 12, "应精确完成 12 连环大爆演出");
    assert.strictEqual(victoryFired, true, "12 连爆结束后应触发战役通关事件");
    assert.strictEqual(sim.victory, true);
    console.log("[PASS] 第 6 关终焉钢铁母舰: 三部位路由/85%减伤 + 传送带反转 + Phase3 165BPM + 12连爆慢动作通关全通");
}

// 3. 因果溯源 TrialTracker 5 大极难机甲试炼精准解锁验证
{
    const sim = new SimEngine({ seed: 5001 });
    const p = sim.players[0];
    assert.strictEqual(p.hasUnlockedForm(), false, "硬核底线：开局绝不白送变身机甲");
    assert.strictEqual(sim.tryTransformPlayer(p), false, "未解锁机甲时按变身键应拒绝变身");

    // 3.1 试炼 1：重装双足机甲（拆 120 砖 + 15 钢 + 单条油桶连锁 4 杀）
    for (let i = 0; i < 120; i++) sim.bus.emit("TILE_BROKEN", { type: "brick", playerIdx: 0 });
    for (let i = 0; i < 15; i++) sim.bus.emit("TILE_BROKEN", { type: "steel", playerIdx: 0 });
    const cid = sim.world.newChain(0, "barrel", sim.tick);
    sim.world.chains[cid].kills = 4;
    sim.bus.emit("ENEMY_KILLED", { enemy: { isBoss: false }, cause: "barrel", chainId: cid });
    assert.ok(sim.trials.unlocked.mech, "拆 120 砖 + 15 钢 + 连锁 4 杀应精准解锁重装双足机甲");
    assert.ok(p.unlockedForms.includes("mech"));

    // 3.2 试炼 2：悬浮雷霆战车（8 次水域导电/破冰沉敌 + 无伤速通一关）
    for (let i = 0; i < 8; i++) {
        sim.bus.emit("ENEMY_KILLED", { enemy: { isBoss: false }, cause: i % 2 === 0 ? "water_shock" : "ice_drown" });
    }
    sim.trials.stageDamageTaken = 0;
    sim.bus.emit("STAGE_CLEARED", { stage: 1, mode: CFG.LEVEL_MODE.ASSAULT });
    assert.ok(sim.trials.unlocked.hover, "8 水冰杀 + 无伤速通应精准解锁悬浮雷霆战车");

    // 3.3 试炼 3：攻城要塞巨炮（防护关基地满血无伤通关 + 击败第 3 关泰坦 Boss）
    sim.world.allyBaseHp = sim.world.allyBaseMaxHp;
    sim.bus.emit("STAGE_CLEARED", { stage: 2, mode: CFG.LEVEL_MODE.DEFEND });
    sim.bus.emit("ENEMY_KILLED", { enemy: { isBoss: true, enemyType: "boss_titan" }, cause: "bullet" });
    assert.ok(sim.trials.unlocked.siege, "满血守家 + 斩杀泰坦 Boss 应精准解锁攻城要塞巨炮");

    // 3.4 试炼 4：战地工程机甲（累计 15 次纯地形击杀，前面已有 1+8=9 次，再补 6 次地雷/炮台杀）
    for (let i = 0; i < 6; i++) {
        sim.bus.emit("ENEMY_KILLED", { enemy: { isBoss: false }, cause: i % 2 === 0 ? "mine" : "turret" });
    }
    assert.ok(sim.trials.unlocked.engineer, "纯地形累计 15 杀应精准解锁战地工程机甲");

    // 3.5 试炼 5：终极隐藏·像素神机（Lv.4 超武 + 无复活无伤斩杀 Boss）
    sim.bus.emit("WEAPON_AWAKENED", { weaponId: "cannon", branchKey: "A" });
    assert.ok(sim.trials.unlocked.god_mech, "持 Lv.4 超武 + 无复活无伤斩杀 Boss 应精准解锁终极像素神机");
    assert.strictEqual(p.unlockedForms.length, 5, "玩家应已全部解锁 5 大机甲形态");
    console.log("[PASS] TrialTracker 因果溯源 5 大极难机甲试炼精准解锁: mech/hover/siege/engineer/god_mech 100% 达标");
}

// 4. 硬核机甲实战机制断言：受击扣25%能 + 攻城要塞弹反敌弹 + 工程机甲修基地/布炮台 + 过载冲锋终结技
{
    const sim = new SimEngine({ seed: 4001 });
    sim.world.resetEmpty();
    sim.enemies = [];
    const p = sim.players[0];
    const pPos = sim.world.gridToWorld(10, 6);
    p.x = pPos.x; p.y = pPos.y; p.dir = CFG.DIR.UP;

    // 4.1 受击扣除精确 25% 能量
    p.energy = 80;
    sim.damageTank(p, 10, null, { cause: "bullet" });
    assert.strictEqual(p.energy, 55, "未变身受击应精确扣除 25% 变身能量 (80 -> 55)");

    // 4.2 攻城要塞护盾弹反敌方炮弹
    p.unlockForm("siege");
    assert.strictEqual(sim.tryTransformPlayer(p), true);
    const eb = sim.spawnBullet({ x: p.x, y: p.y + 16, vx: 0, vy: -260, damage: 20, range: 300, isEnemy: true });
    sim.stepFrame(CFG.FIXED_DT, [{}]);
    assert.strictEqual(eb.isEnemy, false, "攻城要塞应将敌方普通炮弹弹反为友方炮弹");
    assert.ok(eb.vy > 0, "弹反后炮弹应反向高速飞回");

    // 4.3 战地工程机甲修补老鹰基地 + 部署友方自动炮台
    sim.world.setTile(12, 1, T.BASE_ALLY, true);
    sim.world.allyBaseHp = 60;
    p.transformTimer = 0;
    p.unlockForm("engineer");
    sim.tryTransformPlayer(p);
    for (let f = 0; f < 60; f++) {
        sim.stepFrame(CFG.FIXED_DT, [{ fire: true }]);
    }
    assert.ok(sim.world.allyBaseHp > 60, "战地工程机甲应自动修补己方老鹰基地生命");
    let allyTurretCount = 0;
    for (let r = 0; r < CFG.ROWS; r++) {
        for (let c = 0; c < CFG.COLS; c++) {
            if (sim.world.grid[r][c].type === T.TURRET_ALLY) allyTurretCount++;
        }
    }
    assert.ok(allyTurretCount >= 1, "战地工程机甲开火应自动部署友方小炮台");

    // 4.4 变身中再按 K 触发过载冲锋终结技
    const yBeforeFinisher = p.y;
    const finEnemy = sim.spawnEnemy("scout", 10, 9);
    assert.strictEqual(sim.tryTransformPlayer(p), true, "变身中再按变身键应触发过载冲锋终结技");
    assert.strictEqual(p.isTransformed(), false, "释放终结技后应解除变身");
    assert.ok(p.y > yBeforeFinisher + 40, "过载冲锋应产生显著向前位移");
    assert.strictEqual(finEnemy.alive, false, "过载冲锋终结爆环应击杀前方敌坦");
    console.log("[PASS] 硬核机甲机制: 受击扣25%能 + 要塞弹反敌弹 + 工程修基地/布炮台 + 过载冲锋终结技全通");
}

// 5. 第 3 关通关 -> boss_core -> stage_clear -> 战地工坊休整站 -> 第 4 关完整战役链路
{
    const sim = new SimEngine({ seed: 3456 });
    sim.startStage(3);
    const boss = sim.getActiveBoss();
    const p = sim.players[0];
    p.hp = 50;
    sim.scrap = 100;

    // 击败第 3 关泰坦 Boss
    sim.damageTank(boss, 99999, p, { breakSteel: true });
    assert.strictEqual(sim.draftContext, "boss_core", "第 3 关 Boss 击败后应首先弹出 boss_core 晋升选卡");
    sim.pickRoguelikeCard(0);
    assert.strictEqual(sim.draftContext, "stage_clear", "领完 Boss 核心后应弹出第 3 关常规过关选卡");
    sim.pickRoguelikeCard(0);

    // 选完应自动进入战地工坊休整站！
    assert.strictEqual(sim.inWorkshop, true, "第 3 关通关选卡后应进入战地工坊休整站");
    const scrapBefore = sim.scrap;
    const hpBefore = p.hp;
    assert.strictEqual(sim.buyWorkshopItem(0), true, "应成功在工坊购买装甲紧急抢修");
    assert.strictEqual(sim.scrap, scrapBefore - 30);
    assert.ok(p.hp > hpBefore && p.shieldHp >= 40, "抢修应恢复生命并附加护盾");

    // 购买武器晋升锻造 -> 选完卡应无缝回到工坊
    assert.strictEqual(sim.buyWorkshopItem(1), true, "应成功在工坊购买武器晋升锻造");
    assert.strictEqual(sim.draftContext, "workshop_core");
    sim.pickRoguelikeCard(0);
    assert.strictEqual(sim.inWorkshop, true, "工坊锻造选卡完毕应返回工坊继续整备");

    // 离开工坊 ➔ 正式进军第 4 关！
    sim.leaveWorkshop();
    assert.strictEqual(sim.inWorkshop, false);
    assert.strictEqual(sim.stage, 4, "离开战地工坊后应无缝进入第 4 关");
    console.log(`[PASS] 第 3 关 Boss -> 核心选卡 -> 战地工坊修血/锻造 -> 第 4 关战役闭环全通 (${Date.now() - t0}ms)`);
}
