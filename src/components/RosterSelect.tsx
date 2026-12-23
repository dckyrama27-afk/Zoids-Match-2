import { ArrowLeft, Dices, Swords } from 'lucide-react';
import { useState } from 'react';
import { FIGHTER_CATEGORIES, ROSTER, ROSTER_BY_ID } from '../game/roster';
import { FighterCategory, FighterDef } from '../game/types';

interface RosterSelectProps {
  p1Id: string;
  p2Id: string;
  activeSlot: 'p1' | 'p2';
  onChangeSlot: (slot: 'p1' | 'p2') => void;
  onSelectFighter: (slot: 'p1' | 'p2', fighterId: string) => void;
  onStartFight: () => void;
  onGoArena: () => void;
  onBack: () => void;
}

function StatRow({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="flex items-center gap-2 text-xs">
      <span className="w-16 text-slate-400">{label}</span>
      <div className="h-1.5 flex-1 bg-slate-800">
        <div className={`h-full ${color}`} style={{ width: `${value}%` }} />
      </div>
      <span className="w-7 text-right font-mono-num text-slate-200">{value}</span>
    </div>
  );
}

export function RosterSelect({
  p1Id,
  p2Id,
  activeSlot,
  onChangeSlot,
  onSelectFighter,
  onStartFight,
  onGoArena,
  onBack,
}: RosterSelectProps) {
  const [category, setCategory] = useState<'Semua' | FighterCategory>('Semua');

  const filtered: FighterDef[] =
    category === 'Semua' ? ROSTER : ROSTER.filter((f) => f.category === category);

  const selected: FighterDef = ROSTER_BY_ID[activeSlot === 'p1' ? p1Id : p2Id] || ROSTER[0];
  const p1 = ROSTER_BY_ID[p1Id] || ROSTER[0];
  const p2 = ROSTER_BY_ID[p2Id] || ROSTER[14];

  const pickRandom = () => {
    const r = ROSTER[Math.floor(Math.random() * ROSTER.length)];
    onSelectFighter(activeSlot, r.id);
  };

  return (
    <div className="safe-pad pointer-events-none fixed inset-0 z-20 flex flex-col justify-between">
      {/* Top Minimal Header */}
      <div className="pointer-events-auto flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="flex h-10 items-center gap-2 border border-white/15 bg-[#0b1018]/90 px-3 text-sm text-slate-200 hover:border-amber-400 transition-colors cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
            Menu
          </button>
          <div>
            <h1 className="font-display text-xl font-bold tracking-wide text-slate-100 sm:text-2xl">
              Pilih Petarung
            </h1>
            <p className="text-xs text-slate-400">
              30 Mecha Animal · {p1.name} vs {p2.name}
            </p>
          </div>
        </div>

        {/* P1 / P2 Slot Switch */}
        <div className="flex items-center gap-2">
          <div className="flex border border-white/15 bg-[#0b1018]/90 p-0.5">
            <button
              type="button"
              onClick={() => onChangeSlot('p1')}
              className={`px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                activeSlot === 'p1'
                  ? 'bg-cyan-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              P1: {p1.name}
            </button>
            <button
              type="button"
              onClick={() => onChangeSlot('p2')}
              className={`px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                activeSlot === 'p2'
                  ? 'bg-rose-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Lawan: {p2.name}
            </button>
          </div>
          <button
            type="button"
            onClick={pickRandom}
            aria-label="Acak petarung"
            className="flex h-9 items-center gap-1.5 border border-white/15 bg-[#0b1018]/90 px-3 text-xs font-medium text-slate-200 hover:border-amber-400 hover:text-amber-300 transition-colors cursor-pointer"
          >
            <Dices className="h-3.5 w-3.5" />
            Acak
          </button>
        </div>
      </div>

      {/* Middle Left: Quiet Selected Fighter Info (keeps center 3D model unobstructed!) */}
      <div className="my-auto hidden max-w-[270px] border border-white/12 bg-[#0a0f17]/86 p-4 md:block">
        <div className="text-xs text-slate-400">
          {String(selected.index).padStart(2, '0')} · {selected.animal} · {selected.archetypeLabel}
        </div>
        <h2 className="mt-0.5 font-display text-2xl font-bold tracking-wide text-white">
          {selected.name}
        </h2>
        <p className="mt-1.5 text-xs leading-relaxed text-slate-300">{selected.description}</p>
        <div className="mt-3 space-y-1.5">
          <StatRow label="Power" value={selected.stats.power} color="bg-amber-400" />
          <StatRow label="Speed" value={selected.stats.speed} color="bg-cyan-400" />
          <StatRow label="Defense" value={selected.stats.defense} color="bg-emerald-400" />
          <StatRow label="Reach" value={selected.stats.reach} color="bg-rose-400" />
        </div>
        <div className="mt-3 border-t border-white/10 pt-2.5 text-xs">
          <span className="text-slate-400">Overdrive: </span>
          <span className="font-display font-semibold text-amber-300">
            {selected.overdriveName}
          </span>
        </div>
      </div>

      {/* Bottom Dock: Category Tabs + Scrollable 30 Roster Strip + Confirm */}
      <div className="pointer-events-auto border border-white/15 bg-[#0a0f17]/92 p-3">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="roster-scroll flex items-center gap-1 overflow-x-auto pb-0.5">
            {(['Semua', ...FIGHTER_CATEGORIES] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  category === cat
                    ? 'bg-amber-500 text-slate-950'
                    : 'bg-slate-800/70 text-slate-300 hover:bg-slate-700 hover:text-white'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onGoArena}
              className="border border-white/20 bg-slate-800/80 px-3 py-1.5 text-xs font-semibold text-slate-100 hover:border-cyan-400 transition-colors cursor-pointer whitespace-nowrap"
            >
              Pilih Arena
            </button>
            <button
              type="button"
              onClick={onStartFight}
              className="flex items-center gap-1.5 bg-amber-500 px-4 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-400 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Swords className="h-3.5 w-3.5" />
              Mulai Duel
            </button>
          </div>
        </div>

        {/* 30 Fighter Grid / Horizontal scroll */}
        <div className="roster-scroll grid max-h-36 grid-cols-3 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-5 md:grid-cols-6 lg:grid-cols-10">
          {filtered.map((f) => {
            const isP1 = f.id === p1Id;
            const isP2 = f.id === p2Id;
            const isActive = f.id === selected.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => onSelectFighter(activeSlot, f.id)}
                className={`flex flex-col items-start border px-2 py-1.5 text-left transition-colors cursor-pointer ${
                  isActive
                    ? activeSlot === 'p1'
                      ? 'border-cyan-400 bg-cyan-950/60'
                      : 'border-rose-400 bg-rose-950/60'
                    : isP1
                    ? 'border-cyan-500/40 bg-slate-900/90'
                    : isP2
                    ? 'border-rose-500/40 bg-slate-900/90'
                    : 'border-white/10 bg-slate-900/75 hover:border-amber-400/60'
                }`}
              >
                <div className="flex w-full items-center justify-between gap-1">
                  <span
                    className="h-2.5 w-2.5 shrink-0 border border-white/25"
                    style={{ backgroundColor: f.primaryColor }}
                  />
                  <span className="font-mono-num text-[10px] text-slate-400">
                    {isP1 ? 'P1' : isP2 ? 'AI' : String(f.index).padStart(2, '0')}
                  </span>
                </div>
                <span className="mt-0.5 w-full truncate font-display text-xs font-bold text-slate-100">
                  {f.name}
                </span>
                <span className="w-full truncate text-[10px] text-slate-400">{f.animal}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
