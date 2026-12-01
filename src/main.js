import './ui/styles.css';
import { createGame } from './game/createGame.js';
import { EVENTS, EventBus } from './state/events.js';
import { RunState } from './state/runState.js';
import { DebugSidebar } from './ui/DebugSidebar.js';
import { EndScreen } from './ui/EndScreen.js';
import { HudOverlay } from './ui/HudOverlay.js';
import { PauseOverlay } from './ui/PauseOverlay.js';
import { SlotDraftOverlay } from './ui/SlotDraftOverlay.js';
import { TitleScreen } from './ui/TitleScreen.js';
import { TouchControls } from './ui/TouchControls.js';

const gameContainer = document.getElementById('game-container');
const hudRoot = document.getElementById('hud-root');
const overlayRoot = document.getElementById('overlay-root');
const debugSidebarRoot = document.getElementById('debug-sidebar-root');

const bus = new EventBus();
const runState = new RunState(bus);

const gameHandle = createGame({
  parent: gameContainer,
  bus,
  runState,
});

const uiComponents = [
  new HudOverlay({ root: hudRoot, runState, bus }),
  new TouchControls({ root: hudRoot, runState, bus }),
  new TitleScreen({ root: overlayRoot, runState, bus }),
  new SlotDraftOverlay({ root: overlayRoot, runState, bus }),
  new PauseOverlay({ root: overlayRoot, runState, bus }),
  new EndScreen({ root: overlayRoot, runState, bus }),
];

if (debugSidebarRoot) {
  uiComponents.push(
    new DebugSidebar({
      root: debugSidebarRoot,
      runState,
      bus,
      getScene: () => gameHandle.getScene(),
    })
  );
}

function focusGameCanvas() {
  if (document.activeElement instanceof HTMLElement) {
    document.activeElement.blur();
  }
  const canvas = gameContainer?.querySelector('canvas');
  if (canvas) {
    if (!canvas.hasAttribute('tabindex')) {
      canvas.setAttribute('tabindex', '0');
    }
    canvas.focus({ preventScroll: true });
  }
}

// Unlock Web Audio (BGM + SFX) cleanly on first user interaction anywhere in the app
const handleFirstGestureAudioUnlock = () => {
  gameHandle.getScene()?.unlockAudio?.();
};
window.addEventListener('pointerdown', handleFirstGestureAudioUnlock, { passive: true, once: true });
window.addEventListener('keydown', handleFirstGestureAudioUnlock, { passive: true, once: true });

// Return keyboard focus to the Phaser canvas when combat begins or resumes after intro/draft/pause
bus.on(EVENTS.START_NEW_RUN, focusGameCanvas);
bus.on(EVENTS.INTRO_COMPLETED, focusGameCanvas);
bus.on(EVENTS.START_WAVE, focusGameCanvas);
bus.on(EVENTS.DRAFT_RESOLVED, focusGameCanvas);
bus.on(EVENTS.RUN_RESUMED, (payload) => {
  if (payload?.toPhase === 'combat' || payload?.toPhase === 'intro') {
    focusGameCanvas();
  }
});

// Expose runtime handles for inspection and debugging
window.__MIDNIGHT_MARKDOWN__ = {
  bus,
  runState,
  uiComponents,
  getState: () => runState.getSnapshot(),
  getArena: () => gameHandle.getScene()?.getDebugSnapshot() ?? null,
  debugSkipIntro: () => runState.skipIntro(),
  debugAdvanceCombatTime: (seconds) =>
    gameHandle.getScene()?.debugAdvanceCombatTime(seconds),
  debugAdvanceWaveTime: (seconds) =>
    gameHandle.getScene()?.debugAdvanceCombatTime(seconds),
  debugSpawnEnemy: (type, x, y) =>
    gameHandle.getScene()?.debugSpawnEnemy(type, x, y),
  debugSpawnBoss: (bossId) =>
    gameHandle.getScene()?.debugSpawnBoss(bossId),
  debugDamageBoss: (amount) =>
    gameHandle.getScene()?.debugDamageBoss(amount),
  debugSpawnPortal: (targetFloorId) =>
    gameHandle.getScene()?.debugSpawnPortal(targetFloorId),
  debugEnterPortal: () =>
    gameHandle.getScene()?.debugEnterPortal(),
  debugTriggerDraft: (source) =>
    runState.triggerDebugDraft(source),
  debugDamagePlayer: (amount) =>
    gameHandle.getScene()?.debugDamagePlayer(amount),
  debugSpawnChest: (isJackpot) =>
    gameHandle.getScene()?.debugSpawnChest(isJackpot),
  debugTriggerTimeDistortion: () =>
    gameHandle.getScene()?.debugTriggerTimeDistortion(),
  debugSetEerieLevel: (level) =>
    gameHandle.getScene()?.debugSetEerieLevel(level),
  triggerDashFlare: () =>
    gameHandle.getScene()?.triggerDashFlare?.(),
  setVirtualInput: (input) =>
    gameHandle.getScene()?.setVirtualInput?.(input),
  toggleTouchControls: (forceState) =>
    bus.emit('ui:touch_preview_toggle', forceState),
};
