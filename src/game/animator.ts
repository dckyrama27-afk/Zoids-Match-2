import * as THREE from 'three';
import { MechaRig } from './mechaBuilder';
import { FighterState, MoveId } from './types';

function d(curr: number, target: number, lambda: number, dt: number): number {
  return THREE.MathUtils.damp(curr, target, lambda, dt);
}

/**
 * Animates a MechaRig procedurally using smooth exponential damping (zero GC allocations).
 */
const _groundBox = new THREE.Box3();
const _tempPartBox = new THREE.Box3();

export function updateMechaAnimation(
  rig: MechaRig,
  state: FighterState,
  activeMove: MoveId | null,
  stateTime: number,
  elapsed: number,
  dt: number,
  isHover: boolean,
  hitFlash: number,
) {
  const isQuad = rig.def.chassis === 'quadruped';
  const isInsect = rig.def.chassis === 'insectoid';
  const isAvian = rig.def.chassis === 'avian';
  const isShark = rig.def.headShape === 'shark';
  const isCobra = rig.def.headShape === 'cobra';
  const isCroc = rig.def.headShape === 'croc';
  const isScorpion = rig.def.headShape === 'scorpion';
  const isSpider = rig.def.headShape === 'spider';
  const isFrog = rig.def.headShape === 'frog';
  const isArach = isScorpion || isSpider;
  const isBiped = rig.def.chassis === 'biped' && !isFrog;
  const isReptile = rig.def.chassis === 'reptile' && !isShark && !isCobra;
  const speed = 16;

  // Spin drills, saws, chest reactor rings along their true mechanical axle (ZERO clipping!)
  const spinRate = state === 'attack' ? 24 : 4.2;
  for (let i = 0; i < rig.spinnerMeshes.length; i++) {
    const s = rig.spinnerMeshes[i];
    if (isShark) {
      s.rotation.x += dt * spinRate; // Vertical dorsal saw rolls cleanly between fin cheeks
    } else if (rig.def.weapon === 'chest_cannon') {
      s.rotation.z += dt * spinRate; // Cannon collar spins around barrel axis
    } else {
      s.rotation.y += dt * spinRate; // Rhino drill spins axially
    }
  }

  // Emissive breathing core + hit flash feedback
  const pulse = 1.9 + Math.sin(elapsed * 4.5) * 0.45;
  rig.emissiveMat.emissiveIntensity = state === 'parry' ? 4.8 : state === 'attack' && activeMove === 'OVERDRIVE' ? 5.2 : pulse;
  if (hitFlash > 0.01) {
    rig.primaryMat.emissive.set('#ffffff');
    rig.primaryMat.emissiveIntensity = hitFlash * 0.75;
  } else if (state === 'parry') {
    rig.primaryMat.emissive.set('#22d3ee');
    rig.primaryMat.emissiveIntensity = 0.65;
  } else {
    rig.primaryMat.emissive.set('#000000');
    rig.primaryMat.emissiveIntensity = 0;
  }

  // Baseline targets matched strictly to mechaBuilder.ts Box3 resting posture!
  const baseTorsoRotX = isShark || isCobra || isCroc ? 0 : rig.def.headShape === 'gorilla' ? 0.34 : rig.def.headShape === 'bear' ? 0.28 : rig.def.headShape === 'kangaroo' ? 0.2 : isFrog ? -0.28 : isAvian ? -0.22 : isReptile ? -0.15 : 0;
  let bodyY = rig.baseBodyY + (isHover ? 0.34 + Math.sin(elapsed * 3.8) * 0.1 : (0.5 + 0.5 * Math.sin(elapsed * 3.2)) * (isCobra ? 0 : 0.025));
  let bodyRotX = 0;
  let bodyRotY = 0;
  let bodyRotZ = 0;
  let torsoRotX = baseTorsoRotX;
  let torsoRotY = 0;
  let torsoRotZ = 0;
  let neckRotX = 0;
  let neckRotY = 0;
  let neckRotZ = 0;
  let jawRotX = 0.06 + Math.sin(elapsed * 2.8) * 0.04;

  let armLUp = rig.armL.baseUpperRotX;
  let armLLo = rig.armL.baseLowerRotX;
  let armRUp = rig.armR.baseUpperRotX;
  let armRLo = rig.armR.baseLowerRotX;
  let legLUp = rig.legL.baseUpperRotX;
  let legLLo = rig.legL.baseLowerRotX;
  let legRUp = rig.legR.baseUpperRotX;
  let legRLo = rig.legR.baseLowerRotX;

  let wingFlap = isShark
    ? Math.sin(elapsed * 2.6) * 0.06
    : 0.16 + Math.sin(elapsed * (isHover ? 8.0 : 2.6)) * (isHover ? 0.24 : 0.08);
  let tailSway = Math.sin(elapsed * (isShark ? 4.2 : 2.8)) * (isShark ? 0.34 : 0.22);

  switch (state) {
    case 'idle': {
      torsoRotX += Math.sin(elapsed * 2.8) * (isCobra ? 0 : 0.03);
      if (isCobra) {
        neckRotX = Math.sin(elapsed * 2.2) * 0.06;
        neckRotY = Math.sin(elapsed * 1.9) * 0.16;
        neckRotZ = Math.sin(elapsed * 1.9) * 0.08;
      } else {
        neckRotX = Math.sin(elapsed * 2.8 + 0.6) * 0.04;
      }
      if (isBiped) {
        armLUp += Math.sin(elapsed * 2.6) * 0.06;
        armRUp -= Math.sin(elapsed * 2.6) * 0.06;
      } else if (isScorpion) {
        armLUp += Math.sin(elapsed * 2.4) * 0.05;
        armRUp -= Math.sin(elapsed * 2.4) * 0.05;
      }
      break;
    }
    case 'walk_f':
    case 'walk_b': {
      const dir = state === 'walk_f' ? 1 : -1;
      const cyc = elapsed * (isQuad || isInsect ? 11.5 : 9.2) * dir;
      const sw = Math.sin(cyc);
      const cw = Math.cos(cyc);
      if (isShark) {
        // Hydrodynamic hover glide + strong left-right shark swimming thrust!
        bodyY += Math.sin(elapsed * 5.0) * 0.05;
        bodyRotX = dir * 0.06;
        torsoRotY = sw * 0.09;
        tailSway = Math.sin(elapsed * 7.5) * 0.56;
        armLUp += sw * 0.08;
        armRUp -= sw * 0.08;
        legLUp -= sw * 0.08;
        legRUp += sw * 0.08;
      } else if (isCobra) {
        // Legless slither: coil stays flat on ground while upright hood sways & leans forward
        torsoRotY = sw * 0.08;
        neckRotX = dir * 0.14 + Math.sin(elapsed * 6.5) * 0.05;
        neckRotY = sw * 0.22;
        neckRotZ = cw * 0.08;
        tailSway = sw * 0.28;
      } else if (isCroc) {
        // Low sprawling crocodile crawl: wide lateral sway keeping belly low + horizontal tail whip (±22°)
        bodyY += Math.abs(sw) * 0.015;
        torsoRotY = sw * 0.16;
        legLUp += sw * 0.36;
        legRUp -= sw * 0.36;
        armLUp -= sw * 0.32;
        armRUp += sw * 0.32;
        tailSway = sw * 0.56;
      } else if (isFrog) {
        // Crouched amphibious hop stride
        const hop = Math.abs(sw);
        bodyY += hop * 0.16;
        bodyRotX = dir * 0.08;
        legLUp += hop * 0.28;
        legLLo -= hop * 0.34;
        legRUp += hop * 0.28;
        legRLo -= hop * 0.34;
        armLUp -= hop * 0.2;
        armRUp -= hop * 0.2;
      } else if (isArach) {
        // Low wide arachnid gait keeping all 8 legs planted stably
        bodyY += Math.abs(sw) * 0.025;
        bodyRotX = dir * 0.04;
        legLUp += sw * 0.24;
        legRUp -= sw * 0.24;
        if (isScorpion) {
          armLUp -= sw * 0.14;
          armRUp += sw * 0.14;
        }
        torsoRotY = sw * 0.06;
        tailSway = sw * 0.24;
      } else if (isQuad || isInsect) {
        // TRUE DIAGONAL QUADRUPED GAIT: Front-Left + Back-Right together, Front-Right + Back-Left together!
        // Swing strictly clamped to ±27°–30° (±0.48 rad) so legs never fold awkwardly backward or clip ground!
        const qSwing = THREE.MathUtils.clamp(sw * 0.48, -0.52, 0.52);
        const qLift = Math.max(0, cw) * 0.28;
        const qLiftOpp = Math.max(0, -cw) * 0.28;
        bodyY += Math.abs(cw) * 0.04;
        bodyRotX = dir * 0.04;
        armLUp += qSwing;
        armLLo += qLift;
        legRUp += qSwing;
        legRLo += qLift;
        armRUp -= qSwing;
        armRLo += qLiftOpp;
        legLUp -= qSwing;
        legLLo += qLiftOpp;
        torsoRotY = sw * 0.06;
        tailSway = sw * 0.28;
      } else {
        // BIPED / REPTILE / AVIAN: Alternating left-right stride with natural contact bounce (±30° max)
        const bSwing = THREE.MathUtils.clamp(sw * 0.52, -0.58, 0.58);
        bodyY += Math.abs(cw) * 0.06;
        bodyRotX = dir * 0.06;
        legLUp += bSwing;
        legLLo += Math.max(0, -cw) * 0.3;
        legRUp -= bSwing;
        legRLo += Math.max(0, cw) * 0.3;
        if (!isAvian) {
          armLUp -= sw * 0.36;
          armRUp += sw * 0.36;
        } else {
          wingFlap += Math.abs(sw) * 0.16;
        }
        torsoRotY = sw * 0.07;
        tailSway = sw * 0.32;
      }
      break;
    }
    case 'dash': {
      bodyRotX = 0.28;
      bodyY -= 0.12;
      armLUp -= 0.55;
      armRUp -= 0.55;
      legLUp = 0.5;
      legRUp = -0.6;
      wingFlap = 0.52;
      jawRotX = 0.28;
      break;
    }
    case 'backdash': {
      bodyRotX = -0.24;
      bodyY += 0.18;
      armLUp -= 0.4;
      armRUp -= 0.4;
      legLUp = -0.45;
      legRUp = -0.45;
      break;
    }
    case 'sidestep_l': {
      bodyRotZ = 0.26;
      bodyY += 0.1;
      torsoRotY = -0.2;
      break;
    }
    case 'sidestep_r': {
      bodyRotZ = -0.26;
      bodyY += 0.1;
      torsoRotY = 0.2;
      break;
    }
    case 'crouch': {
      bodyY -= isQuad ? 0.28 : 0.42;
      torsoRotX += 0.22;
      legLUp -= 0.45;
      legLLo += 0.8;
      legRUp -= 0.45;
      legRLo += 0.8;
      break;
    }
    case 'block_high': {
      bodyRotX = -0.1;
      bodyY -= 0.08;
      armLUp = -1.25;
      armLLo = -0.95;
      armRUp = -1.25;
      armRLo = -0.95;
      neckRotX = 0.16;
      break;
    }
    case 'block_low': {
      bodyY -= 0.42;
      torsoRotX += 0.26;
      armLUp = -1.1;
      armLLo = -1.0;
      armRUp = -1.1;
      armRLo = -1.0;
      legLUp -= 0.45;
      legLLo += 0.82;
      legRUp -= 0.45;
      legRLo += 0.82;
      break;
    }
    case 'parry': {
      bodyRotX = -0.12;
      torsoRotY = -0.35;
      armLUp = -1.65;
      armLLo = -0.3;
      armRUp = -1.3;
      armRLo = -0.7;
      wingFlap = -0.35;
      jawRotX = 0.3;
      break;
    }
    case 'attack': {
      const t = Math.min(1, stateTime * 3.8);
      if (isCobra) {
        // Coiled base stays planted; upright neck & hood coil back then lunge forward!
        const strike = Math.sin(t * Math.PI);
        if (activeMove === 'LP' || activeMove === 'RP') {
          neckRotX = 0.48 * strike;
          neckRotY = (activeMove === 'LP' ? 0.35 : -0.35) * strike;
          jawRotX = 0.46;
        } else if (activeMove === 'LK' || activeMove === 'RK') {
          torsoRotY = (activeMove === 'LK' ? 0.42 : -0.42) * strike;
          neckRotX = 0.32 * strike;
          tailSway = 0.7;
        } else if (activeMove === 'LAUNCHER') {
          neckRotX = -0.25 + 0.58 * strike;
          jawRotX = 0.54;
        } else if (activeMove === 'GRAPPLE') {
          neckRotX = 0.56;
          jawRotX = 0.55;
        } else if (activeMove === 'OVERDRIVE') {
          neckRotX = 0.52 * strike;
          neckRotY = Math.sin(stateTime * 16) * 0.42;
          jawRotX = 0.55;
          torsoRotY = stateTime * 14;
        }
      } else if (isAvian) {
        // Avian fighters have ONLY wings + talons — animate wing sweeps & talon dives!
        if (activeMove === 'LP') {
          torsoRotY = 0.38;
          wingFlap = -0.68;
          jawRotX = 0.28;
        } else if (activeMove === 'RP') {
          torsoRotY = -0.42;
          wingFlap = 0.68;
          bodyRotX = 0.16;
          jawRotX = 0.32;
        } else if (activeMove === 'LK') {
          torsoRotX = -0.3;
          torsoRotY = 0.25;
          legLUp = -1.62;
          legLLo = 0.15;
          wingFlap = -0.4;
          bodyY += 0.22;
        } else if (activeMove === 'RK') {
          torsoRotX = -0.26;
          torsoRotY = -0.42;
          legRUp = -1.68;
          legRLo = 0.12;
          wingFlap = -0.45;
          bodyY += 0.26;
        } else if (activeMove === 'LAUNCHER') {
          bodyY += 0.4 * Math.sin(t * Math.PI);
          torsoRotX = -0.36;
          wingFlap = -0.78;
          neckRotX = -0.34;
          jawRotX = 0.45;
        } else if (activeMove === 'GRAPPLE') {
          bodyRotX = 0.26;
          wingFlap = 0.55;
          legLUp = -1.2;
          legRUp = -1.2;
          jawRotX = 0.5;
        } else if (activeMove === 'OVERDRIVE') {
          bodyY += Math.sin(Math.min(1, stateTime * 1.6) * Math.PI) * 1.85;
          bodyRotX = 0.48;
          legLUp = -1.55;
          legRUp = -1.55;
          wingFlap = -0.75 + Math.sin(stateTime * 20) * 0.28;
          jawRotX = 0.56;
        }
      } else if (activeMove === 'LP') {
        torsoRotY = 0.36;
        armLUp = -1.65 + Math.sin(t * Math.PI) * -0.35;
        armLLo = -0.12;
        jawRotX = 0.25;
      } else if (activeMove === 'RP') {
        torsoRotY = -0.44;
        armRUp = -1.75;
        armRLo = -0.1;
        bodyRotX = 0.16;
        jawRotX = 0.32;
      } else if (activeMove === 'LK') {
        torsoRotX = -0.25;
        torsoRotY = 0.25;
        legLUp = -1.68;
        legLLo = 0.1;
        bodyY += 0.12;
      } else if (activeMove === 'RK') {
        torsoRotX = -0.18;
        torsoRotY = -0.48;
        legRUp = -1.75;
        legRLo = 0.08;
        tailSway = 0.8;
        bodyY += 0.18;
      } else if (activeMove === 'LAUNCHER') {
        bodyY += 0.26 * Math.sin(t * Math.PI);
        torsoRotX = -0.32;
        armLUp = -2.25;
        armRUp = -2.25;
        armLLo = -0.2;
        armRLo = -0.2;
        neckRotX = -0.38;
        jawRotX = 0.45;
        wingFlap = -0.5;
      } else if (activeMove === 'GRAPPLE') {
        bodyRotX = 0.24;
        armLUp = -1.45;
        armRUp = -1.45;
        armLLo = -0.48;
        armRLo = -0.48;
        jawRotX = 0.52;
      } else if (activeMove === 'OVERDRIVE') {
        const style = rig.def.overdriveStyle;
        if (style === 'spin') {
          bodyRotY = stateTime * 18;
          armLUp = -1.4;
          armRUp = -1.4;
          tailSway = 1.1;
        } else if (style === 'slam') {
          const lift = stateTime < 0.35 ? 1 : -1;
          bodyY += lift > 0 ? 0.95 : -0.28;
          torsoRotX = lift > 0 ? -0.4 : 0.65;
          armLUp = lift > 0 ? -2.4 : -0.6;
          armRUp = lift > 0 ? -2.4 : -0.6;
        } else if (style === 'aerial') {
          bodyY += Math.sin(Math.min(1, stateTime * 1.6) * Math.PI) * 1.8;
          bodyRotX = 0.45;
          legLUp = -1.55;
          legRUp = -1.55;
          wingFlap = -0.45;
        } else {
          // beam / slash / charge / grab
          torsoRotX = -0.15;
          bodyRotX = 0.22;
          jawRotX = 0.58;
          armLUp = -1.9;
          armRUp = -1.9;
          wingFlap = -0.35;
        }
      }
      break;
    }
    case 'grapple_victim': {
      bodyRotX = -0.18;
      bodyY += 0.25;
      armLUp = -0.5;
      armRUp = -0.5;
      jawRotX = 0.4;
      break;
    }
    case 'hitstun': {
      bodyRotX = -0.28;
      torsoRotY = 0.22;
      neckRotX = -0.32;
      armLUp = -0.3;
      armRUp = -0.3;
      jawRotX = 0.35;
      break;
    }
    case 'launched': {
      bodyRotX = -1.15 - Math.sin(elapsed * 8) * 0.25;
      armLUp = -0.6;
      armRUp = -0.6;
      legLUp = -0.5;
      legRUp = -0.5;
      jawRotX = 0.45;
      break;
    }
    case 'knockdown':
    case 'ko': {
      bodyY = 0.42;
      bodyRotX = -Math.PI * 0.48;
      bodyRotZ = 0.24;
      armLUp = -0.2;
      armRUp = 0.35;
      legLUp = -0.2;
      legRUp = 0.1;
      jawRotX = 0.22;
      break;
    }
    case 'victory': {
      torsoRotX = -0.35;
      neckRotX = -0.32;
      jawRotX = 0.48;
      armLUp = -2.1 + Math.sin(elapsed * 4) * 0.15;
      armRUp = -2.1 - Math.sin(elapsed * 4) * 0.15;
      wingFlap = -0.4;
      bodyY += Math.sin(elapsed * 3) * 0.08;
      break;
    }
  }

  // Strict Joint Angle Limits (Zero-Clipping Physics across all 30 Mecha!)
  const c = THREE.MathUtils.clamp;
  if (isCobra && state !== 'launched' && state !== 'knockdown' && state !== 'ko') {
    bodyRotX = c(bodyRotX, -0.12, 0.14);
  }
  torsoRotX = isCobra
    ? c(torsoRotX, -0.12, 0.12)
    : isCroc
      ? c(torsoRotX, -0.18, 0.18)
      : isFrog
        ? c(torsoRotX, -0.58, -0.05)
        : c(torsoRotX, isShark ? -0.28 : -0.58, isShark ? 0.3 : 0.62);
  torsoRotY = c(torsoRotY, -0.55, 0.55);
  neckRotX = c(neckRotX, isShark ? -0.14 : isCobra ? -0.36 : -0.45, isShark ? 0.16 : isCobra ? 0.6 : 0.42);
  neckRotY = c(neckRotY, -0.48, 0.48);
  neckRotZ = c(neckRotZ, -0.22, 0.22);
  jawRotX = c(jawRotX, 0.02, isShark ? 0.42 : 0.55);

  const armMin = isShark ? -0.25 : isCroc || isArach ? -0.8 : -2.1;
  const armMax = isShark ? 0.62 : isCroc || isArach ? 0.52 : 0.65;
  const loMin = isBiped ? -1.45 : isFrog ? -1.75 : isShark ? -0.1 : -0.6;
  const loMax = isShark ? 0.55 : isFrog ? 2.35 : 1.15;
  const legMin = isShark ? -0.2 : isFrog ? -1.75 : isArach ? -0.75 : -1.68;
  const legMax = isShark ? 0.62 : isFrog ? 0.55 : isArach ? 0.55 : 0.68;

  armLUp = c(armLUp, armMin, armMax);
  armRUp = c(armRUp, armMin, armMax);
  armLLo = c(armLLo, loMin, loMax);
  armRLo = c(armRLo, loMin, loMax);
  legLUp = c(legLUp, legMin, legMax);
  legRUp = c(legRUp, legMin, legMax);
  legLLo = c(legLLo, loMin, loMax);
  legRLo = c(legRLo, loMin, loMax);

  if (isShark) {
    wingFlap = c(wingFlap, -0.16, 0.16);
  }

  rig.bodyPivot.position.y = d(rig.bodyPivot.position.y, bodyY, speed, dt);
  rig.bodyPivot.rotation.x = d(rig.bodyPivot.rotation.x, bodyRotX, speed, dt);
  rig.bodyPivot.rotation.y = state === 'attack' && activeMove === 'OVERDRIVE' && rig.def.overdriveStyle === 'spin'
    ? bodyRotY
    : d(rig.bodyPivot.rotation.y, bodyRotY, speed, dt);
  rig.bodyPivot.rotation.z = d(rig.bodyPivot.rotation.z, bodyRotZ, speed, dt);

  rig.torso.rotation.x = d(rig.torso.rotation.x, torsoRotX, speed, dt);
  rig.torso.rotation.y = d(rig.torso.rotation.y, torsoRotY, speed, dt);
  rig.torso.rotation.z = d(rig.torso.rotation.z, torsoRotZ, speed, dt);
  rig.neck.rotation.x = d(rig.neck.rotation.x, neckRotX, speed, dt);
  rig.neck.rotation.y = d(rig.neck.rotation.y, neckRotY, speed, dt);
  rig.neck.rotation.z = d(rig.neck.rotation.z, neckRotZ, speed, dt);
  rig.jaw.rotation.x = d(rig.jaw.rotation.x, jawRotX, speed + 6, dt);

  rig.armL.upper.rotation.x = d(rig.armL.upper.rotation.x, armLUp, speed, dt);
  rig.armL.lower.rotation.x = d(rig.armL.lower.rotation.x, armLLo, speed, dt);
  rig.armR.upper.rotation.x = d(rig.armR.upper.rotation.x, armRUp, speed, dt);
  rig.armR.lower.rotation.x = d(rig.armR.lower.rotation.x, armRLo, speed, dt);
  rig.legL.upper.rotation.x = d(rig.legL.upper.rotation.x, legLUp, speed, dt);
  rig.legL.lower.rotation.x = d(rig.legL.lower.rotation.x, legLLo, speed, dt);
  rig.legR.upper.rotation.x = d(rig.legR.upper.rotation.x, legRUp, speed, dt);
  rig.legR.lower.rotation.x = d(rig.legR.lower.rotation.x, legRLo, speed, dt);

  // Tail wave propagation (strictly horizontal left-right swimming wave on Shark-Jaws!)
  const tailFreq = isShark ? (state === 'walk_f' || state === 'dash' ? 7.8 : 4.2) : 3.4;
  for (let i = 0; i < rig.tailSegments.length; i++) {
    const seg = rig.tailSegments[i];
    const phase = Math.sin(elapsed * tailFreq - i * (isShark ? 0.65 : 0.72));
    const amp = isShark ? (0.09 + i * 0.065) : 0.14;
    seg.rotation.y = d(seg.rotation.y, tailSway * (isShark ? 0.18 + i * 0.12 : 0.4 + i * 0.25) + phase * amp, isShark ? 14 : 10, dt);
  }
  for (let tIdx = 0; tIdx < rig.extraTails.length; tIdx++) {
    const chain = rig.extraTails[tIdx];
    const sign = tIdx === 0 ? -1 : 1;
    for (let i = 0; i < chain.length; i++) {
      chain[i].rotation.y = d(chain[i].rotation.y, sign * (i === 0 ? 0.56 : 0.12) + Math.sin(elapsed * 4 + i * 0.7) * 0.15, 10, dt);
    }
  }

  // Wing flap / Shark pectoral hydrofoil trim
  if (rig.wingL && rig.wingR) {
    rig.wingL.rotation.z = d(rig.wingL.rotation.z, wingFlap, 12, dt);
    rig.wingR.rotation.z = d(rig.wingR.rotation.z, -wingFlap, 12, dt);
  }

  // DYNAMIC PER-FRAME GROUNDING (Feet, claws, knuckles & serpent coil ALWAYS stay flush on y = 0!)
  const isAirborneAttack =
    state === 'attack' &&
    (activeMove === 'LAUNCHER' ||
      (activeMove === 'OVERDRIVE' &&
        (rig.def.overdriveStyle === 'aerial' ||
          isAvian ||
          (rig.def.overdriveStyle === 'slam' && stateTime < 0.35))));
  const isFrogWalkHop = isFrog && (state === 'walk_f' || state === 'walk_b');
  const shouldGround =
    !isHover &&
    !isAirborneAttack &&
    !isFrogWalkHop &&
    state !== 'launched' &&
    state !== 'knockdown' &&
    state !== 'ko' &&
    state !== 'grapple_victim' &&
    rig.groundedParts.length > 0;
  if (shouldGround) {
    rig.root.updateMatrixWorld(true);
    let minWorldY = Infinity;
    for (let i = 0; i < rig.groundedParts.length; i++) {
      rig.groundedParts[i].getWorldPosition(_tempPartBox.min);
      if (_tempPartBox.min.y < minWorldY) {
        minWorldY = _tempPartBox.min.y;
      }
    }
    if (Number.isFinite(minWorldY)) {
      const footErr = minWorldY - rig.root.position.y;
      const scaleY = Math.max(0.01, rig.root.scale.y);
      // Smoothly glue lowest contact point to ground plane so crouch/walk/idle never float or sink
      const correction = Math.min(1, dt * 32);
      rig.bodyPivot.position.y -= (footErr / scaleY) * correction;
    }
  }
}
