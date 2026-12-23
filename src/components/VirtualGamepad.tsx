import { useEffect, useRef, useState } from 'react';
import { InputState, MoveId } from '../game/types';

interface VirtualGamepadProps {
  overdriveReady: boolean;
  onInputChange: (partial: Partial<InputState>) => void;
  onAction: (action: MoveId | 'DASH_F' | 'DASH_B' | 'SIDE_L' | 'SIDE_R') => void;
}

interface StickVec {
  x: number; // -1..1
  y: number; // -1..1
}

export function VirtualGamepad({
  overdriveReady,
  onInputChange,
  onAction,
}: VirtualGamepadProps) {
  const baseRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const lastDirRef = useRef({ left: false, right: false, up: false, down: false });
  const [knob, setKnob] = useState<StickVec>({ x: 0, y: 0 });
  const [stickActive, setStickActive] = useState(false);

  const onInputChangeRef = useRef(onInputChange);
  onInputChangeRef.current = onInputChange;

  // Release any held inputs cleanly when unmounting (e.g. pause / exit mobile mode)
  useEffect(() => {
    return () => {
      onInputChangeRef.current({ left: false, right: false, up: false, down: false, block: false });
    };
  }, []);

  const applyStick = (clientX: number, clientY: number) => {
    const el = baseRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    const maxRadius = rect.width * 0.36;

    const rawX = clientX - cx;
    const rawY = clientY - cy;
    const dist = Math.hypot(rawX, rawY);
    const clampedDist = Math.min(dist, maxRadius);
    const angle = Math.atan2(rawY, rawX);

    const nx = dist > 0.5 ? (Math.cos(angle) * clampedDist) / maxRadius : 0;
    const ny = dist > 0.5 ? (Math.sin(angle) * clampedDist) / maxRadius : 0;
    setKnob({ x: nx, y: ny });

    const left = nx < -0.26;
    const right = nx > 0.26;
    const down = ny > 0.45;
    const up = ny < -0.45;

    const prev = lastDirRef.current;
    if (left !== prev.left || right !== prev.right || up !== prev.up || down !== prev.down) {
      lastDirRef.current = { left, right, up, down };
      onInputChange({ left, right, up, down });
    }
  };

  const resetStick = () => {
    pointerIdRef.current = null;
    setStickActive(false);
    setKnob({ x: 0, y: 0 });
    const prev = lastDirRef.current;
    if (prev.left || prev.right || prev.up || prev.down) {
      lastDirRef.current = { left: false, right: false, up: false, down: false };
      onInputChange({ left: false, right: false, up: false, down: false });
    }
  };

  const handleStickDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (pointerIdRef.current !== null) return;
    pointerIdRef.current = e.pointerId;
    setStickActive(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore if capture unsupported
    }
    applyStick(e.clientX, e.clientY);
  };

  const handleStickMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerIdRef.current !== e.pointerId) return;
    e.preventDefault();
    applyStick(e.clientX, e.clientY);
  };

  const handleStickUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerIdRef.current !== e.pointerId) return;
    e.preventDefault();
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    resetStick();
  };

  const bindHold = (key: keyof InputState) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.stopPropagation();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      onInputChange({ [key]: true });
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.stopPropagation();
      onInputChange({ [key]: false });
    },
    onPointerCancel: () => onInputChange({ [key]: false }),
    onLostPointerCapture: () => onInputChange({ [key]: false }),
  });

  const btnBase =
    'flex items-center justify-center border border-white/25 bg-[#0b1018]/78 font-display font-bold text-slate-100 active:scale-95 active:bg-amber-500 active:text-slate-950 active:border-amber-300 select-none touch-none transition-transform cursor-pointer backdrop-blur-[2px]';

  const knobLeftPct = 50 + knob.x * 32;
  const knobTopPct = 50 + knob.y * 32;

  return (
    <div className="safe-pad-controls pointer-events-none fixed inset-x-0 bottom-0 z-20 flex items-end justify-between pb-9 sm:pb-10">
      {/* LEFT CLUSTER: Analog Virtual Joystick + Quick Sidestep / Dash */}
      <div className="pointer-events-auto flex flex-col items-start gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              onAction('SIDE_L');
            }}
            className={`${btnBase} h-[clamp(30px,5.2vh,38px)] px-2.5 text-[10px] hud-cut-sm`}
          >
            SS-L
          </button>
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              onAction('SIDE_R');
            }}
            className={`${btnBase} h-[clamp(30px,5.2vh,38px)] px-2.5 text-[10px] hud-cut-sm`}
          >
            SS-R
          </button>
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              onAction('DASH_B');
            }}
            className={`${btnBase} h-[clamp(30px,5.2vh,38px)] px-2.5 text-[10px] hud-cut-sm border-cyan-400/40 text-cyan-200`}
          >
            ◀◀
          </button>
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              onAction('DASH_F');
            }}
            className={`${btnBase} h-[clamp(30px,5.2vh,38px)] px-2.5 text-[10px] hud-cut-sm border-amber-400/45 text-amber-200`}
          >
            ▶▶
          </button>
        </div>

        {/* 360° Analog Mecha Joystick */}
        <div
          ref={baseRef}
          onPointerDown={handleStickDown}
          onPointerMove={handleStickMove}
          onPointerUp={handleStickUp}
          onPointerCancel={handleStickUp}
          onLostPointerCapture={resetStick}
          aria-label="Analog Joystick"
          className={`relative h-[clamp(112px,21vmin,152px)] w-[clamp(112px,21vmin,152px)] rounded-full border-2 bg-[#080d14]/72 touch-none select-none backdrop-blur-[2px] transition-colors ${
            stickActive ? 'border-cyan-400/80' : 'border-white/25'
          }`}
        >
          {/* Outer mechanical ring & crosshairs */}
          <div className="pointer-events-none absolute inset-2.5 rounded-full border border-dashed border-white/15" />
          <div className="pointer-events-none absolute inset-x-4 top-1/2 h-px -translate-y-1/2 bg-white/10" />
          <div className="pointer-events-none absolute inset-y-4 left-1/2 w-px -translate-x-1/2 bg-white/10" />

          {/* Active Direction Indicators */}
          <span
            className={`pointer-events-none absolute left-1/2 top-1.5 -translate-x-1/2 text-[9px] font-bold leading-none ${
              knob.y < -0.45 ? 'text-amber-400' : 'text-slate-500'
            }`}
          >
            ▲
          </span>
          <span
            className={`pointer-events-none absolute bottom-1.5 left-1/2 -translate-x-1/2 text-[9px] font-bold leading-none ${
              knob.y > 0.45 ? 'text-amber-400' : 'text-slate-500'
            }`}
          >
            ▼
          </span>
          <span
            className={`pointer-events-none absolute left-1.5 top-1/2 -translate-y-1/2 text-[9px] font-bold leading-none ${
              knob.x < -0.26 ? 'text-cyan-300' : 'text-slate-500'
            }`}
          >
            ◀
          </span>
          <span
            className={`pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 text-[9px] font-bold leading-none ${
              knob.x > 0.26 ? 'text-cyan-300' : 'text-slate-500'
            }`}
          >
            ▶
          </span>

          {/* Movable Thumbstick Cap */}
          <div
            className={`pointer-events-none absolute flex h-[42%] w-[42%] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 shadow-lg transition-[border-color,background-color] ${
              stickActive
                ? 'border-cyan-300 bg-cyan-500/85'
                : 'border-amber-400/75 bg-slate-800/90'
            }`}
            style={{
              left: `${knobLeftPct}%`,
              top: `${knobTopPct}%`,
            }}
          >
            <div className="h-[46%] w-[46%] rounded-full border border-white/30 bg-[#0b1018]/75" />
          </div>
        </div>
      </div>

      {/* RIGHT CLUSTER: Auto-Scaled Ergonomic Arcade Action Buttons */}
      <div className="pointer-events-auto flex flex-col items-end gap-1.5">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              onAction('LAUNCHER');
            }}
            className={`${btnBase} h-[clamp(32px,5.6vh,40px)] px-2.5 text-[10px] border-amber-400/55 text-amber-300 hud-cut-sm`}
          >
            LNCH
          </button>
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              onAction('GRAPPLE');
            }}
            className={`${btnBase} h-[clamp(32px,5.6vh,40px)] px-2.5 text-[10px] border-rose-400/55 text-rose-300 hud-cut-sm`}
          >
            GRAB
          </button>
          <button
            type="button"
            disabled={!overdriveReady}
            onPointerDown={(e) => {
              e.preventDefault();
              onAction('OVERDRIVE');
            }}
            className={`flex h-[clamp(32px,5.6vh,40px)] items-center justify-center border px-3 font-display text-[10px] font-bold hud-cut-sm touch-none select-none cursor-pointer ${
              overdriveReady
                ? 'border-amber-200 bg-amber-500 text-slate-950 animate-pulse'
                : 'border-white/15 bg-[#0b1018]/60 text-slate-500 cursor-not-allowed'
            }`}
          >
            OD
          </button>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            {...bindHold('block')}
            className={`${btnBase} row-span-2 h-full w-[clamp(48px,9.5vmin,62px)] rounded-xl border-cyan-400/60 text-cyan-300 text-[11px]`}
          >
            BLK
          </button>
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              onAction('LP');
            }}
            className={`${btnBase} h-[clamp(46px,9vmin,58px)] w-[clamp(46px,9vmin,58px)] rounded-full text-xs`}
          >
            LP
          </button>
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              onAction('RP');
            }}
            className={`${btnBase} h-[clamp(46px,9vmin,58px)] w-[clamp(46px,9vmin,58px)] rounded-full border-amber-400/45 text-amber-200 text-xs`}
          >
            RP
          </button>
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              onAction('LK');
            }}
            className={`${btnBase} h-[clamp(46px,9vmin,58px)] w-[clamp(46px,9vmin,58px)] rounded-full text-xs`}
          >
            LK
          </button>
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              onAction('RK');
            }}
            className={`${btnBase} h-[clamp(46px,9vmin,58px)] w-[clamp(46px,9vmin,58px)] rounded-full border-rose-400/45 text-rose-200 text-xs`}
          >
            RK
          </button>
        </div>
      </div>
    </div>
  );
}
