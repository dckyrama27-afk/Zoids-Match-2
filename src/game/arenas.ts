import * as THREE from 'three';
import { buildNpcCrew, NpcSpawnSlot } from './npcCrew';
import { ARENAS_BY_ID } from './roster';
import { createSkyGradientTexture, getArenaFloorTextures } from './textures';
import { ArenaId } from './types';

export interface ArenaBuild {
  group: THREE.Group;
  ambientParticles: THREE.Points | null;
  particleVelocities: Float32Array | null;
  particleBounds: number;
  particleDriftY: number;
  skyMesh: THREE.Mesh;
  keyLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  rimLight: THREE.DirectionalLight;
  animatedProps: { obj: THREE.Object3D; speed: number; baseY: number }[];
  update: (elapsed: number, dt: number) => void;
  dispose: () => void;
}

interface OrbitActor {
  obj: THREE.Object3D;
  radius: number;
  height: number;
  speed: number;
  angle: number;
  bobAmp: number;
  bobFreq: number;
  faceTangent: boolean;
  flapL?: THREE.Object3D;
  flapR?: THREE.Object3D;
}

interface SwayActor {
  obj: THREE.Object3D;
  speed: number;
  amp: number;
  phase: number;
  baseRotX: number;
  baseRotZ: number;
}

interface SpinActor {
  obj: THREE.Object3D;
  axis: 'x' | 'y' | 'z';
  speed: number;
}

export function buildArena(
  arenaId: ArenaId,
  maxAniso: number,
  isSoftwareGl: boolean,
): ArenaBuild {
  const def = ARENAS_BY_ID[arenaId];
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];
  const animatedProps: { obj: THREE.Object3D; speed: number; baseY: number }[] = [];
  const orbitActors: OrbitActor[] = [];
  const swayActors: SwayActor[] = [];
  const spinActors: SpinActor[] = [];
  const waterMats: THREE.MeshStandardMaterial[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };

  // Sky dome gradient
  const sunTint =
    arenaId === 'desert_canyon'
      ? '#fb923c'
      : arenaId === 'volcanic_forge'
      ? '#dc2626'
      : arenaId === 'sky_carrier'
      ? '#f0f9ff'
      : undefined;
  const skyTex = createSkyGradientTexture(def.skyTop, def.skyBottom, sunTint);
  texs.push(skyTex);
  const skyGeo = trackGeo(new THREE.SphereGeometry(125, 24, 16));
  const skyMat = trackMat(new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false }));
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  group.add(skyMesh);

  // Main Arena Combat Platform (rounded disc so camera has wide vistas beyond)
  const floorTex = getArenaFloorTextures(arenaId, maxAniso);
  const floorGeo = trackGeo(new THREE.CylinderGeometry(def.ringRadius + 1.2, def.ringRadius + 1.8, 1.0, 48));
  const floorMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: floorTex.map,
      bumpMap: floorTex.bumpMap,
      bumpScale: 0.06,
      roughnessMap: floorTex.roughnessMap,
      roughness: arenaId === 'arctic_glacier' ? 0.36 : 0.78,
      metalness: arenaId === 'neon_scrapyard' || arenaId === 'volcanic_forge' || arenaId === 'sky_carrier' ? 0.48 : 0.14,
    }),
  );
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.position.y = -0.5;
  floorMesh.receiveShadow = true;
  group.add(floorMesh);

  // Subtle rim ring barrier marking combat perimeter
  const rimGeo = trackGeo(new THREE.TorusGeometry(def.ringRadius + 0.55, 0.18, 10, 64));
  rimGeo.rotateX(Math.PI / 2);
  const rimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: def.themeColor,
      emissive: def.themeColor,
      emissiveIntensity: arenaId === 'neon_scrapyard' || arenaId === 'volcanic_forge' ? 1.8 : 0.45,
      roughness: 0.32,
      metalness: 0.72,
    }),
  );
  const rim = new THREE.Mesh(rimGeo, rimMat);
  rim.position.y = 0.04;
  group.add(rim);

  // Grounded NPC Observation Apron / Perimeter Walkway (flush so human NPCs never float!)
  const apronInner = def.ringRadius + 1.1;
  const apronOuter = def.ringRadius + 3.4;
  const apronY = -0.05;
  const apronColor =
    arenaId === 'neon_scrapyard'
      ? '#1e293b'
      : arenaId === 'desert_canyon'
      ? '#8b5a34'
      : arenaId === 'arctic_glacier'
      ? '#cbd5e1'
      : arenaId === 'sunken_ruin'
      ? '#4b5748'
      : arenaId === 'volcanic_forge'
      ? '#27201f'
      : '#334155';
  const apronGeo = trackGeo(new THREE.RingGeometry(apronInner, apronOuter, 48));
  apronGeo.rotateX(-Math.PI / 2);
  const apronMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: apronColor,
      roughness: arenaId === 'arctic_glacier' ? 0.55 : 0.82,
      metalness: arenaId === 'neon_scrapyard' || arenaId === 'volcanic_forge' || arenaId === 'sky_carrier' ? 0.55 : 0.08,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
  );
  const apronRing = new THREE.Mesh(apronGeo, apronMat);
  apronRing.position.y = apronY;
  apronRing.receiveShadow = true;
  group.add(apronRing);

  // Solid apron lip beneath walkway so it reads as a thick raised deck / stone terrace
  const apronLipGeo = trackGeo(new THREE.CylinderGeometry(apronOuter, apronOuter + 0.55, 1.0, 48));
  const apronLip = new THREE.Mesh(apronLipGeo, apronMat);
  apronLip.position.y = apronY - 0.52;
  group.add(apronLip);

  // Outer Horizon Terrain (so nothing floats in an empty void)
  const outerGeo = trackGeo(new THREE.CircleGeometry(115, 48));
  outerGeo.rotateX(-Math.PI / 2);
  const outerColor =
    arenaId === 'volcanic_forge'
      ? '#431407'
      : arenaId === 'desert_canyon'
      ? '#9a5b32'
      : arenaId === 'arctic_glacier'
      ? '#b3d4e8'
      : arenaId === 'sunken_ruin'
      ? '#274030'
      : arenaId === 'sky_carrier'
      ? '#cbd5e1'
      : '#0f172a';
  const outerMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: outerColor,
      emissive: arenaId === 'volcanic_forge' ? '#dc2626' : '#000000',
      emissiveIntensity: arenaId === 'volcanic_forge' ? 1.1 : 0,
      roughness: arenaId === 'sky_carrier' ? 0.95 : 0.85,
      metalness: 0.06,
    }),
  );
  const outerPlane = new THREE.Mesh(outerGeo, outerMat);
  outerPlane.position.y = arenaId === 'sky_carrier' ? -12 : arenaId === 'volcanic_forge' ? -2.8 : -1.05;
  group.add(outerPlane);

  // Balanced 3-point warm/cool lighting rig
  let keyColor = '#fff4e0';
  let keyIntensity = 2.4;
  let hemiSky = '#93c5fd';
  let hemiGround = '#1e293b';
  let hemiIntensity = 0.9;
  let rimColor = '#38bdf8';
  let rimIntensity = 1.6;

  if (arenaId === 'neon_scrapyard') {
    keyColor = '#dbeafe';
    keyIntensity = 2.05;
    hemiSky = '#38bdf8';
    hemiGround = '#3f220e';
    hemiIntensity = 0.82;
    rimColor = '#f59e0b';
    rimIntensity = 2.0;
  } else if (arenaId === 'desert_canyon') {
    keyColor = '#ffcf96';
    keyIntensity = 2.75;
    hemiSky = '#fcd34d';
    hemiGround = '#5c2d16';
    hemiIntensity = 0.98;
    rimColor = '#f97316';
    rimIntensity = 1.5;
  } else if (arenaId === 'arctic_glacier') {
    keyColor = '#f8fafc';
    keyIntensity = 2.55;
    hemiSky = '#bae6fd';
    hemiGround = '#38607e';
    hemiIntensity = 1.15;
    rimColor = '#38bdf8';
    rimIntensity = 1.4;
  } else if (arenaId === 'sunken_ruin') {
    keyColor = '#fef3c7';
    keyIntensity = 2.25;
    hemiSky = '#86efac';
    hemiGround = '#1f2e26';
    hemiIntensity = 1.05;
    rimColor = '#34d399';
    rimIntensity = 1.3;
  } else if (arenaId === 'volcanic_forge') {
    keyColor = '#fed7aa';
    keyIntensity = 2.15;
    hemiSky = '#7c2d12';
    hemiGround = '#ea580c';
    hemiIntensity = 0.88;
    rimColor = '#ef4444';
    rimIntensity = 2.2;
  } else {
    keyColor = '#fffdf0';
    keyIntensity = 2.85;
    hemiSky = '#bae6fd';
    hemiGround = '#64748b';
    hemiIntensity = 1.22;
    rimColor = '#38bdf8';
    rimIntensity = 1.25;
  }

  const keyLight = new THREE.DirectionalLight(keyColor, keyIntensity);
  keyLight.position.set(10, 18, 12);
  keyLight.castShadow = !isSoftwareGl;
  keyLight.shadow.mapSize.set(1024, 1024);
  const d = 14;
  keyLight.shadow.camera.left = -d;
  keyLight.shadow.camera.right = d;
  keyLight.shadow.camera.top = d;
  keyLight.shadow.camera.bottom = -d;
  keyLight.shadow.camera.near = 2;
  keyLight.shadow.camera.far = 48;
  keyLight.shadow.bias = -0.0005;
  keyLight.shadow.normalBias = 0.02;
  group.add(keyLight);

  const hemiLight = new THREE.HemisphereLight(hemiSky, hemiGround, hemiIntensity * 0.96);
  group.add(hemiLight);

  // Strong crisp backlit rim lights to carve heavy armor silhouettes & bevel edges!
  const rimLight = new THREE.DirectionalLight(rimColor, rimIntensity * 1.95);
  rimLight.position.set(-14, 11, -13);
  group.add(rimLight);

  const rimLightRight = new THREE.DirectionalLight(keyColor, arenaId === 'neon_scrapyard' ? 1.55 : 1.25);
  rimLightRight.position.set(14, 9, -12);
  group.add(rimLightRight);

  // Reusable helpers for living biome actors (birds, drones, guardrails, trees)
  const addSafetyRailing = (radius: number, postColor: string, railGlowColor?: string) => {
    const postMat = trackMat(new THREE.MeshStandardMaterial({ color: postColor, roughness: 0.45, metalness: 0.72 }));
    const railMat = railGlowColor
      ? trackMat(new THREE.MeshStandardMaterial({ color: railGlowColor, emissive: railGlowColor, emissiveIntensity: 0.7, roughness: 0.3, metalness: 0.6 }))
      : postMat;
    const postCount = 32;
    // Real ~1.2m safety rail scaled to 20m Rex-Omega (~0.26 units tall!)
    const postGeo = trackGeo(new THREE.CylinderGeometry(0.018, 0.022, 0.28, 6));
    const railGeo = trackGeo(new THREE.TorusGeometry(radius, 0.015, 6, 64));
    railGeo.rotateX(Math.PI / 2);
    const inst = new THREE.InstancedMesh(postGeo, postMat, postCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < postCount; i++) {
      const ang = (i / postCount) * Math.PI * 2;
      const z = Math.sin(ang);
      if (z > 0.82) {
        dummy.scale.set(0.001, 0.001, 0.001);
      } else {
        dummy.position.set(Math.cos(ang) * radius, apronY + 0.14, Math.sin(ang) * radius);
        dummy.scale.set(1, 1, 1);
      }
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.computeBoundingSphere();
    group.add(inst);
    const topRail = new THREE.Mesh(railGeo, railMat);
    topRail.position.y = apronY + 0.26;
    group.add(topRail);
  };

  const addFlyingBird = (colorHex: string, radius: number, height: number, speed: number, angle: number, wingSpan = 0.28) => {
    const bird = new THREE.Group();
    const bMat = trackMat(new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.75, metalness: 0.05 }));
    const body = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.09 * wingSpan, 0.45 * wingSpan, 6)), bMat);
    body.rotation.x = Math.PI / 2;
    bird.add(body);
    const wingGeo = trackGeo(new THREE.BoxGeometry(0.75 * wingSpan, 0.028, 0.22 * wingSpan));
    const wL = new THREE.Group();
    const wLMesh = new THREE.Mesh(wingGeo, bMat);
    wLMesh.position.x = -0.36 * wingSpan;
    wL.add(wLMesh);
    const wR = new THREE.Group();
    const wRMesh = new THREE.Mesh(wingGeo, bMat);
    wRMesh.position.x = 0.36 * wingSpan;
    wR.add(wRMesh);
    bird.add(wL, wR);
    group.add(bird);
    orbitActors.push({
      obj: bird,
      radius,
      height,
      speed,
      angle,
      bobAmp: 0.28,
      bobFreq: 1.9,
      faceTangent: true,
      flapL: wL,
      flapR: wR,
    });
  };

  const addHoverDrone = (bodyColor: string, glowColor: string, radius: number, height: number, speed: number, angle: number) => {
    const drone = new THREE.Group();
    drone.scale.setScalar(0.32); // Compact ~2m tactical camera drone vs 20m T-Rex!
    const hullMat = trackMat(new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.38, metalness: 0.76 }));
    const glowMat = trackMat(new THREE.MeshStandardMaterial({ color: glowColor, emissive: glowColor, emissiveIntensity: 3.0 }));
    const core = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.45, 0.35, 0.28, 8)), hullMat);
    drone.add(core);
    const eye = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.18, 8, 6)), glowMat);
    eye.position.set(0, -0.02, 0.38);
    drone.add(eye);
    const ring = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.68, 0.06, 6, 16)), hullMat);
    ring.rotation.x = Math.PI / 2;
    drone.add(ring);
    const lightRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.42, 0.035, 6, 14)), glowMat);
    lightRing.position.y = -0.14;
    lightRing.rotation.x = Math.PI / 2;
    drone.add(lightRing);
    group.add(drone);
    orbitActors.push({
      obj: drone,
      radius,
      height,
      speed,
      angle,
      bobAmp: 0.24,
      bobFreq: 2.6,
      faceTangent: true,
    });
  };

  // =========================================================================
  // BIOME-SPECIFIC LIVING ARCHITECTURE, FLORA, FAUNA & MOVING PROPS
  // =========================================================================
  if (arenaId === 'neon_scrapyard') {
    addSafetyRailing(def.ringRadius + 1.15, '#334155', '#22d3ee');
    const towerMat = trackMat(new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.58, metalness: 0.72 }));
    const containerColors = ['#0284c7', '#d97706', '#dc2626', '#0f766e', '#334155'];
    // Real shipping container (2.6m tall x 6.5m long) ≈ 0.52 x 1.25 units!
    const cGeo = trackGeo(new THREE.BoxGeometry(1.25, 0.52, 0.48));
    for (let i = 0; i < 18; i++) {
      const ang = -Math.PI * 0.95 + (i / 17) * Math.PI * 1.9;
      if (Math.sin(ang) > 0.48) continue;
      const rad = def.ringRadius + 4.4 + (i % 3) * 1.6;
      const cMat = trackMat(new THREE.MeshStandardMaterial({ color: containerColors[i % containerColors.length], roughness: 0.65, metalness: 0.45 }));
      const box = new THREE.Mesh(cGeo, cMat);
      box.position.set(Math.cos(ang) * rad, -0.78, Math.sin(ang) * rad);
      box.rotation.y = -ang + Math.PI / 2;
      group.add(box);
      if (i % 2 === 0) {
        const box2 = new THREE.Mesh(cGeo, trackMat(new THREE.MeshStandardMaterial({ color: containerColors[(i + 2) % containerColors.length], roughness: 0.65, metalness: 0.45 })));
        box2.position.set(Math.cos(ang) * rad, -0.25, Math.sin(ang) * rad);
        box2.rotation.y = -ang + Math.PI / 2 + 0.06;
        group.add(box2);
      }
      if (i % 4 === 0) {
        const box3 = new THREE.Mesh(cGeo, trackMat(new THREE.MeshStandardMaterial({ color: containerColors[(i + 3) % containerColors.length], roughness: 0.65, metalness: 0.45 })));
        box3.position.set(Math.cos(ang) * rad, 0.28, Math.sin(ang) * rad);
        box3.rotation.y = -ang + Math.PI / 2 - 0.04;
        group.add(box3);
      }
    }
    // Distant skyline industrial towers & compact floodlight masts
    const towerGeo = trackGeo(new THREE.BoxGeometry(1.4, 7.2, 1.4));
    const lampMat = trackMat(new THREE.MeshStandardMaterial({ color: '#22d3ee', emissive: '#22d3ee', emissiveIntensity: 3.2 }));
    const amberMat = trackMat(new THREE.MeshStandardMaterial({ color: '#f59e0b', emissive: '#f59e0b', emissiveIntensity: 2.8 }));
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2 + 0.22;
      if (Math.sin(ang) > 0.42) continue;
      const rad = def.ringRadius + 11 + (i % 3) * 3.5;
      const t = new THREE.Mesh(towerGeo, towerMat);
      const h = 0.55 + (i % 3) * 0.35;
      t.position.set(Math.cos(ang) * rad, 3.0 * h - 1.0, Math.sin(ang) * rad);
      t.scale.set(1 + (i % 2) * 0.35, h, 1);
      group.add(t);
      const neonBand = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.48, 0.14, 1.48)), i % 2 === 0 ? lampMat : amberMat);
      neonBand.position.set(Math.cos(ang) * rad, 4.6 * h - 1.0, Math.sin(ang) * rad);
      group.add(neonBand);
    }
    const floodWhiteMat = trackMat(new THREE.MeshStandardMaterial({ color: '#f8fafc', emissive: '#e0f2fe', emissiveIntensity: 4.0 }));
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      if (Math.sin(ang) > 0.6) continue;
      const px = Math.cos(ang) * (def.ringRadius + 3.15);
      const pz = Math.sin(ang) * (def.ringRadius + 3.15);
      const pole = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.05, 0.08, 2.8, 6)), towerMat);
      pole.position.set(px, apronY + 1.4, pz);
      group.add(pole);
      const bank = new THREE.Group();
      bank.position.set(px * 0.98, apronY + 2.75, pz * 0.98);
      bank.lookAt(0, 1.2, 0);
      const housing = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.62, 0.24, 0.14)), towerMat);
      bank.add(housing);
      for (let b = -1; b <= 1; b++) {
        const bulb = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.15, 0.13, 0.04)), i % 2 === 0 ? floodWhiteMat : amberMat);
        bulb.position.set(b * 0.18, 0, 0.07);
        bank.add(bulb);
      }
      group.add(bank);
    }
    // Sweeping overhead gantry crane scaled down
    const crane = new THREE.Group();
    crane.position.set(0, 5.8, -13);
    const arm = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(9.5, 0.28, 0.36)), towerMat);
    arm.position.set(3.2, 0, 0);
    const beacon = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.14, 8, 6)), amberMat);
    beacon.position.set(7.6, 0.22, 0);
    crane.add(arm, beacon);
    group.add(crane);
    spinActors.push({ obj: crane, axis: 'y', speed: 0.14 });
    // Orbiting tactical camera drones
    addHoverDrone('#334155', '#22d3ee', def.ringRadius + 2.0, 2.8, 0.38, 0);
    addHoverDrone('#1e293b', '#f59e0b', def.ringRadius + 2.8, 3.6, -0.28, 2.2);
    addHoverDrone('#334155', '#38bdf8', def.ringRadius + 3.6, 2.4, 0.44, 4.3);
  } else if (arenaId === 'desert_canyon') {
    // Natural red sandstone canyon mesas framed far back so 20m T-Rex looks monumental!
    const rockGeo = trackGeo(new THREE.DodecahedronGeometry(2.6, 0));
    const rockMat = trackMat(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.92, metalness: 0.04, flatShading: true }));
    const inst = new THREE.InstancedMesh(rockGeo, rockMat, 24);
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    for (let i = 0; i < 24; i++) {
      const ang = (i / 24) * Math.PI * 2;
      const isFront = Math.sin(ang) > 0.52;
      const rad = def.ringRadius + (isFront ? 20 : 9.5) + (i % 3) * 5;
      const h = (isFront ? 0.5 : 1.15) + (i % 4) * 0.7;
      dummy.position.set(Math.cos(ang) * rad, h * 1.1 - 1.5, Math.sin(ang) * rad);
      dummy.rotation.set(i * 0.2, ang, i * 0.15);
      dummy.scale.set(1.25 + (i % 2) * 0.65, h * 1.15, 1.0 + (i % 3) * 0.4);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      color.setHSL(0.055 + (i % 3) * 0.012, 0.52, 0.42 + (i % 4) * 0.04);
      inst.setColorAt(i, color);
    }
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.computeBoundingSphere();
    group.add(inst);
    // Shimmering Desert Oasis Pools flanking the ring
    const waterMat = trackMat(new THREE.MeshStandardMaterial({ color: '#0ea5e9', emissive: '#0284c7', emissiveIntensity: 0.25, roughness: 0.12, metalness: 0.28 }));
    waterMats.push(waterMat);
    for (const sx of [-1, 1]) {
      const pool = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(2.6, 24)), waterMat);
      pool.rotation.x = -Math.PI / 2;
      pool.position.set(sx * (def.ringRadius + 5.8), -0.96, -2.5);
      pool.scale.set(1.3, 0.8, 1);
      group.add(pool);
      const bank = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(2.6, 0.24, 6, 20)), trackMat(new THREE.MeshStandardMaterial({ color: '#a16207', roughness: 0.96 })));
      bank.rotation.x = Math.PI / 2;
      bank.position.set(sx * (def.ringRadius + 5.8), -0.96, -2.5);
      bank.scale.set(1.3, 0.8, 1);
      group.add(bank);
    }
    // Real ~8-10m Oasis Palm Trees (≈ 1.6 units tall vs 3.6-unit 20m T-Rex!)
    const trunkMat = trackMat(new THREE.MeshStandardMaterial({ color: '#78350f', roughness: 0.94 }));
    const leafMat = trackMat(new THREE.MeshStandardMaterial({ color: '#4d7c0f', roughness: 0.84, flatShading: true }));
    const tentMat = trackMat(new THREE.MeshStandardMaterial({ color: '#f59e0b', roughness: 0.9 }));
    for (let i = 0; i < 12; i++) {
      const side = i < 6 ? -1 : 1;
      const idx = i % 6;
      const palm = new THREE.Group();
      const px = side * (def.ringRadius + 4.4 + (idx % 3) * 1.8);
      const pz = -0.8 - idx * 1.9;
      palm.position.set(px, -0.95, pz);
      const pSc = 0.85 + (i % 3) * 0.16;
      palm.scale.setScalar(pSc);
      const trunk = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.06, 0.1, 1.65, 6)), trunkMat);
      trunk.position.y = 0.82;
      trunk.rotation.z = side * -0.14;
      palm.add(trunk);
      const crown = new THREE.Group();
      crown.position.set(side * 0.12, 1.62, 0);
      for (let f = 0; f < 5; f++) {
        const frond = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.11, 0.82, 4)), leafMat);
        frond.rotation.z = Math.PI * 0.38;
        frond.rotation.y = (f / 5) * Math.PI * 2;
        frond.position.set(Math.cos((f / 5) * Math.PI * 2) * 0.25, -0.06, Math.sin((f / 5) * Math.PI * 2) * 0.25);
        crown.add(frond);
      }
      palm.add(crown);
      group.add(palm);
      swayActors.push({ obj: crown, speed: 1.6 + idx * 0.18, amp: 0.08, phase: i * 0.9, baseRotX: 0, baseRotZ: 0 });
    }
    // Real ~3.5m nomad outpost tents (≈ 0.65 units tall!)
    for (let i = 0; i < 4; i++) {
      const sx = i < 2 ? -1 : 1;
      const tent = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.75, 0.68, 4)), tentMat);
      tent.position.set(sx * (def.ringRadius + 4.8 + (i % 2) * 1.4), -0.62, -6.2 - (i % 2) * 2.0);
      tent.rotation.y = Math.PI * 0.25;
      group.add(tent);
    }
    // Golden sun disc + realistic ~1.5m desert hawks!
    const sun = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(14, 32)), trackMat(new THREE.MeshBasicMaterial({ color: '#fde68a', fog: false })));
    sun.position.set(0, 18, -82);
    group.add(sun);
    addFlyingBird('#451a03', 12, 6.2, 0.36, 0.4, 0.32);
    addFlyingBird('#78350f', 16, 8.0, -0.28, 2.8, 0.36);
    addFlyingBird('#451a03', 11, 5.4, 0.42, 4.9, 0.28);
  } else if (arenaId === 'arctic_glacier') {
    const iceGeo = trackGeo(new THREE.ConeGeometry(2.4, 9.5, 5));
    const iceMat = trackMat(new THREE.MeshStandardMaterial({ color: '#e0f2fe', roughness: 0.22, metalness: 0.14, flatShading: true }));
    const glowMat = trackMat(new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#0ea5e9', emissiveIntensity: 1.4, roughness: 0.2 }));
    const inst = new THREE.InstancedMesh(iceGeo, iceMat, 22);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < 22; i++) {
      const ang = (i / 22) * Math.PI * 2;
      const isFront = Math.sin(ang) > 0.5;
      const rad = def.ringRadius + (isFront ? 19 : 9.5) + (i % 3) * 5.5;
      dummy.position.set(Math.cos(ang) * rad, isFront ? 1.0 : 2.8, Math.sin(ang) * rad);
      dummy.rotation.set((i % 2 - 0.5) * 0.22, ang, (i % 3 - 1) * 0.14);
      dummy.scale.set(0.9 + (i % 3) * 0.38, (isFront ? 0.25 : 0.65) + (i % 4) * 0.28, 0.9);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.computeBoundingSphere();
    group.add(inst);
    // Real ~7-9m arctic pine trees (≈ 1.35 units tall vs 3.6-unit 20m T-Rex!)
    const pineGeo = trackGeo(new THREE.ConeGeometry(0.42, 1.45, 6));
    const pineMat = trackMat(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9, flatShading: true }));
    const pInst = new THREE.InstancedMesh(pineGeo, pineMat, 28);
    const pColor = new THREE.Color();
    for (let i = 0; i < 28; i++) {
      const ang = -Math.PI * 0.92 + (i / 27) * Math.PI * 1.84;
      if (Math.sin(ang) > 0.44) {
        dummy.scale.setScalar(0.001);
      } else {
        const rad = def.ringRadius + 5.2 + (i % 4) * 1.8;
        const sc = 0.8 + (i % 4) * 0.16;
        dummy.position.set(Math.cos(ang) * rad, 0.65 * sc - 0.95, Math.sin(ang) * rad);
        dummy.rotation.set(0, ang, 0);
        dummy.scale.setScalar(sc);
      }
      dummy.updateMatrix();
      pInst.setMatrixAt(i, dummy.matrix);
      pColor.setHSL(0.42 + (i % 3) * 0.03, 0.45, 0.28 + (i % 4) * 0.05);
      pInst.setColorAt(i, pColor);
    }
    if (pInst.instanceColor) pInst.instanceColor.needsUpdate = true;
    pInst.computeBoundingSphere();
    group.add(pInst);
    // Compact ~5m Arctic Research Station Domes + Rotating Radar!
    const domeMat = trackMat(new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.35, metalness: 0.28 }));
    const winMat = trackMat(new THREE.MeshStandardMaterial({ color: '#fbbf24', emissive: '#f59e0b', emissiveIntensity: 1.9 }));
    for (const sx of [-1, 1]) {
      const dome = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(1.05, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55)), domeMat);
      dome.position.set(sx * (def.ringRadius + 5.8), -0.95, -5.8);
      group.add(dome);
      const win = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.78, 0.22, 0.18)), winMat);
      win.position.set(sx * (def.ringRadius + 5.8), -0.52, -4.85);
      group.add(win);
    }
    const radar = new THREE.Group();
    radar.position.set(-def.ringRadius - 5.8, 0.25, -5.8);
    const dish = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.78, 0.16, 0.06)), glowMat);
    radar.add(dish);
    group.add(radar);
    spinActors.push({ obj: radar, axis: 'y', speed: 1.4 });
    // Glowing Aurora Borealis Ribbons drifting across arctic sky!
    const auroraMat = trackMat(new THREE.MeshBasicMaterial({ color: '#34d399', transparent: true, opacity: 0.26, side: THREE.DoubleSide, fog: false }));
    for (let i = 0; i < 3; i++) {
      const ribbon = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(58, 7.5, 16, 1)), auroraMat);
      ribbon.position.set((i - 1) * 14, 24 + i * 3.5, -56 - i * 8);
      ribbon.rotation.z = (i - 1) * 0.12;
      group.add(ribbon);
      swayActors.push({ obj: ribbon, speed: 0.65 + i * 0.18, amp: 0.05, phase: i * 1.4, baseRotX: 0, baseRotZ: ribbon.rotation.z });
    }
    // Compact floating crystals + realistic Arctic Terns
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      if (Math.sin(ang) > 0.65) continue;
      const shard = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.42, 0)), glowMat);
      shard.position.set(Math.cos(ang) * (def.ringRadius + 3.2), 0.72, Math.sin(ang) * (def.ringRadius + 3.2));
      shard.scale.set(0.55, 1.8, 0.55);
      group.add(shard);
      animatedProps.push({ obj: shard, speed: 1.1 + i * 0.15, baseY: 0.72 });
    }
    addFlyingBird('#f8fafc', 13, 6.2, 0.36, 0.8, 0.28);
    addFlyingBird('#e0f2fe', 17, 7.8, -0.3, 3.2, 0.32);
  } else if (arenaId === 'sunken_ruin') {
    const colGeo = trackGeo(new THREE.BoxGeometry(0.58, 3.2, 0.58));
    const colMat = trackMat(new THREE.MeshStandardMaterial({ color: '#636e63', roughness: 0.9, metalness: 0.05 }));
    const mossMat = trackMat(new THREE.MeshStandardMaterial({ color: '#3f6212', roughness: 0.95, metalness: 0.0 }));
    const waterMat = trackMat(new THREE.MeshStandardMaterial({ color: '#0f766e', emissive: '#065f46', emissiveIntensity: 0.28, roughness: 0.15, metalness: 0.22 }));
    waterMats.push(waterMat);
    const moat = new THREE.Mesh(trackGeo(new THREE.RingGeometry(apronOuter + 0.05, apronOuter + 6.5, 40)), waterMat);
    moat.rotation.x = -Math.PI / 2;
    moat.position.y = -0.98;
    group.add(moat);

    // Real ~8-14m ruined stone temple pillars (≈ 1.6-2.8 units tall!)
    for (let i = 0; i < 16; i++) {
      const ang = (i / 16) * Math.PI * 2;
      if (Math.sin(ang) > 0.45) continue;
      const rad = def.ringRadius + 4.4 + (i % 3) * 2.2;
      const h = 1.4 + (i % 4) * 0.55;
      const col = new THREE.Mesh(colGeo, colMat);
      col.position.set(Math.cos(ang) * rad, h * 0.5 - 0.98, Math.sin(ang) * rad);
      col.scale.set(1 + (i % 2) * 0.3, h / 3.2, 1 + (i % 2) * 0.3);
      col.rotation.z = (i % 3 - 1) * 0.1;
      group.add(col);
      const cap = new THREE.Mesh(trackGeo(new THREE.DodecahedronGeometry(0.45, 0)), mossMat);
      cap.position.set(Math.cos(ang) * rad, h - 0.92, Math.sin(ang) * rad);
      cap.scale.set(1.25, 0.45, 1.25);
      group.add(cap);
    }
    // Real ~12-16m lush rainforest trees (trunks 1.8-2.6 units -> canopies sit below/near 20m T-Rex head!)
    const barkMat = trackMat(new THREE.MeshStandardMaterial({ color: '#451a03', roughness: 0.95 }));
    const foliageMat = trackMat(new THREE.MeshStandardMaterial({ color: '#15803d', roughness: 0.85, flatShading: true }));
    const foliageMat2 = trackMat(new THREE.MeshStandardMaterial({ color: '#4d7c0f', roughness: 0.86, flatShading: true }));
    for (let i = 0; i < 20; i++) {
      const ang = -Math.PI * 0.92 + (i / 19) * Math.PI * 1.84;
      if (Math.sin(ang) > 0.36) continue;
      const rad = def.ringRadius + 6.4 + (i % 3) * 2.6;
      const tree = new THREE.Group();
      tree.position.set(Math.cos(ang) * rad, -0.95, Math.sin(ang) * rad);
      const th = 1.7 + (i % 3) * 0.55;
      const trunk = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.11, 0.19, th, 7)), barkMat);
      trunk.position.y = th * 0.5;
      tree.add(trunk);
      const canopy = new THREE.Group();
      canopy.position.y = th;
      const c1 = new THREE.Mesh(trackGeo(new THREE.DodecahedronGeometry(0.95, 0)), i % 2 === 0 ? foliageMat : foliageMat2);
      c1.scale.set(1.25, 0.62, 1.25);
      const c2 = new THREE.Mesh(trackGeo(new THREE.DodecahedronGeometry(0.68, 0)), i % 2 === 0 ? foliageMat2 : foliageMat);
      c2.position.set(0.32, 0.42, 0.18);
      c2.scale.set(1.15, 0.58, 1.15);
      canopy.add(c1, c2);
      tree.add(canopy);
      group.add(tree);
      swayActors.push({ obj: canopy, speed: 1.35 + (i % 3) * 0.25, amp: 0.055, phase: i * 1.1, baseRotX: 0, baseRotZ: 0 });
    }
    // Compact ~2.2m stone torch braziers on ring apron
    const flameMat = trackMat(new THREE.MeshStandardMaterial({ color: '#fde047', emissive: '#f97316', emissiveIntensity: 3.2 }));
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      if (Math.sin(ang) > 0.65) continue;
      const bx = Math.cos(ang) * (def.ringRadius + 3.1);
      const bz = Math.sin(ang) * (def.ringRadius + 3.1);
      const ped = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.12, 0.16, 0.44, 6)), colMat);
      ped.position.set(bx, apronY + 0.22, bz);
      group.add(ped);
      const flame = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.13, 0)), flameMat);
      flame.position.set(bx, apronY + 0.54, bz);
      group.add(flame);
      animatedProps.push({ obj: flame, speed: 3.2 + i * 0.4, baseY: apronY + 0.54 });
    }
    addFlyingBird('#a3e635', 11, 4.8, 0.48, 0.2, 0.26);
    addFlyingBird('#34d399', 14, 6.2, -0.35, 2.5, 0.28);
  } else if (arenaId === 'volcanic_forge') {
    addSafetyRailing(def.ringRadius + 1.15, '#27201f', '#f97316');
    const strutGeo = trackGeo(new THREE.BoxGeometry(0.68, 7.6, 0.68));
    const strutMat = trackMat(new THREE.MeshStandardMaterial({ color: '#27201f', roughness: 0.58, metalness: 0.74 }));
    const lavaMat = trackMat(new THREE.MeshStandardMaterial({ color: '#f97316', emissive: '#ef4444', emissiveIntensity: 3.2 }));
    waterMats.push(lavaMat);
    // Distant jagged basalt caldera mountains
    const peakGeo = trackGeo(new THREE.ConeGeometry(4.8, 12.5, 6));
    const peakMat = trackMat(new THREE.MeshStandardMaterial({ color: '#1c1917', roughness: 0.92, metalness: 0.08, flatShading: true }));
    const inst = new THREE.InstancedMesh(peakGeo, peakMat, 14);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < 14; i++) {
      const ang = (i / 14) * Math.PI * 2;
      if (Math.sin(ang) > 0.42) {
        dummy.scale.setScalar(0.001);
      } else {
        const rad = def.ringRadius + 15 + (i % 3) * 6;
        dummy.position.set(Math.cos(ang) * rad, 4.2, Math.sin(ang) * rad);
        dummy.rotation.y = ang;
        dummy.scale.set(1.1 + (i % 2) * 0.5, 0.65 + (i % 3) * 0.35, 1.1);
      }
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.computeBoundingSphere();
    group.add(inst);

    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      if (Math.sin(ang) > 0.55) continue;
      const rad = def.ringRadius + 3.8;
      const p = new THREE.Mesh(strutGeo, strutMat);
      p.position.set(Math.cos(ang) * rad, 1.2, Math.sin(ang) * rad);
      p.rotation.z = Math.cos(ang) * 0.22;
      p.rotation.x = Math.sin(ang) * 0.22;
      group.add(p);
      const lamp = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.22, 0)), lavaMat);
      lamp.position.set(Math.cos(ang) * (def.ringRadius + 3.15), apronY + 0.46, Math.sin(ang) * (def.ringRadius + 3.15));
      group.add(lamp);
      animatedProps.push({ obj: lamp, speed: 2.2 + i * 0.2, baseY: apronY + 0.46 });
    }
    const forgeGear = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(def.ringRadius + 5.8, 0.26, 6, 20)), strutMat);
    forgeGear.position.y = 7.4;
    forgeGear.rotation.x = Math.PI / 2;
    group.add(forgeGear);
    spinActors.push({ obj: forgeGear, axis: 'z', speed: 0.22 });
    const baseRing = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(def.ringRadius + 3.8, def.ringRadius + 1.8, 2.8, 24)), strutMat);
    baseRing.position.y = -2.0;
    group.add(baseRing);
    addHoverDrone('#27201f', '#f97316', def.ringRadius + 2.2, 3.0, 0.42, 1.0);
    addHoverDrone('#292524', '#fb923c', def.ringRadius + 3.0, 3.9, -0.34, 4.1);
  } else {
    // sky_carrier: Real ~18m control island & ~12m escort VTOLs vs 20m Rex-Omega!
    addSafetyRailing(def.ringRadius + 1.15, '#475569', '#38bdf8');
    const deckMat = trackMat(new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.58, metalness: 0.62 }));
    const stripeMat = trackMat(new THREE.MeshStandardMaterial({ color: '#facc15', emissive: '#facc15', emissiveIntensity: 0.25, roughness: 0.65 }));
    const wingDeck = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(44, 1.4, 24)), deckMat);
    wingDeck.position.set(0, -1.36, -5.5);
    group.add(wingDeck);
    for (let i = -5; i <= 5; i++) {
      if (Math.abs(i) < 3) continue;
      const stripe = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.4, 0.03, 0.22)), stripeMat);
      stripe.position.set(i * 3.2, -0.65, -12.0);
      group.add(stripe);
    }
    const tower = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.4, 3.8, 2.0)), deckMat);
    tower.position.set(13.5, 1.15, -13.2);
    group.add(tower);
    const bridgeGlass = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.4, 0.38, 0.16)), trackMat(new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#0284c7', emissiveIntensity: 0.9 })));
    bridgeGlass.position.set(13.5, 2.55, -12.16);
    group.add(bridgeGlass);
    const radar = new THREE.Group();
    radar.position.set(13.5, 3.35, -13.2);
    radar.add(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.5, 0.18, 0.08)), trackMat(new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.35, metalness: 0.5 }))));
    group.add(radar);
    spinActors.push({ obj: radar, axis: 'y', speed: 1.5 });
    // Compact Escort VTOL Fighter Jets (~11m long -> 1.9 units!)
    for (const cfg of [
      { r: 21, h: 4.8, sp: 0.32, a: 0.4 },
      { r: 24, h: 6.8, sp: -0.25, a: 3.4 },
    ]) {
      const jet = new THREE.Group();
      jet.scale.setScalar(0.5);
      const jMat = trackMat(new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.38, metalness: 0.72 }));
      const jGlow = trackMat(new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#0ea5e9', emissiveIntensity: 3.0 }));
      const fuse = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.65, 3.8, 6)), jMat);
      fuse.rotation.x = Math.PI / 2;
      jet.add(fuse);
      const wings = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.6, 0.14, 1.35)), jMat);
      wings.position.z = -0.2;
      jet.add(wings);
      const eng = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.26, 0.34, 0.4, 8)), jGlow);
      eng.rotation.x = Math.PI / 2;
      eng.position.z = -1.95;
      jet.add(eng);
      group.add(jet);
      orbitActors.push({ obj: jet, radius: cfg.r, height: cfg.h, speed: cfg.sp, angle: cfg.a, bobAmp: 0.5, bobFreq: 1.4, faceTangent: true });
    }
    const cloudGeo = trackGeo(new THREE.DodecahedronGeometry(4.6, 1));
    const cloudMat = trackMat(new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 1, metalness: 0 }));
    for (let i = 0; i < 16; i++) {
      const c = new THREE.Mesh(cloudGeo, cloudMat);
      const ang = (i / 16) * Math.PI * 2;
      const rad = 22 + (i % 3) * 14;
      c.position.set(Math.cos(ang) * rad, -9 - (i % 3) * 2.5, Math.sin(ang) * rad);
      c.scale.set(2.3, 0.55, 1.65);
      group.add(c);
      animatedProps.push({ obj: c, speed: 0.4, baseY: c.position.y });
    }
    addFlyingBird('#f8fafc', 14, 5.6, 0.38, 1.2, 0.25);
    addFlyingBird('#e2e8f0', 17, 6.8, -0.32, 4.1, 0.24);
  }

  // =========================================================================
  // MOVING, ARTICULATED HUMAN NPC CREW (30 tiny ~1.8m humans vs 20m T-Rex!)
  // =========================================================================
  const npcSlots: NpcSpawnSlot[] = [];
  const totalNpcs = 30;
  for (let i = 0; i < totalNpcs; i++) {
    // Spread mostly along back & side arcs so front camera center stays crystal clear!
    const ang = -Math.PI * 1.12 + (i / (totalNpcs - 1)) * Math.PI * 1.24;
    const isInner = i % 2 === 0;
    const radius = isInner ? def.ringRadius + 1.85 : def.ringRadius + 2.75;
    let role: NpcSpawnSlot['role'] = 'cheer';
    if (i % 3 === 0) role = 'patrol';
    else if (arenaId === 'sky_carrier' && i % 4 === 1) role = 'marshal';
    else if ((arenaId === 'arctic_glacier' || arenaId === 'sunken_ruin' || arenaId === 'desert_canyon') && i % 4 === 1) role = 'scan';
    npcSlots.push({
      angle: ang,
      radius,
      y: apronY,
      role,
      speed: 0.28 + (i % 4) * 0.08,
      direction: i % 2 === 0 ? 1 : -1,
    });
  }
  const npcCrew = buildNpcCrew(arenaId, npcSlots);
  group.add(npcCrew.group);

  // Ambient Atmospheric Particles (snow, embers, dust, fireflies, sparks)
  const pCount = isSoftwareGl ? 60 : 150;
  const positions = new Float32Array(pCount * 3);
  const velocities = new Float32Array(pCount * 3);
  const bound = 18;
  for (let i = 0; i < pCount; i++) {
    positions[i * 3] = (Math.random() - 0.5) * bound * 2;
    positions[i * 3 + 1] = Math.random() * 11;
    positions[i * 3 + 2] = (Math.random() - 0.5) * bound * 2;
    velocities[i * 3] = (Math.random() - 0.5) * 0.8;
    velocities[i * 3 + 1] =
      arenaId === 'volcanic_forge' || arenaId === 'neon_scrapyard'
        ? 1.1 + Math.random() * 1.4
        : arenaId === 'arctic_glacier'
        ? -1.6 - Math.random() * 1.2
        : 0.25 + Math.random() * 0.4;
    velocities[i * 3 + 2] = (Math.random() - 0.5) * 0.8;
  }
  const pGeo = trackGeo(new THREE.BufferGeometry());
  pGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const pColor =
    arenaId === 'volcanic_forge'
      ? '#fb923c'
      : arenaId === 'arctic_glacier'
      ? '#f0f9ff'
      : arenaId === 'neon_scrapyard'
      ? '#38bdf8'
      : arenaId === 'desert_canyon'
      ? '#fed7aa'
      : arenaId === 'sunken_ruin'
      ? '#bef264'
      : '#e0f2fe';
  const pMat = trackMat(
    new THREE.PointsMaterial({
      color: pColor,
      size: arenaId === 'arctic_glacier' ? 0.09 : 0.075,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    }),
  );
  const ambientParticles = new THREE.Points(pGeo, pMat);
  group.add(ambientParticles);

  // Per-frame living biome updater (zero GC!)
  const update = (elapsed: number, dt: number) => {
    npcCrew.update(elapsed, dt);

    for (let i = 0; i < orbitActors.length; i++) {
      const a = orbitActors[i];
      a.angle += a.speed * dt;
      const x = Math.cos(a.angle) * a.radius;
      const z = Math.sin(a.angle) * a.radius;
      const y = a.height + Math.sin(elapsed * a.bobFreq + i) * a.bobAmp;
      a.obj.position.set(x, y, z);
      if (a.faceTangent) {
        const dir = a.speed >= 0 ? 1 : -1;
        a.obj.rotation.y = Math.atan2(-Math.sin(a.angle) * dir, Math.cos(a.angle) * dir);
      }
      if (a.flapL && a.flapR) {
        const fl = Math.sin(elapsed * 7.5 + i * 1.3) * 0.45;
        a.flapL.rotation.z = fl;
        a.flapR.rotation.z = -fl;
      }
    }

    for (let i = 0; i < swayActors.length; i++) {
      const s = swayActors[i];
      s.obj.rotation.z = s.baseRotZ + Math.sin(elapsed * s.speed + s.phase) * s.amp;
      s.obj.rotation.x = s.baseRotX + Math.cos(elapsed * s.speed * 0.8 + s.phase) * (s.amp * 0.5);
    }

    for (let i = 0; i < spinActors.length; i++) {
      const sp = spinActors[i];
      sp.obj.rotation[sp.axis] += sp.speed * dt;
    }

    for (let i = 0; i < waterMats.length; i++) {
      waterMats[i].emissiveIntensity =
        arenaId === 'volcanic_forge'
          ? 2.8 + Math.sin(elapsed * 2.8 + i) * 0.65
          : 0.24 + Math.sin(elapsed * 2.1 + i) * 0.09;
    }
  };

  return {
    group,
    ambientParticles,
    particleVelocities: velocities,
    particleBounds: bound,
    particleDriftY: arenaId === 'arctic_glacier' ? -1 : 1,
    skyMesh,
    keyLight,
    hemiLight,
    rimLight,
    animatedProps,
    update,
    dispose: () => {
      npcCrew.dispose();
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      texs.forEach((t) => t.dispose());
    },
  };
}
