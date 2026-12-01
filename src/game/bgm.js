import { AUDIO_DEFAULTS } from '../config/catalog.js';

const MODE_TRACK_KEY = {
  menu: 'bgm_menu',
  shopping: 'bgm_menu',
  combat: 'bgm_combat',
  boss: 'bgm_boss',
};

const TRACK_KEYS = ['bgm_menu', 'bgm_combat', 'bgm_boss'];

/**
 * Phaser 4 SoundManager BGM controller for Midnight Markdown.
 * Plays bundled CC0 music tracks for supermarket muzak (menu/shopping),
 * midnight synthwave combat, and intense mini-boss encounters, with smooth
 * pause-ducking, volume sliders, and tape-slowdown power-outage transitions.
 */
export class BgmManager {
  constructor(muted = false, volume = AUDIO_DEFAULTS.bgmVolume) {
    this._muted = Boolean(muted);
    this._volume = this._clampVolume(volume);
    this._ducked = false;
    this._mode = 'off';
    this._eerieLevel = 0;
    this._tempSlowdown = 1;
    this._wobbleTimerId = null;
    this._wobblePhase = 0;
    this._scene = null;
    this._sound = null;
    this._ctx = null;
    this._tracks = new Map();
    this._activeKey = null;
    this._unlockedHandler = null;
    this._outageTimerId = null;
    this._fadeTimerId = null;
    this._destroyed = false;
  }

  _clampVolume(vol) {
    const num = Number(vol);
    if (!Number.isFinite(num)) return AUDIO_DEFAULTS.bgmVolume;
    return Math.max(0, Math.min(1, num));
  }

  /**
   * Binds the active Phaser.Scene whose SoundManager decodes and plays BGM tracks.
   * @param {Phaser.Scene|null} scene
   */
  attachScene(scene) {
    this.detachScene();
    if (this._destroyed || !scene) return;
    this._scene = scene;
    this._sound = scene.sound || null;
    if (scene.sound?.context) {
      this._ctx = scene.sound.context;
    }

    try {
      if (this._sound && typeof this._sound.once === 'function' && this._sound.locked) {
        this._unlockedHandler = () => {
          this._unlockedHandler = null;
          this._syncPlayback();
        };
        this._sound.once('unlocked', this._unlockedHandler);
      }
    } catch {
      // Ignore under mocked/headless SoundManagers
    }

    this._syncPlayback();
  }

  /**
   * Unbinds the current scene and disposes retained sound instances safely.
   */
  detachScene() {
    this._clearTimers();
    try {
      if (this._sound && this._unlockedHandler && typeof this._sound.off === 'function') {
        this._sound.off('unlocked', this._unlockedHandler);
      }
    } catch {
      // Ignore
    }
    this._unlockedHandler = null;

    for (const track of this._tracks.values()) {
      try {
        track.stop?.();
        track.destroy?.();
      } catch {
        // Ignore
      }
    }
    this._tracks.clear();
    this._activeKey = null;
    this._sound = null;
    this._scene = null;
  }

  /**
   * Binds an existing Web Audio AudioContext (kept for compatibility).
   * @param {AudioContext|null} ctx
   */
  setContext(ctx) {
    if (this._destroyed || !ctx) return;
    this._ctx = ctx;
  }

  /**
   * Unlocks Web Audio inside a user gesture and starts any pending BGM mode.
   */
  unlock() {
    if (this._destroyed) return;
    try {
      if (this._sound?.locked && typeof this._sound.unlock === 'function') {
        this._sound.unlock();
      }
      const ctx = this._sound?.context || this._ctx;
      if (ctx && ctx.state === 'suspended' && typeof ctx.resume === 'function') {
        ctx
          .resume()
          .then(() => {
            if (!this._destroyed) {
              this._syncPlayback();
            }
          })
          .catch(() => {});
      }
      this._syncPlayback();
    } catch {
      // Ignore in restricted/headless environments
    }
  }

  /**
   * Switches the active BGM mode.
   * @param {'menu'|'shopping'|'blackout'|'combat'|'boss'|'gameover'|'off'} mode
   */
  setMode(mode) {
    if (this._destroyed) return;
    const nextMode = mode || 'off';
    const prevMode = this._mode;
    this._mode = nextMode;

    if (nextMode !== 'blackout') {
      this._clearOutageTimer();
    }
    this._clearFadeTimer();

    if (nextMode === 'blackout' || nextMode === 'off') {
      this._stopAllTracks();
      return;
    }

    if (nextMode === 'gameover') {
      this._fadeOutActiveTrack(260);
      return;
    }

    // Keep menu muzak playing seamlessly across menu <-> shopping transitions
    const keptMuzak =
      (prevMode === 'menu' || prevMode === 'shopping') &&
      (nextMode === 'menu' || nextMode === 'shopping');

    this._syncPlayback({ restartIfDifferent: !keptMuzak });
  }

  /**
   * Mutes or unmutes BGM without resetting the active mode or track progress.
   * @param {boolean} muted
   */
  setMuted(muted) {
    this._muted = Boolean(muted);
    if (this._muted) {
      this._pauseActiveTrack();
    } else {
      this.unlock();
      this._syncPlayback();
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
   * Sets normalized master BGM volume [0..1] and updates live playback immediately.
   * @param {number} volume
   */
  setVolume(volume) {
    this._volume = this._clampVolume(volume);
    this._applyVolumeToActiveTrack();
  }

  /**
   * Returns current BGM volume [0..1].
   * @returns {number}
   */
  getVolume() {
    return this._volume;
  }

  /**
   * Ducks BGM volume cleanly while a pause submenu is open.
   * @param {boolean} ducked
   */
  setDuck(ducked) {
    this._ducked = Boolean(ducked);
    this._applyVolumeToActiveTrack();
  }

  /**
   * Sets the liminal Backrooms eerie level [0..4]: progressively slows, detunes,
   * and introduces eerie tape-wobble (wow & flutter) to combat/boss/menu music.
   * @param {number} level
   */
  setEerieLevel(level = 0) {
    const clamped = Math.max(0, Math.min(4, Number(level) || 0));
    if (this._eerieLevel === clamped) return;
    this._eerieLevel = clamped;
    this._applyEerieToActiveTrack();
    this._syncWobbleLoop();
  }

  _getEerieTuning() {
    if (this._mode === 'menu' || this._mode === 'shopping') {
      return { rate: 1, detune: 0, wobbleCents: 0 };
    }
    const lvl = this._eerieLevel;
    if (lvl <= 0) return { rate: 1.0, detune: 0, wobbleCents: 0 };
    if (lvl === 1) return { rate: 0.965, detune: -35, wobbleCents: 10 };
    if (lvl === 2) return { rate: 0.92, detune: -85, wobbleCents: 22 };
    if (lvl === 3) return { rate: 0.865, detune: -155, wobbleCents: 38 };
    return { rate: 0.81, detune: -230, wobbleCents: 54 };
  }

  /**
   * Temporarily slows or pauses BGM playback rate during the Time-Loop Slow/Freeze anomaly.
   * @param {number} scale [0..1]
   */
  setTempSlowdown(scale = 1) {
    const next = Math.max(0, Math.min(1, Number(scale)));
    this._tempSlowdown = Number.isFinite(next) ? next : 1;
    this._applyEerieToActiveTrack();
  }

  _applyEerieToActiveTrack() {
    if (this._outageTimerId !== null) return;
    const track = this._activeKey ? this._tracks.get(this._activeKey) : null;
    if (!track) return;
    const { rate, detune, wobbleCents } = this._getEerieTuning();
    const wobble = wobbleCents > 0 ? Math.sin(this._wobblePhase) * wobbleCents : 0;
    const slow = this._tempSlowdown ?? 1;
    try {
      if (slow <= 0.04) {
        track.setRate?.(0.18);
        track.setDetune?.(-900);
        track.setVolume?.(this._effectiveVolume() * 0.22);
      } else {
        track.setRate?.(Math.max(0.22, rate * slow));
        track.setDetune?.(detune + wobble - (1 - slow) * 520);
        track.setVolume?.(this._effectiveVolume() * (0.45 + 0.55 * slow));
      }
    } catch {
      // Ignore
    }
  }

  _syncWobbleLoop() {
    if (this._wobbleTimerId !== null) {
      clearInterval(this._wobbleTimerId);
      this._wobbleTimerId = null;
    }
    if (this._destroyed || this._eerieLevel <= 0) return;
    this._wobbleTimerId = setInterval(() => {
      if (this._destroyed || this._muted || this._outageTimerId !== null) return;
      this._wobblePhase += 0.22 + this._eerieLevel * 0.06;
      this._applyEerieToActiveTrack();
    }, 120);
  }

  /**
   * Dramatically slows and pitches down active shopping muzak like a dying tape
   * deck over ~650ms during the opening supermarket blackout.
   */
  triggerPowerOutage() {
    if (this._destroyed) return;
    this._mode = 'blackout';
    this._clearFadeTimer();
    this._clearOutageTimer();

    const activeTrack = this._activeKey ? this._tracks.get(this._activeKey) : null;
    if (!activeTrack || !activeTrack.isPlaying) {
      this._stopAllTracks();
      return;
    }

    const startVol = Number.isFinite(activeTrack.volume) ? activeTrack.volume : this._effectiveVolume();
    const durationMs = 640;
    const stepMs = 25;
    let elapsed = 0;

    this._outageTimerId = setInterval(() => {
      elapsed += stepMs;
      const p = Math.min(1, elapsed / durationMs);
      try {
        activeTrack.setRate?.(1 - p * 0.56);
        activeTrack.setDetune?.(-1200 * p);
        activeTrack.setVolume?.(Math.max(0.0001, startVol * (1 - p)));
      } catch {
        // Ignore individual property errors
      }
      if (p >= 1) {
        this._clearOutageTimer();
        try {
          activeTrack.stop?.();
          activeTrack.setRate?.(1);
          activeTrack.setDetune?.(0);
          activeTrack.setVolume?.(this._effectiveVolume());
        } catch {
          // Ignore
        }
        if (this._activeKey === 'bgm_menu') {
          this._activeKey = null;
        }
      }
    }, stepMs);
  }

  /**
   * Stops playback and tears down retained tracks and timers cleanly.
   */
  destroy() {
    this._destroyed = true;
    this._mode = 'off';
    this.detachScene();
    this._ctx = null;
  }

  _effectiveVolume() {
    if (this._muted) return 0;
    const duckMult = this._ducked ? 0.38 : 1.0;
    return Math.max(0, Math.min(1, this._volume * duckMult));
  }

  _hasCachedAudio(key) {
    try {
      const audioCache = this._scene?.cache?.audio;
      if (!audioCache) return false;
      if (typeof audioCache.exists === 'function') return audioCache.exists(key);
      if (typeof audioCache.has === 'function') return audioCache.has(key);
      return false;
    } catch {
      return false;
    }
  }

  _getOrCreateTrack(key) {
    if (this._tracks.has(key)) {
      return this._tracks.get(key);
    }
    if (!this._sound || typeof this._sound.add !== 'function') return null;
    if (!this._hasCachedAudio(key)) return null;

    try {
      const sound = this._sound.add(key, {
        loop: true,
        volume: this._effectiveVolume(),
      });
      if (sound) {
        this._tracks.set(key, sound);
      }
      return sound || null;
    } catch {
      return null;
    }
  }

  _syncPlayback() {
    if (this._destroyed || this._muted) return;
    const targetKey = MODE_TRACK_KEY[this._mode];
    if (!targetKey) return;
    if (!this._sound) return;

    // Defer playback until Phaser's SoundManager finishes unlocking after user gesture
    if (this._sound.locked) {
      if (!this._unlockedHandler && typeof this._sound.once === 'function') {
        this._unlockedHandler = () => {
          this._unlockedHandler = null;
          this._syncPlayback();
        };
        this._sound.once('unlocked', this._unlockedHandler);
      }
      return;
    }

    const track = this._getOrCreateTrack(targetKey);
    if (!track) return;

    // Switch tracks cleanly
    for (const key of TRACK_KEYS) {
      if (key === targetKey) continue;
      const other = this._tracks.get(key);
      if (!other) continue;
      try {
        if (key === 'bgm_combat' && targetKey === 'bgm_boss') {
          // Pause combat music during mini-boss so it resumes cleanly afterward
          if (other.isPlaying) {
            other.pause?.();
          }
        } else if (other.isPlaying || other.isPaused) {
          other.stop?.();
          other.setRate?.(1);
          other.setDetune?.(0);
        }
      } catch {
        // Ignore
      }
    }

    this._activeKey = targetKey;
    const vol = this._effectiveVolume();

    try {
      const { rate, detune } = this._getEerieTuning();
      track.setRate?.(rate);
      track.setDetune?.(detune);
      track.setLoop?.(true);
      track.setVolume?.(vol);

      if (track.isPaused) {
        track.resume?.();
      } else if (!track.isPlaying) {
        track.play?.({ loop: true, volume: vol });
      }
    } catch {
      // Ignore under headless/mocked environments
    }
  }

  _applyVolumeToActiveTrack() {
    const vol = this._effectiveVolume();
    for (const track of this._tracks.values()) {
      try {
        if (track.isPlaying || track.isPaused) {
          track.setVolume?.(vol);
        }
      } catch {
        // Ignore
      }
    }
  }

  _pauseActiveTrack() {
    for (const track of this._tracks.values()) {
      try {
        if (track.isPlaying) {
          track.pause?.();
        }
      } catch {
        // Ignore
      }
    }
  }

  _stopAllTracks() {
    this._clearTimers();
    for (const track of this._tracks.values()) {
      try {
        if (track.isPlaying || track.isPaused) {
          track.stop?.();
        }
        track.setRate?.(1);
        track.setDetune?.(0);
      } catch {
        // Ignore
      }
    }
    this._activeKey = null;
  }

  _fadeOutActiveTrack(durationMs = 250) {
    this._clearFadeTimer();
    const activeTrack = this._activeKey ? this._tracks.get(this._activeKey) : null;
    if (!activeTrack || (!activeTrack.isPlaying && !activeTrack.isPaused)) {
      this._stopAllTracks();
      return;
    }

    const startVol = Number.isFinite(activeTrack.volume) ? activeTrack.volume : this._effectiveVolume();
    const stepMs = 25;
    let elapsed = 0;

    this._fadeTimerId = setInterval(() => {
      elapsed += stepMs;
      const p = Math.min(1, elapsed / durationMs);
      try {
        activeTrack.setVolume?.(Math.max(0.0001, startVol * (1 - p)));
      } catch {
        // Ignore
      }
      if (p >= 1) {
        this._clearFadeTimer();
        this._stopAllTracks();
      }
    }, stepMs);
  }

  _clearOutageTimer() {
    if (this._outageTimerId !== null) {
      clearInterval(this._outageTimerId);
      this._outageTimerId = null;
    }
  }

  _clearFadeTimer() {
    if (this._fadeTimerId !== null) {
      clearInterval(this._fadeTimerId);
      this._fadeTimerId = null;
    }
  }

  _clearTimers() {
    this._clearOutageTimer();
    this._clearFadeTimer();
    if (this._wobbleTimerId !== null) {
      clearInterval(this._wobbleTimerId);
      this._wobbleTimerId = null;
    }
  }
}
