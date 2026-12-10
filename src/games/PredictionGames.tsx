import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Coins,
  Copy,
  History,
  Lock,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Timer,
  TrendingUp,
  Zap,
} from 'lucide-react';
import { usePlatform } from '../context/PlatformContext.tsx';
import { computeDelta60, prepareCanvas2d, useSmoothCountdownBar } from '../lib/frameLoop.ts';
import { soundFx } from '../lib/sound.ts';
import type { PredictionRoundHistoryItem } from '../shared/types.ts';

type PredictionColour = 'crimson' | 'emerald' | 'violet';

interface ActivePickEntry {
  id: string;
  roundId: string;
  pick: string;
  stake: number;
  multiplier: number;
  mode: 'live' | 'practice';
}

interface SettledOutcomeBanner {
  roundId: string;
  winningColour: PredictionColour;
  winningNumber: number;
  totalStake: number;
  totalPayout: number;
  mode: 'live' | 'practice';
}

interface WheelParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

const WHEEL_COLORS: Record<PredictionColour, { fill: string; stroke: string; glow: string; label: string }> = {
  emerald: {
    fill: '#059669',
    stroke: '#34D399',
    glow: 'rgba(52, 211, 153, 0.45)',
    label: 'Emerald',
  },
  crimson: {
    fill: '#E11D48',
    stroke: '#FB7185',
    glow: 'rgba(251, 113, 133, 0.45)',
    label: 'Crimson',
  },
  violet: {
    fill: '#7C3AED',
    stroke: '#A78BFA',
    glow: 'rgba(167, 139, 250, 0.5)',
    label: 'Violet',
  },
};

function getColourForNumber(num: number): PredictionColour {
  if (num === 0 || num === 5) return 'violet';
  return num % 2 === 0 ? 'emerald' : 'crimson';
}

function getMultiplierForPick(pick: string): number {
  if (pick === 'violet') return 4.5;
  if (pick === 'crimson' || pick === 'emerald') return 2.0;
  if (pick === 'big' || pick === 'small') return 1.9;
  return 8.0;
}

function formatPickLabel(pick: string): string {
  if (pick === 'emerald') return 'Emerald';
  if (pick === 'crimson') return 'Crimson';
  if (pick === 'violet') return 'Violet';
  if (pick === 'big') return 'Big (5–9)';
  if (pick === 'small') return 'Small (0–4)';
  return `Number #${pick}`;
}

function evaluatePickWin(pick: string, winningNumber: number, winningColour: PredictionColour): boolean {
  if (pick === 'crimson' || pick === 'emerald' || pick === 'violet') return pick === winningColour;
  if (pick === 'big') return winningNumber >= 5;
  if (pick === 'small') return winningNumber < 5;
  return pick === String(winningNumber);
}

async function computeSha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function PredictionGames({ mode }: { mode: 'colour_game' | 'number_game' }) {
  const { user, wallet, colourRound, numberRound, deductEntryCoins, placePredictionBet, openAuthModal, showToast } =
    usePlatform();
  const round = mode === 'colour_game' ? colourRound : numberRound;
  const durationSec = round?.roundDurationSec ?? 40;

  const [playMode, setPlayMode] = useState<'live' | 'practice'>(user ? 'live' : 'practice');
  const [practiceCoins, setPracticeCoins] = useState<number>(1000);
  const [stake, setStake] = useState<number>(50);
  const [instantMode, setInstantMode] = useState<boolean>(true);
  const [pendingPick, setPendingPick] = useState<string>(mode === 'colour_game' ? 'emerald' : 'big');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [activePicks, setActivePicks] = useState<ActivePickEntry[]>([]);
  const [lastRoundBets, setLastRoundBets] = useState<Array<{ pick: string; stake: number }>>([]);
  const [lastOutcome, setLastOutcome] = useState<SettledOutcomeBanner | null>(null);
  const [inspectedHistory, setInspectedHistory] = useState<PredictionRoundHistoryItem | null>(null);
  const [verifiedHashMatch, setVerifiedHashMatch] = useState<boolean | null>(null);
  const [verifyingHash, setVerifyingHash] = useState<boolean>(false);
  const [copiedHash, setCopiedHash] = useState<boolean>(false);

  const roundBarRef = useRef<HTMLDivElement | null>(null);
  const wheelCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const timerReadoutRef = useRef<HTMLSpanElement | null>(null);

  const activePicksRef = useRef<ActivePickEntry[]>([]);
  activePicksRef.current = activePicks;

  const prevRoundIdRef = useRef<string | null>(null);
  const lastSettledIdRef = useRef<string | null>(null);
  const prevSecondsTickRef = useRef<number>(15);

  // Switch automatically to live mode when a user signs in
  useEffect(() => {
    if (user) {
      setPlayMode('live');
    }
  }, [user]);

  useSmoothCountdownBar(
    roundBarRef,
    round?.secondsLeft ?? 0,
    durationSec,
    Boolean(round && round.secondsLeft > 0),
    round?.roundId
  );

  // Smooth sub-second timer text readout + subtle final-3s tick sound
  const timerAnchorRef = useRef<{ sec: number; at: number; roundId: string }>({
    sec: round?.secondsLeft ?? 40,
    at: performance.now(),
    roundId: round?.roundId ?? '',
  });

  useEffect(() => {
    if (!round) return;
    timerAnchorRef.current = {
      sec: round.secondsLeft,
      at: performance.now(),
      roundId: round.roundId,
    };
    if (round.secondsLeft <= 3 && round.secondsLeft > 0 && prevSecondsTickRef.current !== round.secondsLeft) {
      soundFx.playClick();
    }
    prevSecondsTickRef.current = round.secondsLeft;
  }, [round]);

  useEffect(() => {
    if (!round?.roundId) return;
    let raf = 0;
    const updateTimer = (now: number) => {
      const el = timerReadoutRef.current;
      if (el) {
        const elapsed = (now - timerAnchorRef.current.at) / 1000;
        const smoothSec = Math.max(0, timerAnchorRef.current.sec - elapsed);
        el.textContent = `${smoothSec.toFixed(1)}s`;
      }
      raf = requestAnimationFrame(updateTimer);
    };
    raf = requestAnimationFrame(updateTimer);
    return () => cancelAnimationFrame(raf);
  }, [round?.roundId]);

  // Wheel animation state driven at native display FPS (120Hz+)
  const wheelStateRef = useRef<{
    angle: number;
    phase: 'open' | 'locked' | 'settled';
    revealUntil: number;
    revealNumber: number | null;
    revealColour: PredictionColour | null;
    spinStartAngle: number;
    spinTargetAngle: number;
    spinStartAt: number;
    spinDurationMs: number;
    isSettlingAnim: boolean;
    particles: WheelParticle[];
  }>({
    angle: 0,
    phase: 'open',
    revealUntil: 0,
    revealNumber: null,
    revealColour: null,
    spinStartAngle: 0,
    spinTargetAngle: 0,
    spinStartAt: 0,
    spinDurationMs: 950,
    isSettlingAnim: false,
    particles: [],
  });

  useEffect(() => {
    if (!round) return;
    wheelStateRef.current.phase = round.phase;
  }, [round]);

  // Handle round transitions and settlement outcomes (including Practice Mode payouts)
  useEffect(() => {
    if (!round) return;

    if (prevRoundIdRef.current && prevRoundIdRef.current !== round.roundId) {
      const priorBets = activePicksRef.current.filter((p) => p.roundId === prevRoundIdRef.current);
      if (priorBets.length > 0) {
        setLastRoundBets(priorBets.map((b) => ({ pick: b.pick, stake: b.stake })));
      }
      setActivePicks((prev) => prev.filter((p) => p.roundId === round.roundId));
    }
    prevRoundIdRef.current = round.roundId;

    const settled = round.lastSettled;
    if (settled && settled.roundId !== lastSettledIdRef.current) {
      const isInitialMount = lastSettledIdRef.current === null;
      lastSettledIdRef.current = settled.roundId;

      if (!isInitialMount) {
        // Trigger smooth wheel landing animation
        const ws = wheelStateRef.current;
        const sliceAngle = (Math.PI * 2) / 10;
        const targetMod = (-Math.PI / 2 - (settled.number + 0.5) * sliceAngle + Math.PI * 4) % (Math.PI * 2);
        const currentMod = ((ws.angle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
        let delta = targetMod - currentMod;
        if (delta < 0) delta += Math.PI * 2;
        ws.spinStartAngle = ws.angle;
        ws.spinTargetAngle = ws.angle + delta + Math.PI * 4;
        ws.spinStartAt = performance.now();
        ws.spinDurationMs = 920;
        ws.isSettlingAnim = true;
        ws.revealNumber = settled.number;
        ws.revealColour = settled.colour;
        ws.revealUntil = performance.now() + 2600;

        const burstColor = WHEEL_COLORS[settled.colour].stroke;
        const nextParticles: WheelParticle[] = [];
        for (let i = 0; i < 24; i++) {
          const theta = (Math.PI * 2 * i) / 24 + Math.random() * 0.2;
          const speed = 1.6 + Math.random() * 2.8;
          nextParticles.push({
            x: 130,
            y: 130,
            vx: Math.cos(theta) * speed,
            vy: Math.sin(theta) * speed,
            life: 1,
            maxLife: 0.75 + Math.random() * 0.45,
            color: i % 3 === 0 ? '#FBBF24' : burstColor,
            size: 2.2 + Math.random() * 2.2,
          });
        }
        ws.particles = nextParticles;

        // Evaluate local bets for this settled round
        const roundBets = activePicksRef.current.filter((p) => p.roundId === settled.roundId);
        if (roundBets.length > 0) {
          let totalStake = 0;
          let totalPayout = 0;
          let usedPractice = false;
          for (const bet of roundBets) {
            totalStake += bet.stake;
            if (bet.mode === 'practice') usedPractice = true;
            if (evaluatePickWin(bet.pick, settled.number, settled.colour)) {
              totalPayout += Math.round(bet.stake * bet.multiplier);
            }
          }
          if (usedPractice && totalPayout > 0) {
            setPracticeCoins((c) => c + totalPayout);
            soundFx.playWin();
          } else if (usedPractice) {
            soundFx.playLose();
          }
          setLastOutcome({
            roundId: settled.roundId,
            winningColour: settled.colour,
            winningNumber: settled.number,
            totalStake,
            totalPayout,
            mode: usedPractice ? 'practice' : 'live',
          });
        }
      }
    }
  }, [round]);

  // 120fps Canvas Radial Wheel Renderer
  useEffect(() => {
    const canvas = wheelCanvasRef.current;
    if (!canvas) return;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0;
    let lastTime = performance.now();

    const drawFrame = (now: number) => {
      const dt = computeDelta60(now, lastTime);
      lastTime = now;
      const ws = wheelStateRef.current;

      if (ws.isSettlingAnim) {
        const elapsed = now - ws.spinStartAt;
        const progress = reducedMotion ? 1 : Math.min(1, elapsed / ws.spinDurationMs);
        const eased = 1 - Math.pow(1 - progress, 4);
        ws.angle = ws.spinStartAngle + (ws.spinTargetAngle - ws.spinStartAngle) * eased;
        if (progress >= 1) {
          ws.isSettlingAnim = false;
        }
      } else if (!reducedMotion) {
        const speed = ws.phase === 'locked' ? 0.088 : 0.0085;
        ws.angle += speed * dt;
      }

      const ctx = prepareCanvas2d(canvas, 260, 260, false);
      if (ctx) {
        ctx.clearRect(0, 0, 260, 260);
        const cx = 130;
        const cy = 130;
        const outerR = 108;
        const innerR = 46;
        const sliceAngle = (Math.PI * 2) / 10;

        // Outer countdown halo track
        ctx.beginPath();
        ctx.arc(cx, cy, outerR + 10, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(30, 41, 59, 0.85)';
        ctx.lineWidth = 4;
        ctx.stroke();

        const anchor = timerAnchorRef.current;
        const smoothRemaining = Math.max(0, anchor.sec - (now - anchor.at) / 1000);
        const arcRatio = Math.max(0, Math.min(1, smoothRemaining / durationSec));
        ctx.beginPath();
        ctx.arc(cx, cy, outerR + 10, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * arcRatio);
        ctx.strokeStyle = ws.phase === 'locked' ? '#FBBF24' : '#10B981';
        ctx.lineCap = 'round';
        ctx.lineWidth = 4;
        ctx.stroke();
        ctx.lineCap = 'butt';

        // 10-slice colour + number wheel
        for (let i = 0; i < 10; i++) {
          const start = ws.angle + i * sliceAngle;
          const end = start + sliceAngle;
          const col = getColourForNumber(i);
          const palette = WHEEL_COLORS[col];
          const isWinnerHighlighted =
            !ws.isSettlingAnim && now < ws.revealUntil && ws.revealNumber === i;

          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(start) * innerR, cy + Math.sin(start) * innerR);
          ctx.arc(cx, cy, outerR, start, end);
          ctx.arc(cx, cy, innerR, end, start, true);
          ctx.closePath();

          ctx.fillStyle = isWinnerHighlighted ? palette.stroke : palette.fill;
          ctx.fill();
          ctx.lineWidth = 1.5;
          ctx.strokeStyle = '#04110b';
          ctx.stroke();

          // Number label inside slice
          const mid = start + sliceAngle / 2;
          const labelR = (outerR + innerR) / 2 + 2;
          ctx.save();
          ctx.translate(cx + Math.cos(mid) * labelR, cy + Math.sin(mid) * labelR);
          ctx.rotate(mid + Math.PI / 2);
          ctx.fillStyle = isWinnerHighlighted ? '#04110b' : '#FFFFFF';
          ctx.font = '700 15px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(i), 0, 0);
          ctx.restore();
        }

        // Outer metallic bezel
        ctx.beginPath();
        ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.32)';
        ctx.lineWidth = 2;
        ctx.stroke();

        // Center hub
        ctx.beginPath();
        ctx.arc(cx, cy, innerR - 2, 0, Math.PI * 2);
        ctx.fillStyle = '#06150e';
        ctx.fill();
        ctx.strokeStyle =
          !ws.isSettlingAnim && now < ws.revealUntil && ws.revealColour
            ? WHEEL_COLORS[ws.revealColour].stroke
            : 'rgba(16, 185, 129, 0.55)';
        ctx.lineWidth = 2.5;
        ctx.stroke();

        // Center text: reveal orb or live phase
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        if (!ws.isSettlingAnim && now < ws.revealUntil && ws.revealNumber !== null && ws.revealColour) {
          ctx.fillStyle = WHEEL_COLORS[ws.revealColour].stroke;
          ctx.font = '800 22px "JetBrains Mono", monospace';
          ctx.fillText(`#${ws.revealNumber}`, cx, cy - 7);
          ctx.fillStyle = '#E2E8F0';
          ctx.font = '600 9px "Plus Jakarta Sans", sans-serif';
          ctx.fillText(WHEEL_COLORS[ws.revealColour].label.toUpperCase(), cx, cy + 14);
        } else {
          ctx.fillStyle = ws.phase === 'locked' ? '#FBBF24' : '#34D399';
          ctx.font = '700 11px "JetBrains Mono", monospace';
          ctx.fillText(ws.phase === 'locked' ? 'LOCKED' : 'OPEN', cx, cy - 6);
          ctx.fillStyle = '#94A3B8';
          ctx.font = '600 10px "JetBrains Mono", monospace';
          ctx.fillText(`${Math.ceil(smoothRemaining)}s`, cx, cy + 11);
        }

        // Top 12-o'clock gold pointer
        ctx.beginPath();
        ctx.moveTo(cx, cy - outerR + 6);
        ctx.lineTo(cx - 9, cy - outerR - 11);
        ctx.lineTo(cx + 9, cy - outerR - 11);
        ctx.closePath();
        ctx.fillStyle = '#FBBF24';
        ctx.fill();
        ctx.strokeStyle = '#04110b';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        // Celebration particles
        if (ws.particles.length > 0 && !reducedMotion) {
          const alive: WheelParticle[] = [];
          for (const p of ws.particles) {
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            p.vx *= Math.pow(0.96, dt);
            p.vy *= Math.pow(0.96, dt);
            p.life -= 0.016 * dt;
            if (p.life > 0) {
              alive.push(p);
              ctx.globalAlpha = Math.max(0, p.life);
              ctx.beginPath();
              ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
              ctx.fillStyle = p.color;
              ctx.fill();
            }
          }
          ctx.globalAlpha = 1;
          ws.particles = alive;
        }
      }

      raf = requestAnimationFrame(drawFrame);
    };

    raf = requestAnimationFrame(drawFrame);
    return () => cancelAnimationFrame(raf);
  }, [durationSec]);

  // Trend analytics computed strictly from real settled history
  const analytics = useMemo(() => {
    const history = round?.history || [];
    const total = history.length;
    if (total === 0) {
      return { emeraldPct: 0, crimsonPct: 0, violetPct: 0, bigPct: 0, smallPct: 0, streakText: 'First round active' };
    }
    let emerald = 0;
    let crimson = 0;
    let violet = 0;
    let big = 0;
    for (const h of history) {
      if (h.colour === 'emerald') emerald += 1;
      else if (h.colour === 'crimson') crimson += 1;
      else violet += 1;
      if (h.number >= 5) big += 1;
    }
    const firstCol = history[0].colour;
    let streak = 0;
    for (const h of history) {
      if (h.colour === firstCol) streak += 1;
      else break;
    }
    return {
      emeraldPct: Math.round((emerald / total) * 100),
      crimsonPct: Math.round((crimson / total) * 100),
      violetPct: Math.round((violet / total) * 100),
      bigPct: Math.round((big / total) * 100),
      smallPct: Math.round(((total - big) / total) * 100),
      streakText: `${WHEEL_COLORS[firstCol].label} x${streak}`,
    };
  }, [round?.history]);

  const currentRoundPicks = useMemo(
    () => (round ? activePicks.filter((p) => p.roundId === round.roundId) : []),
    [activePicks, round]
  );

  const stakeByPick = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of currentRoundPicks) {
      map.set(p.pick, (map.get(p.pick) ?? 0) + p.stake);
    }
    return map;
  }, [currentRoundPicks]);

  const placePrediction = useCallback(
    async (pick: string, overrideStake?: number) => {
      if (!round) return;
      const betStake = overrideStake ?? stake;
      if (betStake < 10 || betStake > 5000) {
        showToast('Stake must be between 10 and 5,000 coins.', 'error');
        return;
      }
      if (round.phase !== 'open' || round.secondsLeft <= 3) {
        showToast('Round locked! Wait for the next 40s cycle.', 'info');
        return;
      }
      if (currentRoundPicks.length >= 6) {
        showToast('Maximum 6 picks allowed per round.', 'info');
        return;
      }

      if (playMode === 'live') {
        if (!user) {
          openAuthModal('google');
          return;
        }
        setSubmitting(true);
        try {
          const ok = await deductEntryCoins(
            betStake,
            mode,
            'game_entry',
            `${mode === 'colour_game' ? 'Colour Arena' : 'Number Pulse'} round ${round.roundId} (${pick})`
          );
          if (!ok) {
            setSubmitting(false);
            return;
          }
          await placePredictionBet(mode, pick, betStake);
          soundFx.playCoin();
          setActivePicks((prev) => [
            ...prev,
            {
              id: `pk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              roundId: round.roundId,
              pick,
              stake: betStake,
              multiplier: getMultiplierForPick(pick),
              mode: 'live',
            },
          ]);
          showToast(`Locked ${betStake} Coins on ${formatPickLabel(pick)}`, 'success');
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'Unable to lock prediction', 'error');
        } finally {
          setSubmitting(false);
        }
      } else {
        if (practiceCoins < betStake) {
          showToast('Practice credits low. Tap Refill +1,000 Credits!', 'info');
          return;
        }
        setPracticeCoins((c) => c - betStake);
        soundFx.playCoin();
        setActivePicks((prev) => [
          ...prev,
          {
            id: `pk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            roundId: round.roundId,
            pick,
            stake: betStake,
            multiplier: getMultiplierForPick(pick),
            mode: 'practice',
          },
        ]);
        showToast(`Practice pick locked: ${betStake} on ${formatPickLabel(pick)}`, 'success');
      }
    },
    [
      round,
      stake,
      currentRoundPicks.length,
      playMode,
      user,
      openAuthModal,
      deductEntryCoins,
      mode,
      placePredictionBet,
      showToast,
      practiceCoins,
    ]
  );

  const handlePickTap = (pick: string) => {
    setPendingPick(pick);
    if (instantMode) {
      void placePrediction(pick);
    } else {
      soundFx.playClick();
    }
  };

  const handleRepeatLast = async () => {
    if (!round || lastRoundBets.length === 0) return;
    if (round.phase !== 'open' || round.secondsLeft <= 3) {
      showToast('Wait for the next open round to repeat picks.', 'info');
      return;
    }
    for (const item of lastRoundBets) {
      await placePrediction(item.pick, item.stake);
    }
  };

  const verifySeedItem = async (item: PredictionRoundHistoryItem) => {
    setInspectedHistory(item);
    setVerifiedHashMatch(null);
    if (!item.seedReveal) return;
    setVerifyingHash(true);
    try {
      const digest = await computeSha256Hex(item.seedReveal);
      setVerifiedHashMatch(digest === item.seedHash);
    } finally {
      setVerifyingHash(false);
    }
  };

  const copySeedHash = async () => {
    if (!round) return;
    try {
      await navigator.clipboard.writeText(round.seedHash);
      setCopiedHash(true);
      setTimeout(() => setCopiedHash(false), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  if (!round) {
    return (
      <div className="rounded-xl border border-emerald-900/60 bg-[#091c13] p-8 text-center text-sm text-slate-400">
        Synchronizing 40-second live pool round...
      </div>
    );
  }

  const isLocked = round.phase !== 'open' || round.secondsLeft <= 3;
  const availableBalance = playMode === 'live' ? wallet?.coinBalance ?? 0 : practiceCoins;

  const colourCards = [
    {
      id: 'emerald',
      label: 'Emerald',
      rule: 'Even · 2, 4, 6, 8',
      mult: '2.0x',
      cls: 'border-emerald-500/50 bg-emerald-600/20 text-emerald-100 hover:bg-emerald-600/35',
      orb: 'bg-emerald-400',
    },
    {
      id: 'violet',
      label: 'Violet',
      rule: 'Special · 0 & 5',
      mult: '4.5x',
      cls: 'border-violet-500/50 bg-violet-600/20 text-violet-100 hover:bg-violet-600/35',
      orb: 'bg-violet-400',
    },
    {
      id: 'crimson',
      label: 'Crimson',
      rule: 'Odd · 1, 3, 7, 9',
      mult: '2.0x',
      cls: 'border-rose-500/50 bg-rose-600/20 text-rose-100 hover:bg-rose-600/35',
      orb: 'bg-rose-400',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Top Mode & Balance Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-emerald-900/60 bg-[#091c13] px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 rounded-lg border border-emerald-900/60 bg-[#05120c] p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setPlayMode('live')}
              className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 transition-colors ${
                playMode === 'live' ? 'bg-emerald-500 text-slate-950' : 'text-slate-300 hover:text-white'
              }`}
            >
              Live Coins
            </button>
            <button
              type="button"
              onClick={() => setPlayMode('practice')}
              className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 transition-colors ${
                playMode === 'practice' ? 'bg-emerald-400 text-slate-950' : 'text-slate-300 hover:text-white'
              }`}
            >
              Free Practice
            </button>
          </div>

          <button
            type="button"
            onClick={() => setInstantMode((v) => !v)}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
              instantMode
                ? 'border-amber-400/50 bg-amber-400/15 text-amber-200'
                : 'border-emerald-800/60 bg-[#06150e] text-slate-300 hover:text-white'
            }`}
          >
            <Zap className="h-3.5 w-3.5" />
            {instantMode ? '1-Tap Instant On' : 'Confirm Before Lock'}
          </button>
        </div>

        <div className="flex items-center gap-3 text-xs">
          {playMode === 'live' && !user ? (
            <button
              type="button"
              onClick={() => openAuthModal('google')}
              className="whitespace-nowrap shrink-0 rounded-lg bg-emerald-500 px-3.5 py-1.5 font-semibold text-slate-950 hover:bg-emerald-400"
            >
              Sign In for Live Coins
            </button>
          ) : (
            <div className="flex items-center gap-2 font-mono tabular-nums">
              <Coins className="h-4 w-4 text-amber-300" />
              <span className="text-slate-400">{playMode === 'live' ? 'Wallet' : 'Demo'}:</span>
              <span className="text-sm font-bold text-amber-300">{availableBalance.toLocaleString()}</span>
              {playMode === 'practice' && practiceCoins < 200 && (
                <button
                  type="button"
                  onClick={() => setPracticeCoins((c) => c + 1000)}
                  className="ml-1 rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/25"
                >
                  +1,000 Free
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Main Split Arena */}
      <div className="grid gap-6 lg:grid-cols-[1.25fr_1fr]">
        {/* Left: 120fps Wheel + Controls + Pick Grid */}
        <div className="space-y-5 rounded-xl border border-emerald-900/60 bg-[#091c13] p-5">
          {/* Round Header + Countdown Bar */}
          <div className="space-y-3 border-b border-emerald-900/60 pb-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-xl font-bold text-white">
                  {mode === 'colour_game' ? 'Colour Prediction Arena' : 'Number Pulse Arena'}
                </h3>
                <p className="mt-0.5 font-mono text-xs text-slate-400">
                  Round {round.roundId} · 40s Pool Settlement · Non-cash credits
                </p>
              </div>
              <div className="flex items-center gap-2 rounded-lg border border-emerald-800/60 bg-[#05120c] px-3.5 py-2 font-mono tabular-nums">
                {isLocked ? (
                  <Lock className="h-4 w-4 text-amber-400" />
                ) : (
                  <Timer className="h-4 w-4 text-emerald-400" />
                )}
                <span ref={timerReadoutRef} className="w-12 text-right text-lg font-bold text-white">
                  {round.secondsLeft.toFixed(1)}s
                </span>
                <span className={`text-xs font-semibold ${isLocked ? 'text-amber-300' : 'text-emerald-300'}`}>
                  · {isLocked ? 'Locked' : 'Open'}
                </span>
              </div>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                ref={roundBarRef}
                className={`gpu-bar h-full w-full ${isLocked ? 'bg-amber-400' : 'bg-emerald-400'}`}
              />
            </div>
          </div>

          {/* Wheel + Last Outcome + Quick Trend Bead Strip */}
          <div className="grid items-center gap-5 sm:grid-cols-[260px_1fr]">
            <div className="flex flex-col items-center justify-center rounded-xl border border-emerald-900/60 bg-[#06150e] p-3">
              <canvas
                ref={wheelCanvasRef}
                width={260}
                height={260}
                className="h-[230px] w-[230px] sm:h-[250px] sm:w-[250px]"
              />
            </div>

            <div className="space-y-4">
              {lastOutcome ? (
                <div
                  className={`rounded-xl border p-3.5 text-xs ${
                    lastOutcome.totalPayout > 0
                      ? 'border-emerald-500/45 bg-emerald-500/10 text-emerald-100'
                      : 'border-emerald-800/60 bg-[#06150e] text-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] text-slate-400">
                      Settled {lastOutcome.roundId} · {lastOutcome.mode === 'practice' ? 'Demo' : 'Live'}
                    </span>
                    <span className="font-mono font-bold text-amber-300">
                      {WHEEL_COLORS[lastOutcome.winningColour].label} #{lastOutcome.winningNumber}
                    </span>
                  </div>
                  <p className="mt-1.5 font-display text-sm font-bold text-white">
                    {lastOutcome.totalPayout > 0
                      ? `Won +${lastOutcome.totalPayout.toLocaleString()} Virtual Coins!`
                      : `Staked ${lastOutcome.totalStake} Coins · Next 40s cycle open`}
                  </p>
                </div>
              ) : round.lastSettled ? (
                <div className="rounded-xl border border-emerald-900/60 bg-[#06150e] p-3.5 text-xs">
                  <p className="font-mono text-[11px] text-slate-400">Previous Round {round.lastSettled.roundId}</p>
                  <p className="mt-1 font-display text-base font-bold text-white">
                    Result: {WHEEL_COLORS[round.lastSettled.colour].label} #{round.lastSettled.number}{' '}
                    <span className="font-mono text-xs font-normal text-slate-400">
                      ({round.lastSettled.number >= 5 ? 'Big' : 'Small'})
                    </span>
                  </p>
                </div>
              ) : null}

              {/* Real Bead Strip */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-300">Recent 14 Outcomes</span>
                  <span className="font-mono text-[11px] text-emerald-400">{analytics.streakText}</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {round.history.length === 0 ? (
                    <span className="text-xs text-slate-500">Waiting for first settled round...</span>
                  ) : (
                    round.history.map((h, idx) => (
                      <button
                        key={h.roundId}
                        type="button"
                        onClick={() => void verifySeedItem(h)}
                        title={`Round ${h.roundId}: ${h.colour} #${h.number} (Click to verify SHA-256)`}
                        className={`gpu-smooth flex h-8 w-8 items-center justify-center rounded-full font-mono text-xs font-bold text-white transition-transform hover:scale-110 ${
                          h.colour === 'emerald'
                            ? 'bg-emerald-600'
                            : h.colour === 'violet'
                              ? 'bg-violet-600'
                              : 'bg-rose-600'
                        } ${idx === 0 ? 'ring-2 ring-amber-300 ring-offset-2 ring-offset-[#091c13]' : ''}`}
                      >
                        {h.number}
                      </button>
                    ))
                  )}
                </div>
              </div>

              {/* Real Distribution Metrics */}
              {round.history.length > 0 && (
                <div className="grid grid-cols-2 gap-2.5 border-t border-emerald-900/60 pt-3 text-xs font-mono tabular-nums">
                  <div className="text-slate-300">
                    <span className="text-emerald-400">E {analytics.emeraldPct}%</span>
                    <span className="mx-1.5 text-slate-600">·</span>
                    <span className="text-rose-400">C {analytics.crimsonPct}%</span>
                    <span className="mx-1.5 text-slate-600">·</span>
                    <span className="text-violet-400">V {analytics.violetPct}%</span>
                  </div>
                  <div className="text-right text-slate-300">
                    Big {analytics.bigPct}% <span className="text-slate-600">/</span> Small {analytics.smallPct}%
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Stake Selector */}
          <div className="space-y-2.5 border-t border-emerald-900/60 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-medium text-slate-300">Select Virtual Coin Stake</p>
              <div className="flex items-center gap-1.5 font-mono text-xs">
                <button
                  type="button"
                  onClick={() => setStake((s) => Math.max(10, Math.round(s / 2)))}
                  className="rounded-md border border-emerald-800/60 bg-[#06150e] px-2.5 py-1 text-slate-300 hover:border-slate-500 hover:text-white"
                >
                  ½x
                </button>
                <button
                  type="button"
                  onClick={() => setStake((s) => Math.min(5000, s * 2))}
                  className="rounded-md border border-emerald-800/60 bg-[#06150e] px-2.5 py-1 text-slate-300 hover:border-slate-500 hover:text-white"
                >
                  2x
                </button>
                {lastRoundBets.length > 0 && (
                  <button
                    type="button"
                    disabled={isLocked || submitting}
                    onClick={() => void handleRepeatLast()}
                    className="inline-flex items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-emerald-300 hover:bg-emerald-500/25 disabled:opacity-40"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Re-bet
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {[10, 25, 50, 100, 250, 500].map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => {
                    soundFx.playClick();
                    setStake(amt);
                  }}
                  className={`gpu-smooth whitespace-nowrap shrink-0 rounded-lg border px-3.5 py-2 font-mono text-xs font-semibold transition-all duration-150 active:scale-95 ${
                    stake === amt
                      ? 'border-amber-400 bg-amber-400/15 text-amber-300'
                      : 'border-emerald-800/60 bg-[#06150e] text-slate-300 hover:border-slate-500'
                  }`}
                >
                  {amt}
                </button>
              ))}
            </div>
          </div>

          {/* Interactive Prediction Board (Colours + Size + Numbers) */}
          {mode === 'colour_game' ? (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-3">
                {colourCards.map((item) => {
                  const activeAmt = stakeByPick.get(item.id) ?? 0;
                  const poolAmt = round.poolTotals?.[item.id] ?? 0;
                  const isSelected = !instantMode && pendingPick === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      disabled={submitting || isLocked}
                      onClick={() => handlePickTap(item.id)}
                      className={`gpu-smooth relative rounded-xl border p-4 text-left transition-all duration-150 hover:-translate-y-0.5 active:scale-95 disabled:opacity-50 ${item.cls} ${
                        isSelected ? 'ring-2 ring-amber-300' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-2 font-display text-base font-bold">
                          <span className={`h-3 w-3 rounded-full ${item.orb}`} />
                          {item.label}
                        </span>
                        <span className="font-mono text-xs font-bold text-amber-300">{item.mult}</span>
                      </div>
                      <p className="mt-1.5 text-[11px] opacity-85">{item.rule}</p>
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-1 font-mono text-[11px] tabular-nums">
                        {poolAmt > 0 && <span className="text-slate-300">Pool: {poolAmt.toLocaleString()}</span>}
                        {activeAmt > 0 && <span className="font-bold text-amber-300">Locked: {activeAmt}</span>}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Big / Small + Exact Numbers */}
              <div className="grid grid-cols-2 gap-3">
                {[
                  { id: 'small', label: 'Small (0–4)', mult: '1.9x' },
                  { id: 'big', label: 'Big (5–9)', mult: '1.9x' },
                ].map((opt) => {
                  const activeAmt = stakeByPick.get(opt.id) ?? 0;
                  const poolAmt = round.poolTotals?.[opt.id] ?? 0;
                  const isSelected = !instantMode && pendingPick === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={submitting || isLocked}
                      onClick={() => handlePickTap(opt.id)}
                      className={`gpu-smooth flex items-center justify-between rounded-xl border border-emerald-800/60 bg-[#06150e] px-4 py-3 text-left transition-all duration-150 hover:border-emerald-400 active:scale-95 disabled:opacity-50 ${
                        isSelected ? 'border-amber-400 ring-1 ring-amber-300' : ''
                      }`}
                    >
                      <div>
                        <p className="font-display text-sm font-bold text-white">{opt.label}</p>
                        {(activeAmt > 0 || poolAmt > 0) && (
                          <p className="font-mono text-[11px] tabular-nums text-amber-300">
                            {activeAmt > 0 ? `Locked: ${activeAmt}` : `Pool: ${poolAmt.toLocaleString()}`}
                          </p>
                        )}
                      </div>
                      <span className="font-mono text-xs font-semibold text-emerald-300">{opt.mult}</span>
                    </button>
                  );
                })}
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between text-xs text-slate-400">
                  <span>Exact Number Bonus</span>
                  <span className="font-mono text-amber-300">8.0x Payout</span>
                </div>
                <div className="grid grid-cols-5 gap-2">
                  {Array.from({ length: 10 }).map((_, num) => {
                    const numStr = String(num);
                    const col = getColourForNumber(num);
                    const activeAmt = stakeByPick.get(numStr) ?? 0;
                    const isSelected = !instantMode && pendingPick === numStr;
                    const borderColor =
                      col === 'emerald'
                        ? 'border-emerald-500/45 hover:border-emerald-400'
                        : col === 'violet'
                          ? 'border-violet-500/45 hover:border-violet-400'
                          : 'border-rose-500/45 hover:border-rose-400';
                    const dotColor =
                      col === 'emerald' ? 'bg-emerald-400' : col === 'violet' ? 'bg-violet-400' : 'bg-rose-400';

                    return (
                      <button
                        key={num}
                        type="button"
                        disabled={submitting || isLocked}
                        onClick={() => handlePickTap(numStr)}
                        className={`gpu-smooth flex flex-col items-center justify-center rounded-lg border bg-[#06150e] py-2.5 font-mono transition-all duration-150 hover:-translate-y-0.5 active:scale-95 disabled:opacity-50 ${borderColor} ${
                          isSelected || activeAmt > 0 ? 'ring-2 ring-amber-300' : ''
                        }`}
                      >
                        <div className="flex items-center gap-1.5">
                          <span className={`h-2 w-2 rounded-full ${dotColor}`} />
                          <span className="text-base font-bold text-white">{num}</span>
                        </div>
                        {activeAmt > 0 && (
                          <span className="mt-0.5 text-[10px] font-semibold text-amber-300">{activeAmt}</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : (
            /* Number Pulse primary layout */
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                {[
                  { id: 'small', label: 'Small (0–4)', mult: '1.9x' },
                  { id: 'big', label: 'Big (5–9)', mult: '1.9x' },
                ].map((opt) => {
                  const activeAmt = stakeByPick.get(opt.id) ?? 0;
                  const isSelected = !instantMode && pendingPick === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={submitting || isLocked}
                      onClick={() => handlePickTap(opt.id)}
                      className={`gpu-smooth rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3.5 text-left transition-all duration-150 hover:-translate-y-0.5 hover:bg-emerald-500/20 active:scale-95 disabled:opacity-50 ${
                        isSelected ? 'ring-2 ring-amber-300' : ''
                      }`}
                    >
                      <p className="font-display text-sm font-bold text-white">{opt.label}</p>
                      <p className="font-mono text-xs text-emerald-300">
                        {opt.mult} Virtual Reward {activeAmt > 0 ? `· Locked ${activeAmt}` : ''}
                      </p>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-5 gap-2">
                {Array.from({ length: 10 }).map((_, num) => {
                  const numStr = String(num);
                  const activeAmt = stakeByPick.get(numStr) ?? 0;
                  const isSelected = !instantMode && pendingPick === numStr;
                  return (
                    <button
                      key={num}
                      type="button"
                      disabled={submitting || isLocked}
                      onClick={() => handlePickTap(numStr)}
                      className={`gpu-smooth rounded-lg border py-3 font-mono text-base font-bold transition-all duration-150 active:scale-95 disabled:opacity-50 ${
                        isSelected || activeAmt > 0
                          ? 'border-amber-400 bg-amber-400/20 text-amber-300'
                          : 'border-emerald-800/60 bg-[#06150e] text-slate-100 hover:-translate-y-0.5 hover:border-emerald-400'
                      }`}
                    >
                      <span>{num}</span>
                      {activeAmt > 0 && <span className="block text-[10px] text-amber-200">{activeAmt}</span>}
                    </button>
                  );
                })}
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                {colourCards.map((item) => {
                  const activeAmt = stakeByPick.get(item.id) ?? 0;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      disabled={submitting || isLocked}
                      onClick={() => handlePickTap(item.id)}
                      className={`gpu-smooth rounded-xl border p-3 text-left transition-all duration-150 active:scale-95 disabled:opacity-50 ${item.cls}`}
                    >
                      <div className="flex items-center justify-between text-xs font-bold">
                        <span>{item.label}</span>
                        <span className="font-mono text-amber-300">{item.mult}</span>
                      </div>
                      {activeAmt > 0 && (
                        <p className="mt-1 font-mono text-[11px] text-amber-300">Locked: {activeAmt}</p>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Explicit Confirm CTA when 1-Tap Instant is OFF */}
          {!instantMode && (
            <button
              type="button"
              disabled={submitting || isLocked}
              onClick={() => void placePrediction(pendingPick)}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-5 py-3 text-sm font-bold text-slate-950 transition-colors hover:bg-emerald-400 disabled:opacity-50"
            >
              <Sparkles className="h-4 w-4" />
              {submitting
                ? 'Locking Pick...'
                : `Confirm ${formatPickLabel(pendingPick)} · ${stake} Coins (${getMultiplierForPick(pendingPick)}x)`}
            </button>
          )}

          {/* Server Settlement Audit Hash */}
          <div className="flex items-center justify-between gap-3 rounded-lg border border-emerald-900/60 bg-[#05120c] p-3 text-xs text-slate-400">
            <div className="flex min-w-0 items-start gap-2.5">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              <div className="min-w-0">
                <p className="font-medium text-slate-200">Server Settlement Audit Hash (SHA-256)</p>
                <p className="mt-0.5 truncate font-mono text-[11px] text-slate-400">{round.seedHash}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void copySeedHash()}
              className="inline-flex shrink-0 items-center gap-1 rounded-md border border-emerald-800/60 bg-[#06150e] px-2.5 py-1.5 text-[11px] font-semibold text-slate-300 hover:text-white"
            >
              <Copy className="h-3 w-3" />
              {copiedHash ? 'Copied' : 'Copy'}
            </button>
          </div>
        </div>

        {/* Right: Active Slip + Settled History & Verifier */}
        <div className="space-y-5">
          {/* Current Round Active Bets */}
          <div className="rounded-xl border border-emerald-900/60 bg-[#091c13] p-5">
            <div className="flex items-center justify-between border-b border-emerald-900/60 pb-3">
              <div className="flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-emerald-400" />
                <h4 className="font-display text-base font-semibold text-white">Active Round Slip</h4>
              </div>
              <span className="font-mono text-xs text-slate-400">{currentRoundPicks.length}/6 picks</span>
            </div>

            {currentRoundPicks.length === 0 ? (
              <p className="mt-3 text-xs text-slate-400">
                Tap any colour, Big/Small, or number on the board to lock your prediction for {round.roundId}.
              </p>
            ) : (
              <div className="mt-3 space-y-2">
                {currentRoundPicks.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between rounded-lg border border-emerald-900/60 bg-[#06150e] px-3 py-2 text-xs"
                  >
                    <div>
                      <span className="font-semibold text-white">{formatPickLabel(p.pick)}</span>
                      <span className="mx-1.5 text-slate-600">·</span>
                      <span className="font-mono text-slate-400">{p.multiplier}x</span>
                    </div>
                    <div className="font-mono tabular-nums">
                      <span className="text-amber-300">{p.stake}</span>
                      <span className="mx-1 text-slate-500">→</span>
                      <span className="font-semibold text-emerald-300">{Math.round(p.stake * p.multiplier)}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* History + Seed Verification */}
          <div className="rounded-xl border border-emerald-900/60 bg-[#091c13] p-5">
            <div className="flex items-center justify-between border-b border-emerald-900/60 pb-3">
              <div className="flex items-center gap-2">
                <History className="h-4 w-4 text-amber-300" />
                <h4 className="font-display text-base font-semibold text-white">Recent Settled Rounds</h4>
              </div>
              <span className="font-mono text-xs text-slate-400">Click row to verify</span>
            </div>

            <div className="mt-3 space-y-2">
              {round.history.length === 0 ? (
                <p className="text-xs text-slate-500">First round settling shortly...</p>
              ) : (
                round.history.map((h) => (
                  <button
                    key={h.roundId}
                    type="button"
                    onClick={() => void verifySeedItem(h)}
                    className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left text-xs transition-colors ${
                      inspectedHistory?.roundId === h.roundId
                        ? 'border-emerald-500/60 bg-emerald-500/10'
                        : 'border-emerald-900/60 bg-[#06150e] hover:border-emerald-800/60'
                    }`}
                  >
                    <span className="font-mono text-slate-400">{h.roundId}</span>
                    <div className="flex items-center gap-3 font-mono tabular-nums">
                      <span
                        className={
                          h.colour === 'emerald'
                            ? 'text-emerald-400'
                            : h.colour === 'violet'
                              ? 'text-violet-400'
                              : 'text-rose-400'
                        }
                      >
                        {h.colour.toUpperCase()}
                      </span>
                      <span className="text-slate-400">{h.number >= 5 ? 'BIG' : 'SMALL'}</span>
                      <span className="font-bold text-amber-300">#{h.number}</span>
                    </div>
                  </button>
                ))
              )}
            </div>

            {inspectedHistory && (
              <div className="mt-4 space-y-2 rounded-lg border border-emerald-800/60 bg-[#05120c] p-3.5 text-[11px]">
                <div className="flex items-center justify-between">
                  <span className="font-mono font-semibold text-emerald-300">
                    Fairness Check · {inspectedHistory.roundId}
                  </span>
                  {verifyingHash ? (
                    <span className="font-mono text-slate-400">Checking...</span>
                  ) : verifiedHashMatch === true ? (
                    <span className="inline-flex items-center gap-1 font-mono font-semibold text-emerald-400">
                      <CheckCircle2 className="h-3.5 w-3.5" /> SHA-256 Verified
                    </span>
                  ) : (
                    <span className="font-mono text-slate-400">Settlement recorded</span>
                  )}
                </div>
                <p className="break-all font-mono text-slate-400">
                  Hash: <span className="text-slate-200">{inspectedHistory.seedHash}</span>
                </p>
                {inspectedHistory.seedReveal && (
                  <p className="break-all font-mono text-slate-400">
                    Reveal: <span className="text-emerald-300">{inspectedHistory.seedReveal}</span>
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
