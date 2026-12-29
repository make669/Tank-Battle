(function (global) {
    var CFG = {
        W: 960,
        H: 540,
        TILE: 32,
        COLS: 25,
        ROWS: 15,
        BOARD_X: 80,
        BOARD_Y: 12,
        BOARD_W: 25 * 32, // 800
        BOARD_H: 15 * 32, // 480
        FIXED_DT: 1 / 60,

        DIR: {
            UP: 0,
            RIGHT: 1,
            DOWN: 2,
            LEFT: 3
        },

        DIR_VEC: [
            { x: 0, y: 1 },   // UP
            { x: 1, y: 0 },   // RIGHT
            { x: 0, y: -1 },  // DOWN
            { x: -1, y: 0 }   // LEFT
        ],

        TILE_TYPE: {
            EMPTY: 0,
            BRICK: 1,
            STEEL: 2,
            BARREL: 3,       // 红色油桶：3x3 连锁大爆
            GRASS: 4,        // 草丛：隐身，可被点燃蔓延
            WATER: 5,        // 水面：阻挡坦克，可导电/冻冰桥
            ICE: 6,          // 冰桥：滑行惯性，遇火融化沉敌
            FIRE_GRASS: 7,   // 燃烧草丛：持续灼烧+蔓延
            BASE_ALLY: 8,    // 己方老鹰基地
            BASE_ENEMY: 9,   // 敌方指挥部核心
            BRIDGE: 10,      // 可破坏木桥（架在水上，炸毁还原为水面！）
            CONVEYOR_U: 11,  // 传送带（上）
            CONVEYOR_R: 12,  // 传送带（右）
            CONVEYOR_D: 13,  // 传送带（下）
            CONVEYOR_L: 14,  // 传送带（左）
            MINE: 15,        // 地雷：踩中 0.5s 嘀嘀红闪后爆炸，可远程引爆
            CRYO_TANK: 16,   // 蓝色液氮罐：打爆寒霜冲击+冻周围水面成冰桥
            TESLA_BOX: 17,   // 黄色高压电箱：打爆脉冲麻痹+触发邻水全水域导电
            TURRET_ENEMY: 18,// 敌方自动哨戒炮
            TURRET_NEUTRAL: 19, // 休眠可占领中立炮台
            TURRET_ALLY: 20, // 已激活友方自动炮台
            SUB_POWER: 21,   // 敌方副电站（摧毁后解除敌方核心护盾）
            CRATE_GOLD: 22   // 黄金武器补给箱（常藏于钢墙后）
        },

        LEVEL_MODE: {
            ASSAULT: "ASSAULT",
            DEFEND: "DEFEND",
            BOSS: "BOSS"
        },

        CONVEYOR_SPEED: 62,

        WEAPONS: {
            cannon: {
                id: "cannon", name: "穿甲主炮", shortName: "穿甲", color: "#ffd166",
                cooldown: 0.34, speed: 370, damage: 28, range: 520, bounces: 0, pierce: 0, breakSteel: false,
                desc: "经典均衡炮弹，拆砖稳健"
            },
            ricochet: {
                id: "ricochet", name: "跳弹加农", shortName: "跳弹", color: "#4cc9f0",
                cooldown: 0.36, speed: 400, damage: 24, range: 760, bounces: 3, pierce: 0, breakSteel: false,
                desc: "墙面高速反弹，每次弹射增伤30%"
            },
            laser: {
                id: "laser", name: "聚能激光", shortName: "激光", color: "#ff4d6d",
                cooldown: 0.62, speed: 0, damage: 46, range: 480, bounces: 0, pierce: 99, breakSteel: true,
                desc: "瞬间DDA直线光束，可熔穿砖墙与钢墙"
            },
            flame: {
                id: "flame", name: "烈焰喷射", shortName: "烈焰", color: "#ff7b00",
                cooldown: 0.13, speed: 260, damage: 14, range: 185, bounces: 0, pierce: 1, breakSteel: false,
                desc: "高频火焰喷流，点草丛、融冰桥、引爆油桶"
            },
            tesla: {
                id: "tesla", name: "磁暴电弧", shortName: "磁暴", color: "#72efdd",
                cooldown: 0.42, speed: 390, damage: 26, range: 350, bounces: 0, pierce: 0, breakSteel: false,
                desc: "链式电击敌人，击中水面全水域导电麻痹"
            },
            frost: {
                id: "frost", name: "寒冰冷冻", shortName: "寒冰", color: "#90e0ef",
                cooldown: 0.38, speed: 350, damage: 22, range: 430, bounces: 0, pierce: 0, breakSteel: false,
                desc: "减速敌坦，将水面冻成冰桥通行"
            }
        },

        FORMS: {
            mech: {
                id: "mech", name: "重装双足机甲", shortName: "重装", color: "#ff9f1c",
                duration: 10.5, speedMult: 1.08, damageReduce: 0.55, crushWalls: true, hoverWater: false,
                trialDesc: "单局拆120砖+15钢，且单次连锁爆杀≥4敌"
            },
            hover: {
                id: "hover", name: "悬浮雷霆战车", shortName: "雷霆", color: "#4cc9f0",
                duration: 10.0, speedMult: 1.55, damageReduce: 0.45, crushWalls: false, hoverWater: true,
                trialDesc: "水域导电/破冰杀≥8敌，且无伤速通一关"
            },
            siege: {
                id: "siege", name: "攻城要塞巨炮", shortName: "要塞", color: "#ff4d6d",
                duration: 9.5, speedMult: 0.85, damageReduce: 0.72, crushWalls: true, hoverWater: false, deflectBullets: true,
                trialDesc: "防护关基地满血通关，且击败第3关泰坦Boss"
            },
            engineer: {
                id: "engineer", name: "战地工程机甲", shortName: "工程", color: "#70e000",
                duration: 11.0, speedMult: 1.02, damageReduce: 0.50, crushWalls: false, hoverWater: false, repairAura: true,
                trialDesc: "仅靠地雷/机关罐/炮台/地形累计击杀≥15敌"
            },
            god_mech: {
                id: "god_mech", name: "像素神机·终焉高达", shortName: "神机", color: "#ffd166",
                duration: 12.0, speedMult: 1.32, damageReduce: 0.78, crushWalls: true, hoverWater: true, deflectBullets: true,
                trialDesc: "持Lv.4金色超武且无复活无伤斩杀Boss"
            }
        },

        CHASSIS: {
            standard: {
                id: "standard", name: "标准铁甲号", shortName: "铁甲", color: "#70e000",
                maxHp: 130, speed: 152, startWeapon: "cannon", startEnergy: 25, startScrap: 0, startMods: {},
                desc: "经典全能重坦，稳健攻防，穿甲主炮开局",
                unlockHint: "初始可用"
            },
            ghost: {
                id: "ghost", name: "疾风幽灵号", shortName: "幽灵", color: "#4cc9f0",
                maxHp: 105, speed: 180, startWeapon: "ricochet", startEnergy: 25, startScrap: 0, startMods: { bounce: 1 },
                desc: "高机动游击底盘，跳弹加农开局，天生弹射+2",
                unlockHint: "到达第3关 或 完成1次无伤速通解锁"
            },
            sapper: {
                id: "sapper", name: "爆破工兵号", shortName: "工兵", color: "#ff7b00",
                maxHp: 145, speed: 142, startWeapon: "flame", startEnergy: 20, startScrap: 30, startMods: { blast: 1 },
                desc: "重甲拆迁专精，烈焰开局+高爆破片+30齿轮",
                unlockHint: "累计纯地形击杀≥15敌 解锁"
            },
            overdrive: {
                id: "overdrive", name: "过载实验号", shortName: "过载", color: "#c77dff",
                maxHp: 115, speed: 158, startWeapon: "tesla", startEnergy: 50, startScrap: 10, startMods: { turbo: 1 },
                desc: "高能电弧底盘，磁暴开局+涡轮充能+50初能",
                unlockHint: "觉醒任意Lv.4金色超武 或 击败Boss解锁"
            }
        },
        CHASSIS_IDS: ["standard", "ghost", "sapper", "overdrive"],

        ROGUELIKE_CARDS: [
            { id: "wp_ricochet", type: "weapon", weaponId: "ricochet", rarity: "rare", title: "跳弹加农炮", desc: "解锁武器：墙面反弹3次，越弹越疼" },
            { id: "wp_laser", type: "weapon", weaponId: "laser", rarity: "epic", title: "聚能激光炮", desc: "解锁武器：DDA直线光束，熔穿砖墙钢墙" },
            { id: "wp_flame", type: "weapon", weaponId: "flame", rarity: "rare", title: "烈焰喷射器", desc: "解锁武器：点草丛、融冰沉敌、引爆油桶" },
            { id: "wp_tesla", type: "weapon", weaponId: "tesla", rarity: "epic", title: "磁暴电弧枪", desc: "解锁武器：链式电击，全水域导电麻痹" },
            { id: "wp_frost", type: "weapon", weaponId: "frost", rarity: "rare", title: "寒冰冷冻炮", desc: "解锁武器：减速敌坦，冻水面造冰桥" },
            { id: "mod_triple", type: "mod", rarity: "epic", title: "三叉齐射", desc: "主武器每次发射额外+2发扇形炮弹" },
            { id: "mod_pierce", type: "mod", rarity: "rare", title: "穿甲核心", desc: "炮弹穿透+1，并可直接击碎钢墙" },
            { id: "mod_bounce", type: "mod", rarity: "common", title: "弹性装甲弹", desc: "所有炮弹墙面弹射次数+2" },
            { id: "mod_blast", type: "mod", rarity: "rare", title: "高爆破片", desc: "命中产生范围爆炸，炸碎周边砖墙" },
            { id: "mod_rapid", type: "mod", rarity: "common", title: "极速装填", desc: "全武器射速+25%，弹速+15%" },
            { id: "mod_damage", type: "mod", rarity: "common", title: "重炮膛线", desc: "全武器伤害+30%" },
            { id: "mod_armor", type: "mod", rarity: "common", title: "复合装甲", desc: "最大生命+40并恢复50点生命" },
            { id: "mod_turbo", type: "mod", rarity: "common", title: "涡轮履带", desc: "移速+20%，能量获取+35%" },
            { id: "mod_vamp", type: "mod", rarity: "rare", title: "战场回收", desc: "击杀敌坦恢复5点生命与8点能量" }
        ]
    };

    CFG.isConveyor = function (t) {
        return t >= CFG.TILE_TYPE.CONVEYOR_U && t <= CFG.TILE_TYPE.CONVEYOR_L;
    };

    CFG.conveyorDir = function (t) {
        return t - CFG.TILE_TYPE.CONVEYOR_U; // 0:U, 1:R, 2:D, 3:L
    };

    global.CFG = CFG;
    if (typeof module !== "undefined" && module.exports) {
        module.exports = CFG;
    }
})(typeof window !== "undefined" ? window : global);
