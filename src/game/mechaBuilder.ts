import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FighterDef, HeadShape } from './types';
import { getArmorMaps } from './textures';

const _greebleRaycaster = new THREE.Raycaster();
const _worldOrigin = new THREE.Vector3();
const _worldDir = new THREE.Vector3();
const _localHit = new THREE.Vector3();
const _localNorm = new THREE.Vector3();
const _localDirCheck = new THREE.Vector3();
const _zAxis = new THREE.Vector3(0, 0, 1);

/**
 * Raycasts from outside an armor mesh inward and mounts a 3D mechanical detail
 * strictly flush and slightly embedded into the exact beveled face (zero floating parts).
 */
function mountOnSurface(
  target: THREE.Mesh,
  localOrigin: [number, number, number],
  localDir: [number, number, number],
  detail: THREE.Object3D,
  embed = 0.018,
  rollZ = 0,
): THREE.Object3D | null {
  target.updateWorldMatrix(true, false);
  _localDirCheck.set(localDir[0], localDir[1], localDir[2]).normalize();
  _worldOrigin.set(localOrigin[0], localOrigin[1], localOrigin[2]).applyMatrix4(target.matrixWorld);
  _worldDir.copy(_localDirCheck).transformDirection(target.matrixWorld).normalize();
  _greebleRaycaster.set(_worldOrigin, _worldDir);
  const hits = _greebleRaycaster.intersectObject(target, false);
  if (hits.length === 0 || !hits[0].face) return null;

  _localHit.copy(hits[0].point);
  target.worldToLocal(_localHit);
  _localNorm.copy(hits[0].face.normal).normalize();
  if (_localNorm.dot(_localDirCheck) > 0) _localNorm.negate();

  detail.position.copy(_localHit).addScaledVector(_localNorm, -embed);
  detail.quaternion.setFromUnitVectors(_zAxis, _localNorm);
  if (rollZ !== 0) detail.rotateZ(rollZ);
  target.add(detail);
  return detail;
}

export interface LimbRig {
  upper: THREE.Group;
  lower: THREE.Group;
  foot: THREE.Group;
  baseUpperRotX: number;
  baseLowerRotX: number;
  baseFootRotX: number;
}

export interface MechaRig {
  def: FighterDef;
  root: THREE.Group;
  bodyPivot: THREE.Group;
  torso: THREE.Group;
  neck: THREE.Group;
  head: THREE.Group;
  jaw: THREE.Group;
  armL: LimbRig;
  armR: LimbRig;
  legL: LimbRig;
  legR: LimbRig;
  tailSegments: THREE.Group[];
  extraTails: THREE.Group[][];
  wingL: THREE.Group | null;
  wingR: THREE.Group | null;
  spinnerMeshes: THREE.Object3D[];
  coreMesh: THREE.Mesh;
  emissiveMat: THREE.MeshStandardMaterial;
  primaryMat: THREE.MeshStandardMaterial;
  muzzlePoint: THREE.Object3D;
  smokePoint: THREE.Object3D;
  baseBodyY: number;
  height: number;
  bodyRadius: number;
  groundedParts: THREE.Object3D[];
  disposables: { geometries: THREE.BufferGeometry[]; materials: THREE.Material[] };
}

// ============================================================================
// CLEAN FLAT-FACETED ANGULAR BLOCK HELPERS (Ref: Orange Desert Mecha)
// ============================================================================

function boxGeo(w: number, h: number, d: number): THREE.BoxGeometry {
  return new THREE.BoxGeometry(Math.max(0.01, w), Math.max(0.01, h), Math.max(0.01, d));
}

/**
 * Mandatory beveled armor plate helper using ExtrudeGeometry with true 2-segment chamfers
 * so every silhouette catches light along crisp angled bevels (never 90° Minecraft blocks).
 */
function createArmorPlate(
  shapePoints: [number, number][],
  depth: number,
  bevelSize = 0.08,
  bevelThickness = 0.08,
): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  s.moveTo(shapePoints[0][0], shapePoints[0][1]);
  for (let i = 1; i < shapePoints.length; i++) s.lineTo(shapePoints[i][0], shapePoints[i][1]);
  s.closePath();

  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const [x, y] of shapePoints) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const minSpan = Math.max(0.02, Math.min(maxX - minX, maxY - minY));
  const safeBevelSize = Math.min(bevelSize, minSpan * 0.22);
  const safeBevelThick = Math.min(bevelThickness, Math.max(0.01, depth) * 0.34);
  const safeDepth = Math.max(0.01, depth - safeBevelThick * 2);

  const g = new THREE.ExtrudeGeometry(s, {
    depth: safeDepth,
    bevelEnabled: safeBevelSize > 0.002 && safeBevelThick > 0.002,
    bevelSize: safeBevelSize,
    bevelThickness: safeBevelThick,
    bevelSegments: minSpan < 0.28 ? 1 : 2,
    curveSegments: 1,
  });
  g.translate(0, 0, -safeDepth / 2);
  g.computeVertexNormals();
  return g;
}

/** Octagonal / hexagonal chamfered plate helper (eliminates 90° corners). */
function hexArmor(w: number, h: number, d: number, cut = 0.24, bevel = 0.055): THREE.ExtrudeGeometry {
  const hw = w * 0.5;
  const hh = h * 0.5;
  const cx = Math.min(hw * 0.48, w * cut);
  const cy = Math.min(hh * 0.48, h * cut);
  return createArmorPlate(
    [
      [-hw + cx, -hh],
      [hw - cx, -hh],
      [hw, -hh + cy],
      [hw, hh - cy],
      [hw - cx, hh],
      [-hw + cx, hh],
      [-hw, hh - cy],
      [-hw, -hh + cy],
    ],
    d,
    bevel,
    bevel * 1.1,
  );
}

/** V-tapered chamfered armor block (wide top shoulders/thighs, narrow tapered bottom). */
function taperVBlock(topW: number, botW: number, h: number, d: number, bevel = 0.055): THREE.ExtrudeGeometry {
  const thw = topW * 0.5;
  const bhw = botW * 0.5;
  const hh = h * 0.5;
  const cutY = hh * 0.24;
  return createArmorPlate(
    [
      [-bhw * 0.82, -hh],
      [bhw * 0.82, -hh],
      [bhw, -hh + cutY],
      [thw, hh - cutY],
      [thw * 0.84, hh],
      [-thw * 0.84, hh],
      [-thw, hh - cutY],
      [-bhw, -hh + cutY],
    ],
    d,
    bevel,
    bevel * 1.05,
  );
}

function bevelPoly(pts: [number, number][], depth: number, bevel = 0.048): THREE.ExtrudeGeometry {
  return createArmorPlate(pts, depth, bevel * 0.82, bevel);
}

/** Extrudes a 2D side profile ([z, y]) along X width, centered on X, with 2-segment bevels. */
function sidePoly(pts: [number, number][], widthX: number, bevel = 0.052): THREE.ExtrudeGeometry {
  const g = createArmorPlate(pts, widthX, bevel * 0.85, bevel);
  g.rotateY(-Math.PI / 2);
  g.computeVertexNormals();
  return g;
}

/** Chamfered tapered trapezoid armor block built on createArmorPlate (bevelSegments: 2). */
function trapBlock(w: number, h: number, d: number, topScale = 0.76, bevel = 0.042): THREE.ExtrudeGeometry {
  const hw = w * 0.5;
  const hh = h * 0.5;
  const tw = hw * topScale;
  const cut = Math.min(hh * 0.22, Math.abs(hw) * 0.16);
  return createArmorPlate(
    [
      [-hw + cut * 0.5, -hh],
      [hw - cut * 0.5, -hh],
      [hw, -hh + cut],
      [tw, hh - cut],
      [tw - cut * 0.5, hh],
      [-tw + cut * 0.5, hh],
      [-tw, hh - cut],
      [-hw, -hh + cut],
    ],
    d,
    bevel * 0.8,
    bevel,
  );
}

/** Tapered hexagonal tail segment that visibly narrows AND flattens along -Z toward the tip. */
function taperHexTail(w: number, h: number, len: number, endScale = 0.66, bevel = 0.025): THREE.BufferGeometry {
  const g = hexArmor(w, h, len, 0.28, bevel);
  const pos = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i);
    // Front (+len/2) stays full size; rear (-len/2) tapers narrower & flatter
    const u = THREE.MathUtils.clamp((len * 0.5 - z) / Math.max(0.01, len), 0, 1);
    const sx = THREE.MathUtils.lerp(1.0, endScale, u);
    const sy = THREE.MathUtils.lerp(1.0, endScale * 0.84, u);
    pos.setX(i, pos.getX(i) * sx);
    pos.setY(i, pos.getY(i) * sy);
  }
  pos.needsUpdate = true;
  g.computeVertexNormals();
  return g;
}

/** Sharp flat angular weapon/mane/ear/feather blade pointing along +Z. */
function bladeGeo(length: number, height: number, thickness: number, tipY = 0.02): THREE.ExtrudeGeometry {
  return sidePoly(
    [
      [0, -height * 0.42],
      [length * 0.62, -height * 0.36 + tipY * 0.3],
      [length, tipY],
      [length * 0.58, height * 0.38 + tipY * 0.3],
      [0, height * 0.46],
    ],
    thickness,
    Math.min(0.01, thickness * 0.25),
  );
}

/**
 * Detailed dark gunmetal circular rotary joint disc with brass rim, radial gear teeth,
 * outer hex bolts, and beveled center axle cap (Zoids-style mechanical joint).
 */
function addJointDisc(
  parent: THREE.Object3D,
  pos: [number, number, number],
  radius: number,
  thickness: number,
  axis: 'x' | 'y' | 'z',
  darkMat: THREE.Material,
  rimMat: THREE.Material,
  track: THREE.BufferGeometry[],
) {
  const g = new THREE.Group();
  g.position.set(pos[0], pos[1], pos[2]);

  // Zoids Wild-style exposed turbine socket drum: flanged outer bearing + inner gear ring + 8 cap bolts + recessed axle boss
  const flangeGeo = new THREE.CylinderGeometry(radius * 1.12, radius * 1.16, thickness * 0.62, 12);
  const outerGeo = new THREE.CylinderGeometry(radius, radius, thickness, 12);
  const rimGeo = new THREE.CylinderGeometry(radius * 0.86, radius * 0.86, thickness + 0.02, 12);
  const coreGeo = new THREE.CylinderGeometry(radius * 0.64, radius * 0.64, thickness + 0.036, 12);
  const socketRingGeo = new THREE.CylinderGeometry(radius * 0.44, radius * 0.48, thickness + 0.052, 8);
  const capGeo = new THREE.CylinderGeometry(radius * 0.27, radius * 0.32, thickness + 0.072, 6);
  const slotGeo = boxGeo(radius * 0.42, thickness + 0.08, radius * 0.09);
  const toothGeo = boxGeo(radius * 0.15, thickness * 0.72, radius * 0.24);
  const boltGeo = new THREE.CylinderGeometry(radius * 0.075, radius * 0.075, thickness + 0.054, 6);
  track.push(flangeGeo, outerGeo, rimGeo, coreGeo, socketRingGeo, capGeo, slotGeo, toothGeo, boltGeo);

  const inner = new THREE.Group();
  if (axis === 'x') inner.rotation.z = Math.PI / 2;
  else if (axis === 'z') inner.rotation.x = Math.PI / 2;

  const mFlange = new THREE.Mesh(flangeGeo, darkMat);
  const mOuter = new THREE.Mesh(outerGeo, darkMat);
  mOuter.castShadow = true;
  const mRim = new THREE.Mesh(rimGeo, rimMat);
  const mCore = new THREE.Mesh(coreGeo, darkMat);
  const mSocket = new THREE.Mesh(socketRingGeo, darkMat);
  const mCap = new THREE.Mesh(capGeo, rimMat);
  const mSlot = new THREE.Mesh(slotGeo, darkMat);
  inner.add(mFlange, mOuter, mRim, mCore, mSocket, mCap, mSlot);

  // 8 radial inner turbine gear lugs
  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2;
    const t = new THREE.Mesh(toothGeo, darkMat);
    t.position.set(Math.cos(ang) * radius * 0.56, 0, Math.sin(ang) * radius * 0.56);
    t.rotation.y = -ang;
    inner.add(t);
  }
  // 8 perimeter hex cap bolts around bearing flange
  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const b = new THREE.Mesh(boltGeo, rimMat);
    b.position.set(Math.cos(ang) * radius * 0.96, 0, Math.sin(ang) * radius * 0.96);
    inner.add(b);
  }

  g.add(inner);
  parent.add(g);
  return g;
}

/** Clean slender hydraulic strut / piston with clevis mounts between two points. */
function addPiston(
  parent: THREE.Object3D,
  a: THREE.Vector3,
  b: THREE.Vector3,
  radius: number,
  darkMat: THREE.Material,
  rodMat: THREE.Material,
  track: THREE.BufferGeometry[],
) {
  const dist = a.distanceTo(b);
  if (dist < 0.04) return;
  const g = new THREE.Group();
  g.position.copy(a).lerp(b, 0.5);
  g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  const housing = new THREE.CylinderGeometry(radius * 1.22, radius * 1.22, dist * 0.56, 8);
  const collar = new THREE.CylinderGeometry(radius * 1.48, radius * 1.48, dist * 0.08, 8);
  const rod = new THREE.CylinderGeometry(radius * 0.68, radius * 0.68, dist * 0.96, 8);
  const mount = boxGeo(radius * 3.1, radius * 2.2, radius * 2.6);
  track.push(housing, collar, rod, mount);
  const mH = new THREE.Mesh(housing, darkMat);
  mH.position.y = -dist * 0.14;
  const mC = new THREE.Mesh(collar, rodMat);
  mC.position.y = dist * 0.14;
  const mR = new THREE.Mesh(rod, rodMat);
  const mA = new THREE.Mesh(mount, darkMat);
  mA.position.y = -dist * 0.46;
  const mB = new THREE.Mesh(mount, darkMat);
  mB.position.y = dist * 0.46;
  g.add(mH, mC, mR, mA, mB);
  parent.add(g);
}

/** Thin curved dark rubber/steel power hose with metallic collar clamps bridging chassis gaps. */
function addPowerCable(
  parent: THREE.Object3D,
  pts: THREE.Vector3[],
  radius: number,
  cableMat: THREE.Material,
  clampMat: THREE.Material,
  track: THREE.BufferGeometry[],
) {
  if (pts.length < 2) return;
  const curve = new THREE.CatmullRomCurve3(pts);
  const tubeGeo = new THREE.TubeGeometry(curve, 10, radius, 6, false);
  track.push(tubeGeo);
  const mesh = new THREE.Mesh(tubeGeo, cableMat);
  mesh.castShadow = true;
  parent.add(mesh);
  const clampGeo = new THREE.CylinderGeometry(radius * 1.42, radius * 1.42, radius * 1.9, 6);
  track.push(clampGeo);
  for (const t of [0.22, 0.5, 0.78]) {
    const c = new THREE.Mesh(clampGeo, clampMat);
    c.position.copy(curve.getPoint(t));
    c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), curve.getTangent(t));
    parent.add(c);
  }
}

/** Semi-transparent glossy Zoids-style armored cockpit canopy with interior HUD tray & thin metal frame bars. */
function addCockpitCanopy(
  parent: THREE.Object3D,
  pos: [number, number, number],
  rot: [number, number, number],
  w: number,
  h: number,
  d: number,
  glassMat: THREE.Material,
  frameMat: THREE.Material,
  hudMat: THREE.Material,
  track: THREE.BufferGeometry[],
) {
  const g = new THREE.Group();
  g.position.set(pos[0], pos[1], pos[2]);
  g.rotation.set(rot[0], rot[1], rot[2]);

  // Dark recessed interior cockpit basin + tiny glowing console HUD strip
  const trayGeo = trapBlock(w * 0.94, h * 0.52, d * 0.92, 0.8, 0.004);
  const hudGeo = boxGeo(w * 0.46, Math.max(0.014, h * 0.24), Math.max(0.02, d * 0.14));
  const seatGeo = boxGeo(w * 0.34, Math.max(0.022, h * 0.48), Math.max(0.04, d * 0.22));
  track.push(trayGeo, hudGeo, seatGeo);
  const tray = new THREE.Mesh(trayGeo, frameMat);
  tray.position.y = -h * 0.22;
  const hud = new THREE.Mesh(hudGeo, hudMat);
  hud.position.set(0, -h * 0.02, d * 0.24);
  hud.rotation.x = -0.35;
  const seat = new THREE.Mesh(seatGeo, frameMat);
  seat.position.set(0, -h * 0.02, -d * 0.12);
  g.add(tray, hud, seat);

  // Glossy semi-transparent tinted canopy glass slab
  const canopyGeo = trapBlock(w, h * 1.18, d, 0.76, 0.009);
  track.push(canopyGeo);
  const canopy = new THREE.Mesh(canopyGeo, glassMat);
  canopy.position.y = h * 0.16;
  canopy.renderOrder = 2;
  g.add(canopy);

  // Crisp thin gunmetal canopy frame bars (perimeter + center divider)
  const barThick = Math.max(0.014, Math.min(w, d) * 0.075);
  const centerBarGeo = boxGeo(barThick * 0.85, barThick, d * 1.02);
  const sideBarGeo = boxGeo(barThick, barThick, d * 1.02);
  const crossBarGeo = boxGeo(w * 0.96, barThick, barThick);
  track.push(centerBarGeo, sideBarGeo, crossBarGeo);
  const topY = h * 0.68;
  const centerBar = new THREE.Mesh(centerBarGeo, frameMat);
  centerBar.position.set(0, topY, 0);
  const leftBar = new THREE.Mesh(sideBarGeo, frameMat);
  leftBar.position.set(-w * 0.4, topY * 0.88, 0);
  leftBar.rotation.z = 0.28;
  const rightBar = new THREE.Mesh(sideBarGeo, frameMat);
  rightBar.position.set(w * 0.4, topY * 0.88, 0);
  rightBar.rotation.z = -0.28;
  const frontBar = new THREE.Mesh(crossBarGeo, frameMat);
  frontBar.position.set(0, topY * 0.86, d * 0.44);
  const backBar = new THREE.Mesh(crossBarGeo, frameMat);
  backBar.position.set(0, topY * 0.86, -d * 0.44);
  g.add(centerBar, leftBar, rightBar, frontBar, backBar);

  parent.add(g);
  return g;
}

function addSegmentedHorn(
  parent: THREE.Object3D,
  pts: THREE.Vector3[],
  baseSize: number,
  mat: THREE.Material,
  track: THREE.BufferGeometry[],
) {
  const curve = new THREE.CatmullRomCurve3(pts);
  const count = Math.max(5, pts.length * 3);
  for (let i = 0; i < count; i++) {
    const t0 = i / count;
    const t1 = (i + 1) / count;
    const tm = (t0 + t1) * 0.5;
    const p0 = curve.getPoint(t0);
    const p1 = curve.getPoint(t1);
    const len = Math.max(0.03, p0.distanceTo(p1) * 1.18);
    const r = Math.max(0.014, baseSize * (1 - tm * 0.72));
    const g = trapBlock(r * 1.8, len, r * 1.6, 0.68, 0.006);
    track.push(g);
    const m = new THREE.Mesh(g, mat);
    m.position.copy(p0).lerp(p1, 0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), p1.clone().sub(p0).normalize());
    m.castShadow = true;
    parent.add(m);
  }
}

function makeEmptyLimbRig(): LimbRig {
  return {
    upper: new THREE.Group(),
    lower: new THREE.Group(),
    foot: new THREE.Group(),
    baseUpperRotX: 0,
    baseLowerRotX: 0,
    baseFootRotX: 0,
  };
}

/**
 * Merges all static descendant meshes & EdgesGeometry lines inside a single animated bone
 * grouped by material. Cuts ~1,100+ draw calls down to ~95 per mecha with zero visual loss.
 */
function normalizeForMerge(src: THREE.BufferGeometry, matrix: THREE.Matrix4, includeUv: boolean): THREE.BufferGeometry {
  const g = src.index ? src.toNonIndexed() : src.clone();
  g.applyMatrix4(matrix);
  const posAttr = g.getAttribute('position');
  if (includeUv) {
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    if (!g.getAttribute('uv')) {
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(posAttr.count * 2), 2));
    }
    for (const key of Object.keys(g.attributes)) {
      if (key !== 'position' && key !== 'normal' && key !== 'uv') {
        g.deleteAttribute(key);
      }
    }
  } else {
    for (const key of Object.keys(g.attributes)) {
      if (key !== 'position') g.deleteAttribute(key);
    }
  }
  return g;
}

function mergeBoneByMaterial(
  bone: THREE.Object3D,
  stopSet: Set<THREE.Object3D>,
  castShadow: boolean,
  shadowSkipMats: Set<THREE.Material>,
  edgeLineMat: THREE.Material,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
) {
  bone.updateMatrixWorld(true);
  const invBone = bone.matrixWorld.clone().invert();
  const meshBuckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const lineGeos: THREE.BufferGeometry[] = [];
  const toRemove: THREE.Object3D[] = [];
  const relMat = new THREE.Matrix4();

  const hasKeptDescendant = (node: THREE.Object3D): boolean => {
    for (const c of node.children) {
      if (stopSet.has(c)) return true;
      if (c instanceof THREE.Mesh && !Array.isArray(c.material) && c.material.transparent) return true;
      if (hasKeptDescendant(c)) return true;
    }
    return false;
  };

  const walk = (node: THREE.Object3D) => {
    const children = [...node.children];
    for (const ch of children) {
      if (stopSet.has(ch)) continue;
      if (ch instanceof THREE.LineSegments) {
        relMat.multiplyMatrices(invBone, ch.matrixWorld);
        lineGeos.push(normalizeForMerge(ch.geometry, relMat, false));
        toRemove.push(ch);
      } else if (ch instanceof THREE.Mesh) {
        const mat = ch.material;
        if (!Array.isArray(mat) && !mat.transparent && !hasKeptDescendant(ch)) {
          relMat.multiplyMatrices(invBone, ch.matrixWorld);
          let arr = meshBuckets.get(mat);
          if (!arr) {
            arr = [];
            meshBuckets.set(mat, arr);
          }
          arr.push(normalizeForMerge(ch.geometry, relMat, true));
          // Also walk any Lines/sub-children attached to this mesh (EdgesGeometry & greebles!)
          walk(ch);
          toRemove.push(ch);
        } else {
          // Keep transparent or parent-of-protected meshes intact, still walk children
          walk(ch);
        }
      } else {
        walk(ch);
        // Clean up wrapper groups that hold only merged static children
        if (ch instanceof THREE.Group && ch.children.length === 0) {
          toRemove.push(ch);
        }
      }
    }
  };

  walk(bone);

  for (const obj of toRemove) {
    obj.parent?.remove(obj);
  }
  // Remove any leftover empty static wrapper groups inside bone
  const pruneEmpty = (node: THREE.Object3D) => {
    for (const ch of [...node.children]) {
      if (stopSet.has(ch)) continue;
      if (ch instanceof THREE.Group) {
        pruneEmpty(ch);
        if (ch.children.length === 0) node.remove(ch);
      }
    }
  };
  pruneEmpty(bone);

  for (const [mat, list] of meshBuckets.entries()) {
    if (list.length === 0) continue;
    const merged = list.length === 1 ? list[0] : mergeGeometries(list, false);
    if (merged) {
      if (list.length > 1) list.forEach((g) => g.dispose());
      trackGeo(merged);
      const m = new THREE.Mesh(merged, mat);
      const allowShadow = castShadow && !shadowSkipMats.has(mat);
      m.castShadow = allowShadow;
      m.receiveShadow = !shadowSkipMats.has(mat);
      bone.add(m);
    } else {
      for (const g of list) {
        trackGeo(g);
        const m = new THREE.Mesh(g, mat);
        m.castShadow = castShadow && !shadowSkipMats.has(mat);
        m.receiveShadow = !shadowSkipMats.has(mat);
        bone.add(m);
      }
    }
  }

  if (lineGeos.length > 0) {
    const mergedLines = lineGeos.length === 1 ? lineGeos[0] : mergeGeometries(lineGeos, false);
    if (mergedLines) {
      if (lineGeos.length > 1) lineGeos.forEach((g) => g.dispose());
      trackGeo(mergedLines);
      bone.add(new THREE.LineSegments(mergedLines, edgeLineMat));
    } else {
      for (const g of lineGeos) {
        trackGeo(g);
        bone.add(new THREE.LineSegments(g, edgeLineMat));
      }
    }
  }
}

// ============================================================================
// MAIN MECHA RIG BUILDER — ALL 30 MECHAS IN CLEAN ANGULAR BLOCK ARCHITECTURE
// ============================================================================

export function buildMechaRig(def: FighterDef, maxAniso: number, castShadow = true): MechaRig {
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const spinners: THREE.Object3D[] = [];

  const armorMaps = getArmorMaps(maxAniso);

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };

  // Crisp dark chamfer/edge highlight line material for angular armor definition
  const edgeLineMat = trackMat(
    new THREE.LineBasicMaterial({
      color: '#15181e',
      transparent: true,
      opacity: 0.72,
    }),
  );

  // 3-Tier High-Contrast Zoids PBR Materials:
  // 1) Primary armor (with procedural panel lines, rivets, scratches, decals & bump/roughness maps)
  const primaryMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: def.primaryColor,
      map: armorMaps.albedoMap,
      bumpMap: armorMaps.bumpMap,
      bumpScale: 0.045,
      roughnessMap: armorMaps.roughnessMap,
      roughness: Math.max(0.46, def.armorRoughness + 0.08),
      metalness: Math.min(0.62, Math.max(0.32, def.armorMetalness)),
      flatShading: true,
    }),
  );
  // 2) Secondary sub-plates & trim (contrasting finish + panel bump)
  const secondaryMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: def.secondaryColor,
      map: armorMaps.albedoMap,
      bumpMap: armorMaps.bumpMap,
      bumpScale: 0.03,
      roughnessMap: armorMaps.roughnessMap,
      roughness: 0.76,
      metalness: 0.24,
      flatShading: true,
    }),
  );
  // 3) Dark steel / gunmetal inner chassis, vents, pistons, joints & cables (carbon weave finish)
  const frameMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#20242c',
      map: armorMaps.carbonAlbedo,
      bumpMap: armorMaps.carbonBump,
      bumpScale: 0.025,
      roughness: 0.44,
      metalness: 0.78,
      flatShading: true,
    }),
  );
  const cableMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#171a20',
      roughness: 0.68,
      metalness: 0.32,
    }),
  );
  const lightTrimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#cfd6de',
      bumpMap: armorMaps.bumpMap,
      bumpScale: 0.02,
      roughness: 0.44,
      metalness: 0.48,
      flatShading: true,
    }),
  );
  const chromeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#dce4ec',
      roughness: 0.16,
      metalness: 0.94,
    }),
  );
  const brassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#d4ab55',
      roughness: 0.3,
      metalness: 0.88,
      flatShading: true,
    }),
  );
  // High-contrast dark tempered steel for claws / blades
  const clawMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#232933',
      roughness: 0.24,
      metalness: 0.88,
      flatShading: true,
    }),
  );
  // Polished silver steel for fangs, teeth, beaks & whisker blades
  const fangMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#e5ebf2',
      roughness: 0.18,
      metalness: 0.92,
      flatShading: true,
    }),
  );
  const accentMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: def.accentColor,
      bumpMap: armorMaps.bumpMap,
      bumpScale: 0.022,
      roughness: 0.36,
      metalness: 0.62,
      flatShading: true,
    }),
  );
  const emissiveMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: def.emissiveColor,
      emissive: def.emissiveColor,
      emissiveIntensity: 2.2,
      roughness: 0.14,
      metalness: 0.1,
      flatShading: true,
    }),
  );
  // Semi-transparent glossy tinted cockpit canopy glass
  const glassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: '#2c4863',
      emissive: def.emissiveColor,
      emissiveIntensity: 0.26,
      transparent: true,
      opacity: 0.62,
      roughness: 0.06,
      metalness: 0.18,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      reflectivity: 1.0,
      depthWrite: false,
      flatShading: true,
    }),
  );
  const edgedMats = new Set<THREE.Material>([primaryMat, secondaryMat, lightTrimMat, accentMat]);

  const shadowSkipMats = new Set<THREE.Material>([emissiveMat, glassMat, chromeMat, brassMat, cableMat, fangMat]);
  const addMesh = (
    parent: THREE.Object3D,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    pos?: [number, number, number],
    rot?: [number, number, number],
    skipEdges = false,
  ) => {
    const m = new THREE.Mesh(geo, mat);
    if (pos) m.position.set(pos[0], pos[1], pos[2]);
    if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
    m.castShadow = castShadow && !shadowSkipMats.has(mat);
    m.receiveShadow = !shadowSkipMats.has(mat);
    if (!skipEdges && edgedMats.has(mat)) {
      if (!geo.boundingBox) geo.computeBoundingBox();
      const bb = geo.boundingBox;
      const maxSpan = bb
        ? Math.max(bb.max.x - bb.min.x, bb.max.y - bb.min.y, bb.max.z - bb.min.z)
        : 0;
      if (maxSpan >= 0.28) {
        const eGeo = trackGeo(new THREE.EdgesGeometry(geo, 32));
        const lines = new THREE.LineSegments(eGeo, edgeLineMat);
        m.add(lines);
      }
    }
    parent.add(m);
    return m;
  };

  // =========================================================================
  // REAL 3D SMALL MECHANICAL GREEBLE BUILDERS (Base at z=0, protrudes +Z)
  // Zero flat pasted images — every piece is solid 3D hardware mounted flush!
  // =========================================================================
  const makeHexBolt = (r = 0.022, h = 0.032, mat: THREE.Material = brassMat): THREE.Group => {
    const g = new THREE.Group();
    const wGeo = trackGeo(new THREE.CylinderGeometry(r * 1.32, r * 1.38, h * 0.6, 6));
    wGeo.rotateX(Math.PI / 2);
    const nGeo = trackGeo(new THREE.CylinderGeometry(r * 0.92, r * 0.96, h, 6));
    nGeo.rotateX(Math.PI / 2);
    const w = new THREE.Mesh(wGeo, frameMat);
    w.position.z = h * 0.2;
    const n = new THREE.Mesh(nGeo, mat);
    n.position.z = h * 0.65;
    n.castShadow = castShadow;
    g.add(w, n);
    return g;
  };

  const makeBoltRow = (count: number, spacing: number, r = 0.018, mat: THREE.Material = brassMat): THREE.Group => {
    const g = new THREE.Group();
    for (let i = 0; i < count; i++) {
      const b = makeHexBolt(r, r * 1.45, mat);
      b.position.x = (i - (count - 1) * 0.5) * spacing;
      g.add(b);
    }
    return g;
  };

  const makeAccessHatch = (w: number, h: number, d = 0.042): THREE.Group => {
    const g = new THREE.Group();
    const frameGeo = trackGeo(hexArmor(w, h, d, 0.2, 0.008));
    const lidGeo = trackGeo(hexArmor(w * 0.84, h * 0.78, d * 0.82, 0.2, 0.006));
    const frame = new THREE.Mesh(frameGeo, frameMat);
    frame.position.z = d * 0.3;
    const lid = new THREE.Mesh(lidGeo, secondaryMat);
    lid.position.z = d * 0.76;
    lid.castShadow = castShadow;
    g.add(frame, lid);
    // Side hinge knuckles
    const hGeo = trackGeo(new THREE.CylinderGeometry(d * 0.28, d * 0.28, h * 0.16, 6));
    for (const hy of [-h * 0.2, h * 0.2]) {
      const hg = new THREE.Mesh(hGeo, chromeMat);
      hg.position.set(-w * 0.42, hy, d * 0.82);
      g.add(hg);
    }
    // Raised 3D latch handle bar
    const postGeo = trackGeo(boxGeo(d * 0.26, d * 0.26, d * 0.65));
    const barGeo = trackGeo(boxGeo(d * 0.22, h * 0.36, d * 0.22));
    for (const py of [-h * 0.14, h * 0.14]) {
      const p = new THREE.Mesh(postGeo, frameMat);
      p.position.set(w * 0.2, py, d * 1.15);
      g.add(p);
    }
    const bar = new THREE.Mesh(barGeo, lightTrimMat);
    bar.position.set(w * 0.2, 0, d * 1.48);
    g.add(bar);
    // 4 tiny corner bolts
    const bR = Math.min(w, h) * 0.075;
    for (const bx of [-w * 0.33, w * 0.33]) {
      for (const by of [-h * 0.28, h * 0.28]) {
        const b = makeHexBolt(Math.max(0.01, bR), d * 0.55, brassMat);
        b.position.set(bx, by, d * 0.92);
        g.add(b);
      }
    }
    return g;
  };

  const makeGrabRail = (w: number, h = 0.044): THREE.Group => {
    const g = new THREE.Group();
    const r = Math.max(0.009, h * 0.18);
    const postGeo = trackGeo(new THREE.CylinderGeometry(r, r, h, 6));
    postGeo.rotateX(Math.PI / 2);
    const railGeo = trackGeo(new THREE.CylinderGeometry(r * 0.92, r * 0.92, w, 6));
    railGeo.rotateZ(Math.PI / 2);
    const padGeo = trackGeo(hexArmor(r * 3.4, r * 3.4, r * 2.2, 0.28, 0.004));
    for (const sx of [-w * 0.44, w * 0.44]) {
      const pad = new THREE.Mesh(padGeo, frameMat);
      pad.position.set(sx, 0, r * 0.5);
      const post = new THREE.Mesh(postGeo, chromeMat);
      post.position.set(sx, 0, h * 0.48);
      g.add(pad, post);
    }
    const rail = new THREE.Mesh(railGeo, lightTrimMat);
    rail.position.z = h * 0.92;
    rail.castShadow = castShadow;
    g.add(rail);
    return g;
  };

  const makeMicroSensor = (r = 0.036, glow = true): THREE.Group => {
    const g = new THREE.Group();
    const baseGeo = trackGeo(new THREE.CylinderGeometry(r * 1.18, r * 1.28, r * 0.95, 6));
    baseGeo.rotateX(Math.PI / 2);
    const ringGeo = trackGeo(new THREE.CylinderGeometry(r * 0.92, r * 0.92, r * 1.18, 8));
    ringGeo.rotateX(Math.PI / 2);
    const lensGeo = trackGeo(new THREE.CylinderGeometry(r * 0.56, r * 0.62, r * 1.32, 8));
    lensGeo.rotateX(Math.PI / 2);
    const base = new THREE.Mesh(baseGeo, frameMat);
    base.position.z = r * 0.35;
    const ring = new THREE.Mesh(ringGeo, brassMat);
    ring.position.z = r * 0.48;
    const lens = new THREE.Mesh(lensGeo, glow ? emissiveMat : chromeMat);
    lens.position.z = r * 0.52;
    g.add(base, ring, lens);
    return g;
  };

  const makeExhaustStack = (r = 0.036, len = 0.14): THREE.Group => {
    const g = new THREE.Group();
    const flangeGeo = trackGeo(hexArmor(r * 2.9, r * 2.9, r * 1.1, 0.28, 0.005));
    const pipeGeo = trackGeo(new THREE.CylinderGeometry(r * 0.92, r * 1.05, len, 8));
    pipeGeo.rotateX(Math.PI / 2);
    const boreGeo = trackGeo(new THREE.CylinderGeometry(r * 0.62, r * 0.62, len * 0.35, 8));
    boreGeo.rotateX(Math.PI / 2);
    const collarGeo = trackGeo(new THREE.CylinderGeometry(r * 1.14, r * 1.14, r * 0.65, 8));
    collarGeo.rotateX(Math.PI / 2);
    const flange = new THREE.Mesh(flangeGeo, frameMat);
    flange.position.z = r * 0.32;
    const pipe = new THREE.Mesh(pipeGeo, chromeMat);
    pipe.position.z = len * 0.5;
    pipe.castShadow = castShadow;
    const collar = new THREE.Mesh(collarGeo, brassMat);
    collar.position.z = len * 0.72;
    const bore = new THREE.Mesh(boreGeo, cableMat);
    bore.position.z = len * 0.92;
    g.add(flange, pipe, collar, bore);
    return g;
  };

  const makeAntennaPod = (h = 0.24): THREE.Group => {
    const g = new THREE.Group();
    const baseGeo = trackGeo(hexArmor(0.068, 0.068, 0.055, 0.28, 0.006));
    const rodGeo = trackGeo(new THREE.CylinderGeometry(0.007, 0.015, h, 6));
    rodGeo.rotateX(Math.PI / 2);
    const tipGeo = trackGeo(boxGeo(0.022, 0.022, 0.032));
    const base = new THREE.Mesh(baseGeo, frameMat);
    base.position.z = 0.022;
    const rod = new THREE.Mesh(rodGeo, chromeMat);
    rod.position.z = h * 0.52;
    rod.castShadow = castShadow;
    const tip = new THREE.Mesh(tipGeo, emissiveMat);
    tip.position.z = h * 1.02;
    g.add(base, rod, tip);
    return g;
  };

  const makeArmorStrap = (w: number, h: number): THREE.Group => {
    const g = new THREE.Group();
    const strapGeo = trackGeo(hexArmor(w, h, 0.036, 0.22, 0.005));
    const strap = new THREE.Mesh(strapGeo, lightTrimMat);
    strap.position.z = 0.014;
    strap.castShadow = castShadow;
    g.add(strap);
    for (const sx of [-w * 0.36, w * 0.36]) {
      const b = makeHexBolt(Math.max(0.01, h * 0.26), 0.028, brassMat);
      b.position.set(sx, 0, 0.026);
      g.add(b);
    }
    return g;
  };

  const makeVentBox = (w: number, h: number, count: number, glow = true): THREE.Group => {
    const g = new THREE.Group();
    const depth = 0.075;
    const backGeo = trackGeo(boxGeo(w, h, depth));
    const back = new THREE.Mesh(backGeo, glow ? emissiveMat : frameMat);
    back.scale.set(0.92, 0.9, 0.65);
    back.position.z = depth * 0.24;
    g.add(back);

    const rimH = trackGeo(boxGeo(w * 1.06, Math.max(0.015, h * 0.14), depth * 1.12));
    const rimV = trackGeo(boxGeo(Math.max(0.015, w * 0.09), h * 1.06, depth * 1.12));
    const top = new THREE.Mesh(rimH, frameMat);
    top.position.set(0, h * 0.46, depth * 0.36);
    const bot = new THREE.Mesh(rimH, frameMat);
    bot.position.set(0, -h * 0.46, depth * 0.36);
    const left = new THREE.Mesh(rimV, frameMat);
    left.position.set(-w * 0.48, 0, depth * 0.36);
    const right = new THREE.Mesh(rimV, frameMat);
    right.position.set(w * 0.48, 0, depth * 0.36);
    g.add(top, bot, left, right);

    const slatGeo = trackGeo(boxGeo(w * 0.88, Math.max(0.012, (h / Math.max(1, count)) * 0.45), depth * 0.9));
    for (let i = 0; i < count; i++) {
      const frac = count > 1 ? i / (count - 1) - 0.5 : 0;
      const s = new THREE.Mesh(slatGeo, chromeMat);
      s.position.set(0, frac * h * 0.66, depth * 0.5);
      s.rotation.x = 0.42;
      g.add(s);
    }
    return g;
  };

  // =========================================================================
  // ZOIDS BLUEPRINT SHARED FACTORIES (Ref: Wild Liger / Brave Jaguar / Rex)
  // =========================================================================

  /** Tiered swept aerodynamic armor blade fin fan anchored via a solid gunmetal knuckle block. */
  const addBladeFinFan = (
    parent: THREE.Object3D,
    side: -1 | 1,
    origin: [number, number, number],
    count: number,
    length: number,
    height: number,
    spreadPitch: number,
    yawOut: number,
    matA: THREE.Material,
    matB: THREE.Material,
  ) => {
    const g = new THREE.Group();
    g.position.set(origin[0], origin[1], origin[2]);
    // Solid dark anchor knuckle housing so every fin connects physically to the armor
    addMesh(g, trackGeo(hexArmor(0.08, height * (count * 0.65 + 0.45), 0.14, 0.28, 0.012)), frameMat, [0, 0, 0], undefined, true);
    for (let i = 0; i < count; i++) {
      const frac = count > 1 ? i / (count - 1) - 0.5 : 0;
      const finLen = length * (1 - Math.abs(frac) * 0.28);
      const finH = height * (1 - Math.abs(frac) * 0.14);
      const fin = new THREE.Group();
      fin.position.set(side * 0.024, frac * height * 1.15, -0.02);
      fin.rotation.set(frac * spreadPitch, Math.PI - side * yawOut, side * -0.1);
      addMesh(fin, trackGeo(bladeGeo(finLen, finH, 0.036, 0.035)), i % 2 === 0 ? matA : matB, [0, 0, 0]);
      // Tiny rivet collar at fin root
      const col = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.018, 0.018, 0.054, 6)), brassMat);
      col.rotation.z = Math.PI / 2;
      col.position.set(0, 0, finLen * 0.1);
      fin.add(col);
      g.add(fin);
    }
    parent.add(g);
    return g;
  };

  /** Exposed dual-bar twin-pin steel linkage bar across elbow/knee joints (Ref: Rex blueprint). */
  const addTwinLinkage = (parent: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3, w = 0.055, thick = 0.034) => {
    const dist = a.distanceTo(b);
    if (dist < 0.04) return;
    const g = new THREE.Group();
    g.position.copy(a).lerp(b, 0.5);
    g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
    const barGeo = trackGeo(hexArmor(thick, dist * 1.12, w, 0.28, 0.008));
    const pinGeo = trackGeo(new THREE.CylinderGeometry(w * 0.34, w * 0.34, thick * 1.68, 6));
    pinGeo.rotateZ(Math.PI / 2);
    const bar = new THREE.Mesh(barGeo, frameMat);
    bar.castShadow = castShadow;
    const p1 = new THREE.Mesh(pinGeo, chromeMat);
    p1.position.y = dist * 0.44;
    const p2 = new THREE.Mesh(pinGeo, chromeMat);
    p2.position.y = -dist * 0.44;
    g.add(bar, p1, p2);
    parent.add(g);
  };

  /** Dense internal exposed cooling rib arches gripping the dark gunmetal spine core (Ref: Wild Liger core). */
  const addInternalRibArch = (
    parent: THREE.Object3D,
    zCenter: number,
    width: number,
    height: number,
    length: number,
    count: number,
    yOff = 0,
  ) => {
    const g = new THREE.Group();
    g.position.set(0, yOff, zCenter);
    // Dark inner spine cylinder drum visible through the ribs
    const coreGeo = trackGeo(new THREE.CylinderGeometry(Math.min(width, height) * 0.3, Math.min(width, height) * 0.34, length * 1.02, 8));
    coreGeo.rotateX(Math.PI / 2);
    g.add(new THREE.Mesh(coreGeo, frameMat));
    for (let i = 0; i < count; i++) {
      const frac = count > 1 ? i / (count - 1) - 0.5 : 0;
      const rz = frac * length * 0.88;
      const archScale = 1 - Math.abs(frac) * 0.14;
      for (const s of [-1, 1] as const) {
        const rib = addMesh(
          g,
          trackGeo(
            sidePoly(
              [
                [-0.025, height * 0.4 * archScale],
                [0.032, height * 0.38 * archScale],
                [0.038, -height * 0.06],
                [0.026, -height * 0.42 * archScale],
                [-0.024, -height * 0.44 * archScale],
                [-0.032, -height * 0.06],
              ],
              0.055,
              0.009,
            ),
          ),
          i % 2 === 0 ? lightTrimMat : secondaryMat,
          [s * width * 0.43 * archScale, 0, rz],
          [0, 0, s * -0.1],
        );
        // Tiny recessed heat-glow louver bar tucked inside alternate ribs
        if (i % 2 === 1) {
          addMesh(rib, trackGeo(boxGeo(0.038, height * 0.22, 0.026)), emissiveMat, [0, 0.04, 0], undefined, true);
        }
      }
    }
    parent.add(g);
    return g;
  };

  /**
   * Elevated 360° Zoids dorsal weapon turret pedestal & species-matched heavy ordnance:
   * - 'twin_cannon': Massive twin slotted rail/artillery array (Ref: Rex blueprint)
   * - 'rail_pod': Sleek high-velocity rail cannon + swept armor wing blades (Ref: Wild Liger + Brave Jaguar)
   * - 'light_wing': Compact dorsal blade-wing stabilizer saddle
   */
  const addDorsalWeaponTurret = (
    parent: THREE.Object3D,
    pos: [number, number, number],
    variant: 'twin_cannon' | 'rail_pod' | 'light_wing',
    scaleMul = 1.0,
  ) => {
    const t = new THREE.Group();
    t.position.set(pos[0], pos[1], pos[2]);
    t.scale.setScalar(scaleMul);

    // Octagonal swivel pedestal ring + dual trunnion elevation arms
    const base = addMesh(t, trackGeo(hexArmor(0.46, 0.1, 0.44, 0.3, 0.018)), frameMat, [0, 0.05, 0], undefined, true);
    mountOnSurface(base, [0, 0.02, 0.8], [0, 0, -1], makeBoltRow(3, 0.1, 0.013, brassMat), 0.008);
    const stem = addMesh(t, trackGeo(taperVBlock(0.32, 0.4, 0.2, 0.28, 0.02)), secondaryMat, [0, 0.16, -0.02]);
    addJointDisc(stem, [0.18, 0.06, 0], 0.075, 0.06, 'x', frameMat, brassMat, geos);
    addJointDisc(stem, [-0.18, 0.06, 0], 0.075, 0.06, 'x', frameMat, brassMat, geos);

    if (variant === 'twin_cannon') {
      // Heavy Rex-style twin slotted artillery/rail cannon assembly
      const cradle = new THREE.Group();
      cradle.position.set(0, 0.3, 0.02);
      const hull = addMesh(cradle, trackGeo(hexArmor(0.56, 0.22, 0.82, 0.26, 0.024)), primaryMat, [0, 0, -0.08]);
      mountOnSurface(hull, [0, 0.6, 0], [0, -1, 0], makeAccessHatch(0.24, 0.22, 0.032), 0.012);
      for (const s of [-1, 1] as const) {
        // Side ammo drum + swept rear stabilizer blade fin
        const drum = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.11, 0.11, 0.14, 8)), frameMat);
        drum.rotation.z = Math.PI / 2;
        drum.position.set(s * 0.32, -0.02, -0.26);
        cradle.add(drum);
        addJointDisc(cradle, [s * 0.39, -0.02, -0.26], 0.095, 0.04, 'x', frameMat, brassMat, geos);
        addMesh(cradle, trackGeo(bladeGeo(0.58, 0.15, 0.04, 0.16)), accentMat, [s * 0.28, 0.08, -0.44], [0.24, Math.PI - s * 0.16, s * -0.2]);

        // Heavy slotted cannon barrel with vented cooling sleeve & muzzle brake
        const barrelLen = 1.42;
        addMesh(cradle, trackGeo(hexArmor(0.15, 0.16, barrelLen * 0.44, 0.3, 0.016)), secondaryMat, [s * 0.19, 0.04, 0.38]);
        const pipe = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.056, 0.064, barrelLen, 8)), chromeMat);
        pipe.rotation.x = Math.PI / 2;
        pipe.position.set(s * 0.19, 0.04, 0.62);
        pipe.castShadow = castShadow;
        cradle.add(pipe);
        // Vented slotted barrel jackets & glowing plasma strip
        for (const kz of [0.34, 0.66, 0.96]) {
          addMesh(cradle, trackGeo(hexArmor(0.145, 0.145, 0.1, 0.32, 0.012)), frameMat, [s * 0.19, 0.04, kz], undefined, true);
        }
        addMesh(cradle, trackGeo(boxGeo(0.026, 0.036, 0.72)), emissiveMat, [s * 0.19, 0.11, 0.74], undefined, true);
        // Flared muzzle brake block
        addMesh(cradle, trackGeo(hexArmor(0.14, 0.15, 0.18, 0.26, 0.014)), lightTrimMat, [s * 0.19, 0.04, 1.3]);
        addMesh(cradle, trackGeo(boxGeo(0.075, 0.075, 0.05)), cableMat, [s * 0.19, 0.04, 1.38], undefined, true);
      }
      // Top optical targeting scope pod
      const scope = addMesh(cradle, trackGeo(hexArmor(0.14, 0.1, 0.3, 0.28, 0.012)), frameMat, [0, 0.17, 0.14]);
      mountOnSurface(scope, [0, 0, 0.8], [0, 0, -1], makeMicroSensor(0.032, true), 0.01);
      t.add(cradle);
    } else if (variant === 'rail_pod') {
      // Sleek Wild Liger / Brave Jaguar dorsal rail-cannon + twin swept blade wings
      const pod = new THREE.Group();
      pod.position.set(0, 0.28, -0.02);
      const body = addMesh(pod, trackGeo(sidePoly([[-0.48, 0.08], [0.16, 0.16], [0.46, 0.06], [0.46, -0.08], [-0.46, -0.1]], 0.24, 0.02)), primaryMat);
      mountOnSurface(body, [0, 0.5, -0.1], [0, -1, 0], makeBoltRow(3, 0.08, 0.012, brassMat), 0.008);
      // Tapered slotted rail barrel projecting forward
      const rail = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.038, 0.05, 1.02, 8)), chromeMat);
      rail.rotation.x = Math.PI / 2;
      rail.position.set(0, 0.02, 0.72);
      rail.castShadow = castShadow;
      pod.add(rail);
      for (const kz of [0.56, 0.84]) {
        addMesh(pod, trackGeo(hexArmor(0.11, 0.12, 0.09, 0.3, 0.01)), frameMat, [0, 0.02, kz], undefined, true);
      }
      addMesh(pod, trackGeo(boxGeo(0.022, 0.028, 0.58)), emissiveMat, [0, 0.072, 0.72], undefined, true);
      addMesh(pod, trackGeo(hexArmor(0.11, 0.1, 0.12, 0.26, 0.01)), lightTrimMat, [0, 0.02, 1.22]);
      // Twin swept sculpted Zoids armor blade wings fanning off saddle
      for (const s of [-1, 1] as const) {
        const wing = new THREE.Group();
        wing.position.set(s * 0.2, 0.04, -0.14);
        wing.rotation.set(0.14, Math.PI - s * 0.28, s * -0.22);
        addMesh(wing, trackGeo(bladeGeo(0.96, 0.18, 0.046, 0.08)), primaryMat, [0, 0, 0]);
        addMesh(wing, trackGeo(bladeGeo(0.68, 0.09, 0.052, 0.06)), accentMat, [0, 0.01, 0.06]);
        pod.add(wing);
      }
      t.add(pod);
    } else {
      // Compact dorsal swept blade-wing stabilizer saddle
      const saddle = new THREE.Group();
      saddle.position.set(0, 0.24, -0.04);
      addMesh(saddle, trackGeo(hexArmor(0.32, 0.12, 0.34, 0.28, 0.014)), secondaryMat);
      for (const s of [-1, 1] as const) {
        const fin = new THREE.Group();
        fin.position.set(s * 0.16, 0.04, -0.08);
        fin.rotation.set(0.22, Math.PI - s * 0.34, s * -0.26);
        addMesh(fin, trackGeo(bladeGeo(0.74, 0.15, 0.036, 0.07)), accentMat);
        saddle.add(fin);
        addMesh(saddle, trackGeo(hexArmor(0.08, 0.07, 0.12, 0.28, 0.01)), emissiveMat, [s * 0.1, 0, -0.19], undefined, true);
      }
      t.add(saddle);
    }

    parent.add(t);
    return t;
  };

  const hs: HeadShape = def.headShape;
  const isShark = hs === 'shark';
  const isCobra = hs === 'cobra';
  const isCroc = hs === 'croc';
  const isScorpion = hs === 'scorpion';
  const isSpider = hs === 'spider';
  const isMantis = hs === 'mantis';
  const isBeetle = hs === 'beetle';
  const isFrog = hs === 'frog';
  const isAvian = def.chassis === 'avian';
  const isRex = hs === 'trex';
  const isRaptor = hs === 'raptor';
  const isRhino = hs === 'rhino';
  const isTurtle = hs === 'turtle';
  const isKangaroo = hs === 'kangaroo';
  const isGorilla = hs === 'gorilla';
  const isBear = hs === 'bear';
  const isMammoth = hs === 'mammoth';
  const isHippo = hs === 'hippo';
  const isBull = hs === 'bull';
  const isBoar = hs === 'boar';
  const isKomodo = hs === 'komodo';
  const isTank = def.category === 'Raksasa & Tank';
  const isHeavy = isGorilla || isBear || isMammoth || isRhino || isHippo || isRex;
  const isQuad = def.chassis === 'quadruped';
  const isInsect = def.chassis === 'insectoid';
  const isBiped = def.chassis === 'biped' && !isFrog;
  const isReptile = def.chassis === 'reptile' && !isShark && !isCobra;
  const isBigCat = hs === 'lion' || hs === 'saber' || hs === 'panther' || hs === 'wolverine';
  const isCanine = hs === 'wolf' || hs === 'hyena' || hs === 'fox';

  const rawP = def.proportions;
  const p = {
    ...rawP,
    bodyWidth: rawP.bodyWidth * (isHeavy ? 1.2 : 1.08),
    bodyHeight: rawP.bodyHeight * (isHeavy ? 1.22 : 1.1),
    bodyLength: rawP.bodyLength * (isHeavy ? 1.18 : 1.12),
    headScale: rawP.headScale * (isHeavy ? 1.14 : 1.06),
    scale: rawP.scale * 1.06,
  };

  const bl = p.bodyLength;
  const bh = p.bodyHeight;
  const bw = p.bodyWidth;

  const root = new THREE.Group();
  root.scale.setScalar(p.scale);

  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const torso = new THREE.Group();
  torso.rotation.x =
    isShark || isCobra || isCroc ? 0
    : isGorilla ? 0.34
    : isBear ? 0.28
    : isKangaroo ? 0.2
    : isFrog ? -0.28
    : isAvian ? -0.22
    : isReptile ? -0.15
    : 0;
  bodyPivot.add(torso);

  const baseBodyYInit = 1.6;
  bodyPivot.position.y = baseBodyYInit;

  const coreMesh = addMesh(torso, trackGeo(hexArmor(bw * 0.36, bh * 0.24, 0.09, 0.28, 0.02)), lightTrimMat, [0, 0, bl * 0.44]);
  const extraGroundedParts: THREE.Object3D[] = [];

  // =========================================================================
  // BLOCKY PAW / FOOT BUILDER (Boxy silver paw block + separated dark claws!)
  // =========================================================================
  const buildPaw = (
    foot: THREE.Group,
    mode: 'paw' | 'hoof' | 'reptile' | 'talon' | 'frog' | 'gorillaFoot' | 'arachTip' | 'sharkPod',
    fW: number,
    fL: number,
    clawLen: number,
  ) => {
    if (mode === 'sharkPod') {
      addMesh(foot, trackGeo(trapBlock(0.32, 0.14, 0.42, 0.78, 0.01)), frameMat, [0, -0.05, 0.04]);
      addMesh(foot, trackGeo(bladeGeo(0.28, 0.08, 0.04, -0.02)), lightTrimMat, [0, -0.06, 0.22]);
      return;
    }
    if (mode === 'arachTip') {
      addJointDisc(foot, [0, 0, 0], 0.058, 0.1, 'x', frameMat, brassMat, geos);
      addMesh(foot, trackGeo(bladeGeo(0.28, 0.065, 0.04, -0.12)), clawMat, [0, -0.08, 0.02], [0.95, 0, 0]);
      return;
    }
    // Crisp sculpted armored Zoids paw base with recessed inner sole frame & raised toe knuckle drums!
    const pawH = mode === 'hoof' ? 0.18 : 0.14;
    const pawBase = addMesh(foot, trackGeo(trapBlock(fW, pawH, fL * 0.86, 0.76, 0.018)), lightTrimMat, [0, -pawH * 0.5, fL * 0.16]);
    addMesh(pawBase, trackGeo(hexArmor(fW * 0.9, 0.044, fL * 0.82, 0.26, 0.008)), frameMat, [0, -pawH * 0.5, 0], undefined, true);
    // Raised armored instep collar guard over top of paw
    addMesh(foot, trackGeo(taperVBlock(fW * 0.62, fW * 0.86, pawH * 0.62, fL * 0.54, 0.018)), primaryMat, [0, 0.02, fL * 0.06], [0.22, 0, 0]);
    mountOnSurface(pawBase, [0, 0.8, fL * 0.14], [0, -1, 0], makeBoltRow(3, fW * 0.2, 0.012, brassMat), 0.008);

    const toeCount = mode === 'talon' ? 3 : mode === 'hoof' ? 3 : mode === 'reptile' ? 3 : 4;
    const toeW = (fW * 0.78) / toeCount;
    for (let i = 0; i < toeCount; i++) {
      const frac = toeCount > 1 ? i / (toeCount - 1) - 0.5 : 0;
      const tx = frac * fW * 0.82;
      const tz = fL * 0.44 + (1 - Math.abs(frac) * 1.4) * 0.06;
      const tGrp = new THREE.Group();
      tGrp.position.set(tx, -pawH * 0.52, tz);
      tGrp.rotation.y = frac * (mode === 'talon' ? 0.6 : 0.24);
      // Exposed dark knuckle joint drum linking toe to paw base
      const knk = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(pawH * 0.26, pawH * 0.26, toeW * 0.92, 6)), frameMat);
      knk.rotation.z = Math.PI / 2;
      knk.position.set(0, 0.01, -0.02);
      tGrp.add(knk);
      // Beveled armored toe segment + raised brass knuckle pin
      addMesh(tGrp, trackGeo(taperVBlock(toeW * 0.74, toeW * 0.86, pawH * 0.68, 0.15, 0.012)), lightTrimMat, [0, 0, 0.05]);
      addMesh(tGrp, trackGeo(hexArmor(toeW * 0.58, pawH * 0.28, 0.08, 0.24, 0.008)), secondaryMat, [0, pawH * 0.34, 0.04]);
      addMesh(
        tGrp,
        trackGeo(bladeGeo(clawLen * (mode === 'talon' ? 1.18 : mode === 'hoof' ? 0.68 : 0.96), pawH * 0.58, Math.max(0.036, toeW * 0.5), -0.05)),
        clawMat,
        [0, -0.01, 0.11],
        [mode === 'talon' ? 0.36 : 0.2, 0, 0],
      );
      foot.add(tGrp);
    }
    // Swept rear heel stabilizer blade spur (Ref: Brave Jaguar & Rex blueprints!)
    if (mode === 'talon' || mode === 'reptile') {
      addMesh(foot, trackGeo(bladeGeo(clawLen * 1.18, pawH * 0.62, 0.056, 0.08)), clawMat, [0, -pawH * 0.28, -fL * 0.3], [0.28, Math.PI, 0]);
      addMesh(foot, trackGeo(bladeGeo(clawLen * 0.76, pawH * 0.44, 0.048, -0.04)), clawMat, [0, -pawH * 0.58, -fL * 0.32], [0.14, Math.PI, 0]);
    } else if (mode === 'paw' || mode === 'gorillaFoot') {
      addMesh(foot, trackGeo(bladeGeo(clawLen * 0.88, pawH * 0.48, 0.042, 0.1)), lightTrimMat, [0, -pawH * 0.22, -fL * 0.28], [0.42, Math.PI, 0]);
    }
  };

  // =========================================================================
  // BLOCKY ARM / HAND BUILDER (Separated armor blocks + dark/brass discs!)
  // =========================================================================
  const buildArm = (
    side: -1 | 1,
    attachX: number,
    y: number,
    z: number,
    len: number,
    style: 'humanoid' | 'trex' | 'pincer' | 'scythe' | 'frog',
  ): LimbRig => {
    const upperLen = len * 0.48;
    const lowerLen = len * 0.52;
    const thickX = (style === 'humanoid' ? 0.3 : style === 'pincer' ? 0.26 : style === 'trex' ? 0.16 : 0.2) * (isHeavy ? 1.18 : 1.0);
    const widthZ = (style === 'humanoid' ? 0.38 : style === 'pincer' ? 0.32 : style === 'trex' ? 0.22 : 0.26) * (isHeavy ? 1.16 : 1.0);
    const pivotX = attachX + thickX * 0.6 + 0.08;

    // Dark mechanical shoulder axle pin + iconic black/gold disc
    addMesh(torso, trackGeo(boxGeo(0.28, thickX * 0.68, thickX * 0.68)), frameMat, [side * (attachX + 0.08), y, z]);
    const upper = new THREE.Group();
    upper.position.set(side * pivotX, y, z);
    torso.add(upper);

    addJointDisc(upper, [side * (thickX * 0.54), 0, 0], Math.max(0.11, widthZ * 0.34), 0.1, 'x', frameMat, brassMat, geos);
    // Crisp angled wedge upper arm / shoulder pauldron block
    const upperMain = addMesh(
      upper,
      trackGeo(
        sidePoly(
          [
            [-widthZ * 0.48, upperLen * 0.22],
            [widthZ * 0.48, upperLen * 0.22],
            [widthZ * 0.54, -upperLen * 0.2],
            [widthZ * 0.28, -upperLen * 0.96],
            [-widthZ * 0.34, -upperLen * 0.96],
            [-widthZ * 0.52, -upperLen * 0.12],
          ],
          thickX * 0.96,
          0.014,
        ),
      ),
      primaryMat,
    );
    // Sculpted angled beveled shoulder pauldron & overhanging upper-arm fender (breaks straight lines!)
    const pauldronMesh = addMesh(upper, trackGeo(taperVBlock(thickX * 1.24, thickX * 0.86, upperLen * 0.5, widthZ * 1.12, 0.048)), style === 'humanoid' ? primaryMat : secondaryMat, [side * 0.05, upperLen * 0.1, 0], [0.06, 0, side * -0.14]);
    addMesh(upper, trackGeo(trapBlock(0.065, upperLen * 0.34, widthZ * 0.74, 0.68, 0.025)), accentMat, [side * (thickX * 0.63 + 0.04), upperLen * 0.06, 0], [0.08, 0, side * -0.12]);
    // Recessed dark inner frame gap at elbow so armor reads layered over an endoskeleton!
    addMesh(upper, trackGeo(hexArmor(thickX * 0.62, upperLen * 0.22, widthZ * 0.54, 0.25, 0.015)), frameMat, [0, -upperLen * 0.92, 0], undefined, true);
    // Real 3D surface-mounted hardware on shoulder pauldron & upper arm (flush/embedded via raycast)
    mountOnSurface(upperMain, [side * 1.6, -upperLen * 0.42, -widthZ * 0.12], [-side, 0, 0], makeVentBox(widthZ * 0.42, upperLen * 0.2, 3, true), 0.026);
    mountOnSurface(pauldronMesh, [side * 1.6, upperLen * 0.04, 0], [-side, 0, 0], makeAccessHatch(widthZ * 0.42, upperLen * 0.2, 0.036), 0.016);
    mountOnSurface(pauldronMesh, [0, upperLen * 0.02, 1.6], [0, 0, -1], makeMicroSensor(0.032, true), 0.014);
    mountOnSurface(pauldronMesh, [0, 1.6, 0], [0, -1, 0], makeBoltRow(3, widthZ * 0.24, 0.018, brassMat), 0.012);
    // Swept 3-tier aerodynamic shoulder blade fins fanning backward (Ref: Brave Jaguar)
    if (style !== 'trex') {
      addBladeFinFan(upper, side, [side * (thickX * 0.58), upperLen * 0.18, -widthZ * 0.38], 3, widthZ * 0.92, 0.072, 0.22, 0.14, secondaryMat, accentMat);
    }
    if (isGorilla || isBear) {
      addMesh(upper, trackGeo(hexArmor(thickX * 0.38, upperLen * 0.28, widthZ * 0.78, 0.28, 0.032)), accentMat, [side * (thickX * 0.62), upperLen * 0.1, 0]);
    }

    const lower = new THREE.Group();
    lower.position.set(0, -upperLen, 0);
    upper.add(lower);

    // Big crisp elbow turbine drum + twin-pin linkage + dual chrome hydraulic pistons + curved rear hose
    addJointDisc(lower, [side * (thickX * 0.48), 0, 0], Math.max(0.09, widthZ * 0.26), 0.09, 'x', frameMat, brassMat, geos);
    addTwinLinkage(lower, new THREE.Vector3(side * (thickX * 0.38), upperLen * 0.28, widthZ * 0.08), new THREE.Vector3(side * (thickX * 0.34), -lowerLen * 0.24, widthZ * 0.06), 0.052, 0.032);
    addPiston(lower, new THREE.Vector3(side * 0.06, upperLen * 0.45, -widthZ * 0.36), new THREE.Vector3(side * 0.06, -lowerLen * 0.24, -widthZ * 0.24), 0.032, frameMat, chromeMat, geos);
    addPiston(lower, new THREE.Vector3(-side * 0.05, upperLen * 0.38, -widthZ * 0.32), new THREE.Vector3(-side * 0.05, -lowerLen * 0.18, -widthZ * 0.2), 0.024, frameMat, chromeMat, geos);
    addPowerCable(
      lower,
      [
        new THREE.Vector3(0, upperLen * 0.32, -widthZ * 0.32),
        new THREE.Vector3(side * 0.06, 0.02, -widthZ * 0.48),
        new THREE.Vector3(0, -lowerLen * 0.34, -widthZ * 0.28),
      ],
      0.02,
      cableMat,
      brassMat,
      geos,
    );

    // Tapered beveled forearm armor (wide beneath elbow, tapering smoothly down to wrist!)
    const loW = style === 'humanoid' ? thickX * 0.96 : thickX * 0.72;
    const loD = style === 'humanoid' ? widthZ * 0.9 : widthZ * 0.66;
    const foreMesh = addMesh(lower, trackGeo(taperVBlock(loW * 1.12, loW * 0.7, lowerLen * 0.94, loD, 0.036)), style === 'humanoid' ? primaryMat : lightTrimMat, [0, -lowerLen * 0.48, 0]);
    mountOnSurface(foreMesh, [side * 1.6, lowerLen * 0.12, 0], [-side, 0, 0], makeArmorStrap(loD * 0.66, 0.055), 0.015);
    mountOnSurface(foreMesh, [0, -lowerLen * 0.16, 1.6], [0, 0, -1], makeBoltRow(2, loW * 0.34, 0.016, brassMat), 0.011);
    if (style === 'humanoid') {
      addMesh(lower, trackGeo(taperVBlock(loW * 0.56, loW * 0.36, lowerLen * 0.72, loD * 0.86, 0.028)), lightTrimMat, [side * loW * 0.44, -lowerLen * 0.48, 0.02], [0, 0, side * -0.08]);
      // Forearm blade cuff spur
      addMesh(lower, trackGeo(bladeGeo(0.36, 0.078, 0.036, 0.08)), accentMat, [side * loW * 0.52, -lowerLen * 0.58, -loD * 0.34], [0.26, Math.PI, 0]);
    }

    const foot = new THREE.Group();
    foot.position.set(0, -lowerLen, 0);
    lower.add(foot);
    addJointDisc(foot, [0, 0, 0], Math.max(0.068, loW * 0.4), loW * 0.9, 'x', frameMat, brassMat, geos);

    if (style === 'pincer') {
      addMesh(foot, trackGeo(trapBlock(0.32, 0.22, 0.42, 0.76, 0.012)), primaryMat, [0, -0.02, 0.16]);
      addMesh(foot, trackGeo(bladeGeo(0.62, 0.16, 0.06, 0.04)), accentMat, [side * 0.1, 0, 0.34], [0, side * -0.25, 0]);
      addMesh(foot, trackGeo(bladeGeo(0.54, 0.13, 0.05, -0.03)), lightTrimMat, [-side * 0.1, 0, 0.34], [0, side * 0.22, 0]);
    } else if (style === 'scythe') {
      addMesh(foot, trackGeo(bladeGeo(1.18, 0.22, 0.048, 0.1)), emissiveMat, [0, -0.02, 0.06], [0.42, 0, 0]);
      addMesh(foot, trackGeo(bladeGeo(0.88, 0.14, 0.036, 0.06)), lightTrimMat, [0, 0.04, -0.02], [0.42, 0, 0]);
    } else if (style === 'frog') {
      buildPaw(foot, 'frog', 0.32, 0.3, 0.12);
    } else if (style === 'trex') {
      addMesh(foot, trackGeo(boxGeo(0.14, 0.12, 0.16)), frameMat, [0, -0.06, 0.04]);
      for (const s of [-1, 1]) addMesh(foot, trackGeo(bladeGeo(0.24, 0.065, 0.036, -0.04)), clawMat, [s * 0.05, -0.08, 0.1], [0.35, s * 0.18, 0]);
    } else {
      // Heavy blocky knuckle fist (Kong / Bear / Kangaroo)
      const fScale = isGorilla ? 1.32 : isBear ? 1.18 : 0.96;
      addMesh(foot, trackGeo(boxGeo(0.32 * fScale, 0.24 * fScale, 0.3 * fScale)), primaryMat, [0, -0.11 * fScale, 0.04]);
      addMesh(foot, trackGeo(boxGeo(0.3 * fScale, 0.16 * fScale, 0.14 * fScale)), lightTrimMat, [0, -0.16 * fScale, 0.15 * fScale]);
      addMesh(foot, trackGeo(boxGeo(0.24 * fScale, 0.055 * fScale, 0.06 * fScale)), emissiveMat, [0, -0.05 * fScale, 0.16 * fScale]);
    }

    let baseUpperRotX = -0.32;
    let baseLowerRotX = -0.78;
    let baseFootRotX = 0.08;
    if (style === 'pincer') {
      upper.rotation.z = side * 0.52;
      baseUpperRotX = -0.82;
      baseLowerRotX = -0.45;
      baseFootRotX = 0.25;
    } else if (style === 'scythe') {
      upper.rotation.z = side * 0.28;
      baseUpperRotX = -0.78;
      baseLowerRotX = -0.9;
      baseFootRotX = 0.1;
    } else if (style === 'trex') {
      baseUpperRotX = 0.35;
      baseLowerRotX = -1.18;
      baseFootRotX = 0.25;
    } else if (style === 'frog') {
      upper.rotation.z = side * 0.26;
      baseUpperRotX = -0.26;
      baseLowerRotX = 0.22;
      baseFootRotX = 0.3;
    } else if (isGorilla) {
      upper.rotation.z = side * 0.14;
      baseUpperRotX = -0.32;
      baseLowerRotX = -0.16;
      baseFootRotX = 0.24;
    }
    upper.rotation.x = baseUpperRotX;
    lower.rotation.x = baseLowerRotX;
    foot.rotation.x = baseFootRotX;
    return { upper, lower, foot, baseUpperRotX, baseLowerRotX, baseFootRotX };
  };

  // =========================================================================
  // BLOCKY LEG BUILDER (Ref: Big angled orange thigh slab -> slender silver strut -> boxy paw!)
  // =========================================================================
  const buildLeg = (
    side: -1 | 1,
    isFront: boolean,
    attachX: number,
    y: number,
    z: number,
    len: number,
    style: 'quad' | 'digitigrade' | 'pillar' | 'sprawl' | 'sharkPod' | 'frogHind' | 'talon' | 'arachnid',
  ): LimbRig => {
    const isArach = style === 'arachnid';
    const isSharkPod = style === 'sharkPod';
    const isSprawl = style === 'sprawl';
    const isFrogHind = style === 'frogHind';
    const thickX = (isArach ? 0.12 : isSharkPod ? 0.18 : style === 'pillar' ? 0.36 : style === 'digitigrade' || isFrogHind ? 0.38 : style === 'talon' ? 0.2 : 0.26) * (isHeavy ? 1.18 : 1.0);
    const widthZ = (isArach ? 0.18 : isSharkPod ? 0.32 : style === 'pillar' ? 0.56 : style === 'digitigrade' || isFrogHind ? 0.66 : style === 'talon' ? 0.34 : 0.44) * (isHeavy ? 1.16 : 1.0);
    const pivotX = attachX + thickX * 0.55 + (isTurtle || isSprawl ? 0.18 : 0.06);

    addMesh(torso, trackGeo(boxGeo(0.32, thickX * 0.66, thickX * 0.66)), frameMat, [side * (attachX + 0.04), y, z]);
    const upper = new THREE.Group();
    upper.position.set(side * pivotX, y, z);
    torso.add(upper);

    const upperLen = len * (isFrogHind ? 0.5 : isArach ? 0.52 : 0.48);
    const lowerLen = len * (isFrogHind ? 0.62 : isArach ? 0.68 : 0.56);

    // Big iconic black/gold hip/shoulder joint disc!
    addJointDisc(upper, [side * (thickX * 0.56), 0, 0], Math.max(0.11, widthZ * 0.3), 0.1, 'x', frameMat, brassMat, geos);

    // Sharp angled polygon upper armor block (exact orange desert mecha shoulder/thigh silhouette!)
    if (!isArach) {
      const thighMain = addMesh(
        upper,
        trackGeo(
          sidePoly(
            isFront
              ? [
                  [-widthZ * 0.52, upperLen * 0.24],
                  [widthZ * 0.42, upperLen * 0.24],
                  [widthZ * 0.58, -upperLen * 0.16],
                  [widthZ * 0.24, -upperLen * 0.98],
                  [-widthZ * 0.28, -upperLen * 0.98],
                  [-widthZ * 0.48, -upperLen * 0.28],
                ]
              : [
                  [-widthZ * 0.48, upperLen * 0.22],
                  [widthZ * 0.54, upperLen * 0.22],
                  [widthZ * 0.46, -upperLen * 0.24],
                  [widthZ * 0.22, -upperLen * 0.98],
                  [-widthZ * 0.32, -upperLen * 0.98],
                  [-widthZ * 0.58, -upperLen * 0.14],
                ],
            thickX,
            0.056,
          ),
        ),
        isSharkPod ? frameMat : primaryMat,
      );
      // Angled overhanging fender / thigh armor sub-plates breaking straight edges + visible inner knee frame
      addMesh(upper, trackGeo(taperVBlock(0.11, 0.06, upperLen * 0.48, widthZ * 0.7, 0.032)), secondaryMat, [side * (thickX * 0.5), -upperLen * 0.18, 0.02], [0.08, 0, side * -0.14]);
      addMesh(upper, trackGeo(hexArmor(0.06, upperLen * 0.28, widthZ * 0.42, 0.26, 0.022)), accentMat, [side * (thickX * 0.57), -upperLen * 0.14, widthZ * 0.1], [0.08, 0, side * -0.14]);
      addMesh(upper, trackGeo(hexArmor(thickX * 0.68, upperLen * 0.22, widthZ * 0.44, 0.28, 0.016)), frameMat, [0, -upperLen * 0.92, 0], undefined, true);
      // Flush 3D thigh vent, hatch, grab rail, & hex bolt row (raycast-embedded onto beveled armor)
      mountOnSurface(thighMain, [side * 1.6, upperLen * 0.02, -widthZ * 0.24], [-side, 0, 0], makeVentBox(widthZ * 0.28, upperLen * 0.18, 3, true), 0.026);
      if (isFront) {
        mountOnSurface(thighMain, [side * 1.6, -upperLen * 0.46, -0.02], [-side, 0, 0], makeAccessHatch(widthZ * 0.36, upperLen * 0.16, 0.034), 0.015);
      } else {
        mountOnSurface(thighMain, [side * 1.6, -upperLen * 0.5, 0.04], [-side, 0, 0], makeGrabRail(widthZ * 0.32, 0.042), 0.012);
      }
      mountOnSurface(thighMain, [side * 1.6, -upperLen * 0.8, 0], [-side, 0, 0], makeBoltRow(3, widthZ * 0.16, 0.016, brassMat), 0.011);
      // Swept 3-tier aerodynamic shoulder/haunch blade fins fanning backward (Ref: Brave Jaguar!)
      if (!isSharkPod && !isSprawl) {
        addBladeFinFan(upper, side, [side * (thickX * 0.54), -upperLen * 0.06, -widthZ * 0.44], isFront ? 2 : 3, widthZ * (isFront ? 0.72 : 0.96), 0.078, 0.24, 0.12, secondaryMat, accentMat);
      }
      // Hip-to-pelvis hydraulic stabilizer piston
      addPiston(upper, new THREE.Vector3(-side * (thickX * 0.46), upperLen * 0.22, -widthZ * 0.2), new THREE.Vector3(-side * (thickX * 0.1), -upperLen * 0.36, -widthZ * 0.38), 0.03, frameMat, chromeMat, geos);
    } else {
      const arachUpper = addMesh(upper, trackGeo(taperVBlock(thickX * 1.18, thickX * 0.72, upperLen * 0.96, widthZ, 0.03)), primaryMat, [0, -upperLen * 0.48, 0]);
      mountOnSurface(arachUpper, [side * 1.6, 0.04, 0], [-side, 0, 0], makeArmorStrap(widthZ * 0.65, 0.042), 0.012);
    }

    const lower = new THREE.Group();
    lower.position.set(0, -upperLen, 0);
    upper.add(lower);

    // Knee/elbow turbine socket drum + twin-pin linkage + rear chrome pistons + curved power hose (Ref: Wild Liger & Rex!)
    addJointDisc(lower, [side * (thickX * 0.42), 0, 0], Math.max(0.085, widthZ * 0.24), 0.085, 'x', frameMat, brassMat, geos);
    if (!isArach) {
      addTwinLinkage(lower, new THREE.Vector3(side * (thickX * 0.36), upperLen * 0.26, widthZ * 0.1), new THREE.Vector3(side * (thickX * 0.32), -lowerLen * 0.24, widthZ * 0.08), 0.056, 0.034);
      addPiston(lower, new THREE.Vector3(side * 0.04, upperLen * 0.46, -widthZ * 0.34), new THREE.Vector3(side * 0.04, -lowerLen * 0.32, -widthZ * 0.2), 0.032, frameMat, chromeMat, geos);
      addPiston(lower, new THREE.Vector3(-side * 0.05, upperLen * 0.38, -widthZ * 0.3), new THREE.Vector3(-side * 0.05, -lowerLen * 0.24, -widthZ * 0.18), 0.022, frameMat, chromeMat, geos);
      addPowerCable(
        lower,
        [
          new THREE.Vector3(side * 0.02, upperLen * 0.32, -widthZ * 0.36),
          new THREE.Vector3(side * 0.06, -0.02, -widthZ * 0.52),
          new THREE.Vector3(0, -lowerLen * 0.42, -widthZ * 0.26),
        ],
        0.022,
        cableMat,
        brassMat,
        geos,
      );
    }

    // Tapered beveled calf / lower leg strut (exposed dark inner bone behind layered beveled shin guard!)
    const loW = isArach ? thickX * 0.78 : style === 'pillar' ? thickX * 0.88 : thickX * 0.66;
    const loD = isArach ? widthZ * 0.74 : style === 'pillar' ? widthZ * 0.8 : widthZ * 0.52;
    if (!isArach) {
      addMesh(lower, trackGeo(hexArmor(loW * 0.64, lowerLen * 0.9, loD * 0.62, 0.28, 0.014)), frameMat, [0, -lowerLen * 0.48, -loD * 0.18], undefined, true);
    }
    const calfMesh = addMesh(
      lower,
      trackGeo(
        taperVBlock(
          loW * (style === 'pillar' ? 1.1 : 1.24),
          loW * (style === 'pillar' ? 0.84 : 0.68),
          lowerLen * 0.9,
          loD * (isArach ? 1 : 0.76),
          0.036,
        ),
      ),
      style === 'pillar' || isSprawl ? primaryMat : lightTrimMat,
      [0, -lowerLen * 0.46, isArach ? 0 : loD * 0.14],
    );
    if (!isArach) {
      mountOnSurface(calfMesh, [0, -lowerLen * 0.08, 1.2], [0, 0, -1], makeArmorStrap(loW * 0.72, 0.052), 0.012);
    }
    // Angled pentagonal knee armor fender + tapered ankle cuff brace + swept rear ankle blade spur!
    if (!isArach) {
      addMesh(lower, trackGeo(createArmorPlate([[-loW * 0.58, -0.09], [loW * 0.58, -0.09], [loW * 0.66, 0.06], [0, 0.16], [-loW * 0.66, 0.06]], 0.14, 0.024, 0.03)), secondaryMat, [0, 0.02, loD * 0.56], [-0.14, 0, 0]);
      addMesh(lower, trackGeo(hexArmor(loW * 0.72, 0.09, 0.055, 0.26, 0.016)), accentMat, [0, 0.03, loD * 0.65], [-0.14, 0, 0]);
      addMesh(lower, trackGeo(hexArmor(loW * 0.98, 0.1, loD * 1.08, 0.24, 0.018)), frameMat, [0, -lowerLen * 0.82, 0]);
      if (!isSharkPod && !isSprawl) {
        addMesh(lower, trackGeo(bladeGeo(loD * 1.48, 0.11, 0.042, 0.14)), secondaryMat, [0, -lowerLen * 0.78, -loD * 0.4], [0.46, Math.PI, 0]);
      }
    }

    const foot = new THREE.Group();
    foot.position.set(0, -lowerLen, 0);
    lower.add(foot);
    addJointDisc(foot, [0, 0, 0], Math.max(0.068, loW * 0.42), loW * 1.05, 'x', frameMat, brassMat, geos);

    if (isSharkPod) {
      buildPaw(foot, 'sharkPod', 0.32, 0.42, 0.24);
    } else if (isArach) {
      buildPaw(foot, 'arachTip', 0.16, 0.16, 0.22);
    } else {
      const fW = (style === 'pillar' ? thickX * 1.48 : isFrogHind ? thickX * 1.42 : style === 'talon' ? thickX * 1.38 : thickX * 1.32);
      const fL = (style === 'pillar' ? widthZ * 0.94 : isFrogHind ? widthZ * 1.04 : widthZ * 0.98);
      const clawLen = style === 'talon' ? 0.34 : style === 'pillar' ? 0.2 : 0.28;
      const mode =
        style === 'talon' ? 'talon'
        : isFrogHind ? 'frog'
        : isGorilla ? 'gorillaFoot'
        : style === 'pillar' ? 'hoof'
        : style === 'quad' ? 'paw'
        : 'reptile';
      buildPaw(foot, mode, fW, fL, clawLen);
    }

    let baseUpperRotX = 0;
    let baseLowerRotX = 0;
    let baseFootRotX = 0;
    if (isSharkPod) {
      upper.rotation.z = side * 0.42;
      baseUpperRotX = isFront ? 0.24 : 0.32;
      baseLowerRotX = 0.22;
      baseFootRotX = -0.46;
    } else if (isSprawl) {
      upper.rotation.z = side * 0.96;
      baseUpperRotX = isFront ? -0.14 : 0.12;
      baseLowerRotX = 0.22;
      baseFootRotX = -0.08;
    } else if (isFrogHind) {
      upper.rotation.z = side * 0.42;
      baseUpperRotX = -1.42;
      baseLowerRotX = 2.02;
      baseFootRotX = -0.28;
    } else if (isArach) {
      upper.rotation.z = side * 0.94;
      baseUpperRotX = -0.18;
      baseLowerRotX = 0.92;
      baseFootRotX = -0.5;
    } else if (style === 'digitigrade' || style === 'talon') {
      baseUpperRotX = -0.52;
      baseLowerRotX = 0.96;
      baseFootRotX = -0.44;
    } else if (style === 'pillar') {
      baseUpperRotX = isFront ? -0.08 : -0.14;
      baseLowerRotX = isFront ? 0.14 : 0.26;
      baseFootRotX = isFront ? -0.06 : -0.12;
    } else {
      baseUpperRotX = isFront ? -0.18 : -0.42;
      baseLowerRotX = isFront ? 0.32 : 0.78;
      baseFootRotX = isFront ? -0.14 : -0.36;
    }
    upper.rotation.x = baseUpperRotX;
    lower.rotation.x = baseLowerRotX;
    foot.rotation.x = baseFootRotX;
    return { upper, lower, foot, baseUpperRotX, baseLowerRotX, baseFootRotX };
  };

  // Multi-pair angular blade legs for Scorpion / Spider / Mantis / Beetle
  const addArachnidLeg = (side: -1 | 1, attachX: number, y: number, z: number, len: number, yawOut: number, archHigh: boolean) => {
    const px = attachX + 0.16;
    addMesh(torso, trackGeo(boxGeo(0.24, 0.1, 0.1)), frameMat, [side * (attachX + 0.06), y, z]);
    const hip = new THREE.Group();
    hip.position.set(side * px, y, z);
    hip.rotation.y = side * yawOut;
    torso.add(hip);
    addJointDisc(hip, [0, 0, 0], 0.08, 0.09, 'x', frameMat, brassMat, geos);

    const seg1 = len * 0.56;
    const seg2 = len * 0.72;
    const femur = new THREE.Group();
    femur.rotation.z = side * (archHigh ? 1.84 : 1.36);
    addMesh(femur, trackGeo(trapBlock(0.12, seg1 * 0.96, 0.17, 0.7, 0.01)), primaryMat, [0, -seg1 * 0.48, 0]);
    hip.add(femur);

    const knee = new THREE.Group();
    knee.position.set(0, -seg1, 0);
    knee.rotation.z = side * (archHigh ? -1.42 : -0.96);
    addJointDisc(knee, [0, 0, 0], 0.068, 0.08, 'x', frameMat, brassMat, geos);
    addMesh(knee, trackGeo(trapBlock(0.09, seg2 * 0.96, 0.13, 0.6, 0.008)), lightTrimMat, [0, -seg2 * 0.48, 0]);
    const tip = addMesh(knee, trackGeo(bladeGeo(0.24, 0.06, 0.036, -0.06)), clawMat, [0, -seg2, 0.02], [Math.PI * 0.42, 0, 0]);
    femur.add(knee);
    extraGroundedParts.push(tip);
  };

  // =========================================================================
  // 1. TORSO & ARTICULATED BLOCK SPINE (ALL 30 MECHAS)
  // =========================================================================
  let neckAttach: [number, number, number] = [0, bh * 0.24, bl * 0.44];
  let tailAttach: [number, number, number] = [0, bh * 0.08, -bl * 0.48];
  let frontX = bw * 0.48;
  let rearX = bw * 0.42;
  let muzzleZ = 0.72;
  let skipGenericHead = false;
  let skipGenericLimbs = false;
  let skipGenericTail = false;

  let armL: LimbRig = makeEmptyLimbRig();
  let armR: LimbRig = makeEmptyLimbRig();
  let legL: LimbRig = makeEmptyLimbRig();
  let legR: LimbRig = makeEmptyLimbRig();
  let wingL: THREE.Group | null = null;
  let wingR: THREE.Group | null = null;

  const neck = new THREE.Group();
  const head = new THREE.Group();
  const jaw = new THREE.Group();
  let tailSegments: THREE.Group[] = [];
  const extraTails: THREE.Group[][] = [];

  /** Sculpted Zoids-style 3-module animal torso: V-tapered Beveled Chest + Inner Spine Frame + Chamfered Pelvis! */
  const buildBlockSpineTorso = (tuck: number, chestLift: number, hipLift: number, slopePelvis: number) => {
    // 1. V-Tapered Beveled Ribcage / Chest (wide at shoulders, tapering smoothly downward & forward!)
    const chestMain = addMesh(
      torso,
      trackGeo(taperVBlock(bw * 1.06, bw * 0.68, bh * (0.86 + chestLift * 0.8), bl * 0.56, 0.072)),
      primaryMat,
      [0, bh * (0.04 + chestLift * 0.4), bl * 0.2],
      [0.14, 0, 0],
    );
    // Aerodynamic swept side cowl housing & inner dark chassis visible behind ribs
    const chestSide = addMesh(
      torso,
      trackGeo(
        sidePoly(
          [
            [-bl * 0.08, bh * (0.44 + chestLift)],
            [bl * 0.36, bh * (0.48 + chestLift)],
            [bl * 0.56, bh * 0.1],
            [bl * 0.42, -bh * 0.36],
            [bl * 0.04, -bh * 0.42],
            [-bl * 0.1, -bh * 0.18],
          ],
          bw * 0.78,
          0.068,
        ),
      ),
      primaryMat,
    );
    // Dark gunmetal inner chest frame + beveled tapered chest shield + angled fender shoulder cowls!
    addMesh(torso, trackGeo(taperVBlock(bw * 0.9, bw * 0.62, bh * 0.54, bl * 0.36, 0.032)), frameMat, [0, -bh * 0.14, bl * 0.3], [0.2, 0, 0]);
    const chestShield = addMesh(torso, trackGeo(hexArmor(bw * 0.58, bh * 0.28, 0.1, 0.26, 0.032)), lightTrimMat, [0, -bh * 0.04, bl * 0.51], [0.24, 0, 0]);
    // Flush 3D mechanical details mounted directly onto beveled chest armor (zero floating!)
    mountOnSurface(chestMain, [0, bh * 0.26, 1.6], [0, 0, -1], makeAccessHatch(bw * 0.34, bh * 0.18, 0.042), 0.018);
    mountOnSurface(chestShield, [0, 0, 1.2], [0, 0, -1], makeBoltRow(4, bw * 0.12, 0.018, brassMat), 0.012);
    // Stacked chamfered chevron ribcage armor slats
    for (let r = 0; r < 3; r++) {
      addMesh(torso, trackGeo(taperVBlock(bw * (0.74 - r * 0.09), bw * (0.64 - r * 0.09), bh * 0.08, 0.09, 0.02)), r % 2 === 0 ? secondaryMat : frameMat, [0, -bh * (0.2 + r * 0.085), bl * (0.46 - r * 0.045)], [0.24, 0, 0]);
    }
    for (const s of [-1, 1] as const) {
      mountOnSurface(chestMain, [s * bw * 0.34, -bh * 0.02, 1.6], [0, 0, -1], makeVentBox(bw * 0.21, bh * 0.2, 4, true), 0.028);
      mountOnSurface(chestMain, [s * bw * 0.27, bh * 0.33, 1.6], [0, 0, -1], makeMicroSensor(0.032, true), 0.016);
      mountOnSurface(chestMain, [s * bw * 0.33, bh * 0.19, 1.6], [0, 0, -1], makeGrabRail(bw * 0.19, 0.04), 0.013);
      mountOnSurface(chestSide, [s * 1.6, bh * 0.12, bl * 0.16], [-s, 0, 0], makeExhaustStack(0.038, 0.14), 0.02);
      mountOnSurface(chestSide, [s * 1.6, -bh * 0.12, bl * 0.2], [-s, 0, 0], makeArmorStrap(bl * 0.26, 0.056), 0.014);
      // Angled overlapping fender/collar pauldron armor breaking the upper chest corners!
      addMesh(torso, trackGeo(taperVBlock(bw * 0.28, bw * 0.18, bh * 0.24, bl * 0.34, 0.04)), secondaryMat, [s * bw * 0.36, bh * (0.44 + chestLift), bl * 0.26], [0.22, s * 0.16, s * -0.26]);
      // 3-tier swept gill/mane blade fins fanning from front chest cowl (Ref: Wild Liger bottom-right exploded chest!)
      addBladeFinFan(torso, s, [s * (bw * 0.44), bh * 0.14 + chestLift * 0.35, bl * 0.08], 3, bl * 0.34, 0.068, 0.18, 0.22, secondaryMat, accentMat);
    }
    coreMesh.position.set(0, -bh * 0.02, bl * 0.55);

    // 2. Exposed recessed gunmetal inner spine core + arched cooling ribs (Ref: Wild Liger inner skeleton!) + tapered vertebra armor plates
    addInternalRibArch(torso, -bl * 0.12, bw * (0.9 * tuck + 0.1), bh * (0.64 * tuck + 0.12), bl * 0.48, 5, bh * 0.06 + hipLift * 0.25);
    addMesh(torso, trackGeo(hexArmor(bw * 0.62 * tuck, bh * 0.44 * tuck, bl * 0.48, 0.26, 0.024)), frameMat, [0, bh * 0.08 + hipLift * 0.3, -bl * 0.12]);
    for (let v = 0; v < 4; v++) {
      const t = v / 3;
      const vz = bl * (0.16 - t * 0.44);
      const vy = THREE.MathUtils.lerp(bh * (0.42 + chestLift * 0.7), bh * (0.34 + hipLift), t);
      const vw = bw * (0.8 * tuck + 0.12) * (1 - t * 0.14);
      const vertMesh = addMesh(torso, trackGeo(taperVBlock(vw, vw * 0.72, bh * 0.18, bl * 0.15, 0.032)), v % 2 === 0 ? primaryMat : secondaryMat, [0, vy, vz]);
      addMesh(torso, trackGeo(hexArmor(vw * 1.06, bh * 0.09, 0.065, 0.26, 0.018)), lightTrimMat, [0, vy - bh * 0.08, vz]);
      // Secondary sculpted dorsal spine fin plate
      addMesh(torso, trackGeo(taperVBlock(vw * 0.54, vw * 0.34, bh * 0.075, bl * 0.11, 0.018)), accentMat, [0, vy + bh * 0.1, vz], [0.14, 0, 0]);
      for (const s of [-1, 1] as const) {
        mountOnSurface(vertMesh, [s * 1.6, 0, 0], [-s, 0, 0], makeVentBox(bl * 0.09, bh * 0.12, 2, v === 1), 0.02);
      }
      if (v % 2 === 0) {
        mountOnSurface(vertMesh, [0, 1.4, 0], [0, -1, 0], makeBoltRow(2, vw * 0.34, 0.016, brassMat), 0.011);
      }
    }
    // Lower spine hydraulic stabilizer pistons & curved dark power cables bridging chest -> abdomen -> pelvis!
    for (const s of [-1, 1] as const) {
      addPiston(torso, new THREE.Vector3(s * bw * 0.32, -bh * 0.22, bl * 0.06), new THREE.Vector3(s * bw * 0.28, -bh * 0.04 + hipLift, -bl * 0.28), 0.032, frameMat, chromeMat, geos);
      addJointDisc(torso, [s * bw * 0.48, bh * (0.2 + chestLift * 0.5), bl * 0.26], 0.12, 0.08, 'x', frameMat, brassMat, geos);
      addPowerCable(
        torso,
        [
          new THREE.Vector3(s * bw * 0.36, bh * 0.04, bl * 0.14),
          new THREE.Vector3(s * bw * (0.44 * tuck + 0.04), -bh * 0.14, -bl * 0.06),
          new THREE.Vector3(s * bw * 0.34, bh * 0.02 + hipLift, -bl * 0.28),
        ],
        0.028,
        cableMat,
        brassMat,
        geos,
      );
      addPowerCable(
        torso,
        [
          new THREE.Vector3(s * bw * 0.24, bh * 0.22, bl * 0.12),
          new THREE.Vector3(s * bw * (0.36 * tuck + 0.06), bh * 0.2 + hipLift * 0.4, -bl * 0.1),
          new THREE.Vector3(s * bw * 0.24, bh * 0.18 + hipLift, -bl * 0.3),
        ],
        0.02,
        cableMat,
        chromeMat,
        geos,
      );
    }

    // 3. Sculpted beveled V-tapered pelvis / haunches + angled flared hip skirt fenders!
    const pelv = new THREE.Group();
    pelv.position.set(0, bh * 0.08 + hipLift, -bl * 0.34);
    pelv.rotation.x = slopePelvis;
    const pelvMain = addMesh(
      pelv,
      trackGeo(taperVBlock(bw * 0.9, bw * 0.64, bh * 0.56, bl * 0.4, 0.062)),
      primaryMat,
      [0, 0.04, 0],
    );
    const pelvCap = addMesh(pelv, trackGeo(hexArmor(bw * 0.72, bh * 0.18, bl * 0.3, 0.28, 0.036)), secondaryMat, [0, bh * 0.28, -bl * 0.02]);
    mountOnSurface(pelvMain, [0, -bh * 0.08, -1.6], [0, 0, 1], makeGrabRail(bw * 0.36, 0.044), 0.013);
    mountOnSurface(pelvCap, [0, 1.4, 0], [0, -1, 0], makeBoltRow(4, bw * 0.14, 0.018, brassMat), 0.011);
    for (const s of [-1, 1] as const) {
      addMesh(pelv, trackGeo(taperVBlock(0.09, 0.05, bh * 0.34, bl * 0.32, 0.028)), accentMat, [s * bw * 0.46, bh * 0.08, 0], [0.06, 0, s * -0.18]);
      mountOnSurface(pelvMain, [s * bw * 0.25, bh * 0.13, -1.6], [0, 0, 1], makeExhaustStack(0.034, 0.13), 0.02);
    }
    torso.add(pelv);
  };

  if (isShark) {
    frontX = bw * 0.5;
    rearX = bw * 0.34;
    neckAttach = [0, 0.04, bl * 0.38];
    tailAttach = [0, 0.02, -bl * 0.5];
    const sharkHull = addMesh(
      torso,
      trackGeo(
        sidePoly(
          [
            [-bl * 0.52, 0.16],
            [-bl * 0.18, bh * 0.46],
            [bl * 0.18, bh * 0.52],
            [bl * 0.4, bh * 0.34],
            [bl * 0.4, -bh * 0.22],
            [bl * 0.1, -bh * 0.34],
            [-bl * 0.52, -0.12],
          ],
          bw * 0.88,
          0.02,
        ),
      ),
      primaryMat,
    );
    addMesh(torso, trackGeo(taperVBlock(bw * 0.78, bw * 0.56, bh * 0.2, bl * 0.64, 0.032)), lightTrimMat, [0, -bh * 0.26, bl * 0.04]);
    // Angular dorsal fin + spinning octagonal saw blade
    addMesh(torso, trackGeo(sidePoly([[-0.34, 0], [-0.14, 0.74], [0.06, 0.66], [0.34, 0]], 0.12, 0.012)), primaryMat, [0, bh * 0.48, 0.04]);
    const sawGeo = trackGeo(new THREE.CylinderGeometry(0.22, 0.22, 0.05, 8));
    sawGeo.rotateZ(Math.PI / 2);
    const saw = addMesh(torso, sawGeo, lightTrimMat, [0, bh * 0.74, 0.14]);
    spinners.push(saw);
    for (const s of [-1, 1] as const) {
      addMesh(torso, trackGeo(boxGeo(0.06, 0.24, 0.4)), frameMat, [s * bw * 0.44, 0.02, bl * 0.14]);
      addMesh(torso, trackGeo(boxGeo(0.05, 0.16, 0.04)), emissiveMat, [s * bw * 0.46, 0.02, bl * 0.2]);
      mountOnSurface(sharkHull, [s * 1.6, 0.06, -bl * 0.18], [-s, 0, 0], makeVentBox(bl * 0.22, bh * 0.2, 3, true), 0.024);
      mountOnSurface(sharkHull, [s * 1.6, 0.16, bl * 0.08], [-s, 0, 0], makeBoltRow(4, bl * 0.09, 0.016, brassMat), 0.011);
      mountOnSurface(sharkHull, [s * bw * 0.26, 1.4, -bl * 0.32], [0, -1, 0], makeExhaustStack(0.036, 0.14), 0.02);
    }
    mountOnSurface(sharkHull, [0, 1.4, -bl * 0.4], [0, -1, 0], makeAccessHatch(bw * 0.28, bl * 0.14, 0.038), 0.016);
    mountOnSurface(sharkHull, [bw * 0.24, 1.4, -bl * 0.44], [0, -1, 0], makeAntennaPod(0.24), 0.016);
    // Flanking swept stabilizer thruster blade pods behind saw dorsal fin
    for (const s of [-1, 1] as const) {
      addBladeFinFan(torso, s, [s * (bw * 0.42), bh * 0.26, -bl * 0.26], 3, bl * 0.42, 0.068, 0.2, 0.18, secondaryMat, accentMat);
    }
    const buildFin = (s: -1 | 1) => {
      const f = new THREE.Group();
      f.position.set(s * bw * 0.48, -0.14, bl * 0.06);
      addJointDisc(f, [0, 0, 0], 0.1, 0.09, 'z', frameMat, brassMat, geos);
      addMesh(f, trackGeo(bladeGeo(0.92, 0.34, 0.07, -0.14)), primaryMat, [s * 0.06, -0.08, 0], [0, s * -1.25, s * -0.2]);
      torso.add(f);
      return f;
    };
    wingL = buildFin(-1);
    wingR = buildFin(1);
    armL = buildLeg(-1, true, frontX * 0.72, -0.08, bl * 0.08, 0.56, 'sharkPod');
    armR = buildLeg(1, true, frontX * 0.72, -0.08, bl * 0.08, 0.56, 'sharkPod');
    legL = buildLeg(-1, false, rearX * 0.85, -0.06, -bl * 0.24, 0.52, 'sharkPod');
    legR = buildLeg(1, false, rearX * 0.85, -0.06, -bl * 0.24, 0.52, 'sharkPod');
    coreMesh.position.set(0, -0.1, bl * 0.4);
    skipGenericHead = true;
    skipGenericLimbs = true;

    neck.position.set(neckAttach[0], neckAttach[1], neckAttach[2]);
    torso.add(neck);
    head.position.set(0, 0, 0.06);
    neck.add(head);
    addMesh(head, trackGeo(sidePoly([[-0.08, 0.36], [0.56, 0.2], [0.92, 0.04], [0.5, -0.04], [-0.08, -0.04]], bw * 0.78, 0.016)), primaryMat);
    addCockpitCanopy(head, [0, 0.28, 0.24], [0.22, 0, 0], bw * 0.46, 0.13, 0.46, glassMat, frameMat, emissiveMat, geos);
    jaw.position.set(0, -0.06, 0.08);
    head.add(jaw);
    addMesh(jaw, trackGeo(sidePoly([[0, 0.05], [0.52, 0.02], [0.58, -0.05], [0.38, -0.11], [0, -0.09]], bw * 0.56, 0.024)), secondaryMat, [0, -0.04, 0.02]);
    for (let i = -2; i <= 2; i++) addMesh(jaw, trackGeo(bladeGeo(0.11, 0.04, 0.025, 0)), lightTrimMat, [i * 0.09, 0.04, 0.44], [-Math.PI / 2, 0, 0]);
    muzzleZ = 0.96;
  } else if (isCobra) {
    skipGenericHead = true;
    skipGenericLimbs = true;
    skipGenericTail = true;
    // Flat coiled blocky armored serpent base resting flush on ground y = 0
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      const ang = t * Math.PI * 2.5;
      const rad = 0.46 + (1 - t) * 0.78;
      pts.push(new THREE.Vector3(Math.cos(ang) * rad, 0.18, Math.sin(ang) * rad - 0.18));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    for (let i = 0; i < 20; i++) {
      const pt = curve.getPoint(i / 19);
      const tan = curve.getTangent(i / 19);
      const sc = addMesh(torso, trackGeo(taperHexTail(0.54, 0.26, 0.44, 0.86, 0.028)), i % 2 === 0 ? primaryMat : frameMat, [pt.x, pt.y, pt.z]);
      sc.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), tan);
    }
    extraGroundedParts.push(torso);
    neck.position.set(0, 0.24, 0.26);
    torso.add(neck);
    const spCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0.6, -0.14),
      new THREE.Vector3(0, 1.38, -0.06),
      new THREE.Vector3(0, 2.04, 0.26),
    ]);
    for (let i = 0; i < 10; i++) {
      const t = i / 9;
      const pt = spCurve.getPoint(t);
      const tan = spCurve.getTangent(t);
      const seg = addMesh(neck, trackGeo(trapBlock(0.48 * (1 - t * 0.15), 0.22, 0.36, 0.8, 0.012)), i % 2 === 0 ? primaryMat : secondaryMat, [pt.x, pt.y, pt.z]);
      seg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tan);
      addMesh(seg, trackGeo(boxGeo(0.36, 0.16, 0.06)), lightTrimMat, [0, 0, 0.18]);
    }
    // Wide flared angular diamond Cobra hood
    const hoodGeo = trackGeo(bevelPoly([[0, -0.64], [0.94, -0.18], [1.02, 0.28], [0.52, 0.68], [-0.52, 0.68], [-1.02, 0.28], [-0.94, -0.18]], 0.14, 0.02));
    const hoodMesh = addMesh(neck, hoodGeo, secondaryMat, [0, 1.54, 0.0], [-0.14, 0, 0]);
    for (const s of [-1, 1] as const) {
      addMesh(neck, trackGeo(bladeGeo(0.44, 0.18, 0.04, 0.02)), emissiveMat, [s * 0.5, 1.62, 0.09], [0, s * -0.12, 0]);
      mountOnSurface(hoodMesh, [s * 0.64, 0.34, 1.2], [0, 0, -1], makeMicroSensor(0.038, true), 0.014);
      mountOnSurface(hoodMesh, [s * 0.44, -0.18, 1.2], [0, 0, -1], makeBoltRow(3, 0.12, 0.018, brassMat), 0.012);
    }
    head.position.set(0, 2.04, 0.26);
    neck.add(head);
    addMesh(head, trackGeo(bevelPoly([[-0.34, -0.2], [0.34, -0.2], [0.22, 0.54], [0, 0.72], [-0.22, 0.54]], 0.22, 0.014)), primaryMat, [0, 0, 0.22], [Math.PI / 2, 0, 0]);
    addCockpitCanopy(head, [0, 0.14, 0.12], [0.16, 0, 0], 0.34, 0.1, 0.34, glassMat, frameMat, emissiveMat, geos);
    jaw.position.set(0, -0.06, 0.06);
    head.add(jaw);
    addMesh(jaw, trackGeo(sidePoly([[-0.02, 0.03], [0.46, 0.01], [0.54, -0.04], [0.36, -0.08], [-0.02, -0.07]], 0.3, 0.018)), lightTrimMat, [0, -0.02, 0]);
    for (const s of [-1, 1]) addMesh(head, trackGeo(bladeGeo(0.22, 0.05, 0.03, -0.02)), lightTrimMat, [s * 0.11, -0.08, 0.44], [Math.PI / 2, 0, 0]);
    neck.add(coreMesh);
    coreMesh.position.set(0, 1.04, 0.16);
    const tipGrp = new THREE.Group();
    tipGrp.position.copy(pts[0]);
    addMesh(tipGrp, trackGeo(bladeGeo(0.44, 0.14, 0.04, 0.04)), emissiveMat, [0, 0, -0.2], [0, Math.PI, 0]);
    torso.add(tipGrp);
    tailSegments = [tipGrp];
    muzzleZ = 0.8;
  } else if (isCroc) {
    frontX = bw * 0.5;
    rearX = bw * 0.48;
    neckAttach = [0, 0.08, bl * 0.46];
    tailAttach = [0, 0.04, -bl * 0.5];
    const crocHull = addMesh(torso, trackGeo(trapBlock(bw * 1.04, bh * 0.72, bl, 0.82, 0.024)), primaryMat);
    addMesh(torso, trackGeo(taperVBlock(bw * 0.92, bw * 0.72, bh * 0.28, bl * 0.92, 0.034)), frameMat, [0, -bh * 0.28, 0]);
    // Double row sharp raised angular osteoderm dorsal armor ridges
    for (let i = 0; i < 6; i++) {
      const z = bl * (0.38 - i * 0.15);
      addMesh(torso, trackGeo(hexArmor(bw * 0.94, 0.12, bl * 0.13, 0.26, 0.024)), i % 2 === 0 ? primaryMat : secondaryMat, [0, bh * 0.4, z]);
      for (const s of [-1, 1] as const) {
        addMesh(torso, trackGeo(bladeGeo(0.28, 0.14, 0.05, 0.05)), i % 2 === 0 ? accentMat : primaryMat, [s * bw * 0.28, bh * 0.48, z], [0.22, Math.PI, 0]);
      }
    }
    for (const s of [-1, 1] as const) {
      mountOnSurface(crocHull, [s * 1.6, 0.02, bl * 0.12], [-s, 0, 0], makeVentBox(bl * 0.28, bh * 0.24, 4, true), 0.026);
      mountOnSurface(crocHull, [s * 1.6, 0.04, -bl * 0.2], [-s, 0, 0], makeAccessHatch(0.32, 0.16, 0.036), 0.015);
      mountOnSurface(crocHull, [s * 1.6, 0.14, 0], [-s, 0, 0], makeGrabRail(bl * 0.24, 0.04), 0.012);
      mountOnSurface(crocHull, [s * 1.6, -0.1, 0], [-s, 0, 0], makeBoltRow(4, bl * 0.14, 0.016, brassMat), 0.011);
      addBladeFinFan(torso, s, [s * (bw * 0.48), bh * 0.12, -bl * 0.06], 2, bl * 0.28, 0.06, 0.18, 0.18, secondaryMat, accentMat);
    }
    addDorsalWeaponTurret(torso, [0, bh * 0.44, -bl * 0.06], 'twin_cannon', 0.84);
    armL = buildLeg(-1, true, frontX * 0.88, bh * 0.12, bl * 0.28, 0.64, 'sprawl');
    armR = buildLeg(1, true, frontX * 0.88, bh * 0.12, bl * 0.28, 0.64, 'sprawl');
    legL = buildLeg(-1, false, rearX * 0.88, bh * 0.1, -bl * 0.32, 0.68, 'sprawl');
    legR = buildLeg(1, false, rearX * 0.88, bh * 0.1, -bl * 0.32, 0.68, 'sprawl');
    coreMesh.position.set(0, 0.02, bl * 0.5);
    skipGenericLimbs = true;
  } else if (isScorpion || isSpider) {
    skipGenericHead = true;
    skipGenericLimbs = true;
    frontX = bw * 0.48;
    rearX = bw * 0.44;
    // Flat angular cephalothorax + separate blocky abdomen w/ cooling vents & connecting hoses
    const ceph = addMesh(torso, trackGeo(trapBlock(bw * 0.98, bh * 0.72, bl * 0.58, 0.78, 0.02)), primaryMat, [0, 0.04, bl * 0.16]);
    const abd = addMesh(torso, trackGeo(trapBlock(bw * (isSpider ? 1.16 : 0.86), bh * (isSpider ? 0.92 : 0.62), bl * (isSpider ? 0.68 : 0.48), 0.72, 0.02)), secondaryMat, [0, isSpider ? 0.14 : 0.04, -bl * (isSpider ? 0.48 : 0.36)]);
    mountOnSurface(ceph, [0, 1.4, 0], [0, -1, 0], makeAccessHatch(bw * 0.38, bl * 0.22, 0.038), 0.016);
    mountOnSurface(abd, [0, 1.4, 0], [0, -1, 0], makeBoltRow(4, bw * 0.14, 0.018, brassMat), 0.012);
    addDorsalWeaponTurret(torso, [0, bh * 0.42, bl * 0.04], 'light_wing', 0.8);
    for (const s of [-1, 1] as const) {
      mountOnSurface(abd, [s * 1.6, 0.02, 0], [-s, 0, 0], makeVentBox(bl * 0.22, bh * 0.24, 3, true), 0.024);
      mountOnSurface(abd, [s * bw * 0.22, 1.4, -0.06], [0, -1, 0], makeExhaustStack(0.034, 0.13), 0.02);
      mountOnSurface(ceph, [s * bw * 0.28, 0.12, 1.4], [0, 0, -1], makeMicroSensor(0.03, true), 0.014);
      addPowerCable(
        torso,
        [
          new THREE.Vector3(s * bw * 0.28, 0.0, 0.0),
          new THREE.Vector3(s * bw * 0.34, -0.1, -bl * 0.16),
          new THREE.Vector3(s * bw * 0.28, 0.04, -bl * 0.28),
        ],
        0.024,
        cableMat,
        brassMat,
        geos,
      );
    }
    if (isSpider) skipGenericTail = true;
    else tailAttach = [0, 0.16, -bl * 0.58];

    neck.position.set(0, 0, bl * 0.46);
    torso.add(neck);
    head.position.set(0, 0.02, 0);
    neck.add(head);
    addMesh(head, trackGeo(trapBlock(bw * 0.64, bh * 0.46, 0.36, 0.8, 0.012)), primaryMat);
    addCockpitCanopy(head, [0, bh * 0.22, 0.02], [0.22, 0, 0], bw * 0.48, bh * 0.14, 0.32, glassMat, frameMat, emissiveMat, geos);
    jaw.position.set(0, -0.06, 0.18);
    head.add(jaw);
    for (const s of [-1, 1]) addMesh(jaw, trackGeo(bladeGeo(0.28, 0.075, 0.04, -0.03)), lightTrimMat, [s * 0.12, 0, 0.02], [0.2, s * -0.25, 0]);

    if (isScorpion) {
      armL = buildArm(-1, frontX * 0.9, bh * 0.18, bl * 0.28, p.armLength, 'pincer');
      armR = buildArm(1, frontX * 0.9, bh * 0.18, bl * 0.28, p.armLength, 'pincer');
      for (const s of [-1, 1] as const) {
        addArachnidLeg(s, frontX * 0.88, bh * 0.1, 0.12, p.legLength * 0.86, -0.32, false);
        addArachnidLeg(s, frontX * 0.88, bh * 0.1, -0.08, p.legLength * 0.92, -0.04, false);
        addArachnidLeg(s, rearX * 0.86, bh * 0.1, -0.28, p.legLength * 0.94, 0.24, false);
      }
      legL = buildLeg(-1, false, rearX * 0.84, bh * 0.1, -0.46, p.legLength * 0.92, 'arachnid');
      legR = buildLeg(1, false, rearX * 0.84, bh * 0.1, -0.46, p.legLength * 0.92, 'arachnid');
    } else {
      for (const s of [-1, 1] as const) {
        addArachnidLeg(s, frontX * 0.86, bh * 0.14, 0.34, p.legLength * 1.04, -0.52, true);
        addArachnidLeg(s, frontX * 0.9, bh * 0.14, 0.14, p.legLength * 1.08, -0.18, true);
        addArachnidLeg(s, frontX * 0.88, bh * 0.14, -0.06, p.legLength * 1.06, 0.18, true);
      }
      legL = buildLeg(-1, false, frontX * 0.8, bh * 0.14, -0.22, p.legLength * 1.08, 'arachnid');
      legR = buildLeg(1, false, frontX * 0.8, bh * 0.14, -0.22, p.legLength * 1.08, 'arachnid');
      armL = buildArm(-1, 0.2, bh * 0.08, 0.54, 0.44, 'trex');
      armR = buildArm(1, 0.2, bh * 0.08, 0.54, 0.44, 'trex');
    }
    coreMesh.position.set(0, 0.04, bl * 0.46);
    muzzleZ = 0.58;
  } else if (isFrog) {
    frontX = bw * 0.5;
    rearX = bw * 0.52;
    skipGenericHead = true;
    skipGenericLimbs = true;
    skipGenericTail = true;
    const frogHull = addMesh(torso, trackGeo(trapBlock(bw * 1.04, bh * 0.78, bl * 1.08, 0.8, 0.022)), primaryMat);
    addMesh(torso, trackGeo(taperVBlock(bw * 0.92, bw * 0.7, bh * 0.24, bl * 0.9, 0.034)), lightTrimMat, [0, -bh * 0.3, 0.04]);
    mountOnSurface(frogHull, [0, 1.4, -0.06], [0, -1, 0], makeAccessHatch(bw * 0.38, bl * 0.22, 0.038), 0.016);
    mountOnSurface(frogHull, [0, 1.4, 0.22], [0, -1, 0], makeBoltRow(4, bw * 0.14, 0.018, brassMat), 0.012);
    addDorsalWeaponTurret(torso, [0, bh * 0.4, -0.08], 'light_wing', 0.78);
    for (const s of [-1, 1] as const) {
      mountOnSurface(frogHull, [s * 1.6, 0.06, -0.06], [-s, 0, 0], makeVentBox(bl * 0.26, bh * 0.24, 3, true), 0.024);
      mountOnSurface(frogHull, [s * bw * 0.26, 1.4, -bl * 0.24], [0, -1, 0], makeExhaustStack(0.038, 0.14), 0.02);
    }
    neck.position.set(0, 0.08, bl * 0.36);
    torso.add(neck);
    head.position.set(0, 0, 0);
    neck.add(head);
    addMesh(head, trackGeo(trapBlock(bw * 0.92, bh * 0.42, bl * 0.5, 0.82, 0.016)), primaryMat, [0, 0.04, bl * 0.16]);
    addCockpitCanopy(head, [0, bh * 0.24, bl * 0.16], [0.22, 0, 0], bw * 0.72, bh * 0.16, bl * 0.34, glassMat, frameMat, emissiveMat, geos);
    jaw.position.set(0, -bh * 0.14, bl * 0.12);
    head.add(jaw);
    addMesh(jaw, trackGeo(sidePoly([[0, 0.04], [bl * 0.36, 0.02], [bl * 0.42, -0.05], [bl * 0.26, -0.1], [0, -0.08]], bw * 0.8, 0.026)), lightTrimMat, [0, -0.02, 0]);
    addMesh(jaw, trackGeo(bladeGeo(0.28, 0.09, 0.045, 0)), emissiveMat, [0, -0.02, bl * 0.36]);
    armL = buildArm(-1, frontX * 0.86, bh * 0.12, bl * 0.26, 0.74, 'frog');
    armR = buildArm(1, frontX * 0.86, bh * 0.12, bl * 0.26, 0.74, 'frog');
    legL = buildLeg(-1, false, rearX * 0.88, bh * 0.12, -bl * 0.26, p.legLength * 1.04, 'frogHind');
    legR = buildLeg(1, false, rearX * 0.88, bh * 0.12, -bl * 0.26, p.legLength * 1.04, 'frogHind');
    coreMesh.position.set(0, -0.04, bl * 0.54);
    muzzleZ = bl * 0.52;
  } else if (isAvian) {
    frontX = bw * 0.46;
    rearX = bw * 0.34;
    neckAttach = [0, bh * 0.34, bl * 0.38];
    tailAttach = [0, -0.06, -bl * 0.46];
    skipGenericLimbs = true;
    skipGenericTail = true;
    buildBlockSpineTorso(0.76, 0.1, 0.04, 0.16);
    // Twin dorsal angular jet pods
    for (const s of [-1, 1] as const) {
      addMesh(torso, trackGeo(trapBlock(0.24, 0.22, 0.62, 0.74, 0.012)), secondaryMat, [s * bw * 0.36, bh * 0.54, -bl * 0.06], [0.16, 0, s * -0.14]);
      addMesh(torso, trackGeo(boxGeo(0.14, 0.14, 0.12)), emissiveMat, [s * bw * 0.36, bh * 0.5, -bl * 0.38]);
    }
    // Flat 5-blade angular bird fan tail
    const fan = new THREE.Group();
    fan.position.set(tailAttach[0], tailAttach[1] + 0.08, tailAttach[2]);
    addJointDisc(fan, [0, 0, 0], 0.095, 0.14, 'x', frameMat, brassMat, geos);
    for (let f = -2; f <= 2; f++) {
      addMesh(fan, trackGeo(bladeGeo(f === 0 ? 1.08 : 0.92, 0.22, 0.036, 0.02)), Math.abs(f) % 2 === 0 ? primaryMat : lightTrimMat, [f * 0.11, 0, -0.14], [0.12, Math.PI + f * 0.26, 0]);
    }
    torso.add(fan);
    tailSegments = [fan];
    legL = buildLeg(-1, false, rearX * 0.86, -bh * 0.04, -0.06, p.legLength, 'talon');
    legR = buildLeg(1, false, rearX * 0.86, -bh * 0.04, -0.06, p.legLength, 'talon');
  } else if (isBiped) {
    // Kong-Prime, Bear-Titan, Kangaroo-Max
    frontX = bw * (isKangaroo ? 0.38 : 0.54);
    rearX = bw * (isKangaroo ? 0.5 : 0.44);
    neckAttach = [0, bh * 0.38, bl * 0.38];
    tailAttach = [0, -bh * 0.08, -bl * 0.44];
    buildBlockSpineTorso(isKangaroo ? 0.78 : 0.92, isKangaroo ? 0.06 : 0.2, 0.06, 0.2);
    if (isGorilla || isBear) {
      // Extra heavyweight shield chest & hunched dorsal backpack armor!
      addMesh(torso, trackGeo(trapBlock(bw * 1.12, bh * 0.62, bl * 0.54, 0.76, 0.024)), primaryMat, [0, bh * 0.24, bl * 0.16]);
      addMesh(torso, trackGeo(trapBlock(bw * 0.88, bh * 0.54, 0.44, 0.74, 0.02)), secondaryMat, [0, bh * 0.42, -bl * 0.22], [-0.24, 0, 0]);
      if (isGorilla) {
        // Iron Kong twin angled shoulder railguns + dorsal missile pods
        for (const s of [-1, 1] as const) {
          addMesh(torso, trackGeo(hexArmor(0.2, 0.2, 1.48, 0.3, 0.024)), lightTrimMat, [s * bw * 0.46, bh * 0.72, bl * 0.36], [-0.52, s * 0.08, 0]);
          addMesh(torso, trackGeo(taperVBlock(0.28, 0.22, 0.46, 0.26, 0.024)), frameMat, [s * bw * 0.32, bh * 0.76, -bl * 0.2], [-0.5, 0, 0]);
          addMesh(torso, trackGeo(hexArmor(0.13, 0.16, 0.13, 0.28, 0.016)), accentMat, [s * bw * 0.32, bh * 0.98, -bl * 0.3], [-0.5, 0, 0]);
        }
      } else {
        addDorsalWeaponTurret(torso, [0, bh * 0.66, -bl * 0.18], 'twin_cannon', 0.92);
      }
    } else if (isKangaroo) {
      addDorsalWeaponTurret(torso, [0, bh * 0.56, -bl * 0.08], 'rail_pod', 0.88);
    }
    armL = buildArm(-1, frontX * 0.92, bh * 0.36, bl * 0.22, p.armLength, 'humanoid');
    armR = buildArm(1, frontX * 0.92, bh * 0.36, bl * 0.22, p.armLength, 'humanoid');
    legL = buildLeg(-1, false, rearX * 0.88, bh * 0.04, -bl * 0.24, p.legLength, isKangaroo ? 'digitigrade' : 'pillar');
    legR = buildLeg(1, false, rearX * 0.88, bh * 0.04, -bl * 0.24, p.legLength, isKangaroo ? 'digitigrade' : 'pillar');
    if (isGorilla) {
      legL.baseUpperRotX = -0.32;
      legR.baseUpperRotX = -0.32;
      legL.upper.rotation.x = -0.32;
      legR.upper.rotation.x = -0.32;
    }
    skipGenericLimbs = true;
  } else if (isRex || isReptile) {
    // Rex-Omega, Raptor-Zero, Komodo-Ash
    frontX = bw * 0.48;
    rearX = bw * 0.44;
    neckAttach = [0, bh * 0.24, bl * 0.44];
    tailAttach = [0, bh * 0.06, -bl * 0.5];
    buildBlockSpineTorso(isRex ? 0.88 : 0.8, 0.1, 0.04, 0.18);
    for (let i = 0; i < 5; i++) {
      const z = bl * (0.34 - i * 0.18);
      addMesh(torso, trackGeo(bladeGeo(0.32, 0.16, 0.052, 0.06)), i % 2 === 0 ? accentMat : primaryMat, [0, bh * 0.56, z], [0.22, Math.PI, 0]);
    }
    if (isRex) {
      for (const s of [-1, 1] as const) {
        addMesh(torso, trackGeo(trapBlock(0.28, 0.24, 0.64, 0.78, 0.02)), secondaryMat, [s * bw * 0.36, bh * 0.68, -0.02], [-0.55, 0, s * -0.15]);
        addMesh(torso, trackGeo(boxGeo(0.18, 0.08, 0.12)), emissiveMat, [s * bw * 0.36, bh * 0.62, -0.32], [-0.55, 0, s * -0.15]);
        for (let v = 0; v < 3; v++) addMesh(torso, trackGeo(boxGeo(0.05, 0.14, 0.04)), emissiveMat, [s * bw * 0.5, 0.0, bl * (0.28 - v * 0.08)]);
      }
      // Iconic Ref-3 Rex massive elevated twin-rail cannon array!
      addDorsalWeaponTurret(torso, [0, bh * 0.56, -0.04], 'twin_cannon', 1.18);
    } else if (isRaptor) {
      addDorsalWeaponTurret(torso, [0, bh * 0.52, -0.04], 'rail_pod', 0.92);
    } else {
      addDorsalWeaponTurret(torso, [0, bh * 0.52, -0.04], 'twin_cannon', 0.88);
    }
    if (isRex || isRaptor) {
      armL = buildArm(-1, frontX * 0.9, bh * 0.14, bl * 0.28, p.armLength, 'trex');
      armR = buildArm(1, frontX * 0.9, bh * 0.14, bl * 0.28, p.armLength, 'trex');
      legL = buildLeg(-1, false, rearX * 0.92, bh * 0.12, -bl * 0.22, p.legLength, 'digitigrade');
      legR = buildLeg(1, false, rearX * 0.92, bh * 0.12, -bl * 0.22, p.legLength, 'digitigrade');
      skipGenericLimbs = true;
    }
  } else if (isInsect) {
    // Mantis-Blade & Beetle-Hercules
    frontX = bw * 0.44;
    rearX = bw * 0.42;
    neckAttach = [0, bh * 0.22, bl * 0.44];
    tailAttach = [0, 0.08, -bl * 0.52];
    const insFront = addMesh(torso, trackGeo(trapBlock(bw * 0.92, bh * 0.72, bl * 0.52, 0.78, 0.016)), primaryMat, [0, 0.08, bl * 0.2]);
    const insBack = addMesh(torso, trackGeo(trapBlock(bw * 0.88, bh * 0.66, bl * 0.46, 0.74, 0.016)), secondaryMat, [0, 0.08, -bl * 0.28]);
    mountOnSurface(insFront, [0, 1.4, 0], [0, -1, 0], makeAccessHatch(bw * 0.36, bl * 0.2, 0.036), 0.016);
    mountOnSurface(insBack, [0, 1.4, 0.04], [0, -1, 0], makeGrabRail(bw * 0.34, 0.04), 0.012);
    mountOnSurface(insBack, [bw * 0.22, 1.4, -0.08], [0, -1, 0], makeAntennaPod(0.24), 0.015);
    mountOnSurface(insFront, [0, 1.4, 0.16], [0, -1, 0], makeBoltRow(4, bw * 0.14, 0.016, brassMat), 0.011);
    if (!def.extraFlags?.hasShell) {
      addDorsalWeaponTurret(torso, [0, bh * 0.44, bl * 0.08], 'light_wing', 0.8);
    }
    for (const s of [-1, 1] as const) {
      mountOnSurface(insBack, [s * 1.6, 0.02, 0], [-s, 0, 0], makeVentBox(bl * 0.2, bh * 0.24, 3, true), 0.024);
      addPowerCable(
        torso,
        [
          new THREE.Vector3(s * bw * 0.3, 0.04, 0.04),
          new THREE.Vector3(s * bw * 0.34, -0.08, -bl * 0.06),
          new THREE.Vector3(s * bw * 0.28, 0.04, -bl * 0.16),
        ],
        0.022,
        cableMat,
        brassMat,
        geos,
      );
    }
    if (isMantis) {
      armL = buildArm(-1, frontX, bh * 0.3, bl * 0.34, p.armLength, 'scythe');
      armR = buildArm(1, frontX, bh * 0.3, bl * 0.34, p.armLength, 'scythe');
      for (const s of [-1, 1] as const) addArachnidLeg(s, frontX * 0.88, bh * 0.12, 0.06, p.legLength * 0.92, -0.06, false);
      legL = buildLeg(-1, false, rearX, bh * 0.12, -bl * 0.24, p.legLength, 'arachnid');
      legR = buildLeg(1, false, rearX, bh * 0.12, -bl * 0.24, p.legLength, 'arachnid');
    } else {
      armL = buildLeg(-1, true, frontX, bh * 0.14, bl * 0.28, p.legLength * 0.92, 'arachnid');
      armR = buildLeg(1, true, frontX, bh * 0.14, bl * 0.28, p.legLength * 0.92, 'arachnid');
      for (const s of [-1, 1] as const) addArachnidLeg(s, frontX * 0.9, bh * 0.12, 0.02, p.legLength * 0.94, -0.04, false);
      legL = buildLeg(-1, false, rearX, bh * 0.12, -bl * 0.26, p.legLength * 0.96, 'arachnid');
      legR = buildLeg(1, false, rearX, bh * 0.12, -bl * 0.26, p.legLength * 0.96, 'arachnid');
    }
    skipGenericLimbs = true;
  } else {
    // QUADRUPED PREDATORS (Liger-01, Sabre-X, Panthera-V, Fenrir, Hyena, Fox, Wolverine, Stag)
    // + HEAVY TANK MAMMALS (Mammoth-Z, Rhino-Bash, Hippo-Crusher, Bull-Toro, Boar-Tusk, Turtle-Aegis)
    frontX = isTurtle ? bw * 0.56 : bw * 0.48;
    rearX = isTurtle ? bw * 0.52 : bw * 0.42;
    neckAttach = [0, bh * 0.26, bl * 0.44];
    tailAttach = [0, bh * 0.16, -bl * 0.48];
    if (isTurtle) {
      addMesh(torso, trackGeo(trapBlock(bw * 1.06, bh * 0.56, bl * 0.98, 0.84, 0.02)), frameMat);
    } else {
      buildBlockSpineTorso(isTank ? 0.94 : 0.78, isTank ? 0.18 : 0.12, isTank ? 0.04 : 0.08, isTank ? 0.14 : 0.18);
      if (isBigCat || isCanine) {
        // Cool swept angular dorsal wing blades (exact reference desert mecha silhouette!)
        for (const s of [-1, 1] as const) {
          addJointDisc(torso, [s * bw * 0.34, bh * 0.52, bl * 0.04], 0.095, 0.08, 'x', frameMat, brassMat, geos);
          addMesh(torso, trackGeo(bladeGeo(0.95, 0.14, 0.04, 0.08)), clawMat, [s * bw * 0.36, bh * 0.54, bl * 0.0], [0.22, Math.PI + s * 0.18, s * -0.18]);
        }
      }
      // Mid-back armored dorsal pack w/ flush rear cooling vent, hatch, exhaust stacks, antenna, & bolts
      const dorsalPack = addMesh(torso, trackGeo(trapBlock(bw * 0.62, bh * 0.18, bl * 0.42, 0.74, 0.014)), secondaryMat, [0, bh * (isTank ? 0.68 : 0.58), bl * 0.12]);
      mountOnSurface(dorsalPack, [0, 0, -1.4], [0, 0, 1], makeVentBox(bw * 0.36, bh * 0.11, 3, true), 0.022);
      mountOnSurface(dorsalPack, [0, 1.4, 0], [0, -1, 0], makeAccessHatch(bw * 0.28, bl * 0.18, 0.036), 0.015);
      mountOnSurface(dorsalPack, [bw * 0.18, 1.4, -bl * 0.1], [0, -1, 0], makeAntennaPod(0.24), 0.015);
      mountOnSurface(dorsalPack, [0, 1.4, bl * 0.12], [0, -1, 0], makeBoltRow(3, bw * 0.13, 0.016, brassMat), 0.011);
      for (const s of [-1, 1] as const) {
        mountOnSurface(dorsalPack, [s * bw * 0.2, 0.02, -1.4], [0, 0, 1], makeExhaustStack(0.03, 0.12), 0.018);
      }
      // Elevated Zoids dorsal weapon turret (Ref: Wild Liger / Brave Jaguar rail-pod or Heavy Tank twin cannon!)
      addDorsalWeaponTurret(torso, [0, bh * (isTank ? 0.76 : 0.66), bl * 0.08], isTank ? 'twin_cannon' : 'rail_pod', isTank ? 1.02 : 0.94);
    }
  }

  // Tiered polygonal hexagonal fortress shell (Turtle-Aegis & Beetle-Hercules)
  if (def.extraFlags?.hasShell) {
    const sw = bw * 0.68;
    const sl = bl * 0.54;
    const hexPts = (rx: number, rz: number): [number, number][] => [
      [-rx * 0.62, -rz],
      [rx * 0.62, -rz],
      [rx, -rz * 0.36],
      [rx, rz * 0.36],
      [rx * 0.62, rz],
      [-rx * 0.62, rz],
      [-rx, rz * 0.36],
      [-rx, -rz * 0.36],
    ];
    const t1 = trackGeo(bevelPoly(hexPts(sw, sl), bh * 0.34, 0.03));
    t1.rotateX(Math.PI / 2);
    const t2 = trackGeo(bevelPoly(hexPts(sw * 0.76, sl * 0.76), bh * 0.28, 0.025));
    t2.rotateX(Math.PI / 2);
    const t3 = trackGeo(bevelPoly(hexPts(sw * 0.5, sl * 0.52), bh * 0.18, 0.02));
    t3.rotateX(Math.PI / 2);
    const rim = trackGeo(bevelPoly(hexPts(sw * 1.08, sl * 1.06), 0.14, 0.02));
    rim.rotateX(Math.PI / 2);
    addMesh(torso, rim, accentMat, [0, bh * 0.22, -0.04]);
    const shellT1 = addMesh(torso, t1, primaryMat, [0, bh * 0.38, -0.04]);
    const shellT2 = addMesh(torso, t2, secondaryMat, [0, bh * 0.6, -0.04]);
    const shellT3 = addMesh(torso, t3, primaryMat, [0, bh * 0.76, -0.04]);
    mountOnSurface(shellT3, [0, 1.4, 0], [0, -1, 0], makeAccessHatch(sw * 0.3, sl * 0.28, 0.04), 0.016);
    mountOnSurface(shellT2, [0, 1.4, -sl * 0.56], [0, -1, 0], makeGrabRail(sw * 0.38, 0.042), 0.013);
    mountOnSurface(shellT2, [0, 1.4, sl * 0.56], [0, -1, 0], makeBoltRow(4, sw * 0.16, 0.018, brassMat), 0.012);
    for (const s of [-1, 1] as const) {
      mountOnSurface(shellT1, [s * sw * 0.62, 1.4, -sl * 0.44], [0, -1, 0], makeExhaustStack(0.038, 0.14), 0.02);
      mountOnSurface(shellT1, [s * sw * 0.66, 1.4, sl * 0.36], [0, -1, 0], makeHexBolt(0.024, 0.034, brassMat), 0.012);
    }
    addDorsalWeaponTurret(torso, [0, bh * 0.84, -0.04], def.weapon === 'fortress_shell' ? 'twin_cannon' : 'rail_pod', 0.86);
    if (def.weapon === 'fortress_shell') {
      for (const s of [-1, 1] as const) {
        for (const zOff of [-0.3, 0.28]) {
          addMesh(torso, trackGeo(hexArmor(0.26, 0.22, 0.36, 0.28, 0.026)), secondaryMat, [s * bw * 0.56, bh * 0.56, zOff]);
          addMesh(torso, trackGeo(hexArmor(0.12, 0.12, 0.62, 0.32, 0.016)), lightTrimMat, [s * bw * 0.56, bh * 0.58, zOff + 0.42]);
          addMesh(torso, trackGeo(hexArmor(0.085, 0.085, 0.06, 0.3, 0.01)), emissiveMat, [s * bw * 0.56, bh * 0.58, zOff + 0.74], undefined, true);
        }
      }
    }
  }

  // Shoulder Laser Blades (Liger-01)
  if (def.weapon === 'shoulder_blades') {
    for (const s of [-1, 1] as const) {
      addJointDisc(torso, [s * (frontX + 0.16), bh * 0.38, bl * 0.14], 0.1, 0.09, 'x', frameMat, brassMat, geos);
      addMesh(torso, trackGeo(bladeGeo(1.28, 0.16, 0.044, 0.04)), emissiveMat, [s * (frontX + 0.22), bh * 0.38, bl * 0.22], [0, s * -0.1, 0]);
    }
  }

  if (!skipGenericLimbs) {
    const legStyle = isTank || isRhino ? 'pillar' : 'quad';
    const frontY = bh * (isTurtle ? 0.08 : 0.2);
    const rearY = bh * (isTurtle ? 0.06 : 0.14);
    armL = buildLeg(-1, true, frontX, frontY, bl * 0.3, p.armLength, legStyle);
    armR = buildLeg(1, true, frontX, frontY, bl * 0.3, p.armLength, legStyle);
    legL = buildLeg(-1, false, rearX, rearY, -bl * 0.34, p.legLength, legStyle);
    legR = buildLeg(1, false, rearX, rearY, -bl * 0.34, p.legLength, legStyle);
  }

  // =========================================================================
  // 2. BLOCKY SEPARATED ANGULAR HEADS (ALL NON-BESPOKE SPECIES)
  // =========================================================================
  if (!skipGenericHead) {
    neck.position.set(neckAttach[0], neckAttach[1], neckAttach[2]);
    torso.add(neck);
    addJointDisc(neck, [0, 0, 0], 0.14 * p.headScale, 0.22, 'x', frameMat, brassMat, geos);

    const headOff = isBeetle
      ? new THREE.Vector3(0, 0.04, 0.24)
      : new THREE.Vector3(
          0,
          p.neckLength * (isGorilla || isBear ? 0.34 : isKangaroo ? 0.52 : isRhino ? -0.04 : 0.46),
          p.neckLength * (isGorilla || isBear ? 0.68 : isKangaroo ? 0.42 : 0.72),
        );

    // Segmented armored angular neck blocks w/ overlapping ribs, hydraulic pistons & power hoses
    const neckSteps = Math.max(3, Math.round(p.neckLength * 4.5));
    for (let i = 0; i < neckSteps; i++) {
      const t = (i + 0.5) / neckSteps;
      const np = new THREE.Vector3().lerpVectors(new THREE.Vector3(0, 0, 0), headOff, t);
      addMesh(neck, trackGeo(trapBlock(0.32 * p.headScale, 0.22, 0.26 * p.headScale, 0.82, 0.01)), i % 2 === 0 ? primaryMat : frameMat, [np.x, np.y, np.z], [0.22, 0, 0]);
      addMesh(neck, trackGeo(taperVBlock(0.38 * p.headScale, 0.3 * p.headScale, 0.068, 0.24 * p.headScale, 0.016)), i % 2 === 0 ? secondaryMat : lightTrimMat, [np.x, np.y + 0.07, np.z - 0.03], [0.22, 0, 0]);
    }
    for (const s of [-1, 1] as const) {
      addPiston(neck, new THREE.Vector3(s * 0.14 * p.headScale, -0.06, 0.04), new THREE.Vector3(s * 0.12 * p.headScale, headOff.y * 0.86, headOff.z * 0.78), 0.022, frameMat, chromeMat, geos);
      addPowerCable(
        neck,
        [
          new THREE.Vector3(s * 0.16 * p.headScale, 0.02, -0.06),
          new THREE.Vector3(s * 0.2 * p.headScale, headOff.y * 0.44, headOff.z * 0.32),
          new THREE.Vector3(s * 0.14 * p.headScale, headOff.y * 0.9, headOff.z * 0.78),
        ],
        0.018,
        cableMat,
        brassMat,
        geos,
      );
    }
    head.position.copy(headOff);
    head.scale.setScalar(p.headScale);
    if (isAvian) head.rotation.x = 0.16;
    if (isRhino) head.rotation.x = 0.22;
    if (isGorilla) head.rotation.x = -0.26;
    if (isBear) head.rotation.x = -0.2;
    neck.add(head);

    jaw.position.set(0, -0.1, 0.04);
    head.add(jaw);
    addJointDisc(jaw, [0, 0.04, -0.02], 0.085, 0.28, 'x', frameMat, brassMat, geos);

    const isBird = hs === 'eagle' || hs === 'owl';
    const isBug = hs === 'mantis' || hs === 'beetle';
    const isHeavyBlunt = isRhino || isHippo || isBull || isBoar || isMammoth;

    const headW = isHippo ? 0.58 : isGorilla ? 0.52 : isHeavyBlunt || isBigCat || isBear || isRex ? 0.46 : isCroc ? 0.42 : 0.38;
    const headH = isMammoth ? 0.54 : isGorilla ? 0.46 : isCroc ? 0.22 : isRex ? 0.4 : 0.36;
    const snoutL = isCroc ? 0.94 : isKomodo ? 0.72 : isRex ? 0.66 : isHippo ? 0.62 : isBigCat || isBear ? 0.38 : isGorilla || isBird || isBug ? 0.28 : isHeavyBlunt ? 0.46 : 0.54;

    // 1) Continuous sculpted beveled predator cranium + tapered snout profile (NO 2 stacked 90° boxes!)
    const browY = headH * 0.54;
    const muzzleTipZ = 0.16 + snoutL;
    const snoutFrontH = headH * (isCroc ? 0.28 : isBigCat || isBear ? 0.34 : isBird ? 0.18 : 0.3);
    const headMain = addMesh(
      head,
      trackGeo(
        sidePoly(
          [
            [-0.26, headH * 0.38],
            [0.06, browY],
            [0.28, headH * 0.34],
            [muzzleTipZ * 0.86, snoutFrontH * 0.55],
            [muzzleTipZ, snoutFrontH * 0.12],
            [muzzleTipZ * 0.94, -headH * 0.22],
            [0.2, -headH * 0.26],
            [-0.24, -headH * 0.22],
          ],
          headW * (isHippo ? 1.04 : 0.92),
          0.056,
        ),
      ),
      primaryMat,
    );
    // Flush 3D micro sensors, hex bolts, & comm antenna directly embedded on cranium (clear of canopy!)
    mountOnSurface(headMain, [headW * 0.26, 1.2, -0.14], [0, -1, 0], makeAntennaPod(0.2), 0.015);
    for (const s of [-1, 1] as const) {
      mountOnSurface(headMain, [s * 1.2, 0.02, -0.08], [-s, 0, 0], makeBoltRow(2, 0.09, 0.014, brassMat), 0.01);
      mountOnSurface(headMain, [s * 1.2, headH * 0.2, 0.04], [-s, 0, 0], makeMicroSensor(0.022, true), 0.012);
    }
    // 2) Semi-transparent glossy Zoids cockpit canopy on sloped forehead with thin dark metal frame & interior HUD!
    addCockpitCanopy(head, [0, headH * 0.42, 0.16], [0.58, 0, 0], headW * 0.68, headH * 0.14, 0.34, glassMat, frameMat, emissiveMat, geos);
    // 3) Tapered beveled nose bridge & chamfered metallic front muzzle plate (NOT flat cube!)
    addMesh(
      head,
      trackGeo(
        taperVBlock(
          headW * (isHippo ? 0.84 : isCroc ? 0.58 : isBird ? 0.32 : 0.54),
          headW * (isHippo ? 0.92 : isCroc ? 0.7 : isBird ? 0.38 : 0.66),
          headH * 0.28,
          snoutL * 0.92,
          0.032,
        ),
      ),
      primaryMat,
      [0, 0.02, 0.16 + snoutL * 0.4],
      [0.14, 0, 0],
    );
    addMesh(head, trackGeo(hexArmor(headW * (isCroc ? 0.62 : 0.54), headH * 0.28, 0.08, 0.28, 0.022)), lightTrimMat, [0, -0.04, muzzleTipZ * 0.96], [0.16, 0, 0]);
    addMesh(head, trackGeo(hexArmor(0.085, 0.055, 0.05, 0.32, 0.012)), isBigCat ? secondaryMat : frameMat, [0, 0.01, muzzleTipZ * 1.01]);

    // 4) Glowing optical slit eyes flanking brow + swept tapered hexagonal cheek fairings!
    for (const s of [-1, 1] as const) {
      addMesh(head, trackGeo(hexArmor(0.09, 0.048, 0.14, 0.26, 0.008)), emissiveMat, [s * headW * 0.4, headH * 0.14, 0.24], [0.14, s * 0.2, 0], true);
      // Angled aerodynamic cheek fairing plate tapering forward toward snout
      addMesh(
        head,
        trackGeo(taperVBlock(0.085, 0.05, headH * 0.46, 0.32, 0.028)),
        isBigCat ? lightTrimMat : secondaryMat,
        [s * headW * 0.5, -0.02, 0.08],
        [0.24, s * -0.22, s * -0.14],
      );
      if (isBigCat) {
        // Whisker / cheek blade struts matching orange desert mecha (metallic silver steel)
        addMesh(head, trackGeo(bladeGeo(0.24, 0.03, 0.02, 0)), fangMat, [s * headW * 0.4, -0.04, 0.16 + snoutL * 0.5], [0, s * Math.PI * 0.52, 0], true);
        addMesh(head, trackGeo(bladeGeo(0.22, 0.026, 0.02, -0.02)), fangMat, [s * headW * 0.4, -0.08, 0.16 + snoutL * 0.5], [0, s * Math.PI * 0.56, 0], true);
      }
      // Ref 1 exploded head: exposed cheek rotary socket drum + 3-tier swept mane/cheek blade fins fanning backward!
      addJointDisc(head, [s * headW * 0.46, 0.0, -0.08], 0.072, 0.055, 'x', frameMat, brassMat, geos);
      addBladeFinFan(head, s, [s * headW * 0.52, 0.0, -0.14], isBigCat || isCanine || isBear ? 3 : 2, isBigCat || isCanine ? 0.36 : 0.24, 0.052, 0.2, 0.22, secondaryMat, accentMat);
      if (isBug) {
        addMesh(head, trackGeo(bladeGeo(0.32, 0.08, 0.035, -0.04)), fangMat, [s * headW * 0.42, -0.06, 0.2 + snoutL * 0.72], [0.15, s * -0.4, 0]);
      }
    }

    // 5) Sculpted tapered extruded lower jaw profile + shiny metallic steel teeth/fangs
    addMesh(
      jaw,
      trackGeo(
        sidePoly(
          [
            [-0.06, 0.04],
            [muzzleTipZ * 0.88, 0.02],
            [muzzleTipZ * 0.94, -0.05],
            [muzzleTipZ * 0.76, -0.11],
            [-0.04, -0.09],
          ],
          headW * (isHippo ? 0.86 : 0.6),
          0.028,
        ),
      ),
      lightTrimMat,
      [0, -0.01, 0],
    );
    if (['trex', 'lion', 'saber', 'wolf', 'panther', 'raptor', 'croc', 'hyena', 'bear', 'hippo', 'komodo', 'gorilla'].includes(hs)) {
      const tCount = isCroc ? 6 : 4;
      for (const s of [-1, 1] as const) {
        for (let i = 0; i < tCount; i++) {
          const tz = 0.22 + (i / (tCount - 1)) * snoutL * 0.66;
          addMesh(jaw, trackGeo(boxGeo(0.032, 0.08, 0.032)), fangMat, [s * headW * 0.24, 0.04, tz], undefined, true);
          addMesh(head, trackGeo(boxGeo(0.032, 0.08, 0.032)), fangMat, [s * headW * 0.26, -0.1, tz + 0.02], undefined, true);
        }
      }
    }

    // 6) Standing flat triangular ears + dramatic swept-back Zoids blade crests (Ref: Wild Liger bottom-left!)
    if (isBigCat || isCanine || isBear || isKangaroo || hs === 'owl') {
      const earH = isKangaroo ? 0.42 : isCanine ? 0.34 : isBigCat ? 0.28 : 0.18;
      for (const s of [-1, 1] as const) {
        const ear = new THREE.Group();
        ear.position.set(s * headW * 0.36, headH * 0.48, -0.02);
        ear.rotation.set(-0.18, s * 0.16, s * -0.14);
        addMesh(ear, trackGeo(bevelPoly([[-0.09, 0], [0.09, 0], [0, earH]], 0.055, 0.008)), primaryMat);
        addMesh(ear, trackGeo(bevelPoly([[-0.05, 0.02], [0.05, 0.02], [0, earH * 0.72]], 0.03, 0.004)), lightTrimMat, [0, 0.01, 0.022]);
        head.add(ear);
        // Swept-back angular blade crest behind ear (matching Wild Liger twin ear-blades!)
        if (isBigCat || isCanine) {
          addMesh(head, trackGeo(bladeGeo(0.48, 0.075, 0.032, 0.1)), accentMat, [s * headW * 0.34, headH * 0.46, -0.14], [0.42, Math.PI - s * 0.14, s * -0.14]);
        }
      }
    } else if (isRex || isRaptor || isCroc || isKomodo || isBird || isBug) {
      // Swept armored brow/crown crest blades for dino/reptile/avian/insect heads
      for (const s of [-1, 1] as const) {
        addMesh(head, trackGeo(bladeGeo(0.42, 0.07, 0.032, 0.08)), accentMat, [s * headW * 0.36, headH * 0.42, -0.12], [0.32, Math.PI - s * 0.2, s * -0.16]);
      }
    }

    // Hooked raptor beak / turtle beak / species horns, tusks, saber fangs, drill, mammoth trunk!
    if (isBird) {
      addMesh(head, trackGeo(sidePoly([[0, 0.18], [0.34, 0.08], [0.42, -0.22], [0.22, -0.02], [0, 0.02]], 0.14, 0.01)), fangMat, [0, -0.02, 0.22]);
    } else if (hs === 'turtle') {
      addMesh(head, trackGeo(boxGeo(headW * 0.62, 0.14, 0.18)), clawMat, [0, -0.02, 0.24 + snoutL * 0.7], [0.3, 0, 0]);
    }
    if (isRhino) {
      const drill = addMesh(head, trackGeo(new THREE.ConeGeometry(0.16, 0.86, 6)), chromeMat, [0, 0.18, 0.3 + snoutL * 0.65], [Math.PI / 2 - 0.52, 0, 0]);
      spinners.push(drill);
    }
    if (hs === 'saber') {
      for (const s of [-1, 1]) addMesh(head, trackGeo(bladeGeo(0.52, 0.08, 0.034, -0.04)), fangMat, [s * 0.12, -0.08, 0.38], [Math.PI / 2 + 0.15, 0, 0]);
    }
    if (isBull) {
      for (const s of [-1, 1]) addSegmentedHorn(head, [new THREE.Vector3(s * headW * 0.48, 0.14, 0), new THREE.Vector3(s * 0.54, 0.28, 0.18), new THREE.Vector3(s * 0.48, 0.48, 0.46)], 0.064, emissiveMat, geos);
    }
    if (isBoar) {
      for (const s of [-1, 1]) addMesh(head, trackGeo(bladeGeo(0.58, 0.12, 0.04, 0.04)), fangMat, [s * 0.22, -0.08, 0.34], [0, s * 0.22, 0]);
    }
    if (isMammoth) {
      for (const s of [-1, 1]) addSegmentedHorn(head, [new THREE.Vector3(s * headW * 0.46, -0.06, 0.26), new THREE.Vector3(s * 0.5, -0.26, 0.72), new THREE.Vector3(s * 0.32, 0.18, 1.18)], 0.082, fangMat, geos);
      const tCurve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0.04, 0.34), new THREE.Vector3(0, -0.22, 0.62), new THREE.Vector3(0, -0.62, 0.74), new THREE.Vector3(0, -0.94, 0.62), new THREE.Vector3(0, -0.98, 0.8)]);
      for (let t = 0; t < 18; t++) {
        const u = t / 17;
        const pt = tCurve.getPoint(u);
        const tan = tCurve.getTangent(u);
        const r = 0.145 * (1 - u * 0.46);
        const seg = addMesh(head, trackGeo(hexArmor(r * 1.9, 0.105, r * 1.8, 0.32, 0.016)), t % 2 === 0 ? primaryMat : secondaryMat, [pt.x, pt.y, pt.z]);
        seg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tan);
      }
    }
    if (def.weapon === 'sky_horn') {
      addSegmentedHorn(head, [new THREE.Vector3(0, 0.16, 0.16), new THREE.Vector3(0, 0.46, 0.66), new THREE.Vector3(0, 0.72, 1.12)], 0.078, accentMat, geos);
      addSegmentedHorn(jaw, [new THREE.Vector3(0, -0.04, 0.24), new THREE.Vector3(0, -0.1, 0.66), new THREE.Vector3(0, 0.14, 0.9)], 0.056, secondaryMat, geos);
    }
    if (def.extraFlags?.hasAntlers) {
      for (const s of [-1, 1]) {
        addSegmentedHorn(head, [new THREE.Vector3(s * headW * 0.36, headH * 0.46, -0.04), new THREE.Vector3(s * 0.42, 0.66, 0.04), new THREE.Vector3(s * 0.68, 1.04, -0.04)], 0.04, emissiveMat, geos);
        addSegmentedHorn(head, [new THREE.Vector3(s * 0.34, 0.56, 0.02), new THREE.Vector3(s * 0.62, 0.7, 0.34)], 0.028, lightTrimMat, geos);
      }
    }
    muzzleZ = 0.18 + snoutL + 0.12;
  }

  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.set(0, 0, muzzleZ);
  head.add(muzzlePoint);

  // =========================================================================
  // 3. SPECIES-AUTHENTIC SEGMENTED ANGULAR TAILS
  // =========================================================================
  const isTailless = isGorilla || isSpider || isFrog || isCobra || isAvian;
  const isStub = isTurtle || isBear || hs === 'stag';
  const isShortTuft = isBoar || isHippo || isRhino;
  const isWhipCat = isBigCat;
  const isMedPred = isCanine;
  const isBalance = isRex || isRaptor || isCroc || isKomodo || isKangaroo;

  const buildTail = (angleY = 0, scaleMul = 1.0, archUp = false): THREE.Group[] => {
    const segs: THREE.Group[] = [];
    const segCount = isStub ? 2 : isShortTuft ? 3 : isMammoth ? 4 : isShark ? 5 : isMedPred ? 5 : isWhipCat ? 7 : isBalance || isScorpion ? 8 : 5;
    const effLen = isStub ? 0.28 : isShortTuft ? 0.48 : isMammoth ? 0.64 : isMedPred ? p.tailLength * 0.74 : p.tailLength;
    const segLen = (effLen / segCount) * scaleMul;
    let parent: THREE.Object3D = torso;

    for (let i = 0; i < segCount; i++) {
      const t = i / Math.max(1, segCount - 1);
      const g = new THREE.Group();
      if (i === 0) {
        g.position.set(tailAttach[0] + Math.sin(angleY) * 0.12, tailAttach[1], tailAttach[2]);
        g.rotation.y = angleY;
        g.rotation.x = archUp ? 0.56 : isShark || isCroc ? 0 : isBalance ? -0.04 : isWhipCat ? 0.36 : -0.22;
        addJointDisc(g, [0, 0, 0.02], 0.075, 0.14, 'x', frameMat, brassMat, geos);
      } else {
        g.position.set(0, 0, -segLen * 0.96);
        g.rotation.x = archUp ? 0.38 : isShark || isCroc || isBalance ? 0 : isWhipCat ? (t < 0.5 ? 0.08 : -0.14) : 0.02;
      }
      const wBase = isWhipCat ? 0.18 : isShortTuft || isMammoth ? 0.14 : isBalance ? 0.38 : 0.26;
      const w = Math.max(0.055, bw * wBase * (1 - t * 0.58) * scaleMul);
      const hSeg = Math.max(0.048, w * THREE.MathUtils.lerp(0.92, 0.62, t));
      // True tapered hexagonal tail segment that progressively narrows AND flattens along -Z!
      addMesh(
        g,
        trackGeo(taperHexTail(w, hSeg, segLen * 1.06, isBalance || isWhipCat ? 0.72 : 0.68, 0.024)),
        i % 2 === 0 ? primaryMat : lightTrimMat,
        [0, 0, -segLen * 0.48],
      );
      // Exposed dark inner mechanical knuckle joint drum + tiny side rivet pin between tapered tail segments
      addMesh(g, trackGeo(hexArmor(w * 0.74, hSeg * 0.72, 0.06, 0.28, 0.012)), frameMat, [0, 0, -segLen * 0.02], undefined, true);
      if (isBalance || isScorpion) {
        const pin = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(hSeg * 0.2, hSeg * 0.2, w * 1.12, 6)), brassMat);
        pin.rotation.z = Math.PI / 2;
        pin.position.set(0, 0, -segLen * 0.04);
        g.add(pin);
        // Heavy ventral keel armor plate underneath each dino/balance vertebra (Ref: Rex blueprint!)
        addMesh(g, trackGeo(taperVBlock(w * 0.62, w * 0.38, hSeg * 0.34, segLen * 0.68, 0.012)), secondaryMat, [0, -hSeg * 0.48, -segLen * 0.46], [-0.08, 0, 0], true);
      }
      // Repeating crisp dorsal fin/spine spurs along EVERY vertebra (Ref: Wild Liger & Rex tails!)
      if (!isStub && i < segCount - 1) {
        addMesh(
          g,
          trackGeo(bladeGeo(segLen * (isBalance || isScorpion ? 0.96 : 0.72), Math.max(0.048, w * (isBalance || isScorpion ? 0.56 : 0.38)), 0.032, 0.045)),
          i % 2 === 0 ? accentMat : primaryMat,
          [0, hSeg * 0.46, -segLen * 0.24],
          [isBalance || isScorpion ? 0.3 : 0.22, Math.PI, 0],
        );
      }
      if (i === segCount - 1) {
        if (isShark) {
          addMesh(g, trackGeo(sidePoly([[0.02, 0.08], [-0.46, 0.68], [-0.24, 0.18], [-0.14, 0], [-0.36, -0.44], [0.02, -0.1]], 0.06, 0.01)), primaryMat, [0, 0, -segLen]);
        } else if (def.weapon === 'laser_stinger') {
          addMesh(g, trackGeo(bladeGeo(0.74, 0.22, 0.06, 0.18)), emissiveMat, [0, 0.04, -segLen * 0.7], [Math.PI, 0, 0]);
        } else if (def.weapon === 'plasma_tails') {
          addMesh(g, trackGeo(bladeGeo(0.46, 0.2, 0.042, 0.08)), emissiveMat, [0, 0, -segLen * 0.82], [0.16, Math.PI, 0]);
        } else if (isWhipCat || isMedPred) {
          // Dramatic curved wide-bevel scimitar tail blade tip (Ref: Wild Liger + Brave Jaguar!)
          addMesh(g, trackGeo(sidePoly([[0.06, 0.06], [-0.14, 0.08], [-0.52, 0.22], [-0.38, 0.02], [-0.18, -0.08], [0.06, -0.05]], 0.046, 0.012)), emissiveMat, [0, 0.02, -segLen * 0.8]);
          addMesh(g, trackGeo(bladeGeo(0.28, 0.09, 0.056, 0.04)), accentMat, [0, 0.01, -segLen * 0.64], [0.14, Math.PI, 0]);
        } else if (isBalance) {
          // Armored tri-fin terminal thruster tip (Ref: Rex blueprint tail!)
          for (const s of [-1, 1] as const) {
            addMesh(g, trackGeo(bladeGeo(0.42, 0.1, 0.036, 0.06)), accentMat, [s * w * 0.42, 0.0, -segLen * 0.78], [0.12, Math.PI - s * 0.34, 0]);
          }
          addMesh(g, trackGeo(bladeGeo(0.48, 0.16, 0.042, 0.1)), primaryMat, [0, 0.04, -segLen * 0.82], [0.22, Math.PI, 0]);
        }
      }
      parent.add(g);
      segs.push(g);
      parent = g;
    }
    return segs;
  };

  if (!skipGenericTail && !isTailless) {
    tailSegments = buildTail(0, 1.0, def.weapon === 'laser_stinger');
    if (def.extraFlags?.hasTails3) {
      extraTails.push(buildTail(-0.62, 0.92, true));
      extraTails.push(buildTail(0.62, 0.92, true));
    }
  }

  // =========================================================================
  // 4. HINGED ANGULAR MECHANICAL WINGS (Avian & Mantis)
  // =========================================================================
  if (def.extraFlags?.hasWings) {
    const buildWing = (side: -1 | 1) => {
      const w = new THREE.Group();
      w.position.set(side * (frontX + 0.12), bh * 0.34, 0.04);
      addJointDisc(w, [0, 0, 0], 0.12, 0.1, 'z', frameMat, brassMat, geos);
      addMesh(w, trackGeo(trapBlock(1.48, 0.1, 0.22, 0.82, 0.01)), primaryMat, [side * 0.72, 0.1, 0], [0, 0, side * 0.14]);
      for (let i = 0; i < 6; i++) {
        const len = 1.24 - i * 0.09;
        addMesh(w, trackGeo(bladeGeo(len, 0.22, 0.032, 0.03)), i === 5 ? emissiveMat : i % 2 === 0 ? primaryMat : lightTrimMat, [side * (0.2 + i * 0.23), 0.06 + i * 0.02, -0.14 - i * 0.04], [0.06, Math.PI + side * (0.2 + i * 0.08), 0]);
      }
      torso.add(w);
      return w;
    };
    wingL = buildWing(-1);
    wingR = buildWing(1);
  }

  const smokePoint = new THREE.Object3D();
  smokePoint.position.set(0, bh * 0.44, -0.16);
  torso.add(smokePoint);

  // =========================================================================
  // 5. AUTO-GROUNDING VIA THREE.Box3, LIGHTWEIGHT ANCHORS & PUSHBOX RADIUS
  // =========================================================================
  root.updateMatrixWorld(true);
  const footBox = new THREE.Box3();
  const tempBox = new THREE.Box3();
  const anchorCenter = new THREE.Vector3();
  const groundedParts: THREE.Object3D[] = [];
  const makeGroundAnchor = (obj: THREE.Object3D, box: THREE.Box3) => {
    box.getCenter(anchorCenter);
    anchorCenter.y = box.min.y;
    const anchor = new THREE.Object3D();
    obj.worldToLocal(anchorCenter);
    anchor.position.copy(anchorCenter);
    obj.add(anchor);
    groundedParts.push(anchor);
  };

  footBox.makeEmpty();
  if (isCobra) {
    footBox.setFromObject(torso);
    if (!footBox.isEmpty()) makeGroundAnchor(torso, footBox);
  } else {
    tempBox.setFromObject(legL.foot);
    if (!tempBox.isEmpty()) {
      footBox.union(tempBox);
      makeGroundAnchor(legL.foot, tempBox);
    }
    tempBox.setFromObject(legR.foot);
    if (!tempBox.isEmpty()) {
      footBox.union(tempBox);
      makeGroundAnchor(legR.foot, tempBox);
    }
    if (isQuad || isShark || isFrog || isBeetle || isCroc || isGorilla) {
      tempBox.setFromObject(armL.foot);
      if (!tempBox.isEmpty()) {
        footBox.union(tempBox);
        makeGroundAnchor(armL.foot, tempBox);
      }
      tempBox.setFromObject(armR.foot);
      if (!tempBox.isEmpty()) {
        footBox.union(tempBox);
        makeGroundAnchor(armR.foot, tempBox);
      }
    }
    for (const part of extraGroundedParts) {
      tempBox.setFromObject(part);
      if (!tempBox.isEmpty()) {
        footBox.union(tempBox);
        const owner = part.parent ?? torso;
        makeGroundAnchor(owner, tempBox);
      }
    }
  }

  const minFootWorldY = Number.isFinite(footBox.min.y) ? footBox.min.y : 0;
  const baseBodyY = bodyPivot.position.y - minFootWorldY / Math.max(0.01, p.scale);
  bodyPivot.position.y = baseBodyY;
  root.updateMatrixWorld(true);

  const fullBox = new THREE.Box3().setFromObject(root);
  const height = Math.max(1.2, fullBox.max.y - fullBox.min.y);
  const rawBodyRadius =
    Math.max(bw * 0.92, bl * 0.68, p.headScale * 0.8, (frontX + 0.36) * 1.12) * p.scale +
    (isHeavy ? 0.34 : isCroc ? 0.3 : isTank ? 0.28 : 0.18);
  const bodyRadius = THREE.MathUtils.clamp(rawBodyRadius, 1.45, 3.2);

  // =========================================================================
  // 6. MERGE STATIC SUB-MESHES & EDGES PER ANIMATED BONE (10x DRAW CALL DROP!)
  // =========================================================================
  const allBones: THREE.Object3D[] = [
    torso,
    neck,
    head,
    jaw,
    armL.upper,
    armL.lower,
    armL.foot,
    armR.upper,
    armR.lower,
    armR.foot,
    legL.upper,
    legL.lower,
    legL.foot,
    legR.upper,
    legR.lower,
    legR.foot,
    ...(wingL ? [wingL] : []),
    ...(wingR ? [wingR] : []),
    ...tailSegments,
    ...extraTails.flat(),
  ];
  const stopSet = new Set<THREE.Object3D>([
    ...allBones,
    ...spinners,
    coreMesh,
    muzzlePoint,
    smokePoint,
    ...groundedParts,
  ]);
  const oldGeos = geos.slice();
  geos.length = 0;
  for (const bone of allBones) {
    mergeBoneByMaterial(bone, stopSet, castShadow, shadowSkipMats, edgeLineMat, trackGeo);
  }
  // Keep any surviving unmerged geometries (e.g. coreMesh, spinners, glass canopy) and dispose unused intermediates
  const liveGeos = new Set<THREE.BufferGeometry>();
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments) {
      liveGeos.add(obj.geometry);
    }
  });
  for (const g of oldGeos) {
    if (liveGeos.has(g)) geos.push(g);
    else g.dispose();
  }

  return {
    def,
    root,
    bodyPivot,
    torso,
    neck,
    head,
    jaw,
    armL,
    armR,
    legL,
    legR,
    tailSegments,
    extraTails,
    wingL,
    wingR,
    spinnerMeshes: spinners,
    coreMesh,
    emissiveMat,
    primaryMat,
    muzzlePoint,
    smokePoint,
    baseBodyY,
    height,
    bodyRadius,
    groundedParts,
    disposables: { geometries: geos, materials: mats },
  };
}

export function disposeMechaRig(rig: MechaRig) {
  rig.disposables.geometries.forEach((g) => g.dispose());
  rig.disposables.materials.forEach((m) => m.dispose());
}
