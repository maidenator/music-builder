let audioCtx = null;
let activeSources = [];
let playbackStart = 0;
let playbackBpm = 120;
let playbackEnd = Infinity;
let isPlaying = false;

// Keep the source list bounded: a long sequence would otherwise retain every
// oscillator until the user presses stop.
function track(source) {
    activeSources.push(source);
    source.addEventListener("ended", () => {
        const i = activeSources.indexOf(source);
        if (i >= 0) activeSources.splice(i, 1);
    });
}

function ensureContext() {
    if (!audioCtx) {
        audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    return audioCtx;
}

async function resumeContext() {
    const ctx = ensureContext();
    if (ctx.state === "suspended") {
        try { await ctx.resume(); } catch (e) { }
    }
    return ctx;
}

function midiToFreq(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
}

const noiseCache = new Map();

function createNoiseBuffer(ctx, seconds) {
    const key = Math.round(seconds * 1000);
    const cached = noiseCache.get(key);
    if (cached) return cached;

    const len = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    noiseCache.set(key, buffer);
    return buffer;
}

function envelope(ctx, gain, attack, decay, sustain, release, duration, velocity, startTime) {
    const v = Math.max(0.001, velocity);
    const now = (startTime != null) ? startTime : ctx.currentTime;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(v, now + attack);
    gain.gain.exponentialRampToValueAtTime(Math.max(sustain * v, 0.0001), now + attack + decay);
    gain.gain.setValueAtTime(Math.max(sustain * v, 0.0001), now + duration);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration + release);
}

function playTone(ctx, inst, midi, velocity, startTime, duration) {
    const freq = midiToFreq(midi);
    const gain = ctx.createGain();
    gain.connect(ctx.destination);

    let osc;
    switch (inst) {
        case "Guitar":
            osc = ctx.createOscillator(); osc.type = "sawtooth"; osc.frequency.value = freq;
            break;
        case "Flute":
            osc = ctx.createOscillator(); osc.type = "sine"; osc.frequency.value = freq;
            break;
        case "Bass":
            osc = ctx.createOscillator(); osc.type = "square"; osc.frequency.value = freq / 2;
            break;
        case "Strings":
            osc = ctx.createOscillator(); osc.type = "sawtooth"; osc.frequency.value = freq;
            break;
        case "Organ":
            osc = ctx.createOscillator(); osc.type = "square"; osc.frequency.value = freq;
            break;
        case "DrumKit":
            playDrum(ctx, midi, velocity, startTime, duration, gain);
            return;
        default: // Piano
            osc = ctx.createOscillator(); osc.type = "triangle"; osc.frequency.value = freq;
            break;
    }

    osc.connect(gain);
    const attack = inst === "Flute" || inst === "Strings" ? 0.08 : 0.005;
    const decay = 0.1;
    const sustain = inst === "Organ" ? 0.8 : 0.4;
    const release = inst === "Strings" ? 0.4 : 0.15;
    envelope(ctx, gain, attack, decay, sustain, release, duration, velocity, startTime);

    osc.start(startTime);
    osc.stop(startTime + duration + release + 0.05);
    track(osc);
}

function playDrum(ctx, midi, velocity, startTime, duration, gain) {
    gain.gain.value = velocity;
    if (midi === 36 || midi === 35) {
        // kick
        const osc = ctx.createOscillator();
        osc.type = "sine";
        osc.frequency.setValueAtTime(150, startTime);
        osc.frequency.exponentialRampToValueAtTime(40, startTime + 0.12);
        const g = ctx.createGain();
        g.gain.setValueAtTime(velocity, startTime);
        g.gain.exponentialRampToValueAtTime(0.001, startTime + 0.25);
        osc.connect(g); g.connect(ctx.destination);
        osc.start(startTime); osc.stop(startTime + 0.3);
        track(osc);
    } else if (midi === 38 || midi === 40) {
        // snare: noise + tone
        const noise = ctx.createBufferSource();
        noise.buffer = createNoiseBuffer(ctx, 0.2);
        const filter = ctx.createBiquadFilter(); filter.type = "highpass"; filter.frequency.value = 1000;
        const g = ctx.createGain();
        g.gain.setValueAtTime(velocity, startTime);
        g.gain.exponentialRampToValueAtTime(0.001, startTime + 0.2);
        noise.connect(filter); filter.connect(g); g.connect(ctx.destination);
        noise.start(startTime); noise.stop(startTime + 0.2);
        track(noise);
        const osc = ctx.createOscillator(); osc.type = "triangle"; osc.frequency.value = 180;
        const g2 = ctx.createGain();
        g2.gain.setValueAtTime(velocity * 0.5, startTime);
        g2.gain.exponentialRampToValueAtTime(0.001, startTime + 0.1);
        osc.connect(g2); g2.connect(ctx.destination);
        osc.start(startTime); osc.stop(startTime + 0.12);
        track(osc);
    } else if (midi === 42 || midi === 44 || midi === 46) {
        // hihat
        const noise = ctx.createBufferSource();
        noise.buffer = createNoiseBuffer(ctx, 0.1);
        const filter = ctx.createBiquadFilter(); filter.type = "highpass"; filter.frequency.value = 7000;
        const g = ctx.createGain();
        const dur = midi === 46 ? 0.3 : 0.06;
        g.gain.setValueAtTime(velocity * 0.6, startTime);
        g.gain.exponentialRampToValueAtTime(0.001, startTime + dur);
        noise.connect(filter); filter.connect(g); g.connect(ctx.destination);
        noise.start(startTime); noise.stop(startTime + dur + 0.02);
        track(noise);
    } else {
        // tom / generic
        const osc = ctx.createOscillator(); osc.type = "sine";
        osc.frequency.setValueAtTime(200, startTime);
        osc.frequency.exponentialRampToValueAtTime(80, startTime + 0.15);
        const g = ctx.createGain();
        g.gain.setValueAtTime(velocity, startTime);
        g.gain.exponentialRampToValueAtTime(0.001, startTime + 0.2);
        osc.connect(g); g.connect(ctx.destination);
        osc.start(startTime); osc.stop(startTime + 0.25);
        track(osc);
    }
}

export async function init() {
    const ctx = await resumeContext();
    if (typeof window !== "undefined") {
        window.__audioEnsure = () => { resumeContext(); };
        if (!window.__audioUnlockRegistered) {
            window.__audioUnlockRegistered = true;
            const unlock = () => { try { resumeContext(); } catch (e) { } };
            document.addEventListener("click", unlock, true);
            document.addEventListener("keydown", unlock, true);
        }
    }
    return true;
}

export async function previewNote(instrument, midi) {
    const ctx = await resumeContext();
    playTone(ctx, instrument, midi, 0.8, ctx.currentTime, 0.3);
}

export function stop() {
    for (const s of activeSources) {
        try { s.stop(); } catch (e) { /* already stopped */ }
    }
    activeSources = [];
    isPlaying = false;
    playbackEnd = Infinity;
}

export async function playSequence(notesJson, bpm, totalBeats) {
    const ctx = await resumeContext();
    stop();

    let notes;
    try { notes = JSON.parse(notesJson); } catch (e) { notes = []; }
    if (!Array.isArray(notes) || notes.length === 0) {
        isPlaying = false;
        return;
    }

    const safeBpm = Number.isFinite(bpm) && bpm > 0 ? bpm : 120;
    const secPerBeat = 60 / safeBpm;
    const start = ctx.currentTime + 0.1;

    playbackStart = start;
    playbackBpm = safeBpm;
    isPlaying = true;

    let lastNoteEnd = 0;
    for (const n of notes) {
        const startBeat = Number(n.StartBeat ?? n.startBeat ?? 0) || 0;
        const durationBeat = Number(n.DurationBeat ?? n.durationBeat ?? 1) || 1;
        const inst = n.Instrument || n.instrument || "Piano";
        const midi = n.Pitch != null ? n.Pitch : n.pitch;
        const vel = (n.Velocity != null ? n.Velocity : n.velocity) ?? 0.8;
        if (midi == null) continue;

        const t = start + startBeat * secPerBeat;
        const dur = Math.max(durationBeat * secPerBeat, 0.05);
        playTone(ctx, inst, midi, vel, t, dur);
        lastNoteEnd = Math.max(lastNoteEnd, t + dur);
    }

    // End where the grid ends, but never truncate the audio's own tail.
    const beats = Number.isFinite(totalBeats) && totalBeats > 0 ? totalBeats : 0;
    playbackEnd = Math.max(start + beats * secPerBeat, lastNoteEnd + 0.05);
}

export function getPlayhead() {
    if (!isPlaying || !audioCtx) return { playing: false, currentBeat: 0, bpm: playbackBpm };

    if (audioCtx.currentTime >= playbackEnd) {
        isPlaying = false;
        const currentBeat = (playbackEnd - playbackStart) * (playbackBpm / 60);
        return { playing: false, currentBeat: Math.max(0, currentBeat), bpm: playbackBpm };
    }

    const currentBeat = (audioCtx.currentTime - playbackStart) * (playbackBpm / 60);
    return { playing: true, currentBeat, bpm: playbackBpm };
}
