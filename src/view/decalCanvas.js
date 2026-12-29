// 零纹理重建的离屏 Decal 贴花层（履带压痕 + 爆炸焦黑弹坑，500 个弹坑也只占 1 次 Draw Call！）
var DecalLayer = function (parentNode, zOrder) {
    this.canvas = document.createElement("canvas");
    this.canvas.width = CFG.BOARD_W;
    this.canvas.height = CFG.BOARD_H;
    this.ctx = this.canvas.getContext("2d");
    this.ctx.imageSmoothingEnabled = false;

    this.tex = new cc.Texture2D();
    this.tex.initWithElement(this.canvas);
    this.tex.handleLoadedTexture();
    if (this.tex.setAliasTexParameters) this.tex.setAliasTexParameters();

    this.sprite = new cc.Sprite(this.tex);
    this.sprite.setAnchorPoint(0, 0);
    this.sprite.setPosition(0, 0);
    parentNode.addChild(this.sprite, zOrder || 1);
};

DecalLayer.prototype.clear = function () {
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
};

// Cocos 坐标系 y 向上，Canvas 坐标系 y 向下，统一翻转 y
DecalLayer.prototype.drawTrack = function (x, y, dir) {
    var cy = CFG.BOARD_H - y;
    this.ctx.fillStyle = "rgba(8, 10, 15, 0.38)";
    if (dir === CFG.DIR.UP || dir === CFG.DIR.DOWN) {
        this.ctx.fillRect(Math.round(x - 10), Math.round(cy - 2), 4, 3);
        this.ctx.fillRect(Math.round(x + 6), Math.round(cy - 2), 4, 3);
    } else {
        this.ctx.fillRect(Math.round(x - 2), Math.round(cy - 10), 3, 4);
        this.ctx.fillRect(Math.round(x - 2), Math.round(cy + 6), 3, 4);
    }
};

DecalLayer.prototype.drawCrater = function (x, y, radius) {
    var cx = Math.round(x);
    var cy = Math.round(CFG.BOARD_H - y);
    var r = Math.max(8, Math.round(radius || 14));
    this.ctx.fillStyle = "rgba(10, 10, 14, 0.65)";
    this.ctx.fillRect(cx - r, cy - Math.round(r * 0.7), r * 2, Math.round(r * 1.4));
    this.ctx.fillRect(cx - Math.round(r * 0.7), cy - r, Math.round(r * 1.4), r * 2);
    this.ctx.fillStyle = "rgba(32, 22, 18, 0.55)";
    this.ctx.fillRect(cx - Math.round(r * 0.5), cy - Math.round(r * 0.5), r, r);
};
