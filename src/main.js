import './ui/styles.css';
import { createGameDataService } from './data/dataService.js';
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
import { canHandleShortcut, mountGamepadNavigation, mountUiNavigation } from './ui/shared/uiNavigation.js';

const gameContainer = document.getElementById('game-container');
const hudRoot = document.getElementById('hud-root');
const overlayRoot = document.getElementById('overlay-root');
const debugSidebarRoot = document.getElementById('debug-sidebar-root');
const hubRoot = document.getElementById('hub-root');
const adminRoot = document.getElementById('admin-root');
const gameShell = document.getElementById('game-shell');

// Keep the menus in the game shell, aligned with Phaser's visible canvas.
function syncShellBounds() {
  const canvas = gameContainer?.querySelector('canvas');
  const frame = gameShell?.getBoundingClientRect();
  const content = canvas?.getBoundingClientRect() || frame;
  if (!frame || !content) return;
  const frameLeft = frame.left + gameShell.clientLeft;
  const frameTop = frame.top + gameShell.clientTop;
  const left = Math.max(frameLeft, content.left);
  const top = Math.max(frameTop, content.top);
  const right = Math.min(frameLeft + gameShell.clientWidth, content.right);
  const bottom = Math.min(frameTop + gameShell.clientHeight, content.bottom);
  for (const root of [hubRoot, adminRoot]) {
    if (!root) continue;
    Object.assign(root.style, {
      left: `${left - frameLeft}px`, top: `${top - frameTop}px`,
      width: `${Math.max(0, right - left)}px`, height: `${Math.max(0, bottom - top)}px`,
    });
  }
}

const bus = new EventBus();
const runState = new RunState(bus);
const dataService = createGameDataService();
dataService.attachRunState(runState, bus);

const gameHandle = createGame({
  parent: gameContainer,
  bus,
  runState,
});

const scheduleScaleRefresh = () => {
  gameHandle.game?.scale?.refresh?.();
  requestAnimationFrame(syncShellBounds);
};
if (typeof ResizeObserver === 'function' && gameContainer) {
  const ro = new ResizeObserver(scheduleScaleRefresh);
  ro.observe(gameContainer);
}
if (typeof ResizeObserver === 'function') {
  const frameObserver = new ResizeObserver(syncShellBounds);
  if (gameShell) frameObserver.observe(gameShell);
  const observeCanvas = () => {
    const canvas = gameContainer?.querySelector('canvas');
    if (canvas) frameObserver.observe(canvas);
    syncShellBounds();
  };
  new MutationObserver(observeCanvas).observe(gameContainer, { childList: true });
  observeCanvas();
}
window.addEventListener('resize', syncShellBounds);
document.addEventListener('fullscreenchange', scheduleScaleRefresh);
if (typeof window !== 'undefined' && window.visualViewport) {
  window.visualViewport.addEventListener('resize', scheduleScaleRefresh);
}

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

let playerHubShell = null;
let adminTerminalShell = null;
let playerHubPromise = null;
let adminTerminalPromise = null;
const openFullscreenShells = new Set();

function syncCanvasSleepState() {
  const shouldSleep = openFullscreenShells.size > 0;
  const scene = gameHandle.getScene();
  scene?.input?.keyboard?.resetKeys?.();
  scene?.setVirtualInput?.({ moveX: 0, moveY: 0 });
  scene?.setGamepadAim?.(0, 0);
  if (shouldSleep) {
    syncShellBounds();
    gameHandle.game?.loop?.sleep?.();
  } else {
    gameHandle.game?.loop?.wake?.(true);
  }
}

bus.on('ui:fullscreen_shell_changed', ({ shell, open } = {}) => {
  if (!shell) return;
  if (open) {
    openFullscreenShells.add(shell);
  } else {
    openFullscreenShells.delete(shell);
  }
  syncCanvasSleepState();
});

function ensurePlayerHub() {
  if (playerHubShell) return Promise.resolve(playerHubShell);
  if (!hubRoot) return Promise.resolve(null);
  if (!playerHubPromise) {
    playerHubPromise = import('./ui/hub/PlayerHubShell.js').then(({ PlayerHubShell }) => {
      if (!playerHubShell) {
        playerHubShell = new PlayerHubShell({ root: hubRoot, dataService, bus, runState });
        uiComponents.push(playerHubShell);
        if (window.__MIDNIGHT_MARKDOWN__) {
          window.__MIDNIGHT_MARKDOWN__.playerHubShell = playerHubShell;
        }
      }
      return playerHubShell;
    });
  }
  return playerHubPromise;
}

function ensureAdminTerminal() {
  if (adminTerminalShell) return Promise.resolve(adminTerminalShell);
  if (!adminRoot) return Promise.resolve(null);
  if (!adminTerminalPromise) {
    adminTerminalPromise = import('./ui/admin/AdminTerminalShell.js').then(({ AdminTerminalShell }) => {
      if (!adminTerminalShell) {
        adminTerminalShell = new AdminTerminalShell({ root: adminRoot, dataService, bus, runState });
        uiComponents.push(adminTerminalShell);
        if (window.__MIDNIGHT_MARKDOWN__) {
          window.__MIDNIGHT_MARKDOWN__.adminTerminalShell = adminTerminalShell;
        }
      }
      return adminTerminalShell;
    });
  }
  return adminTerminalPromise;
}

bus.on('ui:open_hub', async (payload) => {
  if (playerHubShell) return;
  const shell = await ensurePlayerHub();
  if (!shell) return;
  if (typeof payload === 'string') {
    shell.open(payload, {});
  } else {
    shell.open(payload?.screen || 'profile', payload?.params || {});
  }
});

bus.on('ui:open_admin', async (payload) => {
  if (adminTerminalShell) return;
  const shell = await ensureAdminTerminal();
  if (!shell) return;
  if (typeof payload === 'string') {
    shell.open(payload, {});
  } else {
    shell.open(payload?.module || 'overview', payload?.params || {});
  }
});

// Global hotkey Ctrl+Shift+A / Alt+Shift+A opens Store #13 Management Terminal
if (typeof window !== 'undefined') {
  window.addEventListener('keydown', (event) => {
    if (!canHandleShortcut(event) || event.target?.closest?.('[data-testid="confirm-modal"], [data-testid="audio-prompt-modal"]')) return;
    if ((event.ctrlKey || event.altKey) && event.shiftKey && event.key.toLowerCase() === 'a') {
      event.preventDefault();
      if (adminTerminalShell?._isOpen) {
        adminTerminalShell.close();
      } else {
        playerHubShell?.close?.();
        ensureAdminTerminal().then((shell) => shell?.open('overview'));
      }
    }
  });

  // URL deep links: ?admin=1 / #admin or #hub/<screen>
  const search = window.location?.search || '';
  const hash = window.location?.hash || '';
  if (/(?:[?&])admin=(?:1|true)/i.test(search) || hash.startsWith('#admin')) {
    const mod = hash.split('/')[1] || 'overview';
    ensureAdminTerminal().then((shell) => shell?.open(mod));
  } else if (hash.startsWith('#hub')) {
    const scr = hash.split('/')[1] || 'profile';
    ensurePlayerHub().then((shell) => shell?.open(scr));
  }
}

// Unlock Web Audio (BGM + SFX) cleanly on first user interaction anywhere in the app
const handleFirstGestureAudioUnlock = () => {
  gameHandle.getScene()?.unlockAudio?.();
};
window.addEventListener('pointerdown', handleFirstGestureAudioUnlock, { passive: true, once: true });
window.addEventListener('keydown', handleFirstGestureAudioUnlock, { passive: true, once: true });

const navigation = mountUiNavigation({
  runState, bus, gameContainer, hudRoot, overlayRoot,
  debugRoot: debugSidebarRoot, hubRoot, adminRoot,
});
mountGamepadNavigation({ navigation, runState, bus, getScene: () => gameHandle.getScene() });
function syncAccessibility(state) {
  document.documentElement.classList.toggle('reduce-motion', Boolean(state.reduceMotion));
  document.documentElement.classList.toggle('reduce-flash', Boolean(state.reduceFlash));
}
bus.on(EVENTS.STATE_CHANGED, syncAccessibility);
syncAccessibility(runState.getSnapshot());

// Expose runtime handles for inspection and debugging
window.__MIDNIGHT_MARKDOWN__ = {
  bus,
  runState,
  dataService,
  playerHubShell,
  adminTerminalShell,
  openHub: async (screen = 'profile', params = {}) => {
    adminTerminalShell?.close?.();
    const shell = await ensurePlayerHub();
    shell?.open(screen, params);
    return shell;
  },
  openAdmin: async (mod = 'overview', params = {}) => {
    playerHubShell?.close?.();
    const shell = await ensureAdminTerminal();
    shell?.open(mod, params);
    return shell;
  },
  uiComponents,
  isCanvasSleeping: () => Boolean(gameHandle.game?.loop?.started && !gameHandle.game?.loop?.running),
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
