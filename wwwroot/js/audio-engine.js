let audioCtx = null;
let activeSources = [];
let playbackStart = 0;
let playbackBpm = 120;
let isPlaying = false;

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

function createNoiseBuffer(ctx, seconds) {
    const len = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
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
    activeSources.push(osc);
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
        activeSources.push(osc);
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
        activeSources.push(noise);
        const osc = ctx.createOscillator(); osc.type = "triangle"; osc.frequency.value = 180;
        const g2 = ctx.createGain();
        g2.gain.setValueAtTime(velocity * 0.5, startTime);
        g2.gain.exponentialRampToValueAtTime(0.001, startTime + 0.1);
        osc.connect(g2); g2.connect(ctx.destination);
        osc.start(startTime); osc.stop(startTime + 0.12);
        activeSources.push(osc);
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
        activeSources.push(noise);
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
        activeSources.push(osc);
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
}

export async function playSequence(notesJson, bpm) {
    const ctx = await resumeContext();
    stop();
    // re-set playing state after stop reset it
    isPlaying = true;
    playbackBpm = bpm;
    let notes;
    try { notes = JSON.parse(notesJson); } catch (e) { notes = []; }
    const secPerBeat = 60 / bpm;
    const start = ctx.currentTime + 0.1;
    console.log("playSequence", notes.length, "notes, ctx.state=", ctx.state, "start=", start);
    playbackStart = start;
    playbackBpm = bpm;
    isPlaying = true;
    for (const n of notes) {
        const t = start + (n.StartBeat || n.startBeat || 0) * secPerBeat;
        const dur = (n.DurationBeat || n.durationBeat || 1) * secPerBeat;
        const inst = n.Instrument || n.instrument || "Piano";
        const midi = n.Pitch != null ? n.Pitch : n.pitch;
        const vel = (n.Velocity != null ? n.Velocity : n.velocity) ?? 0.8;
        playTone(ctx, inst, midi, vel, t, Math.max(dur, 0.05));
    }
}

export function getPlayhead() {
    if (!isPlaying || !audioCtx) return { playing: false, currentBeat: 0, bpm: playbackBpm };
    const currentBeat = (audioCtx.currentTime - playbackStart) * (playbackBpm / 60);
    return { playing: true, currentBeat, bpm: playbackBpm };
}
