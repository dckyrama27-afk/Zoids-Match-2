import { ArrowLeft, Dices, Swords } from 'lucide-react';
import { ARENAS } from '../game/roster';
import { ArenaId } from '../game/types';

interface ArenaSelectProps {
  selectedArenaId: ArenaId;
  randomMode: boolean;
  onSelectArena: (arenaId: ArenaId) => void;
  onToggleRandom: (enabled: boolean) => void;
  onStartFight: () => void;
  onBack: () => void;
}

export function ArenaSelect({
  selectedArenaId,
  randomMode,
  onSelectArena,
  onToggleRandom,
  onStartFight,
  onBack,
}: ArenaSelectProps) {
  return (
    <div className="safe-pad pointer-events-none fixed inset-0 z-20 flex flex-col justify-between">
      {/* Top Bar */}
      <div className="pointer-events-auto flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="flex h-10 items-center gap-2 border border-white/15 bg-[#0b1018]/90 px-3 text-sm text-slate-200 hover:border-amber-400 transition-colors cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
            Kembali
          </button>
          <div>
            <h1 className="font-display text-xl font-bold tracking-wide text-white sm:text-2xl">
              Pilih Arena
            </h1>
            <p className="text-xs text-slate-300">
              Mode: {randomMode ? 'Acak (Random)' : 'Pilih Manual'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              const next = !randomMode;
              onToggleRandom(next);
              if (next) {
                const pick = ARENAS[Math.floor(Math.random() * ARENAS.length)];
                onSelectArena(pick.id);
              }
            }}
            className={`flex h-10 items-center gap-2 border px-3.5 text-xs font-semibold transition-colors cursor-pointer ${
              randomMode
                ? 'border-amber-400 bg-amber-500 text-slate-950'
                : 'border-white/20 bg-[#0b1018]/90 text-slate-200 hover:border-amber-400'
            }`}
          >
            <Dices className="h-4 w-4" />
            {randomMode ? 'Acak Aktif' : 'Acak Arena'}
          </button>
          <button
            type="button"
            onClick={onStartFight}
            className="flex h-10 items-center gap-2 bg-amber-500 px-5 text-xs font-bold text-slate-950 hover:bg-amber-400 transition-colors cursor-pointer"
          >
            <Swords className="h-4 w-4" />
            Mulai Duel
          </button>
        </div>
      </div>

      {/* Bottom Arena Strip */}
      <div className="pointer-events-auto border border-white/15 bg-[#0a0f17]/90 p-2.5 sm:p-3">
        <div className="roster-scroll grid max-h-[38dvh] grid-cols-2 gap-2 overflow-y-auto pr-0.5 sm:max-h-none sm:grid-cols-3 lg:grid-cols-6">
          {ARENAS.map((a) => {
            const active = a.id === selectedArenaId;
            return (
              <button
                key={a.id}
                type="button"
                onClick={() => {
                  onToggleRandom(false);
                  onSelectArena(a.id);
                }}
                className={`flex flex-col items-start border p-3 text-left transition-colors cursor-pointer ${
                  active
                    ? 'border-amber-400 bg-slate-800/95'
                    : 'border-white/10 bg-slate-900/80 hover:border-white/30'
                }`}
              >
                <div className="flex w-full items-center justify-between">
                  <span
                    className="h-2 w-8"
                    style={{ backgroundColor: a.themeColor }}
                  />
                  <span className="text-[10px] text-slate-400">
                    {active ? 'Dipilih' : ''}
                  </span>
                </div>
                <span className="mt-2 font-display text-sm font-bold text-slate-100">
                  {a.name}
                </span>
                <span className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-slate-400">
                  {a.subtitle}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
