import Phaser from 'phaser';
import { DASH_FLARE_CONFIG, VIEWPORT_CONFIG } from '../../config/catalog.js';
import {
  FLASHLIGHT_CONFIG,
  computeRaycastCircle,
  computeRaycastCone,
  hasRaycastLineOfSight,
  isPointIlluminatedByCone,
} from '../raycastLight.js';
import {
  FLASHLIGHT_MASK_H,
  FLASHLIGHT_MASK_W,
  SPAWN_PLAZA_CENTER,
} from './constants.js';

/**
 * Handles 2D raycasted darkness & flashlight masks, volumetric light tints,
 * glowing enemy eyes above darkness, ground contact shadows, and light queries.
 */
export class LightingRenderer {
  /**
   * @param {import('../ArenaScene.js').ArenaScene} scene
   */
  constructor(scene) {
    this.scene = scene;
    this._maskW = FLASHLIGHT_MASK_W;
    this._maskH = FLASHLIGHT_MASK_H;
    this._lastCamW = 0;
    this._lastCamH = 0;
    this._lastRenderKey = '';
    this._lastDrawnObstacles = null;
    this._lightObstacleSource = null;
    this._fixedLightPolygons = new WeakMap();
  }

  getFixedLightPolygon(light, obstacles, revealDepthPx, arcSteps) {
    // The streamer replaces the obstacle array whenever the loaded geometry changes.
    if (obstacles !== this._lightObstacleSource) {
      this._lightObstacleSource = obstacles;
      this._fixedLightPolygons = new WeakMap();
    }
    let polygon = this._fixedLightPolygons.get(light);
    if (!polygon) {
      polygon = computeRaycastCircle(light.x, light.y, light.radius, obstacles, {
        revealDepthPx,
        arcSteps,
      });
      this._fixedLightPolygons.set(light, polygon);
    }
    return polygon;
  }

  _computeMaskSize(camW, camH) {
    if (camW >= camH) {
      return {
        width: 384,
        height: Math.max(128, Math.round(384 * (camH / camW))),
      };
    }
    return {
      width: Math.max(128, Math.round(384 * (camW / camH))),
      height: 384,
    };
  }

  syncViewportSize() {
    const s = this.scene;
    const cam = s.cameras?.main;
    const camW = cam?.width > 0 ? cam.width : VIEWPORT_CONFIG.width;
    const camH = cam?.height > 0 ? cam.height : VIEWPORT_CONFIG.height;
    if (camW === this._lastCamW && camH === this._lastCamH && s.darknessCanvasTex) {
      return;
    }
    this._lastCamW = camW;
    this._lastCamH = camH;

    const { width: targetW, height: targetH } = this._computeMaskSize(camW, camH);
    if (
      s.darknessOverlay &&
      typeof s.textures?.createCanvas === 'function' &&
      (Math.abs(targetW - this._maskW) >= 4 || Math.abs(targetH - this._maskH) >= 4)
    ) {
      if (s.textures?.exists?.('flashlight_mask')) {
        s.textures.remove('flashlight_mask');
      }
      if (s.textures?.exists?.('flashlight_tint')) {
        s.textures.remove('flashlight_tint');
      }
      s.darknessCanvasTex = s.textures.createCanvas('flashlight_mask', targetW, targetH);
      s.lightTintCanvasTex = s.textures.createCanvas('flashlight_tint', targetW, targetH);
      s.darknessOverlay.setTexture?.('flashlight_mask');
      s.lightTintOverlay?.setTexture?.('flashlight_tint');
      this._maskW = targetW;
      this._maskH = targetH;
    }
  }

  initOverlays() {
    const s = this.scene;
    if (s.textures?.exists?.('flashlight_mask')) {
      s.textures.remove('flashlight_mask');
    }
    if (s.textures?.exists?.('flashlight_tint')) {
      s.textures.remove('flashlight_tint');
    }

    const cam = s.cameras?.main;
    const camW = cam?.width > 0 ? cam.width : VIEWPORT_CONFIG.width;
    const camH = cam?.height > 0 ? cam.height : VIEWPORT_CONFIG.height;
    const { width: targetW, height: targetH } = this._computeMaskSize(camW, camH);
    this._maskW = targetW;
    this._maskH = targetH;
    this._lastCamW = camW;
    this._lastCamH = camH;

    s.darknessCanvasTex =
      typeof s.textures?.createCanvas === 'function'
        ? s.textures.createCanvas('flashlight_mask', targetW, targetH)
        : null;
    if (s.darknessCanvasTex) {
      s.darknessOverlay = s.add
        .image(camW / 2, camH / 2, 'flashlight_mask')
        .setDisplaySize(camW, camH)
        .setScrollFactor(0)
        .setDepth(35)
        .setVisible(false);
    } else {
      s.darknessOverlay = null;
    }

    s.lightTintCanvasTex =
      typeof s.textures?.createCanvas === 'function'
        ? s.textures.createCanvas('flashlight_tint', targetW, targetH)
        : null;
    if (s.lightTintCanvasTex) {
      s.lightTintOverlay = s.add
        .image(camW / 2, camH / 2, 'flashlight_tint')
        .setDisplaySize(camW, camH)
        .setScrollFactor(0)
        .setDepth(35.5)
        .setVisible(false);
      s.lightTintOverlay.setBlendMode?.(Phaser.BlendModes.ADD);
    } else {
      s.lightTintOverlay = null;
    }

    s.eyeGlowGraphics = s.add.graphics().setDepth(36);
    this._lastRenderKey = '';
    this.syncViewportSize();
  }

  teardownOverlays() {
    const s = this.scene;
    this._lastCamW = 0;
    this._lastCamH = 0;
    this._lastRenderKey = '';
    if (s.textures?.exists?.('flashlight_mask')) {
      s.textures.remove('flashlight_mask');
    }
    if (s.textures?.exists?.('flashlight_tint')) {
      s.textures.remove('flashlight_tint');
    }
  }

  addLightFlash(x, y, radius = 90, ttlMs = 180) {
    const s = this.scene;
    if (s.lightFlashes.length >= 24) {
      s.lightFlashes.shift();
    }
    s.lightFlashes.push({
      x,
      y,
      radius,
      ttlMs,
      maxTtlMs: ttlMs,
    });
  }

  updateLightFlashes(deltaMs) {
    const s = this.scene;
    const flashes = s.lightFlashes;
    if (flashes.length === 0) return;
    let write = 0;
    for (let i = 0; i < flashes.length; i++) {
      const flash = flashes[i];
      flash.ttlMs -= deltaMs;
      if (flash.ttlMs > 0) {
        flashes[write++] = flash;
      }
    }
    flashes.length = write;
  }

  /**
   * Returns true if world coordinate `(tx, ty)` is directly lit by the player's
   * raycasted flashlight cone (or an active strobe flare burst).
   */
  isPointInFlashlight(tx, ty) {
    const s = this.scene;
    if (!s.player) return false;
    const px = s.player.x;
    const py = s.player.y;
    const obstacles = s._activeObstacles;

    if ((s.flareFlashMs || 0) > 0) {
      const flareR = DASH_FLARE_CONFIG.flareRadius || 230;
      if (
        Math.hypot(tx - px, ty - py) <= flareR &&
        hasRaycastLineOfSight(px, py, tx, ty, obstacles)
      ) {
        return true;
      }
    }

    return this.isPointInAimedBeam(tx, ty);
  }

  get aimedBeamActive() {
    const s = this.scene;
    return s.flashlightOn && (s._flashlightFlickerDim ?? 1) >= 0.45;
  }

  isPointInAimedBeam(tx, ty) {
    const s = this.scene;
    if (!s.player || !this.aimedBeamActive) return false;
    return isPointIlluminatedByCone(
      s.player.x,
      s.player.y,
      s.aimAngle,
      FLASHLIGHT_CONFIG.halfConeRad,
      FLASHLIGHT_CONFIG.coneWorldReach,
      tx,
      ty,
      s._activeObstacles
    );
  }

  renderCheckoutBeam(ctx, tintCtx, px, py, toSX, toSY, scale, tintStrength) {
    if (!this.aimedBeamActive) return;
    const s = this.scene;
    const { halfConeRad: half, coneWorldReach: reach } = FLASHLIGHT_CONFIG;
    const dim = s._flashlightFlickerDim ?? 1;
    const fringe = computeRaycastCone(px, py, s.aimAngle, half + 0.025, reach + 6,
      s._activeObstacles, { revealDepthPx: 4, arcSteps: 36 });
    const core = computeRaycastCone(px, py, s.aimAngle, half, reach,
      s._activeObstacles, { revealDepthPx: 0, arcSteps: 48 });

    if (this.traceRaycastPoly(ctx, fringe, toSX, toSY)) {
      ctx.fillStyle = `rgba(0, 0, 0, ${0.16 * dim})`;
      ctx.fill();
    }
    if (this.traceRaycastPoly(ctx, core, toSX, toSY)) {
      const x = toSX(px);
      const y = toSY(py);
      const gradient = ctx.createRadialGradient(x, y, 0, x, y, reach * scale);
      gradient.addColorStop(0, `rgba(0, 0, 0, ${0.96 * dim})`);
      gradient.addColorStop(0.68, `rgba(0, 0, 0, ${0.91 * dim})`);
      gradient.addColorStop(1, `rgba(0, 0, 0, ${0.67 * dim})`);
      ctx.fillStyle = gradient;
      ctx.fill();
    }
    if (tintCtx && this.traceRaycastPoly(tintCtx, core, toSX, toSY)) {
      tintCtx.fillStyle = `rgba(255, 235, 194, ${0.12 * tintStrength * dim})`;
      tintCtx.fill();
    }
  }

  traceRaycastPoly(ctx, poly, toSX, toSY, includeOrigin = true) {
    if (!poly || !poly.points || poly.points.length < 2) return false;
    ctx.beginPath();
    if (includeOrigin) {
      ctx.moveTo(toSX(poly.origin.x), toSY(poly.origin.y));
      for (let i = 0; i < poly.points.length; i += 1) {
        const pt = poly.points[i];
        ctx.lineTo(toSX(pt.x), toSY(pt.y));
      }
    } else {
      const first = poly.points[0];
      ctx.moveTo(toSX(first.x), toSY(first.y));
      for (let i = 1; i < poly.points.length; i += 1) {
        const pt = poly.points[i];
        ctx.lineTo(toSX(pt.x), toSY(pt.y));
      }
    }
    ctx.closePath();
    return true;
  }

  renderDarknessOverlay() {
    const s = this.scene;
    if (!s.darknessOverlay || !s.darknessCanvasTex) return;
    if (s.darknessAlpha <= 0.01) {
      s.darknessOverlay.setVisible(false);
      s.lightTintOverlay?.setVisible(false);
      return;
    }

    this.syncViewportSize();
    s.darknessOverlay.setVisible(true);
    s.lightTintOverlay?.setVisible(true);

    const ctx = s.darknessCanvasTex.getContext?.();
    if (!ctx) return;
    const tintCtx = s.lightTintCanvasTex?.getContext?.() || null;

    const cam = s.cameras?.main;
    const camW = cam?.width > 0 ? cam.width : VIEWPORT_CONFIG.width;
    const camH = cam?.height > 0 ? cam.height : VIEWPORT_CONFIG.height;
    const zoom = cam?.zoom || 1;
    const dispW = camW / zoom;
    const dispH = camH / zoom;
    s.darknessOverlay.setPosition?.(camW * 0.5, camH * 0.5);
    s.darknessOverlay.setDisplaySize(dispW, dispH);
    s.lightTintOverlay?.setPosition?.(camW * 0.5, camH * 0.5);
    s.lightTintOverlay?.setDisplaySize(dispW, dispH);

    const viewW = dispW;
    const viewH = dispH;
    const useWorldView =
      cam?.worldView &&
      cam.worldView.width > 0 &&
      Math.abs(cam.worldView.width - viewW) < 2 &&
      Math.abs(cam.worldView.height - viewH) < 2 &&
      !s.introActive;
    const viewX = useWorldView
      ? cam.worldView.x
      : (cam?.scrollX ?? 0) + camW * 0.5 - viewW * 0.5;
    const viewY = useWorldView
      ? cam.worldView.y
      : (cam?.scrollY ?? 0) + camH * 0.5 - viewH * 0.5;
    const viewCenterX = viewX + viewW * 0.5;
    const viewCenterY = viewY + viewH * 0.5;

    const W = s.darknessCanvasTex.width || this._maskW || FLASHLIGHT_MASK_W;
    const H = s.darknessCanvasTex.height || this._maskH || FLASHLIGHT_MASK_H;

    // Dirty-cache key: skips canvas clear/raycast/GPU re-upload on identical or
    // quantized-pulse idle frames while still updating dynamically during flashes.
    const pulseStep = Math.floor((s.lightPhaseSec || 0) * 20);
    const flickerStep = Math.round((s._flashlightFlickerDim ?? 1) * 20);
    const openChests = s.supplyChests?.length || 0;
    const bossKey = s.activeBoss?.active
      ? `${Math.round(s.activeBoss.x)}:${Math.round(s.activeBoss.y)}`
      : '0';
    const portalKey = s.activePortal
      ? `${Math.round(s.activePortal.x)}:${Math.round(s.activePortal.y)}`
      : '0';
    const renderKey = [
      W,
      H,
      Math.round(viewX * 2),
      Math.round(viewY * 2),
      Math.round(viewW),
      Math.round(viewH),
      Math.round((s.player?.x ?? 0) * 2),
      Math.round((s.player?.y ?? 0) * 2),
      Math.round((s.aimAngle || 0) * 67),
      Math.round(s.darknessAlpha * 100),
      s.flashlightOn ? 1 : 0,
      s.checkoutEncounter.stalker ? (this.aimedBeamActive ? 2 : 1) : 0,
      s.checkoutEncounter.checkoutPowered ? 1 : 0,
      s.reduceFlash ? 1 : 0,
      Math.round((s.eerieLevel || 0) * 100),
      pulseStep,
      flickerStep,
      s.flareFlashMs > 0 ? 1 : 0,
      portalKey,
      bossKey,
      openChests,
      s.loadedChunks?.size ?? 0,
      s.worldObstacles?.length ?? 0,
    ].join('|');

    if (s.lightFlashes.length === 0 && renderKey === this._lastRenderKey &&
        s._activeObstacles === this._lastDrawnObstacles) {
      return;
    }
    this._lastRenderKey = renderKey;
    this._lastDrawnObstacles = s._activeObstacles;
    const toSX = (wx) => ((wx - viewX) / viewW) * W;
    const toSY = (wy) => ((wy - viewY) / viewH) * H;
    const scaleFactor = W / viewW;
    const isLightVisible = (x, y, radius) =>
      x + radius > 0 && x - radius < W && y + radius > 0 && y - radius < H;
    const tintStrength = Math.min(1, s.darknessAlpha / 0.85);

    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, W, H);
    const eerie = s.eerieLevel || 0;
    const darkR = eerie >= 3 ? 16 : eerie >= 1 ? 11 : 4;
    const darkG = eerie >= 3 ? 12 : eerie >= 1 ? 12 : 6;
    const darkB = eerie >= 3 ? 7 : eerie >= 1 ? 7 : 16;
    ctx.fillStyle = `rgba(${darkR}, ${darkG}, ${darkB}, ${Math.max(0, Math.min(1, s.darknessAlpha))})`;
    ctx.fillRect(0, 0, W, H);

    if (tintCtx) {
      tintCtx.globalCompositeOperation = 'source-over';
      tintCtx.clearRect(0, 0, W, H);
    }

    ctx.globalCompositeOperation = 'destination-out';

    const px = s.player?.x ?? SPAWN_PLAZA_CENTER.x;
    const py = s.player?.y ?? SPAWN_PLAZA_CENTER.y;
    const psx = toSX(px);
    const psy = toSY(py);
    const obstacles = s._activeObstacles;

    // 1. Tight raycasted 360° personal visibility aura around player
    const auraWorldR = FLASHLIGHT_CONFIG.personalAuraRadius;
    const auraScreenR = auraWorldR * scaleFactor;
    const auraPoly = computeRaycastCircle(px, py, auraWorldR, obstacles, {
      revealDepthPx: 5,
      arcSteps: 28,
    });

    ctx.save();
    if (this.traceRaycastPoly(ctx, auraPoly, toSX, toSY, false)) {
      ctx.clip();
      const auraGrad = ctx.createRadialGradient(
        psx,
        psy,
        auraScreenR * 0.16,
        psx,
        psy,
        auraScreenR
      );
      auraGrad.addColorStop(0, 'rgba(0, 0, 0, 0.78)');
      auraGrad.addColorStop(0.5, 'rgba(0, 0, 0, 0.44)');
      auraGrad.addColorStop(0.84, 'rgba(0, 0, 0, 0.12)');
      auraGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = auraGrad;
      ctx.beginPath();
      ctx.arc(psx, psy, auraScreenR, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    if (tintCtx) {
      tintCtx.save();
      if (this.traceRaycastPoly(tintCtx, auraPoly, toSX, toSY, false)) {
        tintCtx.clip();
        const auraTint = tintCtx.createRadialGradient(psx, psy, 4, psx, psy, auraScreenR);
        auraTint.addColorStop(0, `rgba(255, 226, 180, ${0.07 * tintStrength})`);
        auraTint.addColorStop(0.6, `rgba(255, 200, 138, ${0.03 * tintStrength})`);
        auraTint.addColorStop(1, 'rgba(255, 200, 138, 0)');
        tintCtx.fillStyle = auraTint;
        tintCtx.beginPath();
        tintCtx.arc(psx, psy, auraScreenR, 0, Math.PI * 2);
        tintCtx.fill();
      }
      tintCtx.restore();
    }

    // 2. Focused Raycasted Directional Flashlight Cone
    if (s.checkoutEncounter.stalker) {
      this.renderCheckoutBeam(ctx, tintCtx, px, py, toSX, toSY, scaleFactor, tintStrength);
    } else if (s.flashlightOn) {
      const coneWorldReach = FLASHLIGHT_CONFIG.coneWorldReach;
      const coneScreenReach = coneWorldReach * scaleFactor;
      const aim = s.aimAngle;
      const halfCone = FLASHLIGHT_CONFIG.halfConeRad;
      const conePoly = computeRaycastCone(px, py, aim, halfCone, coneWorldReach, obstacles, {
        revealDepthPx: 7,
        arcSteps: 28,
      });

      const lampOx = toSX(px + Math.cos(aim) * FLASHLIGHT_CONFIG.lampOffsetPx);
      const lampOy = toSY(py + Math.sin(aim) * FLASHLIGHT_CONFIG.lampOffsetPx);

      ctx.save();
      const beamDim = s._flashlightFlickerDim || 1;
      if (this.traceRaycastPoly(ctx, conePoly, toSX, toSY, true)) {
        ctx.clip();
        for (const [halfRad, maxAlpha, reachMult] of [
          [halfCone, 0.54 * beamDim, 1.0],
          [0.36, 0.86 * beamDim, 0.96],
          [0.22, 0.96 * beamDim, 0.9],
        ]) {
          const r = coneScreenReach * reachMult;
          const grad = ctx.createRadialGradient(lampOx, lampOy, 6, lampOx, lampOy, r);
          grad.addColorStop(0, `rgba(0, 0, 0, ${maxAlpha})`);
          grad.addColorStop(0.45, `rgba(0, 0, 0, ${maxAlpha * 0.84})`);
          grad.addColorStop(0.8, `rgba(0, 0, 0, ${maxAlpha * 0.3})`);
          grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.moveTo(lampOx, lampOy);
          ctx.arc(lampOx, lampOy, r, aim - halfRad, aim + halfRad);
          ctx.closePath();
          ctx.fill();
        }
      }
      ctx.restore();

      if (tintCtx) {
        tintCtx.save();
        if (this.traceRaycastPoly(tintCtx, conePoly, toSX, toSY, true)) {
          tintCtx.clip();
          const beamTint = tintCtx.createRadialGradient(
            lampOx,
            lampOy,
            6,
            lampOx,
            lampOy,
            coneScreenReach
          );
          beamTint.addColorStop(0, `rgba(255, 232, 186, ${0.14 * tintStrength})`);
          beamTint.addColorStop(0.42, `rgba(255, 206, 140, ${0.07 * tintStrength})`);
          beamTint.addColorStop(0.8, `rgba(251, 191, 36, ${0.025 * tintStrength})`);
          beamTint.addColorStop(1, 'rgba(251, 191, 36, 0)');
          tintCtx.fillStyle = beamTint;
          tintCtx.beginPath();
          tintCtx.moveTo(lampOx, lampOy);
          tintCtx.arc(lampOx, lampOy, coneScreenReach, aim - halfCone, aim + halfCone);
          tintCtx.closePath();
          tintCtx.fill();
        }
        tintCtx.restore();
      }
    }

    if (s.checkoutEncounter.checkoutPowered) {
      const { x, y, radius } = s.checkoutEncounter.layout.light;
      const pool = computeRaycastCircle(x, y, radius, obstacles, { revealDepthPx: 0, arcSteps: 48 });
      if (this.traceRaycastPoly(ctx, pool, toSX, toSY, false)) {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.87)';
        ctx.fill();
      }
      if (tintCtx && this.traceRaycastPoly(tintCtx, pool, toSX, toSY, false)) {
        tintCtx.fillStyle = 'rgba(255, 219, 137, 0.18)';
        tintCtx.fill();
      }
    }

    // 3. Subtle Raycasted Emergency Exit & Aisle Accent Lights + Rack Lights
    const maxEmDist = Math.hypot(viewW, viewH) * 0.65;
    for (const entry of s.loadedChunks.values()) {
      for (const em of entry.emergencyLights || []) {
        if (
          Math.abs(em.x - viewCenterX) > maxEmDist ||
          Math.abs(em.y - viewCenterY) > maxEmDist
        ) {
          continue;
        }
        const esx = toSX(em.x);
        const esy = toSY(em.y);
        const esr = em.radius * scaleFactor;
        if (!isLightVisible(esx, esy, esr)) continue;
        const pulse = s.reduceFlash ? 0.8 : 0.8 + 0.2 * Math.sin(s.lightPhaseSec * 2.5 + em.phase);
        const emPoly = this.getFixedLightPolygon(em, obstacles, 5, 20);

        ctx.save();
        if (this.traceRaycastPoly(ctx, emPoly, toSX, toSY, false)) {
          ctx.clip();
          const emGrad = ctx.createRadialGradient(esx, esy, 3, esx, esy, esr);
          emGrad.addColorStop(0, `rgba(0, 0, 0, ${0.32 * pulse})`);
          emGrad.addColorStop(0.52, `rgba(0, 0, 0, ${0.13 * pulse})`);
          emGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
          ctx.fillStyle = emGrad;
          ctx.beginPath();
          ctx.arc(esx, esy, esr, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();

        if (tintCtx) {
          const [r, g, b] = em.rgb;
          tintCtx.save();
          if (this.traceRaycastPoly(tintCtx, emPoly, toSX, toSY, false)) {
            tintCtx.clip();
            const cGrad = tintCtx.createRadialGradient(esx, esy, 2, esx, esy, esr);
            cGrad.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${0.22 * pulse * tintStrength})`);
            cGrad.addColorStop(0.5, `rgba(${r}, ${g}, ${b}, ${0.09 * pulse * tintStrength})`);
            cGrad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
            tintCtx.fillStyle = cGrad;
            tintCtx.beginPath();
            tintCtx.arc(esx, esy, esr, 0, Math.PI * 2);
            tintCtx.fill();
          }
          tintCtx.restore();
        }
      }

      for (const rl of entry.rackLights || []) {
        if (
          Math.abs(rl.x - viewCenterX) > maxEmDist ||
          Math.abs(rl.y - viewCenterY) > maxEmDist
        ) {
          continue;
        }
        const rsx = toSX(rl.x);
        const rsy = toSY(rl.y);
        const rsr = rl.radius * scaleFactor;
        if (!isLightVisible(rsx, rsy, rsr)) continue;
        const wave = s.reduceFlash ? 0 : Math.sin(s.lightPhaseSec * (rl.erratic ? 7.4 : 2.1) + rl.phase);
        const unstableDrop =
          !s.reduceFlash && rl.erratic && (s.eerieLevel >= 1 || wave < -0.82) &&
          Math.sin(s.lightPhaseSec * 23 + rl.phase) > 0.72
            ? 0.35
            : 1;
        const flick = (0.78 + 0.22 * wave) * unstableDrop;

        const rGrad = ctx.createRadialGradient(rsx, rsy, 2, rsx, rsy, rsr);
        rGrad.addColorStop(0, `rgba(0, 0, 0, ${0.34 * flick})`);
        rGrad.addColorStop(0.55, `rgba(0, 0, 0, ${0.14 * flick})`);
        rGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = rGrad;
        ctx.beginPath();
        ctx.arc(rsx, rsy, rsr, 0, Math.PI * 2);
        ctx.fill();

        if (tintCtx) {
          const [baseR, baseG, baseB] = rl.rgb;
          const r = s.eerieLevel >= 2 ? Math.round(baseR * 0.75 + 58) : baseR;
          const g = s.eerieLevel >= 2 ? Math.round(baseG * 0.8 + 46) : baseG;
          const b = s.eerieLevel >= 2 ? Math.round(baseB * 0.45) : baseB;
          const rtGrad = tintCtx.createRadialGradient(rsx, rsy, 2, rsx, rsy, rsr);
          rtGrad.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${0.17 * flick * tintStrength})`);
          rtGrad.addColorStop(0.6, `rgba(${r}, ${g}, ${b}, ${0.06 * flick * tintStrength})`);
          rtGrad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
          tintCtx.fillStyle = rtGrad;
          tintCtx.beginPath();
          tintCtx.arc(rsx, rsy, rsr, 0, Math.PI * 2);
          tintCtx.fill();
        }
      }
    }

    // 3c. Warm Golden Supply Chest Glimmers
    for (const chest of s.supplyChests) {
      if (!chest.active) continue;
      if (
        Math.abs(chest.x - viewCenterX) > maxEmDist ||
        Math.abs(chest.y - viewCenterY) > maxEmDist
      ) {
        continue;
      }
      const pulse = 0.82 + 0.18 * Math.sin(s.lightPhaseSec * 4.2 + chest.phase);
      const csx = toSX(chest.x);
      const csy = toSY(chest.y);
      const csr = (chest.isJackpot ? 88 : 70) * scaleFactor;
      if (!isLightVisible(csx, csy, csr)) continue;
      const cGrad = ctx.createRadialGradient(csx, csy, 3, csx, csy, csr);
      cGrad.addColorStop(0, `rgba(0, 0, 0, ${0.58 * pulse})`);
      cGrad.addColorStop(0.55, `rgba(0, 0, 0, ${0.24 * pulse})`);
      cGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = cGrad;
      ctx.beginPath();
      ctx.arc(csx, csy, csr, 0, Math.PI * 2);
      ctx.fill();

      if (tintCtx) {
        const ctGrad = tintCtx.createRadialGradient(csx, csy, 2, csx, csy, csr);
        ctGrad.addColorStop(0, `rgba(250, 204, 21, ${0.28 * pulse * tintStrength})`);
        ctGrad.addColorStop(0.6, `rgba(245, 158, 11, ${0.1 * pulse * tintStrength})`);
        ctGrad.addColorStop(1, 'rgba(245, 158, 11, 0)');
        tintCtx.fillStyle = ctGrad;
        tintCtx.beginPath();
        tintCtx.arc(csx, csy, csr, 0, Math.PI * 2);
        tintCtx.fill();
      }
    }

    // 4. Raycasted Escalator Portal cyan beacon cutout
    if (s.activePortal) {
      const portalWorldR = 105;
      const prx = toSX(s.activePortal.x);
      const pry = toSY(s.activePortal.y);
      const prr = portalWorldR * scaleFactor;
      const portalPoly = computeRaycastCircle(
        s.activePortal.x,
        s.activePortal.y,
        portalWorldR,
        obstacles,
        { revealDepthPx: 5, arcSteps: 20 }
      );

      ctx.save();
      if (this.traceRaycastPoly(ctx, portalPoly, toSX, toSY, false)) {
        ctx.clip();
        const portalGrad = ctx.createRadialGradient(prx, pry, 8, prx, pry, prr);
        portalGrad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
        portalGrad.addColorStop(0.55, 'rgba(0, 0, 0, 0.3)');
        portalGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = portalGrad;
        ctx.beginPath();
        ctx.arc(prx, pry, prr, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      if (tintCtx) {
        tintCtx.save();
        if (this.traceRaycastPoly(tintCtx, portalPoly, toSX, toSY, false)) {
          tintCtx.clip();
          const pTint = tintCtx.createRadialGradient(prx, pry, 4, prx, pry, prr);
          pTint.addColorStop(0, `rgba(56, 189, 248, ${0.22 * tintStrength})`);
          pTint.addColorStop(1, 'rgba(56, 189, 248, 0)');
          tintCtx.fillStyle = pTint;
          tintCtx.beginPath();
          tintCtx.arc(prx, pry, prr, 0, Math.PI * 2);
          tintCtx.fill();
        }
        tintCtx.restore();
      }
    }

    // 5. Raycasted Mini-Boss eerie aura cutout
    if (s.activeBoss?.active && !s.activeBoss.isDead) {
      const bossWorldR = 78;
      const brx = toSX(s.activeBoss.x);
      const bry = toSY(s.activeBoss.y);
      const brr = bossWorldR * scaleFactor;
      const bossPoly = computeRaycastCircle(
        s.activeBoss.x,
        s.activeBoss.y,
        bossWorldR,
        obstacles,
        { revealDepthPx: 5, arcSteps: 18 }
      );

      ctx.save();
      if (this.traceRaycastPoly(ctx, bossPoly, toSX, toSY, false)) {
        ctx.clip();
        const bossGrad = ctx.createRadialGradient(brx, bry, 6, brx, bry, brr);
        bossGrad.addColorStop(0, 'rgba(0, 0, 0, 0.48)');
        bossGrad.addColorStop(0.55, 'rgba(0, 0, 0, 0.18)');
        bossGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = bossGrad;
        ctx.beginPath();
        ctx.arc(brx, bry, brr, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 6. Raycasted dynamic weapon/explosion/flare light flashes
    for (const flash of s.lightFlashes) {
      const fx = toSX(flash.x);
      const fy = toSY(flash.y);
      const fr = Math.max(12, flash.radius * scaleFactor);
      if (!isLightVisible(fx, fy, fr)) continue;
      const ratio = Math.max(0, flash.ttlMs / flash.maxTtlMs) * (s.reduceFlash ? 0.35 : 1);
      const flashPoly = this.getFixedLightPolygon(flash, obstacles, 6, 18);

      ctx.save();
      if (this.traceRaycastPoly(ctx, flashPoly, toSX, toSY, false)) {
        ctx.clip();
        const fGrad = ctx.createRadialGradient(fx, fy, 4, fx, fy, fr);
        fGrad.addColorStop(0, `rgba(0, 0, 0, ${0.68 * ratio})`);
        fGrad.addColorStop(0.55, `rgba(0, 0, 0, ${0.28 * ratio})`);
        fGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = fGrad;
        ctx.beginPath();
        ctx.arc(fx, fy, fr, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      if (tintCtx) {
        tintCtx.save();
        if (this.traceRaycastPoly(tintCtx, flashPoly, toSX, toSY, false)) {
          tintCtx.clip();
          const ftGrad = tintCtx.createRadialGradient(fx, fy, 4, fx, fy, fr);
          ftGrad.addColorStop(0, `rgba(253, 224, 71, ${0.2 * ratio * tintStrength})`);
          ftGrad.addColorStop(1, 'rgba(253, 224, 71, 0)');
          tintCtx.fillStyle = ftGrad;
          tintCtx.beginPath();
          tintCtx.arc(fx, fy, fr, 0, Math.PI * 2);
          tintCtx.fill();
        }
        tintCtx.restore();
      }
    }

    ctx.globalCompositeOperation = 'source-over';
    s.darknessCanvasTex.refresh?.();
    s.lightTintCanvasTex?.refresh?.();
  }

  renderEnemyEyeGlows() {
    const s = this.scene;
    if (!s.eyeGlowGraphics) return;
    s.eyeGlowGraphics.clear();
    if (s.darknessAlpha < 0.4) return;

    const px = s.player?.x ?? SPAWN_PLAZA_CENTER.x;
    const py = s.player?.y ?? SPAWN_PLAZA_CENTER.y;
    const intensity = Math.min(1, (s.darknessAlpha - 0.35) / 0.45);

    for (const enemy of s._getLivingEnemies()) {
      if (Math.hypot(enemy.x - px, enemy.y - py) > 720) continue;
      if (enemy.enemyType === 'weeping_mannequin' && enemy.isPetrified) continue;
      const color =
        enemy.enemyType === 'frozen_meal' || enemy.enemyType === 'frost_crawler'
          ? 0x38bdf8
          : enemy.enemyType === 'spoiled_soda'
            ? 0xef4444
            : enemy.enemyType === 'weeping_mannequin'
              ? 0xfef3c7
              : enemy.enemyType === 'grease_fiend'
                ? 0xf97316
                : enemy.enemyType === 'pallet_hauler'
                  ? 0xfacc15
                  : enemy.enemyType === 'wet_slinker'
                    ? 0x2dd4bf
                    : enemy.enemyType === 'receipt_wraith'
                      ? 0xfef08a
                      : 0xa3e635;
      const ang = Math.atan2(py - enemy.y, px - enemy.x);
      const fwd = enemy.enemyType === 'frozen_meal' || enemy.enemyType === 'pallet_hauler' ? 6 : 3.5;
      const spread = enemy.enemyType === 'frozen_meal' || enemy.enemyType === 'pallet_hauler' ? 6.5 : 3.8;
      const perpX = -Math.sin(ang) * spread;
      const perpY = Math.cos(ang) * spread;
      const cx = enemy.x + Math.cos(ang) * fwd;
      const cy = enemy.y + Math.sin(ang) * fwd - 2;

      s.eyeGlowGraphics.fillStyle(color, 0.36 * intensity);
      s.eyeGlowGraphics.fillCircle(cx + perpX, cy + perpY, 3.8);
      s.eyeGlowGraphics.fillCircle(cx - perpX, cy - perpY, 3.8);
      s.eyeGlowGraphics.fillStyle(color, 0.95 * intensity);
      s.eyeGlowGraphics.fillCircle(cx + perpX, cy + perpY, 1.7);
      s.eyeGlowGraphics.fillCircle(cx - perpX, cy - perpY, 1.7);
    }

    if (s.activeBoss?.active && !s.activeBoss.isDead) {
      const boss = s.activeBoss;
      const color =
        boss.bossId === 'boss_freezer_king'
          ? 0x38bdf8
          : boss.bossId === 'boss_soda_baron'
            ? 0xf472b6
            : 0xef4444;
      const ang = Math.atan2(py - boss.y, px - boss.x);
      const cx = boss.x + Math.cos(ang) * 10;
      const cy = boss.y + Math.sin(ang) * 10 - 6;
      const perpX = -Math.sin(ang) * 10;
      const perpY = Math.cos(ang) * 10;

      s.eyeGlowGraphics.fillStyle(color, 0.42 * intensity);
      s.eyeGlowGraphics.fillCircle(cx + perpX, cy + perpY, 6.2);
      s.eyeGlowGraphics.fillCircle(cx - perpX, cy - perpY, 6.2);
      s.eyeGlowGraphics.fillStyle(0xffffff, 0.95 * intensity);
      s.eyeGlowGraphics.fillCircle(cx + perpX, cy + perpY, 2.5);
      s.eyeGlowGraphics.fillCircle(cx - perpX, cy - perpY, 2.5);
    }
  }

  renderShadows() {
    const s = this.scene;
    if (!s.shadowGraphics) return;
    s.shadowGraphics.clear();

    if (s.player && s.player.visible) {
      s.shadowGraphics.fillStyle(0x0f172a, 0.24);
      s.shadowGraphics.fillEllipse(s.player.x, s.player.y + 10, 28, 13);
    }

    if (s.cartSprite && s.cartSprite.visible) {
      s.shadowGraphics.fillStyle(0x0f172a, 0.2);
      s.shadowGraphics.fillEllipse(s.cartSprite.x, s.cartSprite.y + 8, 28, 14);
    }

    for (const enemy of s._getLivingEnemies()) {
      const isLarge = enemy.enemyType === 'frozen_meal' || enemy.enemyType === 'pallet_hauler';
      const isMed = enemy.enemyType === 'spoiled_soda' || enemy.enemyType === 'weeping_mannequin' || enemy.enemyType === 'spill_spitter';
      const w = isLarge ? 46 : isMed ? 28 : 24;
      const h = isLarge ? 18 : isMed ? 12 : 10;
      const yOff = isLarge ? 16 : isMed ? 13 : 11;
      s.shadowGraphics.fillStyle(0x0f172a, 0.24);
      s.shadowGraphics.fillEllipse(enemy.x, enemy.y + yOff, w, h);
    }

    if (s.activeBoss?.active && !s.activeBoss.isDead) {
      s.shadowGraphics.fillStyle(0x0f172a, 0.3);
      s.shadowGraphics.fillEllipse(s.activeBoss.x, s.activeBoss.y + 34, 72, 26);
    }
  }
}
