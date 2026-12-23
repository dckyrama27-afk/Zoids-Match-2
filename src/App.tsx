import { MapPin, Maximize2, Minimize2, Shield, Smartphone, Swords, Users, Volume2, VolumeX } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ArenaSelect } from './components/ArenaSelect';
import { FightHud } from './components/FightHud';
import { RosterSelect } from './components/RosterSelect';
import { VirtualGamepad } from './components/VirtualGamepad';
import { sound } from './game/audio';
import { IronBeastEngine } from './game/engine';
import { ARENAS, ARENAS_BY_ID, ROSTER_BY_ID } from './game/roster';
import {
  ArenaId,
  Difficulty,
  HudSnapshot,
  InputState,
  MoveId,
  ScreenMode,
  TrainingAiMode,
} from './game/types';

function isTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(pointer: coarse)').matches ||
    'ontouchstart' in window ||
    window.innerWidth <= 900
  );
}

async function requestAppFullscreen(): Promise<void> {
  const el = document.documentElement as HTMLElement & {
    webkitRequestFullscreen?: () => Promise<void> | void;
  };
  try {
    if (el.requestFullscreen) {
      await el.requestFullscreen({ navigationUI: 'hide' } as FullscreenOptions);
    } else if (el.webkitRequestFullscreen) {
      await el.webkitRequestFullscreen();
    }
  } catch {
    // Fullscreen can be restricted in some browsers/iframes
  }
  try {
    const orient = screen.orientation as ScreenOrientation & {
      lock?: (orientation: string) => Promise<void>;
    };
    if (orient?.lock) {
      await orient.lock('landscape');
    }
  } catch {
    // Orientation lock is optional / unsupported on desktop or iOS Safari
  }
}

async function exitAppFullscreen(): Promise<void> {
  const doc = document as Document & {
    webkitExitFullscreen?: () => Promise<void> | void;
    webkitFullscreenElement?: Element | null;
  };
  try {
    if (doc.fullscreenElement && doc.exitFullscreen) {
      await doc.exitFullscreen();
    } else if (doc.webkitFullscreenElement && doc.webkitExitFullscreen) {
      await doc.webkitExitFullscreen();
    }
  } catch {
    // ignore
  }
  try {
    screen.orientation?.unlock?.();
  } catch {
    // ignore
  }
}

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<IronBeastEngine | null>(null);

  const [screen, setScreen] = useState<ScreenMode>('menu');
  const [p1Id, setP1Id] = useState('liger-01');
  const [p2Id, setP2Id] = useState('rex-omega');
  const [previewSlot, setPreviewSlot] = useState<'p1' | 'p2'>('p1');
  const [arenaId, setArenaId] = useState<ArenaId>('neon_scrapyard');
  const [randomArena, setRandomArena] = useState(false);
  const [difficulty, setDifficulty] = useState<Difficulty>('normal');
  const [muted, setMuted] = useState(false);
  const [contextLost, setContextLost] = useState(false);
  const [showKeyHints, setShowKeyHints] = useState(true);
  const [mobileMode, setMobileMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      const saved = window.localStorage.getItem('iba_mobile_mode');
      if (saved === '1') return true;
      if (saved === '0') return false;
    } catch {
      // ignore storage errors
    }
    return isTouchDevice();
  });
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showTouchPad, setShowTouchPad] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      const saved = window.localStorage.getItem('iba_mobile_mode');
      if (saved === '1') return true;
      if (saved === '0') return false;
    } catch {
      // ignore
    }
    return isTouchDevice();
  });

  const [hud, setHud] = useState<HudSnapshot>({
    phase: 'intro',
    roundNumber: 1,
    roundBanner: '',
    timer: 99,
    p1: {
      id: 'liger-01',
      name: 'Liger-01',
      hp: 187,
      maxHp: 187,
      hpTrail: 187,
      energy: 25,
      roundsWon: 0,
      comboCount: 0,
      comboDamage: 0,
      state: 'idle',
      lastMove: '',
      grappleEscapeReady: false,
    },
    p2: {
      id: 'rex-omega',
      name: 'Rex-Omega',
      hp: 195,
      maxHp: 195,
      hpTrail: 195,
      energy: 25,
      roundsWon: 0,
      comboCount: 0,
      comboDamage: 0,
      state: 'idle',
      lastMove: '',
      grappleEscapeReady: false,
    },
    callouts: [],
    winner: null,
    paused: false,
    mode: 'arcade',
    difficulty: 'normal',
    trainingAi: 'stand',
    arenaName: 'Neon Scrapyard',
    arenaId: 'neon_scrapyard',
    matchStats: { p1Parries: 0, p1MaxCombo: 0, p1Overdrives: 0 },
  });

  // Mount Three.js engine once
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;
    const engine = new IronBeastEngine(
      mount,
      (snap) => setHud(snap),
      () => setContextLost(true),
    );
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Sync fullscreen status and resize canvas smoothly
  useEffect(() => {
    const syncFs = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element | null };
      setIsFullscreen(Boolean(doc.fullscreenElement || doc.webkitFullscreenElement));
      engineRef.current?.forceResize();
    };
    document.addEventListener('fullscreenchange', syncFs);
    document.addEventListener('webkitfullscreenchange', syncFs);
    return () => {
      document.removeEventListener('fullscreenchange', syncFs);
      document.removeEventListener('webkitfullscreenchange', syncFs);
    };
  }, []);

  // Keyboard controls for fighting screen
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const engine = engineRef.current;
      if (!engine || screen !== 'fighting') return;

      const code = e.code;
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(code)) {
        e.preventDefault();
      }
      if (e.repeat && ['KeyJ', 'KeyK', 'KeyU', 'KeyI', 'KeyO', 'KeyG', 'KeyL', 'KeyQ', 'KeyE', 'KeyP', 'Escape'].includes(code)) {
        return;
      }

      sound.unlock();
      switch (code) {
        case 'KeyA':
        case 'ArrowLeft':
          engine.setInputState({ left: true });
          break;
        case 'KeyD':
        case 'ArrowRight':
          engine.setInputState({ right: true });
          break;
        case 'KeyW':
        case 'ArrowUp':
          engine.setInputState({ up: true });
          break;
        case 'KeyS':
        case 'ArrowDown':
          engine.setInputState({ down: true });
          break;
        case 'Space':
          engine.setInputState({ block: true });
          break;
        case 'KeyQ':
          engine.setInputState({ sidestepL: true });
          break;
        case 'KeyE':
          engine.setInputState({ sidestepR: true });
          break;
        case 'KeyJ':
          engine.triggerAction('LP');
          break;
        case 'KeyK':
          engine.triggerAction('RP');
          break;
        case 'KeyU':
          engine.triggerAction('LK');
          break;
        case 'KeyI':
          engine.triggerAction('RK');
          break;
        case 'KeyO':
          engine.triggerAction('LAUNCHER');
          break;
        case 'KeyG':
          engine.triggerAction('GRAPPLE');
          break;
        case 'KeyL':
          engine.triggerAction('OVERDRIVE');
          break;
        case 'Escape':
        case 'KeyP':
          setHud((prev) => {
            engine.setPaused(!prev.paused);
            return prev;
          });
          break;
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const engine = engineRef.current;
      if (!engine) return;
      switch (e.code) {
        case 'KeyA':
        case 'ArrowLeft':
          engine.setInputState({ left: false });
          break;
        case 'KeyD':
        case 'ArrowRight':
          engine.setInputState({ right: false });
          break;
        case 'KeyW':
        case 'ArrowUp':
          engine.setInputState({ up: false });
          break;
        case 'KeyS':
        case 'ArrowDown':
          engine.setInputState({ down: false });
          break;
        case 'Space':
          engine.setInputState({ block: false });
          break;
        case 'KeyQ':
          engine.setInputState({ sidestepL: false });
          break;
        case 'KeyE':
          engine.setInputState({ sidestepR: false });
          break;
      }
    };

    window.addEventListener('keydown', onKeyDown, { passive: false });
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [screen]);

  const navigate = (next: ScreenMode) => {
    sound.unlock();
    sound.uiClick();
    setScreen(next);
    engineRef.current?.setScreenMode(next);
  };

  const handleSelectFighter = (slot: 'p1' | 'p2', id: string) => {
    sound.unlock();
    sound.uiClick();
    if (slot === 'p1') setP1Id(id);
    else setP2Id(id);
    engineRef.current?.selectFighter(slot, id);
  };

  const handleChangePreviewSlot = (slot: 'p1' | 'p2') => {
    sound.uiClick();
    setPreviewSlot(slot);
    engineRef.current?.setPreviewSlot(slot);
  };

  const handleSelectArena = (id: ArenaId) => {
    sound.unlock();
    sound.uiClick();
    setArenaId(id);
    engineRef.current?.loadArena(id);
  };

  const handleStartFight = (mode: 'arcade' | 'training' = 'arcade') => {
    sound.unlock();
    sound.uiClick();
    let finalArena = arenaId;
    if (randomArena) {
      const pick = ARENAS[Math.floor(Math.random() * ARENAS.length)];
      finalArena = pick.id;
      setArenaId(pick.id);
    }
    setScreen('fighting');
    engineRef.current?.startMatch(mode, difficulty, finalArena);
  };

  const handleToggleMute = () => {
    const next = !muted;
    setMuted(next);
    sound.muted = next;
    if (!next) {
      sound.unlock();
      sound.uiClick();
    }
  };

  const handleTrainingAi = (mode: TrainingAiMode) => {
    sound.uiClick();
    engineRef.current?.setTrainingAi(mode);
  };

  const handleToggleFullscreen = async () => {
    sound.unlock();
    sound.uiClick();
    if (isFullscreen) {
      await exitAppFullscreen();
    } else {
      await requestAppFullscreen();
    }
    engineRef.current?.forceResize();
  };

  const handleToggleMobileMode = async () => {
    sound.unlock();
    sound.uiClick();
    const next = !mobileMode;
    setMobileMode(next);
    setShowTouchPad(next);
    try {
      window.localStorage.setItem('iba_mobile_mode', next ? '1' : '0');
    } catch {
      // ignore
    }
    if (next) {
      await requestAppFullscreen();
    } else {
      engineRef.current?.clearInputs();
      if (isFullscreen) {
        await exitAppFullscreen();
      }
    }
    engineRef.current?.forceResize();
  };

  const handlePlayInMobile = async () => {
    sound.unlock();
    sound.uiClick();
    setMobileMode(true);
    setShowTouchPad(true);
    try {
      window.localStorage.setItem('iba_mobile_mode', '1');
    } catch {
      // ignore
    }
    await requestAppFullscreen();
    engineRef.current?.forceResize();
    let finalArena = arenaId;
    if (randomArena) {
      const pick = ARENAS[Math.floor(Math.random() * ARENAS.length)];
      finalArena = pick.id;
      setArenaId(pick.id);
    }
    setScreen('fighting');
    engineRef.current?.startMatch('arcade', difficulty, finalArena);
  };

  const handlePadInput = useCallback((partial: Partial<InputState>) => {
    engineRef.current?.setInputState(partial);
  }, []);

  const handlePadAction = useCallback((act: MoveId | 'DASH_F' | 'DASH_B' | 'SIDE_L' | 'SIDE_R') => {
    sound.unlock();
    engineRef.current?.triggerAction(act);
  }, []);

  const p1Def = ROSTER_BY_ID[p1Id];
  const p2Def = ROSTER_BY_ID[p2Id];
  const arenaDef = ARENAS_BY_ID[arenaId];

  return (
    <div className="relative h-dvh w-screen overflow-hidden bg-[#080b10]">
      {/* Isolated Full-Viewport WebGL Canvas */}
      <div ref={canvasMountRef} className="fixed inset-0 h-full w-full" />

      {/* Graceful WebGL context-lost fallback */}
      {contextLost && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#080b10] p-6 text-center">
          <h2 className="font-display text-2xl font-bold text-amber-400">
            Konteks WebGL Terputus
          </h2>
          <p className="mt-2 max-w-sm text-sm text-slate-300">
            Browser menonaktifkan grafis 3D sementara. Muat ulang halaman untuk melanjutkan pertarungan.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-4 bg-amber-500 px-5 py-2.5 text-sm font-bold text-slate-950 cursor-pointer"
          >
            Muat Ulang
          </button>
        </div>
      )}

      {/* Subtle top-bottom edge readability scrim ONLY on Menu */}
      {screen === 'menu' && (
        <div className="pointer-events-none fixed inset-0 bg-gradient-to-t from-[#06090e]/85 via-transparent to-[#06090e]/60" />
      )}

      {/* ================= MAIN MENU ================= */}
      {screen === 'menu' && (
        <div className="safe-pad pointer-events-none fixed inset-0 z-20 flex flex-col justify-between sm:p-8">
          {/* Top Brand + Utility Controls */}
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-[10px] font-medium tracking-[0.18em] text-amber-400 sm:text-xs">
                PERTARUNGAN MECHA 3D
              </div>
              <h1 className="mt-0.5 font-display text-3xl font-bold tracking-tight text-white sm:mt-1 sm:text-6xl">
                Iron Beast Arena
              </h1>
              <p className="mt-0.5 text-xs text-slate-300 sm:mt-1 sm:text-sm">
                {p1Def.name} vs {p2Def.name} · {randomArena ? 'Arena Acak' : arenaDef.name}
                {mobileMode ? ' · Mode Mobile' : ''}
              </p>
            </div>
            <div className="pointer-events-auto flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleToggleMobileMode}
                aria-label="Toggle Mode Mobile"
                title={mobileMode ? 'Mode Mobile Aktif' : 'Aktifkan Mode Mobile'}
                className={`flex h-10 items-center gap-1.5 border px-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                  mobileMode
                    ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                    : 'border-white/20 bg-[#0b1018]/85 text-slate-200 hover:border-amber-400 hover:text-amber-300'
                }`}
              >
                <Smartphone className="h-4 w-4" />
                <span className="hidden sm:inline">{mobileMode ? 'Mobile ON' : 'Mobile'}</span>
              </button>
              <button
                type="button"
                onClick={handleToggleFullscreen}
                aria-label={isFullscreen ? 'Keluar layar penuh' : 'Layar penuh'}
                title={isFullscreen ? 'Keluar Fullscreen' : 'Layar Penuh'}
                className={`flex h-10 w-10 items-center justify-center border transition-colors cursor-pointer ${
                  isFullscreen
                    ? 'border-cyan-400 bg-cyan-500/20 text-cyan-300'
                    : 'border-white/20 bg-[#0b1018]/85 text-slate-200 hover:border-amber-400 hover:text-amber-300'
                }`}
              >
                {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={handleToggleMute}
                aria-label={muted ? 'Aktifkan suara' : 'Bisukan suara'}
                className="flex h-10 w-10 items-center justify-center border border-white/20 bg-[#0b1018]/85 text-slate-200 hover:border-amber-400 hover:text-amber-300 transition-colors cursor-pointer"
              >
                {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {/* Unified Bottom Command Dock (keeps 3D clash completely clear in center) */}
          <div className="pointer-events-auto mx-auto w-full max-w-[1040px] border border-white/15 bg-[#0a0f17]/88 p-3 sm:p-5">
            <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
              {/* Primary Action Row */}
              <div className="roster-scroll flex items-center gap-2 overflow-x-auto pb-0.5 sm:flex-wrap sm:overflow-visible sm:pb-0">
                <button
                  type="button"
                  onClick={() => handleStartFight('arcade')}
                  className="flex shrink-0 items-center gap-2 bg-amber-500 px-4 py-2.5 font-display text-xs font-bold tracking-wide text-slate-950 hover:bg-amber-400 transition-colors cursor-pointer whitespace-nowrap sm:px-6 sm:py-3 sm:text-sm"
                >
                  <Swords className="h-4 w-4" />
                  Arcade / VS AI
                </button>
                <button
                  type="button"
                  onClick={handlePlayInMobile}
                  className="flex shrink-0 items-center gap-2 border border-cyan-400/70 bg-cyan-500/20 px-4 py-2.5 font-display text-xs font-bold tracking-wide text-cyan-200 hover:bg-cyan-500 hover:text-slate-950 transition-colors cursor-pointer whitespace-nowrap sm:px-5 sm:py-3 sm:text-sm"
                >
                  <Smartphone className="h-4 w-4" />
                  Play In Mobile
                </button>
                <button
                  type="button"
                  onClick={() => handleStartFight('training')}
                  className="flex shrink-0 items-center gap-2 border border-white/20 bg-slate-800/85 px-3.5 py-2.5 text-xs font-semibold text-slate-100 hover:border-cyan-400 hover:text-cyan-300 transition-colors cursor-pointer whitespace-nowrap sm:px-4 sm:py-3 sm:text-sm"
                >
                  <Shield className="h-4 w-4" />
                  Training
                </button>
                <button
                  type="button"
                  onClick={() => navigate('fighter_select')}
                  className="flex shrink-0 items-center gap-2 border border-white/20 bg-slate-900/90 px-3.5 py-2.5 text-xs font-medium text-slate-100 hover:border-amber-400 transition-colors cursor-pointer whitespace-nowrap sm:px-4 sm:py-3 sm:text-sm"
                >
                  <Users className="h-4 w-4" />
                  Petarung (30)
                </button>
                <button
                  type="button"
                  onClick={() => navigate('arena_select')}
                  className="flex shrink-0 items-center gap-2 border border-white/20 bg-slate-900/90 px-3.5 py-2.5 text-xs font-medium text-slate-100 hover:border-amber-400 transition-colors cursor-pointer whitespace-nowrap sm:px-4 sm:py-3 sm:text-sm"
                >
                  <MapPin className="h-4 w-4" />
                  Arena (6)
                </button>
              </div>

              {/* AI Difficulty Segmented Switch */}
              <div className="flex items-center justify-between gap-2 sm:justify-start">
                <span className="text-xs text-slate-400">AI:</span>
                <div className="flex border border-white/15 bg-slate-950/80 p-0.5">
                  {(['easy', 'normal', 'hard'] as Difficulty[]).map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => {
                        sound.uiClick();
                        setDifficulty(d);
                        engineRef.current?.setDifficulty(d);
                      }}
                      className={`px-3 py-1 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap sm:py-1.5 ${
                        difficulty === d
                          ? 'bg-cyan-500 text-slate-950'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {d === 'easy' ? 'Easy' : d === 'normal' ? 'Normal' : 'Hard'}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================= FIGHTER SELECT (30 MECHA) ================= */}
      {screen === 'fighter_select' && (
        <RosterSelect
          p1Id={p1Id}
          p2Id={p2Id}
          activeSlot={previewSlot}
          onChangeSlot={handleChangePreviewSlot}
          onSelectFighter={handleSelectFighter}
          onStartFight={() => handleStartFight('arcade')}
          onGoArena={() => navigate('arena_select')}
          onBack={() => navigate('menu')}
        />
      )}

      {/* ================= ARENA SELECT (6 + RANDOM) ================= */}
      {screen === 'arena_select' && (
        <ArenaSelect
          selectedArenaId={arenaId}
          randomMode={randomArena}
          onSelectArena={handleSelectArena}
          onToggleRandom={setRandomArena}
          onStartFight={() => handleStartFight('arcade')}
          onBack={() => navigate('menu')}
        />
      )}

      {/* ================= FIGHTING HUD & VIRTUAL GAMEPAD ================= */}
      {screen === 'fighting' && (
        <>
          <FightHud
            hud={hud}
            muted={muted}
            mobileMode={mobileMode}
            isFullscreen={isFullscreen}
            showTouchPad={showTouchPad}
            showKeyHints={showKeyHints}
            onToggleMute={handleToggleMute}
            onTogglePause={() => {
              engineRef.current?.clearInputs();
              engineRef.current?.setPaused(!hud.paused);
            }}
            onToggleMobileMode={handleToggleMobileMode}
            onToggleFullscreen={handleToggleFullscreen}
            onToggleTouchPad={() => {
              setShowTouchPad((v) => {
                if (v) engineRef.current?.clearInputs();
                return !v;
              });
            }}
            onToggleKeyHints={() => setShowKeyHints((v) => !v)}
            onTrainingAiChange={handleTrainingAi}
            onRefillTraining={() => engineRef.current?.triggerAction('REFILL')}
            onRematch={() => handleStartFight(hud.mode)}
            onGoRoster={() => navigate('fighter_select')}
            onGoMenu={() => navigate('menu')}
          />
          {showTouchPad && !hud.paused && hud.phase !== 'match_end' && (
            <VirtualGamepad
              overdriveReady={hud.p1.energy >= 100}
              onInputChange={handlePadInput}
              onAction={handlePadAction}
            />
          )}
        </>
      )}
    </div>
  );
}
