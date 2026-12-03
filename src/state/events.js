export const EVENTS = {
  STATE_CHANGED: 'state:changed',
  START_NEW_RUN: 'run:start',
  INTRO_STARTED: 'intro:started',
  INTRO_BEAT: 'intro:beat',
  INTRO_COMPLETED: 'intro:completed',
  INTRO_SKIP_REQUESTED: 'intro:skip',
  START_WAVE: 'wave:start',
  SHOP_OPENED: 'shop:opened',
  DRAFT_OPENED: 'draft:opened',
  DRAFT_RESOLVED: 'draft:resolved',
  MANUAL_SPIN_REQUESTED: 'draft:manual_spin',
  FLOOR_CHANGED: 'floor:changed',
  FLOOR_ROUTE_OFFERED: 'floor:route_offered',
  FLOOR_ROUTE_CHOSEN: 'floor:route_chosen',
  WORLD_INTERACTION_CHANGED: 'world:interaction_changed',
  WORLD_INTERACTION_REQUESTED: 'world:interaction_requested',
  ACCESSIBILITY_CHANGED: 'settings:accessibility_changed',
  PORTAL_SPAWNED: 'portal:spawned',
  BOSS_SPAWNED: 'boss:spawned',
  BOSS_UPDATED: 'boss:updated',
  BOSS_DEFEATED: 'boss:defeated',
  LAYOUT_GENERATED: 'layout:generated',
  ENEMY_DEFEATED: 'enemy:defeated',
  PLAYER_DAMAGED: 'player:damaged',
  WAVE_TICK: 'wave:tick',
  WAVE_CLEARED: 'wave:cleared',
  RUN_ENDED: 'run:ended',
  RUN_PAUSED: 'run:paused',
  RUN_RESUMED: 'run:resumed',
  RESET_TO_TITLE: 'run:reset',
  PLAYER_STATS_UPDATED: 'player:stats_updated',
  META_UPDATED: 'meta:updated',
  ALERT_TOAST: 'hud:toast',
  RADAR_UPDATE: 'hud:radar_update',
  TIME_DISTORTION: 'world:time_distortion',
  EERIE_UPDATED: 'world:eerie_updated',
  CHEST_OPENED: 'world:chest_opened',
  DASH_FLARE_REQUESTED: 'player:dash_flare_request',
  DASH_FLARE_TRIGGERED: 'player:dash_flare_triggered',
  COMBO_UPDATED: 'combat:combo_updated',
  FEVER_TRIGGERED: 'combat:fever_triggered',
  PICKUP_COLLECTED: 'world:pickup_collected',
  WEAPON_EVOLVED: 'weapon:evolved',
  VIRTUAL_INPUT: 'input:virtual',
  SFX_TOGGLE: 'audio:toggle',
  BGM_TOGGLE: 'audio:bgm_toggle',
  SFX_VOLUME_CHANGED: 'audio:sfx_volume',
  BGM_VOLUME_CHANGED: 'audio:bgm_volume',
  UI_SFX: 'audio:ui',
};

/**
 * Lightweight in-memory publish/subscribe bus coordinating Phaser and UI overlays.
 */
export class EventBus {
  constructor() {
    this.listeners = new Map();
  }

  on(event, fn) {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set());
    }
    this.listeners.get(event).add(fn);
    return () => this.off(event, fn);
  }

  off(event, fn) {
    const set = this.listeners.get(event);
    if (set) {
      set.delete(fn);
      if (set.size === 0) {
        this.listeners.delete(event);
      }
    }
  }

  emit(event, payload) {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const fn of [...set]) {
      fn(payload);
    }
  }
}
