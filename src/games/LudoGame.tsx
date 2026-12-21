import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Crown, Dices, RefreshCw, Star, Users } from 'lucide-react';
import { GamePlayModeBar, type PlayMode } from '../components/GamePlayModeBar.tsx';
import { MultiplayerRoomBar } from '../components/MultiplayerRoomBar.tsx';
import { usePlatform } from '../context/PlatformContext.tsx';
import { soundFx } from '../lib/sound.ts';
import { pickLudoBotToken } from '../shared/gameBots.ts';
import {
  createInitialLudoState,
  getTokenBoardCoord,
  LUDO_OUTER_TRACK,
  LUDO_SAFE_GLOBAL_INDICES,
  moveLudoToken,
  rollLudoDice,
  type LudoColor,
  type LudoState,
} from '../shared/ludoEngine.ts';

const DICE_ROLL_DURATION_MS = 1000;

const COLOR_STYLES: Record<LudoColor, { bg: string; ring: string; text: string; light: string; label: string }> = {
  red: {
    bg: 'bg-rose-500',
    ring: 'ring-rose-300',
    text: 'text-rose-300',
    light: 'bg-rose-500/20',
    label: 'Red',
  },
  green: {
    bg: 'bg-emerald-500',
    ring: 'ring-emerald-200',
    text: 'text-emerald-300',
    light: 'bg-emerald-500/20',
    label: 'Green',
  },
  yellow: {
    bg: 'bg-amber-400',
    ring: 'ring-amber-200',
    text: 'text-amber-300',
    light: 'bg-amber-400/20',
    label: 'Yellow',
  },
  blue: {
    bg: 'bg-sky-500',
    ring: 'ring-sky-200',
    text: 'text-sky-300',
    light: 'bg-sky-500/20',
    label: 'Blue',
  },
};

function DiceFace({
  value,
  rolling,
  rollStep,
  canRoll,
  accentRing,
}: {
  value: number;
  rolling: boolean;
  rollStep: number;
  canRoll?: boolean;
  accentRing?: string;
}) {
  const pipMap: Record<number, number[]> = {
    1: [4],
    2: [0, 8],
    3: [0, 4, 8],
    4: [0, 2, 6, 8],
    5: [0, 2, 4, 6, 8],
    6: [0, 2, 3, 5, 6, 8],
  };
  const pips = pipMap[value] || pipMap[1];
  const tiltClass = rolling
    ? rollStep % 4 === 0
      ? 'scale-110 -rotate-12'
      : rollStep % 4 === 1
        ? 'scale-125 rotate-12'
        : rollStep % 4 === 2
          ? 'scale-110 -rotate-6'
          : 'scale-115 rotate-6'
    : 'scale-100 rotate-0';

  return (
    <div
      className={`grid h-11 w-11 grid-cols-3 grid-rows-3 gap-0.5 rounded-xl border-2 bg-white p-1.5 shadow-[0_6px_20px_rgba(0,0,0,0.65)] transition-transform duration-100 sm:h-14 sm:w-14 sm:gap-1 sm:p-2 ${tiltClass} ${
        rolling
          ? 'border-amber-300 ring-4 ring-amber-400/70'
          : canRoll
            ? `border-emerald-300 ring-4 ${accentRing || 'ring-emerald-400/80'} animate-pulse`
            : 'border-slate-300/80'
      }`}
    >
      {Array.from({ length: 9 }, (_, i) => (
        <span
          key={i}
          className={`rounded-full ${pips.includes(i) ? 'bg-slate-900' : 'bg-transparent'}`}
        />
      ))}
    </div>
  );
}

function localRollRng(min: number, max: number): number {
  return min + Math.floor(Math.random() * (max - min));
}

export function LudoGame({ entryFee }: { entryFee: number }) {
  const { user, activeRoom, pendingInviteRoomCode, sendWs, showToast } = usePlatform();
  const isLudoRoom = Boolean(activeRoom && activeRoom.gameId === 'ludo');
  const room = isLudoRoom ? activeRoom! : null;

  const [mode, setMode] = useState<PlayMode>(() =>
    isLudoRoom || pendingInviteRoomCode ? 'online' : 'bot'
  );
  const [localPlayerCount, setLocalPlayerCount] = useState<number>(4);
  const [localLudo, setLocalLudo] = useState<LudoState>(() => createInitialLudoState(4));
  const [rollingAnim, setRollingAnim] = useState(false);
  const [rollingFace, setRollingFace] = useState(6);
  const [rollStep, setRollStep] = useState(0);

  const isRollingRef = useRef(false);
  const rollIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const rollTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevOnlineRollCountRef = useRef<number>(0);

  const clearRollTimers = useCallback(() => {
    if (rollIntervalRef.current) {
      clearInterval(rollIntervalRef.current);
      rollIntervalRef.current = null;
    }
    if (rollTimeoutRef.current) {
      clearTimeout(rollTimeoutRef.current);
      rollTimeoutRef.current = null;
    }
    isRollingRef.current = false;
    setRollingAnim(false);
  }, []);

  useEffect(() => {
    return () => {
      clearRollTimers();
    };
  }, [clearRollTimers]);

  const startTimedDiceRoll = useCallback(
    (onComplete?: () => void) => {
      if (isRollingRef.current) return;
      isRollingRef.current = true;
      setRollingAnim(true);
      setRollingFace(1 + Math.floor(Math.random() * 6));
      setRollStep(1);
      soundFx.playDiceRoll(DICE_ROLL_DURATION_MS);

      rollIntervalRef.current = setInterval(() => {
        setRollingFace((prev) => {
          const next = 1 + Math.floor(Math.random() * 6);
          return next === prev ? (prev % 6) + 1 : next;
        });
        setRollStep((s) => s + 1);
      }, 85);

      rollTimeoutRef.current = setTimeout(() => {
        if (rollIntervalRef.current) {
          clearInterval(rollIntervalRef.current);
          rollIntervalRef.current = null;
        }
        rollTimeoutRef.current = null;
        isRollingRef.current = false;
        setRollingAnim(false);
        onComplete?.();
      }, DICE_ROLL_DURATION_MS);
    },
    []
  );

  useEffect(() => {
    if (isLudoRoom || pendingInviteRoomCode) {
      setMode('online');
    }
  }, [isLudoRoom, pendingInviteRoomCode]);

  const ludo: LudoState = useMemo(() => {
    if (mode === 'online' && room?.gameState && (room.gameState as Partial<LudoState>).tokens) {
      return room.gameState as unknown as LudoState;
    }
    return localLudo;
  }, [mode, room, localLudo]);

  // Play dice roll sound if an online opponent rolls
  useEffect(() => {
    if (mode !== 'online' || !room) {
      prevOnlineRollCountRef.current = -1;
      return;
    }
    if (
      prevOnlineRollCountRef.current >= 0 &&
      ludo.rollCount > prevOnlineRollCountRef.current &&
      !isRollingRef.current
    ) {
      soundFx.playDiceRoll(DICE_ROLL_DURATION_MS);
    }
    prevOnlineRollCountRef.current = ludo.rollCount;
  }, [mode, room, ludo.rollCount]);

  const myPlayer = room?.players.find((p) => p.uid === user?.uid);
  const mySeat = myPlayer?.seat ?? -1;
  const activeSeat = mode === 'online' ? mySeat : mode === 'bot' ? 0 : ludo.turnSeat;
  const activeColor: LudoColor | null = activeSeat >= 0 ? ludo.playerColors[activeSeat] ?? null : null;
  const turnColor: LudoColor = ludo.playerColors[ludo.turnSeat] ?? 'red';
  const turnStyle = COLOR_STYLES[turnColor];

  const isActive = mode === 'online' ? room?.status === 'active' : ludo.phase !== 'finished';
  const isMyTurn =
    mode === 'online'
      ? Boolean(room?.status === 'active' && mySeat === ludo.turnSeat && ludo.phase !== 'finished')
      : mode === 'bot'
        ? ludo.turnSeat === 0 && ludo.phase !== 'finished'
        : ludo.phase !== 'finished';

  // Bot automated 1-second roll & token move loop (2P, 3P, or 4P vs Bots, 0 coins)
  useEffect(() => {
    if (mode !== 'bot' || localLudo.phase === 'finished' || localLudo.turnSeat === 0) return;

    const timer = setTimeout(() => {
      if (localLudo.phase === 'await_roll') {
        startTimedDiceRoll(() => {
          const rolled = rollLudoDice(localLudo, localLudo.turnSeat, localPlayerCount, localRollRng);
          if (rolled.ok && rolled.state) {
            setLocalLudo(rolled.state);
          }
        });
      } else if (localLudo.phase === 'await_move') {
        const picked = pickLudoBotToken(localLudo);
        if (picked !== null) {
          const moved = moveLudoToken(localLudo, localLudo.turnSeat, picked);
          if (moved.ok && moved.state) {
            soundFx.playCoin();
            setLocalLudo(moved.state);
          }
        }
      }
    }, 420);

    return () => clearTimeout(timer);
  }, [mode, localLudo, localPlayerCount, startTimedDiceRoll]);

  const restartLocalLudo = (count = localPlayerCount) => {
    clearRollTimers();
    setLocalLudo(createInitialLudoState(count));
    soundFx.playClick();
  };

  const handleModeChange = (next: PlayMode) => {
    clearRollTimers();
    setMode(next);
    if (next !== 'online') {
      setLocalLudo(createInitialLudoState(localPlayerCount));
    }
  };

  const handlePlayerCountChange = (cnt: number) => {
    clearRollTimers();
    setLocalPlayerCount(cnt);
    setLocalLudo(createInitialLudoState(cnt));
  };

  const handleRoll = () => {
    if (mode === 'online' && !room) {
      showToast('Create or join an Online Room Code to play online Ludo.', 'info');
      return;
    }
    if (!isMyTurn || ludo.phase !== 'await_roll' || isRollingRef.current) return;

    if (mode === 'online' && room) {
      const targetRoomCode = room.roomCode;
      startTimedDiceRoll(() => {
        prevOnlineRollCountRef.current = ludo.rollCount + 1;
        sendWs('ludo:roll', { roomCode: targetRoomCode });
      });
    } else {
      const turnSeatSnapshot = localLudo.turnSeat;
      const stateSnapshot = localLudo;
      startTimedDiceRoll(() => {
        const rolled = rollLudoDice(stateSnapshot, turnSeatSnapshot, localPlayerCount, localRollRng);
        if (rolled.ok && rolled.state) {
          setLocalLudo(rolled.state);
        } else if (rolled.error) {
          showToast(rolled.error, 'error');
        }
      });
    }
  };

  const handleMoveToken = (color: LudoColor, tokenIdx: number) => {
    if (rollingAnim || isRollingRef.current) return;
    if (mode === 'online' && !room) {
      showToast('Create or join a Ludo room code to play online.', 'info');
      return;
    }
    if (!isMyTurn || color !== activeColor || ludo.phase !== 'await_move') return;
    if (!ludo.movableTokens.includes(tokenIdx)) return;
    soundFx.playCoin();

    if (mode === 'online' && room) {
      sendWs('ludo:move', { roomCode: room.roomCode, tokenIndex: tokenIdx });
    } else {
      const moved = moveLudoToken(localLudo, activeSeat, tokenIdx);
      if (moved.ok && moved.state) {
        setLocalLudo(moved.state);
      } else if (moved.error) {
        showToast(moved.error, 'error');
      }
    }
  };

  // Precompute all active tokens with smart stacking offsets when multiple tokens share a coordinate
  const renderedTokens = useMemo(() => {
    const items: Array<{
      color: LudoColor;
      idx: number;
      row: number;
      col: number;
      movable: boolean;
    }> = [];
    const coordCount = new Map<string, number>();

    for (const color of ludo.playerColors) {
      const progList = ludo.tokens[color];
      for (let i = 0; i < 4; i++) {
        const [r, c] = getTokenBoardCoord(color, progList[i], i);
        const key = `${r.toFixed(1)},${c.toFixed(1)}`;
        coordCount.set(key, (coordCount.get(key) || 0) + 1);
      }
    }

    const coordSeen = new Map<string, number>();
    for (const color of ludo.playerColors) {
      const progList = ludo.tokens[color];
      for (let i = 0; i < 4; i++) {
        const [r, c] = getTokenBoardCoord(color, progList[i], i);
        const key = `${r.toFixed(1)},${c.toFixed(1)}`;
        const total = coordCount.get(key) || 1;
        const slot = coordSeen.get(key) || 0;
        coordSeen.set(key, slot + 1);
        let offsetR = 0;
        let offsetC = 0;
        if (total > 1) {
          const angle = (slot / total) * Math.PI * 2;
          offsetR = Math.sin(angle) * 0.16;
          offsetC = Math.cos(angle) * 0.16;
        }
        items.push({
          color,
          idx: i,
          row: r + offsetR,
          col: c + offsetC,
          movable:
            !rollingAnim &&
            isMyTurn &&
            ludo.phase === 'await_move' &&
            color === activeColor &&
            ludo.movableTokens.includes(i),
        });
      }
    }
    return items;
  }, [ludo, isMyTurn, activeColor, rollingAnim]);

  const renderCellBg = (r: number, c: number) => {
    if (r < 6 && c < 6) return 'bg-rose-500/20 border-rose-500/30';
    if (r < 6 && c > 8) return 'bg-emerald-500/20 border-emerald-500/30';
    if (r > 8 && c > 8) return 'bg-amber-400/20 border-amber-400/30';
    if (r > 8 && c < 6) return 'bg-sky-500/20 border-sky-500/30';
    if (r >= 6 && r <= 8 && c >= 6 && c <= 8) return 'bg-[#091c13] border-emerald-700/60';
    if (r === 7 && c >= 1 && c <= 5) return 'bg-rose-500/65 border-rose-300/40';
    if (c === 7 && r >= 1 && r <= 5) return 'bg-emerald-500/65 border-emerald-300/40';
    if (r === 7 && c >= 9 && c <= 13) return 'bg-amber-400/75 border-amber-200/50';
    if (c === 7 && r >= 9 && r <= 13) return 'bg-sky-500/65 border-sky-300/40';
    if (r === 6 && c === 1) return 'bg-rose-500 border-rose-200';
    if (r === 1 && c === 8) return 'bg-emerald-500 border-emerald-200';
    if (r === 8 && c === 13) return 'bg-amber-400 border-amber-100';
    if (r === 13 && c === 6) return 'bg-sky-500 border-sky-200';
    return 'bg-[#f8fafc] border-emerald-900/20';
  };

  const isStarCell = (r: number, c: number) => {
    const idx = LUDO_OUTER_TRACK.findIndex(([tr, tc]) => tr === r && tc === c);
    return idx >= 0 && LUDO_SAFE_GLOBAL_INDICES.has(idx);
  };

  const getSeatName = (idx: number, color: LudoColor) => {
    const label = COLOR_STYLES[color].label;
    if (mode === 'online') {
      const p = room?.players[idx];
      return p ? `${p.displayName}${p.uid === user?.uid ? ' (You)' : ''}` : `Seat ${idx + 1} (${label})`;
    }
    if (mode === 'bot') {
      return idx === 0 ? `${user?.displayName || 'You'} (${label})` : `Bot ${idx} (${label})`;
    }
    return `Player ${idx + 1} (${label})`;
  };

  const canClickCenterDice = isMyTurn && ludo.phase === 'await_roll' && !rollingAnim;
  const centerDiceValue = rollingAnim ? rollingFace : (ludo.diceValue ?? 6);

  return (
    <div>
      <GamePlayModeBar
        mode={mode}
        onModeChange={handleModeChange}
        playerCount={localPlayerCount}
        playerCountOptions={[2, 3, 4]}
        onPlayerCountChange={handlePlayerCountChange}
        onRestartLocal={() => restartLocalLudo(localPlayerCount)}
        onlineLabel="2P–4P Online"
        offlineLabel="Offline (2P–4P)"
      />

      {mode === 'online' && (
        <MultiplayerRoomBar
          gameId="ludo"
          entryFee={entryFee}
          playerCount={4}
          playerCountOptions={[2, 3, 4]}
          stakeOptions={[0, 25, 50, 100, 250, 500]}
          allowPractice={false}
          requireCoins={false}
        />
      )}

      <div className="flex flex-col items-start gap-6 lg:flex-row">
        {/* 15x15 Ludo Board with Center Dice Roll */}
        <div className="w-full max-w-[540px] shrink-0 rounded-2xl border border-emerald-900/60 bg-[#091c13] p-3.5 shadow-xl">
          <div className="relative aspect-square w-full select-none touch-manipulation overflow-hidden rounded-xl border-2 border-emerald-800/80 bg-[#04110b]">
            <div className="grid h-full w-full grid-cols-[repeat(15,minmax(0,1fr))] grid-rows-[repeat(15,minmax(0,1fr))]">
              {Array.from({ length: 15 }, (_, r) =>
                Array.from({ length: 15 }, (_, c) => {
                  const star = isStarCell(r, c);
                  return (
                    <div
                      key={`${r}-${c}`}
                      className={`relative flex items-center justify-center border-[0.5px] ${renderCellBg(r, c)}`}
                    >
                      {star && <Star className="h-3.5 w-3.5 text-slate-700/75" />}
                    </div>
                  );
                })
              )}
            </div>

            {/* 4 Corner Yard Inner Boxes */}
            {[
              { top: '6.6%', left: '6.6%', border: 'border-rose-400', bg: 'bg-[#091c13]/90', label: 'RED' },
              { top: '6.6%', left: '66.6%', border: 'border-emerald-400', bg: 'bg-[#091c13]/90', label: 'GREEN' },
              { top: '66.6%', left: '66.6%', border: 'border-amber-300', bg: 'bg-[#091c13]/90', label: 'YELLOW' },
              { top: '66.6%', left: '6.6%', border: 'border-sky-400', bg: 'bg-[#091c13]/90', label: 'BLUE' },
            ].map((yard) => (
              <div
                key={yard.label}
                style={{ top: yard.top, left: yard.left, width: '26.8%', height: '26.8%' }}
                className={`pointer-events-none absolute rounded-xl border-2 ${yard.border} ${yard.bg}`}
              />
            ))}

            {/* Center 3x3 Home Triangle SVG */}
            <svg
              viewBox="0 0 100 100"
              style={{ top: '40%', left: '40%', width: '20%', height: '20%' }}
              className="pointer-events-none absolute"
              aria-hidden="true"
            >
              <polygon points="0,0 50,50 0,100" fill="#f43f5e" fillOpacity="0.88" />
              <polygon points="0,0 100,0 50,50" fill="#10b981" fillOpacity="0.88" />
              <polygon points="100,0 100,100 50,50" fill="#fbbf24" fillOpacity="0.92" />
              <polygon points="0,100 100,100 50,50" fill="#0ea5e9" fillOpacity="0.88" />
              <circle cx="50" cy="50" r="18" fill="#04110b" stroke="#a7f3d0" strokeWidth="2" />
            </svg>

            {/* Tokens Layer */}
            {renderedTokens.map((t) => {
              const st = COLOR_STYLES[t.color];
              const topPct = ((t.row + 0.5) / 15) * 100;
              const leftPct = ((t.col + 0.5) / 15) * 100;
              return (
                <button
                  key={`${t.color}-${t.idx}`}
                  type="button"
                  disabled={!t.movable}
                  onClick={() => handleMoveToken(t.color, t.idx)}
                  style={{
                    top: `${topPct}%`,
                    left: `${leftPct}%`,
                    transform: 'translate(-50%, -50%)',
                  }}
                  aria-label={`${t.color} token ${t.idx + 1}`}
                  className={`absolute flex h-[5.4%] w-[5.4%] items-center justify-center rounded-full border-2 border-white shadow-[0_2px_6px_rgba(0,0,0,0.65)] transition-all duration-200 ${st.bg} ${
                    t.movable
                      ? `z-20 scale-125 cursor-pointer ring-4 ${st.ring} animate-bounce`
                      : 'z-10 cursor-default'
                  }`}
                >
                  <span className="h-[42%] w-[42%] rounded-full bg-white/75" />
                </button>
              );
            })}

            {/* Interactive Center Board Dice Roll */}
            <div
              style={{ top: '50%', left: '50%', transform: 'translate(-50%, -50%)' }}
              className="absolute z-30 flex flex-col items-center"
            >
              <button
                type="button"
                onClick={handleRoll}
                disabled={!canClickCenterDice}
                title={canClickCenterDice ? 'Tap to Roll Dice' : 'Center Ludo Dice'}
                aria-label="Roll Ludo Dice"
                className={`group relative flex items-center justify-center rounded-2xl p-1 transition-transform ${
                  canClickCenterDice ? 'cursor-pointer hover:scale-105 active:scale-95' : 'cursor-default'
                }`}
              >
                <DiceFace
                  value={centerDiceValue}
                  rolling={rollingAnim}
                  rollStep={rollStep}
                  canRoll={canClickCenterDice}
                  accentRing={turnStyle.ring}
                />
              </button>
              {(canClickCenterDice || rollingAnim) && (
                <span className="pointer-events-none mt-1 rounded bg-[#04110b]/90 px-1.5 py-0.5 font-mono text-[9px] font-bold tracking-wide text-amber-300 shadow">
                  {rollingAnim ? 'ROLLING...' : 'TAP ROLL'}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Turn Control & Seated Players */}
        <div className="w-full flex-1 space-y-4">
          <div className="rounded-xl border border-emerald-900/60 bg-[#091c13] p-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="font-mono text-xs text-emerald-400">
                  {mode === 'online'
                    ? room
                      ? `Room ${room.roomCode} · ${room.potCoins > 0 ? `${room.potCoins} Coins Pot` : 'Free Online'}`
                      : 'Create or Join Online Room'
                    : mode === 'bot'
                      ? `${localPlayerCount}P Ludo vs Bots (Free)`
                      : `${localPlayerCount}P Offline Pass & Play (Free)`}
                </p>
                <p className="mt-1 font-display text-base font-bold text-white">
                  {rollingAnim
                    ? `${getSeatName(ludo.turnSeat, ludo.playerColors[ludo.turnSeat])} — Rolling Dice...`
                    : ludo.phase === 'finished' && ludo.winnerSeat !== null
                      ? `${getSeatName(ludo.winnerSeat, ludo.playerColors[ludo.winnerSeat])} Wins!`
                      : mode === 'online' && room?.status === 'waiting'
                        ? `Waiting for players (${room.players.length}/${room.maxPlayers ?? 2})`
                        : mode === 'offline'
                          ? `${getSeatName(ludo.turnSeat, ludo.playerColors[ludo.turnSeat])} — ${
                              ludo.phase === 'await_roll' ? 'Tap Center Dice to Roll!' : `Move Token (${ludo.diceValue})`
                            }`
                          : isMyTurn
                            ? ludo.phase === 'await_roll'
                              ? 'Your Turn — Tap Center Dice to Roll!'
                              : `Rolled ${ludo.diceValue} — Pick a Token`
                            : `${getSeatName(ludo.turnSeat, ludo.playerColors[ludo.turnSeat])}'s Turn`}
                </p>
              </div>

              <div className="flex items-center gap-2">
                {mode !== 'online' && ludo.phase === 'finished' && (
                  <button
                    type="button"
                    onClick={() => restartLocalLudo(localPlayerCount)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-3 text-xs font-bold text-slate-950 hover:bg-amber-300"
                  >
                    <RefreshCw className="h-4 w-4" /> Play Again
                  </button>
                )}
                <button
                  type="button"
                  disabled={!canClickCenterDice}
                  onClick={handleRoll}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-bold text-slate-950 transition-colors hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <Dices className="h-4 w-4" />
                  {rollingAnim
                    ? 'Rolling (1s)...'
                    : ludo.phase === 'await_move' && isMyTurn
                      ? `Pick Token (${ludo.diceValue})`
                      : 'Roll Center Dice'}
                </button>
              </div>
            </div>

            <p className="mt-3 rounded-lg border border-emerald-900/60 bg-[#05120c] px-3 py-2 text-xs text-slate-200">
              {ludo.lastEvent}
            </p>
          </div>

          <div className="rounded-xl border border-emerald-900/60 bg-[#091c13] p-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-white">
              <Users className="h-4 w-4 text-emerald-400" />
              Seated Players
            </div>
            <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
              {ludo.playerColors.map((color, idx) => {
                const st = COLOR_STYLES[color];
                const homeCount = ludo.tokens[color].filter((v) => v === 56).length;
                const turnHere = isActive && ludo.turnSeat === idx && ludo.phase !== 'finished';
                return (
                  <div
                    key={color}
                    className={`rounded-lg border p-3 text-xs ${
                      turnHere ? 'border-emerald-400 bg-emerald-500/10' : 'border-emerald-900/60 bg-[#05120c]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-2 font-semibold text-white">
                        <span className={`h-3 w-3 rounded-full ${st.bg}`} />
                        {getSeatName(idx, color)}
                      </span>
                      {ludo.winnerSeat === idx && <Crown className="h-4 w-4 text-amber-300" />}
                    </div>
                    <p className={`mt-1.5 font-mono text-[11px] ${st.text}`}>
                      Home: {homeCount} / 4 tokens
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
