import { EVENTS } from '../../state/events.js';

const FOCUSABLE = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';
const EDITABLE = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])';

export function isEditable(target) {
  return Boolean(target?.closest?.(EDITABLE));
}

export function canHandleShortcut(event, owner) {
  if (event.defaultPrevented || event.repeat || (event.key !== 'Escape' && isEditable(event.target))) return false;
  if (!owner) return true;
  if (owner.closest?.('[inert]')) return false;
  return !(event.target?.closest?.('#hub-root.is-open, #admin-root.is-open') &&
    !owner?.contains?.(event.target));
}

function controls(scope) {
  return [...(scope?.querySelectorAll(FOCUSABLE) || [])].filter((node) =>
    !node.disabled && node.tabIndex >= 0 && !node.closest('[hidden], [inert]') &&
    node.getClientRects().length > 0 && getComputedStyle(node).visibility === 'visible');
}

function focus(node) {
  node?.focus({ preventScroll: true });
}

function deactivate(node, value) {
  if (node && node.inert !== value) node.inert = value;
}

/**
 * Gives each screen one active DOM focus scope. The DOM components still own their actions,
 * while the phase and shell state determine which components can receive input.
 */
export function mountUiNavigation({ runState, bus, gameContainer, hudRoot, overlayRoot, debugRoot, hubRoot, adminRoot }) {
  let scope = null;
  let scopeName = '';
  let pending = false;
  let inertBranches = [];
  const focusedByScreen = new Map();

  const getScreen = () => {
    const shell = [adminRoot, hubRoot].find((node) => node?.classList.contains('is-open'));
    if (shell) return { root: shell, base: shell.querySelector('.is-open') || shell, name: shell.id };
    const phase = runState.phase;
    const overlay = overlayRoot.querySelector('[data-screen]');
    return { root: null, base: overlay, name: overlay?.dataset.screen || phase };
  };
  const remembered = (node, entry) => {
    if (!entry) return null;
    const available = controls(node);
    if (available.includes(entry.node)) return entry.node;
    return available.find((control) =>
      (entry.testId && control.dataset.testid === entry.testId) ||
      (entry.action && control.dataset.action === entry.action) ||
      (entry.hubTab && control.dataset.hubTab === entry.hubTab) ||
      (entry.adminModule && control.dataset.admModule === entry.adminModule));
  };
  const remember = (node) => {
    if (!scope?.contains(node)) return;
    focusedByScreen.set(scopeName, {
      node,
      testId: node.dataset.testid,
      action: node.dataset.action,
      hubTab: node.dataset.hubTab,
      adminModule: node.dataset.admModule,
    });
  };

  function sync() {
    pending = false;
    const { root, base, name } = getScreen();
    const nested = Array.from(base?.querySelectorAll('[aria-modal="true"]') || []).at(-1);
    const nextScope = nested || base;
    const nextName = nested ? `${name}:dialog` : name;
    const oldName = scopeName;
    const phaseChanged = scope !== nextScope || oldName !== nextName;

    deactivate(hubRoot, Boolean(root && root !== hubRoot));
    deactivate(adminRoot, Boolean(root && root !== adminRoot));
    deactivate(overlayRoot, Boolean(root));
    deactivate(hudRoot, Boolean(nextScope));
    deactivate(gameContainer, Boolean(nextScope));
    deactivate(debugRoot, Boolean(nextScope));

    const nextInert = [];
    if (nested) {
      let branch = nested;
      while (branch.parentElement && branch !== base) {
        nextInert.push(...[...branch.parentElement.children].filter((node) =>
          node !== branch && !node.matches('[data-adm-action="close-drawer"][aria-hidden="true"]')));
        branch = branch.parentElement;
      }
    }
    for (const branch of inertBranches) {
      if (!nextInert.includes(branch)) deactivate(branch, false);
    }
    for (const branch of nextInert) deactivate(branch, true);
    inertBranches = nextInert;

    scope = nextScope;
    scopeName = nextName;
    const active = document.activeElement;
    if (scope && (oldName !== nextName || !scope.contains(active) || active?.disabled)) {
      const preferred = scope.querySelector('[data-initial-focus]');
      const entry = oldName === 'intro' || oldName === 'combat' || oldName === 'end' || oldName === 'title:dialog'
        ? null : focusedByScreen.get(scopeName);
      focus(remembered(scope, entry) || (preferred && controls(scope).includes(preferred) ? preferred : null)
        || controls(scope)[0]);
    } else if (!scope && (phaseChanged || active === document.body)) {
      const canvas = gameContainer.querySelector('canvas');
      if (canvas) {
        canvas.tabIndex = 0;
        canvas.setAttribute('aria-label', 'Midnight Markdown playfield');
        focus(canvas);
      }
    }
  }

  function scheduleSync() {
    if (pending) return;
    pending = true;
    queueMicrotask(sync);
  }

  function onKey(event) {
    if (!scope || event.key !== 'Tab' || event.defaultPrevented) return;
    const available = controls(scope);
    if (!available.length) return;
    const current = available.indexOf(document.activeElement);
    const boundary = event.shiftKey ? 0 : available.length - 1;
    if (current !== boundary && current !== -1) return;
    event.preventDefault();
    focus(event.shiftKey ? available.at(-1) : available[0]);
  }

  function onFocus(event) {
    if (scope?.contains(event.target)) remember(event.target);
  }

  const observer = new MutationObserver(scheduleSync);
  // Observe structural changes to overlays and attribute changes at the shell roots. HUD
  // counters update independently and do not schedule focus work.
  for (const root of [overlayRoot, hubRoot, adminRoot].filter(Boolean)) {
    observer.observe(root, { attributes: true, attributeFilter: ['class'], childList: true, subtree: true });
  }
  observer.observe(gameContainer, { childList: true });
  bus.on(EVENTS.STATE_CHANGED, scheduleSync);
  bus.on('ui:fullscreen_shell_changed', scheduleSync);
  window.addEventListener('keydown', onKey, true);
  document.addEventListener('focusin', onFocus);
  sync();

  return {
    get scope() { return scope; },
    moveFocus(direction) {
      const available = controls(scope);
      if (!available.length) return;
      const current = available.indexOf(document.activeElement);
      const next = current < 0 ? (direction > 0 ? 0 : available.length - 1)
        : (current + direction + available.length) % available.length;
      focus(available[next]);
      available[next].scrollIntoView({ block: 'nearest' });
    },
  };
}

const stickAxis = (value) => Math.abs(value) >= 0.24 ? value : 0;

export function mountGamepadNavigation({ navigation, runState, bus, getScene }) {
  if (!navigator.getGamepads) return;
  let previousButtons = [];
  let previousMove = [0, 0];
  let previousDirection = 0;
  let hadGamepadAim = false;
  let nextRepeat = 0;

  function sendMovement(x, y) {
    if (x === previousMove[0] && y === previousMove[1]) return;
    previousMove = [x, y];
    bus.emit(EVENTS.VIRTUAL_INPUT, { moveX: x, moveY: y });
  }

  function clearAim() {
    if (!hadGamepadAim) return;
    hadGamepadAim = false;
    getScene()?.setGamepadAim?.(0, 0);
  }

  function frame(time) {
    requestAnimationFrame(frame);
    const pad = Array.from(navigator.getGamepads()).find((entry) => entry?.mapping === 'standard');
    if (!pad || document.hidden) {
      sendMovement(0, 0);
      clearAim();
      previousButtons = [];
      return;
    }
    const buttons = pad.buttons.map((button) => button.pressed);
    const pressed = (index) => buttons[index] && !previousButtons[index];
    const [leftX, leftY, rightX, rightY] = pad.axes.map(stickAxis);
    const active = buttons.some(Boolean) || [leftX, leftY, rightX, rightY].some(Boolean);
    if (active) document.documentElement.dataset.uiInput = 'gamepad';

    if (navigation.scope) {
      sendMovement(0, 0);
      clearAim();
      const activeControl = document.activeElement;
      const adjustable = activeControl?.matches('select, input[type="range"]');
      const horizontal = buttons[14] || leftX < -0.4 ? -1 : buttons[15] || leftX > 0.4 ? 1 : 0;
      const vertical = buttons[12] || leftY < -0.4 ? -1 : buttons[13] || leftY > 0.4 ? 1 : 0;
      const direction = vertical || horizontal;
      if (direction && (direction !== previousDirection || time >= nextRepeat)) {
        if (adjustable && !vertical) {
          if (activeControl.matches('input')) {
            if (direction > 0) activeControl.stepUp();
            else activeControl.stepDown();
          } else {
            activeControl.selectedIndex = Math.max(0,
              Math.min(activeControl.options.length - 1, activeControl.selectedIndex + direction));
          }
          activeControl.dispatchEvent(new Event('input', { bubbles: true }));
        } else {
          navigation.moveFocus(direction);
        }
        nextRepeat = time + (direction === previousDirection ? 130 : 300);
      }
      if (pressed(0) && !adjustable) activeControl?.click();
      if (pressed(1) || pressed(9)) sendEscape();
      previousDirection = direction;
    } else if (runState.phase === 'combat') {
      sendMovement(leftX || 0, leftY || 0);
      if (rightX || rightY) {
        hadGamepadAim = true;
        getScene()?.setGamepadAim?.(rightX || 0, rightY || 0);
      } else {
        clearAim();
      }
      if (pressed(0) || pressed(5)) bus.emit(EVENTS.DASH_FLARE_REQUESTED);
      if (pressed(2)) runState.useWorldInteraction();
      if (pressed(14)) document.querySelector('[data-floor-route]')?.click();
      if (pressed(15)) document.querySelectorAll('[data-floor-route]')[1]?.click();
      if (pressed(3)) document.querySelector('.hud-radar-toggle')?.click();
      if (pressed(4)) bus.emit(EVENTS.MANUAL_SPIN_REQUESTED);
      if (pressed(9)) runState.pauseRun();
    } else {
      sendMovement(0, 0);
      clearAim();
      if (runState.phase === 'intro' && pressed(0)) runState.skipIntro();
      if (runState.phase === 'intro' && pressed(9)) runState.pauseRun();
    }
    previousButtons = buttons;
  }

  function sendEscape() {
    (document.activeElement || window).dispatchEvent(new KeyboardEvent('keydown', {
      key: 'Escape', bubbles: true, cancelable: true,
    }));
  }

  window.addEventListener('pointerdown', (event) => {
    document.documentElement.dataset.uiInput = event.pointerType === 'touch' ? 'touch' : 'keyboard';
  }, { passive: true });
  window.addEventListener('keydown', (event) => {
    if (event.isTrusted) document.documentElement.dataset.uiInput = 'keyboard';
  }, { passive: true });
  requestAnimationFrame(frame);
}
