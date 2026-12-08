import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Clock, Crown, RotateCcw } from 'lucide-react';
import { MultiplayerRoomBar } from '../components/MultiplayerRoomBar.tsx';
import { usePlatform } from '../context/PlatformContext.tsx';
import { useSmoothCountdownBar } from '../lib/frameLoop.ts';
import { soundFx } from '../lib/sound.ts';
import type { SignedReceipt } from '../shared/types.ts';
import {
  createInitialChessState,
  getLegalMovesForSquare,
  makeChessMove,
  pickBotChessMove,
  pieceGlyph,
  type ChessState,
} from './chessEngine.ts';

const TEN_MINUTES_SEC = 600;

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function ChessGame({ entryFee }: { entryFee: number }) {
  const { user, activeRoom, sendWs, apiFetch, applyServerReceipt } = usePlatform();
  const isOnline = Boolean(activeRoom && activeRoom.gameId === 'chess');

  const [localChess, setLocalChess] = useState<ChessState>(createInitialChessState);
  const [selected, setSelected] = useState<[number, number] | null>(null);
  const [lastMove, setLastMove] = useState<{ from: [number, number]; to: [number, number] } | null>(null);
  const [clocks, setClocks] = useState<{ w: number; b: number }>({
    w: TEN_MINUTES_SEC,
    b: TEN_MINUTES_SEC,
  });
  const [timeoutWinner, setTimeoutWinner] = useState<'w' | 'b' | null>(null);
  const timeoutSettledRef = useRef(false);
  const blackBarRef = useRef<HTMLDivElement | null>(null);
  const whiteBarRef = useRef<HTMLDivElement | null>(null);

  const chess: ChessState = useMemo(() => {
    if (isOnline && activeRoom?.gameState?.board) {
      return activeRoom.gameState as unknown as ChessState;
    }
    return localChess;
  }, [isOnline, activeRoom, localChess]);

  const myColor = useMemo(() => {
    if (!isOnline || !activeRoom) return 'w';
    const seat = activeRoom.players.find((p) => p.uid === user?.uid)?.seat ?? 0;
    return seat === 0 ? 'w' : 'b';
  }, [isOnline, activeRoom, user?.uid]);

  const legalTargets = useMemo(() => {
    if (!selected) return [];
    return getLegalMovesForSquare(chess, selected[0], selected[1]);
  }, [chess, selected]);

  useEffect(() => {
    if (!isOnline || !activeRoom?.gameState) return;
    const gs = activeRoom.gameState as {
      whiteTime?: number;
      blackTime?: number;
      timeoutWinner?: 'w' | 'b' | null;
    };
    if (typeof gs.whiteTime === 'number' && typeof gs.blackTime === 'number') {
      setClocks({ w: gs.whiteTime, b: gs.blackTime });
    }
    if (gs.timeoutWinner === 'w' || gs.timeoutWinner === 'b') {
      setTimeoutWinner(gs.timeoutWinner);
    }
  }, [isOnline, activeRoom]);

  const resetPractice = useCallback(() => {
    setLocalChess(createInitialChessState());
    setSelected(null);
    setLastMove(null);
    setClocks({ w: TEN_MINUTES_SEC, b: TEN_MINUTES_SEC });
    setTimeoutWinner(null);
    timeoutSettledRef.current = false;
  }, []);

  const matchFinished = Boolean(chess.winner || timeoutWinner);

  useSmoothCountdownBar(
    blackBarRef,
    clocks.b,
    TEN_MINUTES_SEC,
    !matchFinished && chess.history.length > 0 && chess.turn === 'b',
    chess.history.length
  );
  useSmoothCountdownBar(
    whiteBarRef,
    clocks.w,
    TEN_MINUTES_SEC,
    !matchFinished && chess.history.length > 0 && chess.turn === 'w',
    chess.history.length
  );

  // 10-minute (600s) active turn clock countdown
  useEffect(() => {
    if (matchFinished || chess.history.length === 0) return;

    const activeColor = chess.turn;
    const interval = setInterval(() => {
      setClocks((prev) => {
        const nextVal = Math.max(0, prev[activeColor] - 1);
        const updated = { ...prev, [activeColor]: nextVal };
        if (nextVal === 0 && !timeoutSettledRef.current) {
          timeoutSettledRef.current = true;
          const winnerColor: 'w' | 'b' = activeColor === 'w' ? 'b' : 'w';
          setTimeoutWinner(winnerColor);

          if (winnerColor === myColor) soundFx.playWin();
          else soundFx.playLose();

          if (isOnline && activeRoom) {
            if (myColor === winnerColor) {
              const winnerUid = activeRoom.players[winnerColor === 'w' ? 0 : 1]?.uid;
              sendWs('room:sync_state', {
                roomCode: activeRoom.roomCode,
                nextTurnSeat: winnerColor === 'w' ? 0 : 1,
                gameState: {
                  ...chess,
                  whiteTime: updated.w,
                  blackTime: updated.b,
                  timeoutWinner: winnerColor,
                },
                winnerUid,
              });
            }
          } else if (user) {
            void apiFetch<{ receipt: SignedReceipt }>('/api/match/settle', {
              method: 'POST',
              body: JSON.stringify({
                gameId: 'chess',
                won: winnerColor === 'w',
                entryFee: 0,
                summary:
                  winnerColor === 'w'
                    ? 'Won Grandmaster Chess on 10:00 clock timeout'
                    : 'White ran out of 10:00 clock time',
              }),
            })
              .then((res) => applyServerReceipt(res.receipt, 'practice', 'PRACTICE'))
              .catch(() => {});
          }
        }
        return updated;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [
    matchFinished,
    chess,
    myColor,
    isOnline,
    activeRoom,
    user,
    sendWs,
    apiFetch,
    applyServerReceipt,
  ]);

  // Ultra-responsive Bot response in practice mode (110ms)
  useEffect(() => {
    if (isOnline || matchFinished || chess.turn !== 'b') return;
    const timer = setTimeout(() => {
      const move = pickBotChessMove(chess);
      if (!move) return;
      const next = makeChessMove(chess, move.from, move.to);
      soundFx.playMove();
      setLastMove({ from: move.from, to: move.to });
      setLocalChess(next);
      if (next.winner && user) {
        void apiFetch<{ receipt: SignedReceipt }>('/api/match/settle', {
          method: 'POST',
          body: JSON.stringify({
            gameId: 'chess',
            won: next.winner === 'w',
            entryFee: 0,
            summary: next.winner === 'w' ? 'Checkmate Victory in Chess' : 'Chess Practice Completed',
          }),
        })
          .then((res) => applyServerReceipt(res.receipt, 'practice', 'PRACTICE'))
          .catch(() => {});
      }
    }, 110);
    return () => clearTimeout(timer);
  }, [isOnline, matchFinished, chess, user, apiFetch, applyServerReceipt]);

  const handleSquareClick = (r: number, c: number) => {
    if (matchFinished) return;
    if (chess.turn !== myColor) return;

    const isTarget = legalTargets.some(([tr, tc]) => tr === r && tc === c);
    if (selected && isTarget) {
      const next = makeChessMove(chess, selected, [r, c]);
      soundFx.playMove();
      setLastMove({ from: selected, to: [r, c] });
      setSelected(null);

      if (isOnline && activeRoom) {
        const winnerUid =
          next.winner && next.winner !== 'draw'
            ? activeRoom.players[next.winner === 'w' ? 0 : 1]?.uid
            : undefined;
        sendWs('room:sync_state', {
          roomCode: activeRoom.roomCode,
          nextTurnSeat: next.turn === 'w' ? 0 : 1,
          gameState: {
            ...next,
            whiteTime: clocks.w,
            blackTime: clocks.b,
            timeoutWinner: null,
          },
          winnerUid,
        });
      } else {
        setLocalChess(next);
        if (next.winner === 'w' && user) {
          void apiFetch<{ receipt: SignedReceipt }>('/api/match/settle', {
            method: 'POST',
            body: JSON.stringify({
              gameId: 'chess',
              won: true,
              entryFee: 0,
              summary: `Checkmate in ${next.history.length} moves`,
            }),
          })
            .then((res) => applyServerReceipt(res.receipt, 'practice', 'PRACTICE'))
            .catch(() => {});
        }
      }
      return;
    }

    const clicked = chess.board[r][c];
    if (clicked && clicked.color === myColor) {
      setSelected([r, c]);
    } else {
      setSelected(null);
    }
  };

  const finalWinner = chess.winner || timeoutWinner;
  const whiteUrgent = clocks.w <= 60 && clocks.w > 0;
  const blackUrgent = clocks.b <= 60 && clocks.b > 0;

  return (
    <div>
      <MultiplayerRoomBar gameId="chess" entryFee={entryFee} onPracticeStart={resetPractice} />

      <div className="grid gap-6 lg:grid-cols-[508px_1fr]">
        <div className="space-y-2.5 overflow-x-auto rounded-xl border border-slate-800 bg-[#0b1128] p-3">
          {/* Top Player 10:00 Clock (Black) with 120Hz drain bar */}
          <div
            className={`overflow-hidden rounded-lg border text-xs ${
              !matchFinished && chess.turn === 'b'
                ? blackUrgent
                  ? 'border-rose-500/70 bg-rose-500/15 text-rose-200'
                  : 'border-sky-400/70 bg-sky-500/10 text-white'
                : 'border-slate-800 bg-[#070b1e] text-slate-400'
            }`}
          >
            <div className="flex items-center justify-between px-3.5 py-2">
              <div className="flex items-center gap-2 font-semibold">
                <span className="inline-block h-2.5 w-2.5 rounded-full bg-amber-300" />
                <span>{isOnline ? activeRoom?.players[1]?.displayName || 'Black Player' : 'Arena Bot (Black)'}</span>
                {!matchFinished && chess.turn === 'b' && (
                  <span className="font-mono text-[11px] text-sky-400">· ACTIVE</span>
                )}
              </div>
              <div className="flex items-center gap-1.5 font-mono text-base font-bold tabular-nums">
                {blackUrgent ? <AlertTriangle className="h-3.5 w-3.5 text-rose-400" /> : <Clock className="h-3.5 w-3.5 text-amber-300" />}
                <span className={blackUrgent ? 'text-rose-300' : 'text-amber-300'}>{formatClock(clocks.b)}</span>
              </div>
            </div>
            <div className="h-1 w-full bg-slate-900">
              <div ref={blackBarRef} className={`gpu-bar h-full w-full ${blackUrgent ? 'bg-rose-500' : 'bg-amber-300'}`} />
            </div>
          </div>

          <div className="mx-auto h-[312px] w-[312px] shrink-0 sm:h-[432px] sm:w-[432px] lg:h-[480px] lg:w-[480px]">
            <div className="grid h-full w-full grid-cols-8 grid-rows-8 overflow-hidden rounded-lg border-2 border-slate-700 select-none">
              {chess.board.map((row, r) =>
                row.map((piece, c) => {
                  const isDark = (r + c) % 2 === 1;
                  const isSel = selected?.[0] === r && selected?.[1] === c;
                  const isLast =
                    lastMove &&
                    ((lastMove.from[0] === r && lastMove.from[1] === c) ||
                      (lastMove.to[0] === r && lastMove.to[1] === c));
                  const isLegal = legalTargets.some(([tr, tc]) => tr === r && tc === c);

                  return (
                    <button
                      key={`${r}-${c}`}
                      type="button"
                      onClick={() => handleSquareClick(r, c)}
                      className={`relative flex h-full w-full items-center justify-center overflow-hidden p-0 text-2xl leading-none transition-colors duration-150 sm:text-[32px] lg:text-[36px] ${
                        isSel
                          ? 'bg-sky-500/45 ring-2 ring-inset ring-sky-300'
                          : isLast
                            ? isDark
                              ? 'bg-amber-500/25'
                              : 'bg-amber-400/25'
                            : isDark
                              ? 'bg-[#172144] hover:bg-[#1f2c59]'
                              : 'bg-[#2a3868] hover:bg-[#32437a]'
                      }`}
                    >
                      {isLegal && (
                        <span
                          className={`pointer-events-none absolute rounded-full ${
                            piece ? 'h-8 w-8 border-2 border-amber-400 sm:h-10 sm:w-10' : 'h-3 w-3 bg-sky-400/80'
                          }`}
                        />
                      )}
                      {piece && (
                        <span
                          className={`pointer-events-none select-none leading-none ${
                            piece.color === 'w'
                              ? 'text-slate-50 drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]'
                              : 'text-amber-300 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]'
                          }`}
                        >
                          {pieceGlyph(piece)}
                        </span>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Bottom Player 10:00 Clock (White) with 120Hz drain bar */}
          <div
            className={`overflow-hidden rounded-lg border text-xs ${
              !matchFinished && chess.turn === 'w'
                ? whiteUrgent
                  ? 'border-rose-500/70 bg-rose-500/15 text-rose-200'
                  : 'border-sky-400/70 bg-sky-500/10 text-white'
                : 'border-slate-800 bg-[#070b1e] text-slate-400'
            }`}
          >
            <div className="flex items-center justify-between px-3.5 py-2">
              <div className="flex items-center gap-2 font-semibold">
                <span className="inline-block h-2.5 w-2.5 rounded-full bg-slate-100" />
                <span>{isOnline ? activeRoom?.players[0]?.displayName || 'White Player' : 'You (White)'}</span>
                {!matchFinished && chess.turn === 'w' && (
                  <span className="font-mono text-[11px] text-sky-400">· ACTIVE</span>
                )}
              </div>
              <div className="flex items-center gap-1.5 font-mono text-base font-bold tabular-nums">
                {whiteUrgent ? <AlertTriangle className="h-3.5 w-3.5 text-rose-400" /> : <Clock className="h-3.5 w-3.5 text-sky-400" />}
                <span className={whiteUrgent ? 'text-rose-300' : 'text-white'}>{formatClock(clocks.w)}</span>
              </div>
            </div>
            <div className="h-1 w-full bg-slate-900">
              <div ref={whiteBarRef} className={`gpu-bar h-full w-full ${whiteUrgent ? 'bg-rose-500' : 'bg-sky-400'}`} />
            </div>
          </div>
        </div>

        <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-800 bg-[#0d142f] p-5">
          <div>
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-white">Grandmaster Chess · 10 Min Rapid</h3>
              <span className="font-mono text-xs text-sky-400">
                {chess.turn === 'w' ? 'White Turn' : 'Black Turn'}
                {chess.inCheck ? ' · CHECK' : ''}
              </span>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-3">
              <div className="rounded-lg border border-slate-800 bg-[#080d22] p-3">
                <p className="text-[11px] text-slate-400">White Clock</p>
                <p className={`mt-1 font-mono text-xl font-bold tabular-nums ${whiteUrgent ? 'text-rose-400' : 'text-white'}`}>
                  {formatClock(clocks.w)}
                </p>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#080d22] p-3">
                <p className="text-[11px] text-slate-400">Black Clock</p>
                <p className={`mt-1 font-mono text-xl font-bold tabular-nums ${blackUrgent ? 'text-rose-400' : 'text-amber-300'}`}>
                  {formatClock(clocks.b)}
                </p>
              </div>
            </div>

            {finalWinner && (
              <div className="mt-3 flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-2 text-xs font-semibold text-amber-200">
                <Crown className="h-4 w-4 text-amber-400" />
                {finalWinner === 'draw'
                  ? 'Stalemate Draw'
                  : timeoutWinner
                    ? `${timeoutWinner === 'w' ? 'White' : 'Black'} Wins on 10:00 Time Out!`
                    : `${finalWinner === 'w' ? 'White' : 'Black'} Wins by Checkmate!`}
              </div>
            )}

            <div className="mt-4">
              <p className="text-xs font-medium text-slate-400">Captured Pieces</p>
              <div className="mt-1 flex min-h-7 flex-wrap gap-1 text-lg">
                {chess.captured.w.map((p, i) => (
                  <span key={`cw-${i}`} className="text-amber-300">
                    {pieceGlyph(p)}
                  </span>
                ))}
                {chess.captured.b.map((p, i) => (
                  <span key={`cb-${i}`} className="text-slate-100">
                    {pieceGlyph(p)}
                  </span>
                ))}
              </div>
            </div>

            <div className="mt-4">
              <p className="text-xs font-medium text-slate-400">Algebraic Move History</p>
              <div className="mt-2 grid max-h-56 grid-cols-2 gap-1.5 overflow-y-auto rounded-lg border border-slate-800 bg-[#070b1e] p-3 font-mono text-xs text-slate-300">
                {chess.history.length === 0 ? (
                  <span className="col-span-2 text-slate-500">Make the opening move to start the 10:00 clock.</span>
                ) : (
                  chess.history.map((mv, idx) => (
                    <div key={idx} className="truncate">
                      <span className="text-slate-500">{Math.floor(idx / 2) + 1}{idx % 2 === 0 ? '.' : '...'}</span> {mv}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {!isOnline && (
            <button
              type="button"
              onClick={resetPractice}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-800 px-4 py-2.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
            >
              <RotateCcw className="h-3.5 w-3.5" /> New 10:00 Rapid Board
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
