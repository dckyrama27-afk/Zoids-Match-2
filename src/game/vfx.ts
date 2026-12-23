import * as THREE from 'three';

interface ParticleItem {
  active: boolean;
  life: number;
  maxLife: number;
  vel: THREE.Vector3;
  gravity: number;
  scale0: number;
  scaleEnd: number;
  mesh: THREE.Mesh;
}

interface RingEffect {
  active: boolean;
  life: number;
  maxLife: number;
  maxScale: number;
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
}

const _tmpV = new THREE.Vector3();

/**
 * Zero-GC pooled VFX manager for hit sparks, parry cyan flashes, smoke, dash dust, shockwaves, and overdrive beams.
 */
export class VfxManager {
  public group = new THREE.Group();
  private sparks: ParticleItem[] = [];
  private smoke: ParticleItem[] = [];
  private rings: RingEffect[] = [];
  private beamMesh: THREE.Mesh;
  private beamMat: THREE.MeshBasicMaterial;
  private beamLife = 0;
  private beamMaxLife = 0.45;

  private geos: THREE.BufferGeometry[] = [];
  private mats: THREE.Material[] = [];

  constructor() {
    const sparkGeo = new THREE.BoxGeometry(0.08, 0.08, 0.36);
    const goldMat = new THREE.MeshBasicMaterial({ color: '#fde047' });
    const cyanMat = new THREE.MeshBasicMaterial({ color: '#22d3ee' });
    const orangeMat = new THREE.MeshBasicMaterial({ color: '#fb923c' });
    this.geos.push(sparkGeo);
    this.mats.push(goldMat, cyanMat, orangeMat);

    for (let i = 0; i < 64; i++) {
      const m = new THREE.Mesh(sparkGeo, i % 3 === 0 ? goldMat : i % 3 === 1 ? cyanMat : orangeMat);
      m.visible = false;
      this.group.add(m);
      this.sparks.push({
        active: false,
        life: 0,
        maxLife: 0.4,
        vel: new THREE.Vector3(),
        gravity: 18,
        scale0: 1,
        scaleEnd: 0.1,
        mesh: m,
      });
    }

    const smokeGeo = new THREE.DodecahedronGeometry(0.28, 0);
    const smokeMat = new THREE.MeshBasicMaterial({
      color: '#475569',
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });
    this.geos.push(smokeGeo);
    this.mats.push(smokeMat);

    for (let i = 0; i < 28; i++) {
      const m = new THREE.Mesh(smokeGeo, smokeMat);
      m.visible = false;
      this.group.add(m);
      this.smoke.push({
        active: false,
        life: 0,
        maxLife: 0.85,
        vel: new THREE.Vector3(),
        gravity: -1.6,
        scale0: 0.65,
        scaleEnd: 2.1,
        mesh: m,
      });
    }

    const ringGeo = new THREE.RingGeometry(0.45, 0.68, 28);
    this.geos.push(ringGeo);
    for (let i = 0; i < 8; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: '#22d3ee',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
      });
      this.mats.push(mat);
      const m = new THREE.Mesh(ringGeo, mat);
      m.visible = false;
      this.group.add(m);
      this.rings.push({ active: false, life: 0, maxLife: 0.35, maxScale: 3.5, mesh: m, mat });
    }

    // Reusable Overdrive Energy Beam Cylinder
    const beamGeo = new THREE.CylinderGeometry(0.42, 0.24, 1, 14, 1, true);
    beamGeo.rotateX(Math.PI / 2);
    beamGeo.translate(0, 0, 0.5);
    this.geos.push(beamGeo);
    this.beamMat = new THREE.MeshBasicMaterial({
      color: '#38bdf8',
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.mats.push(this.beamMat);
    this.beamMesh = new THREE.Mesh(beamGeo, this.beamMat);
    this.beamMesh.visible = false;
    this.group.add(this.beamMesh);
  }

  public spawnSparks(pos: THREE.Vector3, count: number, colorHex: string, speed = 8.5) {
    let spawned = 0;
    for (let i = 0; i < this.sparks.length && spawned < count; i++) {
      const s = this.sparks[i];
      if (s.active) continue;
      s.active = true;
      s.life = 0;
      s.maxLife = 0.22 + Math.random() * 0.24;
      s.gravity = 16;
      s.scale0 = 0.9 + Math.random() * 0.8;
      s.scaleEnd = 0.05;
      s.mesh.visible = true;
      s.mesh.position.copy(pos);
      const mat = s.mesh.material as THREE.MeshBasicMaterial;
      mat.color.set(colorHex);
      s.vel.set(
        (Math.random() - 0.5) * speed * 1.4,
        1.8 + Math.random() * speed * 0.85,
        (Math.random() - 0.5) * speed * 1.4,
      );
      _tmpV.copy(pos).add(s.vel);
      s.mesh.lookAt(_tmpV);
      spawned++;
    }
  }

  public spawnSmoke(pos: THREE.Vector3, count = 2, upward = 2.0) {
    let spawned = 0;
    for (let i = 0; i < this.smoke.length && spawned < count; i++) {
      const p = this.smoke[i];
      if (p.active) continue;
      p.active = true;
      p.life = 0;
      p.maxLife = 0.6 + Math.random() * 0.45;
      p.gravity = -upward;
      p.scale0 = 0.48;
      p.scaleEnd = 1.9 + Math.random() * 0.6;
      p.mesh.visible = true;
      p.mesh.position.set(pos.x + (Math.random() - 0.5) * 0.4, pos.y, pos.z + (Math.random() - 0.5) * 0.4);
      p.vel.set((Math.random() - 0.5) * 1.2, 0.5 + Math.random() * 0.8, (Math.random() - 0.5) * 1.2);
      spawned++;
    }
  }

  public spawnRing(pos: THREE.Vector3, colorHex: string, maxScale = 4.0, horizontal = false, maxLife = 0.34) {
    for (let i = 0; i < this.rings.length; i++) {
      const r = this.rings[i];
      if (r.active) continue;
      r.active = true;
      r.life = 0;
      r.maxLife = maxLife;
      r.maxScale = maxScale;
      r.mat.color.set(colorHex);
      r.mat.opacity = 0.92;
      r.mesh.visible = true;
      r.mesh.position.copy(pos);
      r.mesh.scale.setScalar(0.35);
      if (horizontal) {
        r.mesh.rotation.set(-Math.PI / 2, 0, 0);
      } else {
        r.mesh.rotation.set(0, 0, 0);
      }
      return;
    }
  }

  public spawnBeam(from: THREE.Vector3, to: THREE.Vector3, colorHex: string, duration = 0.48) {
    this.beamMat.color.set(colorHex);
    this.beamMat.opacity = 0.92;
    this.beamLife = 0;
    this.beamMaxLife = duration;
    this.beamMesh.visible = true;
    this.beamMesh.position.copy(from);
    const dist = Math.max(1.2, from.distanceTo(to) + 1.2);
    this.beamMesh.scale.set(1.25, 1.25, dist);
    this.beamMesh.lookAt(to);
  }

  public update(dt: number, cameraPos: THREE.Vector3) {
    for (let i = 0; i < this.sparks.length; i++) {
      const s = this.sparks[i];
      if (!s.active) continue;
      s.life += dt;
      if (s.life >= s.maxLife) {
        s.active = false;
        s.mesh.visible = false;
        continue;
      }
      s.vel.y -= s.gravity * dt;
      s.mesh.position.addScaledVector(s.vel, dt);
      const t = s.life / s.maxLife;
      const sc = THREE.MathUtils.lerp(s.scale0, s.scaleEnd, t);
      s.mesh.scale.set(sc, sc, sc * 1.4);
      _tmpV.copy(s.mesh.position).add(s.vel);
      s.mesh.lookAt(_tmpV);
    }

    for (let i = 0; i < this.smoke.length; i++) {
      const p = this.smoke[i];
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      p.vel.y -= p.gravity * dt * 0.4;
      p.mesh.position.addScaledVector(p.vel, dt);
      const t = p.life / p.maxLife;
      p.mesh.scale.setScalar(THREE.MathUtils.lerp(p.scale0, p.scaleEnd, t));
    }

    for (let i = 0; i < this.rings.length; i++) {
      const r = this.rings[i];
      if (!r.active) continue;
      r.life += dt;
      if (r.life >= r.maxLife) {
        r.active = false;
        r.mesh.visible = false;
        continue;
      }
      const t = r.life / r.maxLife;
      const eased = 1 - Math.pow(1 - t, 3);
      r.mesh.scale.setScalar(THREE.MathUtils.lerp(0.35, r.maxScale, eased));
      r.mat.opacity = (1 - t) * 0.92;
      if (Math.abs(r.mesh.rotation.x) < 0.1) {
        r.mesh.lookAt(cameraPos);
      }
    }

    if (this.beamMesh.visible) {
      this.beamLife += dt;
      if (this.beamLife >= this.beamMaxLife) {
        this.beamMesh.visible = false;
      } else {
        const t = this.beamLife / this.beamMaxLife;
        this.beamMat.opacity = (1 - t) * 0.92;
        const w = 1.45 * (1 - t * 0.65);
        this.beamMesh.scale.x = w;
        this.beamMesh.scale.y = w;
      }
    }
  }

  public dispose() {
    this.geos.forEach((g) => g.dispose());
    this.mats.forEach((m) => m.dispose());
  }
}
