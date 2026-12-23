import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { updateMechaAnimation } from './animator';
import { ArenaBuild, buildArena } from './arenas';
import { sound } from './audio';
import { disposeMechaRig, MechaRig, buildMechaRig } from './mechaBuilder';
import { ARENAS_BY_ID, ROSTER_BY_ID } from './roster';
import { createContactShadowTexture } from './textures';
import {
  ArenaId,
  CalloutEvent,
  Difficulty,
  FighterDef,
  FighterState,
  GameMode,
  HudSnapshot,
  InputState,
  MoveId,
  MoveSpec,
  ScreenMode,
  TrainingAiMode,
} from './types';
import { VfxManager } from './vfx';

// Pre-allocated scratch vectors for zero-GC game loop
const _dir = new THREE.Vector3();
const _right = new THREE.Vector3();
const _mid = new THREE.Vector3();
const _camTarget = new THREE.Vector3();
const _camPos = new THREE.Vector3();
const _hitPos = new THREE.Vector3();
const _muzzlePos = new THREE.Vector3();
const _smokePos = new THREE.Vector3();

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

function buildMoveSpec(def: FighterDef, moveId: MoveId): MoveSpec {
  const spdMul = 1.18 - (def.stats.speed / 100) * 0.34; // faster fighters have shorter startup
  const pwrMul = 0.8 + (def.stats.power / 100) * 0.42;
  const rchAdd = ((def.stats.reach - 70) / 30) * 0.55;

  switch (moveId) {
    case 'LP':
      return {
        id: 'LP',
        label: 'Serangan Kiri',
        startup: 0.1 * spdMul,
        active: 0.11,
        recovery: 0.16 * spdMul,
        damage: Math.round(7 * pwrMul),
        hitHeight: 'high',
        range: 2.95 + rchAdd,
        pushback: 0.9,
        hitstun: 0.34,
        blockstun: 0.16,
        launchY: 0,
        energyGain: 7,
        forwardLunge: 1.6,
        shake: 0.12,
      };
    case 'RP':
      return {
        id: 'RP',
        label: 'Serangan Kanan',
        startup: 0.14 * spdMul,
        active: 0.12,
        recovery: 0.22 * spdMul,
        damage: Math.round(11 * pwrMul),
        hitHeight: 'mid',
        range: 3.15 + rchAdd,
        pushback: 1.4,
        hitstun: 0.42,
        blockstun: 0.22,
        launchY: 0,
        energyGain: 10,
        forwardLunge: 2.4,
        shake: 0.22,
      };
    case 'LK':
      return {
        id: 'LK',
        label: 'Tendangan Rendah',
        startup: 0.15 * spdMul,
        active: 0.12,
        recovery: 0.24 * spdMul,
        damage: Math.round(9 * pwrMul),
        hitHeight: 'low',
        range: 3.2 + rchAdd,
        pushback: 1.2,
        hitstun: 0.4,
        blockstun: 0.24,
        launchY: 0,
        energyGain: 8,
        forwardLunge: 2.1,
        shake: 0.18,
      };
    case 'RK':
      return {
        id: 'RK',
        label: 'Hentakan Berat',
        startup: 0.19 * spdMul,
        active: 0.14,
        recovery: 0.28 * spdMul,
        damage: Math.round(14 * pwrMul),
        hitHeight: 'mid',
        range: 3.45 + rchAdd,
        pushback: 2.1,
        hitstun: 0.48,
        blockstun: 0.26,
        launchY: 3.2,
        energyGain: 12,
        forwardLunge: 3.2,
        shake: 0.3,
      };
    case 'LAUNCHER':
      return {
        id: 'LAUNCHER',
        label: 'Pelontar (Launcher)',
        startup: 0.22 * spdMul,
        active: 0.15,
        recovery: 0.34 * spdMul,
        damage: Math.round(12 * pwrMul),
        hitHeight: 'mid',
        range: 3.25 + rchAdd,
        pushback: 1.1,
        hitstun: 0.85,
        blockstun: 0.28,
        launchY: 8.6,
        energyGain: 14,
        forwardLunge: 2.9,
        shake: 0.42,
      };
    case 'GRAPPLE':
      return {
        id: 'GRAPPLE',
        label: 'Bantingan',
        startup: 0.15,
        active: 0.16,
        recovery: 0.32,
        damage: Math.round(19 * pwrMul),
        hitHeight: 'throw',
        range: 2.85 + rchAdd * 0.4,
        pushback: 3.0,
        hitstun: 0.72,
        blockstun: 0,
        launchY: 4.5,
        energyGain: 15,
        forwardLunge: 2.6,
        shake: 0.52,
      };
    case 'OVERDRIVE':
      return {
        id: 'OVERDRIVE',
        label: def.overdriveName,
        startup: 0.34,
        active: 0.28,
        recovery: 0.4,
        damage: Math.round(30 * pwrMul),
        hitHeight: 'unblockable',
        range: def.overdriveStyle === 'beam' ? 9.5 : 5.4 + rchAdd,
        pushback: 4.2,
        hitstun: 0.95,
        blockstun: 0.4,
        launchY: 6.4,
        energyGain: 0,
        forwardLunge: def.overdriveStyle === 'beam' ? 0.5 : 7.5,
        shake: 0.78,
      };
  }
}

interface FighterRuntime {
  slot: 'p1' | 'p2';
  def: FighterDef;
  rig: MechaRig;
  shadow: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  yaw: number;
  hp: number;
  maxHp: number;
  hpTrail: number;
  energy: number;
  roundsWon: number;
  state: FighterState;
  stateTime: number;
  activeMove: MoveSpec | null;
  moveHitConnected: boolean;
  stunTimer: number;
  blockTapTimer: number; // for Parry window
  dashTimer: number;
  sidestepTimer: number;
  sidestepDir: number;
  hitFlash: number;
  smokeTimer: number;
  comboCount: number;
  comboDamage: number;
  comboResetTimer: number;
  lastMoveLabel: string;
  grappleEscapeTimer: number;
  grappleAttacker: FighterRuntime | null;
  isCounterOpen: boolean;
}

export class IronBeastEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;
  private maxAniso: number;
  private arena: ArenaBuild | null = null;
  private arenaId: ArenaId = 'neon_scrapyard';
  private vfx: VfxManager;
  private contactShadowTex: THREE.CanvasTexture;
  private contactShadowMat: THREE.MeshBasicMaterial;
  private contactShadowGeo: THREE.PlaneGeometry;

  private p1!: FighterRuntime;
  private p2!: FighterRuntime;
  private p1Id = 'liger-01';
  private p2Id = 'rex-omega';

  private screenMode: ScreenMode = 'menu';
  private previewSlot: 'p1' | 'p2' = 'p1';
  private gameMode: GameMode = 'arcade';
  private difficulty: Difficulty = 'normal';
  private trainingAi: TrainingAiMode = 'stand';
  private paused = false;

  // Round state
  private phase: 'intro' | 'fighting' | 'round_end' | 'match_end' = 'intro';
  private phaseTimer = 0;
  private roundNumber = 1;
  private roundBanner = '';
  private timer = 99;
  private winner: 'p1' | 'p2' | 'draw' | null = null;
  private hitstopTimer = 0;
  private shakeIntensity = 0;
  private cinematicTimer = 0;
  private cinematicFocus: THREE.Vector3 = new THREE.Vector3();

  // Match stats
  private p1Parries = 0;
  private p1MaxCombo = 0;
  private p1Overdrives = 0;

  // Inputs
  private input: InputState = {
    left: false,
    right: false,
    up: false,
    down: false,
    block: false,
    sidestepL: false,
    sidestepR: false,
  };
  private lastTapDir: 'left' | 'right' | null = null;
  private lastTapTime = 0;
  private lastBlockPress = false;
  private lastLpTime = 0;
  private lastLkTime = 0;

  // AI timers
  private aiDecisionTimer = 0;
  private aiMoveTimer = 0;
  private aiMoveAction: 'idle' | 'approach' | 'retreat' | 'block' | 'crouch_block' | 'sidestep_l' | 'sidestep_r' = 'idle';

  // HUD callouts
  private callouts: CalloutEvent[] = [];
  private calloutIdSeq = 1;
  private hudEmitTimer = 0;
  private onHudUpdate: (snap: HudSnapshot) => void;
  private onContextLost?: () => void;

  // Loop
  private frameId = 0;
  private lastTime = 0;
  private elapsed = 0;
  private disposed = false;
  private resizeObserver: ResizeObserver;

  constructor(
    container: HTMLElement,
    onHudUpdate: (snap: HudSnapshot) => void,
    onContextLost?: () => void,
  ) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.onContextLost = onContextLost;
    this.isSoftwareGl = detectSoftwareGl();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.maxAniso = Math.min(4, this.renderer.capabilities.getMaxAnisotropy());

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h);
    container.appendChild(this.renderer.domElement);

    this.renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.onContextLost?.();
    });

    this.scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(44, w / Math.max(1, h), 0.1, 260);
    this.camera.position.set(0, 4.2, 12.5);

    this.vfx = new VfxManager();
    this.scene.add(this.vfx.group);

    this.contactShadowTex = createContactShadowTexture();
    this.contactShadowGeo = new THREE.PlaneGeometry(3.8, 3.8);
    this.contactShadowGeo.rotateX(-Math.PI / 2);
    this.contactShadowMat = new THREE.MeshBasicMaterial({
      map: this.contactShadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.55,
    });

    this.loadArena(this.arenaId);
    this.p1 = this.createFighter('p1', this.p1Id, -3.2, 0);
    this.p2 = this.createFighter('p2', this.p2Id, 3.2, 0);
    this.faceOpponents();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('orientationchange', this.handleOrientationResize);
    document.addEventListener('fullscreenchange', this.handleOrientationResize);

    this.lastTime = performance.now();
    this.emitHud();
    this.tick();
  }

  private handleOrientationResize = () => {
    this.handleResize();
    window.setTimeout(() => this.handleResize(), 120);
    window.setTimeout(() => this.handleResize(), 320);
  };

  public forceResize() {
    this.handleOrientationResize();
  }

  private handleResize = () => {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    if (w <= 0 || h <= 0) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private createFighter(slot: 'p1' | 'p2', fighterId: string, x: number, z: number): FighterRuntime {
    const def = ROSTER_BY_ID[fighterId] || ROSTER_BY_ID['liger-01'];
    const rig = buildMechaRig(def, this.maxAniso, !this.isSoftwareGl);
    rig.root.position.set(x, 0, z);
    this.scene.add(rig.root);

    const shadow = new THREE.Mesh(this.contactShadowGeo, this.contactShadowMat);
    shadow.position.set(x, 0.02, z);
    shadow.scale.setScalar(def.proportions.scale * 0.92);
    this.scene.add(shadow);

    const maxHp = Math.round(145 + (def.stats.defense / 100) * 55);
    return {
      slot,
      def,
      rig,
      shadow,
      pos: new THREE.Vector3(x, 0, z),
      vel: new THREE.Vector3(),
      yaw: slot === 'p1' ? Math.PI / 2 : -Math.PI / 2,
      hp: maxHp,
      maxHp,
      hpTrail: maxHp,
      energy: 25,
      roundsWon: 0,
      state: 'idle',
      stateTime: 0,
      activeMove: null,
      moveHitConnected: false,
      stunTimer: 0,
      blockTapTimer: 0,
      dashTimer: 0,
      sidestepTimer: 0,
      sidestepDir: 0,
      hitFlash: 0,
      smokeTimer: 0,
      comboCount: 0,
      comboDamage: 0,
      comboResetTimer: 0,
      lastMoveLabel: '',
      grappleEscapeTimer: 0,
      grappleAttacker: null,
      isCounterOpen: false,
    };
  }

  private replaceFighter(slot: 'p1' | 'p2', fighterId: string) {
    const target = slot === 'p1' ? this.p1 : this.p2;
    const x = target ? target.pos.x : slot === 'p1' ? -3.2 : 3.2;
    const z = target ? target.pos.z : 0;
    if (target) {
      this.scene.remove(target.rig.root);
      this.scene.remove(target.shadow);
      disposeMechaRig(target.rig);
    }
    const created = this.createFighter(slot, fighterId, x, z);
    if (slot === 'p1') {
      this.p1Id = fighterId;
      this.p1 = created;
    } else {
      this.p2Id = fighterId;
      this.p2 = created;
    }
    this.faceOpponents();
  }

  public loadArena(arenaId: ArenaId) {
    if (this.arena) {
      this.scene.remove(this.arena.group);
      this.arena.dispose();
    }
    this.arenaId = arenaId;
    const def = ARENAS_BY_ID[arenaId];
    this.scene.background = new THREE.Color(def.fogColor);
    this.scene.fog = new THREE.FogExp2(def.fogColor, def.fogDensity);
    this.arena = buildArena(arenaId, this.maxAniso, this.isSoftwareGl);
    this.scene.add(this.arena.group);
    if (this.p1 && this.p2) {
      this.emitHud();
    }
  }

  // =========================================================================
  // PUBLIC API FOR REACT SHELL
  // =========================================================================
  public setScreenMode(mode: ScreenMode) {
    this.screenMode = mode;
    this.paused = false;
    if (mode === 'fighter_select') {
      this.p1.state = 'idle';
      this.p2.state = 'idle';
      this.p1.pos.set(-3.2, 0, 0);
      this.p2.pos.set(3.2, 0, 0);
      this.p1.rig.root.position.copy(this.p1.pos);
      this.p2.rig.root.position.copy(this.p2.pos);
      this.p1.shadow.position.set(this.p1.pos.x, 0.02, this.p1.pos.z);
      this.p2.shadow.position.set(this.p2.pos.x, 0.02, this.p2.pos.z);
      this.p1.rig.root.visible = this.previewSlot === 'p1';
      this.p1.shadow.visible = this.previewSlot === 'p1';
      this.p2.rig.root.visible = this.previewSlot === 'p2';
      this.p2.shadow.visible = this.previewSlot === 'p2';
    } else {
      this.p1.rig.root.visible = true;
      this.p1.shadow.visible = true;
      this.p2.rig.root.visible = true;
      this.p2.shadow.visible = true;
      this.faceOpponents();
    }
    this.emitHud();
  }

  public setPreviewSlot(slot: 'p1' | 'p2') {
    this.previewSlot = slot;
    if (this.screenMode === 'fighter_select') {
      this.p1.rig.root.visible = slot === 'p1';
      this.p1.shadow.visible = slot === 'p1';
      this.p2.rig.root.visible = slot === 'p2';
      this.p2.shadow.visible = slot === 'p2';
    }
  }

  public selectFighter(slot: 'p1' | 'p2', fighterId: string) {
    this.replaceFighter(slot, fighterId);
    if (this.screenMode === 'fighter_select') {
      this.p1.rig.root.visible = this.previewSlot === 'p1';
      this.p1.shadow.visible = this.previewSlot === 'p1';
      this.p2.rig.root.visible = this.previewSlot === 'p2';
      this.p2.shadow.visible = this.previewSlot === 'p2';
    }
    this.emitHud();
  }

  public setDifficulty(diff: Difficulty) {
    this.difficulty = diff;
    this.emitHud();
  }

  public setTrainingAi(mode: TrainingAiMode) {
    this.trainingAi = mode;
    this.emitHud();
  }

  public setPaused(p: boolean) {
    this.paused = p;
    this.emitHud();
  }

  public startMatch(mode: GameMode, difficulty?: Difficulty, arenaId?: ArenaId) {
    sound.unlock();
    this.gameMode = mode;
    if (difficulty) this.difficulty = difficulty;
    if (arenaId) this.loadArena(arenaId);
    this.p1.roundsWon = 0;
    this.p2.roundsWon = 0;
    this.p1Parries = 0;
    this.p1MaxCombo = 0;
    this.p1Overdrives = 0;
    this.roundNumber = 1;
    this.winner = null;
    this.paused = false;
    this.screenMode = 'fighting';
    this.p1.rig.root.visible = true;
    this.p1.shadow.visible = true;
    this.p2.rig.root.visible = true;
    this.p2.shadow.visible = true;
    this.resetRound();
  }

  private resetRound() {
    const resetOne = (f: FighterRuntime, x: number) => {
      f.pos.set(x, 0, 0);
      f.vel.set(0, 0, 0);
      f.hp = f.maxHp;
      f.hpTrail = f.maxHp;
      f.energy = this.gameMode === 'training' ? 100 : Math.max(25, f.energy * 0.5);
      f.state = 'idle';
      f.stateTime = 0;
      f.activeMove = null;
      f.moveHitConnected = false;
      f.stunTimer = 0;
      f.blockTapTimer = 0;
      f.dashTimer = 0;
      f.sidestepTimer = 0;
      f.hitFlash = 0;
      f.comboCount = 0;
      f.comboDamage = 0;
      f.comboResetTimer = 0;
      f.grappleEscapeTimer = 0;
      f.grappleAttacker = null;
      f.isCounterOpen = false;
      f.lastMoveLabel = '';
      f.rig.root.position.copy(f.pos);
      f.shadow.position.set(x, 0.02, 0);
    };
    const spawnHalf = Math.max(3.6, (this.p1.rig.bodyRadius + this.p2.rig.bodyRadius) * 0.5 + 1.15);
    resetOne(this.p1, -spawnHalf);
    resetOne(this.p2, spawnHalf);
    this.faceOpponents();
    this.callouts = [];
    this.timer = 99;
    this.phase = 'intro';
    this.phaseTimer = 1.65;
    this.roundBanner = this.gameMode === 'training' ? 'TRAINING' : `RONDE ${this.roundNumber}`;
    sound.roundBell();
    this.emitHud();
  }

  public setInputState(partial: Partial<InputState>) {
    const now = performance.now() / 1000;
    // Detect double-tap dash / backdash
    if (partial.left && !this.input.left) {
      if (this.lastTapDir === 'left' && now - this.lastTapTime < 0.28) {
        this.triggerDash(this.p1, 'left');
      }
      this.lastTapDir = 'left';
      this.lastTapTime = now;
    }
    if (partial.right && !this.input.right) {
      if (this.lastTapDir === 'right' && now - this.lastTapTime < 0.28) {
        this.triggerDash(this.p1, 'right');
      }
      this.lastTapDir = 'right';
      this.lastTapTime = now;
    }
    // Detect Parry window tap when block newly pressed
    if (partial.block && !this.lastBlockPress) {
      this.p1.blockTapTimer = 0.24;
    }
    if (typeof partial.block === 'boolean') {
      this.lastBlockPress = partial.block;
    }
    // Sidestep trigger
    if (partial.sidestepL && !this.input.sidestepL) {
      this.triggerSidestep(this.p1, -1);
    }
    if (partial.sidestepR && !this.input.sidestepR) {
      this.triggerSidestep(this.p1, 1);
    }
    Object.assign(this.input, partial);
  }

  public clearInputs() {
    this.input.left = false;
    this.input.right = false;
    this.input.up = false;
    this.input.down = false;
    this.input.block = false;
    this.input.sidestepL = false;
    this.input.sidestepR = false;
    this.lastBlockPress = false;
  }

  public triggerAction(action: MoveId | 'DASH_F' | 'DASH_B' | 'SIDE_L' | 'SIDE_R' | 'REFILL') {
    if (action === 'REFILL') {
      if (this.gameMode === 'training') {
        this.p1.hp = this.p1.maxHp;
        this.p2.hp = this.p2.maxHp;
        this.p1.energy = 100;
        this.p2.energy = 100;
        this.emitHud();
      }
      return;
    }
    if (this.screenMode !== 'fighting' || this.paused || this.phase !== 'fighting') return;

    // Grapple Escape tech if P1 is being grappled!
    if (this.p1.state === 'grapple_victim' && this.p1.grappleEscapeTimer > 0 && (action === 'GRAPPLE' || action === 'LP')) {
      this.breakGrapple(this.p1);
      return;
    }

    if (action === 'DASH_F') {
      this.triggerDash(this.p1, 'forward');
      return;
    }
    if (action === 'DASH_B') {
      this.triggerDash(this.p1, 'back');
      return;
    }
    if (action === 'SIDE_L') {
      this.triggerSidestep(this.p1, -1);
      return;
    }
    if (action === 'SIDE_R') {
      this.triggerSidestep(this.p1, 1);
      return;
    }

    // LP+LK simultaneous shortcut = Grapple
    const now = performance.now() / 1000;
    if (action === 'LP') {
      if (now - this.lastLkTime < 0.1) {
        this.startAttack(this.p1, 'GRAPPLE');
        return;
      }
      this.lastLpTime = now;
    } else if (action === 'LK') {
      if (now - this.lastLpTime < 0.1) {
        this.startAttack(this.p1, 'GRAPPLE');
        return;
      }
      this.lastLkTime = now;
    }

    // Up + RP or Up + RK triggers Launcher cleanly
    if ((action === 'RP' || action === 'RK') && this.input.up) {
      this.startAttack(this.p1, 'LAUNCHER');
      return;
    }
    this.startAttack(this.p1, action);
  }

  private pushCallout(text: string, side: 'p1' | 'p2' | 'center', tone: CalloutEvent['tone'], subtext?: string) {
    this.callouts.push({ id: this.calloutIdSeq++, text, subtext, side, tone });
    if (this.callouts.length > 3) this.callouts.shift();
  }

  private faceOpponents() {
    const dx = this.p2.pos.x - this.p1.pos.x;
    const dz = this.p2.pos.z - this.p1.pos.z;
    this.p1.yaw = Math.atan2(dx, dz);
    this.p2.yaw = Math.atan2(-dx, -dz);
    this.p1.rig.root.rotation.y = this.p1.yaw;
    this.p2.rig.root.rotation.y = this.p2.yaw;
  }

  private triggerDash(f: FighterRuntime, dir: 'left' | 'right' | 'forward' | 'back') {
    if (f.state !== 'idle' && f.state !== 'walk_f' && f.state !== 'walk_b' && f.state !== 'crouch') return;
    const opp = f.slot === 'p1' ? this.p2 : this.p1;
    _dir.subVectors(opp.pos, f.pos);
    _dir.y = 0;
    const len = _dir.length() || 1;
    _dir.divideScalar(len);

    let forward = true;
    if (dir === 'back') forward = false;
    else if (dir === 'forward') forward = true;
    else {
      // Determine whether screen-left/right is toward opponent
      const sign = dir === 'right' ? 1 : -1;
      forward = Math.sign(_dir.x) === sign;
    }

    const spd = 11.5 + (f.def.stats.speed / 100) * 5.2;
    f.vel.x = _dir.x * (forward ? spd : -spd * 0.92);
    f.vel.z = _dir.z * (forward ? spd : -spd * 0.92);
    f.state = forward ? 'dash' : 'backdash';
    f.stateTime = 0;
    f.dashTimer = 0.24;
    sound.servoDash();
    this.vfx.spawnSmoke(f.pos, 2, 1.0);
  }

  private triggerSidestep(f: FighterRuntime, side: -1 | 1) {
    if (f.state !== 'idle' && f.state !== 'walk_f' && f.state !== 'walk_b' && f.state !== 'crouch') return;
    const opp = f.slot === 'p1' ? this.p2 : this.p1;
    _dir.subVectors(opp.pos, f.pos);
    _dir.y = 0;
    _dir.normalize();
    _right.set(-_dir.z, 0, _dir.x);
    const spd = 8.8 + (f.def.stats.speed / 100) * 4.2;
    f.vel.x = _right.x * side * spd;
    f.vel.z = _right.z * side * spd;
    f.state = side < 0 ? 'sidestep_l' : 'sidestep_r';
    f.stateTime = 0;
    f.sidestepTimer = 0.34;
    f.sidestepDir = side;
    sound.servoDash();
    this.vfx.spawnSmoke(f.pos, 1, 0.7);
  }

  private startAttack(f: FighterRuntime, moveId: MoveId) {
    const canCancel =
      f.state === 'idle' ||
      f.state === 'walk_f' ||
      f.state === 'walk_b' ||
      f.state === 'dash' ||
      f.state === 'crouch' ||
      (f.state === 'attack' && f.moveHitConnected && f.stateTime > (f.activeMove?.startup ?? 0.2) + 0.08 && moveId !== f.activeMove?.id && moveId !== 'OVERDRIVE');
    if (!canCancel) return;
    if (moveId === 'OVERDRIVE') {
      if (f.energy < 100) return;
      f.energy = 0;
      if (f.slot === 'p1') this.p1Overdrives++;
      this.cinematicTimer = 0.88;
      this.cinematicFocus.copy(f.pos).add(new THREE.Vector3(0, 1.5, 0));
      sound.overdriveBlast();
      this.pushCallout(f.def.overdriveName.toUpperCase(), f.slot, 'amber', 'OVERDRIVE');
      this.vfx.spawnRing(new THREE.Vector3(f.pos.x, 1.3, f.pos.z), f.def.emissiveColor, 5.2, false, 0.55);
    } else {
      sound.swing(moveId === 'RK' || moveId === 'LAUNCHER' || moveId === 'GRAPPLE');
    }

    const spec = buildMoveSpec(f.def, moveId);
    f.state = 'attack';
    f.stateTime = 0;
    f.activeMove = spec;
    f.moveHitConnected = false;
    f.lastMoveLabel = spec.label;

    const opp = f.slot === 'p1' ? this.p2 : this.p1;
    _dir.subVectors(opp.pos, f.pos);
    _dir.y = 0;
    const dist = _dir.length() || 1;
    _dir.divideScalar(dist);
    f.vel.x = _dir.x * spec.forwardLunge;
    f.vel.z = _dir.z * spec.forwardLunge;
  }

  private breakGrapple(victim: FighterRuntime) {
    const atk = victim.grappleAttacker;
    if (!atk) return;
    victim.state = 'idle';
    victim.grappleEscapeTimer = 0;
    victim.grappleAttacker = null;
    atk.state = 'hitstun';
    atk.stunTimer = 0.35;
    atk.activeMove = null;
    _dir.subVectors(victim.pos, atk.pos).setY(0).normalize();
    victim.vel.copy(_dir).multiplyScalar(3.5);
    atk.vel.copy(_dir).multiplyScalar(-3.5);
    sound.parry();
    _hitPos.addVectors(victim.pos, atk.pos).multiplyScalar(0.5);
    _hitPos.y = 1.6;
    this.vfx.spawnRing(_hitPos, '#facc15', 3.4);
    this.pushCallout('GRAPPLE BREAK', victim.slot, 'cyan');
  }

  private resolveHit(atk: FighterRuntime, def: FighterRuntime, move: MoveSpec) {
    if (atk.moveHitConnected) return;
    const dist = Math.hypot(def.pos.x - atk.pos.x, def.pos.z - atk.pos.z);
    const minBodyDist = atk.rig.bodyRadius + def.rig.bodyRadius;
    const reachBuffer = move.id === 'OVERDRIVE' ? (atk.def.overdriveStyle === 'beam' ? 4.8 : 2.2) : move.id === 'GRAPPLE' ? 0.6 : Math.max(0.75, move.range - 2.35);
    const effectiveRange = Math.max(move.range, minBodyDist + reachBuffer);
    if (dist > effectiveRange) return;

    // Sidestep evasion against linear attacks
    if (
      def.sidestepTimer > 0.08 &&
      move.id !== 'OVERDRIVE' &&
      move.id !== 'LK' &&
      move.id !== 'RK'
    ) {
      atk.moveHitConnected = true;
      this.pushCallout('DODGE', def.slot, 'white', 'SIDESTEP');
      return;
    }

    atk.moveHitConnected = true;
    _dir.subVectors(def.pos, atk.pos).setY(0).normalize();
    _hitPos.addVectors(atk.pos, def.pos).multiplyScalar(0.5);
    _hitPos.y = move.hitHeight === 'low' ? 0.55 : def.pos.y + 1.55;

    // Special Overdrive VFX
    if (move.id === 'OVERDRIVE') {
      if (atk.def.overdriveStyle === 'beam') {
        atk.rig.muzzlePoint.getWorldPosition(_muzzlePos);
        this.vfx.spawnBeam(_muzzlePos, _hitPos, atk.def.emissiveColor, 0.56);
      }
      this.vfx.spawnRing(_hitPos, atk.def.emissiveColor, 6.2, false, 0.5);
      this.vfx.spawnSparks(_hitPos, 24, atk.def.emissiveColor, 13);
    }

    // Check Grapple (unblockable by normal guard, opens timed escape window)
    if (move.hitHeight === 'throw' && def.pos.y < 0.5 && def.state !== 'knockdown' && def.state !== 'ko') {
      sound.grappleLock();
      def.state = 'grapple_victim';
      def.stateTime = 0;
      def.grappleEscapeTimer = 0.42;
      def.grappleAttacker = atk;
      def.stunTimer = 0.65;
      this.pushCallout('BANTINGAN!', atk.slot, 'amber', 'Tekan G / LP untuk lepas');
      return;
    }

    // Check Parry / Perfect Guard (block pressed within 0.24s window!)
    const canDefend = def.pos.y < 0.25 && def.state !== 'hitstun' && def.state !== 'launched' && def.state !== 'knockdown' && def.state !== 'attack' && def.state !== 'ko';
    const isBlockingHigh = canDefend && (def.state === 'block_high' || (def.slot === 'p1' && (this.input.block || this.isHoldingBack(def)) && !this.input.down));
    const isBlockingLow = canDefend && (def.state === 'block_low' || (def.slot === 'p1' && this.input.block && this.input.down));

    if (canDefend && def.blockTapTimer > 0 && move.hitHeight !== 'unblockable' && move.hitHeight !== 'throw') {
      // PERFECT PARRY!
      def.state = 'parry';
      def.stateTime = 0;
      def.stunTimer = 0.2;
      def.blockTapTimer = 0;
      def.energy = Math.min(100, def.energy + 22);
      atk.state = 'hitstun';
      atk.stunTimer = 0.68;
      atk.isCounterOpen = true;
      atk.activeMove = null;
      atk.vel.copy(_dir).multiplyScalar(-4.2);
      if (def.slot === 'p1') this.p1Parries++;
      this.hitstopTimer = 0.14;
      this.shakeIntensity = 0.42;
      sound.parry();
      this.vfx.spawnRing(_hitPos, '#22d3ee', 4.6, false, 0.38);
      this.vfx.spawnSparks(_hitPos, 20, '#38bdf8', 12);
      this.pushCallout('PARRY!', def.slot, 'cyan', 'COUNTER OPEN');
      return;
    }

    // Check normal Guard (High/Mid blocked standing, Low blocked crouching)
    const blocked =
      move.hitHeight !== 'unblockable' &&
      move.hitHeight !== 'throw' &&
      ((move.hitHeight === 'low' && isBlockingLow) ||
        ((move.hitHeight === 'high' || move.hitHeight === 'mid') && isBlockingHigh));

    if (blocked) {
      sound.block();
      def.stunTimer = move.blockstun;
      def.state = move.hitHeight === 'low' ? 'block_low' : 'block_high';
      def.vel.copy(_dir).multiplyScalar(move.pushback * 1.4);
      const chip = move.id === 'RK' ? 2 : 0;
      if (chip > 0 && this.gameMode === 'arcade') def.hp = Math.max(1, def.hp - chip);
      def.energy = Math.min(100, def.energy + 5);
      atk.energy = Math.min(100, atk.energy + 4);
      this.vfx.spawnSparks(_hitPos, 7, '#e2e8f0', 6);
      this.hitstopTimer = 0.035;
      return;
    }

    // SOLID HIT!
    const wasCounter = def.state === 'attack' || def.isCounterOpen;
    const wasJuggle = def.pos.y > 0.3;
    let dmg = move.damage;
    if (wasCounter) dmg = Math.round(dmg * 1.25);
    if (wasJuggle) dmg = Math.round(dmg * Math.max(0.48, 1 - atk.comboCount * 0.1));

    // Apply damage
    def.hp = Math.max(0, def.hp - dmg);
    def.hitFlash = 1.0;
    def.isCounterOpen = false;
    atk.energy = Math.min(100, atk.energy + move.energyGain);
    def.energy = Math.min(100, def.energy + Math.round(move.energyGain * 0.65));

    // Combo tracking
    atk.comboCount++;
    atk.comboDamage += dmg;
    atk.comboResetTimer = 1.35;
    if (atk.slot === 'p1' && atk.comboCount > this.p1MaxCombo) {
      this.p1MaxCombo = atk.comboCount;
    }

    // Launch / Juggle / Stun physics
    const shouldLaunch = move.id === 'LAUNCHER' || move.id === 'OVERDRIVE' || (move.id === 'RK' && (wasCounter || wasJuggle)) || wasJuggle;
    if (shouldLaunch && move.launchY > 0) {
      def.state = 'launched';
      def.stateTime = 0;
      def.activeMove = null;
      def.vel.y = wasJuggle ? Math.max(4.8, move.launchY * 0.62) : move.launchY;
      def.vel.x = _dir.x * (move.pushback * 1.35);
      def.vel.z = _dir.z * (move.pushback * 1.35);
      if (move.id === 'LAUNCHER') {
        this.pushCallout('LAUNCHER!', atk.slot, 'amber', 'JUGGLE');
      }
      sound.hit('launcher');
    } else if (wasCounter) {
      def.state = 'hitstun';
      def.stateTime = 0;
      def.activeMove = null;
      def.stunTimer = move.hitstun * 1.35;
      def.vel.copy(_dir).multiplyScalar(move.pushback * 1.8);
      this.pushCallout('COUNTER HIT', atk.slot, 'red', `+25% DMG`);
      sound.hit('counter');
    } else {
      def.state = 'hitstun';
      def.stateTime = 0;
      def.activeMove = null;
      def.stunTimer = move.hitstun;
      def.vel.copy(_dir).multiplyScalar(move.pushback * 1.5);
      sound.hit(move.id === 'RK' || move.id === 'OVERDRIVE' ? 'heavy' : 'light');
    }

    this.hitstopTimer = move.id === 'OVERDRIVE' ? 0.14 : move.id === 'LAUNCHER' || wasCounter ? 0.085 : 0.048;
    this.shakeIntensity = Math.max(this.shakeIntensity, move.shake);
    this.vfx.spawnSparks(_hitPos, move.id === 'OVERDRIVE' ? 22 : 12, wasCounter ? '#ef4444' : '#fde047', 10);

    // Training auto-refill check happens on idle recovery
    if (def.hp <= 0 && this.gameMode === 'arcade') {
      this.finishRound(atk.slot);
    }
  }

  private isHoldingBack(f: FighterRuntime): boolean {
    if (f.slot !== 'p1') return false;
    const opp = this.p2;
    const dx = opp.pos.x - f.pos.x;
    if (dx > 0.1 && this.input.left) return true;
    if (dx < -0.1 && this.input.right) return true;
    return false;
  }

  private finishRound(winner: 'p1' | 'p2' | 'draw') {
    if (this.phase !== 'fighting') return;
    this.phase = 'round_end';
    this.phaseTimer = 2.6;
    this.hitstopTimer = 0.22;
    this.shakeIntensity = 0.72;
    sound.koDrop();

    if (winner === 'p1') {
      this.p1.roundsWon++;
      this.p1.state = 'victory';
      this.p2.state = 'ko';
      this.roundBanner = 'K.O.';
      this.pushCallout(this.p1.def.name.toUpperCase(), 'center', 'amber', 'MENANG RONDE');
    } else if (winner === 'p2') {
      this.p2.roundsWon++;
      this.p2.state = 'victory';
      this.p1.state = 'ko';
      this.roundBanner = 'K.O.';
      this.pushCallout(this.p2.def.name.toUpperCase(), 'center', 'red', 'MENANG RONDE');
    } else {
      this.roundBanner = 'TIME OVER';
    }
    this.emitHud();
  }

  private updateFighter(f: FighterRuntime, opp: FighterRuntime, dt: number) {
    f.stateTime += dt;
    f.hitFlash = Math.max(0, f.hitFlash - dt * 6);
    f.blockTapTimer = Math.max(0, f.blockTapTimer - dt);
    f.dashTimer = Math.max(0, f.dashTimer - dt);
    f.sidestepTimer = Math.max(0, f.sidestepTimer - dt);

    // Delayed damage trail bar
    f.hpTrail = THREE.MathUtils.damp(f.hpTrail, f.hp, 4.2, dt);

    // Combo reset
    if (f.comboResetTimer > 0) {
      f.comboResetTimer -= dt;
      if (f.comboResetTimer <= 0 && opp.state !== 'hitstun' && opp.state !== 'launched') {
        f.comboCount = 0;
        f.comboDamage = 0;
      }
    }

    // Low HP smoke plume (< 35% HP)
    if (f.hp > 0 && f.hp < f.maxHp * 0.35 && this.screenMode === 'fighting') {
      f.smokeTimer -= dt;
      if (f.smokeTimer <= 0) {
        f.smokeTimer = 0.24;
        f.rig.smokePoint.getWorldPosition(_smokePos);
        this.vfx.spawnSmoke(_smokePos, 1, 2.2);
      }
    }

    // Training auto-refill when opponent recovers
    if (this.gameMode === 'training' && f.slot === 'p2' && f.state === 'idle' && f.hp < f.maxHp) {
      f.hp = Math.min(f.maxHp, f.hp + dt * 110);
    }

    // State machine timers
    if (f.state === 'grapple_victim') {
      if (f.grappleEscapeTimer > 0) {
        f.grappleEscapeTimer -= dt;
        if (f.grappleEscapeTimer <= 0 && f.grappleAttacker) {
          // Execute throw slam damage!
          const atk = f.grappleAttacker;
          f.grappleAttacker = null;
          const dmg = atk.activeMove?.damage ?? 22;
          f.hp = Math.max(0, f.hp - dmg);
          f.hitFlash = 1.0;
          atk.comboCount++;
          atk.comboDamage += dmg;
          atk.comboResetTimer = 1.2;
          atk.energy = Math.min(100, atk.energy + 14);
          _dir.subVectors(f.pos, atk.pos).setY(0).normalize();
          f.state = 'launched';
          f.vel.set(_dir.x * 5.8, 5.4, _dir.z * 5.8);
          this.shakeIntensity = 0.65;
          sound.hit('heavy');
          this.vfx.spawnRing(new THREE.Vector3(f.pos.x, 0.25, f.pos.z), '#f97316', 4.5, true);
          if (f.hp <= 0 && this.gameMode === 'arcade') {
            this.finishRound(atk.slot);
          }
        }
      }
    } else if (f.state === 'attack' && f.activeMove) {
      const m = f.activeMove;
      if (f.stateTime >= m.startup && f.stateTime <= m.startup + m.active) {
        this.resolveHit(f, opp, m);
      }
      if (f.stateTime >= m.startup + m.active + m.recovery) {
        f.state = 'idle';
        f.activeMove = null;
      }
    } else if (f.state === 'hitstun' || f.state === 'parry') {
      f.stunTimer -= dt;
      if (f.stunTimer <= 0) {
        f.state = 'idle';
        f.isCounterOpen = false;
      }
    } else if (f.state === 'block_high' || f.state === 'block_low') {
      f.stunTimer -= dt;
      if (f.stunTimer <= 0 && f.slot === 'p1' && !this.input.block && !this.isHoldingBack(f)) {
        f.state = 'idle';
      } else if (f.stunTimer <= 0 && f.slot === 'p2') {
        f.state = 'idle';
      }
    } else if (f.state === 'dash' || f.state === 'backdash') {
      if (f.dashTimer <= 0) f.state = 'idle';
    } else if (f.state === 'sidestep_l' || f.state === 'sidestep_r') {
      if (f.sidestepTimer <= 0) f.state = 'idle';
    } else if (f.state === 'knockdown') {
      f.stunTimer -= dt;
      if (f.stunTimer <= 0 && f.hp > 0) {
        f.state = 'idle';
      }
    }

    // Gravity & airborne physics
    if (f.pos.y > 0 || f.vel.y > 0) {
      f.vel.y -= 21 * dt;
      f.pos.y += f.vel.y * dt;
      if (f.pos.y <= 0) {
        f.pos.y = 0;
        if (f.state === 'launched') {
          f.state = 'knockdown';
          f.stunTimer = 0.55;
          f.vel.y = 0;
          sound.hit('light');
          this.shakeIntensity = Math.max(this.shakeIntensity, 0.25);
          this.vfx.spawnSmoke(f.pos, 3, 1.2);
          if (f.hp <= 0) f.state = 'ko';
        } else {
          f.vel.y = 0;
        }
      }
    }

    // Velocity damping & ground integration
    f.pos.x += f.vel.x * dt;
    f.pos.z += f.vel.z * dt;
    const damp = f.state === 'dash' || f.state === 'backdash' || f.state === 'sidestep_l' || f.state === 'sidestep_r' ? 4.5 : 10.5;
    f.vel.x = THREE.MathUtils.damp(f.vel.x, 0, damp, dt);
    f.vel.z = THREE.MathUtils.damp(f.vel.z, 0, damp, dt);

    // Ring boundary clamp
    const ringR = (ARENAS_BY_ID[this.arenaId]?.ringRadius ?? 11.5) - 0.85;
    const rDist = Math.hypot(f.pos.x, f.pos.z);
    if (rDist > ringR) {
      const s = ringR / rDist;
      f.pos.x *= s;
      f.pos.z *= s;
    }

    // Sync mesh & grounded contact shadow
    f.rig.root.position.copy(f.pos);
    f.shadow.position.set(f.pos.x, 0.02, f.pos.z);
    const shScale = Math.max(0.45, (1 - f.pos.y * 0.1) * f.def.proportions.scale * 0.92);
    f.shadow.scale.setScalar(shScale);
    updateMechaAnimation(
      f.rig,
      f.state,
      f.activeMove?.id ?? null,
      f.stateTime,
      this.elapsed,
      dt,
      Boolean(f.def.extraFlags?.hover),
      f.hitFlash,
    );
  }

  private updatePlayerMovement(dt: number) {
    const f = this.p1;
    if (this.phase !== 'fighting') return;
    const canMove = f.state === 'idle' || f.state === 'walk_f' || f.state === 'walk_b' || f.state === 'crouch' || f.state === 'block_high' || f.state === 'block_low';
    if (!canMove) return;

    const opp = this.p2;
    const toOppX = opp.pos.x - f.pos.x;
    const toOppZ = opp.pos.z - f.pos.z;
    const len = Math.hypot(toOppX, toOppZ) || 1;
    const fx = toOppX / len;
    const fz = toOppZ / len;

    if (this.input.block) {
      f.state = this.input.down ? 'block_low' : 'block_high';
      return;
    }
    if (this.input.down) {
      f.state = 'crouch';
      return;
    }

    const moveX = (this.input.right ? 1 : 0) - (this.input.left ? 1 : 0);
    if (moveX !== 0) {
      const spd = 4.6 + (f.def.stats.speed / 100) * 2.5;
      // Align horizontal screen move along combat axis
      const dirSign = Math.sign(toOppX || 1);
      const isForward = moveX === dirSign;
      f.pos.x += fx * moveX * dirSign * spd * dt;
      f.pos.z += fz * moveX * dirSign * spd * dt;
      f.state = isForward ? 'walk_f' : 'walk_b';
    } else if (f.state === 'walk_f' || f.state === 'walk_b' || f.state === 'crouch' || f.state === 'block_high' || f.state === 'block_low') {
      f.state = 'idle';
    }
  }

  private updateAi(dt: number) {
    const ai = this.p2;
    const player = this.p1;
    if (this.phase !== 'fighting') return;

    // Training mode presets
    if (this.gameMode === 'training') {
      if (this.trainingAi === 'stand') {
        if (ai.state === 'block_high' || ai.state === 'block_low') ai.state = 'idle';
        return;
      }
      if (this.trainingAi === 'guard') {
        if (ai.state === 'idle' || ai.state === 'walk_f' || ai.state === 'walk_b') {
          ai.state = player.activeMove?.hitHeight === 'low' ? 'block_low' : 'block_high';
        }
        return;
      }
    }

    // Grapple break chance for AI
    if (ai.state === 'grapple_victim' && ai.grappleEscapeTimer > 0 && ai.grappleEscapeTimer < 0.25) {
      const breakChance = this.difficulty === 'hard' ? 0.35 : this.difficulty === 'normal' ? 0.16 : 0.05;
      if (Math.random() < breakChance * dt * 8) {
        this.breakGrapple(ai);
        return;
      }
    }

    const canAct = ai.state === 'idle' || ai.state === 'walk_f' || ai.state === 'walk_b' || ai.state === 'crouch';
    if (!canAct) return;

    const dx = player.pos.x - ai.pos.x;
    const dz = player.pos.z - ai.pos.z;
    const dist = Math.hypot(dx, dz) || 1;
    const fx = dx / dist;
    const fz = dz / dist;

    this.aiDecisionTimer -= dt;
    this.aiMoveTimer -= dt;

    const reaction = this.difficulty === 'hard' ? 0.22 : this.difficulty === 'normal' ? 0.42 : 0.72;
    const aggro = this.difficulty === 'hard' ? 0.8 : this.difficulty === 'normal' ? 0.58 : 0.36;

    // Reactive defense when player attacks up close
    if (player.state === 'attack' && dist < 4.1 && this.aiDecisionTimer < 0.15) {
      const guardChance = this.difficulty === 'hard' ? 0.62 : this.difficulty === 'normal' ? 0.38 : 0.16;
      if (Math.random() < guardChance) {
        ai.blockTapTimer = this.difficulty === 'hard' && Math.random() < 0.26 ? 0.24 : 0;
        ai.state = player.activeMove?.hitHeight === 'low' ? 'block_low' : 'block_high';
        ai.stunTimer = 0.28;
        this.aiDecisionTimer = reaction;
        return;
      }
    }

    const minBodyDist = this.p1.rig.bodyRadius + this.p2.rig.bodyRadius;
    const strikeRange = Math.max(3.35, minBodyDist + 0.85);
    const overdriveRange = ai.def.overdriveStyle === 'beam' ? Math.max(7.8, minBodyDist + 3.2) : Math.max(4.8, minBodyDist + 1.8);
    if (this.aiDecisionTimer <= 0) {
      this.aiDecisionTimer = reaction + Math.random() * 0.25;
      if (ai.energy >= 100 && dist < overdriveRange && Math.random() < aggro * 0.7) {
        this.startAttack(ai, 'OVERDRIVE');
        return;
      }
      if (dist < strikeRange) {
        const r = Math.random();
        if (r < aggro) {
          const pool: MoveId[] =
            this.difficulty === 'hard'
              ? ['LP', 'RP', 'LK', 'RK', 'LAUNCHER', 'GRAPPLE']
              : ['LP', 'RP', 'LK', 'RK', 'GRAPPLE'];
          this.startAttack(ai, pool[Math.floor(Math.random() * pool.length)]);
          return;
        }
        if (r < aggro + 0.22) {
          this.triggerSidestep(ai, Math.random() > 0.5 ? 1 : -1);
          return;
        }
        this.triggerDash(ai, 'back');
        return;
      } else if (dist > minBodyDist + 2.8 && Math.random() < aggro * 0.6) {
        this.triggerDash(ai, 'forward');
        return;
      }
    }

    if (this.aiMoveTimer <= 0) {
      this.aiMoveTimer = 0.4 + Math.random() * 0.4;
      if (dist > minBodyDist + 0.65) this.aiMoveAction = 'approach';
      else if (dist < minBodyDist + 0.15) this.aiMoveAction = Math.random() < 0.4 ? 'retreat' : 'idle';
      else this.aiMoveAction = Math.random() < 0.65 ? 'approach' : 'retreat';
    }

    const spd = (4.2 + (ai.def.stats.speed / 100) * 2.2) * (this.difficulty === 'easy' ? 0.78 : 1);
    if (this.aiMoveAction === 'approach') {
      ai.pos.x += fx * spd * dt;
      ai.pos.z += fz * spd * dt;
      ai.state = 'walk_f';
    } else if (this.aiMoveAction === 'retreat') {
      ai.pos.x -= fx * spd * 0.85 * dt;
      ai.pos.z -= fz * spd * 0.85 * dt;
      ai.state = 'walk_b';
    } else {
      ai.state = 'idle';
    }
  }

  private resolvePushbox() {
    // Allow clean aerial jumps to pass over a grounded opponent without invisible wall clipping
    const verticalOverlap =
      Math.abs(this.p1.pos.y - this.p2.pos.y) <
      Math.min(this.p1.rig.height, this.p2.rig.height) * 0.85;
    if (!verticalOverlap) return;

    const dx = this.p2.pos.x - this.p1.pos.x;
    const dz = this.p2.pos.z - this.p1.pos.z;
    const dist = Math.hypot(dx, dz) || 0.001;
    const minDist = this.p1.rig.bodyRadius + this.p2.rig.bodyRadius;
    if (dist < minDist) {
      const overlap = (minDist - dist) * 0.5;
      const nx = dx / dist;
      const nz = dz / dist;
      this.p1.pos.x -= nx * overlap;
      this.p1.pos.z -= nz * overlap;
      this.p2.pos.x += nx * overlap;
      this.p2.pos.z += nz * overlap;

      const ringR = (ARENAS_BY_ID[this.arenaId]?.ringRadius ?? 11.5) - 0.85;
      for (const f of [this.p1, this.p2]) {
        const rDist = Math.hypot(f.pos.x, f.pos.z);
        if (rDist > ringR) {
          const s = ringR / rDist;
          f.pos.x *= s;
          f.pos.z *= s;
        }
        f.rig.root.position.copy(f.pos);
        f.shadow.position.set(f.pos.x, 0.02, f.pos.z);
      }
    }
  }

  private updateCamera(dt: number) {
    const aspect = this.camera.aspect || 16 / 9;
    // Automatically pull camera back on narrow portrait or tight mobile screens
    const portraitScale = aspect < 1.0 ? THREE.MathUtils.clamp(1.22 / Math.max(aspect, 0.45), 1.0, 2.05) : aspect < 1.35 ? 1.15 : 1.0;
    const portraitHeightBoost = aspect < 1.0 ? (portraitScale - 1.0) * 1.45 : 0;

    if (this.screenMode === 'menu') {
      const ang = this.elapsed * 0.18;
      const dist = 12.2 * portraitScale;
      _camPos.set(Math.sin(ang) * dist, 4.4 + portraitHeightBoost, Math.cos(ang) * dist);
      _camTarget.set(0, 1.8, 0);
    } else if (this.screenMode === 'fighter_select') {
      const target = this.previewSlot === 'p1' ? this.p1 : this.p2;
      const ang = this.elapsed * 0.52;
      const dist = 5.6 * (aspect < 1.0 ? THREE.MathUtils.clamp(1.15 / Math.max(aspect, 0.5), 1.0, 1.65) : 1.0);
      _camPos.set(
        target.pos.x + Math.sin(ang) * dist,
        2.35 + target.def.proportions.scale * 0.55 + portraitHeightBoost * 0.5,
        target.pos.z + Math.cos(ang) * dist,
      );
      _camTarget.set(target.pos.x, 1.45 * target.def.proportions.scale, target.pos.z);
    } else if (this.screenMode === 'arena_select') {
      const ang = this.elapsed * 0.14;
      const dist = 18.5 * (aspect < 1.0 ? THREE.MathUtils.clamp(1.15 / Math.max(aspect, 0.5), 1.0, 1.55) : 1.0);
      _camPos.set(Math.sin(ang) * dist, 8.2 + portraitHeightBoost, Math.cos(ang) * dist);
      _camTarget.set(0, 1.2, 0);
    } else {
      // Dynamic Tekken-style combat camera tracking midpoint perpendicular to duel axis
      _mid.addVectors(this.p1.pos, this.p2.pos).multiplyScalar(0.5);
      const dist = Math.hypot(this.p2.pos.x - this.p1.pos.x, this.p2.pos.z - this.p1.pos.z);

      if (this.cinematicTimer > 0) {
        this.cinematicTimer -= dt;
        const zoomDist = 6.2 * portraitScale;
        _camPos.set(this.cinematicFocus.x - 1.2, 2.2 + portraitHeightBoost * 0.5, this.cinematicFocus.z + zoomDist);
        _camTarget.copy(this.cinematicFocus);
      } else {
        const dx = this.p2.pos.x - this.p1.pos.x;
        const dz = this.p2.pos.z - this.p1.pos.z;
        const len = Math.hypot(dx, dz) || 1;
        // Perpendicular camera vector (keeps P1 on left, P2 on right)
        let px = -dz / len;
        let pz = dx / len;
        if (pz < 0) {
          px = -px;
          pz = -pz;
        }
        const zoom = THREE.MathUtils.clamp((dist * 1.15 + 4.8) * portraitScale, 7.6 * portraitScale, 13.8 * portraitScale);
        const height = THREE.MathUtils.clamp(2.8 + dist * 0.12 + Math.max(this.p1.pos.y, this.p2.pos.y) * 0.35 + portraitHeightBoost * 0.7, 2.8, 7.8);
        _camPos.set(_mid.x + px * zoom + (dx / len) * 0.45, height, _mid.z + pz * zoom);
        _camTarget.set(_mid.x, 1.45 + Math.max(this.p1.pos.y, this.p2.pos.y) * 0.3, _mid.z);
      }
    }

    this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _camPos.x, 7.5, dt);
    this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _camPos.y, 7.5, dt);
    this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _camPos.z, 7.5, dt);

    // Apply decaying screen shake
    if (this.shakeIntensity > 0.005) {
      this.camera.position.x += (Math.random() - 0.5) * this.shakeIntensity * 0.9;
      this.camera.position.y += (Math.random() - 0.5) * this.shakeIntensity * 0.7;
      this.shakeIntensity = THREE.MathUtils.damp(this.shakeIntensity, 0, 12, dt);
    }

    this.camera.lookAt(_camTarget);
  }

  private updateArenaAtmosphere(dt: number) {
    if (!this.arena) return;
    if (this.arena.ambientParticles && this.arena.particleVelocities) {
      const attr = this.arena.ambientParticles.geometry.getAttribute('position') as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;
      const vel = this.arena.particleVelocities;
      const b = this.arena.particleBounds;
      for (let i = 0; i < arr.length; i += 3) {
        arr[i] += vel[i] * dt;
        arr[i + 1] += vel[i + 1] * dt;
        arr[i + 2] += vel[i + 2] * dt;
        if (arr[i + 1] > 11) arr[i + 1] = 0.2;
        if (arr[i + 1] < 0) arr[i + 1] = 10.5;
        if (arr[i] > b) arr[i] = -b;
        if (arr[i] < -b) arr[i] = b;
        if (arr[i + 2] > b) arr[i + 2] = -b;
        if (arr[i + 2] < -b) arr[i + 2] = b;
      }
      attr.needsUpdate = true;
    }
    for (let i = 0; i < this.arena.animatedProps.length; i++) {
      const item = this.arena.animatedProps[i];
      item.obj.position.y = item.baseY + Math.sin(this.elapsed * item.speed + i) * 0.25;
      item.obj.rotation.y += dt * 0.6;
    }
    this.arena.update(this.elapsed, dt);
  }

  private emitHud() {
    if (!this.p1 || !this.p2) return;
    this.onHudUpdate({
      phase: this.phase,
      roundNumber: this.roundNumber,
      roundBanner: this.roundBanner,
      timer: Math.ceil(Math.max(0, this.timer)),
      p1: {
        id: this.p1.def.id,
        name: this.p1.def.name,
        hp: this.p1.hp,
        maxHp: this.p1.maxHp,
        hpTrail: this.p1.hpTrail,
        energy: Math.floor(this.p1.energy),
        roundsWon: this.p1.roundsWon,
        comboCount: this.p1.comboCount,
        comboDamage: this.p1.comboDamage,
        state: this.p1.state,
        lastMove: this.p1.lastMoveLabel,
        grappleEscapeReady: this.p1.state === 'grapple_victim' && this.p1.grappleEscapeTimer > 0,
      },
      p2: {
        id: this.p2.def.id,
        name: this.p2.def.name,
        hp: this.p2.hp,
        maxHp: this.p2.maxHp,
        hpTrail: this.p2.hpTrail,
        energy: Math.floor(this.p2.energy),
        roundsWon: this.p2.roundsWon,
        comboCount: this.p2.comboCount,
        comboDamage: this.p2.comboDamage,
        state: this.p2.state,
        lastMove: this.p2.lastMoveLabel,
        grappleEscapeReady: this.p2.state === 'grapple_victim' && this.p2.grappleEscapeTimer > 0,
      },
      callouts: this.callouts.slice(),
      winner: this.winner,
      paused: this.paused,
      mode: this.gameMode,
      difficulty: this.difficulty,
      trainingAi: this.trainingAi,
      arenaName: ARENAS_BY_ID[this.arenaId].name,
      arenaId: this.arenaId,
      matchStats: {
        p1Parries: this.p1Parries,
        p1MaxCombo: this.p1MaxCombo,
        p1Overdrives: this.p1Overdrives,
      },
    });
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl.fenceSync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = () => {
    if (this.disposed) return;
    const now = performance.now();
    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(0.05, Math.max(0.001, rawDt));

    if (!this.paused) {
      this.elapsed += dt;
      this.updateArenaAtmosphere(dt);

      if (this.screenMode === 'fighting') {
        if (this.hitstopTimer > 0) {
          this.hitstopTimer -= dt;
        } else {
          if (this.phase === 'intro') {
            this.phaseTimer -= dt;
            if (this.phaseTimer < 0.7 && this.roundBanner !== 'FIGHT!') {
              this.roundBanner = 'FIGHT!';
              this.emitHud();
            }
            if (this.phaseTimer <= 0) {
              this.phase = 'fighting';
              this.roundBanner = '';
              this.emitHud();
            }
          } else if (this.phase === 'fighting') {
            if (this.gameMode === 'arcade') {
              this.timer -= dt;
              if (this.timer <= 0) {
                this.timer = 0;
                if (this.p1.hp > this.p2.hp) this.finishRound('p1');
                else if (this.p2.hp > this.p1.hp) this.finishRound('p2');
                else this.finishRound('draw');
              }
            }
            this.updatePlayerMovement(dt);
            this.updateAi(dt);
          } else if (this.phase === 'round_end') {
            this.phaseTimer -= dt;
            if (this.phaseTimer <= 0) {
              if (this.p1.roundsWon >= 2) {
                this.winner = 'p1';
                this.phase = 'match_end';
                this.roundBanner = 'VICTORY';
                this.emitHud();
              } else if (this.p2.roundsWon >= 2) {
                this.winner = 'p2';
                this.phase = 'match_end';
                this.roundBanner = 'DEFEAT';
                this.emitHud();
              } else {
                this.roundNumber++;
                this.resetRound();
              }
            }
          }

          this.updateFighter(this.p1, this.p2, dt);
          this.updateFighter(this.p2, this.p1, dt);
          this.resolvePushbox();
          this.faceOpponents();
        }
      } else {
        // Showcase idle breathing & tail sway
        updateMechaAnimation(this.p1.rig, 'idle', null, this.elapsed, this.elapsed, dt, Boolean(this.p1.def.extraFlags?.hover), 0);
        updateMechaAnimation(this.p2.rig, 'idle', null, this.elapsed, this.elapsed, dt, Boolean(this.p2.def.extraFlags?.hover), 0);
      }

      this.vfx.update(dt, this.camera.position);
      this.updateCamera(dt);
    }

    this.renderer.render(this.scene, this.camera);

    // Emit HUD at ~20 Hz for silky-smooth bars without excessive React re-renders
    this.hudEmitTimer += dt;
    if (this.hudEmitTimer >= 0.05) {
      this.hudEmitTimer = 0;
      if (this.screenMode === 'fighting') {
        this.emitHud();
      }
    }

    if (this.isSoftwareGl) this.afterDraw(this.tick);
    else this.frameId = requestAnimationFrame(this.tick);
  };

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('orientationchange', this.handleOrientationResize);
    document.removeEventListener('fullscreenchange', this.handleOrientationResize);
    this.resizeObserver.disconnect();
    if (this.arena) this.arena.dispose();
    if (this.p1) disposeMechaRig(this.p1.rig);
    if (this.p2) disposeMechaRig(this.p2.rig);
    this.vfx.dispose();
    this.contactShadowTex.dispose();
    this.contactShadowGeo.dispose();
    this.contactShadowMat.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
