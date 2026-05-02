// ZzFX - Zuper Zmall Zound Zynth
// MIT License - Copyright 2019-2020 Frank Force
// https://github.com/KilledByAPixel/ZzFX
// var → accessibili come window.zzfxVolume e window.zzfxX da tutti gli script
var zzfxVolume = 0.8;
var zzfxX; // AudioContext

var zzfxR = 44100; // sample rate

// Play a ZzFX sound
const zzfx = (...z) => {
    zzfxX = zzfxX || new (window.AudioContext || window.webkitAudioContext)();
    if (zzfxX.state === 'suspended') zzfxX.resume();
    return zzfxPlay(zzfxG(...z));
};

// Play audio buffer
const zzfxPlay = (buffer, startTime = 0) => {
    if (!zzfxX || !buffer || buffer.length === 0) return null;
    const audioBuffer = zzfxX.createBuffer(1, buffer.length, zzfxR);
    audioBuffer.getChannelData(0).set(buffer);
    const source = zzfxX.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(zzfxX.destination);
    source.start(zzfxX.currentTime + startTime);
    return source;
};

// Generate samples from parameters
const zzfxG = (
    volume      = 1,
    randomness  = 0.05,
    frequency   = 220,
    attack      = 0,
    sustain     = 0,
    release     = 0.1,
    shape       = 0,    // 0=sine 1=square 2=sawtooth 3=triangle 4=tan 5=noise
    shapeCurve  = 1,
    slide       = 0,
    deltaSlide  = 0,
    pitchJump   = 0,
    pitchJumpTime = 0,
    repeatTime  = 0,
    noise       = 0,
    modulation  = 0,
    bitCrush    = 0,
    delay       = 0,
    sustainVolume = 1,
    decay       = 0,
    tremolo     = 0
) => {
    const PI2 = Math.PI * 2;

    // Apply pitch randomness
    frequency *= (1 + randomness * (Math.random() * 2 - 1)) * PI2 / zzfxR;

    // Convert time params to samples
    let attackS    = Math.max(1, Math.floor(attack    * zzfxR));
    let sustainS   = Math.max(0, Math.floor(sustain   * zzfxR));
    let decayS     = Math.max(0, Math.floor(decay     * zzfxR));
    let releaseS   = Math.max(1, Math.floor(release   * zzfxR));
    let delayS     = Math.max(0, Math.floor(delay     * zzfxR));
    let totalS     = attackS + sustainS + decayS + releaseS + delayS;

    let t = 0;
    let tm = 0;
    let freq = frequency;
    let slideR = slide   * PI2 / (zzfxR * zzfxR);
    let deltaSlideR = deltaSlide * PI2 / (zzfxR * zzfxR * zzfxR);
    let pitchJumpR = pitchJump * PI2 / zzfxR;
    let pitchJumpSamples = Math.floor(pitchJumpTime * zzfxR);
    let repeatS  = Math.floor(repeatTime * zzfxR);
    let modR     = modulation * PI2 / zzfxR;
    let bitCrushScale = bitCrush ? Math.pow(2, bitCrush) : 0;

    let samples = new Float32Array(totalS);
    let jumpApplied = false;

    for (let i = 0; i < totalS; i++) {
        // Pitch jump
        if (pitchJumpSamples > 0 && i === pitchJumpSamples && !jumpApplied) {
            freq += pitchJumpR;
            jumpApplied = true;
        }

        // Repeat
        if (repeatS && i % repeatS === 0 && i > 0) {
            freq = frequency;
            slideR = slide * PI2 / (zzfxR * zzfxR);
            jumpApplied = false;
        }

        freq += slideR;
        slideR += deltaSlideR;
        t += freq;
        tm += modR;

        // Waveform
        let s;
        const mt = Math.sin(tm);
        switch (shape) {
            case 1: s = (t / PI2 % 1 > 0.5) ? 1 : -1; break;                     // square
            case 2: s = 1 - 2 * (t / PI2 % 1); break;                             // sawtooth
            case 3: s = Math.abs(1 - 2 * (t / PI2 % 1)) * 2 - 1; break;          // triangle
            case 4: s = Math.tan(t); s = Math.max(-1, Math.min(1, s)); break;     // tan (clamped)
            case 5: s = Math.random() * 2 - 1; break;                              // noise
            default: s = Math.sin(t); break;                                        // sine
        }

        // Modulation
        if (modulation) s = Math.sin(t + s * mt);

        // Bit crush
        if (bitCrush) s = Math.round(s * bitCrushScale) / bitCrushScale;

        // Envelope
        let env;
        if (i < attackS) {
            env = i / attackS;
        } else if (i < attackS + sustainS) {
            env = 1;
        } else if (i < attackS + sustainS + decayS) {
            env = 1 - (i - attackS - sustainS) / decayS * (1 - sustainVolume);
        } else if (i < attackS + sustainS + decayS + releaseS) {
            env = sustainVolume * (1 - (i - attackS - sustainS - decayS) / releaseS);
        } else {
            env = 0;
        }

        // Tremolo
        if (tremolo) env *= 1 - tremolo * (Math.sin(PI2 * i / (zzfxR * 0.02)) * 0.5 + 0.5);

        samples[i] = Math.max(-1, Math.min(1, s * env * volume));
    }

    return samples;
};
