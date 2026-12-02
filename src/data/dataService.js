import { STORE_FLOORS, STORE_FLOOR_ORDER, WEAPONS } from '../config/catalog.js';
import { EVENTS } from '../state/events.js';
import {
  DATA_STATES,
  applySearchFilter,
  applySort,
  deepClone,
  paginate,
} from './contracts.js';
import { createInitialMockDatabase } from './mockDatabase.js';

function clampInt(val, min, max, fallback = min) {
  const num = Math.floor(Number(val));
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}

/**
 * Centralized async data-access service wrapping the relational mock database.
 * Exposes cohesive repository methods that mirror future MSSQL/REST endpoints,
 * handles CRUD & RE4 spatial inventory validation, maintains bidirectional sync
 * with live Phaser/RunState gameplay, and emits Audit Log diffs on admin writes.
 */
export class GameDataService {
  /**
   * @param {{ latencyMs?: number, seedDb?: object }} [options]
   */
  constructor(options = {}) {
    this.latencyMs = typeof options.latencyMs === 'number' ? options.latencyMs : 0;
    this.db = options.seedDb ? deepClone(options.seedDb) : createInitialMockDatabase();
    this._stateModes = new Map();
    this._loadingWaiters = new Map();
    this._listeners = new Set();
    this._runState = null;
    this._bus = null;
    this._unsubs = [];
    this._syncingFromRunState = false;
    this._nextSeq = 500;
  }

  _nextId(prefix) {
    this._nextSeq += 1;
    return `${prefix}-${this._nextSeq}`;
  }

  subscribe(fn) {
    this._listeners.add(fn);
    return () => this._listeners.delete(fn);
  }

  _notify(reason = 'updated') {
    for (const fn of [...this._listeners]) {
      try {
        fn(reason);
      } catch {
        // Keep subscribers resilient
      }
    }
  }

  setLatencyMs(ms) {
    this.latencyMs = Math.max(0, Number(ms) || 0);
  }

  setSimulatedState(scope = 'global', mode = DATA_STATES.NORMAL) {
    const valid = Object.values(DATA_STATES).includes(mode) ? mode : DATA_STATES.NORMAL;
    if (valid === DATA_STATES.NORMAL) {
      this._stateModes.delete(scope);
    } else {
      this._stateModes.set(scope, valid);
    }

    if (valid !== DATA_STATES.LOADING) {
      for (const [key, resolvers] of this._loadingWaiters.entries()) {
        if (scope === 'global' || key === scope) {
          this._loadingWaiters.delete(key);
          for (const resolve of resolvers) resolve();
        }
      }
    }
    this._notify(`state:${scope}:${valid}`);
  }

  getSimulatedState(scope = 'global') {
    const specific = this._stateModes.get(scope);
    if (specific && specific !== DATA_STATES.NORMAL) return specific;
    return this._stateModes.get('global') || DATA_STATES.NORMAL;
  }

  async _waitWhileLoading(scope) {
    return new Promise((resolve) => {
      if (!this._loadingWaiters.has(scope)) {
        this._loadingWaiters.set(scope, new Set());
      }
      this._loadingWaiters.get(scope).add(resolve);
    });
  }

  async _simulate(scope, buildResult, emptyValue) {
    if (this.latencyMs > 0) {
      await new Promise((r) => setTimeout(r, this.latencyMs));
    }

    const mode = this.getSimulatedState(scope);
    if (mode === DATA_STATES.LOADING) {
      await this._waitWhileLoading(scope);
      // Re-check mode once released
      const postMode = this.getSimulatedState(scope);
      if (postMode === DATA_STATES.ERROR) {
        const err = new Error('Simulated POS link interruption (503 Service Unavailable).');
        err.code = 'SIMULATED_ERROR';
        throw err;
      }
      if (postMode === DATA_STATES.EMPTY) {
        return typeof emptyValue === 'function' ? emptyValue() : deepClone(emptyValue);
      }
    } else if (mode === DATA_STATES.ERROR) {
      const err = new Error('Simulated POS link interruption (503 Service Unavailable).');
      err.code = 'SIMULATED_ERROR';
      throw err;
    } else if (mode === DATA_STATES.EMPTY) {
      return typeof emptyValue === 'function' ? emptyValue() : deepClone(emptyValue);
    }

    return deepClone(buildResult());
  }

  _getCurrentPlayer() {
    return (
      this.db.players.find((p) => p.id === this.db.currentPlayerId) ||
      this.db.players[0]
    );
  }

  _recordTransaction({
    playerId = this.db.currentPlayerId,
    type = 'ADMIN_GRANT',
    currency = 'STAMPS',
    amount = 0,
    balanceAfter = 0,
    label = '',
    refRunId = null,
  }) {
    const num = Math.floor(Number(this._nextSeq + 9100));
    this._nextSeq += 1;
    const entry = {
      id: `PG13-${num}`,
      playerId,
      type,
      currency,
      amount: Math.round(Number(amount) || 0),
      balanceAfter: Math.max(0, Math.round(Number(balanceAfter) || 0)),
      label,
      refRunId,
      createdAt: new Date().toISOString(),
    };
    this.db.transactions.unshift(entry);
    return entry;
  }

  _recordAuditLog({
    actor = 'OPS_MANAGER_13',
    action = 'UPDATE',
    entityType = 'SYSTEM',
    entityId = '',
    severity = 'INFO',
    summary = '',
    before = null,
    after = null,
  }) {
    const idNum = Math.floor(4110 + this._nextSeq);
    this._nextSeq += 1;
    const entry = {
      id: `AUD-${idNum}`,
      timestamp: new Date().toISOString(),
      actor,
      action,
      entityType,
      entityId,
      severity,
      summary,
      before: deepClone(before),
      after: deepClone(after),
    };
    this.db.auditLogs.unshift(entry);
    return entry;
  }

  _syncLocalPlayerToRunState(prevStamps = null) {
    const player = this._getCurrentPlayer();
    if (!player || !this._runState) return;
    const stampsDelta = prevStamps !== null ? player.stamps - prevStamps : 0;
    this._runState.stamps = Math.max(0, Math.round(player.stamps));
    this._runState.lastStarterWeaponId = player.preferredWeaponId;
    this._runState._saveMetaProfile?.();
    if (stampsDelta !== 0 || prevStamps === null) {
      this._bus?.emit(EVENTS.META_UPDATED, {
        stamps: this._runState.stamps,
        metaUpgrades: { ...(this._runState.metaUpgrades || {}) },
      });
      this._runState._emitStateChanged?.();
    }
  }

  /**
   * Connects live RunState + EventBus into the mock repository so completed runs,
   * stamps earned/spent, bestiary discoveries, and daily directives stay synchronized.
   */
  attachRunState(runState, bus) {
    for (const unsub of this._unsubs) unsub();
    this._unsubs = [];
    this._runState = runState || null;
    this._bus = bus || null;
    if (!runState || !bus) return;

    const pullSnapshotIntoDb = (snap) => {
      if (!snap || this._syncingFromRunState) return;
      this._syncingFromRunState = true;
      try {
        const player = this._getCurrentPlayer();
        if (!player) return;
        const life = snap.lifetimeStats || {};
        if ((life.runsCompleted || 0) > 0) {
          player.bestTimeSec = Math.max(player.bestTimeSec, Math.floor(life.bestTimeSec || 0));
          player.totalKills = Math.max(player.totalKills, Math.floor(life.totalKills || 0));
          player.bossKills = Math.max(player.bossKills, Math.floor(life.bestBossKills || 0));
          player.bestCombo = Math.max(player.bestCombo, Math.floor(life.bestCombo || 0));
          player.runsCompleted = Math.max(player.runsCompleted, Math.floor(life.runsCompleted || 0));
        }
        if (
          typeof snap.stamps === 'number' &&
          snap.stamps >= 0 &&
          ((life.runsCompleted || 0) > 0 || (snap.runNumber || 0) > 0)
        ) {
          player.stamps = snap.stamps;
        }
        if (snap.lastStarterWeaponId) {
          player.preferredWeaponId = snap.lastStarterWeaponId;
          this.db.inventoryGrid.equippedWeaponId = snap.lastStarterWeaponId;
        }
      } finally {
        this._syncingFromRunState = false;
      }
    };

    // Seed RunState wallet/starter only if user hasn't accumulated local stamps yet
    const snap = runState.getSnapshot();
    const localPlayer = this._getCurrentPlayer();
    if (snap.stamps === 0 && snap.lifetimeStats?.runsCompleted === 0 && localPlayer.stamps > 0) {
      runState.stamps = localPlayer.stamps;
      runState._emitStateChanged?.();
    } else {
      pullSnapshotIntoDb(snap);
    }

    this._unsubs.push(
      bus.on(EVENTS.RUN_ENDED, () => {
        const s = runState.getSnapshot();
        const player = this._getCurrentPlayer();
        if (!player) return;
        const weaponsList = Array.isArray(s.weapons) ? s.weapons : [];
        const starterId = s.lastStarterWeaponId || weaponsList[0]?.id || 'cart';
        const sec = Math.round(s.combatTimeElapsed || 0);
        const kills = s.kills || 0;
        const bosses = s.bossKills || 0;
        const loop = s.timeLoopCount || 0;
        const score = sec + kills * 0.4 + loop * 75;
        const grade = score >= 340 ? 'S' : score >= 220 ? 'A' : score >= 130 ? 'B' : score >= 65 ? 'C' : 'D';
        const rewardStamps = s.lastRunReward?.total || 0;
        const totalDamage = Math.max(100, kills * 74 + bosses * 760);

        const shareEach = Math.max(1, Math.round(100 / Math.max(1, weaponsList.length)));
        const runEntry = {
          id: `RUN-${1341 + this._nextSeq++}`,
          runNumber: (player.runsCompleted || 14) + 1,
          playerId: player.id,
          playerCallsign: player.callsign,
          playerName: player.name,
          starterWeaponId: starterId,
          finalFloorId: s.floorId || 'main_market',
          floorsVisited: Array.isArray(s.floorsVisited) && s.floorsVisited.length > 0 ? [...s.floorsVisited] : ['main_market'],
          survivalSec: sec,
          timeLoopCount: loop,
          kills,
          bossKills: bosses,
          bestCombo: s.bestCombo || 0,
          levelReached: s.level || 1,
          creditsEarned: s.totalCreditsEarned || 0,
          stampsEarned: rewardStamps,
          grade,
          totalDamage,
          peakDps: Math.round((totalDamage / Math.max(15, sec)) * 1.85),
          causeOfDeathEnemyId: 'weeping_mannequin',
          weapons: weaponsList.map((w, idx) => ({
            id: w.id,
            tier: w.tier || 1,
            rarity: w.rarity || 'common',
            damageSharePct: idx === 0 ? 100 - shareEach * Math.max(0, weaponsList.length - 1) : shareEach,
            totalDamage: Math.round(totalDamage / Math.max(1, weaponsList.length)),
          })),
          skills: { ...(s.buffs || {}) },
          milestones: [
            { timeSec: 0, event: `Clocked in at Puregold Branch #13 (${WEAPONS[starterId]?.tiers[1]?.name || starterId})` },
            ...(s.floorsVisited?.length > 1
              ? [{ timeSec: Math.round(sec * 0.45), event: `Traversed ${STORE_FLOORS[s.floorId]?.name || s.floorId}` }]
              : []),
            { timeSec: sec, event: `Shift Terminated (${grade}-Rank · +${rewardStamps} Stamps)` },
          ],
          createdAt: new Date().toISOString(),
        };

        this.db.runs.unshift(runEntry);
        player.runsCompleted += 1;
        player.totalTimeSec += sec;
        player.totalKills += kills;
        player.bossKills += bosses;
        player.bestTimeSec = Math.max(player.bestTimeSec, sec);
        player.bestCombo = Math.max(player.bestCombo, s.bestCombo || 0);
        player.stamps = s.stamps;
        player.lastActiveAt = runEntry.createdAt;

        if (rewardStamps > 0) {
          this._recordTransaction({
            playerId: player.id,
            type: 'RUN_PAYOUT',
            currency: 'STAMPS',
            amount: rewardStamps,
            balanceAfter: player.stamps,
            label: `Live Shift Payout #${runEntry.runNumber} (${grade}-Rank)`,
            refRunId: runEntry.id,
          });
        }

        // Advance daily challenges from live shift
        for (const dc of this.db.dailyChallenges.directives) {
          if (dc.claimed) continue;
          if (dc.metricKey === 'kills') dc.progress = Math.min(dc.target, dc.progress + kills);
          if (dc.metricKey === 'boss') dc.progress = Math.min(dc.target, dc.progress + bosses);
          if (dc.metricKey === 'portals') dc.progress = Math.min(dc.target, Math.max(dc.progress, (s.floorsVisited?.length || 1) - 1));
          if (dc.metricKey === 'combo') dc.progress = Math.min(dc.target, Math.max(dc.progress, s.bestCombo || 0));
        }

        this._notify('run:recorded');
      }),
      bus.on(EVENTS.DASH_FLARE_TRIGGERED, () => {
        const flashChallenge = this.db.dailyChallenges.directives.find((d) => d.metricKey === 'flash');
        if (flashChallenge && !flashChallenge.claimed) {
          flashChallenge.progress = Math.min(flashChallenge.target, flashChallenge.progress + 1);
        }
      }),
      bus.on(EVENTS.STATE_CHANGED, (nextSnap) => {
        pullSnapshotIntoDb(nextSnap);
      })
    );
  }

  // =========================================================================
  // 1. PLAYER PROFILE & FLOOR MASTERY
  // =========================================================================

  async getCurrentProfile() {
    return this._simulate(
      'profile',
      () => {
        const player = this._getCurrentPlayer();
        const pinned = this.db.achievements.filter((a) =>
          player.pinnedAchievements.includes(a.id)
        );
        const recentRuns = this.db.runs
          .filter((r) => r.playerId === player.id)
          .slice(0, 5);
        const unlockedAch = this.db.achievements.filter((a) => a.unlocked).length;
        const rankIdx = [...this.db.players]
          .sort((a, b) => b.bestTimeSec - a.bestTimeSec)
          .findIndex((p) => p.id === player.id);
        return {
          player,
          globalRank: rankIdx >= 0 ? rankIdx + 1 : this.db.players.length,
          totalPlayers: this.db.players.length,
          pinnedAchievements: pinned,
          achievementsUnlocked: unlockedAch,
          achievementsTotal: this.db.achievements.length,
          recentRuns,
          floorMasteryList: STORE_FLOOR_ORDER.map((id) => player.floorMastery[id]),
        };
      },
      { player: null, pinnedAchievements: [], recentRuns: [], floorMasteryList: [] }
    );
  }

  async updateProfile(patch = {}) {
    const player = this._getCurrentPlayer();
    const before = {
      callsign: player.callsign,
      name: player.name,
      role: player.role,
      bio: player.bio,
      preferredWeaponId: player.preferredWeaponId,
    };
    if (typeof patch.callsign === 'string' && patch.callsign.trim()) {
      player.callsign = patch.callsign.trim().toUpperCase().slice(0, 18);
    }
    if (typeof patch.name === 'string' && patch.name.trim()) {
      player.name = patch.name.trim().slice(0, 36);
    }
    if (typeof patch.role === 'string' && patch.role.trim()) {
      player.role = patch.role.trim().slice(0, 28);
    }
    if (typeof patch.bio === 'string') {
      player.bio = patch.bio.trim().slice(0, 180);
    }
    if (patch.preferredWeaponId && WEAPONS[patch.preferredWeaponId]) {
      player.preferredWeaponId = patch.preferredWeaponId;
      this.db.inventoryGrid.equippedWeaponId = patch.preferredWeaponId;
      player.avatarUrl =
        patch.preferredWeaponId === 'pricing_gun'
          ? '/assets/sprites/clerk_gun.png'
          : patch.preferredWeaponId === 'barcode_laser'
            ? '/assets/sprites/clerk_rapid.png'
            : '/assets/sprites/clerk_cart.png';
      this._syncLocalPlayerToRunState(player.stamps);
    }
    for (const run of this.db.runs) {
      if (run.playerId === player.id) {
        run.playerCallsign = player.callsign;
        run.playerName = player.name;
      }
    }
    this._recordAuditLog({
      actor: player.callsign,
      action: 'PROFILE_UPDATE',
      entityType: 'PLAYER',
      entityId: player.id,
      severity: 'INFO',
      summary: `Updated clerk profile for ${player.callsign}.`,
      before,
      after: {
        callsign: player.callsign,
        name: player.name,
        role: player.role,
        bio: player.bio,
        preferredWeaponId: player.preferredWeaponId,
      },
    });
    this._notify('profile:updated');
    return deepClone(player);
  }

  async getFloorMastery(playerId = this.db.currentPlayerId) {
    return this._simulate(
      'profile',
      () => {
        const player = this.db.players.find((p) => p.id === playerId) || this._getCurrentPlayer();
        return STORE_FLOOR_ORDER.map((id) => player.floorMastery[id]);
      },
      []
    );
  }

  // =========================================================================
  // 2. LEADERBOARDS
  // =========================================================================

  async getLeaderboard({
    scope = 'global',
    metric = 'bestTimeSec',
    weaponId = 'all',
    search = '',
    sortBy = '',
    sortDir = 'desc',
    page = 1,
    pageSize = 8,
  } = {}) {
    return this._simulate(
      'leaderboards',
      () => {
        const activeSort = sortBy || metric || 'bestTimeSec';
        let rows = this.db.players.map((p) => {
          const bestRun = this.db.runs.find((r) => r.playerId === p.id) || null;
          return {
            playerId: p.id,
            badge: p.badge,
            callsign: p.callsign,
            name: p.name,
            role: p.role,
            region: p.region,
            status: p.status,
            preferredWeaponId: p.preferredWeaponId,
            preferredWeaponName: WEAPONS[p.preferredWeaponId]?.tiers[1]?.name || p.preferredWeaponId,
            avatarUrl: p.avatarUrl,
            bestTimeSec: p.bestTimeSec,
            totalKills: p.totalKills,
            bossKills: p.bossKills,
            bestCombo: p.bestCombo,
            runsCompleted: p.runsCompleted,
            stamps: p.stamps,
            bestRunId: bestRun?.id || null,
            grade: bestRun?.grade || 'B',
            isCurrentPlayer: p.id === this.db.currentPlayerId,
          };
        });

        if (scope === 'regional') {
          const curRegion = this._getCurrentPlayer()?.region;
          rows = rows.filter((r) => r.region === curRegion);
        } else if (scope === 'crew') {
          rows = rows.filter((r) => r.badge.startsWith('PG-0'));
        }

        if (weaponId && weaponId !== 'all') {
          rows = rows.filter((r) => r.preferredWeaponId === weaponId);
        }

        // Compute rankings over filtered metric view before search
        const rankedAll = applySort(rows, activeSort, sortDir).map((row, idx) => ({
          ...row,
          rank: idx + 1,
        }));

        const myRow = rankedAll.find((r) => r.isCurrentPlayer) || null;
        const podium = rankedAll.slice(0, 3);
        const searched = applySearchFilter(rankedAll, search, ['callsign', 'name', 'badge', 'region', 'preferredWeaponName']);
        const paged = paginate(searched, page, pageSize);

        return {
          ...paged,
          podium,
          myRow,
          metric: activeSort,
          scope,
        };
      },
      () => ({ items: [], total: 0, page: 1, pageSize, totalPages: 1, podium: [], myRow: null, metric, scope })
    );
  }

  // =========================================================================
  // 3. RUN HISTORY & RUN SUMMARY
  // =========================================================================

  async getRunHistory({
    playerId = 'clerk_local',
    floorId = 'all',
    weaponId = 'all',
    grade = 'all',
    search = '',
    sortBy = 'createdAt',
    sortDir = 'desc',
    page = 1,
    pageSize = 8,
  } = {}) {
    return this._simulate(
      'run-history',
      () => {
        let rows = [...this.db.runs];
        if (playerId && playerId !== 'all') {
          rows = rows.filter((r) => r.playerId === playerId);
        }
        if (floorId && floorId !== 'all') {
          rows = rows.filter((r) => r.finalFloorId === floorId || r.floorsVisited.includes(floorId));
        }
        if (weaponId && weaponId !== 'all') {
          rows = rows.filter((r) => r.starterWeaponId === weaponId || r.weapons.some((w) => w.id === weaponId));
        }
        if (grade && grade !== 'all') {
          rows = rows.filter((r) => r.grade === grade);
        }

        rows = applySearchFilter(rows, search, [
          'id',
          'playerCallsign',
          'finalFloorId',
          (r) => STORE_FLOORS[r.finalFloorId]?.name || '',
          (r) => WEAPONS[r.starterWeaponId]?.tiers[1]?.name || '',
        ]);
        rows = applySort(rows, sortBy, sortDir);

        const summary = {
          totalShifts: rows.length,
          avgSurvivalSec: rows.length ? Math.round(rows.reduce((s, r) => s + r.survivalSec, 0) / rows.length) : 0,
          bestSurvivalSec: rows.length ? Math.max(...rows.map((r) => r.survivalSec)) : 0,
          totalStamps: rows.reduce((s, r) => s + (r.stampsEarned || 0), 0),
          sRankCount: rows.filter((r) => r.grade === 'S').length,
        };

        return {
          ...paginate(rows, page, pageSize),
          summary,
        };
      },
      () => ({
        items: [],
        total: 0,
        page: 1,
        pageSize,
        totalPages: 1,
        summary: { totalShifts: 0, avgSurvivalSec: 0, bestSurvivalSec: 0, totalStamps: 0, sRankCount: 0 },
      })
    );
  }

  async getRunById(runId = null) {
    return this._simulate(
      'run-summary',
      () => {
        const target = runId
          ? this.db.runs.find((r) => r.id === runId)
          : this.db.runs.find((r) => r.playerId === this.db.currentPlayerId) || this.db.runs[0];
        if (!target) return null;
        const player = this.db.players.find((p) => p.id === target.playerId) || this._getCurrentPlayer();
        const nemesis = this.db.enemies.find((e) => e.id === target.causeOfDeathEnemyId) || null;
        return {
          ...target,
          player,
          nemesis,
          floorMeta: STORE_FLOORS[target.finalFloorId] || STORE_FLOORS.main_market,
        };
      },
      null
    );
  }

  // =========================================================================
  // 4. INVENTORY SCREEN (RESIDENT EVIL 4 10x6 SPATIAL ATTACHE CASE)
  // =========================================================================

  _hydrateInventory() {
    const grid = this.db.inventoryGrid;
    const placements = grid.placements.map((pl) => {
      const def = this.db.items.find((it) => it.id === pl.itemId);
      return {
        ...pl,
        item: def || null,
        isEquipped: Boolean(def?.weaponId && def.weaponId === grid.equippedWeaponId),
      };
    });
    const usedCells = placements.reduce((sum, pl) => sum + pl.w * pl.h, 0);
    return {
      cols: grid.cols,
      rows: grid.rows,
      totalCells: grid.cols * grid.rows,
      usedCells,
      equippedWeaponId: grid.equippedWeaponId,
      placements,
      catalogItems: this.db.items,
    };
  }

  canPlaceItem(placementId, targetCol, targetRow, w, h, overridePlacements = null) {
    const grid = this.db.inventoryGrid;
    if (
      targetCol < 0 ||
      targetRow < 0 ||
      targetCol + w > grid.cols ||
      targetRow + h > grid.rows
    ) {
      return false;
    }
    const list = overridePlacements || grid.placements;
    for (const other of list) {
      if (other.id === placementId) continue;
      const overlapX = targetCol < other.col + other.w && targetCol + w > other.col;
      const overlapY = targetRow < other.row + other.h && targetRow + h > other.row;
      if (overlapX && overlapY) {
        return false;
      }
    }
    return true;
  }

  async getInventory() {
    return this._simulate(
      'inventory',
      () => this._hydrateInventory(),
      { cols: 10, rows: 6, totalCells: 60, usedCells: 0, equippedWeaponId: 'cart', placements: [], catalogItems: [] }
    );
  }

  async moveInventoryItem(placementId, col, row) {
    const pl = this.db.inventoryGrid.placements.find((p) => p.id === placementId);
    if (!pl) return { ok: false, reason: 'not_found' };
    const nextCol = clampInt(col, 0, this.db.inventoryGrid.cols - 1);
    const nextRow = clampInt(row, 0, this.db.inventoryGrid.rows - 1);
    if (!this.canPlaceItem(placementId, nextCol, nextRow, pl.w, pl.h)) {
      return { ok: false, reason: 'collision' };
    }
    pl.col = nextCol;
    pl.row = nextRow;
    this._notify('inventory:moved');
    return { ok: true, inventory: deepClone(this._hydrateInventory()) };
  }

  async rotateInventoryItem(placementId) {
    const pl = this.db.inventoryGrid.placements.find((p) => p.id === placementId);
    if (!pl) return { ok: false, reason: 'not_found' };
    if (pl.w === pl.h) {
      return { ok: true, inventory: deepClone(this._hydrateInventory()) };
    }
    const nextW = pl.h;
    const nextH = pl.w;
    // Try in place first, then slide up/left if against edge
    const tryOffsets = [
      [0, 0],
      [-Math.max(0, pl.col + nextW - this.db.inventoryGrid.cols), 0],
      [0, -Math.max(0, pl.row + nextH - this.db.inventoryGrid.rows)],
      [
        -Math.max(0, pl.col + nextW - this.db.inventoryGrid.cols),
        -Math.max(0, pl.row + nextH - this.db.inventoryGrid.rows),
      ],
    ];
    for (const [dx, dy] of tryOffsets) {
      const c = pl.col + dx;
      const r = pl.row + dy;
      if (this.canPlaceItem(placementId, c, r, nextW, nextH)) {
        pl.col = c;
        pl.row = r;
        pl.w = nextW;
        pl.h = nextH;
        pl.rotated = !pl.rotated;
        this._notify('inventory:rotated');
        return { ok: true, inventory: deepClone(this._hydrateInventory()) };
      }
    }
    return { ok: false, reason: 'no_space_for_rotation' };
  }

  async autoPackInventory() {
    const grid = this.db.inventoryGrid;
    const sorted = [...grid.placements].sort((a, b) => {
      const areaDiff = b.w * b.h - a.w * a.h;
      if (areaDiff !== 0) return areaDiff;
      return b.h - a.h;
    });

    const packed = [];
    for (const entry of sorted) {
      const copy = { ...entry };
      let placed = false;
      const orientations =
        copy.w === copy.h
          ? [[copy.w, copy.h, copy.rotated]]
          : [
              [copy.w, copy.h, copy.rotated],
              [copy.h, copy.w, !copy.rotated],
            ];

      outer: for (let r = 0; r < grid.rows; r += 1) {
        for (let c = 0; c < grid.cols; c += 1) {
          for (const [tw, th, rot] of orientations) {
            if (this.canPlaceItem(copy.id, c, r, tw, th, packed)) {
              copy.col = c;
              copy.row = r;
              copy.w = tw;
              copy.h = th;
              copy.rotated = rot;
              placed = true;
              break outer;
            }
          }
        }
      }
      if (!placed) {
        return { ok: false, reason: 'pack_failed' };
      }
      packed.push(copy);
    }

    grid.placements = packed;
    this._notify('inventory:packed');
    return { ok: true, inventory: deepClone(this._hydrateInventory()) };
  }

  async equipInventoryWeapon(placementId) {
    const pl = this.db.inventoryGrid.placements.find((p) => p.id === placementId);
    const def = pl ? this.db.items.find((it) => it.id === pl.itemId) : null;
    if (!def || !def.weaponId) return { ok: false, reason: 'not_a_weapon' };
    this.db.inventoryGrid.equippedWeaponId = def.weaponId;
    const player = this._getCurrentPlayer();
    player.preferredWeaponId = def.weaponId;
    player.avatarUrl =
      def.weaponId === 'pricing_gun'
        ? '/assets/sprites/clerk_gun.png'
        : def.weaponId === 'barcode_laser'
          ? '/assets/sprites/clerk_rapid.png'
          : '/assets/sprites/clerk_cart.png';
    this._syncLocalPlayerToRunState(player.stamps);
    this._notify('inventory:equipped');
    return { ok: true, equippedWeaponId: def.weaponId, inventory: deepClone(this._hydrateInventory()) };
  }

  async consumeInventoryItem(placementId) {
    const idx = this.db.inventoryGrid.placements.findIndex((p) => p.id === placementId);
    if (idx < 0) return { ok: false, reason: 'not_found' };
    const pl = this.db.inventoryGrid.placements[idx];
    const def = this.db.items.find((it) => it.id === pl.itemId);
    if (!def || def.type !== 'consumable') return { ok: false, reason: 'not_consumable' };

    const bonusStamps = Math.max(4, Math.round((def.valueStamps || 6) * 0.8));
    const player = this._getCurrentPlayer();
    const prev = player.stamps;
    player.stamps += bonusStamps;
    pl.quantity = Math.max(0, (pl.quantity || 1) - 1);
    if (pl.quantity === 0) {
      this.db.inventoryGrid.placements.splice(idx, 1);
    }
    this._recordTransaction({
      playerId: player.id,
      type: 'CONSUMABLE_USE',
      currency: 'STAMPS',
      amount: bonusStamps,
      balanceAfter: player.stamps,
      label: `Consumed ${def.name} — Shift Readiness Bonus`,
    });
    this._syncLocalPlayerToRunState(prev);
    this._notify('inventory:consumed');
    return { ok: true, bonusStamps, inventory: deepClone(this._hydrateInventory()) };
  }

  async salvageInventoryItem(placementId) {
    const idx = this.db.inventoryGrid.placements.findIndex((p) => p.id === placementId);
    if (idx < 0) return { ok: false, reason: 'not_found' };
    const pl = this.db.inventoryGrid.placements[idx];
    const def = this.db.items.find((it) => it.id === pl.itemId);
    if (!def) return { ok: false, reason: 'not_found' };
    if (def.weaponId && def.weaponId === this.db.inventoryGrid.equippedWeaponId) {
      return { ok: false, reason: 'cannot_salvage_equipped' };
    }

    const stampsEarned = Math.max(4, def.valueStamps || 10);
    const player = this._getCurrentPlayer();
    const prev = player.stamps;
    player.stamps += stampsEarned;
    if ((pl.quantity || 1) > 1) {
      pl.quantity -= 1;
    } else {
      this.db.inventoryGrid.placements.splice(idx, 1);
    }

    this._recordTransaction({
      playerId: player.id,
      type: 'SALVAGE',
      currency: 'STAMPS',
      amount: stampsEarned,
      balanceAfter: player.stamps,
      label: `Salvaged ${def.name} in Attache Locker`,
    });
    this._syncLocalPlayerToRunState(prev);
    this._notify('inventory:salvaged');
    return { ok: true, stampsEarned, inventory: deepClone(this._hydrateInventory()) };
  }

  // =========================================================================
  // 5. ACHIEVEMENTS
  // =========================================================================

  async getAchievements({ category = 'all', status = 'all', search = '' } = {}) {
    return this._simulate(
      'achievements',
      () => {
        const all = this.db.achievements;
        let rows = [...all];
        if (category && category !== 'all') {
          rows = rows.filter((a) => a.category === category);
        }
        if (status === 'unlocked') {
          rows = rows.filter((a) => a.unlocked);
        } else if (status === 'claimable') {
          rows = rows.filter((a) => a.unlocked && !a.claimed);
        } else if (status === 'locked') {
          rows = rows.filter((a) => !a.unlocked);
        }
        rows = applySearchFilter(rows, search, ['title', 'desc', 'badgeCode', 'category']);

        const unlockedCount = all.filter((a) => a.unlocked).length;
        const claimableCount = all.filter((a) => a.unlocked && !a.claimed).length;
        return {
          items: rows,
          stats: {
            total: all.length,
            unlocked: unlockedCount,
            claimable: claimableCount,
            completionPct: all.length ? Math.round((unlockedCount / all.length) * 100) : 0,
            unclaimedStamps: all
              .filter((a) => a.unlocked && !a.claimed)
              .reduce((s, a) => s + a.rewardStamps, 0),
          },
        };
      },
      () => ({ items: [], stats: { total: 0, unlocked: 0, claimable: 0, completionPct: 0, unclaimedStamps: 0 } })
    );
  }

  async claimAchievement(achievementId) {
    const ach = this.db.achievements.find((a) => a.id === achievementId);
    if (!ach || !ach.unlocked || ach.claimed) {
      return { ok: false, reason: 'not_claimable' };
    }
    const mult = this.db.economyConfig.stampMultiplier || 1;
    const payout = Math.max(1, Math.round(ach.rewardStamps * mult));
    const player = this._getCurrentPlayer();
    const prev = player.stamps;
    ach.claimed = true;
    player.stamps += payout;

    this._recordTransaction({
      playerId: player.id,
      type: 'ACHIEVEMENT_CLAIM',
      currency: 'STAMPS',
      amount: payout,
      balanceAfter: player.stamps,
      label: `Achievement Claimed: ${ach.title}`,
    });
    this._syncLocalPlayerToRunState(prev);
    this._notify('achievement:claimed');
    return { ok: true, payout, achievement: deepClone(ach) };
  }

  // =========================================================================
  // 6. DAILY CHALLENGES (MIRROR OF NIGHT)
  // =========================================================================

  async getDailyChallenges() {
    return this._simulate(
      'daily-challenges',
      () => deepClone(this.db.dailyChallenges),
      { resetAtIso: new Date().toISOString(), streakDays: 0, streakTargets: [], directives: [] }
    );
  }

  async claimDailyChallenge(id) {
    const dc = this.db.dailyChallenges.directives.find((d) => d.id === id);
    if (!dc || dc.claimed || dc.progress < dc.target) {
      return { ok: false, reason: 'not_ready' };
    }
    const mult = (this.db.economyConfig.stampMultiplier || 1) * (this.db.economyConfig.dailyBonusMultiplier || 1);
    const payout = Math.max(1, Math.round(dc.rewardStamps * mult));
    const player = this._getCurrentPlayer();
    const prev = player.stamps;
    dc.claimed = true;
    player.stamps += payout;

    this._recordTransaction({
      playerId: player.id,
      type: 'CHALLENGE_CLAIM',
      currency: 'STAMPS',
      amount: payout,
      balanceAfter: player.stamps,
      label: `Daily Directive Claimed: ${dc.title}`,
    });
    this._syncLocalPlayerToRunState(prev);
    this._notify('challenge:claimed');
    return { ok: true, payout, dailyChallenges: deepClone(this.db.dailyChallenges) };
  }

  async advanceDailyChallenge(id, delta = 1) {
    const dc = this.db.dailyChallenges.directives.find((d) => d.id === id);
    if (!dc || dc.claimed) return { ok: false, reason: 'invalid' };
    dc.progress = Math.min(dc.target, dc.progress + Math.max(1, Math.round(Number(delta) || 1)));
    this._notify('challenge:progressed');
    return { ok: true, directive: deepClone(dc), dailyChallenges: deepClone(this.db.dailyChallenges) };
  }

  async rerollDailyChallenge(id) {
    const idx = this.db.dailyChallenges.directives.findIndex((d) => d.id === id);
    if (idx < 0) return { ok: false, reason: 'not_found' };
    const current = this.db.dailyChallenges.directives[idx];
    if (current.claimed) return { ok: false, reason: 'already_claimed' };

    const alternates = [
      { title: 'Strobe Freezer Sweep', tier: 'HAZARD', desc: 'Stun 15 cold-chain enemies with Flash Dash.', target: 15, rewardStamps: 26, metricKey: 'flash' },
      { title: 'High-Value Liquidation', tier: 'STANDARD', desc: 'Earn 300 Suki Credits across tonight’s shifts.', target: 300, rewardStamps: 22, metricKey: 'credits' },
      { title: 'Relicsmith Protocol', tier: 'NIGHTMARE', desc: 'Evolve any weapon to Tier 3 Relic during combat.', target: 1, rewardStamps: 42, metricKey: 'relic' },
      { title: 'Zero-Escape Overdrive', tier: 'HAZARD', desc: 'Maintain Hyper Fever or ×35 Combo during a Wave Boss.', target: 35, rewardStamps: 30, metricKey: 'combo' },
    ];
    const nextTpl = alternates[(idx + current.rerollCount + 1) % alternates.length];
    this.db.dailyChallenges.directives[idx] = {
      ...current,
      title: nextTpl.title,
      tier: nextTpl.tier,
      desc: nextTpl.desc,
      progress: 0,
      target: nextTpl.target,
      rewardStamps: nextTpl.rewardStamps,
      metricKey: nextTpl.metricKey,
      rerollCount: current.rerollCount + 1,
    };
    this._notify('challenge:rerolled');
    return { ok: true, dailyChallenges: deepClone(this.db.dailyChallenges) };
  }

  async claimStreakMilestone(day) {
    const targetDay = this.db.dailyChallenges.streakTargets.find((s) => s.day === Number(day));
    if (
      !targetDay ||
      targetDay.claimed ||
      this.db.dailyChallenges.streakDays < targetDay.day
    ) {
      return { ok: false, reason: 'streak_locked' };
    }
    targetDay.claimed = true;
    const player = this._getCurrentPlayer();
    const prev = player.stamps;
    player.stamps += targetDay.rewardStamps;
    this._recordTransaction({
      playerId: player.id,
      type: 'CHALLENGE_CLAIM',
      currency: 'STAMPS',
      amount: targetDay.rewardStamps,
      balanceAfter: player.stamps,
      label: `7-Day Shift Streak Milestone (Day ${targetDay.day})`,
    });
    this._syncLocalPlayerToRunState(prev);
    this._notify('challenge:streak_claimed');
    return { ok: true, payout: targetDay.rewardStamps, dailyChallenges: deepClone(this.db.dailyChallenges) };
  }

  // =========================================================================
  // 7. BESTIARY (CONTROL RESEARCH & RECORDS)
  // =========================================================================

  async getBestiary({ category = 'all', discoveredOnly = false, search = '' } = {}) {
    return this._simulate(
      'bestiary',
      () => {
        const localKillsMap = {};
        for (const r of this.db.runs) {
          if (r.playerId !== this.db.currentPlayerId) continue;
          const mult = Math.max(1, Math.round(r.kills / 12));
          localKillsMap[r.causeOfDeathEnemyId] = (localKillsMap[r.causeOfDeathEnemyId] || 0) + mult;
        }
        const liveSeen = this._runState?.bestiary || {};
        const enriched = this.db.enemies.map((e) => {
          const seenInLive = e.isBoss ? liveSeen.bosses?.[e.id]?.seen : liveSeen.enemies?.[e.id]?.seen;
          const killsLive = e.isBoss ? liveSeen.bosses?.[e.id]?.kills : liveSeen.enemies?.[e.id]?.kills;
          const discovered = Boolean(e.discoveredByDefault || seenInLive || (killsLive || 0) > 0);
          return {
            ...e,
            discovered,
            localKills: (killsLive || 0) + (discovered ? localKillsMap[e.id] || 42 : 0),
          };
        });

        let entries = [...enriched];
        if (category && category !== 'all' && category !== 'reports') {
          entries = entries.filter((e) => e.category === category);
        }
        if (discoveredOnly) {
          entries = entries.filter((e) => e.discovered);
        }
        entries = applySearchFilter(entries, search, ['name', 'threat', 'floorTag', 'sectorCode', 'clearance']);

        let reports = [...this.db.incidentReports];
        if (search) {
          reports = applySearchFilter(reports, search, ['title', 'classification', 'compiledBy']);
        }

        return {
          entries,
          reports,
          counts: {
            total: enriched.length,
            discovered: enriched.filter((e) => e.discovered).length,
            reports: this.db.incidentReports.length,
          },
        };
      },
      () => ({ entries: [], reports: [], counts: { total: 0, discovered: 0, reports: 0 } })
    );
  }

  // =========================================================================
  // 8. TRANSACTION HISTORY (THERMAL POS REGISTER)
  // =========================================================================

  async getTransactions({
    playerId = 'clerk_local',
    type = 'all',
    currency = 'all',
    search = '',
    sortBy = 'createdAt',
    sortDir = 'desc',
    page = 1,
    pageSize = 8,
  } = {}) {
    return this._simulate(
      'transactions',
      () => {
        let rows = [...this.db.transactions];
        if (playerId && playerId !== 'all') {
          rows = rows.filter((t) => t.playerId === playerId);
        }
        if (type && type !== 'all') {
          rows = rows.filter((t) => t.type === type);
        }
        if (currency && currency !== 'all') {
          rows = rows.filter((t) => t.currency === currency);
        }
        rows = applySearchFilter(rows, search, ['id', 'label', 'type', 'refRunId']);
        rows = applySort(rows, sortBy, sortDir);

        const player = this._getCurrentPlayer();
        const totalIn = rows.filter((t) => t.currency === 'STAMPS' && t.amount > 0).reduce((s, t) => s + t.amount, 0);
        const totalOut = rows.filter((t) => t.currency === 'STAMPS' && t.amount < 0).reduce((s, t) => s + Math.abs(t.amount), 0);

        return {
          ...paginate(rows, page, pageSize),
          allFiltered: rows,
          summary: {
            currentStamps: player?.stamps || 0,
            totalIn,
            totalOut,
            netDelta: totalIn - totalOut,
            count: rows.length,
          },
        };
      },
      () => ({
        items: [],
        allFiltered: [],
        total: 0,
        page: 1,
        pageSize,
        totalPages: 1,
        summary: { currentStamps: 0, totalIn: 0, totalOut: 0, netDelta: 0, count: 0 },
      })
    );
  }

  // =========================================================================
  // 9. PLAYER ANALYTICS STUDIO
  // =========================================================================

  async getPlayerAnalytics({ range = 'all', floorId = 'all' } = {}) {
    return this._simulate(
      'analytics',
      () => {
        let myRuns = this.db.runs
          .filter((r) => r.playerId === this.db.currentPlayerId)
          .slice()
          .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));

        if (floorId && floorId !== 'all') {
          myRuns = myRuns.filter((r) => r.finalFloorId === floorId || r.floorsVisited.includes(floorId));
        }
        if (range === 'last5') {
          myRuns = myRuns.slice(-5);
        } else if (range === 'last10') {
          myRuns = myRuns.slice(-10);
        }

        const totalRuns = myRuns.length;
        const avgSurvivalSec = totalRuns ? Math.round(myRuns.reduce((s, r) => s + r.survivalSec, 0) / totalRuns) : 0;
        const avgDps = totalRuns ? Math.round(myRuns.reduce((s, r) => s + (r.peakDps || 80), 0) / totalRuns) : 0;
        const totalKills = myRuns.reduce((s, r) => s + r.kills, 0);
        const relicRatePct = totalRuns
          ? Math.round((myRuns.filter((r) => r.weapons.some((w) => w.tier >= 3)).length / totalRuns) * 100)
          : 0;

        // Weapon efficiency aggregation
        const weaponAgg = {};
        for (const w of this.db.weapons) {
          weaponAgg[w.id] = { id: w.id, label: w.name, damage: 0, uses: 0 };
        }
        for (const r of myRuns) {
          for (const w of r.weapons || []) {
            if (!weaponAgg[w.id]) continue;
            weaponAgg[w.id].damage += w.totalDamage || 0;
            weaponAgg[w.id].uses += 1;
          }
        }
        const weaponPerformance = Object.values(weaponAgg)
          .map((w) => ({
            ...w,
            avgDamage: w.uses > 0 ? Math.round(w.damage / w.uses) : 0,
          }))
          .sort((a, b) => b.avgDamage - a.avgDamage);

        // Floor visits & survival conversion
        const floorStats = STORE_FLOOR_ORDER.map((fid) => {
          const onFloor = myRuns.filter((r) => r.floorsVisited.includes(fid));
          return {
            floorId: fid,
            code: STORE_FLOORS[fid].code,
            name: STORE_FLOORS[fid].name,
            visits: onFloor.length,
            avgSec: onFloor.length ? Math.round(onFloor.reduce((s, r) => s + r.survivalSec, 0) / onFloor.length) : 0,
          };
        });

        return {
          kpis: {
            totalRuns,
            avgSurvivalSec,
            avgDps,
            totalKills,
            relicRatePct,
          },
          survivalSeries: myRuns.map((r, i) => ({
            label: `#${r.runNumber || i + 1}`,
            survivalSec: r.survivalSec,
            peakDps: r.peakDps || 90,
            stamps: r.stampsEarned,
          })),
          weaponPerformance,
          killDistribution: [
            { label: 'Common Cans & Sodas', value: Math.round(totalKills * 0.48), color: '#a3e635' },
            { label: 'Floor Exclusives', value: Math.round(totalKills * 0.28), color: '#38bdf8' },
            { label: 'Light Anomalies', value: Math.round(totalKills * 0.16), color: '#f87171' },
            { label: 'Milestone Bosses', value: Math.max(1, Math.round(totalKills * 0.08)), color: '#facc15' },
          ],
          floorStats,
        };
      },
      () => ({
        kpis: { totalRuns: 0, avgSurvivalSec: 0, avgDps: 0, totalKills: 0, relicRatePct: 0 },
        survivalSeries: [],
        weaponPerformance: [],
        killDistribution: [],
        floorStats: [],
      })
    );
  }

  // =========================================================================
  // 10. STORE #13 ADMIN MANAGEMENT TERMINAL (8 MODULES)
  // =========================================================================

  async getAdminOverview() {
    return this._simulate(
      'admin-overview',
      () => {
        const latestDay = this.db.economyDailySeries[this.db.economyDailySeries.length - 1];
        const prevDay = this.db.economyDailySeries[this.db.economyDailySeries.length - 2];
        const flaggedCount = this.db.players.filter((p) => p.status === 'FLAGGED' || p.status === 'SUSPENDED').length;
        const activeWeapons = this.db.weapons.filter((w) => w.enabled).length;
        return {
          kpis: {
            shiftsToday: latestDay?.shifts || 374,
            shiftsDeltaPct: prevDay ? Math.round(((latestDay.shifts - prevDay.shifts) / prevDay.shifts) * 100) : 7,
            activeClerks: this.db.players.filter((p) => p.status !== 'SUSPENDED').length,
            flaggedAccounts: flaggedCount,
            avgSurvivalSec: latestDay?.avgSurvivalSec || 251,
            stampsCirculating: this.db.players.reduce((s, p) => s + p.stamps, 0),
            activeWeapons,
            totalWeapons: this.db.weapons.length,
          },
          dailySeries: this.db.economyDailySeries,
          liveOps: this.db.liveOps,
          economyConfig: this.db.economyConfig,
          recentAudit: this.db.auditLogs.slice(0, 6),
        };
      },
      () => ({
        kpis: { shiftsToday: 0, shiftsDeltaPct: 0, activeClerks: 0, flaggedAccounts: 0, avgSurvivalSec: 0, stampsCirculating: 0, activeWeapons: 0, totalWeapons: 0 },
        dailySeries: [],
        liveOps: this.db.liveOps,
        economyConfig: this.db.economyConfig,
        recentAudit: [],
      })
    );
  }

  async toggleOpsSetting(key, value) {
    if (!(key in this.db.liveOps)) return { ok: false };
    const before = { [key]: this.db.liveOps[key] };
    this.db.liveOps[key] = Boolean(value);
    if (key === 'doubleStampsActive') {
      this.db.economyConfig.doubleStampsEvent = Boolean(value);
      this.db.economyConfig.stampMultiplier = value ? 2.0 : 1.0;
    }
    this._recordAuditLog({
      actor: 'STORE_ADMIN_13',
      action: 'LIVEOPS_SWITCH',
      entityType: 'SYSTEM',
      entityId: key,
      severity: key === 'blackoutSurgeActive' ? 'WARN' : 'INFO',
      summary: `Toggled Live Ops switch ${key} -> ${Boolean(value)}.`,
      before,
      after: { [key]: this.db.liveOps[key] },
    });
    this._notify('admin:liveops');
    return { ok: true, liveOps: deepClone(this.db.liveOps) };
  }

  // --- Admin Module 2: Weapon Management CRUD ---
  async adminListWeapons({ category = 'all', status = 'all', search = '', sortBy = 'pickRatePct', sortDir = 'desc', page = 1, pageSize = 8 } = {}) {
    return this._simulate(
      'admin-weapons',
      () => {
        let rows = [...this.db.weapons];
        if (category !== 'all') rows = rows.filter((w) => w.category === category);
        if (status === 'enabled') rows = rows.filter((w) => w.enabled);
        if (status === 'disabled') rows = rows.filter((w) => !w.enabled);
        rows = applySearchFilter(rows, search, ['id', 'name', 'tier2Name', 'tier3Name', 'category']);
        rows = applySort(rows, sortBy, sortDir);
        return paginate(rows, page, pageSize);
      },
      () => ({ items: [], total: 0, page: 1, pageSize, totalPages: 1 })
    );
  }

  async adminCreateWeapon(data = {}) {
    const id = (data.id || `custom_wpn_${this._nextSeq++}`).toLowerCase().replace(/[^a-z0-9_]/g, '_');
    if (this.db.weapons.some((w) => w.id === id)) {
      return { ok: false, reason: 'duplicate_id' };
    }
    const created = {
      id,
      name: String(data.name || 'Prototype Cutter').trim(),
      tier2Name: String(data.tier2Name || 'Heavy Cutter').trim(),
      tier3Name: String(data.tier3Name || 'Apex Cutter').trim(),
      category: String(data.category || 'MELEE').toUpperCase(),
      baseDamage: Math.max(1, Number(data.baseDamage) || 18),
      cooldownMs: Math.max(150, Number(data.cooldownMs) || 950),
      range: Math.max(40, Number(data.range) || 160),
      evoSkillId: data.evoSkillId || 'barcode_overclock',
      summary: String(data.summary || 'Custom branch defense hardware prototype.'),
      tier2Summary: String(data.tier2Summary || ''),
      tier3Summary: String(data.tier3Summary || ''),
      spriteUrl: data.spriteUrl || '/assets/sprites/weapon_pricing_gun.png',
      avgDps: Math.round(((Math.max(1, Number(data.baseDamage) || 18) * 1000) / Math.max(150, Number(data.cooldownMs) || 950)) * 4.2),
      pickRatePct: 4.5,
      winRatePct: 55.0,
      enabled: data.enabled !== undefined ? Boolean(data.enabled) : true,
      updatedAt: new Date().toISOString(),
    };
    this.db.weapons.unshift(created);
    this._recordAuditLog({
      actor: 'STORE_ADMIN_13',
      action: 'WEAPON_CREATE',
      entityType: 'WEAPON',
      entityId: created.id,
      severity: 'INFO',
      summary: `Registered weapon blueprint ${created.name} (${created.id}).`,
      before: null,
      after: { id: created.id, name: created.name, baseDamage: created.baseDamage, cooldownMs: created.cooldownMs },
    });
    this._notify('admin:weapons');
    return { ok: true, weapon: deepClone(created) };
  }

  async adminUpdateWeapon(id, patch = {}) {
    const w = this.db.weapons.find((entry) => entry.id === id);
    if (!w) return { ok: false, reason: 'not_found' };
    const before = {
      name: w.name,
      category: w.category,
      baseDamage: w.baseDamage,
      cooldownMs: w.cooldownMs,
      range: w.range,
      enabled: w.enabled,
    };
    if (patch.name !== undefined) w.name = String(patch.name).trim() || w.name;
    if (patch.tier2Name !== undefined) w.tier2Name = String(patch.tier2Name).trim() || w.tier2Name;
    if (patch.tier3Name !== undefined) w.tier3Name = String(patch.tier3Name).trim() || w.tier3Name;
    if (patch.category !== undefined) w.category = String(patch.category).toUpperCase();
    if (patch.baseDamage !== undefined) w.baseDamage = Math.max(1, Number(patch.baseDamage) || w.baseDamage);
    if (patch.cooldownMs !== undefined) w.cooldownMs = Math.max(120, Number(patch.cooldownMs) || w.cooldownMs);
    if (patch.range !== undefined) w.range = Math.max(30, Number(patch.range) || w.range);
    if (patch.summary !== undefined) w.summary = String(patch.summary);
    if (patch.enabled !== undefined) w.enabled = Boolean(patch.enabled);
    w.avgDps = Math.round(((w.baseDamage * 1000) / Math.max(120, w.cooldownMs)) * 4.4);
    w.updatedAt = new Date().toISOString();

    this._recordAuditLog({
      actor: 'STORE_ADMIN_13',
      action: 'BALANCE_TUNE',
      entityType: 'WEAPON',
      entityId: w.id,
      severity: before.enabled !== w.enabled ? 'WARN' : 'INFO',
      summary: `Modified weapon ${w.name} (${w.id}): DMG=${w.baseDamage}, CD=${w.cooldownMs}ms, enabled=${w.enabled}.`,
      before,
      after: {
        name: w.name,
        category: w.category,
        baseDamage: w.baseDamage,
        cooldownMs: w.cooldownMs,
        range: w.range,
        enabled: w.enabled,
      },
    });
    this._notify('admin:weapons');
    return { ok: true, weapon: deepClone(w) };
  }

  async adminDeleteWeapon(id) {
    const idx = this.db.weapons.findIndex((w) => w.id === id);
    if (idx < 0) return { ok: false, reason: 'not_found' };
    const [removed] = this.db.weapons.splice(idx, 1);
    this._recordAuditLog({
      actor: 'STORE_ADMIN_13',
      action: 'WEAPON_DELETE',
      entityType: 'WEAPON',
      entityId: id,
      severity: 'CRITICAL',
      summary: `Decommissioned weapon blueprint ${removed.name} (${id}) from Branch #13 Armory.`,
      before: { id: removed.id, name: removed.name, baseDamage: removed.baseDamage },
      after: null,
    });
    this._notify('admin:weapons');
    return { ok: true };
  }

  // --- Admin Module 3: Enemy Management CRUD ---
  async adminListEnemies({ category = 'all', search = '', sortBy = 'lethalityPct', sortDir = 'desc', page = 1, pageSize = 8 } = {}) {
    return this._simulate(
      'admin-enemies',
      () => {
        let rows = [...this.db.enemies];
        if (category !== 'all') rows = rows.filter((e) => e.category === category);
        rows = applySearchFilter(rows, search, ['id', 'name', 'threat', 'floorTag', 'sectorCode']);
        rows = applySort(rows, sortBy, sortDir);
        return paginate(rows, page, pageSize);
      },
      () => ({ items: [], total: 0, page: 1, pageSize, totalPages: 1 })
    );
  }

  async adminCreateEnemy(data = {}) {
    const id = (data.id || `custom_mob_${this._nextSeq++}`).toLowerCase().replace(/[^a-z0-9_]/g, '_');
    if (this.db.enemies.some((e) => e.id === id)) return { ok: false, reason: 'duplicate_id' };
    const created = {
      id,
      name: String(data.name || 'Rogue Price Tag').trim(),
      category: data.category || 'anomaly',
      isBoss: Boolean(data.category === 'boss'),
      floorId: data.floorId || 'all',
      floorTag: data.floorTag || 'ALL FLOORS',
      threat: String(data.threat || 'STALKER').toUpperCase(),
      tip: String(data.tip || 'Keep beam trained directly on the anomaly.'),
      hp: Math.max(10, Number(data.hp) || 65),
      speed: Math.max(20, Number(data.speed) || 140),
      damage: Math.max(1, Number(data.damage) || 15),
      credits: Math.max(1, Number(data.credits) || 7),
      xp: Math.max(1, Number(data.xp) || 16),
      radius: 14,
      knockbackResist: Math.max(0.1, Math.min(1.5, Number(data.knockbackResist) || 0.85)),
      spawnWeight: Math.max(1, Number(data.spawnWeight) || 15),
      lethalityPct: 16.0,
      totalKillsGlobal: 0,
      sectorCode: `SEC-${this._nextSeq}`,
      clearance: 'LEVEL 3 // FIELD ANOMALY',
      lightBehavior: 'Tracks peripheral cones.',
      dossierSummary: String(data.tip || 'Registered via Store #13 Management Terminal.'),
      redactedSegment: 'PENDING FIELD VERIFICATION',
      dropTable: ['XP Gem', 'Register Credits'],
      spriteUrl: null,
      enabled: data.enabled !== undefined ? Boolean(data.enabled) : true,
      discoveredByDefault: true,
    };
    this.db.enemies.unshift(created);
    this._recordAuditLog({
      actor: 'STORE_ADMIN_13',
      action: 'ENEMY_CREATE',
      entityType: 'ENEMY',
      entityId: created.id,
      severity: 'INFO',
      summary: `Added hostile entity ${created.name} (HP=${created.hp}, DMG=${created.damage}).`,
      before: null,
      after: { id: created.id, name: created.name, hp: created.hp, speed: created.speed, damage: created.damage },
    });
    this._notify('admin:enemies');
    return { ok: true, enemy: deepClone(created) };
  }

  async adminUpdateEnemy(id, patch = {}) {
    const e = this.db.enemies.find((entry) => entry.id === id);
    if (!e) return { ok: false, reason: 'not_found' };
    const before = { name: e.name, hp: e.hp, speed: e.speed, damage: e.damage, spawnWeight: e.spawnWeight, enabled: e.enabled };
    if (patch.name !== undefined) e.name = String(patch.name).trim() || e.name;
    if (patch.category !== undefined) e.category = patch.category;
    if (patch.threat !== undefined) e.threat = String(patch.threat).toUpperCase();
    if (patch.hp !== undefined) e.hp = Math.max(5, Number(patch.hp) || e.hp);
    if (patch.speed !== undefined) e.speed = Math.max(10, Number(patch.speed) || e.speed);
    if (patch.damage !== undefined) e.damage = Math.max(1, Number(patch.damage) || e.damage);
    if (patch.spawnWeight !== undefined) e.spawnWeight = Math.max(0, Number(patch.spawnWeight) ?? e.spawnWeight);
    if (patch.tip !== undefined) e.tip = String(patch.tip);
    if (patch.enabled !== undefined) e.enabled = Boolean(patch.enabled);

    this._recordAuditLog({
      actor: 'STORE_ADMIN_13',
      action: 'ENEMY_TUNE',
      entityType: 'ENEMY',
      entityId: e.id,
      severity: before.enabled !== e.enabled ? 'WARN' : 'INFO',
      summary: `Tuned enemy ${e.name} (${e.id}): HP=${e.hp}, SPD=${e.speed}, Weight=${e.spawnWeight}.`,
      before,
      after: { name: e.name, hp: e.hp, speed: e.speed, damage: e.damage, spawnWeight: e.spawnWeight, enabled: e.enabled },
    });
    this._notify('admin:enemies');
    return { ok: true, enemy: deepClone(e) };
  }

  async adminDeleteEnemy(id) {
    const idx = this.db.enemies.findIndex((e) => e.id === id);
    if (idx < 0) return { ok: false, reason: 'not_found' };
    const [removed] = this.db.enemies.splice(idx, 1);
    this._recordAuditLog({
      actor: 'STORE_ADMIN_13',
      action: 'ENEMY_DELETE',
      entityType: 'ENEMY',
      entityId: id,
      severity: 'CRITICAL',
      summary: `Purged hostile definition ${removed.name} (${id}) from wave tables.`,
      before: { id: removed.id, name: removed.name, hp: removed.hp },
      after: null,
    });
    this._notify('admin:enemies');
    return { ok: true };
  }

  // --- Admin Module 4: Item Management CRUD ---
  async adminListItems({ type = 'all', rarity = 'all', search = '', sortBy = 'dropWeight', sortDir = 'desc', page = 1, pageSize = 8 } = {}) {
    return this._simulate(
      'admin-items',
      () => {
        let rows = [...this.db.items];
        if (type !== 'all') rows = rows.filter((it) => it.type === type);
        if (rarity !== 'all') rows = rows.filter((it) => it.rarity === rarity);
        rows = applySearchFilter(rows, search, ['id', 'name', 'type', 'rarity', 'statsLabel']);
        rows = applySort(rows, sortBy, sortDir);
        return paginate(rows, page, pageSize);
      },
      () => ({ items: [], total: 0, page: 1, pageSize, totalPages: 1 })
    );
  }

  async adminCreateItem(data = {}) {
    const id = (data.id || `item_${this._nextSeq++}`).toLowerCase().replace(/[^a-z0-9_]/g, '_');
    if (this.db.items.some((it) => it.id === id)) return { ok: false, reason: 'duplicate_id' };
    const created = {
      id,
      name: String(data.name || 'Spare Scanner Battery').trim(),
      type: data.type || 'consumable',
      weaponId: data.weaponId || null,
      rarity: data.rarity || 'common',
      w: clampInt(data.w, 1, 4, 1),
      h: clampInt(data.h, 1, 3, 1),
      stackable: data.stackable !== undefined ? Boolean(data.stackable) : true,
      maxStack: Math.max(1, Number(data.maxStack) || 5),
      quantity: 1,
      valueStamps: Math.max(1, Number(data.valueStamps) || 10),
      dropWeight: Math.max(1, Number(data.dropWeight) || 18),
      spriteUrl: data.spriteUrl || '/assets/sprites/hud_stamps_suki.png',
      description: String(data.description || 'Added to Puregold Attache Locker supply catalog.'),
      statsLabel: String(data.statsLabel || 'SUPPLY ITEM'),
      enabled: data.enabled !== undefined ? Boolean(data.enabled) : true,
    };
    this.db.items.unshift(created);
    this._recordAuditLog({
      actor: 'STORE_ADMIN_13',
      action: 'ITEM_CREATE',
      entityType: 'ITEM',
      entityId: created.id,
      severity: 'INFO',
      summary: `Created item ${created.name} (${created.w}x${created.h}, ${created.rarity}).`,
      before: null,
      after: { id: created.id, name: created.name, w: created.w, h: created.h, valueStamps: created.valueStamps },
    });
    this._notify('admin:items');
    return { ok: true, item: deepClone(created) };
  }

  async adminUpdateItem(id, patch = {}) {
    const it = this.db.items.find((entry) => entry.id === id);
    if (!it) return { ok: false, reason: 'not_found' };
    const before = { name: it.name, rarity: it.rarity, w: it.w, h: it.h, valueStamps: it.valueStamps, dropWeight: it.dropWeight, enabled: it.enabled };
    if (patch.name !== undefined) it.name = String(patch.name).trim() || it.name;
    if (patch.type !== undefined) it.type = patch.type;
    if (patch.rarity !== undefined) it.rarity = patch.rarity;
    if (patch.w !== undefined) it.w = clampInt(patch.w, 1, 4, it.w);
    if (patch.h !== undefined) it.h = clampInt(patch.h, 1, 3, it.h);
    if (patch.valueStamps !== undefined) it.valueStamps = Math.max(1, Number(patch.valueStamps) || it.valueStamps);
    if (patch.dropWeight !== undefined) it.dropWeight = Math.max(0, Number(patch.dropWeight) ?? it.dropWeight);
    if (patch.statsLabel !== undefined) it.statsLabel = String(patch.statsLabel);
    if (patch.description !== undefined) it.description = String(patch.description);
    if (patch.enabled !== undefined) it.enabled = Boolean(patch.enabled);

    this._recordAuditLog({
      actor: 'STORE_ADMIN_13',
      action: 'ITEM_UPDATE',
      entityType: 'ITEM',
      entityId: it.id,
      severity: 'INFO',
      summary: `Updated item ${it.name} (${it.id}): Value=${it.valueStamps} ★, DropWeight=${it.dropWeight}.`,
      before,
      after: { name: it.name, rarity: it.rarity, w: it.w, h: it.h, valueStamps: it.valueStamps, dropWeight: it.dropWeight, enabled: it.enabled },
    });
    this._notify('admin:items');
    return { ok: true, item: deepClone(it) };
  }

  async adminDeleteItem(id) {
    const idx = this.db.items.findIndex((it) => it.id === id);
    if (idx < 0) return { ok: false, reason: 'not_found' };
    const [removed] = this.db.items.splice(idx, 1);
    this.db.inventoryGrid.placements = this.db.inventoryGrid.placements.filter((pl) => pl.itemId !== id);
    this._recordAuditLog({
      actor: 'STORE_ADMIN_13',
      action: 'ITEM_DELETE',
      entityType: 'ITEM',
      entityId: id,
      severity: 'WARN',
      summary: `Removed item ${removed.name} (${id}) from store catalog.`,
      before: { id: removed.id, name: removed.name },
      after: null,
    });
    this._notify('admin:items');
    return { ok: true };
  }

  // --- Admin Module 5: Player Management ---
  async adminListPlayers({ status = 'all', region = 'all', search = '', sortBy = 'bestTimeSec', sortDir = 'desc', page = 1, pageSize = 8 } = {}) {
    return this._simulate(
      'admin-players',
      () => {
        let rows = [...this.db.players];
        if (status !== 'all') rows = rows.filter((p) => p.status === status);
        if (region !== 'all') rows = rows.filter((p) => p.region === region);
        rows = applySearchFilter(rows, search, ['id', 'badge', 'callsign', 'name', 'role', 'region']);
        rows = applySort(rows, sortBy, sortDir);
        return paginate(rows, page, pageSize);
      },
      () => ({ items: [], total: 0, page: 1, pageSize, totalPages: 1 })
    );
  }

  async adminGetPlayerDetail(playerId) {
    return this._simulate(
      'admin-players',
      () => {
        const player = this.db.players.find((p) => p.id === playerId);
        if (!player) return null;
        return {
          player,
          runs: this.db.runs.filter((r) => r.playerId === playerId).slice(0, 10),
          transactions: this.db.transactions.filter((t) => t.playerId === playerId).slice(0, 10),
        };
      },
      null
    );
  }

  async adminUpdatePlayer(playerId, patch = {}) {
    const p = this.db.players.find((entry) => entry.id === playerId);
    if (!p) return { ok: false, reason: 'not_found' };
    const before = { callsign: p.callsign, role: p.role, status: p.status, region: p.region };
    if (patch.callsign !== undefined) p.callsign = String(patch.callsign).trim().toUpperCase() || p.callsign;
    if (patch.role !== undefined) p.role = String(patch.role).trim() || p.role;
    if (patch.status !== undefined) p.status = String(patch.status).toUpperCase();
    if (patch.region !== undefined) p.region = String(patch.region).toUpperCase();

    const sev =
      before.status !== p.status && p.status === 'SUSPENDED'
        ? 'CRITICAL'
        : before.status !== p.status && p.status === 'FLAGGED'
          ? 'WARN'
          : 'INFO';

    this._recordAuditLog({
      actor: 'STORE_ADMIN_13',
      action: p.status === 'SUSPENDED' ? 'ACCOUNT_SUSPEND' : 'PLAYER_UPDATE',
      entityType: 'PLAYER',
      entityId: p.id,
      severity: sev,
      summary: `Updated clerk ${p.callsign} (${p.badge}): status=${p.status}, role=${p.role}.`,
      before,
      after: { callsign: p.callsign, role: p.role, status: p.status, region: p.region },
    });
    this._notify('admin:players');
    return { ok: true, player: deepClone(p) };
  }

  async adminAdjustPlayerStamps(playerId, delta, reason = 'Manual Store Adjustment') {
    const p = this.db.players.find((entry) => entry.id === playerId);
    if (!p) return { ok: false, reason: 'not_found' };
    const change = Math.round(Number(delta) || 0);
    if (change === 0) return { ok: false, reason: 'zero_delta' };
    const prev = p.stamps;
    p.stamps = Math.max(0, prev + change);

    const tx = this._recordTransaction({
      playerId: p.id,
      type: 'ADMIN_GRANT',
      currency: 'STAMPS',
      amount: p.stamps - prev,
      balanceAfter: p.stamps,
      label: `Admin Adjustment: ${reason}`,
    });

    this._recordAuditLog({
      actor: 'STORE_ADMIN_13',
      action: change > 0 ? 'STAMP_GRANT' : 'STAMP_DEDUCT',
      entityType: 'PLAYER',
      entityId: p.id,
      severity: change < 0 ? 'WARN' : 'INFO',
      summary: `${change > 0 ? 'Granted' : 'Deducted'} ${Math.abs(change)} Stamps for ${p.callsign} (${reason}).`,
      before: { stamps: prev },
      after: { stamps: p.stamps },
    });

    if (p.id === this.db.currentPlayerId) {
      this._syncLocalPlayerToRunState(prev);
    }
    this._notify('admin:players:stamps');
    return { ok: true, player: deepClone(p), transaction: deepClone(tx) };
  }

  // --- Admin Module 6: Economy Management ---
  async adminGetEconomy() {
    return this._simulate(
      'admin-economy',
      () => {
        const totalMinted = this.db.economyDailySeries.reduce((s, d) => s + d.minted, 0);
        const totalBurned = this.db.economyDailySeries.reduce((s, d) => s + d.burned, 0);
        return {
          config: this.db.economyConfig,
          dailySeries: this.db.economyDailySeries,
          metrics: {
            totalMinted14d: totalMinted,
            totalBurned14d: totalBurned,
            netInflation14d: totalMinted - totalBurned,
            sinkRatioPct: totalMinted ? Math.round((totalBurned / totalMinted) * 100) : 0,
            circulatingSupply: this.db.players.reduce((s, p) => s + p.stamps, 0),
          },
          sourcesSinks: [
            { label: 'Shift Time Payouts', value: Math.round(totalMinted * 0.56), color: '#a3e635' },
            { label: 'Boss & Floor Clears', value: Math.round(totalMinted * 0.28), color: '#facc15' },
            { label: 'Daily & Achievements', value: Math.round(totalMinted * 0.16), color: '#38bdf8' },
            { label: 'Permanent Perks (Sink)', value: Math.round(totalBurned * 0.84), color: '#dc2626' },
            { label: 'Flagged Clawbacks', value: Math.round(totalBurned * 0.16), color: '#fb923c' },
          ],
          recentTransactions: this.db.transactions.slice(0, 12),
        };
      },
      () => ({
        config: this.db.economyConfig,
        dailySeries: [],
        metrics: { totalMinted14d: 0, totalBurned14d: 0, netInflation14d: 0, sinkRatioPct: 0, circulatingSupply: 0 },
        sourcesSinks: [],
        recentTransactions: [],
      })
    );
  }

  async adminUpdateEconomyConfig(patch = {}) {
    const cfg = this.db.economyConfig;
    const before = deepClone(cfg);
    if (patch.manualSpinCost !== undefined) cfg.manualSpinCost = Math.max(10, Math.min(120, Math.round(Number(patch.manualSpinCost) || 40)));
    if (patch.rerollCost !== undefined) cfg.rerollCost = Math.max(5, Math.min(80, Math.round(Number(patch.rerollCost) || 15)));
    if (patch.stampMultiplier !== undefined) cfg.stampMultiplier = Number(Math.max(0.5, Math.min(3.0, Number(patch.stampMultiplier) || 1)).toFixed(2));
    if (patch.dailyBonusMultiplier !== undefined) cfg.dailyBonusMultiplier = Number(Math.max(0.5, Math.min(3.0, Number(patch.dailyBonusMultiplier) || 1)).toFixed(2));
    if (patch.chestDropMultiplier !== undefined) cfg.chestDropMultiplier = Number(Math.max(0.5, Math.min(3.0, Number(patch.chestDropMultiplier) || 1)).toFixed(2));
    if (patch.doubleStampsEvent !== undefined) cfg.doubleStampsEvent = Boolean(patch.doubleStampsEvent);
    if (patch.maintenanceBanner !== undefined) cfg.maintenanceBanner = String(patch.maintenanceBanner).trim().slice(0, 120);

    this._recordAuditLog({
      actor: 'FINANCE_LIM',
      action: 'ECONOMY_UPDATE',
      entityType: 'ECONOMY',
      entityId: 'economyConfig',
      severity: 'WARN',
      summary: `Updated live POS economy rates (Spin=${cfg.manualSpinCost}cr, Reroll=${cfg.rerollCost}cr, StampMult=${cfg.stampMultiplier}x).`,
      before,
      after: deepClone(cfg),
    });
    this._notify('admin:economy');
    return { ok: true, config: deepClone(cfg) };
  }

  async adminResetEconomyConfig() {
    const before = deepClone(this.db.economyConfig);
    this.db.economyConfig = {
      manualSpinCost: 40,
      rerollCost: 15,
      stampMultiplier: 1.0,
      dailyBonusMultiplier: 1.0,
      chestDropMultiplier: 1.0,
      doubleStampsEvent: false,
      autoApproveFlags: false,
      maintenanceBanner: '',
    };
    this._recordAuditLog({
      actor: 'FINANCE_LIM',
      action: 'ECONOMY_RESET',
      entityType: 'ECONOMY',
      entityId: 'economyConfig',
      severity: 'WARN',
      summary: 'Restored Puregold Branch #13 economy tuning parameters to baseline defaults.',
      before,
      after: deepClone(this.db.economyConfig),
    });
    this._notify('admin:economy');
    return { ok: true, config: deepClone(this.db.economyConfig) };
  }

  // --- Admin Module 7: Game Balancing Analytics ---
  async adminGetBalancingAnalytics() {
    return this._simulate(
      'admin-balancing',
      () => {
        const weaponPoints = this.db.weapons.map((w) => ({
          id: w.id,
          label: w.name,
          x: w.pickRatePct,
          y: w.winRatePct,
          dps: w.avgDps,
          enabled: w.enabled,
        }));

        const floorMortality = STORE_FLOOR_ORDER.map((fid) => {
          const allOnFloor = this.db.runs.filter((r) => r.floorsVisited.includes(fid));
          const diedHere = this.db.runs.filter((r) => r.finalFloorId === fid);
          const wipeRatePct = allOnFloor.length
            ? Math.round((diedHere.length / allOnFloor.length) * 100)
            : 25;
          return {
            floorId: fid,
            code: STORE_FLOORS[fid].code,
            label: `${STORE_FLOORS[fid].code} ${STORE_FLOORS[fid].name.split(' ')[0]}`,
            fullName: STORE_FLOORS[fid].name,
            wipeRatePct,
            runsReached: allOnFloor.length,
          };
        });

        const enemyLethality = [...this.db.enemies]
          .sort((a, b) => b.lethalityPct - a.lethalityPct)
          .slice(0, 8)
          .map((e) => ({
            id: e.id,
            name: e.name,
            category: e.category,
            lethalityPct: e.lethalityPct,
            hp: e.hp,
            speed: e.speed,
            spawnWeight: e.spawnWeight,
          }));

        return {
          weaponPoints,
          floorMortality,
          enemyLethality,
        };
      },
      () => ({ weaponPoints: [], floorMortality: [], enemyLethality: [] })
    );
  }

  // --- Admin Module 8: Audit Logs ---
  async adminListAuditLogs({
    actor = 'all',
    action = 'all',
    entityType = 'all',
    severity = 'all',
    search = '',
    sortBy = 'timestamp',
    sortDir = 'desc',
    page = 1,
    pageSize = 8,
  } = {}) {
    return this._simulate(
      'admin-audit',
      () => {
        let rows = [...this.db.auditLogs];
        const actors = [...new Set(rows.map((r) => r.actor))];
        const actions = [...new Set(rows.map((r) => r.action))];
        if (actor !== 'all') rows = rows.filter((r) => r.actor === actor);
        if (action !== 'all') rows = rows.filter((r) => r.action === action);
        if (entityType !== 'all') rows = rows.filter((r) => r.entityType === entityType);
        if (severity !== 'all') rows = rows.filter((r) => r.severity === severity);
        rows = applySearchFilter(rows, search, ['id', 'actor', 'action', 'entityType', 'entityId', 'summary']);
        rows = applySort(rows, sortBy, sortDir);
        return {
          ...paginate(rows, page, pageSize),
          facets: { actors, actions },
        };
      },
      () => ({ items: [], total: 0, page: 1, pageSize, totalPages: 1, facets: { actors: [], actions: [] } })
    );
  }

  async resetMockDatabase() {
    this.db = createInitialMockDatabase();
    this._stateModes.clear();
    if (this._runState) {
      this._syncLocalPlayerToRunState(this._runState.stamps);
    }
    this._notify('db:reset');
    return { ok: true };
  }
}

export function createGameDataService(options = {}) {
  return new GameDataService(options);
}
