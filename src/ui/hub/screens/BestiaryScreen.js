import { DATA_STATES } from '../../../data/contracts.js';
import { attachChartTooltips } from '../../shared/svgCharts.js';
import {
  escapeHtml,
  formatNumber,
  renderEmptyBlock,
  renderErrorBlock,
  renderLoadingBlock,
  renderSpecimenArtwork,
  shouldShowLoadingSpinner,
} from '../../shared/uiHelpers.js';

const SCOPE = 'bestiary';
const CATEGORIES = [
  { id: 'all', label: 'ALL' },
  { id: 'common', label: 'COMMON STOCK' },
  { id: 'anomaly', label: 'ANOMALIES' },
  { id: 'floor', label: 'FLOOR STALKERS' },
  { id: 'boss', label: 'MINI-BOSSES' },
  { id: 'reports', label: 'INCIDENT REPORTS' },
];

/**
 * Control-inspired 3-pane atmospheric bestiary archive & internal incident reports viewer.
 */
export class BestiaryScreen {
  constructor({ dataService, navigate, openConfirm, notify, bus, runState } = {}) {
    this.dataService = dataService;
    this.navigate = navigate;
    this.openConfirm = openConfirm;
    this.notify = notify;
    this.bus = bus;
    this.runState = runState;

    this._container = null;
    this._unmounted = false;
    this._loadToken = 0;
    this._hasFrame = false;

    this._category = 'all';
    this._discoveredOnly = false;
    this._search = '';
    this._selectedKind = 'entry';
    this._selectedId = null;
    this._declassified = new Set();

    this._data = null;
    this._tooltipCleanup = null;
    this._onClick = null;
    this._onInput = null;
  }

  async mount(container, params = {}) {
    if (!container) return;
    this._container = container;
    this._unmounted = false;
    this._hasFrame = false;

    if (params?.category) {
      this._category = params.category;
    }
    if (params?.reportId) {
      this._selectedKind = 'report';
      this._selectedId = params.reportId;
    } else if (params?.entryId || params?.id) {
      this._selectedKind = 'entry';
      this._selectedId = params.entryId || params.id;
    }

    this._bindEvents();
    await this._load({ showLoading: true });
  }

  _bindEvents() {
    if (!this._container) return;

    this._onClick = (ev) => {
      const retryBtn = ev.target.closest('[data-action="retry-load"]');
      if (retryBtn) {
        if (this.dataService?.getSimulatedState?.(SCOPE) === DATA_STATES.ERROR) {
          this.dataService.setSimulatedState(SCOPE, DATA_STATES.NORMAL);
        }
        if (this.dataService?.getSimulatedState?.('global') === DATA_STATES.ERROR) {
          this.dataService.setSimulatedState('global', DATA_STATES.NORMAL);
        }
        this._hasFrame = false;
        this._load({ showLoading: true });
        return;
      }

      const resetBtn = ev.target.closest('[data-action="reset-filters"]');
      if (resetBtn) {
        this._category = 'all';
        this._discoveredOnly = false;
        this._search = '';
        if (this.dataService?.getSimulatedState?.(SCOPE) === DATA_STATES.EMPTY) {
          this.dataService.setSimulatedState(SCOPE, DATA_STATES.NORMAL);
        }
        if (this.dataService?.getSimulatedState?.('global') === DATA_STATES.EMPTY) {
          this.dataService.setSimulatedState('global', DATA_STATES.NORMAL);
        }
        this._hasFrame = false;
        this._load({ showLoading: true });
        return;
      }

      const catBtn = ev.target.closest('[data-bestiary-category]');
      if (catBtn) {
        const nextCat = catBtn.dataset.bestiaryCategory;
        if (nextCat && nextCat !== this._category) {
          this._category = nextCat;
          this._syncCategoryButtons();
          this._load({ showLoading: false });
        }
        return;
      }

      const discToggle = ev.target.closest('[data-action="toggle-discovered"]');
      if (discToggle) {
        this._discoveredOnly = !this._discoveredOnly;
        discToggle.classList.toggle('is-active', this._discoveredOnly);
        this._load({ showLoading: false });
        return;
      }

      const rowBtn = ev.target.closest('[data-select-id]');
      if (rowBtn) {
        const kind = rowBtn.dataset.selectKind;
        const id = rowBtn.dataset.selectId;
        if (kind && id && (kind !== this._selectedKind || id !== this._selectedId)) {
          this._selectedKind = kind;
          this._selectedId = id;
          this._renderPanes();
        }
        return;
      }

      const declassifyBtn = ev.target.closest('[data-action="toggle-declassify"]');
      if (declassifyBtn) {
        const targetId = declassifyBtn.dataset.targetId || this._selectedId;
        if (targetId) {
          if (this._declassified.has(targetId)) {
            this._declassified.delete(targetId);
          } else {
            this._declassified.add(targetId);
          }
          this._renderPanes();
        }
      }
    };

    this._onInput = (ev) => {
      const searchEl = ev.target.closest('[data-bestiary-search]');
      if (!searchEl) return;
      this._search = searchEl.value || '';
      this._load({ showLoading: false });
    };

    this._container.addEventListener('click', this._onClick);
    this._container.addEventListener('input', this._onInput);
  }

  _syncCategoryButtons() {
    if (!this._container) return;
    for (const btn of this._container.querySelectorAll('[data-bestiary-category]')) {
      btn.classList.toggle('is-active', btn.dataset.bestiaryCategory === this._category);
    }
  }

  async _load({ showLoading = false } = {}) {
    if (!this._container || this._unmounted) return;
    const token = ++this._loadToken;
    const isSimLoading =
      this.dataService?.getSimulatedState?.(SCOPE) === DATA_STATES.LOADING;

    if (shouldShowLoadingSpinner(this.dataService, SCOPE) && (showLoading || !this._hasFrame || isSimLoading)) {
      this._tooltipCleanup?.();
      this._tooltipCleanup = null;
      this._container.innerHTML = renderLoadingBlock(
        'DECRYPTING PUREGOLD #13 ARCHIVES...'
      );
      this._hasFrame = false;
    }

    try {
      const result = await this.dataService.getBestiary({
        category: this._category,
        discoveredOnly: this._discoveredOnly,
        search: this._search,
      });
      if (this._unmounted || token !== this._loadToken || !this._container) return;

      this._data = result;
      this._reconcileSelection();
      if (!this._hasFrame) {
        this._renderFrame();
      }
      this._renderPanes();
    } catch (err) {
      if (this._unmounted || token !== this._loadToken || !this._container) return;
      this._tooltipCleanup?.();
      this._tooltipCleanup = null;
      this._hasFrame = false;
      this._container.innerHTML = renderErrorBlock({
        title: 'ARCHIVE LINK INTERRUPTED',
        message: err?.message || 'Failed to read FBC-13 Bestiary Records.',
      });
    }
  }

  _getVisibleLists() {
    const allEntries = Array.isArray(this._data?.entries) ? this._data.entries : [];
    const allReports = Array.isArray(this._data?.reports) ? this._data.reports : [];
    const visibleEntries = this._category === 'reports' ? [] : allEntries;
    const visibleReports =
      this._category === 'all' || this._category === 'reports' ? allReports : [];
    return { visibleEntries, visibleReports };
  }

  _reconcileSelection() {
    const { visibleEntries, visibleReports } = this._getVisibleLists();
    if (
      this._selectedKind === 'entry' &&
      visibleEntries.some((e) => e.id === this._selectedId)
    ) {
      return;
    }
    if (
      this._selectedKind === 'report' &&
      visibleReports.some((r) => r.id === this._selectedId)
    ) {
      return;
    }
    if (visibleEntries.length > 0) {
      this._selectedKind = 'entry';
      this._selectedId = visibleEntries[0].id;
    } else if (visibleReports.length > 0) {
      this._selectedKind = 'report';
      this._selectedId = visibleReports[0].id;
    } else {
      this._selectedId = null;
    }
  }

  _renderFrame() {
    if (!this._container) return;
    const counts = this._data?.counts || { total: 0, discovered: 0, reports: 0 };
    const catButtons = CATEGORIES.map(
      (c) => `
        <button
          type="button"
          class="hub-bestiary-cat-btn${this._category === c.id ? ' is-active' : ''}"
          data-bestiary-category="${c.id}"
          data-testid="bestiary-cat-${c.id}"
        >${escapeHtml(c.label)}</button>
      `
    ).join('');

    this._container.innerHTML = `
      <section class="hub-bestiary" data-testid="bestiary-screen">
        <div class="hub-bestiary-grid">
          <aside class="hub-bestiary-index" aria-label="Archive Index Rail">
            <div class="hub-bestiary-index-head">
              <span class="hub-bestiary-kicker">FBC-13 // RESEARCH &amp; RECORDS</span>
              <span class="hub-bestiary-counter" data-bestiary-counter>${counts.discovered} / ${counts.total} CATALOGED</span>
            </div>

            <div class="hub-bestiary-search-row">
              <input
                type="search"
                class="hub-bestiary-search"
                data-bestiary-search
                data-testid="bestiary-search-input"
                placeholder="Search stock, sector, report..."
                value="${escapeHtml(this._search)}"
                aria-label="Search bestiary entries and incident reports"
              />
              <button
                type="button"
                class="hub-bestiary-disc-toggle${this._discoveredOnly ? ' is-active' : ''}"
                data-action="toggle-discovered"
                data-testid="bestiary-discovered-toggle"
              >${this._discoveredOnly ? '✓ CATALOGED ONLY' : 'SHOW: ALL STATUSES'}</button>
            </div>

            <div class="hub-bestiary-cats" role="tablist" aria-label="Bestiary Categories">
              ${catButtons}
            </div>

            <div class="hub-bestiary-list" data-bestiary-list></div>
          </aside>

          <article class="hub-bestiary-dossier" data-bestiary-dossier aria-live="polite"></article>

          <aside class="hub-bestiary-meta" data-bestiary-meta aria-label="Specimen Metadata"></aside>
        </div>
      </section>
    `;
    this._hasFrame = true;
  }

  _renderPanes() {
    if (!this._container) return;
    const listEl = this._container.querySelector('[data-bestiary-list]');
    const dossierEl = this._container.querySelector('[data-bestiary-dossier]');
    const metaEl = this._container.querySelector('[data-bestiary-meta]');
    const counterEl = this._container.querySelector('[data-bestiary-counter]');
    const discToggle = this._container.querySelector('[data-action="toggle-discovered"]');

    if (!listEl || !dossierEl || !metaEl) return;

    const counts = this._data?.counts || { total: 0, discovered: 0, reports: 0 };
    if (counterEl) {
      counterEl.textContent = `${counts.discovered} / ${counts.total} CATALOGED`;
    }
    if (discToggle) {
      discToggle.textContent = this._discoveredOnly
        ? '✓ CATALOGED ONLY'
        : 'SHOW: ALL STATUSES';
      discToggle.classList.toggle('is-active', this._discoveredOnly);
    }

    const { visibleEntries, visibleReports } = this._getVisibleLists();

    if (visibleEntries.length === 0 && visibleReports.length === 0) {
      listEl.innerHTML = `<div class="hub-meta-sub">0 records match active filter.</div>`;
      dossierEl.innerHTML = renderEmptyBlock({
        title: 'NO ARCHIVAL RECORDS FOUND',
        subtitle:
          counts.total === 0
            ? 'Store #13 archive database returned empty snapshot.'
            : 'No hostiles or incident memos match the selected filter.',
        actionLabel: 'Reset Filters',
        actionAttr: 'data-action="reset-filters"',
      });
      metaEl.innerHTML = `
        <div class="hub-meta-block">
          <span class="hub-meta-label">ARCHIVE STATUS</span>
          <strong class="hub-meta-val">NO SELECTION</strong>
        </div>
      `;
      return;
    }

    const hostilesHtml =
      visibleEntries.length > 0
        ? `
          <div>
            <div class="hub-bestiary-group-title">HOSTILES (${visibleEntries.length})</div>
            ${visibleEntries
              .map((entry) => {
                const isActive =
                  this._selectedKind === 'entry' && this._selectedId === entry.id;
                const displayName = entry.discovered
                  ? entry.name
                  : `UNDISCOVERED // ${entry.sectorCode}`;
                return `
                  <button
                    type="button"
                    class="hub-bestiary-row${isActive ? ' is-active' : ''}${entry.discovered ? '' : ' is-locked'}"
                    data-select-kind="entry"
                    data-select-id="${escapeHtml(entry.id)}"
                    data-testid="bestiary-row-${escapeHtml(entry.id)}"
                  >
                    <span class="hub-bestiary-row-top">
                      <span>${escapeHtml(entry.sectorCode)}</span>
                      <span>${entry.discovered ? escapeHtml(entry.threat) : 'LOCKED'}</span>
                    </span>
                    <strong class="hub-bestiary-row-name">${escapeHtml(displayName)}</strong>
                  </button>
                `;
              })
              .join('')}
          </div>
        `
        : '';

    const reportsHtml =
      visibleReports.length > 0
        ? `
          <div>
            <div class="hub-bestiary-group-title">REPORTS (${visibleReports.length})</div>
            ${visibleReports
              .map((rep) => {
                const isActive =
                  this._selectedKind === 'report' && this._selectedId === rep.id;
                return `
                  <button
                    type="button"
                    class="hub-bestiary-row${isActive ? ' is-active' : ''}"
                    data-select-kind="report"
                    data-select-id="${escapeHtml(rep.id)}"
                    data-testid="bestiary-report-${escapeHtml(rep.id)}"
                  >
                    <span class="hub-bestiary-row-top">
                      <span>MEMO</span>
                      <span>${escapeHtml(rep.date)}</span>
                    </span>
                    <strong class="hub-bestiary-row-name">${escapeHtml(rep.title)}</strong>
                  </button>
                `;
              })
              .join('')}
          </div>
        `
        : '';

    listEl.innerHTML = hostilesHtml + reportsHtml;

    if (this._selectedKind === 'report') {
      const report = visibleReports.find((r) => r.id === this._selectedId);
      if (report) {
        this._renderReportDocument(report, dossierEl, metaEl);
      }
    } else {
      const entry = visibleEntries.find((e) => e.id === this._selectedId);
      if (entry) {
        this._renderSpecimenDocument(entry, dossierEl, metaEl);
      }
    }

    this._tooltipCleanup?.();
    this._tooltipCleanup = attachChartTooltips(this._container);
  }

  _renderSpecimenDocument(entry, dossierEl, metaEl) {
    const isDeclassified = this._declassified.has(entry.id);
    const title = entry.discovered
      ? entry.name.toUpperCase()
      : `UNCATALOGED SPECIMEN (${entry.sectorCode})`;

    const redactedNoteHtml = entry.discovered
      ? isDeclassified
        ? `
          <div class="hub-declassified-note" data-testid="bestiary-declassified-note">
            DECLASSIFIED // ${escapeHtml(entry.redactedSegment)}
          </div>
        `
        : `
          <div>
            <span
              class="hub-redact-bar"
              tabindex="0"
              data-action="toggle-declassify"
              data-target-id="${escapeHtml(entry.id)}"
              data-tooltip="DECLASSIFY NOTE: ${escapeHtml(entry.redactedSegment)}"
              title="Click or hover to declassify"
            >████████████████████████████████</span>
          </div>
        `
      : `
        <div>
          <span class="hub-redact-bar">████████████</span>
          <span class="hub-meta-sub" style="color:#52525b;margin-left:6px;">
            [CLEARANCE LOCKED — ENCOUNTER SPECIMEN IN FIELD]
          </span>
        </div>
      `;

    dossierEl.innerHTML = `
      <header class="hub-dossier-header">
        <div>
          <span class="hub-dossier-kicker">PUREGOLD #13 // HOSTILE SPECIMEN FILE · ${escapeHtml(entry.sectorCode)}</span>
          <h2 class="hub-dossier-title" data-testid="bestiary-dossier-title">${escapeHtml(title)}</h2>
        </div>
        <div class="hub-dossier-stamp">${escapeHtml(entry.clearance)}</div>
      </header>

      <div class="hub-dossier-portrait${entry.discovered ? '' : ' is-undiscovered'}">
        ${renderSpecimenArtwork(entry)}
        ${
          entry.discovered
            ? `<span class="hub-dossier-lock-pill">${escapeHtml(entry.threat)} · ${escapeHtml(entry.floorTag)}</span>`
            : `<span class="hub-dossier-lock-pill">SILHOUETTE LOCKED · ENCOUNTER ON ${escapeHtml(entry.floorTag)}</span>`
        }
      </div>

      <section class="hub-dossier-section">
        <div class="hub-dossier-sec-head">
          <span>01 // FIELD CONTAINMENT NOTES</span>
          <span>${entry.isBoss ? 'WARDEN CLASS' : 'STANDARD ANOMALY'}</span>
        </div>
        ${
          entry.discovered
            ? `
              <p class="hub-dossier-body-text">${escapeHtml(entry.dossierSummary)}</p>
              <div class="hub-dossier-tip-box">
                <strong>CONTAINMENT PROTOCOL:</strong> ${escapeHtml(entry.tip)}
              </div>
            `
            : `
              <p class="hub-dossier-body-text">
                <span class="hub-redact-bar">██████████</span>
                <span class="hub-redact-bar">██████████████</span>
                Field contact on <strong>${escapeHtml(entry.floorTag)}</strong> required to transcribe containment notes.
              </p>
            `
        }
      </section>

      <section class="hub-dossier-section">
        <div class="hub-dossier-sec-head">
          <span>02 // LIGHT REACTION PROFILE</span>
          <span>OPTICAL TELEMETRY</span>
        </div>
        <p class="hub-dossier-body-text">
          ${
            entry.discovered
              ? escapeHtml(entry.lightBehavior)
              : '<span class="hub-redact-bar">████████████████████</span> Optical behavior unverified.'
          }
        </p>
      </section>

      <section class="hub-dossier-section hub-dossier-redaction-box">
        <div class="hub-dossier-sec-head">
          <span>03 // EXPUNGED NIGHT-AUDIT ADDENDUM</span>
          ${
            entry.discovered
              ? `<button
                  type="button"
                  class="hub-dossier-declassify-btn"
                  data-action="toggle-declassify"
                  data-target-id="${escapeHtml(entry.id)}"
                  data-testid="bestiary-declassify-btn"
                >${isDeclassified ? 'SEAL NOTE' : '[DECLASSIFY NOTE]'}</button>`
              : '<span>REDACTED</span>'
          }
        </div>
        ${redactedNoteHtml}
      </section>
    `;

    const lethalityClamped = Math.max(0, Math.min(100, Number(entry.lethalityPct) || 0));
    const dropChips = entry.discovered
      ? (entry.dropTable || [])
          .map((d) => `<span class="hub-meta-drop-chip">${escapeHtml(d)}</span>`)
          .join('')
      : '<span class="hub-meta-drop-chip">[REDACTED UNTIL CATALOGED]</span>';

    metaEl.innerHTML = `
      <div class="hub-meta-block">
        <span class="hub-meta-label">COMPILED BY</span>
        <strong class="hub-meta-val">FBC-13 LOSS PREVENTION</strong>
      </div>
      <div class="hub-meta-block">
        <span class="hub-meta-label">SECTOR CODE</span>
        <strong class="hub-meta-val">${escapeHtml(entry.sectorCode)}</strong>
      </div>
      <div class="hub-meta-block">
        <span class="hub-meta-label">FLOOR WING</span>
        <strong class="hub-meta-val">${escapeHtml(entry.floorTag)}</strong>
      </div>
      <div class="hub-meta-block">
        <span class="hub-meta-label">HP / DMG / SPD</span>
        <strong class="hub-meta-val">${
          entry.discovered
            ? `${entry.hp} / ${entry.damage} / ${entry.speed}`
            : '??? / ??? / ???'
        }</strong>
      </div>
      <div class="hub-meta-block">
        <span class="hub-meta-label">LOCAL KILLS</span>
        <strong class="hub-meta-val">${formatNumber(entry.localKills)}</strong>
        <span class="hub-meta-sub">GLOBAL BRANCH: ${formatNumber(entry.totalKillsGlobal)}</span>
      </div>
      <div class="hub-meta-block">
        <span class="hub-meta-label">LETHALITY %</span>
        <strong class="hub-meta-val">${entry.lethalityPct}%</strong>
        <div class="hub-meta-bar-track">
          <div class="hub-meta-bar-fill" style="width:${lethalityClamped}%"></div>
        </div>
      </div>
      <div class="hub-meta-block">
        <span class="hub-meta-label">DROP TABLE</span>
        <div class="hub-meta-drops">${dropChips}</div>
      </div>
    `;
  }

  _renderReportDocument(report, dossierEl, metaEl) {
    const isDeclassified = this._declassified.has(report.id);
    const words = Array.isArray(report.redactedWords) ? report.redactedWords : [];
    let wordCursor = 0;

    const paragraphsHtml = (report.paragraphs || [])
      .map((para) => {
        const parts = String(para).split('[REDACTED]');
        let rebuilt = '';
        for (let i = 0; i < parts.length; i += 1) {
          rebuilt += escapeHtml(parts[i]);
          if (i < parts.length - 1) {
            const secretWord = words[wordCursor] || 'REDACTED';
            wordCursor += 1;
            if (isDeclassified) {
              rebuilt += `<mark class="hub-dossier-redacted-word" data-action="toggle-declassify" data-target-id="${escapeHtml(report.id)}" title="Click to re-seal">${escapeHtml(secretWord)}</mark>`;
            } else {
              rebuilt += `<span class="hub-redact-bar" tabindex="0" data-action="toggle-declassify" data-target-id="${escapeHtml(report.id)}" data-tooltip="CLASSIFIED TERM — CLICK TO DECLASSIFY">██████████</span>`;
            }
          }
        }
        return `<p class="hub-dossier-body-text">${rebuilt}</p>`;
      })
      .join('');

    dossierEl.innerHTML = `
      <header class="hub-dossier-header">
        <div>
          <span class="hub-dossier-kicker">PUREGOLD INTERNAL AUDIT MEMORANDUM // BRANCH #13</span>
          <h2 class="hub-dossier-title" data-testid="bestiary-dossier-title">${escapeHtml(report.title.toUpperCase())}</h2>
        </div>
        <div class="hub-dossier-stamp">${escapeHtml(report.classification)}</div>
      </header>

      <div class="hub-dossier-memo-meta">
        <div><span>COMPILED BY</span>${escapeHtml(report.compiledBy)}</div>
        <div><span>ORDERED BY</span>${escapeHtml(report.orderedBy)}</div>
        <div><span>DATE FILED</span>${escapeHtml(report.date)}</div>
      </div>

      <section class="hub-dossier-section">
        <div class="hub-dossier-sec-head">
          <span>TRANSCRIBED INCIDENT RECORD</span>
          <button
            type="button"
            class="hub-dossier-declassify-btn"
            data-action="toggle-declassify"
            data-target-id="${escapeHtml(report.id)}"
            data-testid="bestiary-declassify-btn"
          >${isDeclassified ? 'SEAL REDACTIONS' : '[DECLASSIFY MEMO]'}</button>
        </div>
        ${paragraphsHtml}
      </section>

      <div class="hub-dossier-tip-box">
        <strong>ARCHIVE DIRECTIVE:</strong> Click any black ink bar or <strong>[DECLASSIFY MEMO]</strong> to inspect redacted terms flagged by Branch Compliance.
      </div>
    `;

    metaEl.innerHTML = `
      <div class="hub-meta-block">
        <span class="hub-meta-label">COMPILED BY</span>
        <strong class="hub-meta-val">${escapeHtml(report.compiledBy)}</strong>
      </div>
      <div class="hub-meta-block">
        <span class="hub-meta-label">SECTOR CODE</span>
        <strong class="hub-meta-val">${escapeHtml(report.id.toUpperCase())}</strong>
      </div>
      <div class="hub-meta-block">
        <span class="hub-meta-label">FLOOR WING</span>
        <strong class="hub-meta-val">BRANCH #13 ARCHIVE</strong>
      </div>
      <div class="hub-meta-block">
        <span class="hub-meta-label">HP / DMG / SPD</span>
        <strong class="hub-meta-val">N/A (INTERNAL MEMO)</strong>
      </div>
      <div class="hub-meta-block">
        <span class="hub-meta-label">LOCAL KILLS</span>
        <strong class="hub-meta-val">—</strong>
        <span class="hub-meta-sub">ORDERED BY: ${escapeHtml(report.orderedBy)}</span>
      </div>
      <div class="hub-meta-block">
        <span class="hub-meta-label">LETHALITY %</span>
        <strong class="hub-meta-val">${isDeclassified ? 'DECLASSIFIED' : 'REDACTED'}</strong>
      </div>
      <div class="hub-meta-block">
        <span class="hub-meta-label">DROP TABLE</span>
        <div class="hub-meta-drops">
          <span class="hub-meta-drop-chip">${words.length} Redacted Terms</span>
          <span class="hub-meta-drop-chip">Filed ${escapeHtml(report.date)}</span>
        </div>
      </div>
    `;
  }

  unmount() {
    this._unmounted = true;
    this._loadToken += 1;
    this._tooltipCleanup?.();
    this._tooltipCleanup = null;

    if (this._container) {
      if (this._onClick) this._container.removeEventListener('click', this._onClick);
      if (this._onInput) this._container.removeEventListener('input', this._onInput);
      this._container.innerHTML = '';
    }
    this._onClick = null;
    this._onInput = null;
    this._container = null;
  }
}
