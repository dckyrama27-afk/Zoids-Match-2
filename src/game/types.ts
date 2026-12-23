export type FighterCategory =
  | 'Predator Darat'
  | 'Raksasa & Tank'
  | 'Reptil & Amphibi'
  | 'Serangga & Arthropoda'
  | 'Udara & Laut Adaptif';

export type ChassisType = 'quadruped' | 'biped' | 'reptile' | 'insectoid' | 'avian';

export type HeadShape =
  | 'lion'
  | 'saber'
  | 'wolf'
  | 'panther'
  | 'bear'
  | 'hyena'
  | 'fox'
  | 'wolverine'
  | 'gorilla'
  | 'rhino'
  | 'mammoth'
  | 'bull'
  | 'hippo'
  | 'boar'
  | 'trex'
  | 'raptor'
  | 'croc'
  | 'cobra'
  | 'komodo'
  | 'turtle'
  | 'frog'
  | 'scorpion'
  | 'mantis'
  | 'beetle'
  | 'spider'
  | 'eagle'
  | 'owl'
  | 'shark'
  | 'stag'
  | 'kangaroo';

export type WeaponType =
  | 'shoulder_blades'
  | 'dual_fangs'
  | 'energy_claws'
  | 'stealth_blades'
  | 'piston_fists'
  | 'jaw_crusher'
  | 'plasma_tails'
  | 'titanium_claws'
  | 'reactor_fists'
  | 'drill_horn'
  | 'tusk_cannon'
  | 'magma_horns'
  | 'hydraulic_jaw'
  | 'chainsaw_tusks'
  | 'chest_cannon'
  | 'sickle_talons'
  | 'spiked_tail'
  | 'venom_hood'
  | 'thermal_tail'
  | 'fortress_shell'
  | 'shock_tongue'
  | 'laser_stinger'
  | 'twin_scythes'
  | 'sky_horn'
  | 'web_emitters'
  | 'jet_wings'
  | 'silent_wings'
  | 'saw_fin'
  | 'antler_arcs'
  | 'spring_legs';

export type OverdriveStyle = 'beam' | 'slash' | 'slam' | 'charge' | 'spin' | 'grab' | 'aerial';

export interface FighterStats {
  power: number;   // 1-100
  speed: number;   // 1-100
  defense: number; // 1-100
  reach: number;   // 1-100
}

export interface FighterProportions {
  scale: number;
  bodyLength: number;
  bodyWidth: number;
  bodyHeight: number;
  legLength: number;
  armLength: number;
  headScale: number;
  tailLength: number;
  shoulderWidth: number;
  neckLength: number;
}

export interface FighterDef {
  id: string;
  index: number;
  name: string;
  animal: string;
  category: FighterCategory;
  archetypeLabel: string;
  chassis: ChassisType;
  headShape: HeadShape;
  weapon: WeaponType;
  overdriveName: string;
  overdriveStyle: OverdriveStyle;
  description: string;
  stats: FighterStats;
  primaryColor: string;
  secondaryColor: string;
  frameColor: string;
  accentColor: string;
  emissiveColor: string;
  armorRoughness: number;
  armorMetalness: number;
  proportions: FighterProportions;
  extraFlags?: {
    hasMane?: boolean;
    hasWings?: boolean;
    hasShell?: boolean;
    hasDorsalFin?: boolean;
    hasTails3?: boolean;
    hasHood?: boolean;
    hasAntlers?: boolean;
    hasPincers?: boolean;
    hover?: boolean;
    quadArms?: boolean;
  };
}

export type ArenaId =
  | 'neon_scrapyard'
  | 'desert_canyon'
  | 'arctic_glacier'
  | 'sunken_ruin'
  | 'volcanic_forge'
  | 'sky_carrier';

export interface ArenaDef {
  id: ArenaId;
  name: string;
  subtitle: string;
  themeColor: string;
  secondaryTheme: string;
  skyTop: string;
  skyBottom: string;
  fogColor: string;
  fogDensity: number;
  ringRadius: number;
}

export type GameMode = 'arcade' | 'training';
export type Difficulty = 'easy' | 'normal' | 'hard';
export type TrainingAiMode = 'stand' | 'guard' | 'attack';

export type ScreenMode = 'menu' | 'fighter_select' | 'arena_select' | 'fighting' | 'match_end';

export type MoveId = 'LP' | 'RP' | 'LK' | 'RK' | 'LAUNCHER' | 'GRAPPLE' | 'OVERDRIVE';

export type HitHeight = 'high' | 'mid' | 'low' | 'throw' | 'unblockable';

export interface MoveSpec {
  id: MoveId;
  label: string;
  startup: number;   // seconds
  active: number;    // seconds
  recovery: number;  // seconds
  damage: number;
  hitHeight: HitHeight;
  range: number;
  pushback: number;
  hitstun: number;
  blockstun: number;
  launchY: number;
  energyGain: number;
  forwardLunge: number;
  shake: number;
}

export type FighterState =
  | 'idle'
  | 'walk_f'
  | 'walk_b'
  | 'dash'
  | 'backdash'
  | 'sidestep_l'
  | 'sidestep_r'
  | 'crouch'
  | 'block_high'
  | 'block_low'
  | 'parry'
  | 'attack'
  | 'grapple_victim'
  | 'hitstun'
  | 'launched'
  | 'knockdown'
  | 'victory'
  | 'ko';

export interface CalloutEvent {
  id: number;
  text: string;
  subtext?: string;
  side: 'p1' | 'p2' | 'center';
  tone: 'amber' | 'cyan' | 'red' | 'white';
}

export interface HudSnapshot {
  phase: 'intro' | 'fighting' | 'round_end' | 'match_end';
  roundNumber: number;
  roundBanner: string;
  timer: number;
  p1: {
    id: string;
    name: string;
    hp: number;
    maxHp: number;
    hpTrail: number;
    energy: number;
    roundsWon: number;
    comboCount: number;
    comboDamage: number;
    state: FighterState;
    lastMove: string;
    grappleEscapeReady: boolean;
  };
  p2: {
    id: string;
    name: string;
    hp: number;
    maxHp: number;
    hpTrail: number;
    energy: number;
    roundsWon: number;
    comboCount: number;
    comboDamage: number;
    state: FighterState;
    lastMove: string;
    grappleEscapeReady: boolean;
  };
  callouts: CalloutEvent[];
  winner: 'p1' | 'p2' | 'draw' | null;
  paused: boolean;
  mode: GameMode;
  difficulty: Difficulty;
  trainingAi: TrainingAiMode;
  arenaName: string;
  arenaId: ArenaId;
  matchStats: {
    p1Parries: number;
    p1MaxCombo: number;
    p1Overdrives: number;
  };
}

export interface InputState {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  block: boolean;
  sidestepL: boolean;
  sidestepR: boolean;
}
