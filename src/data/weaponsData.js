(function (global) {
    // 6 大基础武器 × Lv.1~4 完整四阶晋升树（12 分支进化 + 12 金色超武觉醒）
    var MOD_TITLES = {
        mod_triple: "三叉齐射",
        mod_pierce: "穿甲核心",
        mod_bounce: "弹性装甲弹",
        mod_blast: "高爆破片",
        mod_rapid: "极速装填",
        mod_damage: "重炮膛线",
        mod_turbo: "涡轮履带",
        mod_armor: "复合装甲",
        mod_vamp: "战场回收"
    };

    var WEAPONS_DATA = {
        cannon: {
            id: "cannon",
            name: "穿甲主炮",
            shortName: "穿甲",
            color: "#ffd166",
            desc: "经典均衡炮弹，拆砖稳健",
            lv1: {
                fireMode: "projectile", pattern: "single", count: 1,
                cooldown: 0.34, speed: 370, damage: 28, range: 520,
                bounces: 0, pierce: 0, breakSteel: false, size: 6,
                hooks: []
            },
            lv2: {
                name: "双联重炮", shortName: "双联",
                desc: "双管并行重炮弹，拆墙与压制倍增",
                patch: { pattern: "parallel", count: 2, cooldown: 0.32, speed: 400, damage: 24, range: 550, size: 6 }
            },
            branches: {
                A: {
                    key: "A", id: "gatling", name: "重型加特林", shortName: "加特林", color: "#ffbe0b",
                    desc: "极速倾泻重机炮弹流，高速泼水拆砖压制",
                    resonanceMod: "mod_rapid",
                    patch: { pattern: "single", count: 1, spread: 0.08, jitter: 0.08, cooldown: 0.11, speed: 470, damage: 17, range: 510, size: 5, hooks: [] },
                    awake: {
                        id: "metal_storm", name: "金属风暴火神炮", shortName: "金属风暴", color: "#ffe066",
                        desc: "金色超武：三联超高速破钢火神弹瀑，瞬融砖墙与敌群",
                        patch: { pattern: "fan", count: 3, spread: 0.11, jitter: 0.05, cooldown: 0.085, speed: 560, damage: 21, range: 570, pierce: 1, breakSteel: true, size: 6, hooks: [] }
                    }
                },
                B: {
                    key: "B", id: "sniper_cannon", name: "穿甲狙击炮", shortName: "穿甲狙", color: "#ff9f1c",
                    desc: "超高速重型穿甲弹，贯通钢墙与整排敌军",
                    resonanceMod: "mod_pierce",
                    patch: { pattern: "single", count: 1, cooldown: 0.56, speed: 690, damage: 64, range: 760, pierce: 4, breakSteel: true, size: 8, hooks: ["railgun_shockwave"] },
                    awake: {
                        id: "orbital_railgun", name: "天基轨道电磁炮", shortName: "轨道电磁", color: "#ffd166",
                        desc: "金色超武：超高弹速电磁重炮，穿透全图钢墙并沿途引爆电磁冲击波",
                        patch: { pattern: "single", count: 1, cooldown: 0.52, speed: 840, damage: 108, range: 920, pierce: 99, breakSteel: true, blast: true, blastRadius: 56, isTesla: true, size: 10, hooks: ["railgun_shockwave", "zeus_smite"] }
                    }
                }
            }
        },

        ricochet: {
            id: "ricochet",
            name: "跳弹加农",
            shortName: "跳弹",
            color: "#4cc9f0",
            desc: "墙面高速反弹，每次弹射增伤30%",
            lv1: {
                fireMode: "projectile", pattern: "single", count: 1,
                cooldown: 0.36, speed: 400, damage: 24, range: 760,
                bounces: 3, pierce: 0, breakSteel: false, size: 6,
                hooks: []
            },
            lv2: {
                name: "合金弹球", shortName: "合金球",
                desc: "高弹性合金炮弹，弹射+2次、弹速与伤害全面提升",
                patch: { cooldown: 0.33, speed: 445, damage: 30, range: 920, bounces: 5, size: 7 }
            },
            branches: {
                A: {
                    key: "A", id: "split_star", name: "分裂星弹", shortName: "分裂星", color: "#48bfe3",
                    desc: "撞墙按反射角 ±22° 一分二裂变，织成满屏跳弹弹幕",
                    resonanceMod: "mod_triple",
                    patch: { cooldown: 0.38, speed: 430, damage: 26, range: 860, bounces: 4, splitDepth: 2, size: 7, hooks: ["split_on_wall"] },
                    awake: {
                        id: "starfall_barrage", name: "星穹万弹归宗", shortName: "万弹归宗", color: "#ffd166",
                        desc: "金色超武：三联星弹撞墙持续裂变，弹射后自动制导锁敌收割",
                        patch: { pattern: "fan", count: 3, spread: 0.22, cooldown: 0.36, speed: 465, damage: 30, range: 1020, bounces: 5, splitDepth: 2, size: 7, hooks: ["split_on_wall", "homing_bounce"] }
                    }
                },
                B: {
                    key: "B", id: "heavy_orb", name: "重锤巨球", shortName: "重锤球", color: "#5390d9",
                    desc: "越飞越大的重金属巨球，强力击退敌坦并碾碎砖墙",
                    resonanceMod: "mod_blast",
                    patch: { cooldown: 0.48, speed: 340, damage: 42, range: 880, bounces: 4, pierce: 2, size: 10, knockback: 38, hooks: ["grow_and_knockback"] },
                    awake: {
                        id: "gravity_meteor", name: "引力破城陨球", shortName: "引力陨球", color: "#ffbe0b",
                        desc: "金色超武：巨型引力陨球飞行吸扯敌群，撞墙引爆破城震荡波",
                        patch: { cooldown: 0.46, speed: 360, damage: 58, range: 1050, bounces: 5, pierce: 5, breakSteel: true, blast: true, blastRadius: 64, size: 13, knockback: 46, gravityRadius: 110, hooks: ["grow_and_knockback", "gravity_pull"] }
                    }
                }
            }
        },

        laser: {
            id: "laser",
            name: "聚能激光",
            shortName: "激光",
            color: "#ff4d6d",
            desc: "瞬间DDA直线光束，可熔穿砖墙与钢墙",
            lv1: {
                fireMode: "laser", pattern: "single", count: 1,
                cooldown: 0.62, speed: 0, damage: 46, range: 540,
                bounces: 0, pierce: 99, breakSteel: true, laserWidth: 7,
                hooks: []
            },
            lv2: {
                name: "切割光束", shortName: "切割光",
                desc: "增宽聚能光束，大幅提升穿透威力与射程",
                patch: { cooldown: 0.54, damage: 64, range: 640, laserWidth: 10, breakSteel: true }
            },
            branches: {
                A: {
                    key: "A", id: "prism_laser", name: "棱镜折射炮", shortName: "棱镜炮", color: "#f72585",
                    desc: "命中钢墙从精确DDA交点按 ±45° 裂变子射线，隔墙折角秒杀",
                    resonanceMod: "mod_bounce",
                    patch: { cooldown: 0.56, damage: 56, range: 560, laserWidth: 8, breakSteel: false, prismReflect: true, prismDepth: 2, prismWays: 2, prismDamageSteel: false, hooks: ["prism_reflect"] },
                    awake: {
                        id: "prismatic_deathray", name: "七彩折射死光", shortName: "七彩死光", color: "#ffbe0b",
                        desc: "金色超武：命中钢墙三向七彩折射裂变（直反+±45°），全图光学反射清屏",
                        patch: { cooldown: 0.48, damage: 76, range: 660, laserWidth: 10, breakSteel: false, prismReflect: true, prismDepth: 2, prismWays: 3, prismDamageSteel: false, prismRainbow: true, hooks: ["prism_reflect"] }
                    }
                },
                B: {
                    key: "B", id: "thermal_beam", name: "热熔持续射线", shortName: "热熔剑", color: "#ff5400",
                    desc: "高频灼热熔断射线，穿透钢墙同时点燃草丛、融化冰桥",
                    resonanceMod: "mod_damage",
                    patch: { cooldown: 0.24, damage: 34, range: 540, laserWidth: 13, breakSteel: true, isFire: true, hooks: ["laser_burn"] },
                    awake: {
                        id: "solar_flare", name: "太阳耀斑湮灭束", shortName: "太阳耀斑", color: "#ffd166",
                        desc: "金色超武：超宽太阳耀斑毁灭光柱，熔穿万物并在沿途引爆灼热火海",
                        patch: { cooldown: 0.26, damage: 58, range: 720, laserWidth: 22, breakSteel: true, isFire: true, solarFlare: true, hooks: ["laser_burn", "solar_flare"] }
                    }
                }
            }
        },

        flame: {
            id: "flame",
            name: "烈焰喷射",
            shortName: "烈焰",
            color: "#ff7b00",
            desc: "高频火焰喷流，点草丛、融冰桥、引爆油桶",
            lv1: {
                fireMode: "projectile", pattern: "single", count: 1,
                cooldown: 0.13, speed: 260, damage: 14, range: 190,
                bounces: 0, pierce: 1, breakSteel: false, isFire: true, size: 9,
                hooks: []
            },
            lv2: {
                name: "凝固汽油弹", shortName: "汽油弹",
                desc: "高温粘性火流，射程更远且沿途留火灼烧",
                patch: { cooldown: 0.12, speed: 290, damage: 19, range: 245, pierce: 2, size: 10, hooks: ["napalm_trail"] }
            },
            branches: {
                A: {
                    key: "A", id: "napalm_wall", name: "凝固汽油墙", shortName: "汽油墙", color: "#fb5607",
                    desc: "沿途铺设持久燃烧火海封路，持续灼烧敌坦并融化冰桥",
                    resonanceMod: "mod_turbo",
                    patch: { pattern: "fan", count: 2, spread: 0.22, cooldown: 0.15, speed: 280, damage: 21, range: 270, pierce: 3, isFire: true, size: 11, napalmDur: 4.5, napalmDps: 24, hooks: ["napalm_trail"] },
                    awake: {
                        id: "scorched_overlord", name: "焦土炼狱领主", shortName: "焦土领主", color: "#ffbe0b",
                        desc: "金色超武：三向炼狱火浪席卷全场，铺设大面积高伤持久焦土火海",
                        patch: { pattern: "fan", count: 3, spread: 0.24, cooldown: 0.12, speed: 325, damage: 28, range: 350, pierce: 5, isFire: true, size: 13, napalmDur: 5.5, napalmDps: 36, napalmRadius: 34, hooks: ["napalm_trail"] }
                    }
                },
                B: {
                    key: "B", id: "dragon_breath", name: "爆燃火龙炮", shortName: "火龙炮", color: "#ff6d00",
                    desc: "中距爆燃火龙弹，命中或到达射程尽头引爆高爆火环",
                    resonanceMod: "mod_blast",
                    patch: { pattern: "single", count: 1, cooldown: 0.40, speed: 350, damage: 46, range: 360, pierce: 0, isFire: true, blast: true, blastRadius: 62, size: 11, hooks: ["meteor_expire"] },
                    awake: {
                        id: "doomsday_meteor", name: "末日陨星炎龙", shortName: "末日炎龙", color: "#ffd166",
                        desc: "金色超武：末日陨星火龙炮，落点爆发3×3毁灭高爆并铺设熊熊火海",
                        patch: { pattern: "single", count: 1, cooldown: 0.36, speed: 390, damage: 78, range: 450, pierce: 0, breakSteel: true, isFire: true, blast: true, blastRadius: 88, size: 14, napalmDur: 5.0, napalmDps: 38, napalmRadius: 46, hooks: ["meteor_expire"] }
                    }
                }
            }
        },

        tesla: {
            id: "tesla",
            name: "磁暴电弧",
            shortName: "磁暴",
            color: "#72efdd",
            desc: "链式电击敌人，击中水面全水域导电麻痹",
            lv1: {
                fireMode: "projectile", pattern: "single", count: 1,
                cooldown: 0.42, speed: 390, damage: 26, range: 350,
                bounces: 0, pierce: 0, breakSteel: false, isTesla: true, chainJumps: 2, size: 6,
                hooks: ["tesla_chain"]
            },
            lv2: {
                name: "高压特斯拉", shortName: "高压电",
                desc: "高压电弧跳跃次数提升至4段，麻痹时间更长",
                patch: { cooldown: 0.38, speed: 420, damage: 34, range: 400, chainJumps: 4, stunDur: 1.0, size: 7, hooks: ["tesla_chain"] }
            },
            branches: {
                A: {
                    key: "A", id: "plasma_orb", name: "雷神电浆球", shortName: "电浆球", color: "#48cae4",
                    desc: "慢速穿行雷神电浆球，每0.22秒对96px内敌坦与水面持续劈雷",
                    resonanceMod: "mod_triple",
                    patch: { cooldown: 0.62, speed: 125, damage: 26, range: 420, pierce: 99, isTesla: true, size: 12, auraRadius: 96, auraInterval: 0.22, auraDamage: 24, hooks: ["plasma_aura"] },
                    awake: {
                        id: "storm_matrix", name: "风暴雷池矩阵", shortName: "风暴雷池", color: "#ffd166",
                        desc: "金色超武：三颗高压电浆球结成移动雷池矩阵，高频雷暴席卷陆地与水域",
                        patch: { pattern: "fan", count: 3, spread: 0.32, cooldown: 0.56, speed: 145, damage: 34, range: 500, pierce: 99, isTesla: true, size: 13, auraRadius: 118, auraInterval: 0.16, auraDamage: 34, hooks: ["plasma_aura"] }
                    }
                },
                B: {
                    key: "B", id: "chain_storm", name: "高压链闪枪", shortName: "链闪枪", color: "#80ffdb",
                    desc: "超高弹速瞬发链闪，最多6段广域跳跃麻痹全群敌军",
                    resonanceMod: "mod_pierce",
                    patch: { cooldown: 0.34, speed: 580, damage: 42, range: 470, pierce: 1, isTesla: true, chainJumps: 6, chainRange: 175, stunDur: 1.3, size: 7, hooks: ["tesla_chain"] },
                    awake: {
                        id: "zeus_judgment", name: "宙斯裁决天雷", shortName: "宙斯天雷", color: "#ffd166",
                        desc: "金色超武：8段贯通狂雷，每次命中引动裁决天雷轰击并击碎钢墙",
                        patch: { cooldown: 0.30, speed: 680, damage: 60, range: 560, pierce: 3, breakSteel: true, isTesla: true, chainJumps: 8, chainRange: 210, stunDur: 1.7, size: 9, hooks: ["tesla_chain", "zeus_smite"] }
                    }
                }
            }
        },

        frost: {
            id: "frost",
            name: "寒冰冷冻",
            shortName: "寒冰",
            color: "#90e0ef",
            desc: "减速敌坦，将水面冻成冰桥通行",
            lv1: {
                fireMode: "projectile", pattern: "single", count: 1,
                cooldown: 0.38, speed: 350, damage: 22, range: 430,
                bounces: 0, pierce: 0, breakSteel: false, isFrost: true, freezeBuild: 40, size: 6,
                hooks: ["frost_build"]
            },
            lv2: {
                name: "极寒冰矛", shortName: "冰矛",
                desc: "穿透极寒冰矛，高速叠加冻结值将敌坦封为冰雕",
                patch: { cooldown: 0.34, speed: 410, damage: 30, range: 490, pierce: 1, freezeBuild: 60, size: 7, hooks: ["frost_build"] }
            },
            branches: {
                A: {
                    key: "A", id: "frost_nova", name: "冰雕碎裂新星", shortName: "碎裂新星", color: "#00b4d8",
                    desc: "极速冻结敌坦，击杀冻结目标8向爆裂冰刺二次清场",
                    resonanceMod: "mod_blast",
                    patch: { cooldown: 0.34, speed: 430, damage: 34, range: 500, pierce: 1, isFrost: true, freezeBuild: 85, shatterCount: 8, shatterDamage: 28, size: 8, hooks: ["frost_build", "frost_shatter"] },
                    awake: {
                        id: "absolute_zero", name: "绝对零度崩解", shortName: "绝对零度", color: "#ffd166",
                        desc: "金色超武：一击冰封敌坦，命中触发霜爆、击杀8向极寒冰刺连锁崩解",
                        patch: { cooldown: 0.28, speed: 480, damage: 52, range: 580, pierce: 2, isFrost: true, blast: true, blastRadius: 58, freezeBuild: 120, shatterCount: 8, shatterDamage: 46, alwaysShatter: true, size: 9, hooks: ["frost_build", "frost_shatter"] }
                    }
                },
                B: {
                    key: "B", id: "bridge_builder", name: "极地造桥者", shortName: "造桥者", color: "#ade8f4",
                    desc: "宽幅冻结沿途3格水面造桥，并铺设极速冰道掌控战场",
                    resonanceMod: "mod_rapid",
                    patch: { pattern: "fan", count: 2, spread: 0.16, cooldown: 0.32, speed: 390, damage: 28, range: 500, pierce: 1, isFrost: true, freezeBuild: 55, wideFreeze: 1, size: 8, hooks: ["frost_build", "wide_bridge"] },
                    awake: {
                        id: "eternal_glacier", name: "凛冬永冻冰川", shortName: "永冻冰川", color: "#ffd166",
                        desc: "金色超武：极速三向冰川风暴，大范围冻水成桥、冰封全场并破钢贯通",
                        patch: { pattern: "fan", count: 3, spread: 0.18, cooldown: 0.22, speed: 450, damage: 42, range: 600, pierce: 3, breakSteel: true, isFrost: true, freezeBuild: 90, wideFreeze: 2, shatterCount: 6, shatterDamage: 30, size: 9, hooks: ["frost_build", "wide_bridge", "frost_shatter"] }
                    }
                }
            }
        }
    };

    WEAPONS_DATA.IDS = ["cannon", "ricochet", "laser", "flame", "tesla", "frost"];
    WEAPONS_DATA.MOD_TITLES = MOD_TITLES;

    // 根据武器槽位 { id, level, branch, awakeId } 获取展示信息
    WEAPONS_DATA.getDisplayInfo = function (wState) {
        if (typeof wState === "string") wState = { id: wState, level: 1, branch: null, awakeId: null };
        var id = (wState && wState.id) || "cannon";
        var def = WEAPONS_DATA[id] || WEAPONS_DATA.cannon;
        var level = (wState && wState.level) || 1;
        var branchKey = wState && wState.branch;
        var br = (branchKey && def.branches) ? def.branches[branchKey] : null;

        if (level >= 4 && br && br.awake) {
            return {
                id: id, level: 4, branch: branchKey, awakeId: br.awake.id,
                name: br.awake.name, shortName: br.awake.shortName,
                color: br.awake.color || "#ffd166", desc: br.awake.desc,
                tierLabel: "★超武", stars: "★★★★", isAwake: true,
                resonanceMod: br.resonanceMod, resonanceModTitle: MOD_TITLES[br.resonanceMod] || ""
            };
        }
        if (level >= 3 && br) {
            return {
                id: id, level: 3, branch: branchKey, awakeId: null,
                name: br.name, shortName: br.shortName,
                color: br.color || def.color, desc: br.desc,
                tierLabel: "Lv.3", stars: "★★★", isAwake: false,
                resonanceMod: br.resonanceMod, resonanceModTitle: MOD_TITLES[br.resonanceMod] || "",
                awakeName: br.awake.name
            };
        }
        if (level >= 2) {
            return {
                id: id, level: 2, branch: null, awakeId: null,
                name: def.lv2.name, shortName: def.lv2.shortName,
                color: def.color, desc: def.lv2.desc,
                tierLabel: "Lv.2", stars: "★★", isAwake: false
            };
        }
        return {
            id: id, level: 1, branch: null, awakeId: null,
            name: def.name, shortName: def.shortName,
            color: def.color, desc: def.desc,
            tierLabel: "Lv.1", stars: "★", isAwake: false
        };
    };

    // 获取某个词条对应的所有超武共鸣配方（供选卡底部配方提示使用）
    WEAPONS_DATA.getRecipesForMod = function (modId) {
        var list = [];
        for (var i = 0; i < WEAPONS_DATA.IDS.length; i++) {
            var wid = WEAPONS_DATA.IDS[i];
            var def = WEAPONS_DATA[wid];
            var keys = ["A", "B"];
            for (var k = 0; k < keys.length; k++) {
                var br = def.branches[keys[k]];
                if (br && br.resonanceMod === modId) {
                    list.push({
                        weaponId: wid,
                        weaponName: def.name,
                        branchKey: keys[k],
                        branchName: br.name,
                        awakeId: br.awake.id,
                        awakeName: br.awake.name,
                        modId: modId,
                        modTitle: MOD_TITLES[modId] || modId
                    });
                }
            }
        }
        return list;
    };

    // 遍历全部 36 种武器态（6 Lv.1 + 6 Lv.2 + 12 Lv.3 + 12 Lv.4），供回归压测与图鉴使用
    WEAPONS_DATA.getAllStates = function () {
        var all = [];
        for (var i = 0; i < WEAPONS_DATA.IDS.length; i++) {
            var wid = WEAPONS_DATA.IDS[i];
            var def = WEAPONS_DATA[wid];
            all.push({ id: wid, level: 1, branch: null, awakeId: null });
            all.push({ id: wid, level: 2, branch: null, awakeId: null });
            all.push({ id: wid, level: 3, branch: "A", awakeId: null });
            all.push({ id: wid, level: 3, branch: "B", awakeId: null });
            all.push({ id: wid, level: 4, branch: "A", awakeId: def.branches.A.awake.id });
            all.push({ id: wid, level: 4, branch: "B", awakeId: def.branches.B.awake.id });
        }
        return all;
    };

    global.WEAPONS_DATA = WEAPONS_DATA;
    if (typeof module !== "undefined" && module.exports) {
        module.exports = WEAPONS_DATA;
    }
})(typeof window !== "undefined" ? window : global);
