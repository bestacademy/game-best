import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Maximize2, Minimize2, Pause, Play, RotateCcw, Trophy } from 'lucide-react';
import { GameHUD, HudRefs } from './components/GameHUD';
import { RING_CIRCUMFERENCE, TouchControlRefs, TouchControls } from './components/TouchControls';
import { SoundEngine } from './game/audio';
import {
  createGameSnapshot,
  createInputBuffer,
  startMatch,
  stepGame,
} from './game/engine';
import { ArenaRenderer } from './game/renderer';
import {
  DIFFICULTY_CONFIGS,
  Difficulty,
  GamePhase,
  InputState,
  MatchStats,
} from './game/types';

function emptyInput(): InputState {
  return { left: false, right: false, up: false, down: false, attack: false, power: false };
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<ArenaRenderer | null>(null);
  const soundRef = useRef<SoundEngine | null>(null);
  const snapRef = useRef(createGameSnapshot('normal', 'title'));
  const bufferRef = useRef(createInputBuffer());
  const kbInputRef = useRef<InputState>(emptyInput());
  const touchInputRef = useRef<InputState>(emptyInput());
  const mergedInputRef = useRef<InputState>(emptyInput());
  const lastBannerRef = useRef<string>('');
  const lastPowerReadyRef = useRef<boolean>(true);
  const lastPowerSecRef = useRef<number>(0);

  const [phase, setPhase] = useState<GamePhase>('title');
  const [difficulty, setDifficulty] = useState<Difficulty>('normal');
  const [muted, setMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [stats, setStats] = useState<MatchStats | null>(null);
  const [loadPct, setLoadPct] = useState(0);

  // Direct DOM refs for 60Hz HUD updates (zero React re-renders in game loop!)
  const hudRefs: HudRefs = {
    bestHpFill: useRef<HTMLDivElement | null>(null),
    bestHpTrail: useRef<HTMLDivElement | null>(null),
    bestHpText: useRef<HTMLSpanElement | null>(null),
    monsterHpFill: useRef<HTMLDivElement | null>(null),
    monsterHpTrail: useRef<HTMLDivElement | null>(null),
    monsterHpText: useRef<HTMLSpanElement | null>(null),
    powerFill: useRef<HTMLDivElement | null>(null),
    powerLabel: useRef<HTMLSpanElement | null>(null),
    timerText: useRef<HTMLSpanElement | null>(null),
    bannerWrap: useRef<HTMLDivElement | null>(null),
    bannerText: useRef<HTMLSpanElement | null>(null),
    comboWrap: useRef<HTMLDivElement | null>(null),
    comboNum: useRef<HTMLSpanElement | null>(null),
  };

  const touchRefs: TouchControlRefs = {
    powerBtn: useRef<HTMLButtonElement | null>(null),
    powerRing: useRef<SVGCircleElement | null>(null),
    powerText: useRef<HTMLSpanElement | null>(null),
    powerSub: useRef<HTMLSpanElement | null>(null),
  };

  const syncBodyState = (p: GamePhase) => {
    const mapped = p === 'victory' || p === 'defeat' ? 'gameover' : p;
    document.body.dataset.state = mapped;
  };

  const clearHeldInputs = useCallback(() => {
    kbInputRef.current = emptyInput();
    touchInputRef.current = emptyInput();
    mergedInputRef.current = emptyInput();
    bufferRef.current = createInputBuffer();
  }, []);

  const handleStart = useCallback(
    (diffOverride?: Difficulty) => {
      soundRef.current?.unlock();
      const targetDiff = diffOverride ?? difficulty;
      setDifficulty(targetDiff);
      clearHeldInputs();
      startMatch(snapRef.current, targetDiff);
      lastBannerRef.current = '';
      setStats(null);
      setPhase('playing');
      syncBodyState('playing');
    },
    [difficulty, clearHeldInputs]
  );

  const handleTogglePause = useCallback(() => {
    const s = snapRef.current;
    if (s.phase === 'playing') {
      s.phase = 'paused';
      clearHeldInputs();
      setPhase('paused');
      syncBodyState('paused');
    } else if (s.phase === 'paused') {
      s.phase = 'playing';
      clearHeldInputs();
      setPhase('playing');
      syncBodyState('playing');
    }
  }, [clearHeldInputs]);

  const handleReturnTitle = useCallback(() => {
    clearHeldInputs();
    const fresh = createGameSnapshot(difficulty, 'title');
    Object.assign(snapRef.current, fresh);
    setStats(null);
    setPhase('title');
    syncBodyState('title');
  }, [difficulty, clearHeldInputs]);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      soundRef.current?.setMuted(next);
      return next;
    });
  }, []);

  const handleToggleFullscreen = useCallback(() => {
    const el = document.documentElement;
    if (!document.fullscreenElement) {
      el.requestFullscreen?.().catch(() => {});
      // Best-effort landscape lock on supported Android browsers
      try {
        const ori = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
        ori?.lock?.('landscape').catch(() => {});
      } catch {
        // ignore unsupported browsers
      }
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }, []);

  const handleTouchChange = useCallback((key: keyof InputState, active: boolean) => {
    soundRef.current?.unlock();
    touchInputRef.current[key] = active;
  }, []);

  // Track fullscreen status changes
  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Keep latest handlers in refs for keyboard listeners
  const startRef = useRef(handleStart);
  const pauseRef = useRef(handleTogglePause);
  const muteRef = useRef(handleToggleMute);
  startRef.current = handleStart;
  pauseRef.current = handleTogglePause;
  muteRef.current = handleToggleMute;

  // Mount Canvas2D engine + 60 FPS loop ONCE
  useEffect(() => {
    const renderer = new ArenaRenderer();
    renderer.onLoadProgress = (loaded, total) => {
      setLoadPct(Math.round((loaded / Math.max(1, total)) * 100));
    };
    rendererRef.current = renderer;

    const sound = new SoundEngine();
    soundRef.current = sound;

    // Support ?autostart=1 to jump directly into active combat
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      startMatch(snapRef.current, 'normal');
      setPhase('playing');
      syncBodyState('playing');
    } else {
      syncBodyState('title');
    }

    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');

    const resize = () => {
      if (!canvas) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(1, Math.round(rect.width * dpr));
      const h = Math.max(1, Math.round(rect.height * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
    };
    resize();
    const ro = new ResizeObserver(resize);
    if (canvas) ro.observe(canvas);

    // Keyboard controls (WASD / Arrows + J/Z/Space Attack + K/X/Shift Power + P/Esc Pause + R Restart + M Mute)
    const onKeyDown = (e: KeyboardEvent) => {
      sound.unlock();
      const k = e.key.toLowerCase();
      const curPhase = snapRef.current.phase;

      if (curPhase === 'title' && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        startRef.current();
        return;
      }
      if ((curPhase === 'victory' || curPhase === 'defeat') && e.key === 'Enter') {
        e.preventDefault();
        startRef.current();
        return;
      }
      if (k === 'escape' || k === 'p') {
        if (curPhase === 'playing' || curPhase === 'paused') {
          e.preventDefault();
          pauseRef.current();
        }
        return;
      }
      if (k === 'm') {
        muteRef.current();
        return;
      }
      if (k === 'r' && (curPhase === 'playing' || curPhase === 'paused')) {
        startRef.current();
        return;
      }

      if (e.key === 'ArrowLeft' || k === 'a') kbInputRef.current.left = true;
      if (e.key === 'ArrowRight' || k === 'd') kbInputRef.current.right = true;
      if (e.key === 'ArrowUp' || k === 'w') {
        e.preventDefault();
        kbInputRef.current.up = true;
      }
      if (e.key === 'ArrowDown' || k === 's') {
        e.preventDefault();
        kbInputRef.current.down = true;
      }
      if (k === 'j' || k === 'z' || e.key === ' ') {
        e.preventDefault();
        kbInputRef.current.attack = true;
      }
      if (k === 'k' || k === 'x' || k === 'l') {
        e.preventDefault();
        kbInputRef.current.power = true;
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (e.key === 'ArrowLeft' || k === 'a') kbInputRef.current.left = false;
      if (e.key === 'ArrowRight' || k === 'd') kbInputRef.current.right = false;
      if (e.key === 'ArrowUp' || k === 'w') kbInputRef.current.up = false;
      if (e.key === 'ArrowDown' || k === 's') kbInputRef.current.down = false;
      if (k === 'j' || k === 'z' || e.key === ' ') kbInputRef.current.attack = false;
      if (k === 'k' || k === 'x' || k === 'l') kbInputRef.current.power = false;
    };

    const onBlur = () => {
      kbInputRef.current = emptyInput();
      touchInputRef.current = emptyInput();
    };
    const onVis = () => {
      if (document.hidden) {
        kbInputRef.current = emptyInput();
        touchInputRef.current = emptyInput();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVis);

    let rafId = 0;
    let lastTs = performance.now();
    let lastPhaseEmitted: GamePhase = snapRef.current.phase;

    const tick = (now: number) => {
      const rawDt = Math.min(0.05, Math.max(0, (now - lastTs) / 1000));
      lastTs = now;

      const s = snapRef.current;
      // Merge keyboard & touch inputs
      const m = mergedInputRef.current;
      m.left = kbInputRef.current.left || touchInputRef.current.left;
      m.right = kbInputRef.current.right || touchInputRef.current.right;
      m.up = kbInputRef.current.up || touchInputRef.current.up;
      m.down = kbInputRef.current.down || touchInputRef.current.down;
      m.attack = kbInputRef.current.attack || touchInputRef.current.attack;
      m.power = kbInputRef.current.power || touchInputRef.current.power;

      stepGame(s, m, bufferRef.current, rawDt);
      sound.handleEvents(s.events);

      // Update React only when discrete game phase changes!
      if (s.phase !== lastPhaseEmitted) {
        lastPhaseEmitted = s.phase;
        setPhase(s.phase);
        syncBodyState(s.phase);
        if (s.phase === 'victory' || s.phase === 'defeat') {
          setStats(s.stats);
        }
      }

      // Direct DOM updates for 60 FPS smooth bars & timers (zero React reconciliation!)
      const bPct = Math.max(0, s.best.hp / s.best.maxHp);
      const bTrail = Math.max(0, s.best.displayHp / s.best.maxHp);
      const mPct = Math.max(0, s.monster.hp / s.monster.maxHp);
      const mTrail = Math.max(0, s.monster.displayHp / s.monster.maxHp);

      if (hudRefs.bestHpFill.current) {
        hudRefs.bestHpFill.current.style.transform = `scaleX(${bPct})`;
      }
      if (hudRefs.bestHpTrail.current) {
        hudRefs.bestHpTrail.current.style.transform = `scaleX(${bTrail})`;
      }
      if (hudRefs.bestHpText.current) {
        hudRefs.bestHpText.current.textContent = String(Math.ceil(s.best.hp));
      }
      if (hudRefs.monsterHpFill.current) {
        hudRefs.monsterHpFill.current.style.transform = `scaleX(${mPct})`;
      }
      if (hudRefs.monsterHpTrail.current) {
        hudRefs.monsterHpTrail.current.style.transform = `scaleX(${mTrail})`;
      }
      if (hudRefs.monsterHpText.current) {
        hudRefs.monsterHpText.current.textContent = String(Math.ceil(s.monster.hp));
      }
      if (hudRefs.timerText.current) {
        hudRefs.timerText.current.textContent = String(Math.ceil(s.timer)).padStart(2, '0');
      }

      // 40-second Power cooldown indicator on HUD bar + touch button ring
      const pReady = s.best.powerCooldown <= 0.01;
      const pFrac = pReady ? 1 : Math.max(0, 1 - s.best.powerCooldown / s.best.powerMaxCooldown);
      const pSec = Math.ceil(s.best.powerCooldown);

      if (hudRefs.powerFill.current) {
        hudRefs.powerFill.current.style.transform = `scaleX(${pFrac})`;
      }
      if (pReady !== lastPowerReadyRef.current || pSec !== lastPowerSecRef.current) {
        lastPowerReadyRef.current = pReady;
        lastPowerSecRef.current = pSec;
        if (hudRefs.powerLabel.current) {
          hudRefs.powerLabel.current.textContent = pReady ? 'SIAP' : `${pSec}d`;
          hudRefs.powerLabel.current.style.color = pReady ? '#fef08a' : '#cbd5e1';
        }
        if (touchRefs.powerBtn.current) {
          touchRefs.powerBtn.current.dataset.ready = pReady ? 'true' : 'false';
          touchRefs.powerBtn.current.classList.toggle('power-ready-glow', pReady);
        }
        if (touchRefs.powerText.current) {
          touchRefs.powerText.current.textContent = pReady ? 'POWER' : `${pSec}s`;
        }
        if (touchRefs.powerSub.current) {
          touchRefs.powerSub.current.textContent = pReady ? 'Siap' : `Tunggu ${pSec} detik`;
        }
      }
      if (touchRefs.powerRing.current) {
        const offset = RING_CIRCUMFERENCE * (1 - pFrac);
        touchRefs.powerRing.current.setAttribute('stroke-dashoffset', String(offset));
        touchRefs.powerRing.current.setAttribute('stroke', pReady ? '#fde047' : '#38bdf8');
      }

      // Live combo counter
      if (hudRefs.comboWrap.current && hudRefs.comboNum.current) {
        if (s.phase === 'playing' && s.best.comboCount >= 2) {
          hudRefs.comboWrap.current.classList.remove('hidden');
          hudRefs.comboWrap.current.classList.add('flex');
          hudRefs.comboNum.current.textContent = String(s.best.comboCount);
        } else {
          hudRefs.comboWrap.current.classList.add('hidden');
          hudRefs.comboWrap.current.classList.remove('flex');
        }
      }

      // Center combat banners (LAWAN!, JURUS!, K.O.!)
      if (hudRefs.bannerWrap.current && hudRefs.bannerText.current) {
        if (s.bannerTimer > 0 && s.bannerText) {
          hudRefs.bannerWrap.current.classList.remove('hidden');
          if (lastBannerRef.current !== s.bannerText) {
            lastBannerRef.current = s.bannerText;
            hudRefs.bannerText.current.textContent = s.bannerText;
            hudRefs.bannerWrap.current.classList.remove('banner-pop');
            // restart animation cleanly
            void hudRefs.bannerWrap.current.offsetWidth;
            hudRefs.bannerWrap.current.classList.add('banner-pop');
          }
        } else {
          hudRefs.bannerWrap.current.classList.add('hidden');
          lastBannerRef.current = '';
        }
      }

      // Render Canvas2D scene
      if (canvas && ctx) {
        renderer.render(ctx, canvas.width, canvas.height, s);
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#140c0a]">
      {/* Isolated Full-Viewport Arena Canvas */}
      <canvas
        ref={canvasRef}
        data-testid="game-canvas"
        className="block h-full w-full"
      />

      {/* Active Gameplay HUD */}
      {phase !== 'title' && (
        <GameHUD
          refs={hudRefs}
          difficulty={difficulty}
          muted={muted}
          isFullscreen={isFullscreen}
          isPaused={phase === 'paused'}
          onToggleMute={handleToggleMute}
          onToggleFullscreen={handleToggleFullscreen}
          onTogglePause={handleTogglePause}
          onRestart={() => handleStart()}
        />
      )}

      {/* Ergonomic Mobile Multitouch Fighting Controls */}
      <TouchControls
        refs={touchRefs}
        onChange={handleTouchChange}
        visible={phase === 'playing'}
      />

      {/* TITLE SCREEN OVERLAY */}
      {phase === 'title' && (
        <div className="pointer-events-auto fixed inset-0 z-30 flex flex-col items-center justify-between bg-gradient-to-b from-[#140a08]/50 via-transparent to-[#140a08]/68 px-4 py-5 sm:py-8">
          {/* Top corner minimal fullscreen button */}
          <div className="flex w-full max-w-6xl items-center justify-end">
            <button
              type="button"
              onClick={handleToggleFullscreen}
              aria-label={isFullscreen ? 'Keluar layar penuh' : 'Layar penuh'}
              className="flex h-9 items-center gap-1.5 rounded-md border border-amber-200/35 bg-[#1b0e0b]/80 px-3 text-xs font-semibold text-amber-100 transition-colors hover:bg-amber-900/70"
            >
              {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">{isFullscreen ? 'Normal' : 'Layar Penuh'}</span>
            </button>
          </div>

          {/* Center Arcade Emblem & Start CTA positioned over upper sky negative space so both fighters stay visible! */}
          <div className="flex flex-col items-center text-center -mt-4 sm:-mt-10">
            <svg
              viewBox="0 0 640 132"
              className="h-20 w-auto max-w-[92vw] drop-shadow-[0_8px_18px_rgba(0,0,0,0.8)] sm:h-32"
              role="img"
              aria-label="BEST FIGHTER"
            >
              <defs>
                <linearGradient id="goldTitle" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#fef08a" />
                  <stop offset="52%" stopColor="#f59e0b" />
                  <stop offset="100%" stopColor="#b45309" />
                </linearGradient>
                <linearGradient id="crimsonTitle" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#fb923c" />
                  <stop offset="50%" stopColor="#ef4444" />
                  <stop offset="100%" stopColor="#7f1d1d" />
                </linearGradient>
              </defs>
              {/* Emblem backing slash */}
              <polygon points="48,18 612,10 592,116 28,124" fill="rgba(26,10,8,0.82)" stroke="#f59e0b" strokeWidth="4" />
              <text
                x="320"
                y="74"
                textAnchor="middle"
                fontFamily="Barlow Condensed, sans-serif"
                fontWeight="800"
                fontStyle="italic"
                fontSize="74"
                letterSpacing="4"
                fill="url(#goldTitle)"
                stroke="#180806"
                strokeWidth="7"
                paintOrder="stroke fill"
              >
                BEST FIGHTER
              </text>
              <text
                x="320"
                y="108"
                textAnchor="middle"
                fontFamily="Barlow Condensed, sans-serif"
                fontWeight="700"
                fontSize="24"
                letterSpacing="9"
                fill="url(#crimsonTitle)"
                stroke="#120605"
                strokeWidth="4"
                paintOrder="stroke fill"
              >
                BEST VS MONSTER
              </text>
            </svg>

            {/* Difficulty selector */}
            <div className="mt-5 flex items-center gap-1 rounded-lg border border-amber-300/35 bg-[#1b0e0b]/90 p-1 shadow-[0_4px_14px_rgba(0,0,0,0.6)]">
              {(['easy', 'normal', 'hard'] as Difficulty[]).map((d) => {
                const active = difficulty === d;
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => {
                      setDifficulty(d);
                      snapRef.current = createGameSnapshot(d, 'title');
                    }}
                    className={`rounded-md px-4 py-1.5 text-xs font-bold tracking-wide transition-colors sm:text-sm ${
                      active
                        ? 'bg-amber-500 text-stone-950 shadow-sm'
                        : 'text-amber-100/80 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    {DIFFICULTY_CONFIGS[d].label}
                  </button>
                );
              })}
            </div>

            {/* Primary Start CTA */}
            <button
              type="button"
              data-start="true"
              onClick={() => handleStart()}
              className="font-display mt-5 flex items-center gap-2.5 rounded-lg border-2 border-amber-200 bg-gradient-to-b from-amber-400 via-orange-500 to-red-700 px-10 py-3 text-2xl font-extrabold italic tracking-wider text-white shadow-[0_8px_28px_rgba(234,88,12,0.55)] transition-transform hover:scale-105 active:scale-95 sm:px-12 sm:py-3.5 sm:text-3xl"
            >
              <Play className="h-6 w-6 fill-current" />
              START GAME
            </button>
          </div>

          {/* Flat single-line control hint */}
          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-center text-xs font-medium text-amber-100/85 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
            <span>Panah / WASD: Gerak</span>
            <span aria-hidden="true">·</span>
            <span>J / Spasi: Attack</span>
            <span aria-hidden="true">·</span>
            <span>K: Power (40s)</span>
            <span aria-hidden="true">·</span>
            <span>Bawah+Atk: Serangan Bawah</span>
            <span aria-hidden="true">·</span>
            <span>Maju+Atk: Serangan Api</span>
            {loadPct < 100 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums text-amber-300">Memuat {loadPct}%</span>
              </>
            )}
          </div>
        </div>
      )}

      {/* PAUSE MODAL */}
      {phase === 'paused' && (
        <div className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-black/62 p-4">
          <div className="w-full max-w-sm rounded-xl border-2 border-amber-400/80 bg-[#1f100c] p-6 text-center shadow-[0_14px_40px_rgba(0,0,0,0.85)]">
            <div className="mb-1 flex justify-center">
              <Pause className="h-8 w-8 text-amber-400" />
            </div>
            <h2 className="font-display text-4xl font-extrabold italic tracking-wide text-amber-200">
              PAUSE
            </h2>
            <p className="mt-1 text-xs font-medium text-amber-100/70">
              Tingkat {DIFFICULTY_CONFIGS[difficulty].label}
            </p>
            <div className="mt-6 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={handleTogglePause}
                className="font-display flex w-full items-center justify-center gap-2 rounded-lg border border-amber-200 bg-amber-500 py-2.5 text-xl font-extrabold tracking-wide text-stone-950 transition-colors hover:bg-amber-400"
              >
                <Play className="h-5 w-5 fill-current" />
                RESUME
              </button>
              <button
                type="button"
                onClick={() => handleStart()}
                className="font-display flex w-full items-center justify-center gap-2 rounded-lg border border-amber-200/35 bg-stone-800 py-2.5 text-lg font-bold tracking-wide text-amber-100 transition-colors hover:bg-stone-700"
              >
                <RotateCcw className="h-4 w-4" />
                RESTART
              </button>
              <button
                type="button"
                onClick={handleReturnTitle}
                className="w-full rounded-lg py-2 text-sm font-semibold text-amber-200/75 transition-colors hover:bg-white/5 hover:text-white"
              >
                Menu Utama
              </button>
            </div>
          </div>
        </div>
      )}

      {/* VICTORY / GAME OVER MODAL */}
      {(phase === 'victory' || phase === 'defeat') && stats && (
        <div className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-black/68 p-4">
          <div
            className={`w-full max-w-md rounded-xl border-2 bg-[#1e0f0c] p-6 text-center shadow-[0_18px_48px_rgba(0,0,0,0.9)] ${
              phase === 'victory' ? 'border-amber-400' : 'border-red-500'
            }`}
          >
            {phase === 'victory' && (
              <div className="mb-1 flex justify-center">
                <Trophy className="h-9 w-9 text-amber-300" />
              </div>
            )}
            <h2
              data-testid="result-title"
              className={`font-display text-5xl font-extrabold italic tracking-wider ${
                phase === 'victory' ? 'text-amber-300' : 'text-red-400'
              }`}
            >
              {phase === 'victory' ? 'YOU WIN!' : 'GAME OVER'}
            </h2>
            <p className="mt-1 text-xs font-medium text-amber-100/75">
              {stats.reason === 'ko'
                ? phase === 'victory'
                  ? 'MONSTER berhasil dikalahkan dengan K.O.!'
                  : 'BEST tumbang oleh serangan MONSTER.'
                : phase === 'victory'
                  ? 'Waktu habis — sisa HP BEST lebih unggul.'
                  : 'Waktu habis — sisa HP MONSTER lebih unggul.'}
            </p>

            {/* Concise Tabular Combat Summary */}
            <div className="mt-5 grid grid-cols-3 gap-2 rounded-lg border border-amber-200/15 bg-black/35 p-3">
              <div>
                <div className="text-[11px] font-medium text-amber-100/60">Waktu</div>
                <div className="font-display tabular-nums text-2xl font-extrabold text-white">
                  {stats.elapsedSeconds}d
                </div>
              </div>
              <div>
                <div className="text-[11px] font-medium text-amber-100/60">Damage</div>
                <div className="font-display tabular-nums text-2xl font-extrabold text-amber-300">
                  {stats.damageDealt}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-medium text-amber-100/60">Kombo</div>
                <div className="font-display tabular-nums text-2xl font-extrabold text-cyan-300">
                  {stats.maxCombo}x
                </div>
              </div>
            </div>

            <div className="mt-5 flex flex-col gap-2.5 sm:flex-row">
              <button
                type="button"
                data-start="true"
                onClick={() => handleStart()}
                className="font-display flex flex-1 items-center justify-center gap-2 rounded-lg border border-amber-200 bg-gradient-to-b from-amber-400 to-orange-600 py-2.5 text-xl font-extrabold tracking-wide text-stone-950 transition-transform hover:scale-[1.02] active:scale-[0.98]"
              >
                <RotateCcw className="h-5 w-5" />
                RESTART
              </button>
              <button
                type="button"
                onClick={handleReturnTitle}
                className="rounded-lg border border-amber-200/35 bg-stone-800 px-5 py-2.5 text-sm font-bold text-amber-100 transition-colors hover:bg-stone-700"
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
