import * as THREE from 'three';
import { ArenaId } from './types';

export type NpcRole = 'patrol' | 'cheer' | 'marshal' | 'scan';

export interface NpcUnit {
  root: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  head: THREE.Group;
  role: NpcRole;
  angle: number;
  radius: number;
  baseY: number;
  speed: number;
  direction: 1 | -1;
  phase: number;
  scale: number;
}

export interface NpcCrewSystem {
  group: THREE.Group;
  units: NpcUnit[];
  update: (elapsed: number, dt: number) => void;
  dispose: () => void;
}

interface BiomeOutfitPalette {
  skin: string[];
  jacket: string[];
  pants: string[];
  helmet: string[];
  accent: string;
  emissive: string;
  hasHood: boolean;
  hasPack: boolean;
  hasWand: boolean;
  hasHelmet: boolean;
}

const BIOME_PALETTES: Record<ArenaId, BiomeOutfitPalette> = {
  neon_scrapyard: {
    skin: ['#f1c27d', '#c68642', '#e0ac69', '#8d5524'],
    jacket: ['#f59e0b', '#0f172a', '#ea580c', '#0284c7'],
    pants: ['#1e293b', '#334155', '#0f172a'],
    helmet: ['#facc15', '#38bdf8', '#f97316', '#e2e8f0'],
    accent: '#22d3ee',
    emissive: '#38bdf8',
    hasHood: false,
    hasPack: true,
    hasWand: true,
    hasHelmet: true,
  },
  desert_canyon: {
    skin: ['#d9a066', '#b87643', '#e0b084', '#8d5524'],
    jacket: ['#d97706', '#c2410c', '#a16207', '#b45309'],
    pants: ['#57534e', '#44403c', '#78350f'],
    helmet: ['#fef3c7', '#fbbf24', '#9a3412', '#d6d3d1'],
    accent: '#f59e0b',
    emissive: '#fb923c',
    hasHood: true,
    hasPack: true,
    hasWand: false,
    hasHelmet: false,
  },
  arctic_glacier: {
    skin: ['#f5d0b5', '#e6b89c', '#c68642', '#f1c27d'],
    jacket: ['#f8fafc', '#ea580c', '#0284c7', '#e2e8f0'],
    pants: ['#1e3a5f', '#334155', '#0f172a'],
    helmet: ['#f97316', '#38bdf8', '#f8fafc', '#0ea5e9'],
    accent: '#7dd3fc',
    emissive: '#38bdf8',
    hasHood: true,
    hasPack: true,
    hasWand: true,
    hasHelmet: true,
  },
  sunken_ruin: {
    skin: ['#d4a373', '#b07d56', '#8d5524', '#e0ac69'],
    jacket: ['#4d7c0f', '#a16207', '#3f6212', '#78716c'],
    pants: ['#365314', '#44403c', '#292524'],
    helmet: ['#d6d3d1', '#ca8a04', '#57534e', '#65a30d'],
    accent: '#a3e635',
    emissive: '#bef264',
    hasHood: false,
    hasPack: true,
    hasWand: true,
    hasHelmet: true,
  },
  volcanic_forge: {
    skin: ['#c68642', '#8d5524', '#e0ac69', '#a56b3a'],
    jacket: ['#27272a', '#9a3412', '#3f3f46', '#7c2d12'],
    pants: ['#18181b', '#27272a', '#292524'],
    helmet: ['#f97316', '#facc15', '#52525b', '#ea580c'],
    accent: '#fb923c',
    emissive: '#f97316',
    hasHood: false,
    hasPack: true,
    hasWand: true,
    hasHelmet: true,
  },
  sky_carrier: {
    skin: ['#f1c27d', '#c68642', '#e0ac69', '#8d5524'],
    jacket: ['#facc15', '#f8fafc', '#0284c7', '#ef4444'],
    pants: ['#1e293b', '#0f172a', '#334155'],
    helmet: ['#f8fafc', '#facc15', '#0ea5e9', '#ef4444'],
    accent: '#38bdf8',
    emissive: '#fef08a',
    hasHood: false,
    hasPack: false,
    hasWand: true,
    hasHelmet: true,
  },
};

export interface NpcSpawnSlot {
  angle: number;
  radius: number;
  y: number;
  role: NpcRole;
  speed?: number;
  direction?: 1 | -1;
}

/**
 * Generates composite, articulated, moving human NPC crew tailored to each biome.
 * Uses pooled geometries and materials for smooth 60 FPS performance.
 */
export function buildNpcCrew(
  arenaId: ArenaId,
  slots: NpcSpawnSlot[],
): NpcCrewSystem {
  const palette = BIOME_PALETTES[arenaId];
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };

  // Shared human anatomy geometries (multi-part silhouette, bottom-center grounded!)
  const torsoGeo = trackGeo(new THREE.CylinderGeometry(0.18, 0.145, 0.52, 8));
  const beltGeo = trackGeo(new THREE.CylinderGeometry(0.156, 0.156, 0.08, 8));
  const chestPlateGeo = trackGeo(new THREE.BoxGeometry(0.32, 0.24, 0.21));
  const legGeo = trackGeo(new THREE.CylinderGeometry(0.068, 0.056, 0.58, 6));
  const bootGeo = trackGeo(new THREE.BoxGeometry(0.12, 0.12, 0.21));
  const armGeo = trackGeo(new THREE.CylinderGeometry(0.052, 0.044, 0.46, 6));
  const handGeo = trackGeo(new THREE.SphereGeometry(0.048, 6, 6));
  const headGeo = trackGeo(new THREE.SphereGeometry(0.145, 10, 8));
  const helmetGeo = trackGeo(new THREE.SphereGeometry(0.165, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.62));
  const hoodGeo = trackGeo(new THREE.ConeGeometry(0.19, 0.28, 8));
  const visorGeo = trackGeo(new THREE.BoxGeometry(0.2, 0.065, 0.09));
  const packGeo = trackGeo(new THREE.BoxGeometry(0.26, 0.36, 0.15));
  const wandGeo = trackGeo(new THREE.CylinderGeometry(0.022, 0.022, 0.34, 6));
  const brimGeo = trackGeo(new THREE.CylinderGeometry(0.22, 0.24, 0.03, 10));

  // Pooled materials
  const skinMats = palette.skin.map((c) => trackMat(new THREE.MeshStandardMaterial({ color: c, roughness: 0.78, metalness: 0.02 })));
  const jacketMats = palette.jacket.map((c) => trackMat(new THREE.MeshStandardMaterial({ color: c, roughness: 0.68, metalness: 0.12 })));
  const pantsMats = palette.pants.map((c) => trackMat(new THREE.MeshStandardMaterial({ color: c, roughness: 0.85, metalness: 0.05 })));
  const helmetMats = palette.helmet.map((c) => trackMat(new THREE.MeshStandardMaterial({ color: c, roughness: 0.35, metalness: 0.4 })));
  const bootMat = trackMat(new THREE.MeshStandardMaterial({ color: '#14171a', roughness: 0.9, metalness: 0.08 }));
  const packMat = trackMat(new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.52, metalness: 0.45 }));
  const visorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: palette.accent,
      emissive: palette.emissive,
      emissiveIntensity: 1.8,
      roughness: 0.18,
      metalness: 0.6,
    }),
  );
  const wandMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#ffffff',
      emissive: palette.emissive,
      emissiveIntensity: 2.8,
      roughness: 0.2,
    }),
  );

  const units: NpcUnit[] = [];

  for (let i = 0; i < slots.length; i++) {
    const slot = slots[i];
    // True Kaiju / Zoids scale: Rex-Omega (~3.6 units) = 20m -> 1.8m human ≈ 0.33 units!
    const scale = 0.21 + (i % 5) * 0.012;
    const root = new THREE.Group();
    root.scale.setScalar(scale);

    const skinMat = skinMats[i % skinMats.length];
    const jacketMat = jacketMats[i % jacketMats.length];
    const pantsMat = pantsMats[i % pantsMats.length];
    const helmetMat = helmetMats[i % helmetMats.length];

    // Left / Right Legs pivoted at hip height y = 0.70 (soles flush at y = 0!)
    const buildLeg = (side: -1 | 1) => {
      const hip = new THREE.Group();
      hip.position.set(side * 0.095, 0.7, 0);
      const leg = new THREE.Mesh(legGeo, pantsMat);
      leg.position.y = -0.29;
      hip.add(leg);
      const boot = new THREE.Mesh(bootGeo, bootMat);
      boot.position.set(0, -0.64, 0.04);
      hip.add(boot);
      root.add(hip);
      return hip;
    };
    const leftLeg = buildLeg(-1);
    const rightLeg = buildLeg(1);

    // Torso (uniform jacket + utility belt + vest chestplate + backpack)
    const torso = new THREE.Mesh(torsoGeo, jacketMat);
    torso.position.y = 0.98;
    root.add(torso);

    const belt = new THREE.Mesh(beltGeo, bootMat);
    belt.position.y = 0.74;
    root.add(belt);

    const vest = new THREE.Mesh(chestPlateGeo, i % 2 === 0 ? helmetMat : jacketMat);
    vest.position.set(0, 1.03, 0.015);
    root.add(vest);

    if (palette.hasPack && (i % 3 !== 2)) {
      const pack = new THREE.Mesh(packGeo, packMat);
      pack.position.set(0, 1.0, -0.18);
      root.add(pack);
    }

    // Head pivoted at neck y = 1.28
    const head = new THREE.Group();
    head.position.set(0, 1.28, 0);
    const skull = new THREE.Mesh(headGeo, skinMat);
    skull.position.y = 0.14;
    head.add(skull);

    if (palette.hasHelmet) {
      const helm = new THREE.Mesh(helmetGeo, helmetMat);
      helm.position.y = 0.17;
      head.add(helm);
      if (arenaId === 'sunken_ruin') {
        const brim = new THREE.Mesh(brimGeo, helmetMat);
        brim.position.y = 0.2;
        head.add(brim);
      }
      const visor = new THREE.Mesh(visorGeo, visorMat);
      visor.position.set(0, 0.15, 0.125);
      head.add(visor);
    } else if (palette.hasHood) {
      const hood = new THREE.Mesh(hoodGeo, helmetMat);
      hood.position.set(0, 0.22, -0.02);
      hood.rotation.x = -0.25;
      head.add(hood);
      const goggles = new THREE.Mesh(visorGeo, visorMat);
      goggles.position.set(0, 0.15, 0.125);
      head.add(goggles);
    }
    root.add(head);

    // Arms pivoted at shoulders y = 1.19
    const buildArm = (side: -1 | 1, withWand: boolean) => {
      const sh = new THREE.Group();
      sh.position.set(side * 0.23, 1.19, 0);
      const arm = new THREE.Mesh(armGeo, jacketMat);
      arm.position.y = -0.21;
      sh.add(arm);
      const hand = new THREE.Mesh(handGeo, skinMat);
      hand.position.y = -0.45;
      sh.add(hand);
      if (withWand) {
        const wand = new THREE.Mesh(wandGeo, wandMat);
        wand.position.set(0, -0.58, 0.08);
        wand.rotation.x = Math.PI * 0.35;
        wand.scale.set(1.8, 1.25, 1.8); // Slightly bolder so glowing signal wands read clearly at 20m scale!
        sh.add(wand);
      }
      root.add(sh);
      return sh;
    };

    const giveWand = palette.hasWand && (slot.role === 'marshal' || slot.role === 'scan' || (slot.role === 'cheer' && i % 2 === 0));
    const leftArm = buildArm(-1, slot.role === 'marshal' && palette.hasWand);
    const rightArm = buildArm(1, giveWand);

    // Initial placement
    const x = Math.cos(slot.angle) * slot.radius;
    const z = Math.sin(slot.angle) * slot.radius;
    root.position.set(x, slot.y, z);
    root.rotation.y = Math.atan2(-x, -z);
    group.add(root);

    units.push({
      root,
      leftLeg,
      rightLeg,
      leftArm,
      rightArm,
      head,
      role: slot.role,
      angle: slot.angle,
      radius: slot.radius,
      baseY: slot.y,
      speed: slot.speed ?? (0.28 + (i % 4) * 0.07),
      direction: slot.direction ?? (i % 2 === 0 ? 1 : -1),
      phase: i * 1.37,
      scale,
    });
  }

  const update = (elapsed: number, dt: number) => {
    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      const t = elapsed + u.phase;

      if (u.role === 'patrol') {
        // Walk along perimeter circle scaled to 1.8m human stride!
        const angVel = (u.speed / Math.max(1, u.radius)) * u.direction;
        u.angle += angVel * dt;
        const x = Math.cos(u.angle) * u.radius;
        const z = Math.sin(u.angle) * u.radius;
        const bob = Math.abs(Math.sin(t * 6.2)) * 0.045 * u.scale;
        u.root.position.set(x, u.baseY + bob, z);
        // Face walking tangent direction
        const tx = -Math.sin(u.angle) * u.direction;
        const tz = Math.cos(u.angle) * u.direction;
        u.root.rotation.y = Math.atan2(tx, tz);

        const swing = Math.sin(t * 6.2) * 0.52;
        u.leftLeg.rotation.x = swing;
        u.rightLeg.rotation.x = -swing;
        u.leftArm.rotation.x = -swing * 0.72;
        u.rightArm.rotation.x = swing * 0.72;
        u.leftArm.rotation.z = -0.1;
        u.rightArm.rotation.z = 0.1;
        u.head.rotation.y = Math.sin(t * 1.4) * 0.25;
      } else if (u.role === 'cheer') {
        // Spectator cheering facing arena center!
        const x = Math.cos(u.angle) * u.radius;
        const z = Math.sin(u.angle) * u.radius;
        const hop = Math.max(0, Math.sin(t * 5.2)) * 0.09 * u.scale;
        u.root.position.set(x, u.baseY + hop, z);
        u.root.rotation.y = Math.atan2(-x, -z) + Math.sin(t * 1.7) * 0.14;
        u.leftLeg.rotation.x = 0;
        u.rightLeg.rotation.x = 0;
        u.leftArm.rotation.x = -2.45 + Math.sin(t * 7.2) * 0.42;
        u.rightArm.rotation.x = -2.35 + Math.cos(t * 6.8) * 0.45;
        u.leftArm.rotation.z = -0.35 + Math.sin(t * 5.2) * 0.15;
        u.rightArm.rotation.z = 0.35 - Math.cos(t * 5.2) * 0.15;
        u.head.rotation.x = -0.15 + Math.sin(t * 3.5) * 0.08;
      } else if (u.role === 'marshal') {
        // Flight/pit crew marshalling with rhythmic glowing wand signals!
        const x = Math.cos(u.angle) * u.radius;
        const z = Math.sin(u.angle) * u.radius;
        u.root.position.set(x, u.baseY + Math.sin(t * 2.5) * 0.015, z);
        u.root.rotation.y = Math.atan2(-x, -z);
        u.leftLeg.rotation.x = 0.08;
        u.rightLeg.rotation.x = -0.08;
        u.leftArm.rotation.x = -1.6 + Math.sin(t * 4.4) * 0.5;
        u.rightArm.rotation.x = -1.6 + Math.sin(t * 4.4 + 0.5) * 0.5;
        u.leftArm.rotation.z = -0.55 - Math.sin(t * 4.4) * 0.35;
        u.rightArm.rotation.z = 0.55 + Math.sin(t * 4.4) * 0.35;
        u.head.rotation.y = Math.sin(t * 1.1) * 0.2;
      } else {
        // Researcher / Scout scanning the arena
        const x = Math.cos(u.angle) * u.radius;
        const z = Math.sin(u.angle) * u.radius;
        u.root.position.set(x, u.baseY, z);
        u.root.rotation.y = Math.atan2(-x, -z) + Math.sin(t * 0.85) * 0.28;
        u.leftLeg.rotation.x = 0;
        u.rightLeg.rotation.x = 0;
        u.leftArm.rotation.x = -0.18;
        u.rightArm.rotation.x = -1.1 + Math.sin(t * 2.4) * 0.2;
        u.leftArm.rotation.z = -0.08;
        u.rightArm.rotation.z = 0.14;
        u.head.rotation.y = Math.sin(t * 1.8) * 0.35;
      }
    }
  };

  return {
    group,
    units,
    update,
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}
