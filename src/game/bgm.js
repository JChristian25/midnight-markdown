const SCHEDULER_INTERVAL_MS = 90;
const LOOKAHEAD_SEC = 0.14;
const MASTER_VOLUME = 0.24;

const MODE_CONFIGS = {
  menu: { bpm: 112, style: 'muzak', steps: 32 },
  shopping: { bpm: 112, style: 'muzak', steps: 32 },
  combat: { bpm: 126, style: 'synthwave', steps: 32 },
  boss: { bpm: 136, style: 'boss', steps: 32 },
};

// Warm 1990s supermarket bossa-nova progression: Cmaj7 -> Am7 -> Dm9 -> G13
const MUZAK_CHORDS = [
  [261.63, 329.63, 392.0, 493.88], // Cmaj7
  [220.0, 261.63, 329.63, 392.0], // Am7
  [293.66, 349.23, 440.0, 523.25], // Dm9
  [196.0, 293.66, 349.23, 493.88], // G13
];
const MUZAK_BASS = [
  130.81, 0, 0, 196.0, 196.0, 0, 130.81, 0,
  110.0, 0, 0, 164.81, 164.81, 0, 110.0, 0,
  146.83, 0, 0, 220.0, 220.0, 0, 146.83, 0,
  98.0, 0, 0, 146.83, 146.83, 0, 123.47, 0,
];
const MUZAK_CHORD_STEPS = new Set([0, 3, 6, 10, 12, 16, 19, 22, 26, 28]);
const MUZAK_MARIMBA = [
  523.25, 0, 659.25, 0, 783.99, 659.25, 587.33, 0,
  523.25, 0, 659.25, 783.99, 880.0, 0, 783.99, 0,
  659.25, 0, 587.33, 659.25, 783.99, 0, 659.25, 587.33,
  523.25, 0, 587.33, 659.25, 783.99, 0, 1046.5, 0,
];

// Driving midnight arcade synthwave: Am -> F -> Dm -> E
const COMBAT_ROOTS = [110.0, 87.31, 73.42, 82.41];
const COMBAT_ARPS = [
  [220.0, 261.63, 329.63, 440.0],
  [174.61, 220.0, 261.63, 349.23],
  [146.83, 174.61, 220.0, 293.66],
  [164.81, 207.65, 246.94, 329.63],
];

// Intensified double-tempo Mini-Boss riff (A Phrygian / diminished tension)
const BOSS_ROOTS = [110.0, 116.54, 110.0, 103.83];
const BOSS_LEAD = [
  440.0, 0, 523.25, 466.16, 440.0, 0, 659.25, 523.25,
  466.16, 0, 523.25, 587.33, 659.25, 0, 587.33, 466.16,
  440.0, 0, 659.25, 622.25, 659.25, 0, 880.0, 659.25,
  622.25, 587.33, 523.25, 466.16, 440.0, 523.25, 659.25, 0,
];

/**
 * Procedural Web Audio lookahead BGM synthesizer for Midnight Markdown.
 * Drives cheerful 1990s supermarket bossa-nova muzak, tape-slowdown power outages,
 * midnight synthwave combat grooves, and double-tempo Mini-Boss themes.
 */
export class BgmManager {
  constructor(muted = false) {
    this._muted = Boolean(muted);
    this._mode = 'off';
    this._ctx = null;
    this._ownsCtx = false;
    this._masterGain = null;
    this._outageFilter = null;
    this._noiseBuffer = null;
    this._timerId = null;
    this._nextStepTime = 0;
    this._stepIndex = 0;
    this._activeVoices = new Set();
    this._outageResetId = null;
    this._destroyed = false;
  }

  /**
   * Binds an existing Web Audio AudioContext (such as Phaser's SoundManager context).
   * @param {AudioContext|null} ctx
   */
  setContext(ctx) {
    if (this._destroyed || !ctx || typeof ctx.createOscillator !== 'function') return;
    if (this._ctx === ctx) return;
    this._teardownGraph();
    this._ctx = ctx;
    this._ownsCtx = false;
    this._noiseBuffer = null;
    this._ensureGraph();
    this._syncAudioParams();
  }

  /**
   * Unlocks or lazily initializes Web Audio playback inside a user gesture.
   */
  unlock() {
    if (this._destroyed) return;
    try {
      const ctx = this._ensureContext();
      if (!ctx) return;
      if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
        ctx
          .resume()
          .then(() => {
            if (!this._destroyed && !this._muted && MODE_CONFIGS[this._mode]) {
              this._ensureGraph();
              this._nextStepTime = ctx.currentTime + 0.03;
              this._tickScheduler();
            }
          })
          .catch(() => {});
      }
      this._ensureGraph();
      if (this._nextStepTime < ctx.currentTime) {
        this._nextStepTime = ctx.currentTime + 0.04;
      }
    } catch {
      // Ignore under restricted or headless environments
    }
  }

  /**
   * Switches the active procedural music mode.
   * @param {'menu'|'shopping'|'blackout'|'combat'|'boss'|'gameover'|'off'} mode
   */
  setMode(mode) {
    if (this._destroyed) return;
    const nextMode = mode || 'off';
    const prevMode = this._mode;
    this._mode = nextMode;

    if (this._outageResetId !== null) {
      clearTimeout(this._outageResetId);
      this._outageResetId = null;
    }

    if (nextMode === 'blackout' || nextMode === 'gameover' || nextMode === 'off') {
      this._stopScheduler();
      if (nextMode === 'gameover' || nextMode === 'off') {
        this._fadeAndSilence(nextMode === 'gameover' ? 0.25 : 0.08);
      } else {
        this._silenceImmediate();
      }
      return;
    }

    // Restore normal filter cutoff and master volume after any prior outage or fade
    this._restoreOutputStage();

    // Seamlessly keep muzak running across menu <-> shopping transitions
    const keptMuzak =
      (prevMode === 'menu' || prevMode === 'shopping') &&
      (nextMode === 'menu' || nextMode === 'shopping');

    if (!keptMuzak) {
      this._stepIndex = 0;
      if (this._ctx) {
        this._nextStepTime = this._ctx.currentTime + 0.04;
      }
    }

    if (!this._muted) {
      this._startScheduler();
    }
  }

  /**
   * Mutes or unmutes procedural BGM playback without resetting the active mode.
   * @param {boolean} muted
   */
  setMuted(muted) {
    this._muted = Boolean(muted);
    this._syncAudioParams();
    if (this._muted) {
      this._stopScheduler();
      this._stopActiveVoices();
    } else if (MODE_CONFIGS[this._mode]) {
      this.unlock();
      this._restoreOutputStage();
      if (this._ctx) {
        this._nextStepTime = this._ctx.currentTime + 0.04;
      }
      this._startScheduler();
    }
  }

  /**
   * Returns whether BGM is currently muted.
   * @returns {boolean}
   */
  isMuted() {
    return this._muted;
  }

  /**
   * Dramatically slows and filters active music like a dying tape player over ~650ms,
   * then transitions into total `'blackout'` silence.
   */
  triggerPowerOutage() {
    if (this._destroyed) return;
    this._stopScheduler();
    this._mode = 'blackout';

    if (this._outageResetId !== null) {
      clearTimeout(this._outageResetId);
      this._outageResetId = null;
    }

    try {
      const ctx = this._ctx;
      if (!ctx || !this._masterGain || !this._outageFilter) return;

      const now = ctx.currentTime;
      // Ensure at least one warm dying muzak chord is audible to pitch-bend if transitioning cleanly
      if (this._activeVoices.size === 0 && !this._muted && ctx.state === 'running') {
        for (const freq of MUZAK_CHORDS[0]) {
          this._playRhodesVoice(freq, now, 0.64, 0.13);
        }
      }

      for (const osc of this._activeVoices) {
        try {
          if (osc.detune) {
            osc.detune.cancelScheduledValues(now);
            osc.detune.setValueAtTime(osc.detune.value || 0, now);
            osc.detune.linearRampToValueAtTime(-2400, now + 0.62);
          }
        } catch {
          // Ignore individual voice errors
        }
      }

      this._outageFilter.frequency.cancelScheduledValues(now);
      this._outageFilter.frequency.setValueAtTime(
        Math.max(120, this._outageFilter.frequency.value || 18000),
        now
      );
      this._outageFilter.frequency.exponentialRampToValueAtTime(95, now + 0.62);

      this._masterGain.gain.cancelScheduledValues(now);
      this._masterGain.gain.setValueAtTime(
        Math.max(0.0001, this._masterGain.gain.value || (this._muted ? 0.0001 : MASTER_VOLUME)),
        now
      );
      this._masterGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.65);

      this._outageResetId = setTimeout(() => {
        this._outageResetId = null;
        if (this._mode === 'blackout') {
          this._stopActiveVoices();
        }
      }, 680);
    } catch {
      // Ignore Web Audio errors under headless environments
    }
  }

  /**
   * Stops scheduling and tears down internal audio nodes safely.
   */
  destroy() {
    this._destroyed = true;
    this._mode = 'off';
    this._stopScheduler();
    if (this._outageResetId !== null) {
      clearTimeout(this._outageResetId);
      this._outageResetId = null;
    }
    this._stopActiveVoices();
    this._teardownGraph();
    if (this._ownsCtx && this._ctx && typeof this._ctx.close === 'function') {
      try {
        this._ctx.close().catch(() => {});
      } catch {
        // Ignore close errors
      }
    }
    this._ctx = null;
    this._ownsCtx = false;
  }

  _ensureContext() {
    if (this._ctx) return this._ctx;
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    this._ctx = new AudioCtx();
    this._ownsCtx = true;
    return this._ctx;
  }

  _ensureGraph() {
    const ctx = this._ctx;
    if (!ctx || this._masterGain) return;
    try {
      this._outageFilter = ctx.createBiquadFilter();
      this._outageFilter.type = 'lowpass';
      this._outageFilter.frequency.setValueAtTime(18000, ctx.currentTime);
      this._outageFilter.Q.setValueAtTime(0.8, ctx.currentTime);

      this._masterGain = ctx.createGain();
      this._masterGain.gain.setValueAtTime(this._muted ? 0 : MASTER_VOLUME, ctx.currentTime);

      this._outageFilter.connect(this._masterGain);
      this._masterGain.connect(ctx.destination);
    } catch {
      this._outageFilter = null;
      this._masterGain = null;
    }
  }

  _teardownGraph() {
    try {
      this._outageFilter?.disconnect?.();
      this._masterGain?.disconnect?.();
    } catch {
      // Ignore disconnect errors
    }
    this._outageFilter = null;
    this._masterGain = null;
  }

  _syncAudioParams() {
    try {
      if (!this._ctx || !this._masterGain) return;
      const now = this._ctx.currentTime;
      this._masterGain.gain.cancelScheduledValues(now);
      this._masterGain.gain.setTargetAtTime(this._muted ? 0 : MASTER_VOLUME, now, 0.03);
    } catch {
      // Ignore
    }
  }

  _restoreOutputStage() {
    try {
      if (!this._ctx || !this._masterGain || !this._outageFilter) return;
      const now = this._ctx.currentTime;
      this._outageFilter.frequency.cancelScheduledValues(now);
      this._outageFilter.frequency.setValueAtTime(18000, now);
      this._masterGain.gain.cancelScheduledValues(now);
      this._masterGain.gain.setValueAtTime(this._muted ? 0 : MASTER_VOLUME, now);
    } catch {
      // Ignore
    }
  }

  _fadeAndSilence(fadeSec = 0.2) {
    try {
      if (!this._ctx || !this._masterGain) {
        this._stopActiveVoices();
        return;
      }
      const now = this._ctx.currentTime;
      this._masterGain.gain.cancelScheduledValues(now);
      this._masterGain.gain.setValueAtTime(
        Math.max(0.0001, this._masterGain.gain.value || MASTER_VOLUME),
        now
      );
      this._masterGain.gain.exponentialRampToValueAtTime(0.0001, now + fadeSec);
    } catch {
      // Ignore
    }
  }

  _silenceImmediate() {
    try {
      if (this._ctx && this._masterGain) {
        const now = this._ctx.currentTime;
        this._masterGain.gain.cancelScheduledValues(now);
        this._masterGain.gain.setValueAtTime(0.0001, now);
      }
    } catch {
      // Ignore
    }
    this._stopActiveVoices();
  }

  _stopActiveVoices() {
    for (const osc of [...this._activeVoices]) {
      try {
        osc.stop?.();
        osc.disconnect?.();
      } catch {
        // Ignore
      }
    }
    this._activeVoices.clear();
  }

  _startScheduler() {
    if (this._timerId !== null) return;
    this._tickScheduler();
    this._timerId = setInterval(() => this._tickScheduler(), SCHEDULER_INTERVAL_MS);
  }

  _stopScheduler() {
    if (this._timerId !== null) {
      clearInterval(this._timerId);
      this._timerId = null;
    }
  }

  _tickScheduler() {
    if (this._destroyed || this._muted) return;
    const cfg = MODE_CONFIGS[this._mode];
    if (!cfg) return;

    try {
      const ctx = this._ctx;
      if (!ctx || ctx.state !== 'running') return;
      this._ensureGraph();
      if (!this._outageFilter) return;

      const stepSec = 60 / cfg.bpm / 4;
      if (!Number.isFinite(this._nextStepTime) || this._nextStepTime < ctx.currentTime - 0.1) {
        this._nextStepTime = ctx.currentTime + 0.03;
      }

      while (this._nextStepTime < ctx.currentTime + LOOKAHEAD_SEC) {
        this._scheduleStep(cfg.style, this._stepIndex, this._nextStepTime, stepSec);
        this._nextStepTime += stepSec;
        this._stepIndex = (this._stepIndex + 1) % cfg.steps;
      }
    } catch {
      // Ignore scheduling errors under restricted contexts
    }
  }

  _scheduleStep(style, step, time, stepSec) {
    if (style === 'muzak') {
      this._scheduleMuzakStep(step, time, stepSec);
    } else if (style === 'synthwave') {
      this._scheduleCombatStep(step, time, stepSec);
    } else if (style === 'boss') {
      this._scheduleBossStep(step, time, stepSec);
    }
  }

  _scheduleMuzakStep(step, time, stepSec) {
    const chordIdx = Math.floor(step / 8) % MUZAK_CHORDS.length;
    if (MUZAK_CHORD_STEPS.has(step)) {
      const chord = MUZAK_CHORDS[chordIdx];
      for (const freq of chord) {
        this._playRhodesVoice(freq, time, stepSec * 2.8, 0.11);
      }
    }

    const bassFreq = MUZAK_BASS[step];
    if (bassFreq > 0) {
      this._playWarmBass(bassFreq, time, stepSec * 2.1, 0.34);
    }

    const melFreq = MUZAK_MARIMBA[step];
    if (melFreq > 0) {
      this._playMarimba(melFreq, time, stepSec * 1.4, 0.16);
    }

    // Crisp brushed closed hi-hat on 8th notes
    if (step % 2 === 0) {
      this._playBrushedHat(time, step % 4 === 2 ? 0.08 : 0.05);
    }
  }

  _scheduleCombatStep(step, time, stepSec) {
    const barIdx = Math.floor(step / 8) % COMBAT_ROOTS.length;
    const root = COMBAT_ROOTS[barIdx];
    const arpChord = COMBAT_ARPS[barIdx];

    // Driving octave bassline on 8th notes
    if (step % 2 === 0) {
      const freq = step % 4 === 2 ? root * 2 : root;
      this._playSynthBass(freq, time, stepSec * 1.65, 0.28, 620);
    }

    // Minor synth arpeggio pulse on 16ths
    const arpFreq = arpChord[step % arpChord.length];
    this._playArpNote(arpFreq, time, stepSec * 0.88, step % 2 === 0 ? 0.12 : 0.08);

    // Four-on-the-floor kick + crisp snare & hat groove
    if (step % 4 === 0) {
      this._playKick(time, 0.55);
    }
    if (step % 8 === 4) {
      this._playSnare(time, 0.22);
    }
    if (step % 2 === 1) {
      this._playBrushedHat(time, 0.075);
    }
  }

  _scheduleBossStep(step, time, stepSec) {
    const barIdx = Math.floor(step / 8) % BOSS_ROOTS.length;
    const root = BOSS_ROOTS[barIdx];

    // Relentless double-tempo 16th octave bass
    const bassFreq = step % 2 === 1 ? root * 2 : root;
    this._playSynthBass(bassFreq, time, stepSec * 0.85, 0.3, 880);

    // High tension lead
    const leadFreq = BOSS_LEAD[step];
    if (leadFreq > 0) {
      this._playBossLead(leadFreq, time, stepSec * 1.35, 0.15);
    }

    // Driving double kick + snare + hat
    if (step % 4 === 0 || step % 16 === 14) {
      this._playKick(time, 0.62);
    }
    if (step % 8 === 4) {
      this._playSnare(time, 0.28);
    }
    this._playBrushedHat(time, step % 2 === 1 ? 0.09 : 0.045);
  }

  _trackOsc(osc, stopTime) {
    this._activeVoices.add(osc);
    osc.onended = () => {
      this._activeVoices.delete(osc);
      try {
        osc.disconnect();
      } catch {
        // Ignore
      }
    };
    osc.stop(stopTime);
  }

  _playRhodesVoice(freq, time, dur, peak) {
    const ctx = this._ctx;
    const oscA = ctx.createOscillator();
    const oscB = ctx.createOscillator();
    const gain = ctx.createGain();
    const filter = ctx.createBiquadFilter();

    oscA.type = 'triangle';
    oscA.frequency.setValueAtTime(freq, time);
    oscB.type = 'sine';
    oscB.frequency.setValueAtTime(freq, time);
    oscB.detune.setValueAtTime(6, time);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1650, time);

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(peak, time + 0.016);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    oscA.connect(filter);
    oscB.connect(filter);
    filter.connect(gain);
    gain.connect(this._outageFilter);

    oscA.start(time);
    oscB.start(time);
    this._trackOsc(oscA, time + dur + 0.02);
    this._trackOsc(oscB, time + dur + 0.02);
  }

  _playWarmBass(freq, time, dur, peak) {
    const ctx = this._ctx;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, time);

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(peak, time + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    osc.connect(gain);
    gain.connect(this._outageFilter);
    osc.start(time);
    this._trackOsc(osc, time + dur + 0.02);
  }

  _playMarimba(freq, time, dur, peak) {
    const ctx = this._ctx;
    const osc = ctx.createOscillator();
    const overtone = ctx.createOscillator();
    const gain = ctx.createGain();
    const overGain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, time);
    overtone.type = 'sine';
    overtone.frequency.setValueAtTime(freq * 4, time);

    overGain.gain.setValueAtTime(0.18, time);
    overGain.gain.exponentialRampToValueAtTime(0.001, time + 0.045);

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(peak, time + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    osc.connect(gain);
    overtone.connect(overGain);
    overGain.connect(gain);
    gain.connect(this._outageFilter);

    osc.start(time);
    overtone.start(time);
    this._trackOsc(osc, time + dur + 0.02);
    this._trackOsc(overtone, time + 0.06);
  }

  _playSynthBass(freq, time, dur, peak, cutoffHz) {
    const ctx = this._ctx;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, time);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoffHz, time);
    filter.frequency.exponentialRampToValueAtTime(190, time + dur);
    filter.Q.setValueAtTime(2.5, time);

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(peak, time + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this._outageFilter);
    osc.start(time);
    this._trackOsc(osc, time + dur + 0.02);
  }

  _playArpNote(freq, time, dur, peak) {
    const ctx = this._ctx;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'square';
    osc.frequency.setValueAtTime(freq, time);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2100, time);
    filter.frequency.exponentialRampToValueAtTime(650, time + dur);

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(peak, time + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this._outageFilter);
    osc.start(time);
    this._trackOsc(osc, time + dur + 0.02);
  }

  _playBossLead(freq, time, dur, peak) {
    const ctx = this._ctx;
    const oscA = ctx.createOscillator();
    const oscB = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    oscA.type = 'sawtooth';
    oscA.frequency.setValueAtTime(freq, time);
    oscB.type = 'square';
    oscB.frequency.setValueAtTime(freq, time);
    oscB.detune.setValueAtTime(-9, time);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(3200, time);
    filter.frequency.exponentialRampToValueAtTime(920, time + dur);

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(peak, time + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    oscA.connect(filter);
    oscB.connect(filter);
    filter.connect(gain);
    gain.connect(this._outageFilter);

    oscA.start(time);
    oscB.start(time);
    this._trackOsc(oscA, time + dur + 0.02);
    this._trackOsc(oscB, time + dur + 0.02);
  }

  _playKick(time, peak) {
    const ctx = this._ctx;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(135, time);
    osc.frequency.exponentialRampToValueAtTime(42, time + 0.11);

    gain.gain.setValueAtTime(peak, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.14);

    osc.connect(gain);
    gain.connect(this._outageFilter);
    osc.start(time);
    this._trackOsc(osc, time + 0.15);
  }

  _playSnare(time, peak) {
    const ctx = this._ctx;
    const buffer = this._getNoiseBuffer();
    if (buffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = buffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1800, time);
      filter.Q.setValueAtTime(0.9, time);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(peak, time);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.12);

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(this._outageFilter);
      noise.start(time);
      noise.stop(time + 0.13);
    }

    const body = ctx.createOscillator();
    const bodyGain = ctx.createGain();
    body.type = 'triangle';
    body.frequency.setValueAtTime(210, time);
    body.frequency.exponentialRampToValueAtTime(110, time + 0.07);
    bodyGain.gain.setValueAtTime(peak * 0.65, time);
    bodyGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.08);

    body.connect(bodyGain);
    bodyGain.connect(this._outageFilter);
    body.start(time);
    this._trackOsc(body, time + 0.09);
  }

  _playBrushedHat(time, peak) {
    const ctx = this._ctx;
    const buffer = this._getNoiseBuffer();
    if (!buffer) return;
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(6400, time);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(peak, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.038);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this._outageFilter);
    noise.start(time);
    noise.stop(time + 0.042);
  }

  _getNoiseBuffer() {
    if (!this._ctx) return null;
    if (this._noiseBuffer) return this._noiseBuffer;
    const len = Math.floor(this._ctx.sampleRate * 0.25);
    const buffer = this._ctx.createBuffer(1, len, this._ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }
    this._noiseBuffer = buffer;
    return buffer;
  }
}
