(function (global) {
    // Mulberry32 确定性伪随机数生成器（用于地图、选卡、每日种子与联机同步）
    function PRNG(seed) {
        this.seed = (seed >>> 0) || 1;
        this.state = this.seed;
    }

    PRNG.prototype.next = function () {
        var t = (this.state += 0x6D2B79F5);
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };

    PRNG.prototype.int = function (min, max) {
        return min + Math.floor(this.next() * (max - min + 1));
    };

    PRNG.prototype.pick = function (arr) {
        if (!arr || !arr.length) return null;
        return arr[Math.floor(this.next() * arr.length)];
    };

    PRNG.prototype.chance = function (p) {
        return this.next() < p;
    };

    PRNG.dailySeed = function () {
        var d = new Date();
        var s = d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
        return s >>> 0;
    };

    PRNG.fromCode = function (code) {
        var str = String(code || "").trim().toUpperCase();
        var h = 2166136261;
        for (var i = 0; i < str.length; i++) {
            h ^= str.charCodeAt(i);
            h = Math.imul(h, 16777619);
        }
        return (h >>> 0) || 1337;
    };

    global.PRNG = PRNG;
    if (typeof module !== "undefined" && module.exports) {
        module.exports = PRNG;
    }
})(typeof window !== "undefined" ? window : global);
