// Node.js 无头（Headless）Phase 4 自动化压测：版本化存档 + 三大图鉴 + 4款底盘 + 滞后角摇杆 + NES 4声道 BGM
const assert = require("assert");
const path = require("path");

const root = path.join(__dirname, "..");
require(path.join(root, "src/core/prng.js"));
require(path.join(root, "src/core/eventBus.js"));
require(path.join(root, "src/core/saveManager.js"));
require(path.join(root, "src/core/trialTracker.js"));
require(path.join(root, "src/data/config.js"));
require(path.join(root, "src/data/weaponsData.js"));
require(path.join(root, "src/data/enemiesData.js"));
require(path.join(root, "src/data/stagesData.js"));
require(path.join(root, "src/view/audioEngine.js"));
require(path.join(root, "src/sim/physics.js"));
require(path.join(root, "src/sim/tileWorld.js"));
require(path.join(root, "src/sim/mapGenerator.js"));
require(path.join(root, "src/sim/flowField.js"));
require(path.join(root, "src/sim/weaponPipeline.js"));
require(path.join(root, "src/sim/bossController.js"));
require(path.join(root, "src/sim/simEngine.js"));
require(path.join(root, "src/input/inputManager.js"));

const t0 = Date.now();

// 1. 4 款差异化成就底盘开局校验
{
    SaveManager.reset();
    for (const cid of CFG.CHASSIS_IDS) {
        const cfg = CFG.CHASSIS[cid];
        const sim = new SimEngine({ seed: 4444, chassisId: cid, noSave: true });
        const p = sim.players[0];
        assert.strictEqual(p.chassisId, cid);
        assert.strictEqual(p.maxHp, cfg.maxHp, `${cid} 最大生命应为 ${cfg.maxHp}`);
        assert.strictEqual(p.baseSpeed, cfg.speed, `${cid} 移速应为 ${cfg.speed}`);
        assert.strictEqual(p.weapons[0].id, cfg.startWeapon, `${cid} 初始武器应为 ${cfg.startWeapon}`);
        assert.strictEqual(p.energy, cfg.startEnergy, `${cid} 初始能量应为 ${cfg.startEnergy}`);
        assert.strictEqual(sim.scrap, cfg.startScrap, `${cid} 初始齿轮应为 ${cfg.startScrap}`);
    }
    console.log("[PASS] 4 款差异化初始底盘 (standard/ghost/sapper/overdrive) 属性与起始构筑校验通过");
}

// 2. 版本化存档 + 三大图鉴 (12超武/5机甲/9敌军) + 成就自动解锁底盘 + 专属通关勋章战报
{
    SaveManager.reset();
    assert.strictEqual(SaveManager.data.version, 1);
    assert.strictEqual(SaveManager.selectChassis("ghost"), false, "未解锁底盘不可选用");

    const sim = new SimEngine({ seed: 7777, chassisId: "standard", isDaily: true });
    assert.strictEqual(SaveManager.data.stats.runs, 1);

    // 模拟到达第 3 关 -> 自动成就解锁「疾风幽灵号」
    sim.startStage(3);
    assert.strictEqual(SaveManager.data.unlockedChassis.ghost, true, "到达第 3 关应自动解锁疾风幽灵号");
    assert.strictEqual(SaveManager.selectChassis("ghost"), true, "解锁后应能切换选用疾风幽灵号");

    // 模拟纯地形击杀 15 台敌坦 -> 自动解锁「战地工程机甲」图鉴与「爆破工兵号」底盘
    for (let i = 0; i < 15; i++) {
        const en = sim.spawnEnemy("scout", 5, 5);
        sim.damageTank(en, 9999, sim.players[0], { cause: "mine" });
    }
    assert.strictEqual(SaveManager.data.codex.mechs.engineer, true, "战地工程机甲应写入机甲图鉴");
    assert.strictEqual(SaveManager.data.unlockedChassis.sapper, true, "累计 15 纯地形杀应自动解锁爆破工兵号");

    // 模拟觉醒 Lv.4 超武 -> 写入超武兵器谱 + 解锁「过载实验号」底盘
    const p = sim.players[0];
    p.weapons[0] = { id: "cannon", level: 3, branch: "A", awakeId: null };
    p.mods.rapid = 1;
    sim.openDraft("weapon_core");
    assert.strictEqual(sim.pendingCards[0].type, "weapon_awake");
    sim.pickRoguelikeCard(0);
    assert.strictEqual(SaveManager.data.codex.superWeapons.metal_storm, true, "金色超武应写入兵器谱图鉴");
    assert.strictEqual(SaveManager.data.unlockedChassis.overdrive, true, "觉醒超武应自动解锁过载实验号");

    // 模拟第 6 关通关生成 S 级像素通关勋章战报
    sim.stage = 6;
    sim.score = 9200;
    sim.elapsed = 195;
    sim.onStageVictory();
    assert.ok(sim.lastReport, "通关应生成专属勋章战报");
    assert.strictEqual(sim.lastReport.victory, true);
    assert.strictEqual(sim.lastReport.rank, "S", "通关且持超武高分应评为 S 级勋章");
    assert.ok(sim.lastReport.awakeNames.includes("金属风暴火神炮"));
    assert.strictEqual(SaveManager.data.stats.clears, 1);
    assert.strictEqual(SaveManager.data.stats.dailyBestScore, 9200);

    // 验证持久化 reload 一致性
    SaveManager._loaded = false;
    SaveManager.load();
    assert.strictEqual(SaveManager.data.stats.clears, 1);
    assert.strictEqual(SaveManager.data.codex.superWeapons.metal_storm, true);
    assert.strictEqual(SaveManager.data.unlockedChassis.overdrive, true);

    const summary = SaveManager.getCodexSummary();
    assert.ok(summary.superWeapons >= 1 && summary.mechs >= 1 && summary.enemies >= 1);
    console.log("[PASS] 版本化存档 + 三大图鉴持久化 + 4底盘成就自动解锁 + S级像素通关勋章战报全通");
}

// 3. 手机掌机四向滑控摇杆：12px 死区 + ±8° 滞后角防 45° 斜角抽搐精确数学断言
{
    // 3.1 死区：距离 < 12px 必须返回 -1
    assert.strictEqual(InputManager.computeStickDir(0, 0, -1), -1);
    assert.strictEqual(InputManager.computeStickDir(8, 8, CFG.DIR.UP), -1, "距中心 ~11.3px < 12px 应保持死区 -1");

    // 3.2 正常四向判定
    assert.strictEqual(InputManager.computeStickDir(0, 30, -1), CFG.DIR.UP);
    assert.strictEqual(InputManager.computeStickDir(30, 0, -1), CFG.DIR.RIGHT);
    assert.strictEqual(InputManager.computeStickDir(0, -30, -1), CFG.DIR.DOWN);
    assert.strictEqual(InputManager.computeStickDir(-30, 0, -1), CFG.DIR.LEFT);

    // 3.3 ±8° 滞后角防抽搐验证：
    // 当前方向为 UP (90°)，手指晃动跨过 45° 到达 42°（距 UP 偏角 48° <= 45°+8°=53°）➔ 必须稳稳保持 UP！
    const deg42 = 42 * Math.PI / 180;
    assert.strictEqual(
        InputManager.computeStickDir(Math.cos(deg42) * 35, Math.sin(deg42) * 35, CFG.DIR.UP),
        CFG.DIR.UP,
        "从 UP 偏至 42° 处于 ±8° 滞后防抽搐带内，必须保持 UP"
    );
    // 手指继续偏转至 35°（距 UP 偏角 55° > 53°）➔ 干脆切换为 RIGHT！
    const deg35 = 35 * Math.PI / 180;
    assert.strictEqual(
        InputManager.computeStickDir(Math.cos(deg35) * 35, Math.sin(deg35) * 35, CFG.DIR.UP),
        CFG.DIR.RIGHT,
        "从 UP 偏至 35° 超出 53° 滞后阈值，应切换为 RIGHT"
    );
    // 从 RIGHT (0°) 晃回 48°（距 RIGHT 偏角 48° <= 53°）➔ 稳定保持 RIGHT！
    const deg48 = 48 * Math.PI / 180;
    assert.strictEqual(
        InputManager.computeStickDir(Math.cos(deg48) * 35, Math.sin(deg48) * 35, CFG.DIR.RIGHT),
        CFG.DIR.RIGHT,
        "从 RIGHT 偏至 48° 处于滞后带内，应保持 RIGHT 不来回抖动"
    );

    // 3.4 自动连射合并验证
    global.cc = { KEY: { j: 74, space: 32, w: 87, a: 65, s: 83, d: 68, up: 38, down: 40, left: 37, right: 39, k: 75, l: 76, q: 81, v: 86, m: 77, n: 78, enter: 13 } };
    const im = new InputManager(false);
    im.autoFire = false;
    assert.strictEqual(im.consumeFrameInputs()[0].fire, false);
    im.toggleAutoFire();
    assert.strictEqual(im.consumeFrameInputs()[0].fire, true, "开启自动连射后未按键也应持续开火");
    console.log("[PASS] 手机掌机算法: 12px 死区 + ±8° 滞后角防45°斜角抽搐 + 自动连射验证通过");
}

// 4. NES 4 声道 Lookahead 芯片音乐引擎动态 BPM 与静音模式自检
{
    AudioEngine.init();
    AudioEngine.setMode("battle");
    assert.strictEqual(AudioEngine.bpm, 128, "常规战役 BGM 应为 128 BPM");
    AudioEngine.setMode("boss");
    assert.strictEqual(AudioEngine.bpm, 150, "Boss 战 BGM 应提速至 150 BPM");
    AudioEngine.setMode("boss_p3");
    assert.strictEqual(AudioEngine.bpm, 165, "终焉母舰 P3 BGM 应飙速至 165 BPM");
    const muted = AudioEngine.toggleMute();
    assert.strictEqual(AudioEngine.isMuted(), muted);
    assert.strictEqual(SaveManager.getSettings().bgmMuted, muted, "音乐静音偏好应持久化到存档");
    AudioEngine.toggleMute();
    console.log(`[PASS] NES 4 声道 Lookahead BGM 引擎 (128/150/165 BPM + 偏好持久化) 自检通过 (${Date.now() - t0}ms)`);
}
