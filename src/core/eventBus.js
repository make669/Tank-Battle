(function (global) {
    function EventBus() {
        this.listeners = {};
    }

    EventBus.prototype.on = function (evt, fn) {
        if (!this.listeners[evt]) this.listeners[evt] = [];
        this.listeners[evt].push(fn);
        return this;
    };

    EventBus.prototype.off = function (evt, fn) {
        var list = this.listeners[evt];
        if (!list) return;
        for (var i = list.length - 1; i >= 0; i--) {
            if (list[i] === fn) list.splice(i, 1);
        }
    };

    EventBus.prototype.emit = function (evt, payload) {
        var list = this.listeners[evt];
        if (!list) return;
        for (var i = 0; i < list.length; i++) {
            list[i](payload);
        }
    };

    EventBus.prototype.clear = function () {
        this.listeners = {};
    };

    global.EventBus = EventBus;
    if (typeof module !== "undefined" && module.exports) {
        module.exports = EventBus;
    }
})(typeof window !== "undefined" ? window : global);
