(function (global) {
    // 6 关浓缩魔鬼战役配置（羊了个羊式断崖上头难度曲线）
    var STAGES_DATA = [
        {
            stage: 1, mode: "ASSAULT", name: "进攻热身 · 突破前哨",
            totalEnemies: 6, maxConcurrent: 3, spawnInterval: 2.6,
            subPowers: 0, hpScale: 0.95,
            enemyWeights: { scout: 55, shield: 20, pyro: 25 },
            quotas: { barrels: 5, cryo: 2, tesla: 2, mines: 3, conveyors: 1, turretsEnemy: 1, turretsNeutral: 1, goldCrates: 1 }
        },
        {
            stage: 2, mode: "DEFEND", name: "防护初阵 · 守卫老鹰",
            totalEnemies: 9, maxConcurrent: 4, spawnInterval: 2.3,
            prepTime: 4.0, hpScale: 1.08,
            enemyWeights: { scout: 30, shield: 22, bomber: 22, pyro: 16, medic: 10 },
            quotas: { barrels: 5, cryo: 2, tesla: 2, mines: 4, conveyors: 2, turretsEnemy: 0, turretsNeutral: 2, goldCrates: 1 }
        },
        {
            stage: 3, mode: "BOSS", bossId: "boss_titan", name: "鬼门关 · 泰坦重装堡垒",
            totalEnemies: 4, maxConcurrent: 3, spawnInterval: 4.2,
            hpScale: 1.25,
            enemyWeights: { scout: 30, bomber: 25, pyro: 20, sniper: 15, medic: 10 },
            quotas: { barrels: 6, cryo: 2, tesla: 2, mines: 5, conveyors: 2, turretsEnemy: 1, turretsNeutral: 1, goldCrates: 1 }
        },
        {
            stage: 4, mode: "ASSAULT", name: "要塞强攻 · 破盾潜入",
            totalEnemies: 11, maxConcurrent: 5, spawnInterval: 2.0,
            subPowers: 2, hpScale: 1.38,
            enemyWeights: { scout: 16, shield: 18, bomber: 14, pyro: 14, sniper: 16, mortar: 12, medic: 10 },
            quotas: { barrels: 6, cryo: 2, tesla: 2, mines: 6, conveyors: 3, turretsEnemy: 2, turretsNeutral: 1, goldCrates: 2 }
        },
        {
            stage: 5, mode: "DEFEND", name: "绝望防线 · 地狱总攻",
            totalEnemies: 14, maxConcurrent: 5, spawnInterval: 1.75,
            prepTime: 4.0, hpScale: 1.52,
            enemyWeights: { scout: 14, shield: 18, bomber: 18, pyro: 12, sniper: 14, mortar: 14, medic: 10 },
            quotas: { barrels: 6, cryo: 3, tesla: 3, mines: 7, conveyors: 3, turretsEnemy: 0, turretsNeutral: 2, goldCrates: 1 }
        },
        {
            stage: 6, mode: "BOSS", bossId: "boss_mothership", name: "终极魔鬼战 · 终焉母舰",
            totalEnemies: 6, maxConcurrent: 4, spawnInterval: 3.6,
            hpScale: 1.65,
            enemyWeights: { scout: 15, shield: 15, bomber: 20, sniper: 20, mortar: 15, medic: 15 },
            quotas: { barrels: 7, cryo: 2, tesla: 2, mines: 6, conveyors: 4, turretsEnemy: 2, turretsNeutral: 1, goldCrates: 2 }
        }
    ];

    global.STAGES_DATA = STAGES_DATA;
    if (typeof module !== "undefined" && module.exports) {
        module.exports = STAGES_DATA;
    }
})(typeof window !== "undefined" ? window : global);
