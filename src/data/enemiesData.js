(function (global) {
    // 7 大战术敌军兵种 + 2 大 Boss 配置
    var ENEMIES_DATA = {
        scout: {
            id: "scout", name: "侦察快车", role: "flank",
            hp: 42, speed: 126, fireCd: 1.45, bulletSpeed: 295, damage: 13,
            score: 100, energy: 14, size: 26, color: "#f4a261"
        },
        shield: {
            id: "shield", name: "重甲盾坦", role: "frontline",
            hp: 135, speed: 64, fireCd: 1.85, bulletSpeed: 245, damage: 22,
            frontArmorMult: 0.25, // 正面盾牌减伤 75%！
            score: 240, energy: 24, size: 26, color: "#adb5bd"
        },
        bomber: {
            id: "bomber", name: "爆破自爆车", role: "suicide",
            hp: 58, speed: 112, fireCd: 99, bulletSpeed: 0, damage: 55,
            blastRadius: 68, score: 190, energy: 20, size: 26, color: "#ff4d6d"
        },
        pyro: {
            id: "pyro", name: "烈焰工兵车", role: "pyro",
            hp: 76, speed: 88, fireCd: 1.25, bulletSpeed: 255, damage: 15,
            isPyro: true, score: 185, energy: 18, size: 26, color: "#ff7b00"
        },
        sniper: {
            id: "sniper", name: "激光狙击坦", role: "sniper",
            hp: 68, speed: 74, fireCd: 2.6, lockTime: 1.2, damage: 34,
            preferredMinDist: 180, preferredMaxDist: 340,
            score: 260, energy: 26, size: 26, color: "#e63946"
        },
        mortar: {
            id: "mortar", name: "迫击炮轰炸车", role: "mortar",
            hp: 78, speed: 62, fireCd: 3.1, shellFlightTime: 1.35, blastRadius: 56, damage: 30,
            preferredMinDist: 190, preferredMaxDist: 380,
            score: 270, energy: 26, size: 26, color: "#9b5de5"
        },
        medic: {
            id: "medic", name: "战地维修车", role: "medic",
            hp: 82, speed: 92, fireCd: 2.2, healAmount: 20, healRange: 130,
            bulletSpeed: 240, damage: 10,
            score: 250, energy: 24, size: 26, color: "#00f5d4"
        },
        boss_titan: {
            id: "boss_titan", name: "泰坦重装堡垒", role: "boss",
            hp: 760, speed: 56, fireCd: 1.15, bulletSpeed: 275, damage: 24,
            frontArmorMult: 0.2, backCritMult: 2.0,
            score: 1500, energy: 65, size: 54, isBoss: true, color: "#e63946"
        },
        boss_mothership: {
            id: "boss_mothership", name: "终焉钢铁母舰", role: "boss",
            hp: 1100, speed: 46, fireCd: 0.95, bulletSpeed: 290, damage: 26,
            score: 3000, energy: 100, size: 58, isBoss: true, color: "#d90429"
        }
    };

    global.ENEMIES_DATA = ENEMIES_DATA;
    if (typeof module !== "undefined" && module.exports) {
        module.exports = ENEMIES_DATA;
    }
})(typeof window !== "undefined" ? window : global);
