import { describe, expect, it } from 'vitest';
import { STORE_FLOORS, WEAPONS } from '../src/config/catalog.js';
import { DATA_STATES } from '../src/data/contracts.js';
import { createGameDataService } from '../src/data/dataService.js';
import { EventBus } from '../src/state/events.js';
import { RunState } from '../src/state/runState.js';

describe('GameDataService relational integrity, RE4 inventory, RunState bridge & Store #13 Admin CRUD', () => {
  it('maintains relational foreign keys and zero-overlap 10x6 spatial grid placements', async () => {
    const svc = createGameDataService({ latencyMs: 0 });
    const playerIds = new Set(svc.db.players.map((p) => p.id));
    const itemIds = new Set(svc.db.items.map((i) => i.id));

    expect(playerIds.has(svc.db.currentPlayerId)).toBe(true);

    for (const run of svc.db.runs) {
      expect(playerIds.has(run.playerId)).toBe(true);
      expect(WEAPONS[run.starterWeaponId]).toBeTruthy();
      expect(STORE_FLOORS[run.finalFloorId]).toBeTruthy();
    }

    for (const tx of svc.db.transactions) {
      expect(playerIds.has(tx.playerId)).toBe(true);
    }

    const inv = await svc.getInventory();
    const occupied = new Set();
    for (const pl of inv.placements) {
      expect(itemIds.has(pl.itemId)).toBe(true);
      expect(pl.col).toBeGreaterThanOrEqual(0);
      expect(pl.row).toBeGreaterThanOrEqual(0);
      expect(pl.col + pl.w).toBeLessThanOrEqual(inv.cols);
      expect(pl.row + pl.h).toBeLessThanOrEqual(inv.rows);
      for (let dc = 0; dc < pl.w; dc += 1) {
        for (let dr = 0; dr < pl.h; dr += 1) {
          const cellKey = `${pl.col + dc},${pl.row + dr}`;
          expect(occupied.has(cellKey)).toBe(false);
          occupied.add(cellKey);
        }
      }
    }
  });

  it('supports search, filtering, sorting, and pagination across leaderboards, runs, transactions, bestiary & audit logs', async () => {
    const svc = createGameDataService({ latencyMs: 0 });

    const lb = await svc.getLeaderboard({
      scope: 'global',
      metric: 'bestTimeSec',
      page: 1,
      pageSize: 5,
    });
    expect(lb.items).toHaveLength(5);
    expect(lb.total).toBe(svc.db.players.length);
    expect(lb.totalPages).toBeGreaterThan(1);
    expect(lb.podium).toHaveLength(3);
    expect(lb.podium[0].bestTimeSec).toBeGreaterThanOrEqual(lb.podium[1].bestTimeSec);
    expect(lb.myRow?.playerId).toBe('clerk_local');

    const runs = await svc.getRunHistory({
      playerId: 'clerk_local',
      grade: 'S',
      sortBy: 'survivalSec',
      sortDir: 'desc',
      page: 1,
      pageSize: 10,
    });
    expect(runs.items.length).toBeGreaterThan(0);
    expect(runs.items.every((r) => r.grade === 'S')).toBe(true);

    const txs = await svc.getTransactions({
      playerId: 'clerk_local',
      type: 'RUN_PAYOUT',
      page: 1,
      pageSize: 4,
    });
    expect(txs.items.length).toBeLessThanOrEqual(4);
    expect(txs.items.every((t) => t.type === 'RUN_PAYOUT')).toBe(true);

    const allBestiary = await svc.getBestiary();
    expect(allBestiary.reports.length).toBeGreaterThan(0);

    const bestiary = await svc.getBestiary({ category: 'anomaly', search: 'Mannequin' });
    expect(bestiary.entries).toHaveLength(1);
    expect(bestiary.entries[0].id).toBe('weeping_mannequin');

    const auditLogs = await svc.adminListAuditLogs({ severity: 'INFO', page: 1, pageSize: 5 });
    expect(auditLogs.items.length).toBeGreaterThan(0);
    expect(auditLogs.items.every((a) => a.severity === 'INFO')).toBe(true);
  });

  it('operates the RE4 10x6 spatial grid (move, collide, rotate, auto-pack, equip, consume, salvage) synced with RunState', async () => {
    const bus = new EventBus();
    const runState = new RunState(bus);
    const svc = createGameDataService({ latencyMs: 0 });
    svc.attachRunState(runState, bus);

    const initialStamps = runState.getSnapshot().stamps;
    expect(initialStamps).toBeGreaterThan(0);

    // Collision blocked when overlapping pl_gun at (3, 0)
    const collideRes = await svc.moveInventoryItem('pl_cart', 3, 0);
    expect(collideRes.ok).toBe(false);
    expect(collideRes.reason).toBe('collision');

    // Valid move into open bottom rows (0, 4)
    const moveRes = await svc.moveInventoryItem('pl_cart', 0, 4);
    expect(moveRes.ok).toBe(true);
    const movedCart = moveRes.inventory.placements.find((p) => p.id === 'pl_cart');
    expect(movedCart).toMatchObject({ col: 0, row: 4, w: 3, h: 2 });

    // Rotate Laser scanner (2x1 -> 1x2)
    await svc.moveInventoryItem('pl_laser', 5, 4);
    const rotRes = await svc.rotateInventoryItem('pl_laser');
    expect(rotRes.ok).toBe(true);
    const rotatedLaser = rotRes.inventory.placements.find((p) => p.id === 'pl_laser');
    expect(rotatedLaser.w).toBe(1);
    expect(rotatedLaser.h).toBe(2);

    // Auto-pack packs cleanly with zero overlaps
    const packRes = await svc.autoPackInventory();
    expect(packRes.ok).toBe(true);
    const cells = new Set();
    for (const pl of packRes.inventory.placements) {
      for (let dc = 0; dc < pl.w; dc += 1) {
        for (let dr = 0; dr < pl.h; dr += 1) {
          const key = `${pl.col + dc},${pl.row + dr}`;
          expect(cells.has(key)).toBe(false);
          cells.add(key);
        }
      }
    }

    // Equip pricing gun syncs back to RunState
    const equipRes = await svc.equipInventoryWeapon('pl_gun');
    expect(equipRes.ok).toBe(true);
    expect(runState.getSnapshot().lastStarterWeaponId).toBe('pricing_gun');

    // Cannot salvage equipped weapon
    const badSalvage = await svc.salvageInventoryItem('pl_gun');
    expect(badSalvage.ok).toBe(false);
    expect(badSalvage.reason).toBe('cannot_salvage_equipped');

    // Consume & salvage non-equipped item award Stamps & create transactions
    const consumeRes = await svc.consumeInventoryItem('pl_coffee');
    expect(consumeRes.ok).toBe(true);
    expect(runState.getSnapshot().stamps).toBe(initialStamps + consumeRes.bonusStamps);

    const salvageRes = await svc.salvageInventoryItem('pl_mop');
    expect(salvageRes.ok).toBe(true);
    expect(runState.getSnapshot().stamps).toBe(
      initialStamps + consumeRes.bonusStamps + salvageRes.stampsEarned
    );
  });

  it('claims achievements & daily directives cleanly and synchronizes Stamp payouts', async () => {
    const bus = new EventBus();
    const runState = new RunState(bus);
    const svc = createGameDataService({ latencyMs: 0 });
    svc.attachRunState(runState, bus);

    const startStamps = runState.getSnapshot().stamps;
    const achBefore = await svc.getAchievements({ status: 'claimable' });
    expect(achBefore.items.length).toBeGreaterThan(0);

    const targetAch = achBefore.items[0];
    const claimAchRes = await svc.claimAchievement(targetAch.id);
    expect(claimAchRes.ok).toBe(true);
    expect(runState.getSnapshot().stamps).toBe(startStamps + claimAchRes.payout);

    // Advance locked daily directive until claimable, claim it, and claim streak milestone
    const daily = await svc.getDailyChallenges();
    const readyDir = daily.directives.find((d) => !d.claimed && d.progress >= d.target);
    expect(readyDir).toBeTruthy();
    const claimDailyRes = await svc.claimDailyChallenge(readyDir.id);
    expect(claimDailyRes.ok).toBe(true);

    const lockedDir = daily.directives.find((d) => !d.claimed && d.progress < d.target);
    await svc.advanceDailyChallenge(lockedDir.id, 50);
    const rerollRes = await svc.rerollDailyChallenge(lockedDir.id);
    expect(rerollRes.ok).toBe(true);

    const streakRes = await svc.claimStreakMilestone(4);
    expect(streakRes.ok).toBe(true);
  });

  it('executes Store #13 Admin CRUD (weapons, enemies, items, players, economy) with Audit Log diffs & simulates loading/empty/error states', async () => {
    const bus = new EventBus();
    const runState = new RunState(bus);
    const svc = createGameDataService({ latencyMs: 0 });
    svc.attachRunState(runState, bus);

    // Weapon CRUD + Audit Log
    const createWpn = await svc.adminCreateWeapon({
      name: 'Laser Carton Cutter',
      category: 'MELEE',
      baseDamage: 22,
      cooldownMs: 700,
    });
    expect(createWpn.ok).toBe(true);
    const updateWpn = await svc.adminUpdateWeapon(createWpn.weapon.id, { baseDamage: 28 });
    expect(updateWpn.weapon.baseDamage).toBe(28);
    const delWpn = await svc.adminDeleteWeapon(createWpn.weapon.id);
    expect(delWpn.ok).toBe(true);

    // Enemy & Item CRUD
    const createEnemy = await svc.adminCreateEnemy({ name: 'Void Forklift', hp: 140, damage: 25 });
    expect(createEnemy.ok).toBe(true);
    await svc.adminUpdateEnemy(createEnemy.enemy.id, { hp: 180 });
    await svc.adminDeleteEnemy(createEnemy.enemy.id);

    const createItem = await svc.adminCreateItem({ name: 'Reserve Fuse', w: 2, h: 1, valueStamps: 15 });
    expect(createItem.ok).toBe(true);
    await svc.adminUpdateItem(createItem.item.id, { valueStamps: 20 });
    await svc.adminDeleteItem(createItem.item.id);

    // Player Stamp Adjustment & Suspend
    const prevLocalStamps = runState.getSnapshot().stamps;
    const grantRes = await svc.adminAdjustPlayerStamps('clerk_local', 75, 'Night Audit Bonus');
    expect(grantRes.ok).toBe(true);
    expect(runState.getSnapshot().stamps).toBe(prevLocalStamps + 75);

    const suspRes = await svc.adminUpdatePlayer('clerk_09', { status: 'SUSPENDED' });
    expect(suspRes.ok).toBe(true);

    // Economy update & reset
    const ecoUp = await svc.adminUpdateEconomyConfig({ manualSpinCost: 50, stampMultiplier: 1.5 });
    expect(ecoUp.config.manualSpinCost).toBe(50);
    const ecoReset = await svc.adminResetEconomyConfig();
    expect(ecoReset.config.manualSpinCost).toBe(40);

    // Audit Logs should capture every write with before/after diff
    const audit = await svc.adminListAuditLogs({ page: 1, pageSize: 20 });
    expect(audit.items.some((a) => a.entityId === createWpn.weapon.id && a.action === 'WEAPON_DELETE')).toBe(true);
    expect(audit.items.some((a) => a.entityId === 'clerk_local' && a.action === 'STAMP_GRANT')).toBe(true);
    expect(audit.items.some((a) => a.action === 'ECONOMY_RESET')).toBe(true);

    // Simulated Error / Empty / Loading states
    svc.setSimulatedState('global', DATA_STATES.EMPTY);
    const emptyLb = await svc.getLeaderboard();
    expect(emptyLb.items).toEqual([]);

    svc.setSimulatedState('global', DATA_STATES.ERROR);
    await expect(svc.getLeaderboard()).rejects.toThrow(/Simulated POS/);

    svc.setSimulatedState('global', DATA_STATES.LOADING);
    let resolved = false;
    const pendingPromise = svc.getLeaderboard().then((res) => {
      resolved = true;
      return res;
    });
    await Promise.resolve();
    expect(resolved).toBe(false);
    svc.setSimulatedState('global', DATA_STATES.NORMAL);
    const resumed = await pendingPromise;
    expect(resumed.items.length).toBeGreaterThan(0);
  });
});
