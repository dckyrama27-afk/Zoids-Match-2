import { Gamepad2, Maximize2, Minimize2, Pause, RefreshCw, Smartphone, Volume2, VolumeX } from 'lucide-react';
import { HudSnapshot, TrainingAiMode } from '../game/types';

interface FightHudProps {
  hud: HudSnapshot;
  muted: boolean;
  mobileMode: boolean;
  isFullscreen: boolean;
  showTouchPad: boolean;
  showKeyHints: boolean;
  onToggleMute: () => void;
  onTogglePause: () => void;
  onToggleMobileMode: () => void;
  onToggleFullscreen: () => void;
  onToggleTouchPad: () => void;
  onToggleKeyHints: () => void;
  onTrainingAiChange: (mode: TrainingAiMode) => void;
  onRefillTraining: () => void;
  onRematch: () => void;
  onGoRoster: () => void;
  onGoMenu: () => void;
}

export function FightHud({
  hud,
  muted,
  mobileMode,
  isFullscreen,
  showTouchPad,
  showKeyHints,
  onToggleMute,
  onTogglePause,
  onToggleMobileMode,
  onToggleFullscreen,
  onToggleTouchPad,
  onToggleKeyHints,
  onTrainingAiChange,
  onRefillTraining,
  onRematch,
  onGoRoster,
  onGoMenu,
}: FightHudProps) {
  const p1Pct = Math.max(0, Math.min(100, (hud.p1.hp / hud.p1.maxHp) * 100));
  const p1TrailPct = Math.max(p1Pct, Math.min(100, (hud.p1.hpTrail / hud.p1.maxHp) * 100));
  const p2Pct = Math.max(0, Math.min(100, (hud.p2.hp / hud.p2.maxHp) * 100));
  const p2TrailPct = Math.max(p2Pct, Math.min(100, (hud.p2.hpTrail / hud.p2.maxHp) * 100));
  const p1OdReady = hud.p1.energy >= 100;
  const p2OdReady = hud.p2.energy >= 100;

  return (
    <div className="safe-pad pointer-events-none fixed inset-0 z-10 flex flex-col justify-between">
      {/* TOP BAR: HP Bars, Round Pips, 99s Timer */}
      <div className="mx-auto w-full max-w-[1160px]">
        <div className="grid grid-cols-[1fr_auto_1fr] items-start gap-2 sm:gap-4">
          {/* P1 Gauge */}
          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between px-1">
              <div className="flex items-baseline gap-2 truncate">
                <span className="font-display text-sm font-bold tracking-wide text-slate-100 sm:text-base">
                  {hud.p1.name}
                </span>
                <span className="hidden text-xs text-slate-400 sm:inline">P1</span>
              </div>
              <div className="flex items-center gap-1.5">
                {[0, 1].map((i) => (
                  <span
                    key={i}
                    className={`h-2.5 w-4 hud-cut-sm border ${
                      hud.p1.roundsWon > i
                        ? 'border-amber-300 bg-amber-400'
                        : 'border-slate-600 bg-slate-900/80'
                    }`}
                  />
                ))}
              </div>
            </div>
            <div className="relative h-5 w-full overflow-hidden border border-white/15 bg-[#0b0f17]/90 hud-bar-left sm:h-6">
              <div
                className="absolute inset-y-0 right-0 bg-amber-500/80"
                style={{ width: `${p1TrailPct}%` }}
              />
              <div
                className={`absolute inset-y-0 right-0 transition-[width] duration-75 ${
                  p1Pct < 30 ? 'bg-red-500' : 'bg-cyan-400'
                }`}
                style={{ width: `${p1Pct}%` }}
              />
            </div>
            <div className="flex items-center justify-between px-1 text-[11px] text-slate-300 font-mono-num">
              <span>
                {hud.p1.hp}/{hud.p1.maxHp}
              </span>
              {hud.p1.grappleEscapeReady && (
                <span className="font-display font-bold text-amber-300">TEKAN G / LP!</span>
              )}
            </div>
          </div>

          {/* Center Timer */}
          <div className="flex flex-col items-center">
            <div className="flex h-12 w-16 flex-col items-center justify-center border border-amber-500/40 bg-[#0b0f17]/92 hud-cut sm:h-14 sm:w-20">
              <span className="font-mono-num text-xl font-bold leading-none text-amber-400 sm:text-2xl">
                {hud.mode === 'training' ? '∞' : String(hud.timer).padStart(2, '0')}
              </span>
              <span className="mt-0.5 text-[9px] font-medium tracking-wider text-slate-400">
                {hud.mode === 'training' ? 'LATIHAN' : `R${hud.roundNumber}`}
              </span>
            </div>
            {/* Compact Utility Controls directly beneath timer */}
            <div className="pointer-events-auto mt-1 flex items-center gap-1">
              <button
                type="button"
                onClick={onTogglePause}
                aria-label="Jeda"
                className="flex h-7 w-7 items-center justify-center border border-white/15 bg-[#0b0f17]/85 text-slate-200 hover:border-amber-400 hover:text-amber-300 transition-colors cursor-pointer"
              >
                <Pause className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={onToggleMute}
                aria-label={muted ? 'Aktifkan suara' : 'Bisukan suara'}
                className="flex h-7 w-7 items-center justify-center border border-white/15 bg-[#0b0f17]/85 text-slate-200 hover:border-amber-400 hover:text-amber-300 transition-colors cursor-pointer"
              >
                {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
              </button>
              <button
                type="button"
                onClick={onToggleMobileMode}
                aria-label="Mode Play In Mobile"
                title="Mode Mobile"
                className={`flex h-7 w-7 items-center justify-center border bg-[#0b0f17]/85 transition-colors cursor-pointer ${
                  mobileMode
                    ? 'border-amber-400 text-amber-300'
                    : 'border-white/15 text-slate-200 hover:border-amber-400 hover:text-amber-300'
                }`}
              >
                <Smartphone className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={onToggleTouchPad}
                aria-label="Tampilkan Joystick Sentuh"
                title="Joystick"
                className={`flex h-7 w-7 items-center justify-center border bg-[#0b0f17]/85 transition-colors cursor-pointer ${
                  showTouchPad
                    ? 'border-cyan-400 text-cyan-300'
                    : 'border-white/15 text-slate-200 hover:border-amber-400 hover:text-amber-300'
                }`}
              >
                <Gamepad2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={onToggleFullscreen}
                aria-label={isFullscreen ? 'Keluar layar penuh' : 'Layar penuh'}
                title={isFullscreen ? 'Keluar Fullscreen' : 'Fullscreen'}
                className={`flex h-7 w-7 items-center justify-center border bg-[#0b0f17]/85 transition-colors cursor-pointer ${
                  isFullscreen
                    ? 'border-cyan-400 text-cyan-300'
                    : 'border-white/15 text-slate-200 hover:border-amber-400 hover:text-amber-300'
                }`}
              >
                {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>

          {/* P2 Gauge */}
          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-1.5">
                {[0, 1].map((i) => (
                  <span
                    key={i}
                    className={`h-2.5 w-4 hud-cut-sm border ${
                      hud.p2.roundsWon > i
                        ? 'border-amber-300 bg-amber-400'
                        : 'border-slate-600 bg-slate-900/80'
                    }`}
                  />
                ))}
              </div>
              <div className="flex items-baseline gap-2 truncate">
                <span className="hidden text-xs text-slate-400 sm:inline">
                  {hud.mode === 'training' ? 'DUMMY' : hud.difficulty.toUpperCase()}
                </span>
                <span className="font-display text-sm font-bold tracking-wide text-slate-100 sm:text-base">
                  {hud.p2.name}
                </span>
              </div>
            </div>
            <div className="relative h-5 w-full overflow-hidden border border-white/15 bg-[#0b0f17]/90 hud-bar-right sm:h-6">
              <div
                className="absolute inset-y-0 left-0 bg-amber-500/80"
                style={{ width: `${p2TrailPct}%` }}
              />
              <div
                className={`absolute inset-y-0 left-0 transition-[width] duration-75 ${
                  p2Pct < 30 ? 'bg-red-500' : 'bg-rose-500'
                }`}
                style={{ width: `${p2Pct}%` }}
              />
            </div>
            <div className="flex items-center justify-end px-1 text-[11px] text-slate-300 font-mono-num">
              <span>
                {hud.p2.hp}/{hud.p2.maxHp}
              </span>
            </div>
          </div>
        </div>

        {/* Training mode slim control bar */}
        {hud.mode === 'training' && (
          <div className="pointer-events-auto mt-2 flex flex-wrap items-center justify-center gap-2 text-xs">
            <div className="flex items-center gap-1 border border-white/12 bg-[#0b0f17]/88 px-2 py-1">
              <span className="mr-1 text-slate-400">AI:</span>
              {(['stand', 'guard', 'attack'] as TrainingAiMode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => onTrainingAiChange(m)}
                  className={`px-2 py-0.5 font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    hud.trainingAi === m
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {m === 'stand' ? 'Diam' : m === 'guard' ? 'Bertahan' : 'Menyerang'}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={onRefillTraining}
              className="flex items-center gap-1.5 border border-white/15 bg-[#0b0f17]/88 px-2.5 py-1 text-slate-200 hover:border-cyan-400 hover:text-cyan-300 transition-colors cursor-pointer"
            >
              <RefreshCw className="h-3 w-3" />
              Isi HP & Energi
            </button>
          </div>
        )}
      </div>

      {/* SIDE COMBO COUNTERS & BRIEF CALLOUTS (Never block center 3D fighters!) */}
      <div className="relative flex-1">
        {/* P1 Combo */}
        {hud.p1.comboCount >= 2 && (
          <div className="absolute left-2 top-8 sm:left-4">
            <div className="font-display text-3xl font-bold leading-none text-amber-400 font-mono-num sm:text-4xl">
              {hud.p1.comboCount}
            </div>
            <div className="text-xs font-semibold tracking-wider text-slate-100">
              HIT · {hud.p1.comboDamage} DMG
            </div>
          </div>
        )}
        {/* P2 Combo */}
        {hud.p2.comboCount >= 2 && (
          <div className="absolute right-2 top-8 text-right sm:right-4">
            <div className="font-display text-3xl font-bold leading-none text-rose-400 font-mono-num sm:text-4xl">
              {hud.p2.comboCount}
            </div>
            <div className="text-xs font-semibold tracking-wider text-slate-100">
              HIT · {hud.p2.comboDamage} DMG
            </div>
          </div>
        )}

        {/* Discrete callout popups positioned near top-flanks */}
        <div className="absolute inset-x-0 top-1 flex flex-col items-center gap-1">
          {hud.callouts.slice(-2).map((c) => {
            const colorClass =
              c.tone === 'cyan'
                ? 'border-cyan-400/70 text-cyan-300'
                : c.tone === 'red'
                ? 'border-rose-400/70 text-rose-300'
                : c.tone === 'amber'
                ? 'border-amber-400/70 text-amber-300'
                : 'border-white/40 text-white';
            return (
              <div
                key={c.id}
                className={`animate-callout border bg-[#080b10]/88 px-3 py-0.5 text-center hud-cut-sm ${colorClass}`}
              >
                <span className="font-display text-xs font-bold tracking-wider sm:text-sm">
                  {c.text}
                </span>
                {c.subtext && (
                  <span className="ml-2 text-[10px] font-medium text-slate-300">
                    {c.subtext}
                  </span>
                )}
              </div>
            );
          })}
        </div>

        {/* Round Banner (Intro / KO / Victory) */}
        {hud.roundBanner && hud.phase !== 'match_end' && (
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="border-y border-amber-400/60 bg-[#080b10]/82 px-10 py-3">
              <div className="font-display text-4xl font-bold tracking-[0.14em] text-amber-400 sm:text-6xl">
                {hud.roundBanner}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* BOTTOM ENERGY GAUGES & OPTIONAL KEYBIND BAR */}
      <div className="mx-auto flex w-full max-w-[1160px] flex-col gap-2">
        <div className="flex items-end justify-between gap-4">
          {/* P1 Overdrive */}
          <div className="w-[clamp(112px,30vw,224px)]">
            <div className="mb-0.5 flex items-center justify-between text-[10px] font-medium">
              <span className={p1OdReady ? 'font-display font-bold text-amber-300' : 'text-slate-300'}>
                {p1OdReady ? (showTouchPad ? 'OD SIAP' : 'OVERDRIVE SIAP (L)') : 'Overdrive'}
              </span>
              <span className="font-mono-num text-slate-200">{hud.p1.energy}%</span>
            </div>
            <div className="h-2.5 w-full overflow-hidden border border-white/15 bg-[#0b0f17]/90 hud-bar-left">
              <div
                className={`h-full transition-[width] duration-100 ${
                  p1OdReady ? 'bg-amber-400' : 'bg-cyan-500'
                }`}
                style={{ width: `${hud.p1.energy}%` }}
              />
            </div>
          </div>

          {/* Discrete Keybind Strip (desktop only, collapsible) */}
          {!showTouchPad && (
            <div className="pointer-events-auto hidden flex-col items-center lg:flex">
              {showKeyHints ? (
                <div className="flex items-center gap-3 border border-white/10 bg-[#080b10]/84 px-3 py-1 text-[11px] text-slate-300">
                  <span><strong className="text-white">A/D</strong> Gerak</span>
                  <span><strong className="text-white">S</strong> Tunduk</span>
                  <span><strong className="text-white">Q/E</strong> Sidestep</span>
                  <span><strong className="text-white">Space</strong> Block/Parry</span>
                  <span><strong className="text-white">J/K/U/I</strong> LP/RP/LK/RK</span>
                  <span><strong className="text-white">O</strong> Launch</span>
                  <span><strong className="text-white">G</strong> Grapple</span>
                  <span><strong className="text-amber-400">L</strong> Overdrive</span>
                  <button
                    type="button"
                    onClick={onToggleKeyHints}
                    className="ml-1 text-slate-400 hover:text-white cursor-pointer"
                  >
                    Tutup
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={onToggleKeyHints}
                  className="border border-white/12 bg-[#080b10]/80 px-2.5 py-0.5 text-[10px] text-slate-300 hover:text-white cursor-pointer"
                >
                  Kontrol
                </button>
              )}
            </div>
          )}

          {/* P2 Overdrive */}
          <div className="w-[clamp(112px,30vw,224px)] text-right">
            <div className="mb-0.5 flex items-center justify-between text-[10px] font-medium">
              <span className="font-mono-num text-slate-200">{hud.p2.energy}%</span>
              <span className={p2OdReady ? 'font-display font-bold text-amber-300' : 'text-slate-300'}>
                {p2OdReady ? 'OD SIAP' : 'Overdrive'}
              </span>
            </div>
            <div className="h-2.5 w-full overflow-hidden border border-white/15 bg-[#0b0f17]/90 hud-bar-right">
              <div
                className={`ml-auto h-full transition-[width] duration-100 ${
                  p2OdReady ? 'bg-amber-400' : 'bg-rose-500'
                }`}
                style={{ width: `${hud.p2.energy}%` }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* PAUSE OVERLAY */}
      {hud.paused && (
        <div className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-[#06080c]/75 p-4">
          <div className="w-full max-w-xs border border-white/15 bg-[#0d131d] p-6 text-center">
            <h2 className="font-display text-2xl font-bold tracking-wider text-slate-100">
              Pertandingan Dijeda
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              {hud.p1.name} vs {hud.p2.name} · {hud.arenaName}
            </p>
            <div className="mt-5 flex flex-col gap-2">
              <button
                type="button"
                onClick={onTogglePause}
                className="w-full bg-amber-500 py-2.5 text-sm font-semibold text-slate-950 hover:bg-amber-400 transition-colors cursor-pointer"
              >
                Lanjutkan
              </button>
              <button
                type="button"
                onClick={onRematch}
                className="w-full border border-white/15 bg-slate-800/80 py-2.5 text-sm font-medium text-slate-100 hover:border-amber-400 transition-colors cursor-pointer"
              >
                Ulangi Pertandingan
              </button>
              <button
                type="button"
                onClick={onGoRoster}
                className="w-full border border-white/15 bg-slate-900 py-2.5 text-sm font-medium text-slate-200 hover:border-cyan-400 transition-colors cursor-pointer"
              >
                Ganti Petarung
              </button>
              <button
                type="button"
                onClick={onGoMenu}
                className="w-full py-2 text-xs text-slate-400 hover:text-white transition-colors cursor-pointer"
              >
                Kembali ke Menu Utama
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MATCH END OVERLAY */}
      {hud.phase === 'match_end' && (
        <div className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-[#06080c]/78 p-4">
          <div className="w-full max-w-sm border border-amber-500/40 bg-[#0d131d] p-6 text-center">
            <div className="text-xs font-medium tracking-widest text-slate-400">
              {hud.arenaName} · {hud.p1.roundsWon} - {hud.p2.roundsWon}
            </div>
            <h2
              className={`mt-1 font-display text-4xl font-bold tracking-wider ${
                hud.winner === 'p1' ? 'text-amber-400' : 'text-rose-400'
              }`}
            >
              {hud.winner === 'p1' ? 'KEMENANGAN' : 'KEKALAHAN'}
            </h2>
            <p className="mt-1 text-sm text-slate-200">
              {hud.winner === 'p1' ? hud.p1.name : hud.p2.name} menguasai arena
            </p>

            <div className="mt-5 grid grid-cols-3 gap-2 border-y border-white/10 py-3 text-center">
              <div>
                <div className="font-mono-num text-lg font-bold text-cyan-300">
                  {hud.matchStats.p1Parries}
                </div>
                <div className="text-[11px] text-slate-400">Parry</div>
              </div>
              <div>
                <div className="font-mono-num text-lg font-bold text-amber-300">
                  {hud.matchStats.p1MaxCombo}
                </div>
                <div className="text-[11px] text-slate-400">Kombo Maks</div>
              </div>
              <div>
                <div className="font-mono-num text-lg font-bold text-slate-100">
                  {hud.matchStats.p1Overdrives}
                </div>
                <div className="text-[11px] text-slate-400">Overdrive</div>
              </div>
            </div>

            <div className="mt-5 flex flex-col gap-2">
              <button
                type="button"
                onClick={onRematch}
                className="w-full bg-amber-500 py-2.5 text-sm font-semibold text-slate-950 hover:bg-amber-400 transition-colors cursor-pointer"
              >
                Tanding Ulang
              </button>
              <button
                type="button"
                onClick={onGoRoster}
                className="w-full border border-white/15 bg-slate-800/80 py-2.5 text-sm font-medium text-slate-100 hover:border-cyan-400 transition-colors cursor-pointer"
              >
                Pilih Petarung Baru
              </button>
              <button
                type="button"
                onClick={onGoMenu}
                className="w-full py-2 text-xs text-slate-400 hover:text-white transition-colors cursor-pointer"
              >
                Menu Utama
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
