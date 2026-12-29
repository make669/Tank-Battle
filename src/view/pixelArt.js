var PixelArt = (function () {
    var textures = {};

    function makeTex(w, h, drawFn, makeWhiteFlash) {
        var canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        var ctx = canvas.getContext("2d");
        ctx.imageSmoothingEnabled = false;
        drawFn(ctx, w, h);

        var tex = new cc.Texture2D();
        tex.initWithElement(canvas);
        tex.handleLoadedTexture();
        if (tex.setAliasTexParameters) tex.setAliasTexParameters();

        var whiteTex = null;
        if (makeWhiteFlash) {
            var wc = document.createElement("canvas");
            wc.width = w;
            wc.height = h;
            var wctx = wc.getContext("2d");
            wctx.imageSmoothingEnabled = false;
            wctx.drawImage(canvas, 0, 0);
            wctx.globalCompositeOperation = "source-in";
            wctx.fillStyle = "#ffffff";
            wctx.fillRect(0, 0, w, h);
            whiteTex = new cc.Texture2D();
            whiteTex.initWithElement(wc);
            whiteTex.handleLoadedTexture();
            if (whiteTex.setAliasTexParameters) whiteTex.setAliasTexParameters();
        }

        return { tex: tex, white: whiteTex };
    }

    function register(key, w, h, drawFn, withFlash) {
        var res = makeTex(w, h, drawFn, !!withFlash);
        textures[key] = res.tex;
        if (res.white) textures[key + "_white"] = res.white;
    }

    function px(ctx, x, y, w, h, color) {
        ctx.fillStyle = color;
        ctx.fillRect(x, y, w, h);
    }

    function drawTankBase(ctx, main, dark, light, turret, stripe, extraFn) {
        px(ctx, 2, 3, 7, 26, "#22262e");
        px(ctx, 23, 3, 7, 26, "#22262e");
        for (var y = 4; y < 28; y += 4) {
            px(ctx, 3, y, 5, 2, "#495057");
            px(ctx, 24, y, 5, 2, "#495057");
        }
        px(ctx, 8, 5, 16, 22, dark);
        px(ctx, 9, 6, 14, 20, main);
        px(ctx, 10, 7, 12, 4, light);
        px(ctx, 11, 22, 10, 3, "#1b1f27");
        if (stripe) px(ctx, 10, 19, 12, 2, stripe);
        px(ctx, 11, 10, 10, 10, dark);
        px(ctx, 12, 11, 8, 8, turret);
        px(ctx, 13, 12, 4, 3, light);
        px(ctx, 14, 1, 4, 11, "#1e222a");
        px(ctx, 15, 1, 2, 10, "#e9ecef");
        px(ctx, 13, 0, 6, 2, "#ced4da");
        if (extraFn) extraFn(ctx);
    }

    function init() {
        // 0. 静态合批整张 800x480 地板（1 次 Draw Call 替代 375 次！）
        register("board_floor", CFG.BOARD_W, CFG.BOARD_H, function (ctx, w, h) {
            px(ctx, 0, 0, w, h, "#191e28");
            for (var r = 0; r < CFG.ROWS; r++) {
                for (var c = 0; c < CFG.COLS; c++) {
                    var x = c * CFG.TILE, y = r * CFG.TILE;
                    px(ctx, x, y, CFG.TILE, 1, "#202736");
                    px(ctx, x, y, 1, CFG.TILE, "#202736");
                    px(ctx, x + 8, y + 12, 2, 2, "#232a3a");
                    px(ctx, x + 22, y + 24, 2, 2, "#232a3a");
                }
            }
        });

        // 1. 砖墙（满血 / 受损）
        register("brick", 32, 32, function (ctx) {
            px(ctx, 0, 0, 32, 32, "#4a2511");
            for (var r = 0; r < 4; r++) {
                var off = (r % 2) * 8;
                for (var x = -8; x < 32; x += 16) {
                    px(ctx, x + off + 1, r * 8 + 1, 14, 6, "#b84a27");
                    px(ctx, x + off + 1, r * 8 + 1, 14, 2, "#d96b38");
                }
            }
        });
        register("brick_dmg", 32, 32, function (ctx) {
            px(ctx, 0, 0, 32, 32, "#191e28");
            px(ctx, 2, 2, 12, 6, "#9e3c1f");
            px(ctx, 17, 4, 13, 6, "#b84a27");
            px(ctx, 4, 12, 14, 6, "#8c3218");
            px(ctx, 19, 14, 10, 6, "#a44022");
            px(ctx, 2, 22, 12, 7, "#b84a27");
            px(ctx, 16, 23, 13, 6, "#7a2a14");
            px(ctx, 14, 8, 3, 14, "#12151c");
        });

        // 2. 钢墙
        register("steel", 32, 32, function (ctx) {
            px(ctx, 0, 0, 32, 32, "#495057");
            px(ctx, 2, 2, 28, 28, "#adb5bd");
            px(ctx, 4, 4, 24, 24, "#ced4da");
            px(ctx, 6, 6, 20, 20, "#8d99ae");
            px(ctx, 8, 8, 16, 16, "#e9ecef");
            px(ctx, 4, 4, 3, 3, "#343a40"); px(ctx, 25, 4, 3, 3, "#343a40");
            px(ctx, 4, 25, 3, 3, "#343a40"); px(ctx, 25, 25, 3, 3, "#343a40");
        });

        // 3. 三种环境机关罐：红色油桶 / 蓝色液氮罐 / 黄色高压电箱
        register("barrel", 32, 32, function (ctx) {
            px(ctx, 5, 3, 22, 26, "#780000");
            px(ctx, 7, 5, 18, 22, "#d62828");
            px(ctx, 7, 10, 18, 4, "#fcbf49");
            px(ctx, 7, 18, 18, 4, "#fcbf49");
            px(ctx, 12, 11, 8, 10, "#1d1d1d");
            px(ctx, 14, 13, 4, 6, "#ffea00");
            px(ctx, 9, 2, 14, 3, "#adb5bd");
        });
        register("cryo_tank", 32, 32, function (ctx) {
            px(ctx, 5, 3, 22, 26, "#023e8a");
            px(ctx, 7, 5, 18, 22, "#00b4d8");
            px(ctx, 9, 7, 14, 18, "#90e0ef");
            px(ctx, 14, 9, 4, 14, "#ffffff");
            px(ctx, 9, 14, 14, 4, "#ffffff");
            px(ctx, 9, 2, 14, 3, "#caf0f8");
        });
        register("tesla_box", 32, 32, function (ctx) {
            px(ctx, 3, 3, 26, 26, "#2b2d42");
            px(ctx, 5, 5, 22, 22, "#ffd166");
            px(ctx, 7, 7, 18, 18, "#1b263b");
            // 像素闪电图标
            px(ctx, 15, 8, 6, 4, "#72efdd");
            px(ctx, 12, 12, 8, 4, "#72efdd");
            px(ctx, 14, 16, 6, 4, "#ffffff");
            px(ctx, 12, 20, 4, 4, "#72efdd");
        });

        // 4. 草丛 / 燃烧草丛 / 水面 / 冰桥 / 可破坏木桥
        register("grass", 32, 32, function (ctx) {
            px(ctx, 2, 4, 8, 8, "#2d6a4f"); px(ctx, 12, 2, 10, 10, "#40916c");
            px(ctx, 22, 6, 8, 8, "#2d6a4f"); px(ctx, 4, 14, 12, 10, "#52b788");
            px(ctx, 16, 12, 12, 12, "#2d6a4f"); px(ctx, 8, 22, 10, 8, "#40916c");
            px(ctx, 20, 20, 10, 10, "#52b788"); px(ctx, 6, 6, 3, 3, "#74c69d");
        });
        register("fire_grass", 32, 32, function (ctx) {
            px(ctx, 2, 16, 28, 14, "#6a040f"); px(ctx, 4, 10, 10, 18, "#dc2f02");
            px(ctx, 14, 6, 12, 22, "#f48c06"); px(ctx, 8, 14, 16, 12, "#ffba08");
            px(ctx, 14, 16, 6, 8, "#ffffff");
        });
        register("water", 32, 32, function (ctx) {
            px(ctx, 0, 0, 32, 32, "#023e8a"); px(ctx, 0, 0, 32, 28, "#0077b6");
            px(ctx, 4, 6, 10, 3, "#48cae4"); px(ctx, 18, 14, 10, 3, "#48cae4");
            px(ctx, 6, 23, 12, 3, "#90e0ef");
        });
        register("ice", 32, 32, function (ctx) {
            px(ctx, 0, 0, 32, 32, "#90e0ef"); px(ctx, 2, 2, 28, 28, "#caf0f8");
            px(ctx, 4, 6, 12, 3, "#ffffff"); px(ctx, 16, 18, 10, 3, "#ffffff");
            px(ctx, 0, 0, 32, 2, "#48cae4"); px(ctx, 0, 30, 32, 2, "#48cae4");
        });
        register("bridge", 32, 32, function (ctx) {
            px(ctx, 0, 0, 32, 32, "#0077b6");
            px(ctx, 2, 0, 28, 32, "#6f4518");
            for (var y = 1; y < 32; y += 6) {
                px(ctx, 3, y, 26, 4, "#a47148");
                px(ctx, 3, y, 26, 1, "#d4a373");
            }
            px(ctx, 2, 0, 3, 32, "#4a2c0f");
            px(ctx, 27, 0, 3, 32, "#4a2c0f");
        });

        // 5. 传送带（朝上模板，渲染时按方向旋转）
        register("conveyor", 32, 32, function (ctx) {
            px(ctx, 0, 0, 32, 32, "#2b2d42");
            px(ctx, 2, 0, 28, 32, "#3a405a");
            px(ctx, 2, 0, 3, 32, "#ffd166");
            px(ctx, 27, 0, 3, 32, "#ffd166");
            // 向上双像素箭头
            px(ctx, 14, 5, 4, 4, "#4cc9f0"); px(ctx, 10, 9, 12, 3, "#4cc9f0");
            px(ctx, 14, 18, 4, 4, "#4cc9f0"); px(ctx, 10, 22, 12, 3, "#4cc9f0");
        });

        // 6. 地雷（正常 / 踩中红闪）
        register("mine", 32, 32, function (ctx) {
            px(ctx, 8, 8, 16, 16, "#2b2d42");
            px(ctx, 10, 10, 12, 12, "#495057");
            px(ctx, 14, 14, 4, 4, "#ff4d6d");
            px(ctx, 6, 14, 2, 4, "#adb5bd"); px(ctx, 24, 14, 2, 4, "#adb5bd");
            px(ctx, 14, 6, 4, 2, "#adb5bd"); px(ctx, 14, 24, 4, 2, "#adb5bd");
        });
        register("mine_armed", 32, 32, function (ctx) {
            px(ctx, 7, 7, 18, 18, "#d90429");
            px(ctx, 10, 10, 12, 12, "#ffbe0b");
            px(ctx, 13, 13, 6, 6, "#ffffff");
        });

        // 7. 地图自动炮台（敌方 / 休眠中立 / 友方）& 副电站 & 黄金箱
        function drawTurret(ctx, baseCol, topCol, dotCol) {
            px(ctx, 3, 3, 26, 26, "#1b263b");
            px(ctx, 5, 5, 22, 22, baseCol);
            px(ctx, 9, 9, 14, 14, topCol);
            px(ctx, 13, 13, 6, 6, dotCol);
            px(ctx, 14, 2, 4, 9, "#e9ecef");
        }
        register("turret_enemy", 32, 32, function (ctx) { drawTurret(ctx, "#6a040f", "#d90429", "#ffbe0b"); });
        register("turret_neutral", 32, 32, function (ctx) { drawTurret(ctx, "#495057", "#8d99ae", "#ffd166"); });
        register("turret_ally", 32, 32, function (ctx) { drawTurret(ctx, "#023e8a", "#00b4d8", "#72efdd"); });

        register("sub_power", 32, 32, function (ctx) {
            px(ctx, 2, 2, 28, 28, "#10002b");
            px(ctx, 5, 5, 22, 22, "#3c096c");
            px(ctx, 9, 9, 14, 14, "#4cc9f0");
            px(ctx, 12, 12, 8, 8, "#ffffff");
            px(ctx, 3, 3, 5, 5, "#ff4d6d"); px(ctx, 24, 3, 5, 5, "#ff4d6d");
            px(ctx, 3, 24, 5, 5, "#ff4d6d"); px(ctx, 24, 24, 5, 5, "#ff4d6d");
        });
        register("crate_gold", 32, 32, function (ctx) {
            px(ctx, 3, 3, 26, 26, "#7f4f24");
            px(ctx, 5, 5, 22, 22, "#ffb703");
            px(ctx, 7, 7, 18, 18, "#ffd166");
            px(ctx, 13, 9, 6, 14, "#ffffff");
            px(ctx, 9, 13, 14, 6, "#ffffff");
        });

        // 8. 基地
        register("base_ally", 32, 32, function (ctx) {
            px(ctx, 0, 0, 32, 32, "#1b263b"); px(ctx, 2, 2, 28, 28, "#415a77");
            px(ctx, 12, 5, 8, 6, "#ffd166"); px(ctx, 5, 11, 22, 8, "#ffd166");
            px(ctx, 8, 19, 16, 6, "#f4a261"); px(ctx, 13, 12, 6, 6, "#ffffff");
        });
        register("base_enemy", 32, 32, function (ctx) {
            px(ctx, 0, 0, 32, 32, "#2b0912"); px(ctx, 2, 2, 28, 28, "#6a040f");
            px(ctx, 6, 6, 20, 20, "#d00000"); px(ctx, 10, 10, 12, 12, "#ffba08");
            px(ctx, 13, 13, 6, 6, "#ffffff");
        });

        // 9. 玩家（4 款成就差异化底盘调色板）& 7 大战术敌军兵种（全部预编译纯白受击剪影！）
        register("p1", 32, 32, function (ctx) { drawTankBase(ctx, "#38b000", "#1b4332", "#70e000", "#52b788", "#ffd166"); }, true);
        register("p1_standard", 32, 32, function (ctx) { drawTankBase(ctx, "#38b000", "#1b4332", "#70e000", "#52b788", "#ffd166"); }, true);
        register("p1_ghost", 32, 32, function (ctx) { drawTankBase(ctx, "#00b4d8", "#023e8a", "#90e0ef", "#48cae4", "#ffffff"); }, true);
        register("p1_sapper", 32, 32, function (ctx) { drawTankBase(ctx, "#e85d04", "#6a040f", "#ffba08", "#f48c06", "#ffffff"); }, true);
        register("p1_overdrive", 32, 32, function (ctx) { drawTankBase(ctx, "#9d4edd", "#3c096c", "#e0aaff", "#c77dff", "#72efdd"); }, true);
        register("p2", 32, 32, function (ctx) { drawTankBase(ctx, "#0096c7", "#023e8a", "#48cae4", "#00b4d8", "#ffd166"); }, true);

        register("enemy_scout", 32, 32, function (ctx) { drawTankBase(ctx, "#f4a261", "#9c4a1a", "#ffd6a5", "#e76f51", "#2b2d42"); }, true);
        register("enemy_shield", 32, 32, function (ctx) {
            drawTankBase(ctx, "#8d99ae", "#343a40", "#edf2f4", "#6c757d", "#ef233c", function (c) {
                // 车头厚重防爆重盾
                px(c, 4, 0, 24, 5, "#e9ecef");
                px(c, 6, 1, 20, 3, "#4cc9f0");
            });
        }, true);
        register("enemy_bomber", 32, 32, function (ctx) {
            drawTankBase(ctx, "#d90429", "#590d22", "#ff758f", "#ffbe0b", "#ffffff", function (c) {
                px(c, 10, 2, 12, 7, "#ffbe0b");
                px(c, 13, 3, 6, 5, "#ff0000");
            });
        }, true);
        register("enemy_pyro", 32, 32, function (ctx) { drawTankBase(ctx, "#e85d04", "#6a040f", "#faa307", "#dc2f02", "#ffea00"); }, true);
        register("enemy_sniper", 32, 32, function (ctx) {
            drawTankBase(ctx, "#9d0208", "#370617", "#ff4d6d", "#2b2d42", "#ff4d6d", function (c) {
                px(c, 14, 0, 4, 14, "#ff4d6d");
                px(c, 15, 0, 2, 12, "#ffffff");
            });
        }, true);
        register("enemy_mortar", 32, 32, function (ctx) {
            drawTankBase(ctx, "#7209b7", "#3a0ca3", "#b5179e", "#560bad", "#f72585", function (c) {
                px(c, 11, 2, 10, 10, "#240046");
                px(c, 13, 4, 6, 6, "#f72585");
            });
        }, true);
        register("enemy_medic", 32, 32, function (ctx) {
            drawTankBase(ctx, "#00b4d8", "#023e8a", "#caf0f8", "#ffffff", "#00f5d4", function (c) {
                px(c, 14, 11, 4, 8, "#00b4d8");
                px(c, 12, 13, 8, 4, "#00b4d8");
            });
        }, true);

        // Boss 贴图
        function drawBossHull(ctx, main, accent) {
            px(ctx, 2, 4, 13, 56, "#1a1d24"); px(ctx, 49, 4, 13, 56, "#1a1d24");
            for (var y = 6; y < 58; y += 6) { px(ctx, 4, y, 9, 3, "#495057"); px(ctx, 51, y, 9, 3, "#495057"); }
            px(ctx, 14, 8, 36, 48, "#370617"); px(ctx, 16, 10, 32, 44, main);
            // 车头重甲条 + 尾部发光红弱点散热口
            px(ctx, 14, 6, 36, 5, "#e9ecef");
            px(ctx, 22, 50, 20, 6, "#ffbe0b");
            px(ctx, 20, 20, 24, 22, "#212529"); px(ctx, 22, 22, 20, 18, accent);
            px(ctx, 28, 0, 8, 22, "#212529"); px(ctx, 30, 0, 4, 20, "#f8f9fa");
            px(ctx, 18, 6, 5, 16, "#ffb703"); px(ctx, 41, 6, 5, 16, "#ffb703");
        }
        register("enemy_boss_titan", 64, 64, function (ctx) { drawBossHull(ctx, "#a4133c", "#d90429"); }, true);
        register("enemy_boss_mothership", 64, 64, function (ctx) { drawBossHull(ctx, "#5a189a", "#ff4d6d"); }, true);

        // 10. 变身机甲形态
        register("form_mech", 36, 36, function (ctx) {
            px(ctx, 2, 10, 9, 16, "#2b2d42"); px(ctx, 3, 11, 7, 14, "#ff9f1c");
            px(ctx, 25, 10, 9, 16, "#2b2d42"); px(ctx, 26, 11, 7, 14, "#ff9f1c");
            px(ctx, 4, 2, 4, 10, "#ced4da"); px(ctx, 28, 2, 4, 10, "#ced4da");
            px(ctx, 10, 8, 16, 20, "#1d2230"); px(ctx, 11, 9, 14, 18, "#ff9f1c");
            px(ctx, 13, 12, 10, 10, "#e71d36"); px(ctx, 14, 10, 8, 4, "#00f5d4");
        }, true);
        register("form_hover", 36, 36, function (ctx) {
            px(ctx, 6, 8, 24, 20, "#0b2545"); px(ctx, 8, 6, 20, 22, "#00b4d8");
            px(ctx, 12, 4, 12, 24, "#90e0ef"); px(ctx, 2, 12, 5, 14, "#00f5d4");
            px(ctx, 29, 12, 5, 14, "#00f5d4"); px(ctx, 15, 0, 6, 8, "#ffffff");
        }, true);
        register("form_siege", 36, 36, function (ctx) {
            px(ctx, 1, 2, 6, 6, "#6c757d"); px(ctx, 29, 2, 6, 6, "#6c757d");
            px(ctx, 1, 28, 6, 6, "#6c757d"); px(ctx, 29, 28, 6, 6, "#6c757d");
            px(ctx, 6, 6, 24, 24, "#2b2d42"); px(ctx, 8, 8, 20, 20, "#d90429");
            px(ctx, 11, 11, 14, 14, "#ffd166"); px(ctx, 13, 0, 10, 14, "#343a40");
            px(ctx, 15, 0, 6, 12, "#ff4d6d");
        }, true);
        register("form_engineer", 36, 36, function (ctx) {
            px(ctx, 3, 6, 7, 24, "#2b2d42"); px(ctx, 26, 6, 7, 24, "#2b2d42");
            px(ctx, 4, 8, 5, 20, "#ffbe0b"); px(ctx, 27, 8, 5, 20, "#ffbe0b");
            px(ctx, 9, 8, 18, 20, "#1b4332"); px(ctx, 11, 10, 14, 16, "#38b000");
            px(ctx, 13, 12, 10, 10, "#70e000"); px(ctx, 15, 14, 6, 6, "#ffffff");
            px(ctx, 15, 0, 6, 10, "#ffd166"); px(ctx, 2, 12, 4, 10, "#00f5d4"); px(ctx, 30, 12, 4, 10, "#00f5d4");
        }, true);
        register("form_god_mech", 40, 40, function (ctx) {
            // 光翼 + 金白蓝终极高达
            px(ctx, 0, 10, 8, 22, "#4cc9f0"); px(ctx, 32, 10, 8, 22, "#4cc9f0");
            px(ctx, 2, 12, 6, 18, "#ffd166"); px(ctx, 32, 12, 6, 18, "#ffd166");
            px(ctx, 9, 8, 22, 24, "#1d3557"); px(ctx, 11, 10, 18, 20, "#f8f9fa");
            px(ctx, 13, 12, 14, 14, "#ffd166"); px(ctx, 16, 14, 8, 8, "#00f5d4");
            px(ctx, 17, 0, 6, 14, "#ffffff"); px(ctx, 15, 1, 10, 4, "#ffd166");
        }, true);

        // 11. 掉落物 & 通用像素块
        register("drop_heal", 20, 20, function (ctx) {
            px(ctx, 2, 2, 16, 16, "#1b4332"); px(ctx, 3, 3, 14, 14, "#ffffff");
            px(ctx, 8, 5, 4, 10, "#38b000"); px(ctx, 5, 8, 10, 4, "#38b000");
        });
        register("drop_energy", 20, 20, function (ctx) {
            px(ctx, 4, 2, 12, 16, "#023e8a"); px(ctx, 6, 4, 8, 12, "#00f5d4");
            px(ctx, 8, 6, 4, 8, "#ffffff");
        });
        register("drop_core", 24, 24, function (ctx) {
            px(ctx, 4, 4, 16, 16, "#7f4f24");
            px(ctx, 6, 2, 12, 20, "#ff9f1c");
            px(ctx, 2, 6, 20, 12, "#ff9f1c");
            px(ctx, 6, 6, 12, 12, "#ffd166");
            px(ctx, 9, 9, 6, 6, "#ffffff");
            px(ctx, 10, 4, 4, 3, "#fff3b0");
            px(ctx, 10, 17, 4, 3, "#fff3b0");
        });
        register("white", 8, 8, function (ctx) { px(ctx, 0, 0, 8, 8, "#ffffff"); });
    }

    return {
        init: init,
        get: function (key) { return textures[key] || textures.white; },
        sprite: function (key) { return new cc.Sprite(textures[key] || textures.white); }
    };
})();
