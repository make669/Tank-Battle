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

    let active = 0;
    function setTheme(stage) {
        if (stage === active) return;
        active = stage;
        register("board_floor", CFG.BOARD_W, CFG.BOARD_H, (ctx) => {
            let art = PixelTheme(ctx, stage);
            for (let x = 0; x < CFG.COLS; x++)
                for (let y = 0; y < CFG.ROWS; y++)
                    art.sprite(x * CFG.TILE, y * CFG.TILE, CFG.TILE, () => art.ground(x, y));
        });
        const keys = [
            "",
            "brick",
            "steel",
            "barrel",
            "grass",
            "water",
            "ice",
            "fire_grass",
            "base_ally",
            "base_enemy",
            "bridge",
            "conveyor",
            "",
            "",
            "",
            "mine",
            "cryo_tank",
            "tesla_box",
            "turret_enemy",
            "turret_neutral",
            "turret_ally",
            "sub_power",
            "crate_gold"
        ];
        keys.forEach((key, id) => {
            if (!key) return;
            let count = [5, 7, 11, 22].includes(id) ? 8 : 1;
            for (let t = 0; t < count; t++)
                register(key + (t ? "_" + t : ""), 32, 32, (ctx) => {
                    let a = PixelTheme(ctx, stage, t);
                    a.sprite(0, 0, 32, () => a.themed(id, true));
                });
        });
        register("brick_inner", 32, 32, (ctx) => {
            let a = PixelTheme(ctx, stage);
            a.sprite(0, 0, 32, () => a.themed(CFG.TILE_TYPE.BRICK, false));
        });
        register("brick_dmg", 32, 32, (ctx) => {
            let a = PixelTheme(ctx, stage);
            a.sprite(0, 0, 32, () => {
                a.themed(1, true);
                a.l(10, 0, 6, 6, a.K, 2);
                a.l(7, 6, 10, 9, a.K, 2);
                a.l(10, 10, 5, 14, a.K, 2);
            });
        });
    }
    function init() {
        setTheme(1);
        let units = [
            "p1_standard",
            "p1_ghost",
            "p1_sapper",
            "p1_overdrive",
            "p2",
            ...Object.keys(ENEMIES_DATA).map((id) => "enemy_" + id),
            ...Object.keys(CFG.FORMS).map((id) => "form_" + id),
            "fusion"
        ];
        units.forEach((key, i) => {
            let size = i === 12 || i === 13 ? 64 : i >= 18 ? 40 : i >= 14 ? 36 : 32;
            register(
                key,
                size,
                size,
                (ctx) => {
                    let a = PixelTheme(ctx);
                    a.sprite(0, 0, size, () => a.tank(i));
                },
                true
            );
        });
        textures.p1 = textures.p1_standard;
        ["drop_heal", "drop_energy", "drop_core"].forEach((k, i) => {
            let s = i === 2 ? 24 : 20;
            register(k, s, s, (ctx) => {
                let a = PixelTheme(ctx);
                a.sprite(0, 0, s, () => a.drop(i));
            });
        });
        register("mine_armed", 32, 32, (ctx) => {
            let a = PixelTheme(ctx);
            a.sprite(0, 0, 32, () => a.tile(15, 0, 1));
        });
        register("white", 8, 8, (ctx) => {
            ctx.fillStyle = "#fff";
            ctx.fillRect(0, 0, 8, 8);
        });
    }
    return {
        init,
        setTheme,
        get: function (key) {
            return textures[key] || textures.white;
        },
        sprite: function (key) {
            return new cc.Sprite(textures[key] || textures.white);
        }
    };
})();
