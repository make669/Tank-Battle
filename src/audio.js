var AudioFX = (function () {
    var ctx = null;
    var muted = false;

    function ensureCtx() {
        if (muted) return null;
        if (!ctx) {
            var AC = window.AudioContext || window.webkitAudioContext;
            if (!AC) return null;
            try {
                ctx = new AC();
            } catch (e) {
                return null;
            }
        }
        if (ctx.state === "suspended") {
            ctx.resume().catch(function () {});
        }
        return ctx;
    }

    function playTone(type, freqStart, freqEnd, duration, gainVal) {
        var c = ensureCtx();
        if (!c) return;
        var now = c.currentTime;
        var osc = c.createOscillator();
        var gain = c.createGain();
        osc.type = type || "square";
        osc.frequency.setValueAtTime(freqStart, now);
        if (freqEnd && freqEnd !== freqStart) {
            osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
        }
        gain.gain.setValueAtTime(gainVal || 0.12, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
        osc.connect(gain);
        gain.connect(c.destination);
        osc.start(now);
        osc.stop(now + duration + 0.01);
    }

    function playNoise(duration, gainVal, lowpass) {
        var c = ensureCtx();
        if (!c) return;
        var now = c.currentTime;
        var sampleRate = c.sampleRate;
        var length = Math.floor(sampleRate * duration);
        var buffer = c.createBuffer(1, length, sampleRate);
        var data = buffer.getChannelData(0);
        for (var i = 0; i < length; i++) {
            data[i] = Math.random() * 2 - 1;
        }
        var src = c.createBufferSource();
        src.buffer = buffer;
        var filter = c.createBiquadFilter();
        filter.type = "lowpass";
        filter.frequency.setValueAtTime(lowpass || 900, now);
        var gain = c.createGain();
        gain.gain.setValueAtTime(gainVal || 0.16, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
        src.connect(filter);
        filter.connect(gain);
        gain.connect(c.destination);
        src.start(now);
        src.stop(now + duration + 0.01);
    }

    return {
        unlock: function () {
            ensureCtx();
        },
        toggleMute: function () {
            muted = !muted;
            return muted;
        },
        isMuted: function () {
            return muted;
        },
        shoot: function (weaponId) {
            if (weaponId === "laser") {
                playTone("sawtooth", 960, 220, 0.22, 0.13);
            } else if (weaponId === "flame") {
                playNoise(0.09, 0.08, 1200);
            } else if (weaponId === "tesla") {
                playTone("sawtooth", 780, 1400, 0.11, 0.10);
                playTone("square", 440, 920, 0.12, 0.07);
            } else if (weaponId === "frost") {
                playTone("triangle", 1100, 520, 0.14, 0.11);
            } else if (weaponId === "ricochet") {
                playTone("square", 620, 320, 0.1, 0.10);
            } else {
                playTone("square", 320, 110, 0.11, 0.11);
            }
        },
        bounce: function () {
            playTone("triangle", 760, 1180, 0.07, 0.08);
        },
        brickHit: function () {
            playNoise(0.08, 0.11, 700);
        },
        steelHit: function () {
            playTone("square", 980, 740, 0.06, 0.07);
        },
        explosion: function (big) {
            playNoise(big ? 0.36 : 0.18, big ? 0.24 : 0.14, big ? 480 : 750);
            playTone("sawtooth", big ? 140 : 190, 36, big ? 0.32 : 0.16, big ? 0.15 : 0.09);
        },
        freeze: function () {
            playTone("sine", 1400, 700, 0.16, 0.10);
        },
        shatter: function () {
            playNoise(0.14, 0.15, 3200);
            playTone("triangle", 1900, 920, 0.12, 0.11);
        },
        awaken: function () {
            var notes = [523, 659, 784, 1046, 1318];
            notes.forEach(function (n, idx) {
                setTimeout(function () { playTone("square", n, n * 1.03, 0.18, 0.13); }, idx * 75);
            });
            playTone("sawtooth", 261, 523, 0.42, 0.11);
        },
        shock: function () {
            playTone("sawtooth", 1200, 280, 0.18, 0.11);
            playNoise(0.14, 0.09, 2400);
        },
        pickup: function () {
            playTone("square", 520, 780, 0.08, 0.09);
            setTimeout(function () { playTone("square", 780, 1040, 0.1, 0.09); }, 70);
        },
        transform: function () {
            playTone("sawtooth", 220, 880, 0.35, 0.14);
            setTimeout(function () { playTone("square", 440, 1320, 0.28, 0.12); }, 120);
        },
        cardPick: function () {
            playTone("square", 440, 660, 0.09, 0.10);
            setTimeout(function () { playTone("square", 660, 990, 0.14, 0.10); }, 80);
        },
        stageClear: function () {
            var notes = [523, 659, 784, 1046];
            notes.forEach(function (n, idx) {
                setTimeout(function () { playTone("square", n, n, 0.14, 0.11); }, idx * 95);
            });
        },
        gameOver: function () {
            var notes = [392, 349, 311, 261];
            notes.forEach(function (n, idx) {
                setTimeout(function () { playTone("sawtooth", n, n * 0.9, 0.2, 0.12); }, idx * 140);
            });
        }
    };
})();
