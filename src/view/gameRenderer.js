// 像素渲染层：合批底板 + Decal 弹坑/履带 + 固定容量子弹/粒子池 + 纯白剪影 + 高危红线/红圈预警
var GameRenderer = function (parentNode, sim) {
    this.sim = sim;
    this.boardNode = new cc.Node();
    this.boardNode.setPosition(CFG.BOARD_X, CFG.BOARD_Y);
    parentNode.addChild(this.boardNode, 5);

    // Layer 0: 单张合批 800x480 地板
    var floorSp = PixelArt.sprite("board_floor");
    this.floorSp = floorSp;
    floorSp.setAnchorPoint(0, 0);
    floorSp.setPosition(0, 0);
    this.boardNode.addChild(floorSp, 0);

    // Layer 1: 零重建 Decal 贴花画布（履带印 + 弹坑）
    this.decals = new DecalLayer(this.boardNode, 1);

    // Layer 2: 地形精灵层 & 草丛遮罩层
    this.tileLayer = new cc.Node();
    this.grassLayer = new cc.Node();
    this.boardNode.addChild(this.tileLayer, 2);
    this.boardNode.addChild(this.grassLayer, 9);
    this.tileSprites = [];

    // Layer 3: 实体与固定容量子弹对象池
    this.entityLayer = new cc.Node();
    this.boardNode.addChild(this.entityLayer, 5);
    this.tankNodes = {};
    this.dropNodes = {};

    this.bulletPool = [];
    for (var bp = 0; bp < 256; bp++) {
        var bsp = PixelArt.sprite("white");
        bsp.setVisible(false);
        this.boardNode.addChild(bsp, 8);
        this.bulletPool.push(bsp);
    }

    // Layer 4: 预警红线、迫击炮红圈、粒子、光束、炮台占领弧、核心护盾
    this.fxDraw = new cc.DrawNode();
    this.boardNode.addChild(this.fxDraw, 12);

    this.particles = [];
    this.fxList = [];
    this.shakePower = 0;
    this.hitstopTimer = 0;

    this.bindSimEvents();
    this.rebuildAllTiles();
};

GameRenderer.prototype.bindSimEvents = function () {
    var self = this;
    var bus = this.sim.bus;

    bus.on("STAGE_STARTED", function (ev) {
        self.decals.clear();
        self.clearEntityNodes();
        self.rebuildAllTiles();
    });

    bus.on("TILE_CHANGED", function (ev) {
        self.syncTileSprite(ev.c, ev.r);
        // Expose the snow or moss edge on the brick directly below a destroyed wall.
        var below = self.sim.world.getTile(ev.c, ev.r - 1);
        if (below && below.type === CFG.TILE_TYPE.BRICK) self.syncTileSprite(ev.c, ev.r - 1);
    });

    bus.on("SFX", function (ev) {
        if (ev.name === "shoot") AudioFX.shoot(ev.weaponId);
        else if (ev.name === "explosion") AudioFX.explosion(!!ev.big);
        else if (AudioFX[ev.name]) AudioFX[ev.name]();
    });

    bus.on("FX", function (ev) {
        if (ev.kind === "shake") {
            self.shakePower = Math.max(self.shakePower, ev.power || 6);
        } else if (ev.kind === "hitstop") {
            self.hitstopTimer = Math.max(self.hitstopTimer, ev.dur || 0.12);
        } else if (ev.kind === "track") {
            self.decals.drawTrack(ev.x, ev.y, ev.dir);
        } else if (ev.kind === "crater") {
            self.decals.drawCrater(ev.x, ev.y, ev.r || 15);
        } else if (ev.kind === "particles") {
            self.spawnParticles(ev.x, ev.y, ev.color || "#ffd166", ev.count || 8);
        } else if (ev.kind === "ring") {
            self.fxList.push({ type: "ring", x: ev.x, y: ev.y, r: 8, maxR: ev.r || 42, color: ev.color || "#ff9f1c", life: 0.26, maxLife: 0.26 });
        } else if (ev.kind === "beam") {
            self.fxList.push({ type: "beam", x1: ev.x1, y1: ev.y1, x2: ev.x2, y2: ev.y2, width: ev.width || 6, color: ev.color || "#ff4d6d", life: 0.18, maxLife: 0.18 });
        } else if (ev.kind === "text") {
            self.spawnFloatText(ev.x, ev.y, ev.text, ev.color, ev.size);
        }
    });
};

GameRenderer.prototype.clearEntityNodes = function () {
    for (var id in this.tankNodes) {
        this.tankNodes[id].root.removeFromParent();
    }
    this.tankNodes = {};
    for (var did in this.dropNodes) {
        this.dropNodes[did].removeFromParent();
    }
    this.dropNodes = {};
};

GameRenderer.prototype.rebuildAllTiles = function () {
    this.themeStage = this.sim.stage;
    PixelArt.setTheme(this.themeStage);
    this.floorSp.setTexture(PixelArt.get("board_floor"));
    this.tileFrame = -1;
    this.tileLayer.removeAllChildren();
    this.grassLayer.removeAllChildren();
    this.tileSprites = [];
    for (var r = 0; r < CFG.ROWS; r++) {
        this.tileSprites[r] = [];
        for (var c = 0; c < CFG.COLS; c++) {
            this.tileSprites[r][c] = null;
            this.syncTileSprite(c, r);
        }
    }
};

GameRenderer.prototype.getTileTexKey = function (cell) {
    var T = CFG.TILE_TYPE;
    var t = cell.type;
    if (t === T.BRICK) return cell.hp <= cell.maxHp * 0.55 ? "brick_dmg" : "brick";
    if (t === T.STEEL) return "steel";
    if (t === T.BARREL) return "barrel";
    if (t === T.CRYO_TANK) return "cryo_tank";
    if (t === T.TESLA_BOX) return "tesla_box";
    if (t === T.GRASS) return "grass";
    if (t === T.FIRE_GRASS) return "fire_grass";
    if (t === T.WATER) return "water";
    if (t === T.ICE) return "ice";
    if (t === T.BRIDGE) return "bridge";
    if (CFG.isConveyor(t)) return "conveyor";
    if (t === T.MINE) return cell.mineArmed ? "mine_armed" : "mine";
    if (t === T.TURRET_ENEMY) return "turret_enemy";
    if (t === T.TURRET_NEUTRAL) return "turret_neutral";
    if (t === T.TURRET_ALLY) return "turret_ally";
    if (t === T.SUB_POWER) return "sub_power";
    if (t === T.CRATE_GOLD) return "crate_gold";
    if (t === T.BASE_ALLY) return "base_ally";
    if (t === T.BASE_ENEMY) return "base_enemy";
    return null;
};

GameRenderer.prototype.syncTileSprite = function (c, r) {
    var old = this.tileSprites[r][c];
    if (old) {
        old.removeFromParent();
        this.tileSprites[r][c] = null;
    }
    var cell = this.sim.world.getTile(c, r);
    if (!cell || cell.type === CFG.TILE_TYPE.EMPTY) return;
    var key = this.getTileTexKey(cell);
    if (!key) return;
    if (key === "brick") {
        var above = this.sim.world.getTile(c, r + 1);
        if (above && above.type === CFG.TILE_TYPE.BRICK) key = "brick_inner";
    }

    var sp = PixelArt.sprite(key);
    sp.setPosition(c * CFG.TILE + CFG.TILE / 2, r * CFG.TILE + CFG.TILE / 2);
    if (CFG.isConveyor(cell.type)) {
        sp.setRotation(CFG.conveyorDir(cell.type) * 90);
    }
    if (cell.type === CFG.TILE_TYPE.GRASS) {
        sp.setOpacity(215);
        this.grassLayer.addChild(sp);
    } else if (cell.type === CFG.TILE_TYPE.FIRE_GRASS) {
        this.grassLayer.addChild(sp);
    } else {
        this.tileLayer.addChild(sp);
    }
    this.tileSprites[r][c] = sp;
};

GameRenderer.prototype.spawnParticles = function (x, y, colorHex, count) {
    for (var i = 0; i < count; i++) {
        if (this.particles.length >= 512) break;
        var ang = Math.random() * Math.PI * 2;
        var spd = 35 + Math.random() * 135;
        this.particles.push({
            x: x, y: y,
            vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd,
            size: 3 + Math.random() * 4,
            color: colorHex,
            life: 0.22 + Math.random() * 0.24, maxLife: 0.45
        });
    }
};

GameRenderer.prototype.spawnFloatText = function (x, y, text, colorHex, fontSize) {
    var lb = new cc.LabelTTF(text, "Microsoft YaHei", fontSize || 14);
    lb.setColor(hexColor(colorHex || "#ffd166"));
    lb.setPosition(x, y);
    this.boardNode.addChild(lb, 18);
    lb.runAction(cc.sequence(
        cc.spawn(cc.moveBy(0.9, 0, 28), cc.fadeOut(0.9)),
        cc.removeSelf()
    ));
};

GameRenderer.prototype.render = function (dt) {
    if (this.themeStage !== this.sim.stage) this.rebuildAllTiles();
    // 屏幕震动
    if (this.shakePower > 0.1) {
        this.shakePower *= Math.pow(0.04, dt);
        this.boardNode.setPosition(
            CFG.BOARD_X + (Math.random() * 2 - 1) * this.shakePower,
            CFG.BOARD_Y + (Math.random() * 2 - 1) * this.shakePower
        );
    } else {
        this.boardNode.setPosition(CFG.BOARD_X, CFG.BOARD_Y);
    }

    this.syncTanks();
    this.syncBullets();
    this.syncDrops();
    this.renderOverlayAndFX(dt);
};

GameRenderer.prototype.getTankTexKey = function (tk) {
    if (tk.isPlayer) {
        if (this.sim.fusionActive && tk.playerIndex === 0) return "fusion";
        if (tk.isTransformed()) return "form_" + tk.getActiveForm().id;
        if (tk.playerIndex === 0) return "p1_" + (tk.chassisId || "standard");
        return "p2";
    }
    return "enemy_" + tk.enemyType;
};

GameRenderer.prototype.syncTanks = function () {
    var aliveIds = {};
    var all = this.sim.players.concat(this.sim.enemies);
    var elapsed = this.sim.elapsed;

    for (var i = 0; i < all.length; i++) {
        var tk = all[i];
        if (!tk.alive || tk.fused) continue;
        aliveIds[tk.id] = true;

        var entry = this.tankNodes[tk.id];
        var baseKey = this.getTankTexKey(tk);
        if (!entry) {
            var root = new cc.Node();
            var sp = PixelArt.sprite(baseKey);
            root.addChild(sp, 2);
            var hpBar = new cc.DrawNode();
            root.addChild(hpBar, 5);
            if (tk.isPlayer) {
                var tag = new cc.LabelTTF(tk.playerIndex === 0 ? "1P" : "2P", "Courier New", 11);
                tag.setColor(tk.playerIndex === 0 ? cc.color(112, 224, 0) : cc.color(72, 202, 228));
                tag.setPosition(0, 21);
                root.addChild(tag, 6);
            }
            this.entityLayer.addChild(root, tk.isBoss ? 6 : 5);
            entry = this.tankNodes[tk.id] = { root: root, sp: sp, hpBar: hpBar, lastTex: baseKey };
        }

        // 受击纯白剪影闪白 & 自爆车警报闪烁 & 泰坦蓄力红白警报
        var wantTex = baseKey;
        if (tk.flashTimer > 0) {
            wantTex = baseKey + "_white";
        } else if (tk.role === "suicide" && Math.floor(elapsed * 12) % 2 === 0) {
            wantTex = baseKey + "_white";
        } else if (tk.bossState === "TELEGRAPH_CHARGE" && Math.floor(elapsed * 16) % 2 === 0) {
            wantTex = baseKey + "_white";
        }
        if (entry.lastTex !== wantTex) {
            var texture = PixelArt.get(wantTex);
            entry.sp.setTexture(texture);
            // Canvas sprites keep the previous texture rectangle when changing form.
            var size = texture.getContentSize();
            entry.sp.setTextureRect(cc.rect(0, 0, size.width, size.height));
            entry.lastTex = wantTex;
        }

        if (tk.frozenTimer > 0) entry.sp.setColor(cc.color(185, 245, 255));
        else if (tk.stunTimer > 0) entry.sp.setColor(cc.color(114, 239, 221));
        else if (tk.slowTimer > 0) entry.sp.setColor(cc.color(144, 224, 239));
        else entry.sp.setColor(cc.color(255, 255, 255));

        entry.sp.setOpacity(tk.downed ? 110 : (tk.inGrass ? 155 : 255));
        entry.sp.setRotation(tk.dir * 90);

        var vec = CFG.DIR_VEC[tk.dir];
        entry.root.setPosition(tk.x - vec.x * tk.recoilOffset, tk.y - vec.y * tk.recoilOffset);

        // 血条 & 护盾条
        entry.hpBar.clear();
        if (!tk.isPlayer || tk.downed || tk.hp < tk.maxHp) {
            var bw = tk.isBoss ? 56 : 28;
            var bh = tk.isBoss ? 6 : 4;
            var by = tk.isBoss ? 36 : 18;
            entry.hpBar.drawRect(cc.p(-bw / 2, by), cc.p(bw / 2, by + bh), cc.color(18, 22, 30, 220), 1, cc.color(0, 0, 0, 255));
            if (tk.downed) {
                var rr = Math.min(1, tk.reviveProgress / 2.0);
                entry.hpBar.drawRect(cc.p(-bw / 2, by), cc.p(-bw / 2 + bw * rr, by + bh), cc.color(255, 209, 102), 0);
            } else {
                var hr = Math.max(0, tk.hp / tk.maxHp);
                var col = tk.isPlayer ? cc.color(112, 224, 0) : (tk.isBoss ? cc.color(255, 77, 109) : cc.color(255, 183, 3));
                entry.hpBar.drawRect(cc.p(-bw / 2, by), cc.p(-bw / 2 + bw * hr, by + bh), col, 0);
            }
            if (tk.shieldHp > 0) {
                entry.hpBar.drawCircle(cc.p(0, 0), tk.half + 5, 0, 14, false, 2, cc.color(0, 245, 212, 200));
            }
            if (tk.frozenTimer > 0) {
                var fh = tk.half + 3;
                entry.hpBar.drawRect(cc.p(-fh, -fh), cc.p(fh, fh), cc.color(144, 224, 239, 85), 2, cc.color(202, 240, 248, 240));
            }
        }
        if (tk.isPlayer && tk.isTransformed()) {
            var fCol = hexColor(tk.getActiveForm().color, 210);
            entry.hpBar.drawCircle(cc.p(0, 0), 21 + Math.sin(elapsed * 14) * 3, 0, 14, false, 2, fCol);
            // 双人合体像素高达：绘制 2P 独立旋转蓝金副炮塔指示器！
            if (this.sim.fusionActive && tk.playerIndex === 0) {
                var fv = CFG.DIR_VEC[this.sim.fusionTurretDir || 0];
                entry.hpBar.drawCircle(cc.p(0, 0), 28 + Math.cos(elapsed * 12) * 2, 0, 18, false, 2.5, cc.color(76, 201, 240, 230));
                entry.hpBar.drawSegment(cc.p(0, 0), cc.p(fv.x * 26, fv.y * 26), 4, cc.color(76, 201, 240, 255));
                entry.hpBar.drawDot(cc.p(fv.x * 26, fv.y * 26), 4, cc.color(255, 209, 102, 255));
            }
        }
    }

    for (var id in this.tankNodes) {
        if (!aliveIds[id]) {
            this.tankNodes[id].root.removeFromParent();
            delete this.tankNodes[id];
        }
    }
};

GameRenderer.prototype.syncBullets = function () {
    var list = this.sim.bullets;
    for (var i = 0; i < this.bulletPool.length; i++) {
        var sp = this.bulletPool[i];
        if (i < list.length && list[i].alive) {
            var b = list[i];
            sp.setVisible(true);
            sp.setPosition(b.x, b.y);
            sp.setScale((b.size || 6) / 8);
            sp.setColor(hexColor(b.color));
        } else {
            sp.setVisible(false);
        }
    }
};

GameRenderer.prototype.syncDrops = function () {
    var alive = {};
    for (var i = 0; i < this.sim.drops.length; i++) {
        var d = this.sim.drops[i];
        alive[d.id] = true;
        var sp = this.dropNodes[d.id];
        if (!sp) {
            var dk = d.kind === "heal" ? "drop_heal" : (d.kind === "weapon_core" ? "drop_core" : "drop_energy");
            sp = PixelArt.sprite(dk);
            this.boardNode.addChild(sp, 4);
            this.dropNodes[d.id] = sp;
        }
        sp.setPosition(d.x, d.y + Math.sin(this.sim.elapsed * 6 + i) * 3);
        if (d.kind === "weapon_core") {
            sp.setScale(1.0 + Math.sin(this.sim.elapsed * 8) * 0.12);
        }
    }
    for (var id in this.dropNodes) {
        if (!alive[id]) {
            this.dropNodes[id].removeFromParent();
            delete this.dropNodes[id];
        }
    }
};

GameRenderer.prototype.renderOverlayAndFX = function (dt) {
    this.fxDraw.clear();
    var elapsed = this.sim.elapsed;
    var T = CFG.TILE_TYPE;

    var frame = Math.floor(elapsed * 7) % 8;
    var animate = frame !== this.tileFrame;
    this.tileFrame = frame;
    // 1. 地雷激活红闪 + 中立炮台占领进度环 + 敌方核心护盾圈
    for (var r = 0; r < CFG.ROWS; r++) {
        for (var c = 0; c < CFG.COLS; c++) {
            var cell = this.sim.world.grid[r][c];
            if (animate && this.tileSprites[r][c] && (CFG.isConveyor(cell.type) ||
                cell.type === T.WATER || cell.type === T.FIRE_GRASS || cell.type === T.CRATE_GOLD)) {
                this.tileSprites[r][c].setTexture(PixelArt.get(this.getTileTexKey(cell) + (frame ? "_" + frame : "")));
            }
            if (cell.type === T.MINE && cell.mineArmed) {
                var mp = this.sim.world.gridToWorld(c, r);
                if (this.tileSprites[r][c]) {
                    this.tileSprites[r][c].setTexture(PixelArt.get(Math.floor(elapsed * 20) % 2 === 0 ? "mine_armed" : "mine"));
                }
                this.fxDraw.drawCircle(cc.p(mp.x, mp.y), 32, 0, 14, false, 1.5, cc.color(255, 77, 109, 170));
            } else if (cell.type === T.TURRET_NEUTRAL && cell.captureProg > 0) {
                var np = this.sim.world.gridToWorld(c, r);
                var ratio = Math.min(1, cell.captureProg / 1.6);
                this.fxDraw.drawRect(cc.p(np.x - 16, np.y + 18), cc.p(np.x + 16, np.y + 23), cc.color(18, 22, 30, 220), 1, cc.color(255, 255, 255));
                this.fxDraw.drawRect(cc.p(np.x - 15, np.y + 19), cc.p(np.x - 15 + 30 * ratio, np.y + 22), cc.color(72, 202, 228), 0);
            } else if (cell.type === T.BASE_ENEMY && this.sim.world.isEnemyBaseShielded()) {
                var ep = this.sim.world.gridToWorld(c, r);
                this.fxDraw.drawCircle(cc.p(ep.x, ep.y), 22 + Math.sin(elapsed * 8) * 2, 0, 16, false, 2.5, cc.color(76, 201, 240, 220));
            }
        }
    }

    // 2. 激光狙击坦红线预警 + 泰坦堡垒冲锋预警/尾部过热靶环 + 终焉母舰三部位/激光轮盘预警
    for (var e = 0; e < this.sim.enemies.length; e++) {
        var en = this.sim.enemies[e];
        if (!en.alive) continue;
        if (en.role === "sniper" && en.sniperLockTimer > 0) {
            var urgent = en.sniperLockTimer < 0.35;
            var alpha = urgent ? (Math.floor(elapsed * 24) % 2 === 0 ? 255 : 90) : 170;
            this.fxDraw.drawSegment(cc.p(en.x, en.y), cc.p(en.sniperTargetX, en.sniperTargetY), urgent ? 2.5 : 1.5, cc.color(255, 50, 80, alpha));
        }
        // 泰坦重装堡垒：冲锋路径红带 & 过热尾部弱点光环 & 破甲提示环
        if (en.enemyType === "boss_titan") {
            if (en.bossState === "TELEGRAPH_CHARGE") {
                var aCh = Math.floor(elapsed * 22) % 2 === 0 ? 220 : 110;
                this.fxDraw.drawSegment(cc.p(en.x, en.y), cc.p(en.chargeEndX, en.chargeEndY), 22, cc.color(255, 45, 75, Math.floor(aCh * 0.38)));
                this.fxDraw.drawSegment(cc.p(en.x, en.y), cc.p(en.chargeEndX, en.chargeEndY), 3, cc.color(255, 80, 100, aCh));
            } else if (en.bossState === "OVERHEAT_STUN") {
                var bVec = CFG.DIR_VEC[en.dir];
                var tailX = en.x - bVec.x * 26, tailY = en.y - bVec.y * 26;
                this.fxDraw.drawCircle(cc.p(tailX, tailY), 14 + Math.sin(elapsed * 18) * 3, 0, 14, false, 3, cc.color(255, 190, 11, 240));
            }
            if (en.armorBrokenTimer > 0) {
                this.fxDraw.drawCircle(cc.p(en.x, en.y), 36 + Math.sin(elapsed * 12) * 2, 0, 18, false, 2, cc.color(255, 209, 102, 210));
            }
        }
        // 终焉钢铁母舰：左烈焰副塔 / 右寒冰副塔 / 中央护盾核 & Phase 2/3 红线轮盘预警
        if (en.enemyType === "boss_mothership" && en.parts) {
            var pKeys = ["left", "right"];
            for (var pk = 0; pk < pKeys.length; pk++) {
                var pt = en.parts[pKeys[pk]];
                var ptx = en.x + pt.ox, pty = en.y + pt.oy;
                if (pt.alive) {
                    this.fxDraw.drawRect(cc.p(ptx - 13, pty - 13), cc.p(ptx + 13, pty + 13), hexColor(pt.color, 195), 2, cc.color(255, 255, 255, 230));
                    this.fxDraw.drawDot(cc.p(ptx, pty), 5, cc.color(255, 255, 255, 230));
                    // 副塔独立血条
                    var pr = Math.max(0, pt.hp / pt.maxHp);
                    this.fxDraw.drawRect(cc.p(ptx - 16, pty - 22), cc.p(ptx + 16, pty - 17), cc.color(18, 22, 30, 225), 1, cc.color(0, 0, 0, 255));
                    this.fxDraw.drawRect(cc.p(ptx - 15, pty - 21), cc.p(ptx - 15 + 30 * pr, pty - 18), hexColor(pt.color, 255), 0);
                } else {
                    this.fxDraw.drawRect(cc.p(ptx - 11, pty - 11), cc.p(ptx + 11, pty + 11), cc.color(30, 32, 38, 210), 1, cc.color(90, 95, 105, 180));
                }
            }
            // 中央核心护盾光圈（双副塔全毁前 85% 减伤）
            if (en.parts.left.alive || en.parts.right.alive) {
                this.fxDraw.drawCircle(cc.p(en.x, en.y), 24 + Math.sin(elapsed * 8) * 2, 0, 16, false, 2.5, cc.color(76, 201, 240, 220));
            } else {
                this.fxDraw.drawCircle(cc.p(en.x, en.y), 22 + Math.sin(elapsed * 18) * 3, 0, 16, false, 3, cc.color(255, 77, 109, 240));
            }
            // Phase 2/3 激光扫射/四向轮盘红线预警
            if (en.coreLaserLock > 0 && en.coreLaserAngles && en.coreLaserAngles.length) {
                var la = en.coreLaserLock < 0.35 ? (Math.floor(elapsed * 26) % 2 === 0 ? 255 : 90) : 185;
                var cx = en.x + en.parts.core.ox, cy = en.y + en.parts.core.oy;
                for (var ka = 0; ka < en.coreLaserAngles.length; ka++) {
                    var ang = en.coreLaserAngles[ka];
                    this.fxDraw.drawSegment(cc.p(cx, cy), cc.p(cx + Math.cos(ang) * 560, cy + Math.sin(ang) * 560), en.coreLaserLock < 0.35 ? 3 : 2, cc.color(255, 50, 90, la));
                }
            }
        }
    }

    // 3. 迫击炮落点扩散红圈预警 + 空中抛物线弹影
    for (var m = 0; m < this.sim.mortarShells.length; m++) {
        var sh = this.sim.mortarShells[m];
        var prog = 1 - sh.timer / sh.maxTimer;
        this.fxDraw.drawCircle(cc.p(sh.tx, sh.ty), sh.radius, 0, 20, false, 2, cc.color(255, 77, 109, 210));
        this.fxDraw.drawDot(cc.p(sh.tx, sh.ty), sh.radius * prog, cc.color(255, 77, 109, 65));
        // 抛物线飞行炮弹
        var sx = sh.x + (sh.tx - sh.x) * prog;
        var sy = sh.y + (sh.ty - sh.y) * prog + Math.sin(prog * Math.PI) * 75;
        this.fxDraw.drawDot(cc.p(sx, sy), 5, cc.color(255, 209, 102, 255));
    }

    // 4. 双人合作充能/抢修连线（1v1 对决模式下关闭）
    if (this.sim.twoPlayerMode && !this.sim.pvpMode && this.sim.players.length >= 2) {
        var p1 = this.sim.players[0], p2 = this.sim.players[1];
        var d = Math.hypot(p1.x - p2.x, p1.y - p2.y);
        if ((p1.downed || p2.downed) && d < 56) {
            this.fxDraw.drawSegment(cc.p(p1.x, p1.y), cc.p(p2.x, p2.y), 2.5, cc.color(255, 209, 102, 230));
        } else if (!p1.downed && !p2.downed && d < 130) {
            var lc = this.sim.isSyncOverdrive() ? cc.color(255, 159, 28, 220) : cc.color(0, 245, 212, 130);
            this.fxDraw.drawSegment(cc.p(p1.x, p1.y), cc.p(p2.x, p2.y), 2, lc);
        }
    }

    // 4.5 凝固汽油/焦土/太阳耀斑持久火海 + 特殊弹体光环（电浆球/引力陨球/金色超武/武器核心）
    var zones = this.sim.fireZones || [];
    for (var zi = 0; zi < zones.length; zi++) {
        var z = zones[zi];
        var zAlpha = Math.min(1, z.life / Math.min(1.0, z.maxLife));
        var pulse = 0.85 + Math.sin(elapsed * 16 + zi) * 0.15;
        this.fxDraw.drawDot(cc.p(z.x, z.y), z.radius * pulse, cc.color(255, 100, 10, Math.floor(85 * zAlpha)));
        this.fxDraw.drawCircle(cc.p(z.x, z.y), z.radius * pulse, 0, 12, false, 1.5, hexColor(z.color || "#ff7b00", Math.floor(190 * zAlpha)));
    }
    for (var bi = 0; bi < this.sim.bullets.length; bi++) {
        var bl = this.sim.bullets[bi];
        if (!bl.alive) continue;
        if (bl.visualKind === "plasma") {
            var pRad = (bl.auraRadius || 96) * (0.28 + Math.sin(elapsed * 18) * 0.05);
            this.fxDraw.drawCircle(cc.p(bl.x, bl.y), pRad, 0, 14, false, 2, hexColor(bl.color, 185));
            this.fxDraw.drawCircle(cc.p(bl.x, bl.y), bl.auraRadius || 96, 0, 20, false, 1, cc.color(114, 239, 221, 55));
        } else if (bl.visualKind === "orb") {
            this.fxDraw.drawCircle(cc.p(bl.x, bl.y), Math.max(8, bl.size * 0.8), 0, 14, false, 2, hexColor(bl.color, 220));
            if (bl.gravityRadius > 0) {
                this.fxDraw.drawCircle(cc.p(bl.x, bl.y), bl.gravityRadius * 0.45, 0, 16, false, 1, cc.color(255, 190, 11, 75));
            }
        } else if (bl.isAwake) {
            this.fxDraw.drawCircle(cc.p(bl.x, bl.y), Math.max(6, bl.size * 0.75), 0, 10, false, 1.5, cc.color(255, 209, 102, 180));
        }
    }
    for (var di = 0; di < this.sim.drops.length; di++) {
        var drp = this.sim.drops[di];
        if (drp.kind === "weapon_core") {
            this.fxDraw.drawCircle(cc.p(drp.x, drp.y), 16 + Math.sin(elapsed * 9) * 3, 0, 16, false, 2, cc.color(255, 209, 102, 220));
        }
    }

    // 5. 像素粒子
    for (var pi = this.particles.length - 1; pi >= 0; pi--) {
        var pt = this.particles[pi];
        pt.life -= dt;
        if (pt.life <= 0) { this.particles.splice(pi, 1); continue; }
        pt.x += pt.vx * dt; pt.y += pt.vy * dt;
        pt.vx *= 0.92; pt.vy *= 0.92;
        var a = Math.max(0, Math.min(255, Math.floor((pt.life / pt.maxLife) * 255)));
        var s = pt.size / 2;
        this.fxDraw.drawRect(cc.p(pt.x - s, pt.y - s), cc.p(pt.x + s, pt.y + s), hexColor(pt.color, a), 0);
    }

    // 6. 光束与爆炸扩散环
    for (var fi = this.fxList.length - 1; fi >= 0; fi--) {
        var fx = this.fxList[fi];
        fx.life -= dt;
        if (fx.life <= 0) { this.fxList.splice(fi, 1); continue; }
        var ratio = fx.life / fx.maxLife;
        if (fx.type === "beam") {
            this.fxDraw.drawSegment(cc.p(fx.x1, fx.y1), cc.p(fx.x2, fx.y2), fx.width * ratio, hexColor(fx.color, 230));
            this.fxDraw.drawSegment(cc.p(fx.x1, fx.y1), cc.p(fx.x2, fx.y2), Math.max(1.5, fx.width * ratio * 0.4), cc.color(255, 255, 255, 255));
        } else if (fx.type === "ring") {
            var rad = fx.r + (fx.maxR - fx.r) * (1 - ratio);
            this.fxDraw.drawCircle(cc.p(fx.x, fx.y), rad, 0, 18, false, 3 * ratio + 1, hexColor(fx.color, Math.floor(220 * ratio)));
        }
    }
};
