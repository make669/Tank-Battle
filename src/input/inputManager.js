(function (global) {
    // 统一输入管理器：电脑方向按键栈（防多键冲突卡死）+ 手机掌机触控（12px死区 + ±8°防抽搐滞后角摇杆 + 自动连射）
    var InputManager = function (twoPlayerMode) {
        this.twoPlayerMode = !!twoPlayerMode;
        this.keys = {};
        this.dirStackP1 = [];
        this.dirStackP2 = [];
        this.pendingActions = [
            { transform: false, swap: false, cycleForm: false },
            { transform: false, swap: false, cycleForm: false }
        ];
        this.padState = { dir: -1, fire: false };
        this.autoFire = (typeof SaveManager !== "undefined") ? !!SaveManager.getSettings().autoFire : false;
    };

    // 纯函数：四向滑控摇杆算法（12px 中心死区 + ±8° 切换滞后角，根治 45° 斜角抽搐！）
    // 坐标系：Cocos 标准笛卡尔坐标（+x 右 0°，+y 上 90°，-x 左 180°，-y 下 -90°）
    InputManager.DEADZONE = 12;
    InputManager.HYSTERESIS_DEG = 8;

    InputManager.computeStickDir = function (dx, dy, prevDir) {
        var dist = Math.hypot(dx, dy);
        if (dist < InputManager.DEADZONE) return -1;

        var deg = Math.atan2(dy, dx) * (180 / Math.PI); // [-180, 180]
        // 若已有上一个方向，在其标准 90° 扇区两侧额外拓宽 ±8°（即 ±53° 保持原向，超 53° 才切换！）
        if (prevDir !== undefined && prevDir !== -1) {
            var centerDeg = prevDir === CFG.DIR.RIGHT ? 0
                : (prevDir === CFG.DIR.UP ? 90
                : (prevDir === CFG.DIR.DOWN ? -90 : 180));
            var diff = deg - centerDeg;
            while (diff > 180) diff -= 360;
            while (diff < -180) diff += 360;
            if (Math.abs(diff) <= 45 + InputManager.HYSTERESIS_DEG) {
                return prevDir;
            }
        }

        if (deg >= -45 && deg < 45) return CFG.DIR.RIGHT;
        if (deg >= 45 && deg < 135) return CFG.DIR.UP;
        if (deg >= -135 && deg < -45) return CFG.DIR.DOWN;
        return CFG.DIR.LEFT;
    };

    InputManager.prototype.pushDir = function (stack, dir) {
        var idx = stack.indexOf(dir);
        if (idx !== -1) stack.splice(idx, 1);
        stack.push(dir);
    };

    InputManager.prototype.removeDir = function (stack, dir) {
        var idx = stack.indexOf(dir);
        if (idx !== -1) stack.splice(idx, 1);
    };

    InputManager.prototype.onKeyDown = function (keyCode) {
        this.keys[keyCode] = true;

        // 1P 方向按键栈
        if (keyCode === cc.KEY.w || (!this.twoPlayerMode && keyCode === cc.KEY.up)) this.pushDir(this.dirStackP1, CFG.DIR.UP);
        else if (keyCode === cc.KEY.d || (!this.twoPlayerMode && keyCode === cc.KEY.right)) this.pushDir(this.dirStackP1, CFG.DIR.RIGHT);
        else if (keyCode === cc.KEY.s || (!this.twoPlayerMode && keyCode === cc.KEY.down)) this.pushDir(this.dirStackP1, CFG.DIR.DOWN);
        else if (keyCode === cc.KEY.a || (!this.twoPlayerMode && keyCode === cc.KEY.left)) this.pushDir(this.dirStackP1, CFG.DIR.LEFT);

        if (keyCode === cc.KEY.k) this.pendingActions[0].transform = true;
        if (keyCode === cc.KEY.l || keyCode === cc.KEY.q) this.pendingActions[0].swap = true;
        if (keyCode === cc.KEY.v) this.pendingActions[0].cycleForm = true;

        // 2P 独立方向按键栈
        if (this.twoPlayerMode) {
            if (keyCode === cc.KEY.up) this.pushDir(this.dirStackP2, CFG.DIR.UP);
            else if (keyCode === cc.KEY.right) this.pushDir(this.dirStackP2, CFG.DIR.RIGHT);
            else if (keyCode === cc.KEY.down) this.pushDir(this.dirStackP2, CFG.DIR.DOWN);
            else if (keyCode === cc.KEY.left) this.pushDir(this.dirStackP2, CFG.DIR.LEFT);

            if (keyCode === 98 || keyCode === cc.KEY.m) this.pendingActions[1].transform = true;
            if (keyCode === 99 || keyCode === 188) this.pendingActions[1].swap = true;
        }
    };

    InputManager.prototype.onKeyUp = function (keyCode) {
        this.keys[keyCode] = false;

        if (keyCode === cc.KEY.w || (!this.twoPlayerMode && keyCode === cc.KEY.up)) this.removeDir(this.dirStackP1, CFG.DIR.UP);
        else if (keyCode === cc.KEY.d || (!this.twoPlayerMode && keyCode === cc.KEY.right)) this.removeDir(this.dirStackP1, CFG.DIR.RIGHT);
        else if (keyCode === cc.KEY.s || (!this.twoPlayerMode && keyCode === cc.KEY.down)) this.removeDir(this.dirStackP1, CFG.DIR.DOWN);
        else if (keyCode === cc.KEY.a || (!this.twoPlayerMode && keyCode === cc.KEY.left)) this.removeDir(this.dirStackP1, CFG.DIR.LEFT);

        if (this.twoPlayerMode) {
            if (keyCode === cc.KEY.up) this.removeDir(this.dirStackP2, CFG.DIR.UP);
            else if (keyCode === cc.KEY.right) this.removeDir(this.dirStackP2, CFG.DIR.RIGHT);
            else if (keyCode === cc.KEY.down) this.removeDir(this.dirStackP2, CFG.DIR.DOWN);
            else if (keyCode === cc.KEY.left) this.removeDir(this.dirStackP2, CFG.DIR.LEFT);
        }
    };

    InputManager.prototype.triggerPadAction = function (action) {
        if (action === "transform") this.pendingActions[0].transform = true;
        if (action === "swap") this.pendingActions[0].swap = true;
        if (action === "cycleForm") this.pendingActions[0].cycleForm = true;
    };

    InputManager.prototype.toggleAutoFire = function () {
        this.autoFire = !this.autoFire;
        if (typeof SaveManager !== "undefined") SaveManager.updateSetting("autoFire", this.autoFire);
        return this.autoFire;
    };

    InputManager.prototype.consumeFrameInputs = function () {
        var d1 = this.padState.dir !== -1 ? this.padState.dir : (this.dirStackP1.length ? this.dirStackP1[this.dirStackP1.length - 1] : -1);
        var f1 = !!(this.keys[cc.KEY.j] || this.keys[cc.KEY.space] || this.padState.fire || this.autoFire);
        var p1 = { dir: d1, fire: f1, transform: this.pendingActions[0].transform, swap: this.pendingActions[0].swap, cycleForm: this.pendingActions[0].cycleForm };
        this.pendingActions[0].transform = false;
        this.pendingActions[0].swap = false;
        this.pendingActions[0].cycleForm = false;

        var res = [p1];
        if (this.twoPlayerMode) {
            var d2 = this.dirStackP2.length ? this.dirStackP2[this.dirStackP2.length - 1] : -1;
            var f2 = !!(this.keys[97] || this.keys[cc.KEY.n] || this.keys[cc.KEY.enter]);
            res.push({ dir: d2, fire: f2, transform: this.pendingActions[1].transform, swap: this.pendingActions[1].swap, cycleForm: this.pendingActions[1].cycleForm });
            this.pendingActions[1].transform = false;
            this.pendingActions[1].swap = false;
            this.pendingActions[1].cycleForm = false;
        }
        return res;
    };

    global.InputManager = InputManager;
    if (typeof module !== "undefined" && module.exports) {
        module.exports = InputManager;
    }
})(typeof window !== "undefined" ? window : global);
