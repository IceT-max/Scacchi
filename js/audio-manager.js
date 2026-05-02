'use strict';

class AudioManager {
    constructor() {
        this.sfxVolume     = 0.8;
        this.musicVolume   = 0.4;
        this._musicNode    = null;   // setTimeout ID del loop
        this._musicGain    = null;   // GainNode master per il volume
        this._enabled      = true;
        this._musicEnabled = true;
    }

    // ── ZzFX Sound Definitions ───────────────────────────────────────────────
    // Ogni entry è un array di parametri zzfxG; params[0] viene scalato per sfxVolume al play.

    _sounds = {
        move:      [[0.6, 0.03, 520,  0,    0.005, 0.06, 0, 1,   0,  0,   0,    0,    0, 0,   0, 0, 0,    1,   0.02, 0  ]],
        capture:   [[0.9, 0.05, 180,  0,    0.01,  0.12, 3, 1.5,-2,  0,   0,    0,    0, 0.2, 0, 0, 0,    1,   0.06, 0  ]],
        check:     [[0.8, 0.02, 880,  0,    0.02,  0.25, 0, 3,   4,  0,   0,    0,    0, 0,   0, 0, 0.05, 1,   0,    0.2]],
        castle:    [[0.7, 0.04, 380,  0,    0.08,  0.15, 2, 1,   1,  0,   0,    0,    0, 0,   0, 0, 0.03, 1,   0.04, 0  ]],
        promotion: [[1.0, 0.02, 660,  0,    0.1,   0.3,  0, 4,   0,  0,   330,  0.12, 0, 0,   0, 0, 0.05, 1,   0,    0  ]],
        victory: [
            [1.0, 0.02, 660,  0,    0.05, 0.2, 0, 5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0],
            [1.0, 0.02, 880,  0.12, 0.05, 0.2, 0, 5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0],
            [1.0, 0.02, 1100, 0.24, 0.1,  0.4, 0, 5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0],
        ],
        defeat:    [[0.8, 0.02, 440,  0,    0.1,   0.5,  0, 1,  -3, 0,   0,    0,    0, 0,   0, 0, 0,    0.6, 0.3,  0.1]],
        stalemate: [[0.6, 0.03, 330,  0,    0.1,   0.4,  1, 1,   0, 0,   0,    0,    0, 0,   0, 0, 0,    0.7, 0.2,  0  ]],
        select:    [[0.4, 0.02, 700,  0,    0,     0.04, 0, 2,   0, 0,   0,    0,    0, 0,   0, 0, 0,    1,   0,    0  ]],
        invalid:   [[0.5, 0.05, 120,  0,    0.02,  0.1,  4, 1,   0, 0,   0,    0,    0, 0.3, 0, 3, 0,    0.8, 0,    0  ]],
        button:    [[0.3, 0.02, 600,  0,    0,     0.05, 0, 1,   0, 0,   0,    0,    0, 0,   0, 0, 0,    1,   0,    0  ]],
    };

    play(name) {
        if (!this._enabled) return;
        const defs = this._sounds[name];
        if (!defs) return;
        try {
            defs.forEach(p => {
                const params = p.slice();
                params[0] = params[0] * this.sfxVolume;
                zzfx(...params);
            });
        } catch (e) {}
    }

    // ── Musica ambient (Web Audio API — identica al progetto Dama) ───────────
    // Progressione: Cmaj7 → Am7 → Fmaj7 → G7 (loop ~24 s)
    // Piano sintetico: triangle + sine detuned, filtro lowpass, eco leggero.

    _playNote(ctx, dest, freq, startTime, duration, volume, detune = 0) {
        const osc  = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type  = 'triangle';
        osc2.type = 'sine';
        osc.frequency.value  = freq;
        osc2.frequency.value = freq;
        osc.detune.value     = detune;
        osc2.detune.value    = detune + 7; // lieve chorus

        const attack  = Math.min(0.06, duration * 0.15);
        const release = Math.min(0.9,  duration * 0.55);

        gain.gain.setValueAtTime(0, startTime);
        gain.gain.linearRampToValueAtTime(volume, startTime + attack);
        gain.gain.setValueAtTime(volume, startTime + duration - release);
        gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

        osc.connect(gain);
        osc2.connect(gain);
        gain.connect(dest);

        osc.start(startTime);
        osc2.start(startTime);
        osc.stop(startTime + duration + 0.05);
        osc2.stop(startTime + duration + 0.05);
    }

    _playMusicLoop() {
        if (!zzfxX || !this._musicGain || !this._musicGain._filter) return;

        const CHORDS = [
            [130.81, 164.81, 196.00, 246.94],  // Cmaj7  C3 E3 G3 B3
            [110.00, 130.81, 164.81, 196.00],  // Am7    A2 C3 E3 G3
            [174.61, 220.00, 261.63, 329.63],  // Fmaj7  F3 A3 C4 E4
            [ 98.00, 123.47, 146.83, 174.61],  // G7     G2 B2 D3 F3
        ];
        const MELODY = [
            523.25, 587.33, 659.25, 783.99, 880.00,  // C5 D5 E5 G5 A5
            783.99, 659.25, 587.33, 523.25, 440.00,  // scende
            493.88, 523.25, 587.33, 659.25, 523.25,  // variazione
            440.00, 493.88, 523.25, 392.00, 440.00,  // coda
        ];

        const ctx      = zzfxX;
        const dest     = this._musicGain._filter;
        const chordLen = 6.0;
        const totalTime = CHORDS.length * chordLen;
        const t = ctx.currentTime + 0.05;

        CHORDS.forEach((chord, ci) => {
            const ct = t + ci * chordLen;
            chord.forEach((freq, ni) => {
                const vol = ni === 0 ? 0.10 : 0.06;
                this._playNote(ctx, dest, freq, ct + ni * 0.06, chordLen * 0.88, vol, -5 + ni * 3);
            });
        });

        const melLen = 1.2;
        MELODY.forEach((freq, mi) => {
            const mt = t + mi * melLen + 1.0;
            this._playNote(ctx, dest, freq, mt, melLen * 0.75, 0.055, 12);
        });

        this._musicNode = setTimeout(() => {
            if (this._musicEnabled && this._musicGain) this._playMusicLoop();
        }, totalTime * 1000 - 200);
    }

    _buildAmbientMusic() {
        try {
            zzfxX = zzfxX || new (window.AudioContext || window.webkitAudioContext)();
            if (zzfxX.state === 'suspended') zzfxX.resume();
            const ctx = zzfxX;

            this._musicGain = ctx.createGain();
            this._musicGain.gain.value = this.musicVolume * 0.175;

            const filter = ctx.createBiquadFilter();
            filter.type = 'lowpass';
            filter.frequency.value = 2200;
            filter.Q.value = 0.7;

            const delay = ctx.createDelay(0.6);
            delay.delayTime.value = 0.38;
            const delayGain = ctx.createGain();
            delayGain.gain.value = 0.28;

            filter.connect(this._musicGain);
            filter.connect(delay);
            delay.connect(delayGain);
            delayGain.connect(this._musicGain);
            this._musicGain.connect(ctx.destination);

            this._musicGain._filter = filter;

            this._playMusicLoop();
        } catch (e) {}
    }

    startMusic() {
        if (!this._musicEnabled || this._musicNode) return;
        this._buildAmbientMusic();
    }

    stopMusic() {
        if (this._musicNode) {
            clearTimeout(this._musicNode);
            this._musicNode = null;
        }
        if (this._musicGain) {
            try { this._musicGain.disconnect(); } catch (e) {}
            this._musicGain = null;
        }
    }

    toggleMusic(on) {
        this._musicEnabled = on;
        if (on) this.startMusic();
        else    this.stopMusic();
    }

    setMusicVolume(v) {
        this.musicVolume = Math.max(0, Math.min(1, v));
        if (this._musicGain)
            this._musicGain.gain.value = this.musicVolume * 0.175;
    }

    setSfxVolume(v) {
        this.sfxVolume = Math.max(0, Math.min(1, v));
    }

    setEnabled(on) { this._enabled = on; }

    playFallback(name) {
        const map = { victory: 'sfx/vincitore.mp3', defeat: 'sfx/perso.mp3' };
        const src = map[name];
        if (!src) return;
        try {
            const a = new Audio(src);
            a.volume = this.sfxVolume;
            a.play().catch(() => {});
        } catch (e) {}
    }
}
