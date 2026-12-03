import { describe, expect, it } from 'vitest';
import { DRAFT_CONFIG } from '../src/config/catalog.js';
import { EventBus, EVENTS } from '../src/state/events.js';
import { RunState } from '../src/state/runState.js';
import { createWorkOrder, getWorkOrderMarker } from '../src/state/workOrders.js';

function enterDepartment(floorId, seed = 'march-3') {
  const bus = new EventBus();
  const state = new RunState(bus);
  state.startRun('cart', { seed });
  bus.emit(EVENTS.INTRO_COMPLETED);
  bus.emit(EVENTS.FLOOR_CHANGED, { floorId, floorNumber: 2, bonusCredits: 0, healAmount: 0 });
  return { state, bus };
}

describe('department work orders', () => {
  it('makes floor routes distinct and reproduces later objectives from the same seed', () => {
    expect(createWorkOrder(1, 'main_market', 1)).toBeNull();
    expect(createWorkOrder(1, 'cold_storage', 2).rule.id).toBe('stocktake');
    expect(createWorkOrder(1, 'stockroom', 2).rule.id).toBe('clearance');
    expect(createWorkOrder('march-3', 'wet_produce', 5))
      .toEqual(createWorkOrder('march-3', 'wet_produce', 5));
    const orders = Array.from({ length: 16 }, (_, seed) => createWorkOrder(seed, 'wet_produce', 5));
    expect(new Set(orders.map(({ rule }) => rule.id)).size).toBe(2);
    expect(new Set(orders.map(({ markers }) => markers[0].name)).size).toBeGreaterThan(1);
  });

  it('requires three uninterrupted holds and grants the stocktake payout once', () => {
    const { state, bus } = enterDepartment('cold_storage');
    bus.emit(EVENTS.PLAYER_DAMAGED, { damage: 40 });
    const initialHp = state.hp;
    const initialCredits = state.credits;
    expect(state.startWorkOrder()).toBe(true);
    expect(state.startWorkOrder()).toBe(false);

    const marker = getWorkOrderMarker(state.workOrder);
    state.advanceWorkOrder(900, marker);
    state.advanceWorkOrder(100, { x: marker.x + 100, y: marker.y });
    state.advanceWorkOrder(400, marker);
    expect(state.getSnapshot().workOrder.progress).toBe(0);
    state.advanceWorkOrder(800, marker);
    expect(state.getSnapshot().workOrder.progress).toBe(1);

    for (let scan = 0; scan < 2; scan += 1) {
      state.advanceWorkOrder(1200, getWorkOrderMarker(state.workOrder));
    }
    state.advanceWorkOrder(1000, marker);
    expect(state.getSnapshot().workOrder.status).toBe('complete');
    expect(state.getSnapshot().workOrdersCompleted).toBe(1);
    expect(state.getSnapshot().lastWorkOrder).toMatchObject({ title: 'Stocktake', outcome: 'complete', progress: 3 });
    expect(state.credits).toBe(initialCredits + 24);
    expect(state.hp).toBe(initialHp + 18);
  });

  it('counts kills inside the clearance zone and stops the clock during a draft', () => {
    const { state, bus } = enterDepartment('stockroom');
    expect(state.startWorkOrder()).toBe(true);
    const marker = getWorkOrderMarker(state.workOrder);
    const defeat = (x, y) => bus.emit(EVENTS.ENEMY_DEFEATED, { type: 'expired_can', credits: 0, xp: 0, x, y });
    state.openDraft();
    state.advanceWorkOrder(33000, marker);
    defeat(marker.x, marker.y);
    expect(state.getSnapshot().workOrder).toMatchObject({ progress: 0, remainingSec: 32 });
    state.pickDraftChoice(0);
    defeat(marker.x, marker.y + marker.radius + 1);
    expect(state.getSnapshot().workOrder.progress).toBe(0);

    const initialCredits = state.credits;
    for (let index = 0; index < 5; index += 1) defeat(marker.x, marker.y);
    expect(state.getSnapshot().workOrder).toMatchObject({ status: 'complete', progress: 4 });
    expect(state.credits).toBe(initialCredits + DRAFT_CONFIG.manualSpinCost);
  });

  it('expires without a reward and discards in-progress work on floor change or restart', () => {
    const { state, bus } = enterDepartment('stockroom');
    const initialCredits = state.credits;
    state.startWorkOrder();
    state.advanceWorkOrder(32000, { x: 320, y: 320 });
    expect(state.getSnapshot().workOrder.status).toBe('failed');
    expect(state.getSnapshot().lastWorkOrder).toMatchObject({ title: 'Clearance Rush', outcome: 'expired' });
    expect(state.startWorkOrder()).toBe(false);
    expect(state.credits).toBe(initialCredits);
    bus.emit(EVENTS.FLOOR_CHANGED, { floorId: 'wet_produce', floorNumber: 3 });
    state.startWorkOrder();
    bus.emit(EVENTS.FLOOR_CHANGED, { floorId: 'main_market', floorNumber: 4 });
    expect(state.getSnapshot().workOrder).toBeNull();
    expect(state.getSnapshot().lastWorkOrder.outcome).toBe('left_behind');
    state.startRun('cart', { seed: 'march-3' });
    expect(state.getSnapshot()).toMatchObject({ workOrder: null, workOrdersCompleted: 0, lastWorkOrder: null });
  });
});
