cc.game.onStart = function () {
    cc.view.enableRetina(false);
    cc.view.adjustViewPort(true);
    cc.view.setOrientation(cc.ORIENTATION_LANDSCAPE);
    cc.view.setDesignResolutionSize(960, 540, cc.ResolutionPolicy.SHOW_ALL);
    cc.view.resizeWithBrowserSize(true);

    function enforcePixelCrisp() {
        var canvas = document.getElementById("gameCanvas");
        if (canvas) {
            var ctx = canvas.getContext("2d");
            if (ctx) {
                ctx.imageSmoothingEnabled = false;
                ctx.webkitImageSmoothingEnabled = false;
                ctx.mozImageSmoothingEnabled = false;
            }
        }
    }
    enforcePixelCrisp();
    window.addEventListener("resize", enforcePixelCrisp);

    cc.LoaderScene.preload(g_resources, function () {
        PixelArt.init();
        if (typeof SaveManager !== "undefined") {
            var st = SaveManager.getSettings();
            if (document.body) document.body.classList.toggle("crt-on", !!st.crt);
        }
        if (typeof AudioEngine !== "undefined") AudioEngine.init();
        cc.director.runScene(new TitleScene());
        document.getElementById("loading").remove();
    }, this);
};

cc.game.run();
