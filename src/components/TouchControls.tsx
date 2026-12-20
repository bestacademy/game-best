import React, { useEffect, useRef } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Flame, Shield, Swords, Zap } from 'lucide-react';
import { InputState } from '../game/types';

type ButtonKey = keyof InputState;

export interface TouchControlRefs {
  powerBtn: React.RefObject<HTMLButtonElement | null>;
  powerRing: React.RefObject<SVGCircleElement | null>;
  powerText: React.RefObject<HTMLSpanElement | null>;
  powerSub: React.RefObject<HTMLSpanElement | null>;
}

interface TouchControlsProps {
  refs: TouchControlRefs;
  onChange: (key: ButtonKey, active: boolean) => void;
  visible: boolean;
}

const RING_RADIUS = 30;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export const TouchControls: React.FC<TouchControlsProps> = ({ refs, onChange, visible }) => {
  // Track active pointerIds per button so multitouch (e.g. hold DOWN + tap ATTACK or hold RIGHT + tap ATTACK) works flawlessly!
  const activePointers = useRef<Map<number, ButtonKey>>(new Map());
  const btnEls = useRef<Partial<Record<ButtonKey, HTMLButtonElement | null>>>({});

  const updateKeyState = (key: ButtonKey) => {
    let anyActive = false;
    activePointers.current.forEach((k) => {
      if (k === key) anyActive = true;
    });
    const el = btnEls.current[key];
    if (el) el.dataset.active = anyActive ? 'true' : 'false';
    onChange(key, anyActive);
  };

  const releasePointer = (pointerId: number) => {
    const prevKey = activePointers.current.get(pointerId);
    if (prevKey) {
      activePointers.current.delete(pointerId);
      updateKeyState(prevKey);
    }
  };

  const releaseAll = () => {
    const touchedKeys = new Set<ButtonKey>();
    activePointers.current.forEach((k) => touchedKeys.add(k));
    activePointers.current.clear();
    touchedKeys.forEach((k) => {
      const el = btnEls.current[k];
      if (el) el.dataset.active = 'false';
      onChange(k, false);
    });
  };

  useEffect(() => {
    if (!visible) {
      releaseAll();
      return;
    }
    const onGlobalUp = (e: PointerEvent) => releasePointer(e.pointerId);
    const onBlur = () => releaseAll();
    const onVis = () => {
      if (document.hidden) releaseAll();
    };
    window.addEventListener('pointerup', onGlobalUp);
    window.addEventListener('pointercancel', onGlobalUp);
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.removeEventListener('pointerup', onGlobalUp);
      window.removeEventListener('pointercancel', onGlobalUp);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVis);
      releaseAll();
    };
  }, [visible]);

  const bindBtn = (key: ButtonKey) => ({
    ref: (el: HTMLButtonElement | null) => {
      btnEls.current[key] = el;
      if (key === 'power' && refs.powerBtn) {
        (refs.powerBtn as React.MutableRefObject<HTMLButtonElement | null>).current = el;
      }
    },
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore if unsupported
      }
      const prev = activePointers.current.get(e.pointerId);
      if (prev && prev !== key) {
        activePointers.current.delete(e.pointerId);
        updateKeyState(prev);
      }
      activePointers.current.set(e.pointerId, key);
      updateKeyState(key);
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      releasePointer(e.pointerId);
    },
    onPointerCancel: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      releasePointer(e.pointerId);
    },
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  });

  if (!visible) return null;

  return (
    <div
      className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex items-end justify-between px-3 pb-3 sm:px-6 sm:pb-4"
      style={{
        paddingLeft: 'max(0.75rem, env(safe-area-inset-left))',
        paddingRight: 'max(0.75rem, env(safe-area-inset-right))',
        paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))',
      }}
    >
      {/* LEFT THUMB: Directional Fighting Pad */}
      <div className="pointer-events-auto relative grid h-[130px] w-[130px] grid-cols-3 grid-rows-3 gap-1 sm:h-[154px] sm:w-[154px] sm:gap-1.5">
        {/* UP - JUMP */}
        <button
          type="button"
          tabIndex={-1}
          aria-label="Lompat"
          {...bindBtn('up')}
          className="touch-btn col-start-2 row-start-1 flex flex-col items-center justify-center rounded-full border-2 border-sky-300/60 bg-sky-950/48 text-sky-100 shadow-[0_3px_10px_rgba(0,0,0,0.4)] data-[active=true]:bg-sky-500/80"
        >
          <ArrowUp className="h-5 w-5 sm:h-6 sm:w-6" strokeWidth={2.7} />
        </button>

        {/* LEFT - BACKWARD */}
        <button
          type="button"
          tabIndex={-1}
          aria-label="Mundur"
          {...bindBtn('left')}
          className="touch-btn col-start-1 row-start-2 flex flex-col items-center justify-center rounded-full border-2 border-amber-200/50 bg-stone-900/48 text-amber-100 shadow-[0_3px_10px_rgba(0,0,0,0.4)] data-[active=true]:bg-amber-600/80"
        >
          <ArrowLeft className="h-5 w-5 sm:h-6 sm:w-6" strokeWidth={2.7} />
        </button>

        {/* CENTER HUB (pure visual balance) */}
        <div className="col-start-2 row-start-2 m-2 rounded-full border border-white/15 bg-black/20" />

        {/* RIGHT - FORWARD / HOLD TO RUN */}
        <button
          type="button"
          tabIndex={-1}
          aria-label="Maju"
          {...bindBtn('right')}
          className="touch-btn col-start-3 row-start-2 flex flex-col items-center justify-center rounded-full border-2 border-amber-300/65 bg-amber-950/48 text-amber-100 shadow-[0_3px_10px_rgba(0,0,0,0.4)] data-[active=true]:bg-amber-500/85"
        >
          <ArrowRight className="h-5 w-5 sm:h-6 sm:w-6" strokeWidth={2.7} />
        </button>

        {/* DOWN - DEFEND / LOW COMBO */}
        <button
          type="button"
          tabIndex={-1}
          aria-label="Bertahan"
          {...bindBtn('down')}
          className="touch-btn col-start-2 row-start-3 flex flex-col items-center justify-center rounded-full border-2 border-emerald-300/60 bg-emerald-950/48 text-emerald-100 shadow-[0_3px_10px_rgba(0,0,0,0.4)] data-[active=true]:bg-emerald-500/80"
        >
          <Shield className="h-4 w-4 sm:h-5 sm:w-5" strokeWidth={2.5} />
          <ArrowDown className="h-3 w-3 -mt-0.5" strokeWidth={2.8} />
        </button>
      </div>

      {/* Subtle Combo Hint (low visual weight, bottom center safe margin) */}
      <div className="mb-1 hidden items-center gap-3 text-[11px] font-semibold tracking-wide text-amber-100/80 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)] md:flex">
        <span className="flex items-center gap-1">
          <ArrowDown className="h-3 w-3 text-emerald-300" /> Bawah + ATK: Rendah
        </span>
        <span className="opacity-40">·</span>
        <span className="flex items-center gap-1">
          <Flame className="h-3 w-3 text-orange-400" /> Maju + ATK: Api
        </span>
        <span className="opacity-40">·</span>
        <span>Tahan Maju: Lari</span>
      </div>

      {/* RIGHT THUMB: Attack & Power Buttons */}
      <div className="pointer-events-auto flex items-end gap-3.5 sm:gap-5">
        {/* POWER SPECIAL BUTTON (40s cooldown ring + glow when ready) */}
        <button
          type="button"
          tabIndex={-1}
          aria-label="Jurus Khusus Power"
          data-testid="btn-power"
          data-ready="true"
          {...bindBtn('power')}
          className="touch-btn power-ready-glow relative flex h-[64px] w-[64px] flex-col items-center justify-center rounded-full border-2 border-cyan-300/85 bg-sky-950/60 text-cyan-100 shadow-[0_4px_14px_rgba(0,0,0,0.48)] data-[ready=false]:opacity-55 sm:h-[74px] sm:w-[74px]"
        >
          <svg
            viewBox="0 0 70 70"
            className="pointer-events-none absolute inset-0 h-full w-full -rotate-90"
            aria-hidden="true"
          >
            <circle
              cx="35"
              cy="35"
              r={RING_RADIUS}
              fill="none"
              stroke="rgba(148, 163, 184, 0.25)"
              strokeWidth="4.5"
            />
            <circle
              ref={refs.powerRing}
              cx="35"
              cy="35"
              r={RING_RADIUS}
              fill="none"
              stroke="#fde047"
              strokeWidth="4.5"
              strokeLinecap="round"
              strokeDasharray={RING_CIRCUMFERENCE}
              strokeDashoffset="0"
            />
          </svg>
          <Zap className="h-5 w-5 text-amber-300 sm:h-6 sm:w-6" strokeWidth={2.5} />
          <span
            ref={refs.powerText}
            className="font-display tabular-nums text-[11px] leading-none font-extrabold tracking-wide text-amber-200 sm:text-xs"
          >
            POWER
          </span>
          <span
            ref={refs.powerSub}
            className="sr-only"
          >
            Siap
          </span>
        </button>

        {/* ATTACK BUTTON */}
        <button
          type="button"
          tabIndex={-1}
          aria-label="Serang"
          data-testid="btn-attack"
          {...bindBtn('attack')}
          className="touch-btn flex h-[74px] w-[74px] flex-col items-center justify-center rounded-full border-2 border-amber-300/85 bg-gradient-to-b from-red-600/68 to-red-900/74 text-white shadow-[0_4px_16px_rgba(0,0,0,0.52),inset_0_2px_6px_rgba(255,255,255,0.24)] data-[active=true]:from-amber-400 data-[active=true]:to-red-600 sm:h-[86px] sm:w-[86px]"
        >
          <Swords className="h-7 w-7 sm:h-8 sm:w-8" strokeWidth={2.4} />
          <span className="font-display mt-0.5 text-xs font-extrabold tracking-wider sm:text-sm">
            ATK
          </span>
        </button>
      </div>
    </div>
  );
};

export { RING_CIRCUMFERENCE };
