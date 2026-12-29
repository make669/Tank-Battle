(function (global) {
    // NES 2A03 四声道 Lookahead 芯片音乐引擎（Chris Wilson 25ms 前瞻 100ms 硬件时钟调度，掉帧绝不跑拍！）
    // 四声道：Pulse 1 (50% 方波 Lead) + Pulse 2 (25% 窄和声) + Triangle (Bass) + Noise (鼓组)
    var NOTE_FREQ = {
        "-": 0,
        C2: 65.41, D2: 73.42, Eb2: 77.78, E2: 82.41, F2: 87.31, G2: 98.00, Ab2: 103.83, A2: 110.00, Bb2: 116.54, B2: 123.47,
        C3: 130.81, D3: 146.83, Eb3: 155.56, E3: 164.81, F3: 174.61, G3: 196.00, Ab3: 207.65, A3: 220.00, Bb3: 233.08, B3: 246.94,
        C4: 261.63, D4: 293.66, Eb4: 311.13, E4: 329.63, F4: 349.23, Gb4: 369.99, G4: 392.00, Ab4: 415.30, A4: 440.00, Bb4: 466.16, B4: 493.88,
        C5: 523.25, D5: 587.33, Eb5: 622.25, E5: 659.25, F5: 698.46, G5: 783.99, Ab5: 830.61, A5: 880.00, Bb5: 932.33, C6: 1046.50
    };

    // 3 套循环 16 步（16 分音符）复古战歌谱面：常规战役 (128 BPM) / Boss 激战 (150 BPM) / 终焉母舰 P3 (165 BPM)
    var TRACKS = {
        title: {
            bpm: 116,
            lead: ["E4","-","G4","A4","B4","-","A4","G4","E4","-","D4","E4","G4","-","-","-"],
            harm: ["B3","-","E4","-","G4","-","E4","-","B3","-","B3","-","E4","-","-","-"],
            bass: ["E2","-","E2","-","G2","-","A2","-","B2","-","A2","-","G2","-","E2","-"],
            drum: ["K","-","H","-","S","-","H","-","K","-","H","K","S","-","H","-"]
        },
        battle: {
            bpm: 128,
            lead: ["E4","E4","-","G4","A4","-","G4","E4","D4","E4","G4","A4","B4","-","A4","G4"],
            harm: ["B3","-","E4","-","E4","-","D4","-","B3","-","D4","-","G4","-","E4","-"],
            bass: ["E2","E3","E2","E3","A2","A3","G2","G3","D2","D3","G2","G3","E2","E3","B2","E2"],
            drum: ["K","-","H","H","S","-","H","-","K","K","H","-","S","-","H","S"]
        },
        boss: {
            bpm: 150,
            lead: ["A4","C5","B4","A4","E5","-","Eb5","E5","G5","E5","D5","C5","B4","A4","G4","E4"],
            harm: ["E4","-","G4","-","A4","-","Ab4","-","B4","-","A4","-","G4","-","E4","-"],
            bass: ["A2","A2","A3","A2","E2","E2","E3","E2","G2","G2","G3","G2","E2","F2","G2","Ab2"],
            drum: ["K","H","K","H","S","H","K","H","K","K","S","H","S","K","S","H"]
        },
        boss_p3: {
            bpm: 165,
            lead: ["A5","E5","C5","E5","Bb5","F5","D5","F5","A5","E5","C5","A4","G5","E5","B4","E5"],
            harm: ["A4","-","A4","C5","Bb4","-","Bb4","D5","A4","-","C5","E5","E5","-","Ab4","B4"],
            bass: ["A2","A3","A2","A3","Bb2","Bb3","Bb2","Bb3","A2","A3","G2","G3","E2","E3","Ab2","E2"],
            drum: ["K","K","S","H","K","H","S","K","K","K","S","H","S","S","K","S"]
        }
    };

    var AudioEngine = {
        ctx: null,
        noiseBuf: null,
        muted: false,
        playing: false,
        mode: "title",
        bpm: 116,
        stepIndex: 0,
        nextNoteTime: 0,
        timerId: null,
        lookaheadMs: 25,
        scheduleAheadSec: 0.10,
        _visBound: false,

        ensureCtx: function () {
            if (typeof window === "undefined") return null;
            if (!this.ctx) {
                var AC = window.AudioContext || window.webkitAudioContext;
                if (!AC) return null;
                try {
                    this.ctx = new AC();
                } catch (e) {
                    return null;
                }
            }
            if (this.ctx.state === "suspended") {
                this.ctx.resume().catch(function () {});
            }
            if (!this.noiseBuf && this.ctx) {
                var len = Math.floor(this.ctx.sampleRate * 0.15);
                var buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
                var ch = buf.getChannelData(0);
                for (var i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
                this.noiseBuf = buf;
            }
            return this.ctx;
        },

        init: function () {
            if (typeof SaveManager !== "undefined") {
                var s = SaveManager.getSettings();
                this.muted = !!s.bgmMuted;
            }
            if (!this._visBound && typeof document !== "undefined") {
                this._visBound = true;
                var self = this;
                document.addEventListener("visibilitychange", function () {
                    if (document.hidden) self.pause();
                    else if (!self.muted) self.resume();
                });
            }
        },

        setMode: function (modeName, customBpm) {
            if (!TRACKS[modeName]) modeName = "battle";
            var changed = (this.mode !== modeName);
            this.mode = modeName;
            this.bpm = customBpm || TRACKS[modeName].bpm;
            if (changed) this.stepIndex = 0;
            if (!this.muted && typeof window !== "undefined") {
                this.start();
            }
        },

        setBpm: function (bpm) {
            this.bpm = Math.max(80, Math.min(200, bpm || 128));
        },

        toggleMute: function () {
            this.muted = !this.muted;
            if (typeof SaveManager !== "undefined") {
                SaveManager.updateSetting("bgmMuted", this.muted);
            }
            if (this.muted) this.pause();
            else this.start();
            return this.muted;
        },

        isMuted: function () {
            return this.muted;
        },

        start: function () {
            if (this.muted) return;
            var ctx = this.ensureCtx();
            if (!ctx) return;
            if (this.playing) return;
            this.playing = true;
            this.nextNoteTime = ctx.currentTime + 0.04;
            var self = this;
            this.timerId = setInterval(function () {
                self._scheduler();
            }, this.lookaheadMs);
        },

        pause: function () {
            this.playing = false;
            if (this.timerId) {
                clearInterval(this.timerId);
                this.timerId = null;
            }
        },

        resume: function () {
            if (!this.muted) this.start();
        },

        _scheduler: function () {
            if (!this.playing || !this.ctx) return;
            while (this.nextNoteTime < this.ctx.currentTime + this.scheduleAheadSec) {
                this._scheduleStep(this.stepIndex, this.nextNoteTime);
                var secPer16th = (60.0 / this.bpm) / 4.0;
                this.nextNoteTime += secPer16th;
                this.stepIndex = (this.stepIndex + 1) % 16;
            }
        },

        _scheduleStep: function (idx, time) {
            var tr = TRACKS[this.mode] || TRACKS.battle;
            var dur16 = (60.0 / this.bpm) / 4.0;

            var leadNote = tr.lead[idx];
            if (leadNote && NOTE_FREQ[leadNote]) {
                this._playOsc("square", NOTE_FREQ[leadNote], time, dur16 * 0.85, 0.038);
            }
            var harmNote = tr.harm[idx];
            if (harmNote && NOTE_FREQ[harmNote]) {
                this._playOsc("sawtooth", NOTE_FREQ[harmNote], time, dur16 * 0.72, 0.020);
            }
            var bassNote = tr.bass[idx];
            if (bassNote && NOTE_FREQ[bassNote]) {
                this._playOsc("triangle", NOTE_FREQ[bassNote], time, dur16 * 0.92, 0.055);
            }
            var drum = tr.drum[idx];
            if (drum === "K") this._playKick(time);
            else if (drum === "S") this._playNoiseDrum(time, 0.08, 1200, 0.036);
            else if (drum === "H") this._playNoiseDrum(time, 0.03, 4200, 0.016);
        },

        _playOsc: function (type, freq, startTime, duration, vol) {
            var c = this.ctx;
            var osc = c.createOscillator();
            var gain = c.createGain();
            osc.type = type;
            osc.frequency.setValueAtTime(freq, startTime);
            gain.gain.setValueAtTime(vol, startTime);
            gain.gain.exponentialRampToValueAtTime(0.0008, startTime + duration);
            osc.connect(gain);
            gain.connect(c.destination);
            osc.start(startTime);
            osc.stop(startTime + duration + 0.01);
        },

        _playKick: function (startTime) {
            var c = this.ctx;
            var osc = c.createOscillator();
            var gain = c.createGain();
            osc.type = "triangle";
            osc.frequency.setValueAtTime(145, startTime);
            osc.frequency.exponentialRampToValueAtTime(38, startTime + 0.09);
            gain.gain.setValueAtTime(0.07, startTime);
            gain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.095);
            osc.connect(gain);
            gain.connect(c.destination);
            osc.start(startTime);
            osc.stop(startTime + 0.10);
        },

        _playNoiseDrum: function (startTime, duration, cutoff, vol) {
            if (!this.noiseBuf) return;
            var c = this.ctx;
            var src = c.createBufferSource();
            src.buffer = this.noiseBuf;
            var flt = c.createBiquadFilter();
            flt.type = cutoff > 2000 ? "highpass" : "bandpass";
            flt.frequency.setValueAtTime(cutoff, startTime);
            var gain = c.createGain();
            gain.gain.setValueAtTime(vol, startTime);
            gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);
            src.connect(flt);
            flt.connect(gain);
            gain.connect(c.destination);
            src.start(startTime);
            src.stop(startTime + duration + 0.01);
        }
    };

    AudioEngine.TRACKS = TRACKS;
    global.AudioEngine = AudioEngine;
    if (typeof module !== "undefined" && module.exports) {
        module.exports = AudioEngine;
    }
})(typeof window !== "undefined" ? window : global);
