import { EVENTS } from '../../state/events.js';
import {
  WORK_ORDER_BOARD,
  getWorkOrderMarker,
  isInWorkOrderZone,
} from '../../state/workOrders.js';

const ACCENT = 0xfde047;
const ACCEPT_ORDER = 'Accept work order';
const SIGN_STYLE = {
  fontFamily: 'IBM Plex Mono, monospace',
  fontSize: '12px',
  fontStyle: 'bold',
  align: 'center',
  color: '#fde047',
  backgroundColor: '#0b0c0a',
  padding: { x: 7, y: 4 },
};

export class WorkOrderSystem {
  constructor(scene) {
    this.scene = scene;
  }

  enter() {
    const { scene } = this;
    const order = scene.runState?.workOrder;
    if (!order) return;
    const { x, y } = WORK_ORDER_BOARD;
    this.board = scene.add.text(x, y - 8, `WORK ORDER\n${order.rule.title.toUpperCase()}`, SIGN_STYLE)
      .setOrigin(0.5, 1).setDepth(36);
    this.board.setInteractive?.({ useHandCursor: true });
    this.board.on?.('pointerdown', () => this.interact());
    this.boardMark = scene.add.graphics().setDepth(5);
    this.boardMark.lineStyle(2, ACCENT, 0.9);
    this.boardMark.strokeRect(x - 10, y - 8, 20, 16);
    this.boardMark.lineBetween(x - 5, y, x + 5, y);
  }

  clear() {
    this.clearPrompt();
    this.board?.destroy();
    this.boardMark?.destroy();
    this.markerLabel?.destroy();
    this.markerRing?.destroy();
    this.markerFill?.destroy();
    this.board = this.boardMark = this.markerLabel = this.markerRing = this.markerFill = null;
    this.markerKey = null;
    this.markerPositionKey = null;
  }

  clearPrompt() {
    if (!this.nearBoard) return;
    this.nearBoard = false;
    const { scene } = this;
    if (scene.runState?.worldInteraction?.actionLabel === ACCEPT_ORDER) {
      scene.bus?.emit(EVENTS.WORLD_INTERACTION_CHANGED, null);
    }
  }

  interact() {
    const { scene } = this;
    if (!this.board || !scene.combatActive || scene.isPaused ||
        !isInWorkOrderZone(WORK_ORDER_BOARD, scene.player) || !scene.runState.startWorkOrder()) return false;
    this.clearPrompt();
    this.board.destroy();
    this.boardMark.destroy();
    this.board = this.boardMark = null;
    scene.sfx.playFlashlightClick();
    this.renderMarker(getWorkOrderMarker(scene.runState.workOrder));
    return true;
  }

  update(deltaMs) {
    const { scene } = this;
    const order = scene.runState?.workOrder;
    if (order?.status === 'available' && this.board) {
      const near = isInWorkOrderZone(WORK_ORDER_BOARD, scene.player);
      if (near && !this.nearBoard) {
        this.nearBoard = true;
        scene.bus?.emit(EVENTS.WORLD_INTERACTION_CHANGED, {
          label: order.rule.title,
          actionLabel: ACCEPT_ORDER,
          ready: true,
        });
      } else if (!near) {
        this.clearPrompt();
      }
    }
    if (order?.status === 'active') scene.runState.advanceWorkOrder(deltaMs, scene.player);
    if (order) this.renderMarker(getWorkOrderMarker(order));
  }

  renderMarker(marker) {
    if (!marker) {
      if (this.markerKey) {
        this.markerLabel.setVisible(false);
        this.markerRing.clear();
        this.markerFill.clear();
        this.markerKey = null;
        this.markerPositionKey = null;
      }
      return;
    }
    const { x, y, radius, label, fill } = marker;
    const segments = Math.floor(fill * 12);
    const positionKey = `${x}:${y}`;
    const key = `${positionKey}:${segments}`;
    if (key === this.markerKey) return;
    this.markerKey = key;

    if (!this.markerRing) this.markerRing = this.scene.add.graphics().setDepth(35.75);
    if (!this.markerFill) this.markerFill = this.scene.add.graphics().setDepth(5);
    if (!this.markerLabel) {
      this.markerLabel = this.scene.add.text(x, y, '', SIGN_STYLE).setOrigin(0.5, 1).setDepth(36);
    }
    const ring = this.markerRing;
    ring.clear();
    ring.lineStyle(1, ACCENT, 0.78);
    ring.strokeCircle(x, y, radius);
    const barLeft = x - 30;
    const barTop = y + radius + 8;
    ring.fillStyle(0x12130d, 0.9);
    ring.fillRect(barLeft, barTop, 60, 5);
    ring.fillStyle(ACCENT, 0.92);
    ring.fillRect(barLeft, barTop, 5 * segments, 5);
    if (positionKey !== this.markerPositionKey) {
      this.markerPositionKey = positionKey;
      this.markerFill.clear();
      this.markerFill.fillStyle(ACCENT, 0.13);
      this.markerFill.fillCircle(x, y, radius);
      this.markerLabel.setPosition(x, y - radius - 5);
      this.markerLabel.setText(label);
      this.markerLabel.setVisible(true);
    }
  }
}
