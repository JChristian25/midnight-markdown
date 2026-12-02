/**
 * Shared data contracts, simulated repository modes, and reusable query/sort/pagination
 * helpers designed so mock providers can later be swapped seamlessly for REST or
 * Microsoft SQL Server API adapters without changing any UI module.
 */

export const DATA_STATES = {
  NORMAL: 'normal',
  LOADING: 'loading',
  EMPTY: 'empty',
  ERROR: 'error',
};

/**
 * Case-insensitive multi-field search filter.
 * @template T
 * @param {T[]} items
 * @param {string} [query]
 * @param {Array<string | ((item: T) => unknown)>} [fields]
 * @returns {T[]}
 */
export function applySearchFilter(items, query = '', fields = []) {
  const list = Array.isArray(items) ? items : [];
  const normalized = String(query ?? '').trim().toLowerCase();
  if (!normalized || !Array.isArray(fields) || fields.length === 0) {
    return list;
  }

  return list.filter((item) =>
    fields.some((field) => {
      const raw =
        typeof field === 'function'
          ? field(item)
          : getNestedValue(item, field);
      if (raw === null || raw === undefined) return false;
      if (Array.isArray(raw)) {
        return raw.some((entry) => String(entry).toLowerCase().includes(normalized));
      }
      return String(raw).toLowerCase().includes(normalized);
    })
  );
}

/**
 * Resolves dotted field paths safely for sorting & search.
 */
export function getNestedValue(obj, path) {
  if (!obj || typeof obj !== 'object' || !path) return undefined;
  if (!String(path).includes('.')) return obj[path];
  return String(path)
    .split('.')
    .reduce((acc, part) => (acc && typeof acc === 'object' ? acc[part] : undefined), obj);
}

/**
 * Sorts a shallow copy of `items` by a field or accessor function.
 * @template T
 * @param {T[]} items
 * @param {string | ((item: T) => unknown)} [sortBy]
 * @param {'asc' | 'desc'} [sortDir]
 * @returns {T[]}
 */
export function applySort(items, sortBy = '', sortDir = 'desc') {
  const list = Array.isArray(items) ? [...items] : [];
  if (!sortBy) return list;

  const dir = sortDir === 'asc' ? 1 : -1;
  return list.sort((a, b) => {
    const va = typeof sortBy === 'function' ? sortBy(a) : getNestedValue(a, sortBy);
    const vb = typeof sortBy === 'function' ? sortBy(b) : getNestedValue(b, sortBy);

    if (va === vb) return 0;
    if (va === null || va === undefined) return 1;
    if (vb === null || vb === undefined) return -1;

    if (typeof va === 'number' && typeof vb === 'number') {
      return (va - vb) * dir;
    }

    const da = typeof va === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(va) ? Date.parse(va) : NaN;
    const db = typeof vb === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(vb) ? Date.parse(vb) : NaN;
    if (Number.isFinite(da) && Number.isFinite(db)) {
      return (da - db) * dir;
    }

    return String(va).localeCompare(String(vb), undefined, { numeric: true, sensitivity: 'base' }) * dir;
  });
}

/**
 * Paginates an array safely, clamping out-of-range page numbers.
 * @template T
 * @param {T[]} items
 * @param {number} [page]
 * @param {number} [pageSize]
 * @returns {{ items: T[], total: number, page: number, pageSize: number, totalPages: number }}
 */
export function paginate(items, page = 1, pageSize = 10) {
  const list = Array.isArray(items) ? items : [];
  const safeSize = Math.max(1, Math.floor(Number(pageSize) || 10));
  const total = list.length;
  const totalPages = Math.max(1, Math.ceil(total / safeSize));
  const safePage = Math.max(1, Math.min(totalPages, Math.floor(Number(page) || 1)));
  const start = (safePage - 1) * safeSize;
  return {
    items: list.slice(start, start + safeSize),
    total,
    page: safePage,
    pageSize: safeSize,
    totalPages,
  };
}

/**
 * Deep clone helper preserving JSON structures.
 */
export function deepClone(value) {
  if (Array.isArray(value)) return value.map((v) => deepClone(v));
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = deepClone(v);
    }
    return out;
  }
  return value;
}

/**
 * @typedef {Object} IPlayerRepository
 * @property {() => Promise<object>} getCurrentProfile
 * @property {(patch: object) => Promise<object>} updateProfile
 * @property {(playerId?: string) => Promise<object[]>} getFloorMastery
 *
 * @typedef {Object} ILeaderboardRepository
 * @property {(query?: object) => Promise<object>} getLeaderboard
 *
 * @typedef {Object} IRunRepository
 * @property {(query?: object) => Promise<object>} getRunHistory
 * @property {(runId: string) => Promise<object | null>} getRunById
 *
 * @typedef {Object} IInventoryRepository
 * @property {() => Promise<object>} getInventory
 * @property {(placementId: string, col: number, row: number) => Promise<object>} moveInventoryItem
 * @property {(placementId: string) => Promise<object>} rotateInventoryItem
 * @property {() => Promise<object>} autoPackInventory
 * @property {(placementId: string) => Promise<object>} equipInventoryWeapon
 * @property {(placementId: string) => Promise<object>} consumeInventoryItem
 * @property {(placementId: string) => Promise<object>} salvageInventoryItem
 *
 * @typedef {Object} IAchievementRepository
 * @property {(query?: object) => Promise<object>} getAchievements
 * @property {(id: string) => Promise<object>} claimAchievement
 *
 * @typedef {Object} IChallengeRepository
 * @property {() => Promise<object>} getDailyChallenges
 * @property {(id: string) => Promise<object>} claimDailyChallenge
 * @property {(id: string) => Promise<object>} rerollDailyChallenge
 * @property {(id: string, delta?: number) => Promise<object>} advanceDailyChallenge
 * @property {(day: number) => Promise<object>} claimStreakMilestone
 *
 * @typedef {Object} ITransactionRepository
 * @property {(query?: object) => Promise<object>} getTransactions
 *
 * @typedef {Object} IAnalyticsRepository
 * @property {(query?: object) => Promise<object>} getPlayerAnalytics
 *
 * @typedef {Object} IAdminRepository
 * @property {() => Promise<object>} getAdminOverview
 * @property {(key: string, value: unknown) => Promise<object>} toggleOpsSetting
 * @property {(query?: object) => Promise<object>} adminListWeapons
 * @property {(data: object) => Promise<object>} adminCreateWeapon
 * @property {(id: string, patch: object) => Promise<object>} adminUpdateWeapon
 * @property {(id: string) => Promise<object>} adminDeleteWeapon
 * @property {(query?: object) => Promise<object>} adminListEnemies
 * @property {(data: object) => Promise<object>} adminCreateEnemy
 * @property {(id: string, patch: object) => Promise<object>} adminUpdateEnemy
 * @property {(id: string) => Promise<object>} adminDeleteEnemy
 * @property {(query?: object) => Promise<object>} adminListItems
 * @property {(data: object) => Promise<object>} adminCreateItem
 * @property {(id: string, patch: object) => Promise<object>} adminUpdateItem
 * @property {(id: string) => Promise<object>} adminDeleteItem
 * @property {(query?: object) => Promise<object>} adminListPlayers
 * @property {(playerId: string) => Promise<object>} adminGetPlayerDetail
 * @property {(playerId: string, patch: object) => Promise<object>} adminUpdatePlayer
 * @property {(playerId: string, delta: number, reason?: string) => Promise<object>} adminAdjustPlayerStamps
 * @property {() => Promise<object>} adminGetEconomy
 * @property {(patch: object) => Promise<object>} adminUpdateEconomyConfig
 * @property {() => Promise<object>} adminResetEconomyConfig
 * @property {() => Promise<object>} adminGetBalancingAnalytics
 *
 * @typedef {Object} IAuditRepository
 * @property {(query?: object) => Promise<object>} adminListAuditLogs
 */
