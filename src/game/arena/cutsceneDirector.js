import Phaser from 'phaser';
import {
  CAMERA_CONFIG,
  INTRO_CONFIG,
  PLAYER_BASE_STATS,
} from '../../config/catalog.js';
import { EVENTS } from '../../state/events.js';
import { findNearestOpenPoint } from '../infiniteWorld.js';
import {
  CHEST_FIRST_SPAWN_SEC,
  EERIE_PA_MESSAGES,
  INTRO_WALK_START,
  SHIFT_CYCLE_SEC,
  SPAWN_PLAZA_CENTER,
  clearSpriteTint,
} from './constants.js';

/**
 * Directs the 7.8s opening blackout intro cutscene, Backrooms Eerie progression,
 * ambient dust/flicker, and the 06:00 AM -> 12:00 AM slow-freeze-disperse Time Loop.
 */
export class CutsceneDirector {
  /**
   * @param {import('../ArenaScene.js').ArenaScene} scene
   */
  constructor(scene) {
    this.scene = scene;
  }

  /**
   * Resets atmosphere, eerie progression, and time-anomaly state cleanly.
   */
  resetAtmosphereState() {
    const s = this.scene;
    s.isPaused = false;
    s.pausedFromPhase = null;
    s._regenAccum = 0;
    s.timeLoopCount = 0;
    s._sixAmWarnedCycle = -1;
    s.timeAnomalyActive = false;
    s._timeAnomalyMs = 0;
    s._timeAnomalyTimeScale = 1;
    s._timeAnomalyFrozen = false;
    s._timeAnomalyDispersed = false;
    s.eerieLevel = 0;
    s._debugEerieOverride = null;
    s.chestSpawnTimerSec = CHEST_FIRST_SPAWN_SEC;
    s._eerieAmbienceTimerMs = 8500;
    s._ambientDustAccumMs = 0;
    s._flashlightFlickerMs = 0;
    s._flashlightFlickerDim = 1;
    s.bgm.setEerieLevel(0);
    s.bgm.setTempSlowdown(1);
    s.sfx.setEerieLevel(0);
    s.bus?.emit(EVENTS.EERIE_UPDATED, { eerieLevel: 0, floorNumber: 1, loopCount: 0 });
    s.tweens?.resumeAll?.();
    s.bgm.setDuck(false);
  }

  // --- Intro Sequence Choreography ---

  emitIntroBeat(key, payload) {
    const s = this.scene;
    if (s._introBeatKey === key) return;
    s._introBeatKey = key;
    s.bus?.emit(EVENTS.INTRO_BEAT, payload);
  }

  setIntroSpeech(message, isAlert = false) {
    const s = this.scene;
    if (!s.player) return;
    if (!message) {
      if (s._introSpeechText) {
        s._introSpeechText.setVisible(false);
      }
      return;
    }
    if (!s._introSpeechText) {
      s._introSpeechText = s.add
        .text(s.player.x, s.player.y - 34, message, {
          fontFamily: 'system-ui, -apple-system, sans-serif',
          fontSize: '15px',
          fontStyle: 'bold',
          color: '#0f172a',
          backgroundColor: '#facc15',
          stroke: '#09090b',
          strokeThickness: 2,
          padding: { x: 8, y: 3 },
        })
        .setOrigin(0.5, 1)
        .setDepth(38);
    }
    s._introSpeechText.setStyle({
      color: isAlert ? '#ffffff' : '#0f172a',
      backgroundColor: isAlert ? '#dc2626' : '#facc15',
    });
    s._introSpeechText.setText(message);
    s._introSpeechText.setPosition(s.player.x, s.player.y - 30);
    s._introSpeechText.setVisible(true);
  }

  destroyIntroSpeech() {
    const s = this.scene;
    if (s._introSpeechText) {
      s._introSpeechText.destroy?.();
      s._introSpeechText = null;
    }
  }

  spawnIntroElectricalSpark(offsetX, offsetY) {
    const s = this.scene;
    const sx = (s.player?.x ?? SPAWN_PLAZA_CENTER.x) + offsetX;
    const sy = (s.player?.y ?? SPAWN_PLAZA_CENTER.y) + offsetY;
    s._spawnSparks(sx, sy, 0xbae6fd, 10);
    s._spawnFlare(sx, sy, 0xe0f2fe, 74);
    s._addLightFlash?.(sx, sy, 175, 190);
    s.sfx.playFluorescentPop(sx, s.player?.x ?? SPAWN_PLAZA_CENTER.x);
    if (!s.reduceFlash) s.cameras?.main?.flash?.(95, 205, 232, 255, false);
  }

  spawnIntroStarterEnemies() {
    const s = this.scene;
    const px = SPAWN_PLAZA_CENTER.x;
    const py = SPAWN_PLAZA_CENTER.y;
    const diff = s._getDifficultyParams();
    const angles = [2.85];
    for (let i = 0; i < angles.length; i += 1) {
      const ang = angles[i];
      const dist = 220 + (i % 2) * 42;
      const candX = px + Math.cos(ang) * dist;
      const candY = py + Math.sin(ang) * dist;
      let openPt = findNearestOpenPoint(s.loadedChunks, candX, candY, 18);
      if (s.checkoutEncounter.reservesOpeningSpawn(openPt.x, openPt.y, 18)) {
        openPt = findNearestOpenPoint(s.loadedChunks, 2 * px - candX, candY, 18);
      }
      s._spawnEnemy('expired_can', openPt.x, openPt.y, diff);
    }
  }

  creepIntroEnemies(deltaMs, speed = 16) {
    const s = this.scene;
    if (!s.player) return;
    const dtSec = deltaMs / 1000;
    for (const enemy of s._getLivingEnemies()) {
      const dx = s.player.x - enemy.x;
      const dy = s.player.y - enemy.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 145) {
        const nx = enemy.x + (dx / dist) * speed * dtSec;
        const ny = enemy.y + (dy / dist) * speed * dtSec;
        enemy.setPosition(nx, ny);
        enemy.body?.reset?.(nx, ny);
      }
      enemy.setVelocity?.(0, 0);
    }
  }

  updateIntroSequence(deltaMs) {
    const s = this.scene;
    if (!s.introActive || !s.player) return;
    s.introElapsedMs += deltaMs;
    const t = s.introElapsedMs;

    const arrivalEnd = INTRO_CONFIG.arrivalDurationMs || 4200;
    const totalMs = INTRO_CONFIG.totalDurationMs;

    if (t < arrivalEnd) {
      s.darknessAlpha = 0;
      s.flashlightOn = false;
      s.player.setPosition(INTRO_WALK_START.x, INTRO_WALK_START.y);
      s.player.body?.reset?.(INTRO_WALK_START.x, INTRO_WALK_START.y);
      s.facingAngle = 0;
      s.aimAngle = 0;
      s.player.setRotation(0);

      s._introFootstepAccumMs += deltaMs;
      if (s._introFootstepAccumMs >= 340) {
        s._introFootstepAccumMs %= 340;
        s.sfx.playFootstep(INTRO_WALK_START.x, INTRO_WALK_START.x);
      }

      if (t < 1500) {
        this.emitIntroBeat('arrival_1', {
          phase: 'arrival',
          camLabel: 'CAM-01 // PUREGOLD ENTRANCE',
          exteriorVisible: true,
          doorOpen: false,
          clockText: '11:58:42 PM',
          speaker: 'CLERK',
          line: 'Puregold Branch #13... still open just before midnight.',
          alert: false,
        });
      } else if (t < 2900) {
        this.emitIntroBeat('arrival_2', {
          phase: 'arrival',
          camLabel: 'CAM-01 // PUREGOLD ENTRANCE',
          exteriorVisible: true,
          doorOpen: false,
          clockText: '11:59:18 PM',
          speaker: 'CLERK',
          line: 'Gotta grab those half-off pancit canton & ramen before they lock up.',
          alert: false,
        });
      } else {
        if (!s._introDoorChimed) {
          s._introDoorChimed = true;
          s.sfx.playDoorChime?.();
        }
        this.emitIntroBeat('arrival_3', {
          phase: 'arrival',
          camLabel: 'CAM-01 // PUREGOLD ENTRANCE',
          exteriorVisible: true,
          doorOpen: true,
          clockText: '11:59:48 PM',
          speaker: 'PA INTERCOM',
          line: 'TULOY PO KAYO! Puregold Branch #13 — Final 12 seconds before closing!',
          alert: false,
        });
      }
      this.setIntroSpeech('');
      s._updateChunkStreaming(false);
      return;
    }

    if (!s._introClosingAnnounced) {
      s._introClosingAnnounced = true;
      s._introClockStep = -1;
      s.cameras?.main?.fadeIn?.(380, 6, 8, 14);
      s.cameras?.main?.zoomTo?.(1.42, 2350, 'Sine.easeInOut', true);
      s.bus?.emit(EVENTS.ALERT_TOAST, {
        id: 'intro_store_closing',
        title: 'PA ANNOUNCEMENT',
        message: 'Puregold Branch #13 closing at midnight — please proceed to Checkout',
        tone: 'info',
      });
    }

    const indoorT = t - arrivalEnd;
    const shoppingEnd = INTRO_CONFIG.shoppingDurationMs;
    const flickerEnd = shoppingEnd + INTRO_CONFIG.flickerDurationMs;
    const darkEnd = flickerEnd + INTRO_CONFIG.darkPauseDurationMs;
    const sweepEnd = darkEnd + (INTRO_CONFIG.flashlightSweepMs || 1500);
    const indoorTotalMs = totalMs - arrivalEnd;

    if (indoorT < shoppingEnd) {
      s.darknessAlpha = 0;
      s.flashlightOn = false;

      const secStep = Math.min(3, Math.floor(indoorT / 625));
      if (secStep !== s._introClockStep) {
        s._introClockStep = secStep;
        const clockText = `11:59:${56 + secStep} PM`;
        if (indoorT >= 1450) {
          this.emitIntroBeat(`closing_2_${secStep}`, {
            phase: 'closing',
            camLabel: 'CAM-04 // PUREGOLD AISLE 13',
            exteriorVisible: false,
            clockText,
            speaker: 'CLERK',
            line: 'Fifty percent off ramen? Best night shift perk.',
            alert: false,
          });
        } else {
          this.emitIntroBeat(`closing_1_${secStep}`, {
            phase: 'closing',
            camLabel: 'CAM-04 // PUREGOLD AISLE 13',
            exteriorVisible: false,
            clockText,
            speaker: 'CLERK',
            line: 'Almost clock-out time... let me grab those half-off noodles first.',
            alert: false,
          });
        }
      }

      const walkMs = 1850;
      if (indoorT < walkMs) {
        const rawP = Math.min(1, indoorT / walkMs);
        const p = 1 - Math.pow(1 - rawP, 2.2);
        const nx = INTRO_WALK_START.x + (SPAWN_PLAZA_CENTER.x - INTRO_WALK_START.x) * p;
        const ny = INTRO_WALK_START.y + Math.sin(rawP * Math.PI * 4) * 3.5;
        s.player.setPosition(nx, ny);
        s.player.body?.reset?.(nx, ny);
        s.facingAngle = Math.sin(rawP * Math.PI * 4) * 0.08;
        s.aimAngle = s.facingAngle;
        s._introFootstepAccumMs += deltaMs;
        if (s._introFootstepAccumMs >= 310) {
          s._introFootstepAccumMs %= 310;
          s.sfx.playFootstep(nx, nx);
        }
      } else {
        s.player.setPosition(SPAWN_PLAZA_CENTER.x, SPAWN_PLAZA_CENTER.y);
        s.player.body?.reset?.(SPAWN_PLAZA_CENTER.x, SPAWN_PLAZA_CENTER.y);
        const turnP = Math.min(1, (indoorT - walkMs) / 420);
        s.facingAngle = -Math.PI * 0.5 * turnP;
        s.aimAngle = s.facingAngle;
      }
      this.setIntroSpeech('');
    } else if (indoorT < flickerEnd) {
      s.player.setPosition(SPAWN_PLAZA_CENTER.x, SPAWN_PLAZA_CENTER.y);
      s.player.body?.reset?.(SPAWN_PLAZA_CENTER.x, SPAWN_PLAZA_CENTER.y);

      if (!s._introOutageTriggered) {
        s._introOutageTriggered = true;
        s.bgm.triggerPowerOutage();
        s.sfx.playPowerOutage();
        if (!s.reducedCameraMotion?.matches) s.cameras?.main?.shake?.(340, 0.0072);
        this.emitIntroBeat('outage', {
          phase: 'outage',
          camLabel: 'CAM-04 // PUREGOLD AISLE 13',
          exteriorVisible: false,
          clockText: '12:00:00 AM',
          speaker: 'CLERK',
          line: "Wait—why'd the lights die?! Did the security shutters just lock?!",
          alert: true,
        });
        s.bus?.emit(EVENTS.ALERT_TOAST, {
          id: 'intro_power_failure',
          title: 'POWER FAILURE',
          message: 'MIDNIGHT OUTAGE — EMERGENCY SHUTTERS LOCKED',
          tone: 'danger',
        });
      }

      const ft = indoorT - shoppingEnd;
      if (s.reduceFlash) s.darknessAlpha = Math.min(0.96, ft / 550);
      else if (ft < 150) s.darknessAlpha = 0.72;
      else if (ft < 260) s.darknessAlpha = 0.12;
      else if (ft < 470) s.darknessAlpha = 0.88;
      else if (ft < 590) s.darknessAlpha = 0.18;
      else if (ft < 840) s.darknessAlpha = 0.84;
      else if (ft < 960) s.darknessAlpha = 0.28;
      else if (ft < 1180) s.darknessAlpha = 0.92;
      else s.darknessAlpha = 0.96;

      if (s.reduceFlash) s._introSparkIdx = 3;
      else if (s._introSparkIdx === 0 && ft >= 210) {
        s._introSparkIdx = 1;
        this.spawnIntroElectricalSpark(-105, -72);
      } else if (s._introSparkIdx === 1 && ft >= 620) {
        s._introSparkIdx = 2;
        this.spawnIntroElectricalSpark(118, -46);
      } else if (s._introSparkIdx === 2 && ft >= 1010) {
        s._introSparkIdx = 3;
        this.spawnIntroElectricalSpark(-42, 82);
      }

      s.facingAngle = -Math.PI * 0.5 + Math.sin(ft * 0.014) * 0.75;
      s.aimAngle = s.facingAngle;
      this.setIntroSpeech('?', false);
    } else if (indoorT < darkEnd) {
      const dtDark = indoorT - flickerEnd;
      s.darknessAlpha = 0.96;
      s.flashlightOn = false;

      if (!s._introDarkZoomStarted) {
        s._introDarkZoomStarted = true;
        s.cameras?.main?.zoomTo?.(1.54, 1300, 'Sine.easeInOut', true);
      }

      if (!s._introEnemiesSpawned && dtDark >= 240) {
        s._introEnemiesSpawned = true;
        this.spawnIntroStarterEnemies();
      }

      if (s._introEnemiesSpawned) {
        this.creepIntroEnemies(deltaMs, 15);
      }

      if (s._introRustleIdx === 0 && dtDark >= 160) {
        s._introRustleIdx = 1;
        s.sfx.playIntroRustle(s.player.x - 260, s.player.x);
      } else if (s._introRustleIdx === 1 && dtDark >= 760) {
        s._introRustleIdx = 2;
        s.sfx.playIntroRustle(s.player.x + 280, s.player.x);
      }

      s.facingAngle = dtDark < 680 ? -2.4 : 0.45;
      s.aimAngle = s.facingAngle;

      if (dtDark < 720) {
        this.setIntroSpeech('...', false);
        this.emitIntroBeat('dark_1', {
          phase: 'dark',
          camLabel: 'CAM-04 // PUREGOLD AISLE 13',
          exteriorVisible: false,
          clockText: '12:00:01 AM',
          speaker: 'CLERK',
          line: "Hello? Manager? ...Something's rattling in Aisle 4.",
          alert: false,
        });
      } else {
        this.setIntroSpeech('', false);
        this.emitIntroBeat('dark_2', {
          phase: 'dark',
          camLabel: 'CAM-04 // PUREGOLD AISLE 13',
          exteriorVisible: false,
          clockText: '12:00:02 AM',
          speaker: 'CLERK',
          line: 'Good thing I keep my spare flashlight clipped on...',
          alert: false,
        });
      }
    } else if (indoorT < sweepEnd) {
      const dtSweep = indoorT - darkEnd;
      const sweepP = Math.min(1, dtSweep / Math.max(1, sweepEnd - darkEnd));

      if (!s._introFlashlightTriggered) {
        s._introFlashlightTriggered = true;
        s.sfx.playFlashlightClick();
        s.flashlightOn = true;
        if (!s.reduceFlash) s.cameras?.main?.flash?.(110, 255, 246, 210, false);
        s._addLightFlash?.(s.player.x, s.player.y, 170, 210);
      }
      if (!s._introEnemiesSpawned) {
        s._introEnemiesSpawned = true;
        this.spawnIntroStarterEnemies();
      }

      this.creepIntroEnemies(deltaMs, 22);

      const sweepEase = 1 - Math.pow(1 - sweepP, 1.5);
      const sweepAngle = -1.65 + sweepEase * 3.15;
      s.aimAngle = sweepAngle;
      s.facingAngle = sweepAngle;
      s.darknessAlpha = 0.96 + (INTRO_CONFIG.darknessCombatAlpha - 0.96) * Math.min(1, sweepP * 2);

      if (!s._introRevealSpotted && sweepP >= 0.34) {
        s._introRevealSpotted = true;
        if (!s.reducedCameraMotion?.matches) s.cameras?.main?.shake?.(180, 0.0055);
        s.sfx.playEnemyHit('expired_can', s.player.x + 180, s.player.x);
        this.setIntroSpeech('!', true);
        this.emitIntroBeat('reveal', {
          phase: 'reveal',
          camLabel: 'CAM-04 // PUREGOLD AISLE 13',
          exteriorVisible: false,
          clockText: '12:00:03 AM',
          speaker: 'CLERK',
          line: 'WHOA—THE EXPIRED GROCERIES ARE ALIVE?! STAY BACK!',
          alert: true,
        });
      }
    } else if (indoorT < indoorTotalMs) {
      if (!s._introEngageZoomStarted) {
        s._introEngageZoomStarted = true;
        s.bgm.setMode('combat');
        this.setIntroSpeech('');
        s.cameras?.main?.zoomTo?.(
          CAMERA_CONFIG.combatZoom,
          Math.max(300, indoorTotalMs - sweepEnd),
          'Sine.easeOut',
          true
        );
        this.emitIntroBeat('engage', {
          phase: 'engage',
          camLabel: 'CAM-04 // PUREGOLD AISLE 13',
          exteriorVisible: false,
          clockText: '12:00:04 AM',
          speaker: 'PA INTERCOM',
          line: 'SHIFT OVERRIDE ACTIVE — SURVIVE UNTIL THE OPENING BELL.',
          alert: true,
        });
      }
      s.darknessAlpha = INTRO_CONFIG.darknessCombatAlpha;
      s.flashlightOn = true;
      const settleP = Math.min(1, (indoorT - sweepEnd) / Math.max(1, indoorTotalMs - sweepEnd));
      s.aimAngle = 1.5 * (1 - settleP);
      s.facingAngle = s.aimAngle;
      this.creepIntroEnemies(deltaMs, 28);
    } else {
      this.completeIntro(false);
      return;
    }

    s.player.setRotation(s.facingAngle);
    s._updateChunkStreaming(false);
  }

  completeIntro(skipped = false) {
    const s = this.scene;
    if (!s.introActive) return;
    s.introActive = false;
    s._introDoorChimed = true;
    s._introClosingAnnounced = true;
    this.destroyIntroSpeech();

    if (s.player) {
      if (skipped) {
        s.player.setPosition(SPAWN_PLAZA_CENTER.x, SPAWN_PLAZA_CENTER.y);
        s.player.body?.reset?.(SPAWN_PLAZA_CENTER.x, SPAWN_PLAZA_CENTER.y);
      }
      s.player.setVelocity(0, 0);
      s.facingAngle = 0;
      s.aimAngle = 0;
      s.player.setRotation(0);
      s._resolveShelfOverlaps(s.player, PLAYER_BASE_STATS.radius);
      s._updateWeaponMounts(0);
    }

    const cam = s.cameras?.main;
    if (cam) {
      cam.resetFX?.();
      if (s.player) {
        cam.startFollow?.(
          s.player,
          false,
          CAMERA_CONFIG.followLerp,
          CAMERA_CONFIG.followLerp
        );
      }
      if (skipped) {
        cam.setZoom?.(CAMERA_CONFIG.combatZoom);
      } else if (cam.zoomTo) {
        cam.zoomTo(CAMERA_CONFIG.combatZoom, 180, 'Sine.easeOut', true);
      } else {
        cam.setZoom?.(CAMERA_CONFIG.combatZoom);
      }
    }

    s.flashlightOn = true;
    s.darknessAlpha = INTRO_CONFIG.darknessCombatAlpha;
    s._postIntroSpaceGuardMs = 240;

    if (!s._introEnemiesSpawned) {
      s._introEnemiesSpawned = true;
      this.spawnIntroStarterEnemies();
    }

    s.bgm.setMode('combat');
    s.sfx.playWaveStart();
    s.sfx.setAmbientActive(true);
    s.combatActive = true;
    s.physics.world.resume();
    s.input?.keyboard?.resetKeys?.();

    s.bus?.emit(EVENTS.INTRO_COMPLETED, { skipped: Boolean(skipped) });
    s._renderDarknessOverlay();
    s._renderEnemyEyeGlows();
    s._emitRadarUpdate();
  }

  // --- Eerie Backrooms Progression & 06:00 AM Time Loop ---

  syncEerieLevel(announce = false) {
    const s = this.scene;
    if (typeof s._debugEerieOverride === 'number') {
      return;
    }
    const playerLevel = s.runState?.level || 1;
    const targetLevel = Math.min(
      4,
      Math.max(0, (s.floorNumber - 1) + s.timeLoopCount + Math.floor((playerLevel - 1) / 3))
    );
    if (targetLevel === s.eerieLevel) return;

    const increased = targetLevel > s.eerieLevel;
    s.eerieLevel = targetLevel;
    s.bgm.setEerieLevel(targetLevel);
    s.sfx.setEerieLevel(targetLevel);
    s.bus?.emit(EVENTS.EERIE_UPDATED, {
      eerieLevel: targetLevel,
      floorNumber: s.floorNumber,
      loopCount: s.timeLoopCount,
    });

    if (increased && announce && targetLevel >= 1) {
      const msg =
        EERIE_PA_MESSAGES[Math.min(EERIE_PA_MESSAGES.length - 1, targetLevel - 1)];
      s.bus?.emit(EVENTS.ALERT_TOAST, {
        title: 'ANOMALY DETECTED',
        message: msg,
        tone: targetLevel >= 3 ? 'danger' : 'warning',
      });
    }
  }

  updateTimeLoopAndEerie() {
    const s = this.scene;
    this.syncEerieLevel(true);

    const cycleElapsed = s.combatTimeElapsed - s.timeLoopCount * SHIFT_CYCLE_SEC;
    if (cycleElapsed >= SHIFT_CYCLE_SEC - 10 && s._sixAmWarnedCycle < s.timeLoopCount) {
      s._sixAmWarnedCycle = s.timeLoopCount;
      s.bus?.emit(EVENTS.ALERT_TOAST, {
        title: 'PA ANNOUNCEMENT',
        message:
          s.timeLoopCount === 0
            ? '05:55 AM — Opening bell in 10 seconds! Hold out!'
            : '05:55 AM — Attempting morning override again...',
        tone: 'info',
      });
    }

    if (cycleElapsed >= SHIFT_CYCLE_SEC && !s.timeAnomalyActive) {
      this.beginTimeLoopAnomaly();
    }
  }

  beginTimeLoopAnomaly() {
    const s = this.scene;
    if (s.timeAnomalyActive) return s.timeLoopCount + 1;
    s.timeAnomalyActive = true;
    s._timeAnomalyMs = 0;
    s._timeAnomalyTimeScale = 1;
    s._timeAnomalyFrozen = false;
    s._timeAnomalyDispersed = false;

    s.timeLoopCount += 1;
    s._sixAmWarnedCycle = s.timeLoopCount - 1;
    this.syncEerieLevel(false);

    s.invulnTimerMs = Math.max(s.invulnTimerMs, 3600);
    s.sfx.playTimeDistortion();
    if (!s.reducedCameraMotion?.matches) {
      s.cameras?.main?.zoomTo?.(CAMERA_CONFIG.combatZoom + 0.14, 820, 'Sine.easeInOut', true);
      if (!s.reducedCameraMotion?.matches) s.cameras?.main?.shake?.(260, 0.0045);
    }
    s._flashlightFlickerMs = 900;

    const loopNum = s.timeLoopCount + 1;
    s.bus?.emit(EVENTS.TIME_DISTORTION, {
      loopNumber: loopNum,
      eerieLevel: s.eerieLevel,
    });
    s.bus?.emit(EVENTS.ALERT_TOAST, {
      title: 'TIME ANOMALY',
      message: `06:00 AM REJECTED // LOOP #${loopNum} — REALITY DISPERSING`,
      tone: 'danger',
      silent: true,
    });
    return loopNum;
  }

  disperseWorldElementsRandomly() {
    const s = this.scene;
    if (!s.player) return;
    const px = s.player.x;
    const py = s.player.y;

    for (const proj of [...(s.projectiles?.getChildren?.() || [])]) {
      if (proj.active) {
        s._spawnSparks(proj.x, proj.y, 0xeae4d2, 2);
        proj.destroy();
      }
    }
    for (const bp of [...(s.bossProjectiles?.getChildren?.() || [])]) {
      if (bp.active) {
        s._spawnSparks(bp.x, bp.y, 0xf87171, 3);
        bp.destroy();
      }
    }
    for (const ep of [...(s.enemyProjectiles?.getChildren?.() || [])]) {
      if (ep.active) {
        s._spawnSparks(ep.x, ep.y, 0x84cc16, 3);
        ep.destroy();
      }
    }

    for (const enemy of s._getLivingEnemies()) {
      s._spawnSparks(enemy.x, enemy.y, 0x94a3b8, 3);
      const randAng = (s.runRandom?.('anomaly_placements') ?? Math.random()) * Math.PI * 2;
      const randDist = 245 + (s.runRandom?.('anomaly_placements') ?? Math.random()) * 255;
      const openPt = findNearestOpenPoint(
        s.loadedChunks,
        px + Math.cos(randAng) * randDist,
        py + Math.sin(randAng) * randDist,
        (enemy.radius || 14) + 8
      );
      enemy.setPosition(openPt.x, openPt.y);
      enemy.body?.reset?.(openPt.x, openPt.y);
      enemy.setVelocity?.(0, 0);
      enemy.knockbackTimerMs = 0;
      enemy.domino = null;
      if (enemy.enemyType === 'spoiled_soda' || enemy.enemyType === 'spill_spitter') {
        enemy.aiState = 'approach';
        enemy.aiTimerMs = 0;
        clearSpriteTint(enemy);
      }
      s._resolveShelfOverlaps(enemy, enemy.radius);
      s._spawnSparks(enemy.x, enemy.y, 0xdc2626, 4);
    }

    if (s.activeBoss?.active && !s.activeBoss.isDead) {
      const bAng = (s.runRandom?.('anomaly_placements') ?? Math.random()) * Math.PI * 2;
      const bDist = 315 + (s.runRandom?.('anomaly_placements') ?? Math.random()) * 115;
      const bPt = findNearestOpenPoint(
        s.loadedChunks,
        px + Math.cos(bAng) * bDist,
        py + Math.sin(bAng) * bDist,
        40
      );
      s.activeBoss.setPosition(bPt.x, bPt.y);
      s.activeBoss.body?.reset?.(bPt.x, bPt.y);
      s.activeBoss.setVelocity?.(0, 0);
      s.activeBoss.aiState = 'approach';
      s.activeBoss.aiTimerMs = 900;
      s._spawnFlare(bPt.x, bPt.y, 0xf87171, 72);
    }

    if (s.supplyChests.length === 0) {
      const cAng = (s.runRandom?.('anomaly_placements') ?? Math.random()) * Math.PI * 2;
      const cDist = 185 + (s.runRandom?.('anomaly_placements') ?? Math.random()) * 175;
      s._spawnSupplyChest(px + Math.cos(cAng) * cDist, py + Math.sin(cAng) * cDist, (s.runRandom?.('loot') ?? Math.random()) < 0.45);
    } else {
      for (const chest of s.supplyChests) {
        if (!chest.active) continue;
        const cAng = (s.runRandom?.('anomaly_placements') ?? Math.random()) * Math.PI * 2;
        const cDist = 175 + (s.runRandom?.('anomaly_placements') ?? Math.random()) * 195;
        const openPt = s.worldStreamer.findSupplyChestPoint(
          px + Math.cos(cAng) * cDist,
          py + Math.sin(cAng) * cDist
        );
        if (!openPt) continue;
        chest.x = openPt.x;
        chest.y = openPt.y;
        chest.baseY = openPt.y;
        chest.sprite?.setPosition?.(openPt.x, openPt.y);
        chest.ring?.setPosition?.(openPt.x, openPt.y);
        s._spawnSparks(openPt.x, openPt.y, 0xfacc15, 6);
      }
    }

    s._emitRadarUpdate();
  }

  updateTimeAnomalySequence(realDeltaMs) {
    const s = this.scene;
    s._timeAnomalyMs += realDeltaMs;
    const t = s._timeAnomalyMs;
    const slowEnd = 850;
    const freezeEnd = 1900;
    const totalMs = 2850;

    if (t < slowEnd) {
      const p = Math.min(1, t / slowEnd);
      s._timeAnomalyTimeScale = Math.max(0.05, Math.pow(1 - p, 2.2));
      s.bgm.setTempSlowdown(s._timeAnomalyTimeScale);
    } else if (t < freezeEnd) {
      s._timeAnomalyTimeScale = 0;
      if (!s._timeAnomalyFrozen) {
        s._timeAnomalyFrozen = true;
        s.physics.world.pause();
        s.player?.setVelocity?.(0, 0);
        for (const e of s._getLivingEnemies()) e.setVelocity?.(0, 0);
        s.activeBoss?.setVelocity?.(0, 0);
        s.bgm.setTempSlowdown(0);
      }
    } else if (t < totalMs) {
      if (!s._timeAnomalyDispersed) {
        s._timeAnomalyDispersed = true;
        s._timeAnomalyFrozen = false;
        this.disperseWorldElementsRandomly();
        s.physics.world.resume();
        if (!s.reducedCameraMotion?.matches) {
          if (!s.reduceFlash) s.cameras?.main?.flash?.(230, 226, 218, 198, false);
          s.cameras?.main?.shake?.(320, 0.0075);
          s.cameras?.main?.zoomTo?.(CAMERA_CONFIG.combatZoom, 720, 'Sine.easeOut', true);
        }
      }
      const rampP = Math.min(1, (t - freezeEnd) / Math.max(1, totalMs - freezeEnd));
      s._timeAnomalyTimeScale = 0.2 + 0.8 * Math.pow(rampP, 1.35);
      s.bgm.setTempSlowdown(s._timeAnomalyTimeScale);
    } else {
      s.timeAnomalyActive = false;
      s._timeAnomalyMs = 0;
      s._timeAnomalyTimeScale = 1;
      s._timeAnomalyFrozen = false;
      s._timeAnomalyDispersed = false;
      s.bgm.setTempSlowdown(1);
      s.invulnTimerMs = Math.max(s.invulnTimerMs, 950);
    }
  }

  updateBackroomsAmbience(deltaMs) {
    const s = this.scene;
    s._eerieAmbienceTimerMs -= deltaMs;
    if (s._eerieAmbienceTimerMs <= 0) {
      const baseInterval = Math.max(4200, 11500 - s.eerieLevel * 1700);
      s._eerieAmbienceTimerMs = baseInterval + Math.random() * 4500;
      const panOffset = (Math.random() < 0.5 ? -1 : 1) * (180 + Math.random() * 220);
      s.sfx.playEerieAmbience(
        s.eerieLevel,
        (s.player?.x ?? SPAWN_PLAZA_CENTER.x) + panOffset,
        s.player?.x ?? SPAWN_PLAZA_CENTER.x
      );
    }

    if (s._flashlightFlickerMs > 0) {
      s._flashlightFlickerMs = Math.max(0, s._flashlightFlickerMs - deltaMs);
      s._flashlightFlickerDim = s.reduceFlash ? 1 : Math.sin(s.lightPhaseSec * 48) > 0 ? 0.32 : 0.88;
      if (s._flashlightFlickerMs === 0) {
        s._flashlightFlickerDim = 1;
      }
    } else if (!s.reduceFlash && s.eerieLevel >= 1 && Math.random() < 0.00022 * s.eerieLevel * deltaMs) {
      s._flashlightFlickerMs = 150 + Math.random() * 190;
    }

    s._ambientDustAccumMs += deltaMs;
    if (s._ambientDustAccumMs >= 320 && s.player && s.fxParticles.length < 48) {
      s._ambientDustAccumMs = 0;
      const ang = Math.random() * Math.PI * 2;
      const dist = 40 + Math.random() * 220;
      const mx = s.player.x + Math.cos(ang) * dist;
      const my = s.player.y + Math.sin(ang) * dist;
      const moteColor =
        s.eerieLevel >= 2
          ? 0xd9f99d
          : s.floorId === 'cold_storage'
            ? 0xbae6fd
            : 0xfef3c7;
      const sprite = s.add.image(mx, my, 'fx_circle').setDepth(17).setTint(moteColor);
      sprite.setBlendMode?.(Phaser.BlendModes.ADD);
      const scale = (3 + Math.random() * 3.5) / (sprite.width || 512);
      sprite.setScale(scale);
      const ttlMs = 1400 + Math.random() * 900;
      s.fxParticles.push({
        sprite,
        vx: (Math.random() - 0.5) * 14,
        vy: -5 - Math.random() * 10,
        ttlMs,
        maxTtlMs: ttlMs,
        startAlpha: 0.28 + s.eerieLevel * 0.04,
        growRate: 0,
      });
    }
  }
}
