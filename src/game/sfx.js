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
    this.scene = null;
    this.sound = null;
    this.ambientWanted = false;
    this._ambientNodes = null;
    this._fallbackCtx = null;
    this._onUnlocked = null;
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

  playUi(kind = 'click') {
    const key = UI_KEY_MAP[kind] || 'ui_click';
    this._playSound(key, {
      volume: 0.48,
      pan: 0,
      rate: 1.0,
    });
  }

  /**
   * Backward-compatible alias for shop purchase SFX.
   */
  playBuy() {
    this.playUi('buy');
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
      const osc120Gain = ctx.createGain();
      const filter = ctx.createBiquadFilter();
      const masterGain = ctx.createGain();

      osc60.type = 'sine';
      osc60.frequency.setValueAtTime(60, ctx.currentTime);

      osc120.type = 'triangle';
      osc120.frequency.setValueAtTime(120, ctx.currentTime);
      osc120Gain.gain.setValueAtTime(0.45, ctx.currentTime);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(240, ctx.currentTime);
      filter.Q.setValueAtTime(1.1, ctx.currentTime);

      masterGain.gain.setValueAtTime(0.0001, ctx.currentTime);
      masterGain.gain.linearRampToValueAtTime(AMBIENT_GAIN * this.volume, ctx.currentTime + 0.18);

      const destination =
        this.sound?.masterMuteNode ||
        this.sound?.masterVolumeNode ||
        ctx.destination;

      osc60.connect(filter);
      osc120.connect(osc120Gain);
      osc120Gain.connect(filter);
      filter.connect(masterGain);
      masterGain.connect(destination);

      osc60.start();
      osc120.start();

      this._ambientNodes = { ctx, osc60, osc120, osc120Gain, filter, masterGain };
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
      nodes.osc60?.disconnect?.();
      nodes.osc120?.disconnect?.();
      nodes.osc120Gain?.disconnect?.();
      nodes.filter?.disconnect?.();
      nodes.masterGain?.disconnect?.();
    } catch {
      // Ignore teardown errors on already-closed contexts
    }
  }
}
