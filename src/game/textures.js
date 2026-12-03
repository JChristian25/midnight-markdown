import { STORE_FLOORS } from '../config/catalog.js';

/**
 * Procedural Phaser 4 texture generator & headless fallback sprite provider for Midnight Markdown.
 * Generates bright, high-contrast supermarket floors, top-down store fixtures, boss projectiles,
 * and fallback sprites only when not already preloaded into TextureManager.
 */

function hexToInt(hex, fallback = 0xf1ead8) {
  if (typeof hex === 'number' && Number.isFinite(hex)) return hex;
  if (typeof hex !== 'string') return fallback;
  const parsed = Number.parseInt(hex.replace('#', ''), 16);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function makeTexture(scene, key, width, height, drawFn) {
  if (scene.textures.exists(key)) return;
  const g = scene.make.graphics({ x: 0, y: 0, add: false });
  drawFn(g, width, height);
  g.generateTexture(key, width, height);
  g.destroy();
}

function drawTerrazzoSubtile(g, x, y, size, fillHex, groutHex, fleckHex, isSheen) {
  g.fillStyle(fillHex, 1);
  g.fillRect(x + 1, y + 1, size - 2, size - 2);

  // Subtle terrazzo mineral flecks
  g.fillStyle(fleckHex, 0.35);
  g.fillRect(x + 6, y + 7, 2, 2);
  g.fillRect(x + 24, y + 15, 2, 2);
  g.fillRect(x + 14, y + 29, 2, 2);
  g.fillRect(x + 31, y + 32, 2, 1);

  g.fillStyle(0xffffff, isSheen ? 0.28 : 0.14);
  g.fillRect(x + 3, y + 3, size - 8, 2);
  g.fillRect(x + 19, y + 9, 2, 2);
  g.fillRect(x + 9, y + 22, 2, 2);

  // Clean subtle grout hairline
  g.lineStyle(1, groutHex, 0.72);
  g.strokeRect(x + 0.5, y + 0.5, size - 1, size - 1);
}

function drawFloor80Texture(g, floorCfg) {
  const base = hexToInt(floorCfg.floorBase, 0xf1ead8);
  const alt = hexToInt(floorCfg.floorAlt, 0xe7dec7);
  const grout = hexToInt(floorCfg.grout, 0xd2c6ab);

  g.fillStyle(grout, 1);
  g.fillRect(0, 0, 80, 80);

  drawTerrazzoSubtile(g, 0, 0, 40, base, grout, grout, true);
  drawTerrazzoSubtile(g, 40, 0, 40, alt, grout, base, false);
  drawTerrazzoSubtile(g, 0, 40, 40, alt, grout, base, false);
  drawTerrazzoSubtile(g, 40, 40, 40, base, grout, grout, true);
}

function drawBrightGondolaTexture(g, linerHex, railHex, itemColors) {
  // Light steel outer gondola frame
  g.fillStyle(0xe2e8f0, 1);
  g.fillRect(0, 0, 40, 40);

  // Crisp light-grey interior shelf deck
  g.fillStyle(0xcbd5e1, 1);
  g.fillRect(2, 3, 36, 34);

  // Soft department liner backplate
  g.fillStyle(linerHex, 0.24);
  g.fillRect(3, 4, 34, 32);

  // Subtle shelf depth shadow
  g.fillStyle(0x475569, 0.25);
  g.fillRect(4, 8, 32, 10);
  g.fillRect(4, 23, 32, 10);

  // Bright colorful product boxes, chip packs & bottles
  const items = [
    { x: 5, y: 6, w: 9, h: 10, color: itemColors[0] },
    { x: 16, y: 6, w: 8, h: 10, color: itemColors[1] },
    { x: 26, y: 6, w: 9, h: 10, color: itemColors[2] },
    { x: 5, y: 22, w: 10, h: 10, color: itemColors[2] },
    { x: 17, y: 22, w: 8, h: 10, color: itemColors[0] },
    { x: 27, y: 22, w: 8, h: 10, color: itemColors[1] },
  ];

  for (const item of items) {
    g.fillStyle(item.color, 1);
    g.fillRoundedRect(item.x, item.y, item.w, item.h, 2);
    g.fillStyle(0xffffff, 0.45);
    g.fillRect(item.x + 1, item.y + 1, item.w - 2, 2);
    g.lineStyle(1, 0x1e293b, 0.55);
    g.strokeRoundedRect(item.x, item.y, item.w, item.h, 2);
  }

  // Central steel spine divider
  g.fillStyle(0x64748b, 1);
  g.fillRect(1, 18, 38, 3);
  g.fillStyle(0xf8fafc, 0.55);
  g.fillRect(1, 18, 38, 1);

  // Vivid yellow & red markdown price rail strips along top & bottom edges
  g.fillStyle(0xfacc15, 1);
  g.fillRect(1, 1, 38, 3);
  g.fillRect(1, 36, 38, 3);
  g.fillStyle(railHex, 0.9);
  g.fillRect(1, 4, 38, 1);
  g.fillRect(1, 35, 38, 1);

  g.fillStyle(0xdc2626, 1);
  g.fillRect(6, 1, 6, 3);
  g.fillRect(26, 1, 6, 3);
  g.fillRect(11, 36, 6, 3);
  g.fillRect(28, 36, 6, 3);

  // Bold cartoon outline
  g.lineStyle(2, 0x1e293b, 0.95);
  g.strokeRect(1, 1, 38, 38);
}

function drawFrozenCoolerTexture(g) {
  // Brushed frost-white & steel cooler chassis
  g.fillStyle(0xf1f5f9, 1);
  g.fillRect(0, 0, 40, 40);

  // Glowing ice-blue cold bay interior
  g.fillStyle(0x0ea5e9, 0.25);
  g.fillRect(3, 3, 34, 34);
  g.fillStyle(0xbae6fd, 1);
  g.fillRect(4, 5, 15, 30);
  g.fillRect(21, 5, 15, 30);

  // Frosty ice trays & frozen packs
  g.fillStyle(0x38bdf8, 0.9);
  g.fillRoundedRect(6, 7, 11, 10, 2);
  g.fillRoundedRect(6, 20, 11, 11, 2);
  g.fillRoundedRect(23, 7, 11, 10, 2);
  g.fillRoundedRect(23, 20, 11, 11, 2);

  // Crisp glass door glare streaks
  g.fillStyle(0xffffff, 0.65);
  g.fillRect(7, 8, 9, 2);
  g.fillRect(24, 8, 9, 2);
  g.fillRect(7, 21, 9, 2);
  g.fillRect(24, 21, 9, 2);

  // Center mullion & chrome door handles
  g.fillStyle(0x64748b, 1);
  g.fillRect(19, 3, 2, 34);
  g.fillStyle(0xf8fafc, 1);
  g.fillRect(16, 14, 2, 12);
  g.fillRect(22, 14, 2, 12);

  g.lineStyle(2, 0x1e293b, 0.95);
  g.strokeRect(1, 1, 38, 38);
}

function drawProduceTableTexture(g) {
  // Warm wooden orchard display bin frame
  g.fillStyle(0xb45309, 1);
  g.fillRect(0, 0, 40, 40);
  g.fillStyle(0xd97706, 1);
  g.fillRect(3, 3, 34, 34);

  // Four crate compartments
  g.fillStyle(0x78350f, 1);
  g.fillRect(4, 4, 15, 15);
  g.fillRect(21, 4, 15, 15);
  g.fillRect(4, 21, 15, 15);
  g.fillRect(21, 21, 15, 15);

  // Top-left: red apples
  g.fillStyle(0xef4444, 1);
  g.fillCircle(8, 9, 3.2);
  g.fillCircle(14, 8, 3.2);
  g.fillCircle(11, 14, 3.2);
  g.fillCircle(16, 14, 2.8);

  // Top-right: bright yellow bananas/lemons
  g.fillStyle(0xfacc15, 1);
  g.fillRoundedRect(23, 6, 11, 4, 2);
  g.fillRoundedRect(24, 12, 10, 4, 2);

  // Bottom-left: crisp leafy greens
  g.fillStyle(0x22c55e, 1);
  g.fillCircle(9, 26, 4);
  g.fillCircle(15, 29, 3.8);
  g.fillStyle(0x86efac, 0.7);
  g.fillCircle(9, 25, 1.8);

  // Bottom-right: vibrant oranges
  g.fillStyle(0xf97316, 1);
  g.fillCircle(26, 26, 3.2);
  g.fillCircle(32, 26, 3.2);
  g.fillCircle(28, 32, 3.2);

  g.lineStyle(2, 0x1e293b, 0.95);
  g.strokeRect(1, 1, 38, 38);
}

function drawCheckoutLaneTexture(g) {
  // Cream checkout counter chassis
  g.fillStyle(0xfef3c7, 1);
  g.fillRect(0, 0, 40, 40);

  // Dark rubber conveyor belt down the lane
  g.fillStyle(0x27272a, 1);
  g.fillRect(5, 3, 30, 24);
  g.fillStyle(0x3f3f46, 1);
  for (let ry = 6; ry <= 22; ry += 5) {
    g.fillRect(6, ry, 28, 2);
  }

  // Red barcode scanner window
  g.fillStyle(0x18181b, 1);
  g.fillRect(9, 10, 10, 8);
  g.fillStyle(0xef4444, 0.95);
  g.fillRect(10, 13, 8, 2);

  // Silver cash register till at counter end
  g.fillStyle(0xe2e8f0, 1);
  g.fillRoundedRect(7, 28, 26, 9, 2);
  g.fillStyle(0x0ea5e9, 0.9);
  g.fillRect(10, 30, 8, 4);
  g.fillStyle(0x475569, 1);
  g.fillRect(21, 30, 9, 5);

  g.lineStyle(2, 0x1e293b, 0.95);
  g.strokeRect(1, 1, 38, 38);
}

function drawWarehousePalletTexture(g) {
  // Wooden pallet deck slats
  g.fillStyle(0xa16207, 1);
  g.fillRect(0, 0, 40, 40);
  g.fillStyle(0xca8a04, 1);
  g.fillRect(2, 3, 36, 8);
  g.fillRect(2, 16, 36, 8);
  g.fillRect(2, 29, 36, 8);

  // Kraft cardboard bulk boxes stacked atop pallet
  g.fillStyle(0xd6b384, 1);
  g.fillRoundedRect(4, 4, 15, 16, 2);
  g.fillRoundedRect(21, 5, 15, 14, 2);
  g.fillRoundedRect(6, 22, 28, 14, 2);

  // Box tape seams
  g.fillStyle(0xfef08a, 0.85);
  g.fillRect(10, 4, 3, 16);
  g.fillRect(27, 5, 3, 14);
  g.fillRect(18, 22, 4, 14);

  // Vivid orange cargo tie-down straps & yellow caution edge
  g.fillStyle(0xea580c, 1);
  g.fillRect(2, 12, 36, 3);
  g.fillRect(2, 27, 36, 3);
  g.fillStyle(0xfacc15, 1);
  g.fillRect(1, 1, 38, 2);

  g.lineStyle(2, 0x1e293b, 0.95);
  g.strokeRect(1, 1, 38, 38);
}

function drawEndcapDisplayTexture(g) {
  // Emerald & gold Puregold-style promo endcap rack
  g.fillStyle(0x14532d, 1);
  g.fillRect(0, 0, 40, 40);
  g.fillStyle(0x15803d, 1);
  g.fillRect(2, 2, 36, 36);
  g.fillStyle(0xfacc15, 1);
  g.fillRect(3, 3, 34, 5);
  g.fillRect(3, 32, 34, 5);
  g.fillStyle(0xfef08a, 1);
  g.fillRoundedRect(5, 11, 13, 18, 2);
  g.fillStyle(0xdc2626, 1);
  g.fillRoundedRect(21, 11, 14, 18, 2);
  g.fillStyle(0xffffff, 0.75);
  g.fillRect(7, 13, 9, 3);
  g.fillRect(23, 13, 10, 3);
  g.lineStyle(2, 0x0f172a, 0.95);
  g.strokeRect(1, 1, 38, 38);
}

function drawDeliCounterTexture(g) {
  // Stainless steel hot-food deli counter with warming trays
  g.fillStyle(0x475569, 1);
  g.fillRect(0, 0, 40, 40);
  g.fillStyle(0xe2e8f0, 1);
  g.fillRect(2, 2, 36, 36);
  g.fillStyle(0x78350f, 1);
  g.fillRect(4, 4, 32, 8);
  // Warm glowing glass food trays
  g.fillStyle(0xf97316, 0.95);
  g.fillRoundedRect(5, 15, 13, 19, 2);
  g.fillStyle(0xfbbf24, 0.95);
  g.fillRoundedRect(22, 15, 13, 19, 2);
  g.fillStyle(0xfef08a, 0.85);
  g.fillRect(7, 17, 9, 3);
  g.fillRect(24, 17, 9, 3);
  g.lineStyle(2, 0x1e293b, 0.95);
  g.strokeRect(1, 1, 38, 38);
}

function drawSeafoodIceBedTexture(g) {
  // Wet-market tiled ice bed display with chilled blue crushed ice
  g.fillStyle(0x0f766e, 1);
  g.fillRect(0, 0, 40, 40);
  g.fillStyle(0xe0f2fe, 1);
  g.fillRect(3, 3, 34, 34);
  g.fillStyle(0x7dd3fc, 0.85);
  g.fillRoundedRect(5, 6, 30, 28, 3);
  g.fillStyle(0xffffff, 0.9);
  g.fillCircle(12, 14, 3);
  g.fillCircle(24, 13, 2.5);
  g.fillCircle(16, 26, 2.8);
  g.fillCircle(28, 25, 3);
  g.fillStyle(0x94a3b8, 1);
  g.fillEllipse(19, 20, 11, 5);
  g.lineStyle(2, 0x0f172a, 0.95);
  g.strokeRect(1, 1, 38, 38);
}

function drawPromoBinTexture(g) {
  // Bright yellow/green Suki bargain dump bin
  g.fillStyle(0xfacc15, 1);
  g.fillRect(0, 0, 40, 40);
  g.fillStyle(0x16a34a, 1);
  g.fillRect(3, 3, 34, 34);
  g.fillStyle(0xfef08a, 1);
  g.fillRoundedRect(6, 6, 28, 28, 3);
  g.fillStyle(0xdc2626, 1);
  g.fillCircle(14, 15, 5);
  g.fillStyle(0x0284c7, 1);
  g.fillCircle(25, 16, 4.5);
  g.fillStyle(0xf97316, 1);
  g.fillRoundedRect(10, 23, 20, 8, 2);
  g.lineStyle(2, 0x1e293b, 0.95);
  g.strokeRect(1, 1, 38, 38);
}

function drawRegisterBoothTexture(g) {
  // Green-and-gold Puregold Suki express register counter
  g.fillStyle(0x14532d, 1);
  g.fillRect(0, 0, 40, 40);
  g.fillStyle(0xfef3c7, 1);
  g.fillRect(2, 2, 36, 36);
  g.fillStyle(0x18181b, 1);
  g.fillRect(6, 4, 28, 22);
  g.fillStyle(0x16a34a, 1);
  g.fillRect(2, 4, 3, 32);
  g.fillRect(35, 4, 3, 32);
  g.fillStyle(0xfacc15, 1);
  g.fillRoundedRect(7, 28, 26, 9, 2);
  g.fillStyle(0xef4444, 0.9);
  g.fillRect(10, 12, 8, 3);
  g.lineStyle(2, 0x0f172a, 0.95);
  g.strokeRect(1, 1, 38, 38);
}

function drawClerkFallback(g, _w, _h, hasGun, isRapid) {
  g.fillStyle(0x020617, 0.35);
  g.fillCircle(17, 22, 13);

  g.fillStyle(0x0284c7, 1);
  g.fillRoundedRect(6, 7, 22, 29, 7);
  g.lineStyle(1.5, 0x1e293b, 0.9);
  g.strokeRoundedRect(6, 7, 22, 29, 7);

  g.fillStyle(0xfde68a, 1);
  g.fillCircle(18, 21, 7);
  g.fillStyle(0x1e293b, 1);
  g.fillCircle(15, 21, 7);

  if (hasGun) {
    g.fillStyle(isRapid ? 0xfacc15 : 0x475569, 1);
    g.fillRoundedRect(24, 24, isRapid ? 23 : 19, 8, 2);
  }
}

function drawBossFallback(g, primaryHex, trimHex, eyeHex) {
  g.fillStyle(0x020617, 0.3);
  g.fillCircle(64, 68, 52);

  g.fillStyle(primaryHex, 1);
  g.fillRoundedRect(18, 20, 92, 88, 18);
  g.lineStyle(4, 0x1e293b, 0.95);
  g.strokeRoundedRect(18, 20, 92, 88, 18);

  g.fillStyle(trimHex, 1);
  g.fillRoundedRect(28, 32, 72, 22, 8);

  g.fillStyle(0x0f172a, 1);
  g.fillRoundedRect(36, 42, 56, 20, 6);

  g.fillStyle(eyeHex, 1);
  g.fillCircle(50, 52, 6);
  g.fillCircle(78, 52, 6);
}

/**
 * Generates bright supermarket environment textures and any missing fallback sprites.
 * @param {Phaser.Scene} scene
 */
export function ensureTextures(scene) {
  // 1. Bright per-floor terrazzo/linoleum textures (80x80 = 2x2 grid of 40x40 tiles)
  for (const floorCfg of Object.values(STORE_FLOORS)) {
    makeTexture(scene, `floor_${floorCfg.id}`, 80, 80, (g) => {
      drawFloor80Texture(g, floorCfg);
    });
  }

  // Compatibility alias pointing to main_market warm cream palette
  makeTexture(scene, 'floor_tile', 40, 40, (g) => {
    const mainCfg = STORE_FLOORS.main_market;
    const base = hexToInt(mainCfg.floorBase, 0xf1ead8);
    const grout = hexToInt(mainCfg.grout, 0xd2c6ab);
    g.fillStyle(grout, 1);
    g.fillRect(0, 0, 40, 40);
    drawTerrazzoSubtile(g, 0, 0, 40, base, grout, grout, true);
  });

  // Clean bright concrete wall tile (fallback for legacy callers)
  makeTexture(scene, 'wall_tile', 40, 40, (g) => {
    g.fillStyle(0x94a3b8, 1);
    g.fillRect(0, 0, 40, 40);
    g.fillStyle(0xcbd5e1, 1);
    g.fillRect(3, 3, 34, 34);
    g.lineStyle(2, 0x1e293b, 0.9);
    g.strokeRect(1, 1, 38, 38);
  });

  // 2. Walkable floor accent decals (40x40)
  makeTexture(scene, 'accent_aisle_stripe', 40, 40, (g) => {
    g.fillStyle(0xffffff, 0.34);
    g.fillRoundedRect(4, 15, 32, 10, 3);
    g.fillStyle(0xffffff, 0.6);
    g.fillRect(6, 18, 28, 3);
  });

  makeTexture(scene, 'accent_caution_mat', 40, 40, (g) => {
    g.fillStyle(0xfacc15, 0.72);
    g.fillRoundedRect(2, 6, 36, 28, 4);
    g.fillStyle(0x1e293b, 0.75);
    g.fillRect(6, 8, 6, 24);
    g.fillRect(17, 8, 6, 24);
    g.fillRect(28, 8, 6, 24);
    g.lineStyle(1.5, 0x1e293b, 0.85);
    g.strokeRoundedRect(2, 6, 36, 28, 4);
  });

  makeTexture(scene, 'accent_checkout_lane', 40, 40, (g) => {
    g.fillStyle(0x16a34a, 0.25);
    g.fillRoundedRect(4, 4, 32, 32, 5);
    g.fillStyle(0x15803d, 0.65);
    g.fillTriangle(20, 10, 30, 22, 10, 22);
    g.fillRect(16, 22, 8, 8);
  });

  makeTexture(scene, 'accent_wet_tile', 40, 40, (g) => {
    g.fillStyle(0x0ea5e9, 0.16);
    g.fillRoundedRect(2, 2, 36, 36, 6);
    g.fillStyle(0x2dd4bf, 0.28);
    g.fillEllipse(20, 20, 28, 16);
    g.fillStyle(0xffffff, 0.45);
    g.fillCircle(14, 16, 2.5);
    g.fillCircle(26, 23, 2);
  });

  makeTexture(scene, 'accent_promo_mat', 40, 40, (g) => {
    g.fillStyle(0xfacc15, 0.52);
    g.fillRoundedRect(2, 6, 36, 28, 3);
    g.fillStyle(0x15803d, 0.72);
    g.fillRect(4, 9, 32, 22);
    g.fillStyle(0xfacc15, 0.92);
    g.fillRect(7, 17, 26, 6);
  });

  makeTexture(scene, 'accent_queue_chevron', 40, 40, (g) => {
    g.fillStyle(0x16a34a, 0.2);
    g.fillRoundedRect(6, 4, 28, 32, 4);
    g.fillStyle(0xfacc15, 0.75);
    g.fillTriangle(20, 8, 30, 20, 10, 20);
    g.fillTriangle(20, 20, 30, 32, 10, 32);
  });

  // 3. Top-down crisp 40x40 supermarket furniture fixtures
  makeTexture(scene, 'shelf_dry', 40, 40, (g) => {
    drawBrightGondolaTexture(g, 0xd97706, 0xf59e0b, [0xfbbf24, 0xf97316, 0xef4444]);
  });
  makeTexture(scene, 'shelf_snacks', 40, 40, (g) => {
    drawBrightGondolaTexture(g, 0xef4444, 0xf87171, [0xfacc15, 0xfb7185, 0x22c55e]);
  });
  makeTexture(scene, 'shelf_beverages', 40, 40, (g) => {
    drawBrightGondolaTexture(g, 0x0ea5e9, 0x38bdf8, [0x38bdf8, 0x34d399, 0xa855f7]);
  });
  makeTexture(scene, 'shelf_clearance', 40, 40, (g) => {
    drawBrightGondolaTexture(g, 0xeab308, 0xfacc15, [0xfef08a, 0xdc2626, 0xfb923c]);
  });
  makeTexture(scene, 'shelf_frozen', 40, 40, (g) => {
    drawFrozenCoolerTexture(g);
  });
  makeTexture(scene, 'shelf_produce', 40, 40, (g) => {
    drawProduceTableTexture(g);
  });
  makeTexture(scene, 'shelf_checkout', 40, 40, (g) => {
    drawCheckoutLaneTexture(g);
  });
  makeTexture(scene, 'shelf_pallet', 40, 40, (g) => {
    drawWarehousePalletTexture(g);
  });
  makeTexture(scene, 'shelf_endcap', 40, 40, (g) => {
    drawEndcapDisplayTexture(g);
  });
  makeTexture(scene, 'shelf_deli_counter', 40, 40, (g) => {
    drawDeliCounterTexture(g);
  });
  makeTexture(scene, 'shelf_seafood_ice', 40, 40, (g) => {
    drawSeafoodIceBedTexture(g);
  });
  makeTexture(scene, 'shelf_promo_bin', 40, 40, (g) => {
    drawPromoBinTexture(g);
  });
  makeTexture(scene, 'shelf_register_booth', 40, 40, (g) => {
    drawRegisterBoothTexture(g);
  });

  // 4. Projectiles & particle dot
  makeTexture(scene, 'price_tag', 20, 12, (g) => {
    g.fillStyle(0xfacc15, 1);
    g.fillRoundedRect(0, 0, 20, 12, 2.5);
    g.fillStyle(0xfef08a, 0.85);
    g.fillRect(2, 1, 16, 2);
    g.fillStyle(0xdc2626, 1);
    g.fillRect(5, 3, 13, 5);
    g.fillStyle(0xffffff, 0.9);
    g.fillRect(7, 5, 9, 1.5);
    g.fillStyle(0x1e242c, 1);
    g.fillCircle(3, 6, 1.4);
    g.lineStyle(1, 0x92400e, 0.85);
    g.strokeRoundedRect(0.5, 0.5, 19, 11, 2.5);
  });

  makeTexture(scene, 'boss_fizz_orb', 16, 16, (g) => {
    g.fillStyle(0xe11d48, 1);
    g.fillCircle(8, 8, 7);
    g.fillStyle(0xf9a8d4, 0.95);
    g.fillCircle(6, 6, 3.5);
    g.lineStyle(1.5, 0x1e293b, 0.9);
    g.strokeCircle(8, 8, 7);
  });

  makeTexture(scene, 'boss_frost_shard', 18, 12, (g) => {
    g.fillStyle(0x0284c7, 1);
    g.fillTriangle(1, 6, 16, 2, 16, 10);
    g.fillStyle(0xbae6fd, 0.95);
    g.fillTriangle(4, 6, 14, 3.5, 14, 8.5);
    g.lineStyle(1, 0x0f172a, 0.85);
    g.strokeRect(2, 2, 14, 8);
  });

  makeTexture(scene, 'particle_dot', 6, 6, (g) => {
    g.fillStyle(0xffffff, 1);
    g.fillCircle(3, 3, 3);
  });

  // Always-generated combat hazard & projectile textures
  makeTexture(scene, 'soup_can_bomb', 22, 22, (g) => {
    // Tin can body (red top half, ivory label bottom half, steel rims)
    g.fillStyle(0xfef3c7, 1);
    g.fillRoundedRect(4, 6, 13, 14, 3);
    g.fillStyle(0xdc2626, 1);
    g.fillRoundedRect(4, 6, 13, 7, 2);
    g.fillStyle(0xfacc15, 1);
    g.fillCircle(10.5, 13, 2.2);
    g.fillStyle(0xe2e8f0, 1);
    g.fillRect(5, 5, 11, 2);
    g.fillRect(5, 18.5, 11, 1.5);
    g.lineStyle(1.4, 0x1e293b, 0.95);
    g.strokeRoundedRect(4, 5.5, 13, 14.5, 2.5);

    // Fuse stem + bright glowing spark
    g.lineStyle(1.8, 0x1e293b, 1);
    g.lineBetween(11, 5.5, 15, 2.5);
    g.fillStyle(0xf97316, 0.9);
    g.fillCircle(16.5, 2.5, 3.2);
    g.fillStyle(0xfacc15, 1);
    g.fillCircle(16.5, 2.5, 2.1);
    g.fillStyle(0xffffff, 1);
    g.fillCircle(16.5, 2.5, 1.0);
  });

  makeTexture(scene, 'soapy_puddle', 96, 96, (g) => {
    // Outer translucent sky-cyan soap spill lobes
    g.fillStyle(0x38bdf8, 0.32);
    g.fillCircle(48, 48, 42);
    g.fillCircle(32, 42, 24);
    g.fillCircle(63, 44, 22);
    g.fillCircle(46, 62, 24);
    g.fillCircle(52, 30, 21);

    // Brighter soapy interior & crisp frothy perimeter ring
    g.fillStyle(0x7dd3fc, 0.36);
    g.fillCircle(48, 48, 30);
    g.lineStyle(2.5, 0xe0f2fe, 0.72);
    g.strokeCircle(48, 48, 40);
    g.lineStyle(1.5, 0x0ea5e9, 0.55);
    g.strokeCircle(48, 48, 43);

    // Crisp cartoon soap bubbles with white highlights
    for (const [bx, by, br] of [
      [27, 35, 6.5],
      [64, 34, 5.5],
      [68, 59, 7],
      [33, 64, 5],
      [49, 24, 4.5],
      [51, 51, 5.5],
      [22, 52, 4],
      [56, 70, 4.5],
    ]) {
      g.fillStyle(0xbae6fd, 0.55);
      g.fillCircle(bx, by, br);
      g.lineStyle(1.4, 0xf8fafc, 0.88);
      g.strokeCircle(bx, by, br);
      g.fillStyle(0xffffff, 0.95);
      g.fillCircle(bx - br * 0.35, by - br * 0.35, Math.max(1.2, br * 0.28));
    }
  });

  // 5. Fallback sprites (generated ONLY if real PNGs were not preloaded)
  makeTexture(scene, 'player_employee', 32, 32, (g) => {
    g.fillStyle(0x020617, 0.4);
    g.fillCircle(16, 18, 12);
    g.fillStyle(0x0284c7, 1);
    g.fillRoundedRect(5, 7, 22, 18, 7);
    g.lineStyle(1.5, 0x1e293b, 0.9);
    g.strokeRoundedRect(5, 7, 22, 18, 7);
    g.fillStyle(0xfde68a, 1);
    g.fillCircle(16, 15, 6);
  });

  makeTexture(scene, 'clerk_cart', 35, 43, (g) => drawClerkFallback(g, 35, 43, false, false));
  makeTexture(scene, 'clerk_gun', 49, 43, (g) => drawClerkFallback(g, 49, 43, true, false));
  makeTexture(scene, 'clerk_rapid', 49, 43, (g) => drawClerkFallback(g, 49, 43, true, true));

  makeTexture(scene, 'weapon_shopping_cart', 96, 96, (g) => {
    g.fillStyle(0xdc2626, 1);
    g.fillRect(8, 18, 10, 60);
    g.fillStyle(0x94a3b8, 1);
    g.fillRoundedRect(18, 22, 64, 52, 6);
    g.fillStyle(0xfacc15, 1);
    g.fillRect(74, 22, 10, 10);
    g.fillRect(74, 64, 10, 10);
  });

  makeTexture(scene, 'weapon_pricing_gun', 96, 96, (g) => {
    g.fillStyle(0xfacc15, 1);
    g.fillRoundedRect(20, 28, 58, 28, 6);
    g.fillStyle(0xdc2626, 1);
    g.fillRoundedRect(24, 52, 16, 26, 4);
  });

  makeTexture(scene, 'weapon_mop', 96, 96, (g) => {
    g.lineStyle(6, 0xca8a04, 1);
    g.lineBetween(20, 76, 62, 34);
    g.fillStyle(0x0284c7, 1);
    g.fillRoundedRect(50, 16, 30, 16, 5);
    g.fillStyle(0xe0f2fe, 1);
    g.fillRoundedRect(54, 24, 28, 20, 7);
    g.lineStyle(2, 0x1e293b, 0.9);
    g.strokeRoundedRect(54, 24, 28, 20, 7);
  });

  makeTexture(scene, 'weapon_barcode_laser', 96, 96, (g) => {
    g.fillStyle(0x334155, 1);
    g.fillRoundedRect(20, 26, 56, 26, 6);
    g.fillStyle(0xef4444, 1);
    g.fillRect(68, 30, 12, 18);
    g.fillStyle(0x1e293b, 1);
    g.fillRoundedRect(26, 48, 16, 28, 4);
    g.fillStyle(0x38bdf8, 1);
    g.fillRect(28, 32, 22, 6);
  });

  makeTexture(scene, 'weapon_can_launcher', 96, 96, (g) => {
    g.fillStyle(0x475569, 1);
    g.fillRoundedRect(16, 30, 62, 28, 8);
    g.fillStyle(0xdc2626, 1);
    g.fillRect(66, 28, 14, 32);
    g.fillStyle(0xfacc15, 1);
    g.fillRect(24, 34, 26, 6);
    g.fillStyle(0x1e293b, 1);
    g.fillRoundedRect(28, 54, 18, 22, 4);
  });

  makeTexture(scene, 'enemy_expired_can', 26, 26, (g) => {
    g.fillStyle(0x4d7c0f, 1);
    g.fillRoundedRect(4, 5, 18, 18, 5);
    g.lineStyle(1.5, 0x1e293b, 0.9);
    g.strokeRoundedRect(4, 5, 18, 18, 5);
    g.fillStyle(0x84cc16, 1);
    g.fillEllipse(13, 6, 15, 6);
    g.fillStyle(0xef4444, 1);
    g.fillRect(9, 13, 2, 2);
    g.fillRect(15, 13, 2, 2);
  });

  makeTexture(scene, 'enemy_spoiled_soda', 30, 30, (g) => {
    g.fillStyle(0xbe123c, 1);
    g.fillCircle(15, 15, 12);
    g.lineStyle(2, 0x1e293b, 0.95);
    g.strokeCircle(15, 15, 11.5);
    g.fillStyle(0xfef08a, 1);
    g.fillTriangle(8, 13, 13, 15, 9, 17);
    g.fillTriangle(22, 13, 17, 15, 21, 17);
  });

  makeTexture(scene, 'enemy_frozen_meal', 50, 50, (g) => {
    g.fillStyle(0x0284c7, 1);
    g.fillRoundedRect(3, 3, 44, 42, 9);
    g.lineStyle(2.5, 0x1e293b, 0.95);
    g.strokeRoundedRect(3, 3, 44, 42, 9);
    g.fillStyle(0x67e8f9, 1);
    g.fillRect(16, 21, 4, 3);
    g.fillRect(30, 21, 4, 3);
  });

  // 5b. Phase 11 procedural enemies & acid spill hazards
  makeTexture(scene, 'enemy_weeping_mannequin', 34, 34, (g) => {
    g.fillStyle(0x020617, 0.35);
    g.fillCircle(17, 20, 12);
    g.fillStyle(0xeae4d2, 1);
    g.fillRoundedRect(8, 12, 18, 18, 6);
    g.fillCircle(17, 11, 8);
    g.lineStyle(1.8, 0x1e293b, 0.95);
    g.strokeCircle(17, 11, 8);
    g.fillStyle(0x090a0c, 1);
    g.fillCircle(14, 10, 2);
    g.fillCircle(20, 10, 2);
    g.fillRect(15, 14, 4, 1.5);
  });

  // Matching canvas sizes let the checkout mannequin hold an exact gait pose.
  for (const [key, lifted] of [
    ['enemy_checkout_stalker_stride', true],
    ['enemy_checkout_stalker_step', false],
  ]) {
    makeTexture(scene, key, 34, 34, (g) => {
      const footX = lifted ? 6 : 19;
      const footY = lifted ? 22 : 25;
      g.fillStyle(0x111620, 0.45);
      g.fillEllipse(17, 28, 27, 9);

      g.lineStyle(5, 0x5d5b65, 1);
      g.lineBetween(18, 21, 24, 30);
      g.lineBetween(14, 21, footX + 3, footY + 2);
      g.fillStyle(0xe2d6bd, 1);
      g.fillRoundedRect(21, 28, 9, 4, 2);
      g.fillRoundedRect(footX, footY, 9, 4, 2);

      g.lineStyle(4, 0x8b8278, 1);
      g.lineBetween(18, 14, 26, 19);
      g.lineBetween(11, 15, 5, 20);
      g.fillStyle(0xf1e6d0, 1);
      g.fillEllipse(lifted ? 15 : 18, 17, 15, 14);
      g.fillCircle(lifted ? 12 : 16, 10, 6);
      g.fillCircle(5, 20, 2);
      g.fillCircle(26, 19, 2);
      g.fillStyle(0x22232b, 1);
      g.fillCircle(lifted ? 10 : 14, 10, 1.4);
      g.fillCircle(lifted ? 14 : 18, 10, 1.4);
    });
  }

  makeTexture(scene, 'enemy_spill_spitter', 34, 34, (g) => {
    g.fillStyle(0x14532d, 1);
    g.fillRoundedRect(5, 7, 24, 22, 6);
    g.fillStyle(0x84cc16, 1);
    g.fillRoundedRect(8, 5, 18, 8, 4);
    g.lineStyle(2, 0x0f172a, 0.95);
    g.strokeRoundedRect(5, 7, 24, 22, 6);
    g.fillStyle(0xd9f99d, 1);
    g.fillCircle(13, 17, 3);
    g.fillCircle(21, 17, 3);
  });

  makeTexture(scene, 'enemy_frost_crawler', 32, 32, (g) => {
    g.fillStyle(0x0284c7, 1);
    g.fillTriangle(16, 3, 28, 22, 4, 22);
    g.fillStyle(0x67e8f9, 1);
    g.fillTriangle(16, 7, 24, 21, 8, 21);
    g.lineStyle(1.8, 0x0f172a, 0.9);
    g.strokeRoundedRect(6, 14, 20, 11, 4);
    g.fillStyle(0xe0f2fe, 1);
    g.fillCircle(12, 17, 2);
    g.fillCircle(20, 17, 2);
  });

  makeTexture(scene, 'enemy_pallet_hauler', 50, 50, (g) => {
    g.fillStyle(0x78350f, 1);
    g.fillRoundedRect(3, 4, 44, 42, 6);
    g.fillStyle(0xd97706, 1);
    g.fillRoundedRect(7, 8, 36, 34, 4);
    g.fillStyle(0xfacc15, 1);
    g.fillRect(7, 15, 36, 4);
    g.fillRect(7, 31, 36, 4);
    g.lineStyle(2.2, 0x1e293b, 0.95);
    g.strokeRoundedRect(3, 4, 44, 42, 6);
    g.fillStyle(0xef4444, 1);
    g.fillRect(15, 22, 6, 4);
    g.fillRect(29, 22, 6, 4);
  });

  makeTexture(scene, 'enemy_grease_fiend', 30, 30, (g) => {
    g.fillStyle(0x9a3412, 1);
    g.fillCircle(15, 16, 11);
    g.fillStyle(0xf97316, 1);
    g.fillTriangle(8, 12, 15, 2, 22, 12);
    g.lineStyle(1.8, 0x1e293b, 0.95);
    g.strokeCircle(15, 16, 11);
    g.fillStyle(0xfef08a, 1);
    g.fillCircle(11, 15, 2.2);
    g.fillCircle(19, 15, 2.2);
  });

  makeTexture(scene, 'enemy_wet_slinker', 34, 34, (g) => {
    g.fillStyle(0x0f766e, 1);
    g.fillRoundedRect(5, 10, 24, 18, 8);
    g.fillStyle(0x2dd4bf, 1);
    g.fillTriangle(17, 4, 27, 17, 7, 17);
    g.lineStyle(1.8, 0x0f172a, 0.95);
    g.strokeRoundedRect(5, 10, 24, 18, 8);
    g.fillStyle(0xccfbf1, 1);
    g.fillCircle(13, 16, 2.3);
    g.fillCircle(21, 16, 2.3);
  });

  makeTexture(scene, 'enemy_receipt_wraith', 36, 36, (g) => {
    g.fillStyle(0xf5f5f4, 1);
    g.fillRoundedRect(7, 4, 22, 27, 3);
    g.fillStyle(0xd6d3d1, 1);
    g.fillRect(10, 10, 16, 2);
    g.fillRect(10, 15, 12, 2);
    g.fillRect(10, 20, 16, 2);
    g.lineStyle(2, 0x15803d, 0.95);
    g.strokeRoundedRect(7, 4, 22, 27, 3);
    g.fillStyle(0xdc2626, 1);
    g.fillCircle(14, 12, 2.4);
    g.fillCircle(22, 12, 2.4);
  });

  makeTexture(scene, 'acid_glob', 14, 14, (g) => {
    g.fillStyle(0x65a30d, 1);
    g.fillCircle(7, 7, 6);
    g.fillStyle(0xd9f99d, 0.95);
    g.fillCircle(5.5, 5.5, 3);
    g.lineStyle(1.2, 0x14532d, 0.9);
    g.strokeCircle(7, 7, 6);
  });

  makeTexture(scene, 'acid_puddle', 88, 88, (g) => {
    g.fillStyle(0x65a30d, 0.36);
    g.fillCircle(44, 44, 38);
    g.fillCircle(28, 39, 21);
    g.fillCircle(59, 41, 20);
    g.fillCircle(42, 57, 21);
    g.fillStyle(0xa3e635, 0.42);
    g.fillCircle(44, 44, 26);
    g.lineStyle(2, 0xd9f99d, 0.72);
    g.strokeCircle(44, 44, 36);
    for (const [bx, by, br] of [
      [30, 34, 5],
      [56, 38, 4.5],
      [48, 56, 6],
      [35, 55, 4],
    ]) {
      g.fillStyle(0xd9f99d, 0.65);
      g.fillCircle(bx, by, br);
    }
  });

  // Mini-Boss & Portal procedural fallbacks (for headless tests without preload())
  makeTexture(scene, 'boss_pallet_golem', 128, 128, (g) => {
    drawBossFallback(g, 0xc28e50, 0xfacc15, 0xef4444);
  });
  makeTexture(scene, 'boss_soda_baron', 128, 128, (g) => {
    drawBossFallback(g, 0xbe123c, 0x7e22ce, 0xf472b6);
  });
  makeTexture(scene, 'boss_freezer_king', 128, 128, (g) => {
    drawBossFallback(g, 0x7dd3fc, 0x38bdf8, 0xe0f2fe);
  });
  makeTexture(scene, 'portal_stairs', 96, 96, (g) => {
    g.fillStyle(0x64748b, 1);
    g.fillRoundedRect(14, 10, 68, 76, 12);
    g.lineStyle(3, 0x1e293b, 0.95);
    g.strokeRoundedRect(14, 10, 68, 76, 12);
    g.fillStyle(0x06b6d4, 1);
    g.fillCircle(48, 34, 20);
    g.fillStyle(0xfacc15, 1);
    g.fillRect(24, 58, 48, 6);
    g.fillRect(22, 68, 52, 6);
    g.fillRect(20, 78, 56, 6);
  });

  for (const fxKey of ['fx_spark', 'fx_smoke', 'fx_circle', 'fx_flare', 'fx_light']) {
    makeTexture(scene, fxKey, 32, 32, (g) => {
      g.fillStyle(0xffffff, 0.85);
      g.fillCircle(16, 16, 12);
    });
  }

  for (const splatKey of ['splat_0', 'splat_1', 'splat_2']) {
    makeTexture(scene, splatKey, 32, 32, (g) => {
      g.fillStyle(0xffffff, 0.9);
      g.fillCircle(16, 16, 10);
      g.fillCircle(9, 12, 5);
      g.fillCircle(23, 20, 6);
    });
  }

  // Phase 14 Magnetic Pickups & Floor Powerup Orbs
  makeTexture(scene, 'pickup_xp_gem', 20, 20, (g) => {
    g.fillStyle(0x06b6d4, 0.32);
    g.fillCircle(10, 10, 9);
    g.fillStyle(0x22d3ee, 1);
    g.fillTriangle(10, 2, 17, 10, 10, 18);
    g.fillStyle(0x67e8f9, 1);
    g.fillTriangle(10, 2, 3, 10, 10, 18);
    g.fillStyle(0xecfeff, 0.95);
    g.fillTriangle(10, 5, 13, 10, 7, 10);
  });

  makeTexture(scene, 'pickup_coin', 20, 20, (g) => {
    g.fillStyle(0xd97706, 0.35);
    g.fillCircle(10, 10, 9);
    g.fillStyle(0xfacc15, 1);
    g.fillCircle(10, 10, 7);
    g.lineStyle(1.6, 0x92400e, 0.95);
    g.strokeCircle(10, 10, 7);
    g.fillStyle(0xfef9c3, 1);
    g.fillRect(9, 6, 2, 8);
    g.fillRect(7.5, 8.5, 5, 1.5);
  });

  makeTexture(scene, 'pickup_magnet', 28, 28, (g) => {
    g.fillStyle(0x0284c7, 0.28);
    g.fillCircle(14, 14, 13);
    g.fillStyle(0x0f172a, 0.92);
    g.fillCircle(14, 14, 11);
    g.lineStyle(2, 0x38bdf8, 0.95);
    g.strokeCircle(14, 14, 11);
    // U-magnet poles
    g.fillStyle(0xef4444, 1);
    g.fillRoundedRect(7, 7, 14, 11, 5);
    g.fillStyle(0x0f172a, 1);
    g.fillRoundedRect(10.5, 7, 7, 7.5, 3);
    g.fillStyle(0xe2e8f0, 1);
    g.fillRect(7, 7, 3.5, 4);
    g.fillRect(17.5, 7, 3.5, 4);
  });

  makeTexture(scene, 'pickup_frenzy', 28, 28, (g) => {
    g.fillStyle(0xea580c, 0.32);
    g.fillCircle(14, 14, 13);
    g.fillStyle(0x18181b, 0.92);
    g.fillCircle(14, 14, 11);
    g.lineStyle(2, 0xf97316, 0.95);
    g.strokeCircle(14, 14, 11);
    g.fillStyle(0xfacc15, 1);
    g.fillTriangle(14, 4, 21, 15, 7, 15);
    g.fillTriangle(14, 24, 20, 13, 8, 13);
    g.fillStyle(0xfef9c3, 1);
    g.fillCircle(14, 14, 3);
  });

  makeTexture(scene, 'pickup_medkit', 28, 28, (g) => {
    g.fillStyle(0x16a34a, 0.28);
    g.fillCircle(14, 14, 13);
    g.fillStyle(0xf8fafc, 1);
    g.fillRoundedRect(5, 6, 18, 16, 4);
    g.lineStyle(2, 0x15803d, 0.95);
    g.strokeRoundedRect(5, 6, 18, 16, 4);
    g.fillStyle(0x16a34a, 1);
    g.fillRect(12.2, 9, 3.6, 10);
    g.fillRect(9, 12.2, 10, 3.6);
  });

  makeTexture(scene, 'pickup_battery', 28, 28, (g) => {
    g.fillStyle(0xfacc15, 0.28);
    g.fillCircle(14, 14, 13);
    g.fillStyle(0x0f172a, 0.92);
    g.fillCircle(14, 14, 11);
    g.lineStyle(2, 0xfde047, 0.95);
    g.strokeCircle(14, 14, 11);
    g.fillStyle(0xfacc15, 1);
    g.fillTriangle(15, 5, 9, 15, 14, 15);
    g.fillTriangle(13, 23, 19, 13, 14, 13);
  });
}
