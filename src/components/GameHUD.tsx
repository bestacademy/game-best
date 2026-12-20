import React from 'react';
import { Maximize2, Minimize2, Pause, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { DIFFICULTY_CONFIGS, Difficulty } from '../game/types';

export interface HudRefs {
  bestHpFill: React.RefObject<HTMLDivElement | null>;
  bestHpTrail: React.RefObject<HTMLDivElement | null>;
  bestHpText: React.RefObject<HTMLSpanElement | null>;
  monsterHpFill: React.RefObject<HTMLDivElement | null>;
  monsterHpTrail: React.RefObject<HTMLDivElement | null>;
  monsterHpText: React.RefObject<HTMLSpanElement | null>;
  powerFill: React.RefObject<HTMLDivElement | null>;
  powerLabel: React.RefObject<HTMLSpanElement | null>;
  timerText: React.RefObject<HTMLSpanElement | null>;
  bannerWrap: React.RefObject<HTMLDivElement | null>;
  bannerText: React.RefObject<HTMLSpanElement | null>;
  comboWrap: React.RefObject<HTMLDivElement | null>;
  comboNum: React.RefObject<HTMLSpanElement | null>;
}

interface GameHUDProps {
  refs: HudRefs;
  difficulty: Difficulty;
  muted: boolean;
  isFullscreen: boolean;
  isPaused: boolean;
  onToggleMute: () => void;
  onToggleFullscreen: () => void;
  onTogglePause: () => void;
  onRestart: () => void;
}

export const GameHUD: React.FC<GameHUDProps> = ({
  refs,
  difficulty,
  muted,
  isFullscreen,
  isPaused,
  onToggleMute,
  onToggleFullscreen,
  onTogglePause,
  onRestart,
}) => {
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-20 px-2.5 pt-2 sm:px-5 sm:pt-3">
      {/* Main Arcade Top Bar */}
      <div className="mx-auto flex max-w-6xl items-start justify-between gap-2 sm:gap-3">
        {/* PLAYER 1 - BEST */}
        <div className="flex min-w-0 flex-1 items-start gap-2">
          <div className="h-11 w-11 shrink-0 overflow-hidden rounded-lg border-2 border-amber-400/90 bg-[#2a1210] shadow-[0_3px_10px_rgba(0,0,0,0.65)] sm:h-14 sm:w-14">
            <img
              src="/assets/sprites/portrait_best.png"
              alt="BEST"
              className="h-full w-full object-cover"
              draggable={false}
            />
          </div>
          <div className="min-w-0 flex-1 pt-0.5">
            <div className="mb-1 flex items-baseline justify-between gap-2">
              <span className="font-display hud-text-stroke truncate text-base font-extrabold tracking-wide text-amber-300 sm:text-xl">
                BEST
              </span>
              <span
                ref={refs.bestHpText}
                data-testid="best-hp"
                className="font-display tabular-nums hud-text-stroke text-sm font-extrabold text-white sm:text-lg"
              >
                100
              </span>
            </div>
            {/* Health Bar with delayed trailing drain bar */}
            <div className="relative h-4 w-full overflow-hidden rounded-sm border-2 border-stone-950/90 bg-stone-900/90 shadow-[0_3px_8px_rgba(0,0,0,0.6)] sm:h-5">
              <div
                ref={refs.bestHpTrail}
                className="absolute inset-y-0 left-0 bg-amber-100/85 will-change-transform"
                style={{ width: '100%', transformOrigin: 'left center' }}
              />
              <div
                ref={refs.bestHpFill}
                className="absolute inset-y-0 left-0 bg-gradient-to-b from-emerald-300 via-emerald-500 to-emerald-700 will-change-transform"
                style={{ width: '100%', transformOrigin: 'left center' }}
              />
              <div className="absolute inset-x-0 top-0 h-1 bg-white/30" />
            </div>
            {/* Power / Jurus Recharge Bar (40s cooldown) */}
            <div className="mt-1.5 flex items-center gap-2">
              <div className="relative h-2.5 flex-1 overflow-hidden rounded-sm border border-stone-950/90 bg-stone-900/85 sm:h-3">
                <div
                  ref={refs.powerFill}
                  className="absolute inset-y-0 left-0 bg-gradient-to-r from-sky-500 via-cyan-300 to-amber-300 will-change-transform"
                  style={{ width: '100%', transformOrigin: 'left center' }}
                />
              </div>
              <span
                ref={refs.powerLabel}
                data-testid="power-status"
                className="font-display tabular-nums w-11 text-right text-[11px] font-extrabold tracking-wide text-cyan-200 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)] sm:text-xs"
              >
                SIAP
              </span>
            </div>
          </div>
        </div>

        {/* CENTER ROUND TIMER */}
        <div className="flex shrink-0 flex-col items-center">
          <div className="flex h-12 w-14 flex-col items-center justify-center rounded-md border-2 border-amber-400/90 bg-[#1e0f0c]/95 shadow-[0_4px_12px_rgba(0,0,0,0.75)] sm:h-14 sm:w-16">
            <span
              ref={refs.timerText}
              data-testid="round-timer"
              className="font-display tabular-nums text-2xl leading-none font-extrabold text-amber-100 sm:text-3xl"
            >
              99
            </span>
          </div>
          <span className="mt-0.5 text-[10px] font-semibold tracking-wider text-amber-200/85 uppercase drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
            {DIFFICULTY_CONFIGS[difficulty].label}
          </span>
        </div>

        {/* PLAYER 2 - MONSTER */}
        <div className="flex min-w-0 flex-1 items-start justify-end gap-2">
          <div className="min-w-0 flex-1 pt-0.5">
            <div className="mb-1 flex items-baseline justify-between gap-2">
              <span
                ref={refs.monsterHpText}
                data-testid="monster-hp"
                className="font-display tabular-nums hud-text-stroke text-sm font-extrabold text-white sm:text-lg"
              >
                135
              </span>
              <span className="font-display hud-text-stroke truncate text-base font-extrabold tracking-wide text-lime-300 sm:text-xl">
                MONSTER
              </span>
            </div>
            {/* Right-aligned health bar draining from left to right */}
            <div className="relative h-4 w-full overflow-hidden rounded-sm border-2 border-stone-950/90 bg-stone-900/90 shadow-[0_3px_8px_rgba(0,0,0,0.6)] sm:h-5">
              <div
                ref={refs.monsterHpTrail}
                className="absolute inset-y-0 right-0 bg-amber-100/85 will-change-transform"
                style={{ width: '100%', transformOrigin: 'right center' }}
              />
              <div
                ref={refs.monsterHpFill}
                className="absolute inset-y-0 right-0 bg-gradient-to-b from-lime-300 via-lime-500 to-green-700 will-change-transform"
                style={{ width: '100%', transformOrigin: 'right center' }}
              />
              <div className="absolute inset-x-0 top-0 h-1 bg-white/30" />
            </div>
            {/* Compact Utility Controls right under Monster bar */}
            <div className="pointer-events-auto mt-1.5 flex items-center justify-end gap-1.5">
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleMute();
                }}
                aria-label={muted ? 'Aktifkan suara' : 'Bisukan suara'}
                className="flex h-7 w-7 items-center justify-center rounded border border-amber-200/30 bg-[#1f100d]/85 text-amber-100 transition-colors hover:bg-amber-900/70 sm:h-8 sm:w-8"
              >
                {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
              </button>
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleFullscreen();
                }}
                aria-label={isFullscreen ? 'Keluar layar penuh' : 'Layar penuh'}
                className="flex h-7 w-7 items-center justify-center rounded border border-amber-200/30 bg-[#1f100d]/85 text-amber-100 transition-colors hover:bg-amber-900/70 sm:h-8 sm:w-8"
              >
                {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
              </button>
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onRestart();
                }}
                aria-label="Ulangi pertandingan"
                className="flex h-7 w-7 items-center justify-center rounded border border-amber-200/30 bg-[#1f100d]/85 text-amber-100 transition-colors hover:bg-amber-900/70 sm:h-8 sm:w-8"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onTogglePause();
                }}
                aria-label={isPaused ? 'Lanjutkan permainan' : 'Jeda permainan'}
                className="flex h-7 w-7 items-center justify-center rounded border border-amber-300/45 bg-[#2a1510]/90 text-amber-200 transition-colors hover:bg-amber-800/75 sm:h-8 sm:w-8"
              >
                {isPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>
          <div className="h-11 w-11 shrink-0 overflow-hidden rounded-lg border-2 border-lime-400/90 bg-[#14220f] shadow-[0_3px_10px_rgba(0,0,0,0.65)] sm:h-14 sm:w-14">
            <img
              src="/assets/sprites/portrait_monster.png"
              alt="MONSTER"
              className="h-full w-full object-cover"
              draggable={false}
            />
          </div>
        </div>
      </div>

      {/* Live Combo Counter (appears only on 2+ hits) */}
      <div
        ref={refs.comboWrap}
        className="pointer-events-none fixed left-4 top-24 hidden flex-col items-start sm:left-8 sm:top-28"
      >
        <div className="flex items-baseline gap-1.5">
          <span
            ref={refs.comboNum}
            className="font-display tabular-nums hud-text-stroke text-4xl font-extrabold italic text-amber-300 sm:text-5xl"
          >
            2
          </span>
          <span className="font-display hud-text-stroke text-lg font-extrabold italic text-white sm:text-xl">
            KOMBO
          </span>
        </div>
      </div>

      {/* Transient Center Arcade Banner (LAWAN!, JURUS!, K.O.!) */}
      <div
        ref={refs.bannerWrap}
        className="pointer-events-none fixed left-1/2 top-[38%] hidden -translate-x-1/2 -translate-y-1/2"
      >
        <span
          ref={refs.bannerText}
          className="font-display hud-text-stroke text-6xl font-extrabold italic tracking-wider text-amber-300 sm:text-8xl"
        >
          LAWAN!
        </span>
      </div>
    </div>
  );
};
