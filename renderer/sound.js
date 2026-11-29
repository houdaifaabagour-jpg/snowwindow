'use strict';

/*
 * Generative winter soundscape and interactive SFX via Web Audio API.
 * Runs exclusively on the primary display overlay and suspends automatically
 * when muted, disabled, locked, or sleeping.
 */

(() => {
  const Ctx = window.AudioContext || window.webkitAudioContext;

  const CHORDS = [
    [261.63, 329.63, 392.0, 493.88, 587.33, 659.25], // Cmaj9
    [220.0, 261.63, 329.63, 392.0, 493.88, 659.25], // Am9
    [174.61, 261.63, 329.63, 440.0, 523.25, 659.25], // Fmaj9
    [196.0, 261.63, 293.66, 392.0, 493.88, 659.25], // G6sus
  ];

  let ctx = null;
  let compressor = null;
  let sfxGain = null;
  let musicGain = null;
  let musicBus = null;
  let windGain = null;
  let breezeBus = null;
  let windFilter = null;
  let windSrc = null;
  let waterGain = null;
  let waterFilter = null;
  let waterSrc = null;
  let waterfallLevel = 0;
  let noiseBuf = null;

  let isPrimary = false;
  let isPaused = false;
  let latestSettings = {
    enabled: true,
    soundEnabled: true,
    sfxVolume: 55,
    bellsVolume: 75,
    iceVolume: 65,
    flowVolume: 60,
    musicEnabled: true,
    musicVolume: 30,
    breezeVolume: 35,
    intensity: 'medium',
  };

  let chordIdx = 0;
  let stepInBar = 0;
  let noteCountdown = 0.8;
  let frostLevelCur = 0;

  // Seamless FlowMusic loop player ("Winter Snowfall Ambient")
  let trackEl = null;
  let trackFailed = false;
  let trackVol = 0;

  const TRACK_SRC = '../assets/audio/winter-snowfall.ogg';

  function musicStyle() {
    const style = latestSettings.musicStyle || 'flowmusic';
    if (trackFailed && style === 'flowmusic') return 'musicbox';
    return style;
  }

  function wantsTrack() {
    const s = musicStyle();
    return musicActive() && !trackFailed && (s === 'flowmusic' || s === 'both');
  }

  function wantsChimes() {
    const s = musicStyle();
    return musicActive() && (s === 'musicbox' || s === 'both');
  }

  function ensureTrack() {
    if (trackEl || trackFailed || typeof Audio !== 'function') return trackEl;
    try {
      const a = new Audio(TRACK_SRC);
      a.loop = true;
      a.preload = 'auto';
      a.volume = 0;
      a.addEventListener('error', () => {
        trackFailed = true;
      });
      trackEl = a;
    } catch (_) {
      trackFailed = true;
      trackEl = null;
    }
    return trackEl;
  }

  function stepTrack(dt) {
    const play = wantsTrack();
    const rawMusic = typeof latestSettings.musicVolume === 'number' ? latestSettings.musicVolume : 30;
    const styleGain = musicStyle() === 'both' ? 0.55 : 0.72;
    const targetVol = play ? (clamp(rawMusic, 0, 100) / 100) * styleGain : 0;

    if (play) {
      const a = ensureTrack();
      if (a && a.paused) {
        a.play().catch(() => {});
      }
    }

    if (trackEl) {
      const step = Math.min(1, (dt || 0.016) * 2.5);
      trackVol += (targetVol - trackVol) * step;
      if (Math.abs(trackVol - targetVol) < 0.002) trackVol = targetVol;
      trackEl.volume = clamp(trackVol, 0, 1);
      if (!play && trackVol <= 0.002 && !trackEl.paused) {
        trackEl.pause();
      }
    }
  }

  const lastPlayed = {
    ice: 0,
    shovel: 0,
    bells: 0,
    cannon: 0,
    land: 0,
  };

  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

  function sfxActive() {
    return isPrimary && !isPaused && latestSettings.enabled !== false && latestSettings.soundEnabled !== false;
  }

  function musicActive() {
    return isPrimary && !isPaused && latestSettings.enabled !== false && latestSettings.musicEnabled === true;
  }

  function ensureNoiseBuffer(ac) {
    if (noiseBuf) return noiseBuf;
    const len = ac.sampleRate * 2;
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.04 * white) / 1.04;
      data[i] = white * 0.6 + last * 1.4;
    }
    noiseBuf = buf;
    return buf;
  }

  function ensureContext() {
    if (!Ctx || ctx) return ctx;
    try {
      ctx = new Ctx();
      compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -18;
      compressor.knee.value = 18;
      compressor.ratio.value = 4;
      compressor.attack.value = 0.005;
      compressor.release.value = 0.18;
      compressor.connect(ctx.destination);

      sfxGain = ctx.createGain();
      sfxGain.gain.value = 0;
      sfxGain.connect(compressor);

      musicGain = ctx.createGain();
      musicGain.gain.value = 0;
      musicGain.connect(compressor);

      // Gentle stereo winter-hall shimmer delay for celesta notes
      musicBus = ctx.createGain();
      musicBus.gain.value = 1;
      musicBus.connect(musicGain);

      const d1 = ctx.createDelay(1.0);
      const d2 = ctx.createDelay(1.0);
      d1.delayTime.value = 0.27;
      d2.delayTime.value = 0.41;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1850;
      const fb = ctx.createGain();
      fb.gain.value = 0.28;
      const wet = ctx.createGain();
      wet.gain.value = 0.34;

      musicBus.connect(d1);
      d1.connect(d2);
      d2.connect(lp);
      lp.connect(fb);
      fb.connect(d1);
      lp.connect(wet);
      wet.connect(musicGain);

      // Dedicated Winter Wind Breeze channel (independent of melody volume)
      breezeBus = ctx.createGain();
      breezeBus.gain.value = 0;
      breezeBus.connect(compressor);

      windFilter = ctx.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = 320;
      windFilter.Q.value = 1.6;
      windGain = ctx.createGain();
      windGain.gain.value = 0;
      windSrc = ctx.createBufferSource();
      windSrc.buffer = ensureNoiseBuffer(ctx);
      windSrc.loop = true;
      windSrc.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(breezeBus);
      windSrc.start();

      // Continuous rushing water stream for waterfall cursor mode
      waterFilter = ctx.createBiquadFilter();
      waterFilter.type = 'bandpass';
      waterFilter.frequency.value = 1050;
      waterFilter.Q.value = 0.75;
      waterGain = ctx.createGain();
      waterGain.gain.value = 0;
      waterSrc = ctx.createBufferSource();
      waterSrc.buffer = ensureNoiseBuffer(ctx);
      waterSrc.loop = true;
      waterSrc.connect(waterFilter);
      waterFilter.connect(waterGain);
      waterGain.connect(sfxGain);
      waterSrc.start();
    } catch (_) {
      ctx = null;
    }
    return ctx;
  }

  const chanScale = (key, def) => {
    const v = typeof latestSettings[key] === 'number' ? latestSettings[key] : def;
    return clamp(v, 0, 100) / 100;
  };

  function breezeActive() {
    return isPrimary && !isPaused && latestSettings.enabled !== false && (latestSettings.musicEnabled === true || latestSettings.soundEnabled !== false) && chanScale('breezeVolume', 35) > 0;
  }

  function syncVolumes() {
    if (!ctx) return;
    const now = ctx.currentTime;
    const rawSfx = typeof latestSettings.sfxVolume === 'number' ? latestSettings.sfxVolume : 55;
    const rawMusic = typeof latestSettings.musicVolume === 'number' ? latestSettings.musicVolume : 30;
    const rawBreeze = typeof latestSettings.breezeVolume === 'number' ? latestSettings.breezeVolume : 35;
    const sVol = sfxActive() ? clamp(rawSfx, 0, 100) / 100 : 0;
    const mVol = musicActive() ? clamp(rawMusic, 0, 100) / 100 : 0;
    const bVol = breezeActive() ? clamp(rawBreeze, 0, 100) / 100 : 0;

    sfxGain.gain.setTargetAtTime(sVol * 0.65, now, 0.08);
    musicGain.gain.setTargetAtTime(mVol * 0.48, now, 0.25);
    if (breezeBus) breezeBus.gain.setTargetAtTime(bVol * 0.45, now, 0.25);

    const anyOn = sVol > 0 || mVol > 0 || bVol > 0;
    if (anyOn && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    } else if (!anyOn && ctx.state === 'running') {
      setTimeout(() => {
        if (ctx && !sfxActive() && !musicActive() && !breezeActive() && ctx.state === 'running') {
          ctx.suspend().catch(() => {});
        }
      }, 450);
    }

    if (windFilter && windGain) {
      const blizzardBoost = latestSettings.intensity === 'blizzard' ? 1.45 : latestSettings.intensity === 'light' ? 0.55 : 1.0;
      const targetFreq = 260 + frostLevelCur * 180 + Math.sin(now * 0.35) * 70;
      windFilter.frequency.setTargetAtTime(targetFreq, now, 0.3);
      windGain.gain.setTargetAtTime(breezeActive() ? 0.14 * blizzardBoost : 0, now, 0.4);
    }
    if (waterFilter && waterGain) {
      const wf = sfxActive() ? clamp(waterfallLevel, 0, 1) * chanScale('flowVolume', 60) : 0;
      const wFreq = 880 + wf * 680 + Math.sin(now * 9.5) * 95;
      waterFilter.frequency.setTargetAtTime(wFreq, now, 0.06);
      waterGain.gain.setTargetAtTime(wf > 0.01 ? 0.09 + wf * 0.18 : 0, now, 0.08);
    }
    stepTrack(0.08);
  }

  function playCelestaNote(freq, gainLevel, duration = 2.0) {
    if (!ctx || !musicBus || ctx.state !== 'running') return;
    const now = ctx.currentTime;

    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const osc3 = ctx.createOscillator();
    const env = ctx.createGain();
    const bellEnv = ctx.createGain();

    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(freq, now);

    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(freq * 2, now);

    osc3.type = 'sine';
    osc3.frequency.setValueAtTime(freq * 3, now);

    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(gainLevel, now + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    bellEnv.gain.setValueAtTime(0.0001, now);
    bellEnv.gain.linearRampToValueAtTime(gainLevel * 0.24, now + 0.006);
    bellEnv.gain.exponentialRampToValueAtTime(0.0001, now + duration * 0.32);

    osc1.connect(env);
    osc2.connect(bellEnv);
    osc3.connect(bellEnv);
    env.connect(musicBus);
    bellEnv.connect(musicBus);

    osc1.start(now);
    osc2.start(now);
    osc3.start(now);
    osc1.stop(now + duration + 0.05);
    osc2.stop(now + duration + 0.05);
    osc3.stop(now + duration + 0.05);
  }

  function stepMusic(dt) {
    if (!wantsChimes()) return;
    if (!ensureContext() || ctx.state !== 'running') return;

    noteCountdown -= dt;
    if (noteCountdown > 0) return;

    const chimeScale = musicStyle() === 'both' ? 0.55 : 1;
    const chord = CHORDS[chordIdx];
    const isPhraseEnd = stepInBar === 5;
    if (stepInBar === 0) {
      // Warm gentle bass note on beat 1 of each bar
      playCelestaNote(chord[0] * 0.5, 0.14 * chimeScale, 2.8);
    }

    // Play an organic arpeggio / music-box note from current chord
    const notePool = stepInBar === 0 ? [1, 2] : [1, 2, 3, 4, 5];
    const pick = chord[notePool[Math.floor(Math.random() * notePool.length)]];
    const octave = frostLevelCur > 0.35 && Math.random() < 0.28 ? 2 : 1;
    playCelestaNote(pick * octave, (0.1 + Math.random() * 0.05) * chimeScale, 1.8 + Math.random() * 0.7);

    // Occasional soft harmony dyad
    if (Math.random() < 0.35) {
      const harmony = chord[Math.floor(Math.random() * 4)];
      setTimeout(() => {
        if (wantsChimes() && ctx && ctx.state === 'running') {
          playCelestaNote(harmony, 0.06 * chimeScale, 1.7);
        }
      }, 45);
    }

    stepInBar = (stepInBar + 1) % 6;
    if (stepInBar === 0) {
      chordIdx = (chordIdx + 1) % CHORDS.length;
    }
    noteCountdown = isPhraseEnd ? 1.45 + Math.random() * 0.6 : 0.62 + Math.random() * 0.28;
  }

  function playSleighBells(strength = 1) {
    const level = chanScale('bellsVolume', 75);
    if (!sfxActive() || level <= 0) return;
    const nowMs = performance.now();
    if (nowMs - lastPlayed.bells < 2200) return;
    lastPlayed.bells = nowMs;

    const ac = ensureContext();
    if (!ac) return;
    if (ac.state === 'suspended') ac.resume().catch(() => {});

    const jingles = 4;
    const baseNow = ac.currentTime;
    const ratios = [1.0, 1.49, 2.11, 2.74];
    for (let j = 0; j < jingles; j++) {
      const t = baseNow + j * (0.075 + Math.random() * 0.025);
      const baseFreq = 2250 + Math.random() * 650;
      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.075 * level * clamp(strength, 0.4, 1.2), t + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
      g.connect(sfxGain);

      for (const r of ratios) {
        const osc = ac.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(baseFreq * r, t);
        osc.connect(g);
        osc.start(t);
        osc.stop(t + 0.18);
      }
    }
  }

  function playIceShatter(count = 3) {
    const level = chanScale('iceVolume', 65);
    if (!sfxActive() || level <= 0) return;
    const nowMs = performance.now();
    if (nowMs - lastPlayed.ice < 130) return;
    lastPlayed.ice = nowMs;

    const ac = ensureContext();
    if (!ac) return;
    if (ac.state === 'suspended') ac.resume().catch(() => {});

    const t0 = ac.currentTime;
    const pings = Math.min(4, Math.max(1, count | 0));
    for (let i = 0; i < pings; i++) {
      const t = t0 + i * 0.022;
      const freq = 1850 + Math.random() * 2400;
      const osc = ac.createOscillator();
      const g = ac.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.12, t + 0.09);

      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.085 * level, t + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
      osc.connect(g);
      g.connect(sfxGain);
      osc.start(t);
      osc.stop(t + 0.13);
    }

    // Crisp micro-crack noise
    const src = ac.createBufferSource();
    src.buffer = ensureNoiseBuffer(ac);
    const hp = ac.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 3400;
    const ng = ac.createGain();
    ng.gain.setValueAtTime(0.095 * level, t0);
    ng.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.045);
    src.connect(hp);
    hp.connect(ng);
    ng.connect(sfxGain);
    src.start(t0, Math.random() * 0.8, 0.06);
  }

  function playShovel(motion = 0.5) {
    const level = chanScale('flowVolume', 60);
    if (!sfxActive() || level <= 0) return;
    const nowMs = performance.now();
    if (nowMs - lastPlayed.shovel < 175) return;
    lastPlayed.shovel = nowMs;

    const ac = ensureContext();
    if (!ac) return;
    if (ac.state === 'suspended') ac.resume().catch(() => {});

    const m = clamp(motion, 0.1, 1);
    const t0 = ac.currentTime;
    const src = ac.createBufferSource();
    src.buffer = ensureNoiseBuffer(ac);
    const bp = ac.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(750 + m * 850, t0);
    bp.frequency.linearRampToValueAtTime(520 + m * 600, t0 + 0.14);
    bp.Q.value = 1.4;

    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime((0.065 + m * 0.075) * level, t0 + 0.025);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.16);

    src.connect(bp);
    bp.connect(g);
    g.connect(sfxGain);
    src.start(t0, Math.random() * 1.1, 0.18);
  }

  function playCannon() {
    const level = chanScale('bellsVolume', 75);
    if (!sfxActive() || level <= 0) return;
    const nowMs = performance.now();
    if (nowMs - lastPlayed.cannon < 500) return;
    lastPlayed.cannon = nowMs;

    const ac = ensureContext();
    if (!ac) return;
    if (ac.state === 'suspended') ac.resume().catch(() => {});

    const t0 = ac.currentTime;
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(145, t0);
    osc.frequency.exponentialRampToValueAtTime(48, t0 + 0.13);

    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(0.16 * level, t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.15);

    osc.connect(g);
    g.connect(sfxGain);
    osc.start(t0);
    osc.stop(t0 + 0.17);
  }

  function playSnowLand() {
    const level = chanScale('flowVolume', 60);
    if (!sfxActive() || level <= 0) return;
    const nowMs = performance.now();
    if (nowMs - lastPlayed.land < 350) return;
    lastPlayed.land = nowMs;

    const ac = ensureContext();
    if (!ac) return;
    if (ac.state === 'suspended') ac.resume().catch(() => {});

    const t0 = ac.currentTime;
    const src = ac.createBufferSource();
    src.buffer = ensureNoiseBuffer(ac);
    const lp = ac.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 550;
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(0.095 * level, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.12);
    src.connect(lp);
    lp.connect(g);
    g.connect(sfxGain);
    src.start(t0, Math.random() * 1.0, 0.14);
  }

  function setPrimary(flag) {
    isPrimary = !!flag;
    syncVolumes();
  }

  function setPaused(flag) {
    isPaused = !!flag;
    syncVolumes();
  }

  function setWaterfall(level) {
    waterfallLevel = clamp(Number(level) || 0, 0, 1);
    if (waterfallLevel > 0.01 && sfxActive() && !ctx) {
      ensureContext();
    }
    if (ctx) syncVolumes();
  }

  function update(dt, settings, frostLevel) {
    if (settings) latestSettings = settings;
    if (typeof frostLevel === 'number') frostLevelCur = frostLevel;
    stepTrack(dt || 0);
    if ((sfxActive() || musicActive() || breezeActive()) && !ctx) {
      ensureContext();
    }
    if (ctx) {
      syncVolumes();
      stepMusic(dt || 0);
    }
  }

  window.SnowSound = {
    update,
    setPrimary,
    setPaused,
    setWaterfall,
    playSleighBells,
    playIceShatter,
    playShovel,
    playCannon,
    playSnowLand,
  };
})();
