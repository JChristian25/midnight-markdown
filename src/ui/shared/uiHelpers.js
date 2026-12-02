/**
 * Shared HTML formatting, state feedback blocks (loading / empty / error),
 * pagination controls, custom specimen SVG plates, confirmation dialogs, and toasts.
 */

export function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function formatDuration(seconds = 0) {
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export function formatNumber(num = 0) {
  const n = Number(num) || 0;
  return n.toLocaleString('en-US');
}

export function formatDate(isoStr) {
  if (!isoStr) return '—';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-US', {
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export function formatShortDate(isoStr) {
  if (!isoStr) return '—';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-US', { month: 'short', day: '2-digit' });
}

export function formatCountdown(targetIso) {
  const ms = Math.max(0, Date.parse(targetIso || '') - Date.now());
  const totalSec = Math.floor(ms / 1000);
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  return `${String(hrs).padStart(2, '0')}H : ${String(mins).padStart(2, '0')}M : ${String(secs).padStart(2, '0')}S`;
}

export function shouldShowLoadingSpinner(dataService, scope = 'global') {
  if (!dataService) return false;
  if (dataService.getSimulatedState?.(scope) === 'loading') return true;
  return Number(dataService.latencyMs || 0) > 0;
}

export function renderLoadingBlock(label = 'READING STORE TELEMETRY...') {
  return `
    <div class="mm-state-box mm-state-box--loading" role="status" aria-live="polite" data-testid="state-loading">
      <div class="mm-state-spinner" aria-hidden="true"></div>
      <div class="mm-state-copy">
        <span class="mm-state-kicker">PUREGOLD #13 // POS BUS</span>
        <strong class="mm-state-title">${escapeHtml(label)}</strong>
        <div class="mm-skeleton-bars" aria-hidden="true">
          <span></span><span></span><span></span>
        </div>
      </div>
    </div>
  `;
}

export function renderEmptyBlock({
  title = 'NO RECORDS FOUND',
  subtitle = 'Adjust your filters or complete a midnight shift to populate this ledger.',
  actionLabel = 'Reset Filters',
  actionAttr = 'data-action="reset-filters"',
} = {}) {
  return `
    <div class="mm-state-box mm-state-box--empty" data-testid="state-empty">
      <div class="mm-state-stamp">EMPTY TAPE</div>
      <h3 class="mm-state-title">${escapeHtml(title)}</h3>
      <p class="mm-state-sub">${escapeHtml(subtitle)}</p>
      ${
        actionLabel
          ? `<button type="button" class="mm-state-btn" ${actionAttr}>${escapeHtml(actionLabel)}</button>`
          : ''
      }
    </div>
  `;
}

export function renderErrorBlock({
  title = 'TELEMETRY LINK INTERRUPTED',
  message = 'Simulated 503 POS timeout. Retry to re-establish local store snapshot.',
  retryLabel = 'Retry Connection',
  retryAttr = 'data-action="retry-load"',
} = {}) {
  return `
    <div class="mm-state-box mm-state-box--error" role="alert" data-testid="state-error">
      <div class="mm-state-stamp mm-state-stamp--err">ERR 503</div>
      <h3 class="mm-state-title">${escapeHtml(title)}</h3>
      <p class="mm-state-sub">${escapeHtml(message)}</p>
      ${
        retryLabel
          ? `<button type="button" class="mm-state-btn mm-state-btn--danger" ${retryAttr}>${escapeHtml(retryLabel)}</button>`
          : ''
      }
    </div>
  `;
}

export function renderPagination({ page = 1, totalPages = 1, total = 0, pageSize = 8 } = {}) {
  const start = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const end = Math.min(total, page * pageSize);
  return `
    <div class="mm-pagination" data-testid="pagination-controls">
      <span class="mm-page-info">SHOWING ${start}–${end} OF ${formatNumber(total)}</span>
      <div class="mm-page-btns">
        <button type="button" class="mm-page-btn" data-page="${Math.max(1, page - 1)}" ${page <= 1 ? 'disabled' : ''}>‹ PREV</button>
        <span class="mm-page-num">PAGE ${page} / ${totalPages}</span>
        <button type="button" class="mm-page-btn" data-page="${Math.min(totalPages, page + 1)}" ${page >= totalPages ? 'disabled' : ''}>NEXT ›</button>
      </div>
    </div>
  `;
}

/**
 * Renders either the real PNG sprite asset for entities that have one,
 * or an atmospheric ink specimen illustration SVG for procedural floor anomalies.
 */
export function renderSpecimenArtwork(enemy, sizeClass = '') {
  if (!enemy) return '';
  if (enemy.spriteUrl) {
    return `<img class="mm-specimen-img ${sizeClass}" src="${escapeHtml(enemy.spriteUrl)}" alt="${escapeHtml(enemy.name)}" />`;
  }

  const silhouettes = {
    weeping_mannequin: `
      <svg viewBox="0 0 96 96" class="mm-specimen-svg ${sizeClass}" aria-hidden="true">
        <ellipse cx="48" cy="24" rx="14" ry="17" fill="#eae4d2" stroke="#09090b" stroke-width="2.5"/>
        <circle cx="42" cy="22" r="2.5" fill="#dc2626"/>
        <circle cx="54" cy="22" r="2.5" fill="#dc2626"/>
        <path d="M30 46 Q48 39 66 46 L72 78 L58 80 L55 58 L41 58 L38 80 L24 78 Z" fill="#d6ceb8" stroke="#09090b" stroke-width="2.5"/>
        <path d="M40 31 L43 38 M56 31 L53 38" stroke="#dc2626" stroke-width="2"/>
      </svg>`,
    spill_spitter: `
      <svg viewBox="0 0 96 96" class="mm-specimen-svg ${sizeClass}" aria-hidden="true">
        <rect x="28" y="22" width="40" height="54" rx="8" fill="#15803d" stroke="#09090b" stroke-width="2.5"/>
        <rect x="38" y="12" width="20" height="12" rx="3" fill="#facc15" stroke="#09090b" stroke-width="2"/>
        <circle cx="40" cy="40" r="4" fill="#a3e635"/>
        <circle cx="56" cy="40" r="4" fill="#a3e635"/>
        <path d="M20 78 Q48 66 76 78" fill="none" stroke="#84cc16" stroke-width="6" stroke-linecap="round"/>
      </svg>`,
    frost_crawler: `
      <svg viewBox="0 0 96 96" class="mm-specimen-svg ${sizeClass}" aria-hidden="true">
        <polygon points="48,14 70,34 62,72 34,72 26,34" fill="#0284c7" stroke="#bae6fd" stroke-width="2.5"/>
        <path d="M16 42 L28 46 M14 58 L28 56 M80 42 L68 46 M82 58 L68 56" stroke="#bae6fd" stroke-width="3" stroke-linecap="round"/>
        <circle cx="41" cy="42" r="3.5" fill="#fef08a"/>
        <circle cx="55" cy="42" r="3.5" fill="#fef08a"/>
      </svg>`,
    pallet_hauler: `
      <svg viewBox="0 0 96 96" class="mm-specimen-svg ${sizeClass}" aria-hidden="true">
        <rect x="18" y="18" width="60" height="50" rx="4" fill="#92400e" stroke="#09090b" stroke-width="2.5"/>
        <line x1="18" y1="36" x2="78" y2="36" stroke="#facc15" stroke-width="3"/>
        <line x1="18" y1="52" x2="78" y2="52" stroke="#facc15" stroke-width="3"/>
        <rect x="26" y="70" width="44" height="10" fill="#52525b" stroke="#09090b" stroke-width="2"/>
        <circle cx="38" cy="27" r="3.5" fill="#dc2626"/>
        <circle cx="58" cy="27" r="3.5" fill="#dc2626"/>
      </svg>`,
    grease_fiend: `
      <svg viewBox="0 0 96 96" class="mm-specimen-svg ${sizeClass}" aria-hidden="true">
        <path d="M48 12 C62 28 74 42 68 64 C63 78 33 78 28 64 C22 44 36 28 48 12 Z" fill="#ea580c" stroke="#facc15" stroke-width="2.5"/>
        <circle cx="40" cy="46" r="4" fill="#fef08a"/>
        <circle cx="56" cy="46" r="4" fill="#fef08a"/>
        <path d="M36 60 Q48 68 60 60" stroke="#09090b" stroke-width="3" fill="none"/>
      </svg>`,
    wet_slinker: `
      <svg viewBox="0 0 96 96" class="mm-specimen-svg ${sizeClass}" aria-hidden="true">
        <path d="M20 64 Q48 16 76 64 Q62 80 48 72 Q34 80 20 64 Z" fill="#0d9488" stroke="#99f6e4" stroke-width="2.5"/>
        <circle cx="38" cy="46" r="3.5" fill="#facc15"/>
        <circle cx="58" cy="46" r="3.5" fill="#facc15"/>
      </svg>`,
    receipt_wraith: `
      <svg viewBox="0 0 96 96" class="mm-specimen-svg ${sizeClass}" aria-hidden="true">
        <path d="M28 16 L68 16 L68 78 L58 70 L48 78 L38 70 L28 78 Z" fill="#eae4d2" stroke="#09090b" stroke-width="2.5"/>
        <line x1="36" y1="30" x2="60" y2="30" stroke="#18181b" stroke-width="2.5"/>
        <line x1="36" y1="40" x2="54" y2="40" stroke="#18181b" stroke-width="2"/>
        <line x1="36" y1="50" x2="60" y2="50" stroke="#dc2626" stroke-width="2.5"/>
        <circle cx="41" cy="23" r="2.5" fill="#dc2626"/>
        <circle cx="55" cy="23" r="2.5" fill="#dc2626"/>
      </svg>`,
  };

  return (
    silhouettes[enemy.id] ||
    `<svg viewBox="0 0 96 96" class="mm-specimen-svg ${sizeClass}" aria-hidden="true">
      <polygon points="48,14 78,48 48,82 18,48" fill="#dc2626" stroke="#eae4d2" stroke-width="2.5"/>
      <circle cx="48" cy="48" r="10" fill="#09090b"/>
      <circle cx="48" cy="48" r="4" fill="#facc15"/>
    </svg>`
  );
}

/**
 * Displays a crisp Midnight Markdown confirmation dialog inside `host` and resolves true/false.
 */
export function openConfirmModal({
  host,
  title = 'CONFIRM ACTION',
  message = 'Proceed with this operation?',
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'warning',
} = {}) {
  if (!host || typeof document === 'undefined') {
    return Promise.resolve(true);
  }
  return new Promise((resolve) => {
    const backdrop = document.createElement('div');
    backdrop.className = 'mm-modal-backdrop';
    backdrop.dataset.testid = 'confirm-modal';
    backdrop.innerHTML = `
      <div class="mm-modal-card mm-modal-card--${escapeHtml(tone)}" role="dialog" aria-modal="true" aria-label="${escapeHtml(title)}">
        <span class="mm-modal-kicker">PUREGOLD #13 // AUTHORIZATION</span>
        <h3 class="mm-modal-title">${escapeHtml(title)}</h3>
        <p class="mm-modal-copy">${escapeHtml(message)}</p>
        <div class="mm-modal-actions">
          <button type="button" class="mm-modal-btn mm-modal-btn--cancel" data-modal-choice="cancel">${escapeHtml(cancelLabel)}</button>
          <button type="button" class="mm-modal-btn mm-modal-btn--confirm" data-modal-choice="confirm">${escapeHtml(confirmLabel)}</button>
        </div>
      </div>
    `;

    const cleanup = (accepted) => {
      backdrop.removeEventListener('click', onClick);
      window.removeEventListener('keydown', onKeyDown, true);
      backdrop.remove();
      resolve(accepted);
    };

    const onClick = (ev) => {
      if (ev.target === backdrop) {
        cleanup(false);
        return;
      }
      const btn = ev.target.closest('[data-modal-choice]');
      if (!btn) return;
      cleanup(btn.dataset.modalChoice === 'confirm');
    };

    const onKeyDown = (ev) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        ev.stopPropagation();
        cleanup(false);
      }
    };

    backdrop.addEventListener('click', onClick);
    window.addEventListener('keydown', onKeyDown, true);
    host.appendChild(backdrop);
  });
}

/**
 * Displays a transient toast notification in the top-right corner of the active shell.
 */
export function pushToast(host, { tag = 'SYSTEM', message = '', tone = 'info' } = {}) {
  if (!host || typeof document === 'undefined') return;
  let stack = host.querySelector('.mm-toast-stack');
  if (!stack) {
    stack = document.createElement('div');
    stack.className = 'mm-toast-stack';
    host.appendChild(stack);
  }
  const el = document.createElement('div');
  el.className = `mm-toast mm-toast--${escapeHtml(tone)}`;
  el.innerHTML = `<span class="mm-toast-tag">${escapeHtml(tag)}</span><span class="mm-toast-msg">${escapeHtml(message)}</span>`;
  stack.appendChild(el);
  while (stack.children.length > 4) {
    stack.firstElementChild?.remove();
  }
  setTimeout(() => {
    el.classList.add('is-leaving');
    setTimeout(() => el.remove(), 260);
  }, 3200);
}
