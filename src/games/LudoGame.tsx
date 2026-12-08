import { useEffect, useMemo, useRef, useState } from 'react';
import { Dices, RotateCcw, Trophy, Users } from 'lucide-react';
import { MultiplayerRoomBar } from '../components/MultiplayerRoomBar.tsx';
import { usePlatform } from '../context/PlatformContext.tsx';
import { computeDelta60 } from '../lib/frameLoop.ts';
import { soundFx } from '../lib/sound.ts';
import type { SignedReceipt } from '../shared/types.ts';

// 52-cell perimeter track mapped to 15x15 Ludo grid (row, col)
const PERIMETER_COORDS: Array<[number, number]> = [
  [6, 1], [6, 2], [6, 3], [6, 4], [6, 5],
  [5, 6], [4, 6], [3, 6], [2, 6], [1, 6], [0, 6],
  [0, 7], [0, 8],
  [1, 8], [2, 8], [3, 8], [4, 8], [5, 8],
  [6, 9], [6, 10], [6, 11], [6, 12], [6, 13], [6, 14],
  [7, 14], [8, 14],
  [8, 13], [8, 12], [8, 11], [8, 10], [8, 9],
  [9, 8], [10, 8], [11, 8], [12, 8], [13, 8], [14, 8],
  [14, 7], [14, 6],
  [13, 6], [12, 6], [11, 6], [10, 6], [9, 6],
  [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0],
  [7, 0], [6, 0],
];

const HOME_STRETCH: Record<number, Array<[number, number]>> = {
  0: [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5], [7, 6]], // Red (left)
  1: [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7], [6, 7]], // Green (top)
  2: [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9], [7, 8]], // Yellow (right)
  3: [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7], [8, 7]], // Blue (bottom)
};

// Exact SVG center coordinates for the 4 classic corner yard circular coin pads
const YARD_CENTER_SLOTS: Record<number, Array<[number, number]>> = {
  0: [[1.95, 1.95], [4.05, 1.95], [1.95, 4.05], [4.05, 4.05]], // Red top-left
  1: [[10.95, 1.95], [13.05, 1.95], [10.95, 4.05], [13.05, 4.05]], // Green top-right
  2: [[10.95, 10.95], [13.05, 10.95], [10.95, 13.05], [13.05, 13.05]], // Yellow bottom-right
  3: [[1.95, 10.95], [4.05, 10.95], [1.95, 13.05], [4.05, 13.05]], // Blue bottom-left
};

const SAFE_GLOBAL = new Set([0, 8, 13, 21, 26, 34, 39, 47]);
const START_OFFSETS = [0, 13, 26, 39];

// Classic general Ludo board, coin, and turn-colored dice palette (Red, Green, Yellow, Blue)
const CLASSIC_SEATS = [
  {
    name: 'Red',
    fill: '#dc2626',
    dark: '#991b1b',
    light: '#fca5a5',
    padBg: '#fee2e2',
    dotCls: 'bg-red-600',
    textCls: 'text-rose-300',
    borderCls: 'border-rose-500/70',
    diceBgCls:
      'bg-gradient-to-br from-red-500 via-red-600 to-red-700 border-red-200 shadow-[0_10px_24px_rgba(220,38,38,0.55),inset_0_-3px_0_rgba(127,29,29,0.8)]',
    pipCls: 'bg-white shadow-sm',
    btnCls: 'bg-red-600 hover:bg-red-500 text-white',
  },
  {
    name: 'Green',
    fill: '#16a34a',
    dark: '#14532d',
    light: '#86efac',
    padBg: '#dcfce7',
    dotCls: 'bg-green-600',
    textCls: 'text-emerald-300',
    borderCls: 'border-emerald-500/70',
    diceBgCls:
      'bg-gradient-to-br from-green-500 via-green-600 to-green-700 border-green-200 shadow-[0_10px_24px_rgba(22,163,74,0.55),inset_0_-3px_0_rgba(20,83,45,0.8)]',
    pipCls: 'bg-white shadow-sm',
    btnCls: 'bg-green-600 hover:bg-green-500 text-white',
  },
  {
    name: 'Yellow',
    fill: '#eab308',
    dark: '#a16207',
    light: '#fef08a',
    padBg: '#fef9c3',
    dotCls: 'bg-yellow-500',
    textCls: 'text-amber-300',
    borderCls: 'border-amber-400/70',
    diceBgCls:
      'bg-gradient-to-br from-yellow-300 via-yellow-400 to-amber-500 border-yellow-100 shadow-[0_10px_24px_rgba(234,179,8,0.55),inset_0_-3px_0_rgba(161,98,7,0.8)]',
    pipCls: 'bg-slate-950 shadow-sm',
    btnCls: 'bg-yellow-400 hover:bg-yellow-300 text-slate-950',
  },
  {
    name: 'Blue',
    fill: '#2563eb',
    dark: '#1e3a8a',
    light: '#93c5fd',
    padBg: '#dbeafe',
    dotCls: 'bg-blue-600',
    textCls: 'text-sky-300',
    borderCls: 'border-sky-500/70',
    diceBgCls:
      'bg-gradient-to-br from-blue-500 via-blue-600 to-blue-700 border-blue-200 shadow-[0_10px_24px_rgba(37,99,235,0.55),inset_0_-3px_0_rgba(30,58,138,0.8)]',
    pipCls: 'bg-white shadow-sm',
    btnCls: 'bg-blue-600 hover:bg-blue-500 text-white',
  },
];

type LudoPlayerCount = 2 | 3 | 4;
type LocalPlayStyle = 'bots' | 'pass_and_play';

interface LudoLocalState {
  playerCount: LudoPlayerCount;
  tokens: Record<number, number[]>;
  turnSeat: number;
  lastDice: number | null;
  mustRoll: boolean;
  consecutiveSixes: number;
  winnerSeat: number | null;
  lastEvent: string;
}

function getTokenCenter(seat: number, tokenIdx: number, progress: number): [number, number] {
  if (progress < 0) return YARD_CENTER_SLOTS[seat][tokenIdx];
  if (progress < 52) {
    const gIdx = (START_OFFSETS[seat] + progress) % 52;
    const [r, c] = PERIMETER_COORDS[gIdx];
    return [c + 0.5, r + 0.5];
  }
  if (progress >= 57) {
    // Sit neatly along the outer base edge of each seat's home triangle around the center dice
    const homeOffsets: Record<number, [number, number]> = {
      0: [6.24, 7.5],
      1: [7.5, 6.24],
      2: [8.76, 7.5],
      3: [7.5, 8.76],
    };
    const [hx, hy] = homeOffsets[seat] || [7.5, 7.5];
    const spread = (tokenIdx - 1.5) * 0.24;
    return seat === 0 || seat === 2 ? [hx, hy + spread] : [hx + spread, hy];
  }
  const stretchIdx = Math.min(5, progress - 52);
  const [r, c] = HOME_STRETCH[seat][stretchIdx];
  return [c + 0.5, r + 0.5];
}

function starPath(cx: number, cy: number, outerR: number, innerR: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    pts.push(`${(cx + Math.cos(angle) * r).toFixed(3)},${(cy + Math.sin(angle) * r).toFixed(3)}`);
  }
  return `M${pts.join(' L')} Z`;
}

// Standard 3x3 die pip indices (0..8)
const PIP_LAYOUTS: Record<number, number[]> = {
  1: [4],
  2: [2, 6],
  3: [2, 4, 6],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

function CenterLudoDice({
  value,
  rolling,
  canRoll,
  seat,
  onRoll,
}: {
  value: number;
  rolling: boolean;
  canRoll: boolean;
  seat: number;
  onRoll: () => void;
}) {
  const dieRef = useRef<HTMLButtonElement | null>(null);
  const [faceValue, setFaceValue] = useState(value);
  const seatMeta = CLASSIC_SEATS[seat] || CLASSIC_SEATS[0];

  useEffect(() => {
    if (!rolling) {
      setFaceValue(value);
      if (dieRef.current) {
        dieRef.current.style.transform = 'rotate(0deg) scale(1)';
      }
      return;
    }

    let raf = 0;
    const start = performance.now();
    let lastSwap = 0;

    const animate = (now: number) => {
      const elapsed = now - start;
      const t = Math.min(1, elapsed / 320);
      const angle = elapsed * 1.45;
      const bounce = 1 + Math.sin(t * Math.PI) * 0.25;
      if (dieRef.current) {
        dieRef.current.style.transform = `rotate(${angle.toFixed(1)}deg) scale(${bounce.toFixed(3)})`;
      }
      if (now - lastSwap > 50) {
        lastSwap = now;
        setFaceValue((prev) => (((prev % 6) + 1 + Math.floor(Math.random() * 5)) % 6) + 1);
      }
      raf = requestAnimationFrame(animate);
    };

    raf = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(raf);
  }, [rolling, value]);

  const pips = PIP_LAYOUTS[faceValue] || PIP_LAYOUTS[1];

  return (
    <button
      ref={dieRef}
      type="button"
      onClick={onRoll}
      disabled={!canRoll || rolling}
      aria-label={`${seatMeta.name} Turn Dice showing ${faceValue}`}
      title={canRoll ? `Tap to roll ${seatMeta.name} dice` : `${seatMeta.name} turn`}
      className={`gpu-smooth pointer-events-auto relative grid h-14 w-14 sm:h-16 sm:w-16 grid-cols-3 grid-rows-3 place-items-center rounded-xl border-2 p-2 transition-shadow duration-150 ${seatMeta.diceBgCls} ${
        canRoll && !rolling
          ? 'cursor-pointer ring-4 ring-white/75 hover:brightness-110 active:scale-95'
          : 'cursor-default ring-2 ring-slate-950/60'
      }`}
    >
      {Array.from({ length: 9 }).map((_, idx) => {
        const active = pips.includes(idx);
        return (
          <span
            key={idx}
            className={`block rounded-full transition-transform duration-100 ${
              active
                ? faceValue === 1
                  ? `h-3 w-3 sm:h-3.5 sm:w-3.5 ${seatMeta.pipCls}`
                  : `h-2 w-2 sm:h-2.5 sm:w-2.5 ${seatMeta.pipCls}`
                : 'h-2 w-2 bg-transparent'
            }`}
          />
        );
      })}
    </button>
  );
}

function createFreshLocalState(playerCount: LudoPlayerCount): LudoLocalState {
  return {
    playerCount,
    tokens: { 0: [-1, -1, -1, -1], 1: [-1, -1, -1, -1], 2: [-1, -1, -1, -1], 3: [-1, -1, -1, -1] },
    turnSeat: 0,
    lastDice: null,
    mustRoll: true,
    consecutiveSixes: 0,
    winnerSeat: null,
    lastEvent: `${playerCount}-Player Ludo ready. Red rolls first!`,
  };
}

export function LudoGame({ entryFee }: { entryFee: number }) {
  const { user, activeRoom, wsConnected, sendLudoAction, apiFetch, applyServerReceipt, showToast } = usePlatform();

  const isOnline = Boolean(activeRoom && activeRoom.gameId === 'ludo');

  const [selectedPlayerCount, setSelectedPlayerCount] = useState<LudoPlayerCount>(4);
  const [playStyle, setPlayStyle] = useState<LocalPlayStyle>('bots');
  const [local, setLocal] = useState<LudoLocalState>(() => createFreshLocalState(4));

  const [diceRolling, setDiceRolling] = useState(false);
  const [displayDice, setDisplayDice] = useState(6);
  const rollTimeoutRef = useRef<number | null>(null);

  const resetLocal = (countOverride?: LudoPlayerCount) => {
    if (rollTimeoutRef.current) {
      window.clearTimeout(rollTimeoutRef.current);
      rollTimeoutRef.current = null;
    }
    const targetCount = countOverride ?? selectedPlayerCount;
    setDiceRolling(false);
    setDisplayDice(6);
    setLocal(createFreshLocalState(targetCount));
  };

  const handlePlayerCountChange = (count: LudoPlayerCount) => {
    setSelectedPlayerCount(count);
    if (!isOnline) {
      resetLocal(count);
    }
  };

  const handlePlayStyleChange = (style: LocalPlayStyle) => {
    setPlayStyle(style);
    if (!isOnline) {
      resetLocal(selectedPlayerCount);
    }
  };

  useEffect(() => {
    return () => {
      if (rollTimeoutRef.current) window.clearTimeout(rollTimeoutRef.current);
    };
  }, []);

  const viewState = useMemo(() => {
    if (isOnline && activeRoom) {
      const gs = activeRoom.gameState as {
        tokens?: Record<number, number[]>;
        lastDice?: number | null;
        mustRoll?: boolean;
        lastEvent?: string;
      };
      const mySeat = activeRoom.players.find((p) => p.uid === user?.uid)?.seat ?? 0;
      return {
        tokens: gs.tokens || { 0: [-1, -1, -1, -1], 1: [-1, -1, -1, -1], 2: [-1, -1, -1, -1], 3: [-1, -1, -1, -1] },
        turnSeat: activeRoom.turnSeat,
        lastDice: gs.lastDice ?? null,
        mustRoll: gs.mustRoll ?? true,
        winnerSeat: activeRoom.winnerUid
          ? activeRoom.players.find((p) => p.uid === activeRoom.winnerUid)?.seat ?? null
          : null,
        lastEvent: gs.lastEvent || 'Online match live.',
        playerCount:
          activeRoom.status === 'active'
            ? Math.max(2, activeRoom.players.length)
            : Math.max(activeRoom.players.length, activeRoom.maxPlayers ?? 2),
        joinedCount: activeRoom.players.length,
        mySeat,
      };
    }
    return {
      ...local,
      joinedCount: local.playerCount,
      mySeat: playStyle === 'pass_and_play' ? local.turnSeat : 0,
    };
  }, [isOnline, activeRoom, local, user?.uid, playStyle]);

  useEffect(() => {
    if (typeof viewState.lastDice === 'number' && viewState.lastDice >= 1 && viewState.lastDice <= 6) {
      setDisplayDice(viewState.lastDice);
    }
    if (isOnline) {
      if (rollTimeoutRef.current) {
        window.clearTimeout(rollTimeoutRef.current);
        rollTimeoutRef.current = null;
      }
      setDiceRolling(false);
    }
  }, [viewState.lastDice, viewState.turnSeat, viewState.mustRoll, isOnline]);

  // 120Hz+ SVG token interpolation refs (zero React re-renders per frame)
  const tokenRefs = useRef<Record<string, SVGGElement | null>>({});
  const tokenAnimRef = useRef<Record<string, { x: number; y: number; tx: number; ty: number }>>({});

  // Compute smart offset when multiple coins share the exact same board square
  const tokenTargets = useMemo(() => {
    const raw: Array<{ seat: number; tokenIdx: number; cx: number; cy: number; progress: number }> = [];
    for (let seat = 0; seat < viewState.playerCount; seat++) {
      const list = viewState.tokens[seat] || [-1, -1, -1, -1];
      for (let tokenIdx = 0; tokenIdx < 4; tokenIdx++) {
        const progress = list[tokenIdx];
        const [cx, cy] = getTokenCenter(seat, tokenIdx, progress);
        raw.push({ seat, tokenIdx, cx, cy, progress });
      }
    }
    const grouped = new Map<string, number[]>();
    raw.forEach((item, i) => {
      if (item.progress >= 0 && item.progress < 57) {
        const k = `${item.cx.toFixed(1)},${item.cy.toFixed(1)}`;
        const arr = grouped.get(k) || [];
        arr.push(i);
        grouped.set(k, arr);
      }
    });
    const out: Record<string, { tx: number; ty: number }> = {};
    raw.forEach((item, i) => {
      let tx = item.cx;
      let ty = item.cy;
      if (item.progress >= 0 && item.progress < 57) {
        const arr = grouped.get(`${item.cx.toFixed(1)},${item.cy.toFixed(1)}`) || [];
        if (arr.length > 1) {
          const slot = arr.indexOf(i);
          const angle = (Math.PI * 2 * slot) / arr.length;
          tx += Math.cos(angle) * 0.14;
          ty += Math.sin(angle) * 0.14;
        }
      }
      out[`${item.seat}-${item.tokenIdx}`] = { tx, ty };
    });
    return out;
  }, [viewState.tokens, viewState.playerCount]);

  useEffect(() => {
    for (const [key, pos] of Object.entries(tokenTargets)) {
      const existing = tokenAnimRef.current[key];
      if (!existing) {
        tokenAnimRef.current[key] = { x: pos.tx, y: pos.ty, tx: pos.tx, ty: pos.ty };
      } else {
        existing.tx = pos.tx;
        existing.ty = pos.ty;
      }
    }
  }, [tokenTargets]);

  useEffect(() => {
    let raf = 0;
    let lastTime = performance.now();

    const step = (now: number) => {
      const dt = computeDelta60(now, lastTime);
      lastTime = now;
      const lerpAlpha = 1 - Math.pow(0.68, dt);

      for (const [key, anim] of Object.entries(tokenAnimRef.current)) {
        const dx = anim.tx - anim.x;
        const dy = anim.ty - anim.y;
        const dist = Math.hypot(dx, dy);

        if (dist > 0.002) {
          anim.x += dx * lerpAlpha;
          anim.y += dy * lerpAlpha;
        } else {
          anim.x = anim.tx;
          anim.y = anim.ty;
        }

        const hopLift = dist > 0.04 ? Math.min(0.28, dist * 0.12) : 0;
        const scale = 1 + hopLift;
        const el = tokenRefs.current[key];
        if (el) {
          el.setAttribute('transform', `translate(${anim.x.toFixed(4)} ${anim.y.toFixed(4)}) scale(${scale.toFixed(3)})`);
        }
      }

      raf = requestAnimationFrame(step);
    };

    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, []);

  const legalTokens = useMemo(() => {
    if (diceRolling || viewState.mustRoll || viewState.lastDice === null || viewState.winnerSeat !== null) return [];
    const list = viewState.tokens[viewState.turnSeat] || [];
    const dice = viewState.lastDice;
    return [0, 1, 2, 3].filter((idx) => {
      const p = list[idx];
      if (p === -1) return dice === 6;
      return p >= 0 && p + dice <= 57;
    });
  }, [viewState, diceRolling]);

  const getSeatLabel = (seat: number) => {
    const colorName = CLASSIC_SEATS[seat]?.name || `Seat ${seat + 1}`;
    if (isOnline && activeRoom?.players[seat]) {
      return `${activeRoom.players[seat].displayName} (${colorName})`;
    }
    if (playStyle === 'pass_and_play') {
      return `Player ${seat + 1} (${colorName})`;
    }
    return seat === 0 ? `You (${colorName})` : `Bot (${colorName})`;
  };

  const executeLocalMove = (seat: number, tokenIdx: number, dice: number, current: LudoLocalState): LudoLocalState => {
    const nextTokens: Record<number, number[]> = {
      0: [...current.tokens[0]],
      1: [...current.tokens[1]],
      2: [...current.tokens[2]],
      3: [...current.tokens[3]],
    };
    const prevPos = nextTokens[seat][tokenIdx];
    const newPos = prevPos === -1 ? 0 : prevPos + dice;
    nextTokens[seat][tokenIdx] = newPos;

    let captured = false;
    if (newPos < 52) {
      const gLanded = (START_OFFSETS[seat] + newPos) % 52;
      if (!SAFE_GLOBAL.has(gLanded)) {
        for (let oppSeat = 0; oppSeat < current.playerCount; oppSeat++) {
          if (oppSeat === seat) continue;
          for (let j = 0; j < 4; j++) {
            const oppPos = nextTokens[oppSeat][j];
            if (oppPos >= 0 && oppPos < 52) {
              const gOpp = (START_OFFSETS[oppSeat] + oppPos) % 52;
              if (gOpp === gLanded) {
                nextTokens[oppSeat][j] = -1;
                captured = true;
              }
            }
          }
        }
      }
    }

    if (captured) soundFx.playCapture();
    else soundFx.playMove();

    const won = nextTokens[seat].every((p) => p === 57);
    const bonus = dice === 6 || captured || newPos === 57;
    const nextSeat = won ? seat : bonus ? seat : (seat + 1) % current.playerCount;

    if (won && user) {
      void apiFetch<{ receipt: SignedReceipt }>('/api/match/settle', {
        method: 'POST',
        body: JSON.stringify({
          gameId: 'ludo',
          won: playStyle === 'pass_and_play' ? true : seat === 0,
          entryFee: 0,
          summary: `${getSeatLabel(seat)} won ${current.playerCount}-Player Royal Ludo`,
        }),
      })
        .then((res) => applyServerReceipt(res.receipt, 'practice', 'PRACTICE'))
        .catch(() => {});
    }

    const actor = getSeatLabel(seat);
    return {
      ...current,
      tokens: nextTokens,
      turnSeat: nextSeat,
      lastDice: null,
      mustRoll: !won,
      consecutiveSixes: bonus && dice === 6 ? current.consecutiveSixes : 0,
      winnerSeat: won ? seat : null,
      lastEvent: won
        ? `${actor} won ${current.playerCount}-Player Ludo!`
        : `${actor} rolled ${dice} & moved coin #${tokenIdx + 1}${captured ? ' — Captured!' : bonus ? ' — Bonus Roll!' : ''}`,
    };
  };

  // Pick smart bot move across active seats
  const pickSmartBotToken = (state: LudoLocalState, botSeat: number, dice: number, legal: number[]): number => {
    let bestToken = legal[0];
    let bestScore = -1000;

    for (const idx of legal) {
      const pos = state.tokens[botSeat][idx];
      const newPos = pos === -1 ? 0 : pos + dice;
      let score = newPos;

      if (pos === -1 && dice === 6) score += 90; // Launch coin from yard
      if (newPos === 57) score += 120; // Finish home
      if (newPos >= 52 && pos < 52) score += 55; // Enter safe home stretch

      if (newPos < 52) {
        const gLanded = (START_OFFSETS[botSeat] + newPos) % 52;
        if (SAFE_GLOBAL.has(gLanded)) {
          score += 35;
        } else {
          for (let opp = 0; opp < state.playerCount; opp++) {
            if (opp === botSeat) continue;
            for (let j = 0; j < 4; j++) {
              const oppPos = state.tokens[opp][j];
              if (oppPos >= 0 && oppPos < 52 && (START_OFFSETS[opp] + oppPos) % 52 === gLanded) {
                score += 110; // Capture opponent
              }
            }
          }
        }
      }

      if (score > bestScore) {
        bestScore = score;
        bestToken = idx;
      }
    }

    return bestToken;
  };

  // Smooth animated Practice Bot turn for seats 1..playerCount-1 (when in bots mode)
  useEffect(() => {
    if (
      isOnline ||
      playStyle === 'pass_and_play' ||
      local.winnerSeat !== null ||
      local.turnSeat === 0 ||
      !local.mustRoll ||
      diceRolling
    ) {
      return;
    }

    const activeSeat = local.turnSeat;
    const timer = window.setTimeout(() => {
      const dice = Math.floor(Math.random() * 6) + 1;
      soundFx.playDiceRoll();
      setDiceRolling(true);

      rollTimeoutRef.current = window.setTimeout(() => {
        setDiceRolling(false);
        setDisplayDice(dice);

        const nextSixes = dice === 6 ? local.consecutiveSixes + 1 : 0;
        if (nextSixes >= 3) {
          const nextSeat = (activeSeat + 1) % local.playerCount;
          setLocal((prev) => ({
            ...prev,
            turnSeat: nextSeat,
            lastDice: null,
            mustRoll: true,
            consecutiveSixes: 0,
            lastEvent: `${getSeatLabel(activeSeat)} rolled three 6s — turn skipped! ${CLASSIC_SEATS[nextSeat].name}'s turn.`,
          }));
          return;
        }

        const legal = [0, 1, 2, 3].filter((i) => {
          const p = local.tokens[activeSeat][i];
          return p === -1 ? dice === 6 : p >= 0 && p + dice <= 57;
        });

        if (legal.length === 0) {
          const nextSeat = (activeSeat + 1) % local.playerCount;
          setLocal((prev) => ({
            ...prev,
            turnSeat: nextSeat,
            lastDice: null,
            mustRoll: true,
            consecutiveSixes: 0,
            lastEvent: `${getSeatLabel(activeSeat)} rolled ${dice} — no moves. ${CLASSIC_SEATS[nextSeat].name} turn.`,
          }));
        } else {
          const chosen = pickSmartBotToken(local, activeSeat, dice, legal);
          setLocal((prev) => executeLocalMove(activeSeat, chosen, dice, { ...prev, consecutiveSixes: nextSixes }));
        }
      }, 280);
    }, 180);

    return () => window.clearTimeout(timer);
  }, [isOnline, playStyle, local, diceRolling]);

  const handleRoll = () => {
    if (diceRolling || viewState.winnerSeat !== null || !viewState.mustRoll) return;
    if (viewState.turnSeat !== viewState.mySeat) {
      showToast('Wait for your turn.', 'info');
      return;
    }
    if (isOnline && activeRoom && activeRoom.status === 'waiting') {
      showToast(`Waiting for ${viewState.playerCount - viewState.joinedCount} more player(s) to join.`, 'info');
      return;
    }
    soundFx.playDiceRoll();

    if (isOnline && activeRoom) {
      setDiceRolling(true);
      if (rollTimeoutRef.current) window.clearTimeout(rollTimeoutRef.current);
      rollTimeoutRef.current = window.setTimeout(() => {
        setDiceRolling(false);
        rollTimeoutRef.current = null;
      }, 900);
      void sendLudoAction(activeRoom.roomCode, 'roll');
      return;
    }

    const activeSeat = local.turnSeat;
    const dice = Math.floor(Math.random() * 6) + 1;
    setDiceRolling(true);

    rollTimeoutRef.current = window.setTimeout(() => {
      setDiceRolling(false);
      setDisplayDice(dice);

      const nextSixes = dice === 6 ? local.consecutiveSixes + 1 : 0;
      if (nextSixes >= 3) {
        const nextSeat = (activeSeat + 1) % local.playerCount;
        setLocal((prev) => ({
          ...prev,
          turnSeat: nextSeat,
          lastDice: null,
          mustRoll: true,
          consecutiveSixes: 0,
          lastEvent: `${getSeatLabel(activeSeat)} rolled three 6s — turn skipped! ${CLASSIC_SEATS[nextSeat].name}'s turn.`,
        }));
        return;
      }

      const legal = [0, 1, 2, 3].filter((i) => {
        const p = local.tokens[activeSeat][i];
        return p === -1 ? dice === 6 : p >= 0 && p + dice <= 57;
      });
      if (legal.length === 0) {
        const nextSeat = (activeSeat + 1) % local.playerCount;
        setLocal((prev) => ({
          ...prev,
          turnSeat: nextSeat,
          lastDice: null,
          mustRoll: true,
          consecutiveSixes: 0,
          lastEvent: `${getSeatLabel(activeSeat)} rolled ${dice} — no coins can move. ${CLASSIC_SEATS[nextSeat].name} turn.`,
        }));
      } else if (legal.length === 1) {
        setLocal((prev) => executeLocalMove(activeSeat, legal[0], dice, { ...prev, consecutiveSixes: nextSixes }));
      } else {
        setLocal((prev) => ({
          ...prev,
          lastDice: dice,
          mustRoll: false,
          consecutiveSixes: nextSixes,
          lastEvent: `${getSeatLabel(activeSeat)} rolled ${dice}! Tap a highlighted ${CLASSIC_SEATS[activeSeat].name} coin.`,
        }));
      }
    }, 320);
  };

  const handleSelectToken = (seat: number, tokenIdx: number) => {
    if (diceRolling || seat !== viewState.mySeat || viewState.turnSeat !== viewState.mySeat) return;
    if (!legalTokens.includes(tokenIdx) || viewState.lastDice === null) return;

    if (isOnline && activeRoom) {
      void sendLudoAction(activeRoom.roomCode, 'move', tokenIdx);
      return;
    }
    setLocal((prev) => executeLocalMove(seat, tokenIdx, prev.lastDice!, prev));
  };

  const activeSeatMeta = CLASSIC_SEATS[viewState.turnSeat] || CLASSIC_SEATS[0];
  const canHumanRoll =
    !diceRolling &&
    viewState.winnerSeat === null &&
    viewState.mustRoll &&
    viewState.turnSeat === viewState.mySeat &&
    (!isOnline || activeRoom?.status === 'active');

  return (
    <div>
      <MultiplayerRoomBar
        gameId="ludo"
        entryFee={entryFee}
        playerCount={selectedPlayerCount}
        onPracticeStart={() => resetLocal(selectedPlayerCount)}
      />

      {/* 2, 3, and 4 Player Selector & Local Play Style Toolbar */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#0d142f] px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-300">
            <Users className="h-3.5 w-3.5 text-sky-400" />
            Players:
          </span>
          <div className="flex items-center gap-1 rounded-lg bg-[#080d22] p-1">
            {([2, 3, 4] as LudoPlayerCount[]).map((count) => {
              const active = (isOnline ? viewState.playerCount : selectedPlayerCount) === count;
              return (
                <button
                  key={count}
                  type="button"
                  disabled={isOnline}
                  onClick={() => handlePlayerCountChange(count)}
                  className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-sky-500 text-slate-950 shadow-sm'
                      : 'text-slate-400 hover:text-white disabled:opacity-50'
                  }`}
                >
                  {count} Players
                </button>
              );
            })}
          </div>
        </div>

        {!isOnline && (
          <div className="flex items-center gap-1 rounded-lg bg-[#080d22] p-1">
            <button
              type="button"
              onClick={() => handlePlayStyleChange('bots')}
              className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                playStyle === 'bots' ? 'bg-amber-400 text-slate-950' : 'text-slate-400 hover:text-white'
              }`}
            >
              vs AI Bots
            </button>
            <button
              type="button"
              onClick={() => handlePlayStyleChange('pass_and_play')}
              className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                playStyle === 'pass_and_play' ? 'bg-amber-400 text-slate-950' : 'text-slate-400 hover:text-white'
              }`}
            >
              Pass & Play
            </button>
          </div>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,560px)_1fr]">
        {/* Classic General Ludo Board with Center Turn-Colored Dice */}
        <div className="rounded-2xl border border-slate-700 bg-[#1e293b] p-3 shadow-xl">
          <div className="relative aspect-square w-full">
            <svg viewBox="0 0 15 15" className="h-full w-full rounded-xl bg-white shadow-inner">
              {/* White base track grid (columns & rows 6..8) */}
              {Array.from({ length: 15 }).map((_, r) =>
                Array.from({ length: 15 }).map((__, c) => {
                  if ((r < 6 && c < 6) || (r < 6 && c > 8) || (r > 8 && c > 8) || (r > 8 && c < 6)) return null;
                  if (r >= 6 && r <= 8 && c >= 6 && c <= 8) return null;

                  let fill = '#ffffff';
                  if (r === 7 && c >= 1 && c <= 5) fill = '#dc2626';
                  else if (c === 7 && r >= 1 && r <= 5) fill = '#16a34a';
                  else if (r === 7 && c >= 9 && c <= 13) fill = '#eab308';
                  else if (c === 7 && r >= 9 && r <= 13) fill = '#2563eb';
                  else if (r === 6 && c === 1) fill = '#dc2626';
                  else if (r === 1 && c === 8) fill = '#16a34a';
                  else if (r === 8 && c === 13) fill = '#eab308';
                  else if (r === 13 && c === 6) fill = '#2563eb';

                  return (
                    <rect
                      key={`${r}-${c}`}
                      x={c}
                      y={r}
                      width={1}
                      height={1}
                      fill={fill}
                      stroke="#94a3b8"
                      strokeWidth={0.04}
                    />
                  );
                })
              )}

              {/* Classic 4 Corner Yards (Red, Green, Yellow, Blue with Active Turn Highlight) */}
              {[
                { idx: 0, x: 0, y: 0, seat: CLASSIC_SEATS[0], pads: YARD_CENTER_SLOTS[0] },
                { idx: 1, x: 9, y: 0, seat: CLASSIC_SEATS[1], pads: YARD_CENTER_SLOTS[1] },
                { idx: 2, x: 9, y: 9, seat: CLASSIC_SEATS[2], pads: YARD_CENTER_SLOTS[2] },
                { idx: 3, x: 0, y: 9, seat: CLASSIC_SEATS[3], pads: YARD_CENTER_SLOTS[3] },
              ].map((yard) => {
                const isTurn = viewState.turnSeat === yard.idx && viewState.winnerSeat === null;
                const isActivePlayer = yard.idx < viewState.playerCount;
                return (
                  <g key={yard.idx} opacity={isActivePlayer ? 1 : 0.72}>
                    <rect
                      x={yard.x}
                      y={yard.y}
                      width={6}
                      height={6}
                      fill={yard.seat.fill}
                      stroke="#334155"
                      strokeWidth={0.05}
                    />
                    <rect
                      x={yard.x + 0.85}
                      y={yard.y + 0.85}
                      width={4.3}
                      height={4.3}
                      rx={0.45}
                      fill="#ffffff"
                      stroke={isTurn ? '#0f172a' : yard.seat.dark}
                      strokeWidth={isTurn ? 0.14 : 0.06}
                    />
                    {isTurn && (
                      <rect
                        x={yard.x + 0.45}
                        y={yard.y + 0.45}
                        width={5.1}
                        height={5.1}
                        rx={0.55}
                        fill="none"
                        stroke="#ffffff"
                        strokeWidth={0.12}
                        strokeDasharray="0.32 0.16"
                      />
                    )}
                    {yard.pads.map(([px, py], pIdx) => (
                      <circle
                        key={pIdx}
                        cx={px}
                        cy={py}
                        r={0.56}
                        fill={yard.seat.padBg}
                        stroke={yard.seat.fill}
                        strokeWidth={0.08}
                      />
                    ))}
                  </g>
                );
              })}

              {/* Classic 4 Home Finish Triangles */}
              <g stroke="#ffffff" strokeWidth={0.06}>
                <polygon points="6,6 9,6 7.5,7.5" fill="#16a34a" />
                <polygon points="9,6 9,9 7.5,7.5" fill="#eab308" />
                <polygon points="9,9 6,9 7.5,7.5" fill="#2563eb" />
                <polygon points="6,9 6,6 7.5,7.5" fill="#dc2626" />
              </g>

              {/* 8 Classic Safe Star Squares */}
              {[
                { r: 6, c: 1, color: '#ffffff' },
                { r: 1, c: 8, color: '#ffffff' },
                { r: 8, c: 13, color: '#ffffff' },
                { r: 13, c: 6, color: '#ffffff' },
                { r: 2, c: 6, color: '#64748b' },
                { r: 6, c: 12, color: '#64748b' },
                { r: 12, c: 8, color: '#64748b' },
                { r: 8, c: 2, color: '#64748b' },
              ].map((st, idx) => (
                <path key={idx} d={starPath(st.c + 0.5, st.r + 0.5, 0.3, 0.13)} fill={st.color} opacity={0.9} />
              ))}

              {/* 120fps rAF-interpolated Classic Ludo Coins */}
              {Array.from({ length: viewState.playerCount }).map((_, seat) =>
                (viewState.tokens[seat] || [-1, -1, -1, -1]).map((_, tokenIdx) => {
                  const key = `${seat}-${tokenIdx}`;
                  const target = tokenTargets[key] || { tx: 2, ty: 2 };
                  const isSelectable =
                    seat === viewState.mySeat &&
                    viewState.turnSeat === viewState.mySeat &&
                    legalTokens.includes(tokenIdx);
                  const cSeat = CLASSIC_SEATS[seat] || CLASSIC_SEATS[0];

                  return (
                    <g
                      key={`t-${key}`}
                      ref={(el) => {
                        tokenRefs.current[key] = el;
                      }}
                      transform={`translate(${target.tx} ${target.ty})`}
                      onClick={() => handleSelectToken(seat, tokenIdx)}
                      className={isSelectable ? 'cursor-pointer' : ''}
                    >
                      {isSelectable && (
                        <circle
                          cx={0}
                          cy={0}
                          r={0.46}
                          fill="none"
                          stroke="#0f172a"
                          strokeWidth={0.11}
                          strokeDasharray="0.18 0.12"
                          className="animate-spin [animation-duration:2.4s]"
                        />
                      )}
                      <circle cx={0.04} cy={0.06} r={0.34} fill="rgba(15,23,42,0.35)" />
                      <circle cx={0} cy={0} r={0.34} fill="#ffffff" stroke={cSeat.dark} strokeWidth={0.05} />
                      <circle cx={0} cy={0} r={0.27} fill={cSeat.fill} />
                      <circle cx={0} cy={0} r={0.16} fill="none" stroke={cSeat.light} strokeWidth={0.045} />
                      <circle cx={-0.07} cy={-0.07} r={0.06} fill="#ffffff" opacity={0.7} />
                    </g>
                  );
                })
              )}
            </svg>

            {/* Interactive Turn-Colored Dice Centered Directly Inside the Home Box */}
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="flex flex-col items-center justify-center rounded-2xl bg-slate-950/60 p-1.5 shadow-2xl backdrop-blur-[2px]">
                <CenterLudoDice
                  value={viewState.lastDice ?? displayDice}
                  rolling={diceRolling}
                  canRoll={canHumanRoll}
                  seat={viewState.turnSeat}
                  onRoll={handleRoll}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Classic Ludo Control & Turn Overview Panel */}
        <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-800 bg-[#0d142f] p-5">
          <div>
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-white">
                Royal Ludo · {viewState.playerCount} Players
              </h3>
              <span className="font-mono text-xs text-sky-400">
                {isOnline
                  ? wsConnected
                    ? 'WebSocket Live'
                    : 'Room Code Live'
                  : playStyle === 'pass_and_play'
                    ? 'Pass & Play'
                    : 'vs AI Bots'}
              </span>
            </div>
            <p className="mt-2 text-sm text-slate-300">{viewState.lastEvent}</p>

            {/* Active Turn Summary Card */}
            <div className={`mt-4 flex items-center justify-between gap-4 rounded-xl border bg-[#080d22] p-4 ${activeSeatMeta.borderCls}`}>
              <div className="space-y-1">
                <p className="font-mono text-[11px] font-semibold text-slate-400">
                  {diceRolling
                    ? `Rolling ${activeSeatMeta.name} Dice...`
                    : viewState.mustRoll
                      ? 'Tap Center Dice to Roll'
                      : `Rolled ${viewState.lastDice ?? displayDice}`}
                </p>
                <p className={`font-display text-base font-bold ${activeSeatMeta.textCls}`}>
                  {getSeatLabel(viewState.turnSeat)}
                </p>
              </div>
              <div className="flex items-center gap-2.5">
                <span className={`h-4 w-4 rounded-full ring-2 ring-white/40 ${activeSeatMeta.dotCls}`} />
                <span className="font-mono text-xl font-bold tabular-nums text-white">
                  {viewState.lastDice ?? displayDice}
                </span>
              </div>
            </div>

            {/* Active Players Roster (2, 3, or 4 Players) */}
            <div className="mt-4 grid grid-cols-2 gap-3">
              {Array.from({ length: viewState.playerCount }).map((_, seat) => {
                const finishedCount = (viewState.tokens[seat] || []).filter((p) => p === 57).length;
                const active = viewState.turnSeat === seat && viewState.winnerSeat === null;
                const cSeat = CLASSIC_SEATS[seat] || CLASSIC_SEATS[0];
                const seatJoined = !isOnline || Boolean(activeRoom?.players[seat]);
                return (
                  <div
                    key={seat}
                    className={`gpu-smooth rounded-lg border p-3 transition-colors duration-150 ${
                      active ? `${cSeat.borderCls} bg-slate-800/70` : 'border-slate-800 bg-[#080d22]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                      <span className={`inline-flex min-w-0 items-center gap-1.5 truncate ${cSeat.textCls}`}>
                        <span className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${cSeat.dotCls}`} />
                        <span className="truncate">
                          {seatJoined ? getSeatLabel(seat) : `Waiting (${cSeat.name})`}
                        </span>
                      </span>
                      <span className="shrink-0 font-mono tabular-nums text-slate-400">{finishedCount}/4</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="space-y-3 border-t border-slate-800 pt-4">
            {viewState.winnerSeat !== null ? (
              <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 text-center">
                <Trophy className="mx-auto h-7 w-7 text-amber-400" />
                <p className="mt-2 font-display text-base font-bold text-amber-200">
                  {getSeatLabel(viewState.winnerSeat)} Won the Match!
                </p>
                {!isOnline && (
                  <button
                    type="button"
                    onClick={() => resetLocal(selectedPlayerCount)}
                    className="gpu-smooth mt-3 inline-flex items-center gap-2 rounded-lg bg-amber-400 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-300 active:scale-95"
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Play Again
                  </button>
                )}
              </div>
            ) : (
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={handleRoll}
                  disabled={!canHumanRoll}
                  className={`gpu-smooth inline-flex flex-1 items-center justify-center gap-2 rounded-lg px-4 py-3 text-sm font-semibold transition-all duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45 ${activeSeatMeta.btnCls}`}
                >
                  <Dices className="h-4 w-4" />
                  {diceRolling
                    ? `Rolling ${activeSeatMeta.name} Dice...`
                    : viewState.mustRoll
                      ? `Roll ${activeSeatMeta.name} Dice`
                      : `Rolled ${viewState.lastDice} — Pick Coin`}
                </button>
                {!isOnline && (
                  <button
                    type="button"
                    onClick={() => resetLocal(selectedPlayerCount)}
                    aria-label="Reset Ludo Board"
                    className="gpu-smooth rounded-lg border border-slate-700 bg-slate-800 p-3 text-slate-300 hover:bg-slate-700 active:scale-95"
                  >
                    <RotateCcw className="h-4 w-4" />
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
