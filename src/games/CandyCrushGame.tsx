import { useEffect, useMemo, useRef, useState } from 'react';
import { Flame, RotateCcw, Sparkles, Trophy } from 'lucide-react';
import { MultiplayerRoomBar } from '../components/MultiplayerRoomBar.tsx';
import { usePlatform } from '../context/PlatformContext.tsx';
import { soundFx } from '../lib/sound.ts';
import {
  CANDY_GRID_SIZE,
  type CandyDuelState,
  createInitialCandyDuelState,
  findBestCandyMove,
  resolveCandySwap,
} from '../shared/candyEngine.ts';
import type { SignedReceipt } from '../shared/types.ts';

type LocalCandyMode = 'bots' | 'pass_and_play';

const CANDY_STYLES = [
  {
    name: 'Strawberry',
    bgCls: 'from-rose-400 via-red-500 to-rose-700',
    ringCls: 'border-rose-300/80',
    shape: 'heart',
  },
  {
    name: 'Lemon',
    bgCls: 'from-yellow-300 via-amber-400 to-amber-600',
    ringCls: 'border-yellow-200/80',
    shape: 'star',
  },
  {
    name: 'Mint',
    bgCls: 'from-emerald-300 via-emerald-500 to-green-700',
    ringCls: 'border-emerald-200/80',
    shape: 'clover',
  },
  {
    name: 'Blueberry',
    bgCls: 'from-sky-300 via-blue-500 to-indigo-700',
    ringCls: 'border-sky-200/80',
    shape: 'diamond',
  },
  {
    name: 'Grape',
    bgCls: 'from-violet-300 via-purple-500 to-purple-800',
    ringCls: 'border-violet-200/80',
    shape: 'hex',
  },
  {
    name: 'Tangerine',
    bgCls: 'from-orange-300 via-orange-500 to-red-600',
    ringCls: 'border-orange-200/80',
    shape: 'orb',
  },
];

function CandyGemIcon({ type }: { type: number }) {
  const style = CANDY_STYLES[type] || CANDY_STYLES[0];
  return (
    <div
      className={`flex h-full w-full items-center justify-center rounded-xl border bg-gradient-to-br shadow-inner ${style.bgCls} ${style.ringCls}`}
    >
      <svg viewBox="0 0 24 24" className="h-5 w-5 sm:h-6 sm:w-6 drop-shadow" aria-hidden="true">
        {style.shape === 'heart' && (
          <path
            d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.5-7 10-7 10z"
            fill="#ffffff"
            fillOpacity="0.92"
          />
        )}
        {style.shape === 'star' && (
          <polygon
            points="12,3 14.9,8.8 21.2,9.7 16.6,14.1 17.7,20.4 12,17.4 6.3,20.4 7.4,14.1 2.8,9.7 9.1,8.8"
            fill="#ffffff"
            fillOpacity="0.92"
          />
        )}
        {style.shape === 'clover' && (
          <path
            d="M12 4a3.5 3.5 0 0 1 3.5 3.5c0 .4-.08.8-.22 1.15A3.5 3.5 0 1 1 17 15a3.5 3.5 0 0 1-5 3.16A3.5 3.5 0 0 1 7 15a3.5 3.5 0 1 1 1.72-6.35A3.5 3.5 0 0 1 12 4z"
            fill="#ffffff"
            fillOpacity="0.9"
          />
        )}
        {style.shape === 'diamond' && (
          <polygon points="12,3 20,12 12,21 4,12" fill="#ffffff" fillOpacity="0.92" />
        )}
        {style.shape === 'hex' && (
          <polygon points="12,3 19.5,7.5 19.5,16.5 12,21 4.5,16.5 4.5,7.5" fill="#ffffff" fillOpacity="0.9" />
        )}
        {style.shape === 'orb' && (
          <>
            <circle cx="12" cy="12" r="6.8" fill="#ffffff" fillOpacity="0.88" />
            <circle cx="9.8" cy="9.5" r="2.1" fill="#ffffff" />
          </>
        )}
      </svg>
    </div>
  );
}

export function CandyCrushGame({ entryFee }: { entryFee: number }) {
  const { user, activeRoom, sendWs, apiFetch, applyServerReceipt, showToast } = usePlatform();

  const isOnline = Boolean(activeRoom && activeRoom.gameId === 'candy_crush');
  const [localMode, setLocalMode] = useState<LocalCandyMode>('bots');
  const [localState, setLocalState] = useState<CandyDuelState>(() => createInitialCandyDuelState());
  const [localTurnSeat, setLocalTurnSeat] = useState<number>(0);
  const [localWinnerSeat, setLocalWinnerSeat] = useState<number | null>(null);

  const [selected, setSelected] = useState<[number, number] | null>(null);
  const [displayBoard, setDisplayBoard] = useState<number[][] | null>(null);
  const [flashingCells, setFlashingCells] = useState<Set<string>>(new Set());
  const [animating, setAnimating] = useState(false);

  const dragOriginRef = useRef<{ r: number; c: number; x: number; y: number } | null>(null);
  const animTimerRef = useRef<number[]>([]);

  const clearTimers = () => {
    for (const id of animTimerRef.current) window.clearTimeout(id);
    animTimerRef.current = [];
  };

  useEffect(() => {
    return () => clearTimers();
  }, []);

  const resetLocal = (nextMode?: LocalCandyMode) => {
    clearTimers();
    if (nextMode) setLocalMode(nextMode);
    setLocalState(createInitialCandyDuelState());
    setLocalTurnSeat(0);
    setLocalWinnerSeat(null);
    setSelected(null);
    setDisplayBoard(null);
    setFlashingCells(new Set());
    setAnimating(false);
  };

  const viewState = useMemo(() => {
    if (isOnline && activeRoom) {
      const gs = activeRoom.gameState as unknown as CandyDuelState;
      const mySeat = activeRoom.players.find((p) => p.uid === user?.uid)?.seat ?? 0;
      return {
        board: gs.board || createInitialCandyDuelState().board,
        scores: gs.scores || ([0, 0] as [number, number]),
        turnsLeft: gs.turnsLeft || ([8, 8] as [number, number]),
        lastMove: gs.lastMove || null,
        lastEvent: gs.lastEvent || 'Online 2P Candy Duel active.',
        turnSeat: activeRoom.turnSeat,
        winnerSeat: activeRoom.winnerUid
          ? activeRoom.players.find((p) => p.uid === activeRoom.winnerUid)?.seat ?? null
          : null,
        mySeat,
        p1Name: activeRoom.players[0]?.displayName || 'Player 1',
        p2Name: activeRoom.players[1]?.displayName || 'Waiting Player 2',
      };
    }

    return {
      board: localState.board,
      scores: localState.scores,
      turnsLeft: localState.turnsLeft,
      lastMove: localState.lastMove,
      lastEvent: localState.lastEvent,
      turnSeat: localTurnSeat,
      winnerSeat: localWinnerSeat,
      mySeat: localMode === 'pass_and_play' ? localTurnSeat : 0,
      p1Name: localMode === 'pass_and_play' ? 'Player 1' : 'You',
      p2Name: localMode === 'pass_and_play' ? 'Player 2' : 'Candy Bot',
    };
  }, [isOnline, activeRoom, user?.uid, localState, localTurnSeat, localWinnerSeat, localMode]);

  const activeBoard = displayBoard || viewState.board;

  const playLocalSwap = (seat: number, r1: number, c1: number, r2: number, c2: number) => {
    if (animating || localWinnerSeat !== null) return;
    const res = resolveCandySwap(localState.board, r1, c1, r2, c2);
    if (!res.valid) {
      soundFx.playLose();
      showToast(res.error || 'Swap must match 3 candies.', 'info');
      setSelected(null);
      return;
    }

    setSelected(null);
    setAnimating(true);
    clearTimers();

    // Step through each cascade wave smoothly
    res.steps.forEach((step, idx) => {
      const flashAt = idx * 240;
      const dropAt = idx * 240 + 120;

      animTimerRef.current.push(
        window.setTimeout(() => {
          setFlashingCells(new Set(step.clearedKeys));
          soundFx.playCapture();
        }, flashAt)
      );

      animTimerRef.current.push(
        window.setTimeout(() => {
          setFlashingCells(new Set());
          setDisplayBoard(step.boardAfter);
        }, dropAt)
      );
    });

    const doneAt = res.steps.length * 240 + 40;
    animTimerRef.current.push(
      window.setTimeout(() => {
        setDisplayBoard(null);
        setFlashingCells(new Set());
        setAnimating(false);

        const nextScores: [number, number] = [localState.scores[0], localState.scores[1]];
        nextScores[seat] += res.totalPoints;

        const nextTurns: [number, number] = [localState.turnsLeft[0], localState.turnsLeft[1]];
        const grantExtraTurn = res.extraTurn && !localState.bonusUsedThisTurn;
        if (!grantExtraTurn) {
          nextTurns[seat] = Math.max(0, nextTurns[seat] - 1);
        }

        const finished = nextTurns[0] === 0 && nextTurns[1] === 0;
        let nextTurnSeat = seat;
        let nextBonusUsed = localState.bonusUsedThisTurn;

        if (!finished) {
          if (grantExtraTurn) {
            nextTurnSeat = seat;
            nextBonusUsed = true;
          } else {
            const other = seat === 0 ? 1 : 0;
            nextTurnSeat = nextTurns[other] > 0 ? other : seat;
            nextBonusUsed = false;
          }
        }

        const actor = seat === 0 ? viewState.p1Name : viewState.p2Name;
        const winner = finished ? (nextScores[0] >= nextScores[1] ? 0 : 1) : null;

        setLocalState({
          board: res.board,
          scores: nextScores,
          turnsLeft: nextTurns,
          bonusUsedThisTurn: nextBonusUsed,
          lastMove: {
            seat,
            from: [r1, c1],
            to: [r2, c2],
            points: res.totalPoints,
            comboCount: res.steps.length,
            extraTurn: grantExtraTurn,
          },
          lastEvent: finished
            ? `${winner === 0 ? viewState.p1Name : viewState.p2Name} won Candy Duel (${nextScores[0]} - ${nextScores[1]})!`
            : grantExtraTurn
              ? `${actor} crushed +${res.totalPoints} pts (${res.maxRun}-match!) — Bonus Turn!`
              : `${actor} scored +${res.totalPoints} pts (${res.steps.length}x cascade).`,
        });
        setLocalTurnSeat(nextTurnSeat);
        setLocalWinnerSeat(winner);

        if (finished) {
          if (winner === 0 || localMode === 'pass_and_play') soundFx.playWin();
          else soundFx.playLose();

          if (user) {
            void apiFetch<{ receipt: SignedReceipt }>('/api/match/settle', {
              method: 'POST',
              body: JSON.stringify({
                gameId: 'candy_crush',
                won: localMode === 'pass_and_play' ? true : winner === 0,
                entryFee: 0,
                summary: `Candy Crush 2P Duel (${nextScores[0]} vs ${nextScores[1]})`,
              }),
            })
              .then((r) => applyServerReceipt(r.receipt, 'practice', 'PRACTICE'))
              .catch(() => {});
          }
        }
      }, doneAt)
    );
  };

  // Smart Candy AI Bot turn
  useEffect(() => {
    if (isOnline || localMode !== 'bots' || localWinnerSeat !== null || localTurnSeat !== 1 || animating) return;

    const timer = window.setTimeout(() => {
      const move = findBestCandyMove(localState.board);
      if (move) {
        playLocalSwap(1, move.r1, move.c1, move.r2, move.c2);
      } else {
        resetLocal();
      }
    }, 340);

    return () => window.clearTimeout(timer);
  }, [isOnline, localMode, localWinnerSeat, localTurnSeat, animating, localState.board]);

  const canHumanAct =
    !animating &&
    viewState.winnerSeat === null &&
    viewState.turnSeat === viewState.mySeat &&
    (!isOnline || activeRoom?.status === 'active');

  const triggerSwap = (r1: number, c1: number, r2: number, c2: number) => {
    if (!canHumanAct) {
      if (isOnline && activeRoom?.status === 'waiting') {
        showToast('Waiting for 2nd player to join the room.', 'info');
      }
      return;
    }

    if (isOnline && activeRoom) {
      setSelected(null);
      soundFx.playMove();
      sendWs('candy:action', {
        roomCode: activeRoom.roomCode,
        r1,
        c1,
        r2,
        c2,
      });
      return;
    }

    playLocalSwap(viewState.turnSeat, r1, c1, r2, c2);
  };

  const handleTileClick = (r: number, c: number) => {
    if (!canHumanAct) return;
    if (!selected) {
      setSelected([r, c]);
      soundFx.playClick();
      return;
    }
    const [sr, sc] = selected;
    if (sr === r && sc === c) {
      setSelected(null);
      return;
    }
    if (Math.abs(sr - r) + Math.abs(sc - c) === 1) {
      triggerSwap(sr, sc, r, c);
    } else {
      setSelected([r, c]);
      soundFx.playClick();
    }
  };

  const handlePointerDown = (r: number, c: number, e: React.PointerEvent<HTMLButtonElement>) => {
    if (!canHumanAct) return;
    dragOriginRef.current = { r, c, x: e.clientX, y: e.clientY };
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLElement>) => {
    const origin = dragOriginRef.current;
    dragOriginRef.current = null;
    if (!origin || !canHumanAct) return;

    const dx = e.clientX - origin.x;
    const dy = e.clientY - origin.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 18) return; // Let normal click handle selection

    let tr = origin.r;
    let tc = origin.c;
    if (Math.abs(dx) > Math.abs(dy)) {
      tc += dx > 0 ? 1 : -1;
    } else {
      tr += dy > 0 ? 1 : -1;
    }
    if (tr >= 0 && tr < CANDY_GRID_SIZE && tc >= 0 && tc < CANDY_GRID_SIZE) {
      triggerSwap(origin.r, origin.c, tr, tc);
    }
  };

  const totalScore = Math.max(1, viewState.scores[0] + viewState.scores[1]);
  const p1Share = viewState.scores[0] === 0 && viewState.scores[1] === 0 ? 50 : Math.round((viewState.scores[0] / totalScore) * 100);

  return (
    <div>
      <MultiplayerRoomBar
        gameId="candy_crush"
        entryFee={entryFee}
        playerCount={2}
        onPracticeStart={() => resetLocal()}
      />

      {!isOnline && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-900/60 bg-[#091c13] px-4 py-3">
          <p className="text-xs font-semibold text-slate-300">2-Player Duel Mode</p>
          <div className="flex items-center gap-1 rounded-lg bg-[#06150e] p-1">
            <button
              type="button"
              onClick={() => resetLocal('bots')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                localMode === 'bots' ? 'bg-emerald-500 text-slate-950' : 'text-slate-400 hover:text-white'
              }`}
            >
              vs AI Bot
            </button>
            <button
              type="button"
              onClick={() => resetLocal('pass_and_play')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                localMode === 'pass_and_play' ? 'bg-amber-400 text-slate-950' : 'text-slate-400 hover:text-white'
              }`}
            >
              2P Pass &amp; Play
            </button>
          </div>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,520px)_1fr]">
        {/* 8x8 Match-3 Candy Board */}
        <div className="rounded-2xl border border-emerald-900/60 bg-[#091c13] p-3.5 shadow-xl">
          <div
            className="grid aspect-square w-full touch-none grid-cols-8 gap-1.5 rounded-xl border border-emerald-800/60 bg-[#05120c] p-2"
            onPointerUp={handlePointerUp}
          >
            {activeBoard.map((row, r) =>
              row.map((candyType, c) => {
                const isSelected = selected?.[0] === r && selected?.[1] === c;
                const isFlashing = flashingCells.has(`${r},${c}`);
                return (
                  <button
                    key={`${r}-${c}`}
                    type="button"
                    disabled={!canHumanAct}
                    onClick={() => handleTileClick(r, c)}
                    onPointerDown={(e) => handlePointerDown(r, c, e)}
                    aria-label={`Candy row ${r + 1} col ${c + 1}`}
                    className={`gpu-smooth aspect-square rounded-xl p-0.5 transition-transform duration-150 ${
                      isSelected
                        ? 'scale-110 ring-2 ring-white shadow-[0_0_16px_rgba(255,255,255,0.6)]'
                        : isFlashing
                          ? 'scale-110 opacity-40 ring-2 ring-amber-300'
                          : canHumanAct
                            ? 'hover:scale-105 active:scale-95'
                            : 'opacity-90'
                    }`}
                  >
                    <CandyGemIcon type={candyType} />
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* 2-Player Scoreboard, Turns & Match Rules */}
        <div className="flex flex-col justify-between gap-4 rounded-xl border border-emerald-900/60 bg-[#091c13] p-5">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-white">2-Player Candy Duel</h3>
              <span className="font-mono text-xs text-emerald-400">
                {isOnline ? 'WebSocket Live' : localMode === 'pass_and_play' ? 'Pass & Play' : 'vs Candy Bot'}
              </span>
            </div>

            <p className="text-sm text-slate-300">{viewState.lastEvent}</p>

            {/* Dual Player Cards */}
            <div className="grid grid-cols-2 gap-3">
              {[
                { seat: 0, name: viewState.p1Name, accent: 'border-emerald-400/70 bg-emerald-500/10', labelCls: 'text-emerald-300' },
                { seat: 1, name: viewState.p2Name, accent: 'border-rose-400/70 bg-rose-500/10', labelCls: 'text-rose-300' },
              ].map((p) => {
                const isTurn = viewState.turnSeat === p.seat && viewState.winnerSeat === null;
                return (
                  <div
                    key={p.seat}
                    className={`rounded-xl border p-3.5 transition-colors ${
                      isTurn ? p.accent : 'border-emerald-900/60 bg-[#06150e]'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span className={p.labelCls}>{p.name}</span>
                      {isTurn && <Flame className="h-3.5 w-3.5 text-amber-400" />}
                    </div>
                    <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-white">
                      {viewState.scores[p.seat]}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] text-slate-400">
                      {viewState.turnsLeft[p.seat]} turns left
                    </p>
                  </div>
                );
              })}
            </div>

            {/* Live Score Tug-of-War Bar */}
            <div>
              <div className="flex justify-between font-mono text-[11px] text-slate-400">
                <span>{viewState.p1Name}</span>
                <span>Score Lead</span>
                <span>{viewState.p2Name}</span>
              </div>
              <svg viewBox="0 0 100 4" preserveAspectRatio="none" className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full">
                <rect x={0} y={0} width={100} height={4} fill="rgba(244, 63, 94, 0.55)" />
                <rect x={0} y={0} width={p1Share} height={4} fill="#10b981" />
              </svg>
            </div>

            {/* Rules Tip */}
            <div className="rounded-xl border border-emerald-900/60 bg-[#06150e] p-3.5 text-xs text-slate-300 space-y-1.5">
              <p className="inline-flex items-center gap-1.5 font-semibold text-amber-300">
                <Sparkles className="h-3.5 w-3.5" /> Duel Rules
              </p>
              <p>Swipe or click two adjacent candies to match 3+ of the same color.</p>
              <p>Match 4+ candies or hit a 3x cascade to earn a free Bonus Turn!</p>
            </div>
          </div>

          <div className="border-t border-emerald-900/60 pt-4">
            {viewState.winnerSeat !== null ? (
              <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-center">
                <Trophy className="mx-auto h-7 w-7 text-amber-400" />
                <p className="mt-2 font-display text-base font-bold text-amber-200">
                  {viewState.winnerSeat === 0 ? viewState.p1Name : viewState.p2Name} Won the Candy Duel!
                </p>
                {!isOnline && (
                  <button
                    type="button"
                    onClick={() => resetLocal()}
                    className="gpu-smooth mt-3 inline-flex items-center gap-2 rounded-lg bg-amber-400 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-300"
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Play Again
                  </button>
                )}
              </div>
            ) : (
              !isOnline && (
                <button
                  type="button"
                  onClick={() => resetLocal()}
                  className="gpu-smooth inline-flex w-full items-center justify-center gap-2 rounded-lg border border-emerald-800/60 bg-slate-800 py-2.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Restart 2-Player Duel
                </button>
              )
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
