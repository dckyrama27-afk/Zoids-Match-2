import * as THREE from 'three';
import { ArenaId } from './types';

export interface ArmorMaps {
  albedoMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  carbonAlbedo: THREE.CanvasTexture;
  carbonBump: THREE.CanvasTexture;
}

let cachedArmorMaps: ArmorMaps | null = null;
const cachedArenaFloors = new Map<ArenaId, { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture }>();

function configureTex(tex: THREE.CanvasTexture, isColor: boolean, maxAniso: number, repeatX = 1, repeatY = 1) {
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.max(1, maxAniso);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates shared procedural industrial armor panel-line albedo, bump & scratched roughness maps.
 */
export function getArmorMaps(maxAniso: number): ArmorMaps {
  if (cachedArmorMaps) return cachedArmorMaps;

  // 0. Gritty weathered industrial armor albedo multiplier (deep seam AO, oil grime, edge-wear chipping, dense scratches, rivets)
  const aCanvas = document.createElement('canvas');
  aCanvas.width = 512;
  aCanvas.height = 512;
  const aCtx = aCanvas.getContext('2d')!;
  aCtx.fillStyle = '#dde1e6';
  aCtx.fillRect(0, 0, 512, 512);

  // Brushed directional metal anisotropy + mottled grime patches
  for (let i = 0; i < 1200; i++) {
    const y = Math.random() * 512;
    const x = Math.random() * 512;
    const w = 24 + Math.random() * 200;
    const v = 192 + Math.floor(Math.random() * 48);
    aCtx.fillStyle = `rgb(${v},${v},${v})`;
    aCtx.fillRect(x, y, w, 1);
  }
  for (let i = 0; i < 110; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const rad = 14 + Math.random() * 58;
    const g = aCtx.createRadialGradient(x, y, 2, x, y, rad);
    const dark = i % 3 === 0 ? 'rgba(42,36,30,0.20)' : 'rgba(58,64,72,0.16)';
    g.addColorStop(0, dark);
    g.addColorStop(1, 'rgba(60,64,70,0)');
    aCtx.fillStyle = g;
    aCtx.beginPath();
    aCtx.arc(x, y, rad, 0, Math.PI * 2);
    aCtx.fill();
  }

  // Deepened oil / soot AO gradients along panel borders
  const borderGrad = aCtx.createLinearGradient(0, 0, 0, 512);
  borderGrad.addColorStop(0, 'rgba(32,35,40,0.42)');
  borderGrad.addColorStop(0.14, 'rgba(40,44,50,0)');
  borderGrad.addColorStop(0.84, 'rgba(40,44,50,0)');
  borderGrad.addColorStop(1, 'rgba(28,30,34,0.48)');
  aCtx.fillStyle = borderGrad;
  aCtx.fillRect(0, 0, 512, 512);

  const sideGrad = aCtx.createLinearGradient(0, 0, 512, 0);
  sideGrad.addColorStop(0, 'rgba(30,34,38,0.34)');
  sideGrad.addColorStop(0.12, 'rgba(30,34,38,0)');
  sideGrad.addColorStop(0.88, 'rgba(30,34,38,0)');
  sideGrad.addColorStop(1, 'rgba(30,34,38,0.36)');
  aCtx.fillStyle = sideGrad;
  aCtx.fillRect(0, 0, 512, 512);

  // Geometric heavy industrial panel seams (dark recessed AO + oil bleed)
  aCtx.strokeStyle = 'rgba(26,30,36,0.45)';
  aCtx.lineWidth = 10;
  aCtx.strokeRect(16, 16, 480, 480);
  aCtx.strokeStyle = '#383e47';
  aCtx.lineWidth = 5;
  aCtx.strokeRect(16, 16, 480, 480);
  aCtx.lineWidth = 4;
  aCtx.beginPath();
  aCtx.moveTo(16, 168);
  aCtx.lineTo(188, 168);
  aCtx.lineTo(240, 224);
  aCtx.lineTo(496, 224);
  aCtx.moveTo(292, 16);
  aCtx.lineTo(292, 142);
  aCtx.lineTo(354, 206);
  aCtx.moveTo(16, 356);
  aCtx.lineTo(222, 356);
  aCtx.lineTo(276, 312);
  aCtx.lineTo(496, 312);
  aCtx.moveTo(132, 168);
  aCtx.lineTo(132, 356);
  aCtx.moveTo(276, 312);
  aCtx.lineTo(276, 496);
  aCtx.stroke();

  // Heavy bare-steel edge-wear highlight & paint chipping along panel seams
  aCtx.strokeStyle = 'rgba(248,250,252,0.82)';
  aCtx.lineWidth = 2.0;
  aCtx.beginPath();
  aCtx.moveTo(22, 173);
  aCtx.lineTo(186, 173);
  aCtx.lineTo(238, 229);
  aCtx.lineTo(490, 229);
  aCtx.moveTo(22, 361);
  aCtx.lineTo(220, 361);
  aCtx.lineTo(274, 317);
  aCtx.lineTo(490, 317);
  aCtx.stroke();

  // Paint chip clusters near seams
  for (let i = 0; i < 95; i++) {
    const seamChoice = i % 4;
    const px = seamChoice === 0 ? 16 + Math.random() * 480 : seamChoice === 1 ? 16 + Math.random() * 480 : seamChoice === 2 ? 18 + Math.random() * 14 : 476 + Math.random() * 18;
    const py = seamChoice === 0 ? 160 + Math.random() * 20 : seamChoice === 1 ? 305 + Math.random() * 24 : 16 + Math.random() * 480;
    aCtx.fillStyle = i % 3 === 0 ? 'rgba(245,248,252,0.75)' : 'rgba(65,68,74,0.58)';
    aCtx.fillRect(px, py, 3 + Math.random() * 11, 1.5 + Math.random() * 4);
  }

  // Dense battle scratches & scorch marks across painted armor
  for (let i = 0; i < 150; i++) {
    aCtx.strokeStyle = i % 3 === 0 ? 'rgba(32,36,42,0.44)' : 'rgba(255,255,255,0.68)';
    aCtx.lineWidth = 0.6 + Math.random() * 1.35;
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const ang = (Math.random() - 0.5) * 1.9;
    const len = 10 + Math.random() * 56;
    aCtx.beginPath();
    aCtx.moveTo(x, y);
    aCtx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    aCtx.stroke();
  }

  // Heavy industrial bolts / recessed rivets with oil drip streaks
  const rivets = [
    [32, 32], [276, 32], [478, 32],
    [32, 150], [170, 150], [478, 206],
    [32, 338], [204, 338], [478, 294],
    [32, 478], [256, 478], [478, 478],
    [132, 32], [400, 32], [132, 478], [400, 478],
    [116, 204], [116, 320], [340, 330], [440, 330],
    [258, 340], [258, 420], [292, 420], [390, 200],
  ];
  for (const [rx, ry] of rivets) {
    // Subtle vertical oil streak beneath bolt
    const oilGrad = aCtx.createLinearGradient(rx, ry, rx, ry + 26);
    oilGrad.addColorStop(0, 'rgba(34,30,26,0.38)');
    oilGrad.addColorStop(1, 'rgba(34,30,26,0)');
    aCtx.fillStyle = oilGrad;
    aCtx.fillRect(rx - 2, ry + 2, 4, 24);
    aCtx.fillStyle = '#333840';
    aCtx.beginPath();
    aCtx.arc(rx, ry, 5.8, 0, Math.PI * 2);
    aCtx.fill();
    aCtx.fillStyle = '#f1f5f9';
    aCtx.beginPath();
    aCtx.arc(rx - 1.2, ry - 1.2, 2.4, 0, Math.PI * 2);
    aCtx.fill();
  }

  // Deep recessed ventilation louvers
  for (let i = 0; i < 6; i++) {
    aCtx.fillStyle = '#252a30';
    aCtx.fillRect(360, 72 + i * 14, 96, 7);
    aCtx.fillStyle = '#cbd5e1';
    aCtx.fillRect(360, 79 + i * 14, 96, 2);
  }

  // Subtle recessed seam plate recess (clean metal, no flat pasted warning text/stickers)
  aCtx.strokeStyle = 'rgba(28,32,38,0.34)';
  aCtx.lineWidth = 3;
  aCtx.strokeRect(30, 384, 134, 26);
  aCtx.strokeStyle = 'rgba(248,250,252,0.28)';
  aCtx.lineWidth = 1.5;
  aCtx.strokeRect(33, 387, 128, 20);

  // 1. Heavy Panel lines + deep rivets + battle scratch bump map
  const bCanvas = document.createElement('canvas');
  bCanvas.width = 512;
  bCanvas.height = 512;
  const bCtx = bCanvas.getContext('2d')!;
  bCtx.fillStyle = '#929292';
  bCtx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 1050; i++) {
    const y = Math.random() * 512;
    const w = 32 + Math.random() * 200;
    const x = Math.random() * 512;
    const v = 122 + Math.floor(Math.random() * 42);
    bCtx.fillStyle = `rgb(${v},${v},${v})`;
    bCtx.fillRect(x, y, w, 1);
  }

  // Deep armor panel grooves
  bCtx.strokeStyle = '#181818';
  bCtx.lineWidth = 6.0;
  bCtx.strokeRect(16, 16, 480, 480);
  bCtx.lineWidth = 4.5;
  bCtx.beginPath();
  bCtx.moveTo(16, 168);
  bCtx.lineTo(188, 168);
  bCtx.lineTo(240, 224);
  bCtx.lineTo(496, 224);
  bCtx.moveTo(292, 16);
  bCtx.lineTo(292, 142);
  bCtx.lineTo(354, 206);
  bCtx.moveTo(16, 356);
  bCtx.lineTo(222, 356);
  bCtx.lineTo(276, 312);
  bCtx.lineTo(496, 312);
  bCtx.moveTo(132, 168);
  bCtx.lineTo(132, 356);
  bCtx.moveTo(276, 312);
  bCtx.lineTo(276, 496);
  bCtx.stroke();

  // Raised bevel lip beside seams
  bCtx.strokeStyle = '#e5e5e5';
  bCtx.lineWidth = 2.5;
  bCtx.beginPath();
  bCtx.moveTo(21, 173);
  bCtx.lineTo(186, 173);
  bCtx.lineTo(238, 229);
  bCtx.lineTo(490, 229);
  bCtx.moveTo(21, 361);
  bCtx.lineTo(220, 361);
  bCtx.lineTo(274, 317);
  bCtx.lineTo(490, 317);
  bCtx.stroke();

  // Gouged surface scratches in bump map
  bCtx.strokeStyle = '#404040';
  for (let i = 0; i < 95; i++) {
    bCtx.lineWidth = 0.7 + Math.random() * 1.1;
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const ang = (Math.random() - 0.5) * 1.8;
    const len = 10 + Math.random() * 48;
    bCtx.beginPath();
    bCtx.moveTo(x, y);
    bCtx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    bCtx.stroke();
  }

  for (const [rx, ry] of rivets) {
    bCtx.fillStyle = '#242424';
    bCtx.beginPath();
    bCtx.arc(rx, ry, 6.0, 0, Math.PI * 2);
    bCtx.fill();
    bCtx.fillStyle = '#f0f0f0';
    bCtx.beginPath();
    bCtx.arc(rx, ry, 3.2, 0, Math.PI * 2);
    bCtx.fill();
  }

  for (let i = 0; i < 6; i++) {
    bCtx.fillStyle = '#141414';
    bCtx.fillRect(360, 72 + i * 14, 96, 7);
    bCtx.fillStyle = '#cccccc';
    bCtx.fillRect(360, 79 + i * 14, 96, 2);
  }

  // 2. High-contrast scratched industrial roughness map (matte grime vs bare glossy steel edges)
  const rCanvas = document.createElement('canvas');
  rCanvas.width = 512;
  rCanvas.height = 512;
  const rCtx = rCanvas.getContext('2d')!;
  rCtx.fillStyle = '#a4a4a4';
  rCtx.fillRect(0, 0, 512, 512);

  // Matte dusty/oily blotches
  for (let i = 0; i < 220; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const rad = 10 + Math.random() * 54;
    const grad = rCtx.createRadialGradient(x, y, 2, x, y, rad);
    grad.addColorStop(0, i % 3 === 0 ? 'rgba(235,235,235,0.48)' : 'rgba(95,95,95,0.28)');
    grad.addColorStop(1, 'rgba(155,155,155,0)');
    rCtx.fillStyle = grad;
    rCtx.beginPath();
    rCtx.arc(x, y, rad, 0, Math.PI * 2);
    rCtx.fill();
  }

  // Bare steel scratches & worn edges (much shinier)
  rCtx.strokeStyle = 'rgba(20,20,20,0.82)';
  for (let i = 0; i < 165; i++) {
    rCtx.lineWidth = 0.8 + Math.random() * 1.5;
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const ang = (Math.random() - 0.5) * 1.9;
    const len = 10 + Math.random() * 54;
    rCtx.beginPath();
    rCtx.moveTo(x, y);
    rCtx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    rCtx.stroke();
  }

  // Matte dark recessed border seams
  rCtx.strokeStyle = 'rgba(248,248,248,0.95)';
  rCtx.lineWidth = 7;
  rCtx.strokeRect(16, 16, 480, 480);

  // 3. Diagonal 2x2 twill carbon fiber weave (albedo + bump)
  const cCanvas = document.createElement('canvas');
  cCanvas.width = 128;
  cCanvas.height = 128;
  const cCtx = cCanvas.getContext('2d')!;
  cCtx.fillStyle = '#363636';
  cCtx.fillRect(0, 0, 128, 128);

  const caCanvas = document.createElement('canvas');
  caCanvas.width = 128;
  caCanvas.height = 128;
  const caCtx = caCanvas.getContext('2d')!;
  caCtx.fillStyle = '#181c22';
  caCtx.fillRect(0, 0, 128, 128);

  const cell = 8;
  for (let y = 0; y < 128; y += cell) {
    for (let x = 0; x < 128; x += cell) {
      const diag = ((x / cell) + (y / cell)) % 4;
      const bright = diag === 0 || diag === 1;
      cCtx.fillStyle = bright ? '#989898' : '#262626';
      cCtx.fillRect(x + 0.5, y + 0.5, cell - 1, cell - 1);
      caCtx.fillStyle = bright ? '#2e3540' : '#15191f';
      caCtx.fillRect(x + 0.5, y + 0.5, cell - 1, cell - 1);
      // Subtle highlight thread
      caCtx.fillStyle = bright ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.22)';
      caCtx.fillRect(x, y, cell, 2);
    }
  }

  cachedArmorMaps = {
    albedoMap: configureTex(new THREE.CanvasTexture(aCanvas), true, maxAniso, 1, 1),
    bumpMap: configureTex(new THREE.CanvasTexture(bCanvas), false, maxAniso, 1, 1),
    roughnessMap: configureTex(new THREE.CanvasTexture(rCanvas), false, maxAniso, 1, 1),
    carbonAlbedo: configureTex(new THREE.CanvasTexture(caCanvas), true, maxAniso, 3, 3),
    carbonBump: configureTex(new THREE.CanvasTexture(cCanvas), false, maxAniso, 3, 3),
  };
  return cachedArmorMaps;
}

const cachedUnitDecals = new Map<string, THREE.CanvasTexture>();

/**
 * Generates a crisp industrial stencil serial/warning decal texture for mecha shoulder & chest armor.
 */
export function getUnitDecalTexture(unitCode: string, accentHex: string, maxAniso: number): THREE.CanvasTexture {
  const key = `${unitCode}_${accentHex}`;
  const existing = cachedUnitDecals.get(key);
  if (existing) return existing;

  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 128);

  // Dark backing stencil frame
  ctx.fillStyle = 'rgba(20, 24, 30, 0.86)';
  ctx.fillRect(8, 8, 240, 112);
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.55)';
  ctx.lineWidth = 3;
  ctx.strokeRect(12, 12, 232, 104);

  // Top hazard chevron bar
  ctx.save();
  ctx.beginPath();
  ctx.rect(18, 18, 220, 18);
  ctx.clip();
  ctx.fillStyle = accentHex;
  ctx.fillRect(18, 18, 220, 18);
  ctx.fillStyle = '#181c22';
  for (let x = 0; x < 260; x += 28) {
    ctx.beginPath();
    ctx.moveTo(x, 36);
    ctx.lineTo(x + 12, 36);
    ctx.lineTo(x + 24, 18);
    ctx.lineTo(x + 12, 18);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Unit serial code
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 44px monospace';
  ctx.textBaseline = 'middle';
  ctx.fillText(unitCode.slice(0, 6).toUpperCase(), 22, 68);

  // Warning sub-label & tiny caution triangle
  ctx.fillStyle = '#cbd5e1';
  ctx.font = 'bold 13px monospace';
  ctx.fillText('CAUTION // HI-OUTPUT', 22, 101);
  ctx.fillStyle = '#f59e0b';
  ctx.beginPath();
  ctx.moveTo(214, 52);
  ctx.lineTo(234, 86);
  ctx.lineTo(194, 86);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#181c22';
  ctx.font = 'bold 20px monospace';
  ctx.fillText('!', 209, 75);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, maxAniso);
  tex.needsUpdate = true;
  cachedUnitDecals.set(key, tex);
  return tex;
}

/**
 * Generates radial soft shadow texture for contact grounding under fighters.
 */
export function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(128, 128, 12, 128, 128, 124);
  grad.addColorStop(0, 'rgba(0,0,0,0.72)');
  grad.addColorStop(0.5, 'rgba(0,0,0,0.36)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates sky dome gradient texture matching each arena's atmosphere.
 */
export function createSkyGradientTexture(topHex: string, bottomHex: string, sunTint?: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, topHex);
  grad.addColorStop(0.52, bottomHex);
  if (sunTint) {
    grad.addColorStop(0.62, sunTint);
  }
  grad.addColorStop(1, bottomHex);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 512);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates procedural PBR textures for each arena combat floor.
 */
export function getArenaFloorTextures(arenaId: ArenaId, maxAniso: number) {
  const existing = cachedArenaFloors.get(arenaId);
  if (existing) return existing;

  const size = 1024;
  const cCanvas = document.createElement('canvas');
  cCanvas.width = size;
  cCanvas.height = size;
  const ctx = cCanvas.getContext('2d')!;

  const bCanvas = document.createElement('canvas');
  bCanvas.width = size;
  bCanvas.height = size;
  const bCtx = bCanvas.getContext('2d')!;

  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rCtx = rCanvas.getContext('2d')!;

  const cx = size / 2;
  const cy = size / 2;

  // Base fill per arena
  if (arenaId === 'neon_scrapyard') {
    ctx.fillStyle = '#1b2029';
    ctx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#999999';
    rCtx.fillRect(0, 0, size, size);

    // Steel plate grid
    for (let y = 0; y < size; y += 128) {
      for (let x = 0; x < size; x += 128) {
        const shade = 24 + Math.floor(Math.random() * 14);
        ctx.fillStyle = `rgb(${shade},${shade + 4},${shade + 12})`;
        ctx.fillRect(x + 3, y + 3, 122, 122);
        bCtx.fillStyle = '#a0a0a0';
        bCtx.fillRect(x + 4, y + 4, 120, 120);
        rCtx.fillStyle = Math.random() > 0.65 ? '#555555' : '#9c9c9c'; // wet oil patches
        rCtx.fillRect(x + 4, y + 4, 120, 120);
      }
    }
    // Hazard ring
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 22;
    ctx.setLineDash([42, 26]);
    ctx.beginPath();
    ctx.arc(cx, cy, 435, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    // Cyan center emblem
    ctx.strokeStyle = 'rgba(34,211,238,0.65)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(cx, cy, 190, 0, Math.PI * 2);
    ctx.stroke();
  } else if (arenaId === 'desert_canyon') {
    ctx.fillStyle = '#a96e46';
    ctx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#707070';
    bCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#d4d4d4';
    rCtx.fillRect(0, 0, size, size);
    // Cracked sandstone patches
    for (let i = 0; i < 420; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const rad = 12 + Math.random() * 68;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(130,76,42,0.22)' : 'rgba(205,148,100,0.2)';
      ctx.beginPath();
      ctx.arc(x, y, rad, 0, Math.PI * 2);
      ctx.fill();
      bCtx.fillStyle = i % 2 === 0 ? 'rgba(40,40,40,0.25)' : 'rgba(165,165,165,0.22)';
      bCtx.beginPath();
      bCtx.arc(x, y, rad * 0.7, 0, Math.PI * 2);
      bCtx.fill();
    }
    // Weathered combat ring
    ctx.strokeStyle = 'rgba(245, 190, 120, 0.5)';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(cx, cy, 420, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(92, 48, 25, 0.45)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, cy, 185, 0, Math.PI * 2);
    ctx.stroke();
  } else if (arenaId === 'arctic_glacier') {
    ctx.fillStyle = '#b9d8ec';
    ctx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#888888';
    bCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#505050'; // shiny ice
    rCtx.fillRect(0, 0, size, size);
    // Snow drifts
    for (let i = 0; i < 240; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const rad = 20 + Math.random() * 80;
      ctx.fillStyle = 'rgba(240,249,255,0.28)';
      ctx.beginPath();
      ctx.arc(x, y, rad, 0, Math.PI * 2);
      ctx.fill();
      rCtx.fillStyle = 'rgba(210,210,210,0.35)';
      rCtx.beginPath();
      rCtx.arc(x, y, rad, 0, Math.PI * 2);
      rCtx.fill();
    }
    // Glowing blue glacial cracks
    for (let i = 0; i < 18; i++) {
      let x = cx + (Math.random() - 0.5) * 650;
      let y = cy + (Math.random() - 0.5) * 650;
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2.5 + Math.random() * 3;
      bCtx.strokeStyle = '#202020';
      bCtx.lineWidth = 5;
      ctx.beginPath();
      bCtx.beginPath();
      ctx.moveTo(x, y);
      bCtx.moveTo(x, y);
      for (let s = 0; s < 5; s++) {
        x += (Math.random() - 0.5) * 140;
        y += (Math.random() - 0.5) * 140;
        ctx.lineTo(x, y);
        bCtx.lineTo(x, y);
      }
      ctx.stroke();
      bCtx.stroke();
    }
    ctx.strokeStyle = 'rgba(14,116,144,0.45)';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(cx, cy, 430, 0, Math.PI * 2);
    ctx.stroke();
  } else if (arenaId === 'sunken_ruin') {
    ctx.fillStyle = '#48524b';
    ctx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#bdbdbd';
    rCtx.fillRect(0, 0, size, size);
    // Broken concrete tiles
    for (let y = 0; y < size; y += 96) {
      for (let x = 0; x < size; x += 96) {
        const s = 68 + Math.floor(Math.random() * 20);
        ctx.fillStyle = `rgb(${s},${s + 6},${s})`;
        ctx.fillRect(x + 4, y + 4, 88, 88);
        bCtx.fillStyle = '#a2a2a2';
        bCtx.fillRect(x + 5, y + 5, 86, 86);
      }
    }
    // Moss patches
    for (let i = 0; i < 200; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const rad = 14 + Math.random() * 52;
      ctx.fillStyle = 'rgba(65,120,62,0.34)';
      ctx.beginPath();
      ctx.arc(x, y, rad, 0, Math.PI * 2);
      ctx.fill();
      rCtx.fillStyle = 'rgba(230,230,230,0.45)';
      rCtx.beginPath();
      rCtx.arc(x, y, rad, 0, Math.PI * 2);
      rCtx.fill();
    }
    ctx.strokeStyle = 'rgba(163,230,53,0.45)';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(cx, cy, 425, 0, Math.PI * 2);
    ctx.stroke();
  } else if (arenaId === 'volcanic_forge') {
    ctx.fillStyle = '#201919';
    ctx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#7c7c7c';
    bCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#888888';
    rCtx.fillRect(0, 0, size, size);
    // Heavy steel grate deck
    for (let y = 0; y < size; y += 64) {
      for (let x = 0; x < size; x += 64) {
        ctx.fillStyle = '#2e2524';
        ctx.fillRect(x + 4, y + 4, 56, 56);
        bCtx.fillStyle = '#b4b4b4';
        bCtx.fillRect(x + 4, y + 4, 56, 56);
      }
    }
    // Glowing lava seam ring
    ctx.strokeStyle = '#f97316';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.arc(cx, cy, 435, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(cx, cy, 200, 0, Math.PI * 2);
    ctx.stroke();
    // Crossed forge rivets
    ctx.strokeStyle = '#fb923c';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(cx - 430, cy);
    ctx.lineTo(cx - 205, cy);
    ctx.moveTo(cx + 205, cy);
    ctx.lineTo(cx + 430, cy);
    ctx.stroke();
  } else {
    // sky_carrier
    ctx.fillStyle = '#475569';
    ctx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#888888';
    bCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#909090';
    rCtx.fillRect(0, 0, size, size);
    // Flight deck painted stripes
    ctx.fillStyle = '#3b485b';
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.lineWidth = 12;
    ctx.setLineDash([48, 36]);
    ctx.beginPath();
    ctx.moveTo(0, cy);
    ctx.lineTo(size, cy);
    ctx.stroke();
    ctx.setLineDash([]);
    // Yellow carrier combat ring
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 16;
    ctx.beginPath();
    ctx.arc(cx, cy, 435, 0, Math.PI * 2);
    ctx.stroke();
    // Subtle deck plating
    bCtx.strokeStyle = '#505050';
    bCtx.lineWidth = 3;
    for (let i = 0; i < size; i += 128) {
      bCtx.beginPath();
      bCtx.moveTo(i, 0);
      bCtx.lineTo(i, size);
      bCtx.moveTo(0, i);
      bCtx.lineTo(size, i);
      bCtx.stroke();
    }
    ctx.strokeStyle = 'rgba(56,189,248,0.65)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(cx, cy, 185, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Subtle radial outer edge vignette
  const vGrad = ctx.createRadialGradient(cx, cy, size * 0.34, cx, cy, size * 0.52);
  vGrad.addColorStop(0, 'rgba(0,0,0,0)');
  vGrad.addColorStop(1, 'rgba(0,0,0,0.45)');
  ctx.fillStyle = vGrad;
  ctx.fillRect(0, 0, size, size);

  const bundle = {
    map: configureTex(new THREE.CanvasTexture(cCanvas), true, maxAniso, 1, 1),
    bumpMap: configureTex(new THREE.CanvasTexture(bCanvas), false, maxAniso, 1, 1),
    roughnessMap: configureTex(new THREE.CanvasTexture(rCanvas), false, maxAniso, 1, 1),
  };
  cachedArenaFloors.set(arenaId, bundle);
  return bundle;
}
