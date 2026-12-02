import Phaser from 'phaser';
import { VIEWPORT_CONFIG } from '../config/catalog.js';
import { ArenaScene } from './ArenaScene.js';

/**
 * Bootstraps the Phaser 4.2.1 game instance for Midnight Markdown and connects
 * shared EventBus & RunState references via both registry and scene constructor/data.
 *
 * @param {object} options
 * @param {HTMLElement|string} [options.parent]
 * @param {import('../state/events.js').EventBus} options.bus
 * @param {object} [options.runState]
 * @returns {{ game: Phaser.Game, getScene: () => ArenaScene | null }}
 */
export function createGame({ parent, bus, runState } = {}) {
  const arenaScene = new ArenaScene({ bus, runState });

  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    width: VIEWPORT_CONFIG.width,
    height: VIEWPORT_CONFIG.height,
    backgroundColor: '#f1ead8',
    audio: {
      disableWebAudio: false,
    },
    input: {
      activePointers: 3,
    },
    render: {
      antialias: true,
      roundPixels: false,
    },
    scale: {
      mode: Phaser.Scale.EXPAND,
      autoCenter: Phaser.Scale.CENTER_BOTH,
    },
    physics: {
      default: 'arcade',
      arcade: {
        debug: false,
        overlapBias: 24,
      },
    },
    callbacks: {
      preBoot: (bootingGame) => {
        bootingGame.registry.set('bus', bus);
        bootingGame.registry.set('runState', runState);
      },
    },
    scene: [arenaScene],
  });

  // Ensure registry has references immediately after construction
  game.registry.set('bus', bus);
  game.registry.set('runState', runState);

  return {
    game,
    getScene() {
      return game.scene.getScene('ArenaScene') || arenaScene || null;
    },
  };
}
