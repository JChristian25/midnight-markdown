import { AUDIO_DEFAULTS } from '../config/catalog.js';

const DEFAULT_LISTENER_X = 960;
const PAN_HALF_RANGE = 420;
const MAX_STEREO_PAN = 0.75;
const AMBIENT_GAIN = 0.018;

const UI_KEY_MAP = {
  click: 'ui_click',
  confirm: 'ui_confirm',
  start: 'ui_confirm',
  ready: 'ui_confirm',
  upgrade: 'ui_upgrade',
  buy: 'ui_upgrade',
  tier: 'ui_upgrade',
  rarity: 'ui_upgrade',
  heal: 'ui_upgrade',
  error: 'ui_error',
  invalid: 'ui_error',
  cant_afford: 'ui_error',
};

const TIN_HIT_KEYS = ['tin_hit_1', 'tin_hit_2', 'tin_hit_3'];
const CART_RAM_KEYS = ['cart_ram_1', 'cart_ram_2'];
const COIN_KEYS = ['coins_1', 'coins_2'];
const STEP_KEYS = ['step_1', 'step_2', 'step_3'];

function pickRandom(list) {
  return list[Math.floor(Math.random() * list.length)];
}

/**
 * Phaser 4 SoundManager wrapper & spatial Web Audio controller for Midnight Markdown.
 * All audio operations are guarded in try/catch for headless and unit-test safety.
 */
export class SfxManager {
  constructor(muted = false, volume = AUDIO_DEFAULTS.sfxVolume) {
    this.muted = Boolean(muted);
    this.volume = Math.max(0, Math.min(1, Number(volume) || AUDIO_DEFAULTS.sfxVolume));
    this.eerieLevel = 0;
    this.scene = null;
    this.sound = null;
    this.ambientWanted = false;
    this._ambientNodes = null;
    this._fallbackCtx = null;
    this._onUnlocked = null;
    this._lastFreezeSfxAt = 0;
  }

  /**
   * Binds a Phaser.Scene whose SoundManager (`scene.sound`) handles real asset playback.
   * @param {Phaser.Scene|null} scene
   */
  attachScene(scene) {
    this.detachScene();
    this.scene = scene || null;
    this.sound = scene?.sound || null;
    try {
      if (this.sound) {
        if (typeof this.sound.once === 'function' && this.sound.locked) {
          this._onUnlocked = () => {
            if (this.ambientWanted && !this.muted) {
              this._startAmbient();
            }
          };
          this.sound.once('unlocked', this._onUnlocked);
        }
      }
      if (this.ambientWanted && !this.muted) {
        this._startAmbient();
      }
    } catch {
      // Ignore under headless / mocked scene managers
    }
  }

  /**
   * Unbinds the current scene and tears down the fluorescent ambient hum cleanly.
   */
  detachScene() {
    try {
      if (this.sound && this._onUnlocked && typeof this.sound.off === 'function') {
        this.sound.off('unlocked', this._onUnlocked);
      }
    } catch {
      // Ignore cleanup errors
    }
    this._onUnlocked = null;
    this._stopAmbient();
    this.sound = null;
    this.scene = null;
  }

  /**
   * Enables or disables all combat, UI, and ambient audio output.
   * Does not touch global SoundManager.mute so BGM stays independent.
   * @param {boolean} bool
   */
  setMuted(bool) {
    this.muted = Boolean(bool);
    if (this.muted) {
      this._stopAmbient();
    } else if (this.ambientWanted) {
      this._startAmbient();
    }
  }

  /**
   * Sets master SFX volume [0..1] for sample playback and procedural synths.
   * @param {number} volume
   */
  setVolume(volume) {
    const num = Number(volume);
    this.volume = Number.isFinite(num) ? Math.max(0, Math.min(1, num)) : AUDIO_DEFAULTS.sfxVolume;
    if (this._ambientNodes?.masterGain && this._ambientNodes?.ctx) {
      try {
        const now = this._ambientNodes.ctx.currentTime;
        this._ambientNodes.masterGain.gain.setTargetAtTime(
          this.muted ? 0 : AMBIENT_GAIN * this.volume,
          now,
          0.04
        );
      } catch {
        // Ignore
      }
    }
  }

  getVolume() {
    return this.volume;
  }

  /**
   * Computes clamped stereo pan [-0.75, 0.75] relative to listener/player X.
   * @param {number} [x]
   * @param {number} [listenerX=DEFAULT_LISTENER_X]
   * @returns {number}
   */
  computePan(x, listenerX = DEFAULT_LISTENER_X) {
    if (!Number.isFinite(x)) return 0;
    const center = Number.isFinite(listenerX) ? listenerX : DEFAULT_LISTENER_X;
    return Math.max(-MAX_STEREO_PAN, Math.min(MAX_STEREO_PAN, (x - center) / PAN_HALF_RANGE));
  }

  /**
   * Returns a slight random playback rate in [0.93, 1.08] for organic SFX variation.
   * @param {number} [min=0.93]
   * @param {number} [max=1.08]
   * @returns {number}
   */
  randomRate(min = 0.93, max = 1.08) {
    return min + Math.random() * (max - min);
  }

  _hasCachedKey(key) {
    try {
      const audioCache = this.scene?.cache?.audio;
      if (!audioCache) return true;
      if (typeof audioCache.exists === 'function') return audioCache.exists(key);
      if (typeof audioCache.has === 'function') return audioCache.has(key);
      return true;
    } catch {
      return false;
    }
  }

  _playSound(key, { volume = 0.6, pan = 0, rate = 1 } = {}) {
    if (this.muted || this.volume <= 0) return false;
    try {
      if (!this.sound || typeof this.sound.play !== 'function') return false;
      if (!this._hasCachedKey(key)) return false;
      return Boolean(
        this.sound.play(key, {
          volume: Math.max(0, Math.min(1, volume * this.volume)),
          pan,
          rate,
        })
      );
    } catch {
      return false;
    }
  }

  playCartRam(isTier2 = false, x = DEFAULT_LISTENER_X, listenerX = DEFAULT_LISTENER_X) {
    const pan = this.computePan(x, listenerX);
    const key = pickRandom(CART_RAM_KEYS);
    this._playSound(key, {
      volume: isTier2 ? 0.65 : 0.55,
      pan,
      rate: this.randomRate(0.93, 1.05),
    });
    if (isTier2) {
      this._playSound('cart_ram_2', {
        volume: 0.4,
        pan,
        rate: this.randomRate(0.86, 0.94),
      });
    }
  }

  playDominoHit(x = DEFAULT_LISTENER_X, listenerX = DEFAULT_LISTENER_X) {
    this._playSound('domino_smash', {
      volume: 0.65,
      pan: this.computePan(x, listenerX),
      rate: this.randomRate(0.94, 1.06),
    });
  }

  playPriceTag(isTier2 = false, x = DEFAULT_LISTENER_X, listenerX = DEFAULT_LISTENER_X) {
    this._playSound(isTier2 ? 'tag_burst' : 'tag_click', {
      volume: isTier2 ? 0.44 : 0.4,
      pan: this.computePan(x, listenerX),
      rate: this.randomRate(0.95, 1.08),
    });
  }

  playEnemyHit(enemyType, x = DEFAULT_LISTENER_X, listenerX = DEFAULT_LISTENER_X) {
    const pan = this.computePan(x, listenerX);
    if (enemyType === 'spoiled_soda') {
      this._playSound('soda_hit', {
        volume: 0.48,
        pan,
        rate: this.randomRate(0.94, 1.07),
      });
      return;
    }
    if (enemyType === 'frozen_meal') {
      this._playSound('frozen_hit', {
        volume: 0.55,
        pan,
        rate: this.randomRate(0.93, 1.04),
      });
      return;
    }
    this._playSound(pickRandom(TIN_HIT_KEYS), {
      volume: 0.46,
      pan,
      rate: this.randomRate(0.93, 1.08),
    });
  }

  playEnemyDefeat(enemyType, x = DEFAULT_LISTENER_X, listenerX = DEFAULT_LISTENER_X) {
    const pan = this.computePan(x, listenerX);
    if (enemyType === 'spoiled_soda') {
      this._playSound('soda_pop', {
        volume: 0.58,
        pan,
        rate: this.randomRate(0.95, 1.07),
      });
      this._playSound(pickRandom(COIN_KEYS), {
        volume: 0.34,
        pan,
        rate: this.randomRate(0.96, 1.06),
      });
      return;
    }
    this._playSound(pickRandom(COIN_KEYS), {
      volume: 0.46,
      pan,
      rate: this.randomRate(0.94, 1.08),
    });
  }

  playSodaCharge(x = DEFAULT_LISTENER_X, listenerX = DEFAULT_LISTENER_X) {
    this._playSound('soda_fizz', {
      volume: 0.52,
      pan: this.computePan(x, listenerX),
      rate: this.randomRate(0.96, 1.06),
    });
  }

  playShelfThud(x = DEFAULT_LISTENER_X, listenerX = DEFAULT_LISTENER_X) {
    this._playSound('shelf_thud', {
      volume: 0.36,
      pan: this.computePan(x, listenerX),
      rate: this.randomRate(0.93, 1.07),
    });
  }

  playFootstep(x = DEFAULT_LISTENER_X, listenerX = DEFAULT_LISTENER_X) {
    this._playSound(pickRandom(STEP_KEYS), {
      volume: 0.2,
      pan: this.computePan(x, listenerX),
      rate: this.randomRate(0.94, 1.08),
    });
  }

  playPlayerHit() {
    this._playSound('player_hurt', {
      volume: 0.68,
      pan: 0,
      rate: this.randomRate(0.96, 1.04),
    });
  }

  playWaveStart() {
    this._playSound('wave_start', {
      volume: 0.55,
      pan: 0,
      rate: 1.0,
    });
  }

  playWaveClear() {
    this._playSound('opening_bell', {
      volume: 0.62,
      pan: 0,
      rate: 1.0,
    });
  }

  playGameOver() {
    this._playSound('gameover_bong', {
      volume: 0.65,
      pan: 0,
      rate: 1.0,
    });
  }

  playBossAlert() {
    this._playSound('wave_start', {
      volume: 0.62,
      pan: 0,
      rate: 0.84,
    });
    this._playSound('domino_smash', {
      volume: 0.42,
      pan: 0,
      rate: 0.82,
    });
  }

  playPortalWarp() {
    this._playSound('opening_bell', {
      volume: 0.64,
      pan: 0,
      rate: 1.12,
    });
    this._playSound('ui_upgrade', {
      volume: 0.46,
      pan: 0,
      rate: 1.08,
    });
  }

  playSlotSpin() {
    this._playSound('ui_click', {
      volume: 0.46,
      pan: 0,
      rate: 1.16,
    });
  }

  playClearancePulse() {
    this._playSound('domino_smash', {
      volume: 0.48,
      pan: 0,
      rate: 1.08,
    });
  }

  /**
   * Two-tone G5->E5 sliding automatic entrance door chime ("bing-bong") on arriving at Puregold.
   */
  playDoorChime() {
    const synth = this._prepareSynth();
    if (!synth) return;
    const { ctx, dest, now } = synth;

    try {
      const notes = [
        [0, 783.99, 0.22, 0.2],
        [0.14, 659.25, 0.34, 0.22],
      ];
      for (const [offset, freq, dur, peak] of notes) {
        const t = now + offset;
        const osc = ctx.createOscillator();
        const over = ctx.createOscillator();
        const overGain = ctx.createGain();
        const gain = ctx.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t);
        over.type = 'triangle';
        over.frequency.setValueAtTime(freq * 2, t);
        overGain.gain.setValueAtTime(0.14, t);
        overGain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);

        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.linearRampToValueAtTime(peak, t + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);

        osc.connect(gain);
        over.connect(overGain);
        overGain.connect(gain);
        gain.connect(dest);
        osc.start(t);
        over.start(t);
        osc.stop(t + dur + 0.02);
        over.stop(t + 0.11);
      }
    } catch {
      // Ignore Web Audio errors under headless environments
    }
  }

  /**
   * Mechanical time-card punch + low metallic security shutter thrum when clocking in.
   */
  playClockIn() {
    const synth = this._prepareSynth();
    if (!synth) return;
    const { ctx, dest, now } = synth;

    try {
      // Punch-clock mechanical ka-chunk
      const clack = ctx.createOscillator();
      const clackGain = ctx.createGain();
      clack.type = 'square';
      clack.frequency.setValueAtTime(340, now);
      clack.frequency.exponentialRampToValueAtTime(92, now + 0.055);
      clackGain.gain.setValueAtTime(0.26, now);
      clackGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.065);
      clack.connect(clackGain);
      clackGain.connect(dest);
      clack.start(now);
      clack.stop(now + 0.07);

      // Bright register chime confirmation
      const ding = ctx.createOscillator();
      const dingGain = ctx.createGain();
      ding.type = 'triangle';
      ding.frequency.setValueAtTime(1174.66, now + 0.045);
      dingGain.gain.setValueAtTime(0.0001, now + 0.045);
      dingGain.gain.linearRampToValueAtTime(0.18, now + 0.055);
      dingGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);
      ding.connect(dingGain);
      dingGain.connect(dest);
      ding.start(now + 0.045);
      ding.stop(now + 0.36);

      // Subtle low cinematic transition swell
      const swell = ctx.createOscillator();
      const swellFilter = ctx.createBiquadFilter();
      const swellGain = ctx.createGain();
      swell.type = 'sawtooth';
      swell.frequency.setValueAtTime(72, now + 0.06);
      swell.frequency.exponentialRampToValueAtTime(48, now + 0.42);
      swellFilter.type = 'lowpass';
      swellFilter.frequency.setValueAtTime(260, now + 0.06);
      swellGain.gain.setValueAtTime(0.0001, now + 0.06);
      swellGain.gain.linearRampToValueAtTime(0.14, now + 0.14);
      swellGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.44);
      swell.connect(swellFilter);
      swellFilter.connect(swellGain);
      swellGain.connect(dest);
      swell.start(now + 0.06);
      swell.stop(now + 0.46);
    } catch {
      // Ignore Web Audio errors under headless environments
    }
  }

  /**
   * Short overhead fluorescent ballast buzz + electrical spark pop during outage flicker.
   */
  playFluorescentPop(panX = DEFAULT_LISTENER_X, listenerX = DEFAULT_LISTENER_X) {
    const synth = this._prepareSynth(panX, listenerX);
    if (!synth) return;
    const { ctx, dest, now } = synth;

    try {
      const buzz = ctx.createOscillator();
      const buzzGain = ctx.createGain();
      buzz.type = 'sawtooth';
      buzz.frequency.setValueAtTime(120 * this.randomRate(0.95, 1.06), now);
      buzzGain.gain.setValueAtTime(0.16, now);
      buzzGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
      buzz.connect(buzzGain);
      buzzGain.connect(dest);
      buzz.start(now);
      buzz.stop(now + 0.15);

      const sparkBuf = this._createNoiseBuffer(ctx, 0.08, true);
      if (sparkBuf) {
        const spark = ctx.createBufferSource();
        spark.buffer = sparkBuf;
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.setValueAtTime(2900, now);
        const sg = ctx.createGain();
        sg.gain.setValueAtTime(0.24, now);
        sg.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);
        spark.connect(hp);
        hp.connect(sg);
        sg.connect(dest);
        spark.start(now);
        spark.stop(now + 0.08);
      }
    } catch {
      // Ignore Web Audio errors under headless environments
    }
  }

  /**
   * Eerie stereo-panned metallic tin clatter & hissing movement in the dark aisles.
   */
  playIntroRustle(panX = DEFAULT_LISTENER_X, listenerX = DEFAULT_LISTENER_X) {
    const synth = this._prepareSynth(panX, listenerX);
    if (!synth) return;
    const { ctx, dest, now } = synth;

    try {
      // Metallic rolling tin pings
      for (const [offset, freq] of [
        [0, 1460],
        [0.09, 1890],
        [0.19, 1320],
      ]) {
        const t = now + offset;
        const ping = ctx.createOscillator();
        const pg = ctx.createGain();
        ping.type = 'triangle';
        ping.frequency.setValueAtTime(freq * this.randomRate(0.9, 1.12), t);
        ping.frequency.exponentialRampToValueAtTime(freq * 0.72, t + 0.09);
        pg.gain.setValueAtTime(0.13, t);
        pg.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
        ping.connect(pg);
        pg.connect(dest);
        ping.start(t);
        ping.stop(t + 0.11);
      }

      // Soft eerie drag/hiss noise
      const buf = this._createNoiseBuffer(ctx, 0.28, false);
      if (buf) {
        const noise = ctx.createBufferSource();
        noise.buffer = buf;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(1600, now);
        bp.Q.setValueAtTime(2.6, now);
        const ng = ctx.createGain();
        ng.gain.setValueAtTime(0.0001, now);
        ng.gain.linearRampToValueAtTime(0.11, now + 0.07);
        ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.27);
        noise.connect(bp);
        bp.connect(ng);
        ng.connect(dest);
        noise.start(now);
        noise.stop(now + 0.28);
      }
    } catch {
      // Ignore Web Audio errors under headless environments
    }
  }

  /**
   * Heavy circuit-breaker mechanical clunk + falling 60Hz hum + brief static crackle.
   */
  playPowerOutage() {
    const synth = this._prepareSynth();
    if (!synth) return;
    const { ctx, dest, now } = synth;

    try {
      // Heavy mechanical breaker clunk
      const thud = ctx.createOscillator();
      const thudGain = ctx.createGain();
      thud.type = 'triangle';
      thud.frequency.setValueAtTime(145, now);
      thud.frequency.exponentialRampToValueAtTime(38, now + 0.09);
      thudGain.gain.setValueAtTime(0.45, now);
      thudGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
      thud.connect(thudGain);
      thudGain.connect(dest);
      thud.start(now);
      thud.stop(now + 0.12);

      // Metallic switch snap transient
      const snapBuf = this._createNoiseBuffer(ctx, 0.06, false);
      if (snapBuf) {
        const snap = ctx.createBufferSource();
        snap.buffer = snapBuf;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(1350, now);
        bp.Q.setValueAtTime(2.2, now);
        const snapGain = ctx.createGain();
        snapGain.gain.setValueAtTime(0.32, now);
        snapGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);
        snap.connect(bp);
        bp.connect(snapGain);
        snapGain.connect(dest);
        snap.start(now);
        snap.stop(now + 0.06);
      }

      // Falling low 60Hz mains hum
      const hum = ctx.createOscillator();
      const humFilter = ctx.createBiquadFilter();
      const humGain = ctx.createGain();
      hum.type = 'sawtooth';
      hum.frequency.setValueAtTime(60, now + 0.02);
      hum.frequency.exponentialRampToValueAtTime(24, now + 0.6);
      humFilter.type = 'lowpass';
      humFilter.frequency.setValueAtTime(220, now + 0.02);
      humFilter.frequency.exponentialRampToValueAtTime(75, now + 0.6);
      humGain.gain.setValueAtTime(0.22, now + 0.02);
      humGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.62);
      hum.connect(humFilter);
      humFilter.connect(humGain);
      humGain.connect(dest);
      hum.start(now + 0.02);
      hum.stop(now + 0.64);

      // Brief electrical static crackle
      const crackleBuf = this._createNoiseBuffer(ctx, 0.22, true);
      if (crackleBuf) {
        const crackle = ctx.createBufferSource();
        crackle.buffer = crackleBuf;
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.setValueAtTime(2400, now);
        const crackleGain = ctx.createGain();
        crackleGain.gain.setValueAtTime(0.18, now + 0.01);
        crackleGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.21);
        crackle.connect(hp);
        hp.connect(crackleGain);
        crackleGain.connect(dest);
        crackle.start(now + 0.01);
        crackle.stop(now + 0.22);
      }
    } catch {
      // Ignore Web Audio errors under headless environments
    }
  }

  /**
   * Crisp double-transient plastic flashlight switch click.
   */
  playFlashlightClick() {
    const synth = this._prepareSynth();
    if (!synth) return;
    const { ctx, dest, now } = synth;

    try {
      const noiseBuf = this._createNoiseBuffer(ctx, 0.04, false);
      for (const [offset, filterFreq, toneFreq, gainAmt] of [
        [0, 2600, 1750, 0.28],
        [0.036, 3500, 2350, 0.34],
      ]) {
        const t = now + offset;
        if (noiseBuf) {
          const src = ctx.createBufferSource();
          src.buffer = noiseBuf;
          const bp = ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.setValueAtTime(filterFreq, t);
          bp.Q.setValueAtTime(3.2, t);
          const g = ctx.createGain();
          g.gain.setValueAtTime(gainAmt, t);
          g.gain.exponentialRampToValueAtTime(0.0001, t + 0.024);
          src.connect(bp);
          bp.connect(g);
          g.connect(dest);
          src.start(t);
          src.stop(t + 0.028);
        }

        const ping = ctx.createOscillator();
        const pg = ctx.createGain();
        ping.type = 'square';
        ping.frequency.setValueAtTime(toneFreq, t);
        ping.frequency.exponentialRampToValueAtTime(750, t + 0.018);
        pg.gain.setValueAtTime(gainAmt * 0.4, t);
        pg.gain.exponentialRampToValueAtTime(0.0001, t + 0.02);
        ping.connect(pg);
        pg.connect(dest);
        ping.start(t);
        ping.stop(t + 0.022);
      }
    } catch {
      // Ignore Web Audio errors under headless environments
    }
  }

  /**
   * Punchy high-to-mid sci-fi barcode laser zap sweep.
   */
  playLaserZap(x = DEFAULT_LISTENER_X, listenerX = DEFAULT_LISTENER_X) {
    const synth = this._prepareSynth(x, listenerX);
    if (!synth) return;
    const { ctx, dest, now } = synth;

    try {
      const rate = this.randomRate(0.95, 1.07);
      const osc = ctx.createOscillator();
      const sub = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(2200 * rate, now);
      osc.frequency.exponentialRampToValueAtTime(310 * rate, now + 0.14);

      sub.type = 'triangle';
      sub.frequency.setValueAtTime(3300 * rate, now);
      sub.frequency.exponentialRampToValueAtTime(640 * rate, now + 0.09);

      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(2400, now);
      filter.frequency.exponentialRampToValueAtTime(700, now + 0.14);
      filter.Q.setValueAtTime(1.4, now);

      gain.gain.setValueAtTime(0.24, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.15);

      osc.connect(filter);
      sub.connect(filter);
      filter.connect(gain);
      gain.connect(dest);

      osc.start(now);
      sub.start(now);
      osc.stop(now + 0.16);
      sub.stop(now + 0.11);
    } catch {
      // Ignore Web Audio errors under headless environments
    }
  }

  /**
   * Filtered noise swooshing soapy splash for the Industrial Mop spin.
   */
  playMopSplash(x = DEFAULT_LISTENER_X, listenerX = DEFAULT_LISTENER_X) {
    const synth = this._prepareSynth(x, listenerX);
    if (!synth) return;
    const { ctx, dest, now } = synth;

    try {
      const buf = this._createNoiseBuffer(ctx, 0.25, false);
      if (buf) {
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(420, now);
        bp.frequency.exponentialRampToValueAtTime(1650, now + 0.09);
        bp.frequency.exponentialRampToValueAtTime(520, now + 0.23);
        bp.Q.setValueAtTime(1.8, now);

        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.01, now);
        gain.gain.linearRampToValueAtTime(0.28, now + 0.04);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);

        src.connect(bp);
        bp.connect(gain);
        gain.connect(dest);
        src.start(now);
        src.stop(now + 0.25);
      }

      const bloop = ctx.createOscillator();
      const bg = ctx.createGain();
      bloop.type = 'sine';
      bloop.frequency.setValueAtTime(320 * this.randomRate(0.95, 1.06), now + 0.03);
      bloop.frequency.exponentialRampToValueAtTime(620, now + 0.14);
      bg.gain.setValueAtTime(0.11, now + 0.03);
      bg.gain.exponentialRampToValueAtTime(0.0001, now + 0.15);
      bloop.connect(bg);
      bg.connect(dest);
      bloop.start(now + 0.03);
      bloop.stop(now + 0.16);
    } catch {
      // Ignore Web Audio errors under headless environments
    }
  }

  /**
   * Deep thumpy low-end boom + metallic tin scatter ping for Soup-Can Cannon blasts.
   */
  playCanExplosion(x = DEFAULT_LISTENER_X, listenerX = DEFAULT_LISTENER_X) {
    const synth = this._prepareSynth(x, listenerX);
    if (!synth) return;
    const { ctx, dest, now } = synth;

    try {
      // Sub low-end thumpy boom
      const boom = ctx.createOscillator();
      const boomGain = ctx.createGain();
      boom.type = 'sine';
      boom.frequency.setValueAtTime(125, now);
      boom.frequency.exponentialRampToValueAtTime(32, now + 0.28);
      boomGain.gain.setValueAtTime(0.45, now);
      boomGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.31);
      boom.connect(boomGain);
      boomGain.connect(dest);
      boom.start(now);
      boom.stop(now + 0.32);

      // Filtered explosive noise crunch
      const buf = this._createNoiseBuffer(ctx, 0.32, false);
      if (buf) {
        const noise = ctx.createBufferSource();
        noise.buffer = buf;
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(920, now);
        lp.frequency.exponentialRampToValueAtTime(110, now + 0.3);
        const ng = ctx.createGain();
        ng.gain.setValueAtTime(0.32, now);
        ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.31);
        noise.connect(lp);
        lp.connect(ng);
        ng.connect(dest);
        noise.start(now);
        noise.stop(now + 0.32);
      }

      // Metallic tin scatter pings
      for (const [offset, freq] of [
        [0.015, 1380],
        [0.045, 2040],
        [0.08, 1690],
      ]) {
        const t = now + offset;
        const ping = ctx.createOscillator();
        const pg = ctx.createGain();
        ping.type = 'triangle';
        ping.frequency.setValueAtTime(freq * this.randomRate(0.94, 1.07), t);
        ping.frequency.exponentialRampToValueAtTime(freq * 0.78, t + 0.11);
        pg.gain.setValueAtTime(0.11, t);
        pg.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
        ping.connect(pg);
        pg.connect(dest);
        ping.start(t);
        ping.stop(t + 0.13);
      }
    } catch {
      // Ignore Web Audio errors under headless environments
    }
  }

  _prepareSynth(x = DEFAULT_LISTENER_X, listenerX = DEFAULT_LISTENER_X) {
    if (this.muted || this.volume <= 0) return null;
    try {
      const ctx = this._getWebAudioContext();
      if (!ctx || typeof ctx.createOscillator !== 'function') return null;
      if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
        ctx.resume().catch(() => {});
      }
      const baseDest =
        this.sound?.masterMuteNode ||
        this.sound?.masterVolumeNode ||
        ctx.destination;
      const masterGain = ctx.createGain();
      masterGain.gain.setValueAtTime(this.volume, ctx.currentTime);
      masterGain.connect(baseDest);
      let dest = masterGain;
      const pan = this.computePan(x, listenerX);
      if (Math.abs(pan) > 0.02 && typeof ctx.createStereoPanner === 'function') {
        const panner = ctx.createStereoPanner();
        panner.pan.setValueAtTime(pan, ctx.currentTime);
        panner.connect(masterGain);
        dest = panner;
      }
      return { ctx, dest, now: ctx.currentTime };
    } catch {
      return null;
    }
  }

  _createNoiseBuffer(ctx, durationSec, crackle = false) {
    try {
      const len = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
      const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < len; i += 1) {
        if (crackle) {
          data[i] = Math.random() < 0.18 ? (Math.random() * 2 - 1) : 0;
        } else {
          data[i] = Math.random() * 2 - 1;
        }
      }
      return buffer;
    } catch {
      return null;
    }
  }

  playUi(kind = 'click', payload = null) {
    if (kind === 'clock_in') {
      this.playClockIn();
      return;
    }
    if (kind === 'reel_lock') {
      this.playSlotReelLock(payload?.idx ?? 0);
      return;
    }
    const key = UI_KEY_MAP[kind] || 'ui_click';
    this._playSound(key, {
      volume: 0.48,
      pan: 0,
      rate: 1.0,
    });
  }

  /**
   * Escalating pentatonic chime for magnetic gem & coin pickups.
   */
  playPickupChime(step = 0) {
    const synth = this._prepareSynth();
    if (!synth) return;
    const { ctx, dest, now } = synth;

    try {
      const pentatonic = [
        523.25, 587.33, 659.25, 783.99, 880.0, 1046.5,
        1174.66, 1318.5, 1567.98, 1760.0, 2093.0, 2349.32,
      ];
      const idx = Math.max(0, Math.min(pentatonic.length - 1, Math.floor(Number(step) || 0)));
      const freq = pentatonic[idx];
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.06, now + 0.08);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.16, now + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
      osc.connect(g);
      g.connect(dest);
      osc.start(now);
      osc.stop(now + 0.15);
    } catch {
      // Ignore Web Audio errors under headless environments
    }
  }

  /**
   * Snappy high-impact metallic/bell crack on Critical Hits.
   */
  playCritHit(x = DEFAULT_LISTENER_X, listenerX = DEFAULT_LISTENER_X) {
    const synth = this._prepareSynth(x, listenerX);
    if (!synth) return;
    const { ctx, dest, now } = synth;

    try {
      const osc = ctx.createOscillator();
      const sub = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      sub.type = 'triangle';
      osc.frequency.setValueAtTime(1420, now);
      osc.frequency.exponentialRampToValueAtTime(240, now + 0.11);
      sub.frequency.setValueAtTime(1760, now);
      sub.frequency.exponentialRampToValueAtTime(880, now + 0.09);
      g.gain.setValueAtTime(0.24, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
      osc.connect(g);
      sub.connect(g);
      g.connect(dest);
      osc.start(now);
      sub.start(now);
      osc.stop(now + 0.13);
      sub.stop(now + 0.11);
    } catch {
      // Ignore
    }
  }

  /**
   * Ascending overdrive chord surge when entering Hyper Markdown Fever.
   */
  playFeverStart() {
    const synth = this._prepareSynth();
    if (!synth) return;
    const { ctx, dest, now } = synth;

    try {
      const notes = [440, 554.37, 659.25, 880, 1108.73, 1318.5];
      notes.forEach((freq, i) => {
        const t = now + i * 0.045;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = i % 2 === 0 ? 'sawtooth' : 'triangle';
        const filt = ctx.createBiquadFilter();
        filt.type = 'lowpass';
        filt.frequency.setValueAtTime(2600, t);
        osc.frequency.setValueAtTime(freq, t);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.2, t + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);
        osc.connect(filt);
        filt.connect(g);
        g.connect(dest);
        osc.start(t);
        osc.stop(t + 0.36);
      });
    } catch {
      // Ignore
    }
  }

  /**
   * Sweeping magnetic vacuum pulse when collecting a Suki Magnet orb.
   */
  playMagnetPulse() {
    const synth = this._prepareSynth();
    if (!synth) return;
    const { ctx, dest, now } = synth;

    try {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(260, now);
      osc.frequency.exponentialRampToValueAtTime(1240, now + 0.28);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.24, now + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.32);
      osc.connect(g);
      g.connect(dest);
      osc.start(now);
      osc.stop(now + 0.34);
    } catch {
      // Ignore
    }
  }

  /**
   * Warm golden burst chord when resuming combat after drafting a level-up upgrade.
   */
  playLevelUpBurst() {
    const synth = this._prepareSynth();
    if (!synth) return;
    const { ctx, dest, now } = synth;

    try {
      for (const [offset, freq] of [
        [0, 523.25],
        [0.04, 659.25],
        [0.08, 783.99],
        [0.12, 1046.5],
      ]) {
        const t = now + offset;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.18, t + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
        osc.connect(g);
        g.connect(dest);
        osc.start(t);
        osc.stop(t + 0.3);
      }
    } catch {
      // Ignore
    }
  }

  /**
   * Mechanical slot-reel thunk + crisp lock-in chime for Checkout Roulette reels [0..2].
   */
  playSlotReelLock(idx = 0) {
    const synth = this._prepareSynth();
    if (!synth) return;
    const { ctx, dest, now } = synth;

    try {
      const pitchList = [587.33, 739.99, 987.77];
      const freq = pitchList[Math.max(0, Math.min(2, Math.floor(Number(idx) || 0)))];
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.15, now + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
      osc.connect(g);
      g.connect(dest);
      osc.start(now);
      osc.stop(now + 0.13);
    } catch {
      // Ignore
    }
  }

  /**
   * Plays a crisp 2-tone supermarket PA intercom chime whenever a notification toast appears.
   * @param {'info'|'warning'|'danger'|string} [tone='info']
   */
  playNotification(tone = 'info') {
    const synth = this._prepareSynth(DEFAULT_LISTENER_X, DEFAULT_LISTENER_X);
    if (!synth) return;
    const { ctx, dest, now } = synth;

    try {
      const isDanger = tone === 'danger' || tone === 'crimson';
      const isWarning = tone === 'warning';
      const notes = isDanger
        ? [
            [0, 587.33, 0.14, 0.24, 'triangle'],
            [0.12, 440.0, 0.24, 0.26, 'triangle'],
          ]
        : isWarning
          ? [
              [0, 880.0, 0.12, 0.2, 'sine'],
              [0.11, 698.46, 0.22, 0.22, 'sine'],
            ]
          : [
              [0, 783.99, 0.13, 0.19, 'sine'],
              [0.12, 659.25, 0.26, 0.21, 'sine'],
            ];

      for (const [offset, freq, dur, peak, wave] of notes) {
        const t = now + offset;
        const osc = ctx.createOscillator();
        const overtone = ctx.createOscillator();
        const overGain = ctx.createGain();
        const gain = ctx.createGain();

        osc.type = wave;
        osc.frequency.setValueAtTime(freq, t);

        overtone.type = 'sine';
        overtone.frequency.setValueAtTime(freq * 2, t);
        overGain.gain.setValueAtTime(0.16, t);
        overGain.gain.exponentialRampToValueAtTime(0.001, t + Math.min(0.08, dur));

        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.linearRampToValueAtTime(peak, t + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);

        osc.connect(gain);
        overtone.connect(overGain);
        overGain.connect(gain);
        gain.connect(dest);

        osc.start(t);
        overtone.start(t);
        osc.stop(t + dur + 0.02);
        overtone.stop(t + Math.min(0.1, dur + 0.01));
      }
    } catch {
      // Ignore Web Audio errors under headless environments
    }
  }

  /**
   * Backward-compatible alias for shop purchase SFX.
   */
  playBuy() {
    this.playUi('buy');
  }

  /**
   * Metallic latch snap + ascending golden loot chime when opening a Supply Chest.
   */
  playChestOpen(isJackpot = false) {
    const synth = this._prepareSynth();
    if (!synth) return;
    const { ctx, dest, now } = synth;

    try {
      const latch = ctx.createOscillator();
      const lg = ctx.createGain();
      latch.type = 'square';
      latch.frequency.setValueAtTime(240, now);
      latch.frequency.exponentialRampToValueAtTime(95, now + 0.055);
      lg.gain.setValueAtTime(0.22, now);
      lg.gain.exponentialRampToValueAtTime(0.0001, now + 0.065);
      latch.connect(lg);
      lg.connect(dest);
      latch.start(now);
      latch.stop(now + 0.07);

      const notes = isJackpot
        ? [523.25, 659.25, 783.99, 1046.5, 1318.5]
        : [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, i) => {
        const t = now + 0.05 + i * 0.055;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.2, t + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
        osc.connect(g);
        g.connect(dest);
        osc.start(t);
        osc.stop(t + 0.26);
      });
    } catch {
      // Ignore Web Audio errors
    }
  }

  /**
   * Unsettling Backrooms time-warp rewind SFX when 06:00 AM distorts back to 12:00 AM.
   */
  playTimeDistortion() {
    const synth = this._prepareSynth();
    if (!synth) return;
    const { ctx, dest, now } = synth;

    try {
      // Warped opening bell that bends down into dissonance
      const bell = ctx.createOscillator();
      const bell2 = ctx.createOscillator();
      const bellGain = ctx.createGain();
      bell.type = 'sine';
      bell2.type = 'triangle';
      bell.frequency.setValueAtTime(880, now);
      bell.frequency.exponentialRampToValueAtTime(215, now + 1.35);
      bell2.frequency.setValueAtTime(1318.5, now);
      bell2.frequency.exponentialRampToValueAtTime(196, now + 1.35);
      bellGain.gain.setValueAtTime(0.0001, now);
      bellGain.gain.linearRampToValueAtTime(0.24, now + 0.03);
      bellGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.5);
      bell.connect(bellGain);
      bell2.connect(bellGain);
      bellGain.connect(dest);
      bell.start(now);
      bell2.start(now);
      bell.stop(now + 1.55);
      bell2.stop(now + 1.55);

      // Tape-rewind static scrub burst
      const noiseBuf = this._createNoiseBuffer(ctx, 1.2, true);
      if (noiseBuf) {
        const src = ctx.createBufferSource();
        src.buffer = noiseBuf;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(600, now + 0.2);
        bp.frequency.exponentialRampToValueAtTime(3400, now + 0.95);
        bp.frequency.exponentialRampToValueAtTime(260, now + 1.35);
        bp.Q.setValueAtTime(2.4, now + 0.2);
        const ng = ctx.createGain();
        ng.gain.setValueAtTime(0.0001, now + 0.2);
        ng.gain.linearRampToValueAtTime(0.26, now + 0.72);
        ng.gain.exponentialRampToValueAtTime(0.0001, now + 1.4);
        src.connect(bp);
        bp.connect(ng);
        ng.connect(dest);
        src.start(now + 0.2);
        src.stop(now + 1.42);
      }

      // Deep sub-bass midnight slam
      const slam = ctx.createOscillator();
      const sg = ctx.createGain();
      slam.type = 'sawtooth';
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(190, now + 1.15);
      slam.frequency.setValueAtTime(86, now + 1.15);
      slam.frequency.exponentialRampToValueAtTime(34, now + 1.9);
      sg.gain.setValueAtTime(0.0001, now + 1.15);
      sg.gain.linearRampToValueAtTime(0.32, now + 1.19);
      sg.gain.exponentialRampToValueAtTime(0.0001, now + 1.95);
      slam.connect(lp);
      lp.connect(sg);
      sg.connect(dest);
      slam.start(now + 1.15);
      slam.stop(now + 2.0);
    } catch {
      // Ignore
    }
  }

  /**
   * Bright camera-flash capacitor pop + whoosh when triggering Emergency Flash Dash.
   */
  playFlareDash(x = DEFAULT_LISTENER_X, listenerX = DEFAULT_LISTENER_X) {
    const synth = this._prepareSynth(x, listenerX);
    if (!synth) return;
    const { ctx, dest, now } = synth;

    try {
      const noiseBuf = this._createNoiseBuffer(ctx, 0.24, false);
      if (noiseBuf) {
        const src = ctx.createBufferSource();
        src.buffer = noiseBuf;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(1400, now);
        bp.frequency.exponentialRampToValueAtTime(420, now + 0.22);
        bp.Q.setValueAtTime(1.6, now);
        const ng = ctx.createGain();
        ng.gain.setValueAtTime(0.0001, now);
        ng.gain.linearRampToValueAtTime(0.28, now + 0.02);
        ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.23);
        src.connect(bp);
        bp.connect(ng);
        ng.connect(dest);
        src.start(now);
        src.stop(now + 0.24);
      }

      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1850, now);
      osc.frequency.exponentialRampToValueAtTime(640, now + 0.14);
      g.gain.setValueAtTime(0.22, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
      osc.connect(g);
      g.connect(dest);
      osc.start(now);
      osc.stop(now + 0.17);
    } catch {
      // Ignore
    }
  }

  playMannequinScrape(x, listenerX) {
    this._playSound(pickRandom(STEP_KEYS), {
      volume: 0.36,
      pan: this.computePan(x, listenerX),
      rate: 0.68,
    });
  }

  /**
   * Eerie porcelain lock click when a Weeping Mannequin petrifies in the flashlight beam.
   */
  playMannequinFreeze(x = DEFAULT_LISTENER_X, listenerX = DEFAULT_LISTENER_X, { throttle = true } = {}) {
    const nowMs = Date.now();
    if (throttle && nowMs - (this._lastFreezeSfxAt || 0) < 280) return;
    if (throttle) this._lastFreezeSfxAt = nowMs;

    const synth = this._prepareSynth(x, listenerX);
    if (!synth) return;
    const { ctx, dest, now } = synth;

    try {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(980, now);
      osc.frequency.exponentialRampToValueAtTime(320, now + 0.075);
      g.gain.setValueAtTime(0.16, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.085);
      osc.connect(g);
      g.connect(dest);
      osc.start(now);
      osc.stop(now + 0.09);
    } catch {
      // Ignore
    }
  }

  /**
   * Wet pressurized hiss when a Spill Spitter launches an acid glob.
   */
  playAcidSpit(x = DEFAULT_LISTENER_X, listenerX = DEFAULT_LISTENER_X) {
    const synth = this._prepareSynth(x, listenerX);
    if (!synth) return;
    const { ctx, dest, now } = synth;

    try {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(160, now + 0.14);
      g.gain.setValueAtTime(0.14, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.15);
      osc.connect(g);
      g.connect(dest);
      osc.start(now);
      osc.stop(now + 0.16);
    } catch {
      // Ignore
    }
  }

  /**
   * Triumphant metallic brass/chime arpeggio when forging a Tier 3 Relic Evolution.
   */
  playEvolutionFanfare() {
    const synth = this._prepareSynth();
    if (!synth) return;
    const { ctx, dest, now } = synth;

    try {
      const notes = [440, 554.37, 659.25, 880, 1108.73];
      notes.forEach((freq, i) => {
        const t = now + i * 0.065;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.24, t + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);
        osc.connect(g);
        g.connect(dest);
        osc.start(t);
        osc.stop(t + 0.36);
      });
    } catch {
      // Ignore
    }
  }

  /**
   * Stereo-panned liminal Backrooms supermarket ambient noise (distant groan, tube whine, or hollow creak).
   */
  playEerieAmbience(eerieLevel = 1, panX = DEFAULT_LISTENER_X, listenerX = DEFAULT_LISTENER_X) {
    const synth = this._prepareSynth(panX, listenerX);
    if (!synth) return;
    const { ctx, dest, now } = synth;

    try {
      const intensity = Math.min(1, 0.4 + eerieLevel * 0.18);
      const roll = Math.random();
      if (roll < 0.5) {
        // Distant hollow metal aisle groan
        const osc = ctx.createOscillator();
        const filt = ctx.createBiquadFilter();
        const g = ctx.createGain();
        osc.type = 'sawtooth';
        const baseF = 68 + Math.random() * 34;
        osc.frequency.setValueAtTime(baseF, now);
        osc.frequency.linearRampToValueAtTime(baseF * 0.78, now + 0.85);
        filt.type = 'bandpass';
        filt.frequency.setValueAtTime(280 + eerieLevel * 45, now);
        filt.Q.setValueAtTime(4.5, now);
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(0.11 * intensity, now + 0.25);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.9);
        osc.connect(filt);
        filt.connect(g);
        g.connect(dest);
        osc.start(now);
        osc.stop(now + 0.94);
      } else {
        // Eerie high fluorescent tube whine / distant PA feedback ghost
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        const f = 1480 + Math.random() * 720;
        osc.frequency.setValueAtTime(f, now);
        osc.frequency.linearRampToValueAtTime(f * 0.94, now + 0.55);
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(0.055 * intensity, now + 0.16);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.6);
        osc.connect(g);
        g.connect(dest);
        osc.start(now);
        osc.stop(now + 0.64);
      }
    } catch {
      // Ignore
    }
  }

  /**
   * Scales the liminal Backrooms fluorescent ballast hum & sub-drone by eerie level [0..4].
   */
  setEerieLevel(level = 0) {
    this.eerieLevel = Math.max(0, Math.min(4, Number(level) || 0));
    const nodes = this._ambientNodes;
    if (!nodes || !nodes.ctx) return;
    try {
      const now = nodes.ctx.currentTime;
      const lvl = this.eerieLevel;
      const targetGain = this.muted ? 0 : AMBIENT_GAIN * (1 + lvl * 0.42) * this.volume;
      nodes.masterGain?.gain?.setTargetAtTime(targetGain, now, 0.18);
      nodes.filter?.frequency?.setTargetAtTime(240 + lvl * 135, now, 0.2);
      nodes.oscDetuneGain?.gain?.setTargetAtTime(lvl * 0.16, now, 0.2);
      nodes.oscSubGain?.gain?.setTargetAtTime(lvl >= 1 ? 0.14 + lvl * 0.1 : 0.0001, now, 0.25);
    } catch {
      // Ignore
    }
  }

  /**
   * Starts or stops the subtle 60Hz/120Hz filtered fluorescent ballast hum during active combat.
   * @param {boolean} active
   */
  setAmbientActive(active) {
    this.ambientWanted = Boolean(active);
    if (!this.ambientWanted || this.muted) {
      this._stopAmbient();
    } else {
      this._startAmbient();
    }
  }

  _getWebAudioContext() {
    try {
      const phaserCtx = this.sound?.context;
      if (phaserCtx && typeof phaserCtx.createOscillator === 'function') {
        return phaserCtx;
      }
      if (typeof window === 'undefined') return null;
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      if (!this._fallbackCtx) {
        this._fallbackCtx = new AudioCtx();
      }
      return this._fallbackCtx;
    } catch {
      return null;
    }
  }

  _startAmbient() {
    if (this.muted || !this.ambientWanted || this._ambientNodes) return;
    try {
      const ctx = this._getWebAudioContext();
      if (!ctx || typeof ctx.createOscillator !== 'function') return;
      if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
        ctx.resume().catch(() => {});
      }

      const osc60 = ctx.createOscillator();
      const osc120 = ctx.createOscillator();
      const oscDetune = ctx.createOscillator();
      const oscSub = ctx.createOscillator();
      const osc120Gain = ctx.createGain();
      const oscDetuneGain = ctx.createGain();
      const oscSubGain = ctx.createGain();
      const filter = ctx.createBiquadFilter();
      const masterGain = ctx.createGain();

      const lvl = this.eerieLevel || 0;

      osc60.type = 'sine';
      osc60.frequency.setValueAtTime(60, ctx.currentTime);

      osc120.type = 'triangle';
      osc120.frequency.setValueAtTime(120, ctx.currentTime);
      osc120Gain.gain.setValueAtTime(0.45, ctx.currentTime);

      // Slight detuned fluorescent ballast buzz (Backrooms hum beating)
      oscDetune.type = 'sawtooth';
      oscDetune.frequency.setValueAtTime(121.6, ctx.currentTime);
      oscDetuneGain.gain.setValueAtTime(lvl * 0.16, ctx.currentTime);

      // Deep liminal sub-room drone that creeps in at higher eerie levels
      oscSub.type = 'sine';
      oscSub.frequency.setValueAtTime(41.5, ctx.currentTime);
      oscSubGain.gain.setValueAtTime(lvl >= 1 ? 0.14 + lvl * 0.1 : 0.0001, ctx.currentTime);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(240 + lvl * 135, ctx.currentTime);
      filter.Q.setValueAtTime(1.3, ctx.currentTime);

      masterGain.gain.setValueAtTime(0.0001, ctx.currentTime);
      masterGain.gain.linearRampToValueAtTime(
        AMBIENT_GAIN * (1 + lvl * 0.42) * this.volume,
        ctx.currentTime + 0.18
      );

      const destination =
        this.sound?.masterMuteNode ||
        this.sound?.masterVolumeNode ||
        ctx.destination;

      osc60.connect(filter);
      osc120.connect(osc120Gain);
      osc120Gain.connect(filter);
      oscDetune.connect(oscDetuneGain);
      oscDetuneGain.connect(filter);
      oscSub.connect(oscSubGain);
      oscSubGain.connect(filter);
      filter.connect(masterGain);
      masterGain.connect(destination);

      osc60.start();
      osc120.start();
      oscDetune.start();
      oscSub.start();

      this._ambientNodes = {
        ctx,
        osc60,
        osc120,
        oscDetune,
        oscSub,
        osc120Gain,
        oscDetuneGain,
        oscSubGain,
        filter,
        masterGain,
      };
    } catch {
      this._ambientNodes = null;
    }
  }

  _stopAmbient() {
    const nodes = this._ambientNodes;
    if (!nodes) return;
    this._ambientNodes = null;
    try {
      const now = nodes.ctx?.currentTime ?? 0;
      nodes.masterGain?.gain?.cancelScheduledValues?.(now);
      nodes.masterGain?.gain?.setValueAtTime?.(0, now);
      nodes.osc60?.stop?.();
      nodes.osc120?.stop?.();
      nodes.oscDetune?.stop?.();
      nodes.oscSub?.stop?.();
      nodes.osc60?.disconnect?.();
      nodes.osc120?.disconnect?.();
      nodes.oscDetune?.disconnect?.();
      nodes.oscSub?.disconnect?.();
      nodes.osc120Gain?.disconnect?.();
      nodes.oscDetuneGain?.disconnect?.();
      nodes.oscSubGain?.disconnect?.();
      nodes.filter?.disconnect?.();
      nodes.masterGain?.disconnect?.();
    } catch {
      // Ignore teardown errors on already-closed contexts
    }
  }
}
