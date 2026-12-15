import { useEffect, useMemo, useState } from 'react';
import { Crown, Flag, RefreshCw, ShieldAlert, Users } from 'lucide-react';
import { GamePlayModeBar, type PlayMode } from '../components/GamePlayModeBar.tsx';
import { MultiplayerRoomBar } from '../components/MultiplayerRoomBar.tsx';
import { usePlatform } from '../context/PlatformContext.tsx';
import { soundFx } from '../lib/sound.ts';
import {
  applyChessMove,
  createInitialChessState,
  getLegalMovesForSquare,
  type ChessColor,
  type ChessPiece,
  type ChessPieceType,
  type ChessState,
} from '../shared/chessEngine.ts';
import { pickChessBotMove } from '../shared/gameBots.ts';

function ChessPieceSvg({ piece }: { piece: ChessPiece }) {
  const isWhite = piece.color === 'w';
  const fill = isWhite ? '#f8fafc' : '#0f172a';
  const stroke = isWhite ? '#0f172a' : '#a7f3d0';
  const detail = isWhite ? '#334155' : '#6ee7b7';

  return (
    <svg viewBox="0 0 45 45" className="h-[82%] w-[82%] drop-shadow-[0_2px_3px_rgba(0,0,0,0.45)]" aria-hidden="true">
      {piece.type === 'p' && (
        <path
          d="M22.5 9c-2.21 0-4 1.79-4 4 0 .89.29 1.71.78 2.38C17.33 16.5 16 18.59 16 21c0 2.03.94 3.84 2.41 5.03-3 1.06-7.41 5.55-7.41 13.47h23c0-7.92-4.41-12.41-7.41-13.47 1.47-1.19 2.41-3 2.41-5.03 0-2.41-1.33-4.5-3.28-5.62.49-.67.78-1.49.78-2.38 0-2.21-1.79-4-4-4z"
          fill={fill}
          stroke={stroke}
          strokeWidth="2.1"
          strokeLinecap="round"
        />
      )}
      {piece.type === 'r' && (
        <g fill={fill} stroke={stroke} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M9 39h27v-3H9v3zM12 36v-4h21v4H12zM11 14V9h4v2h5V9h5v2h5V9h4v5" />
          <path d="M34 14l-3 3H14l-3-3" />
          <path d="M31 17v12.5H14V17" />
          <path d="M31 29.5l1.5 2.5h-20l1.5-2.5" />
          <path d="M11 14h23" fill="none" stroke={detail} strokeWidth="1.4" />
        </g>
      )}
      {piece.type === 'n' && (
        <g fill={fill} stroke={stroke} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21" />
          <path d="M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.042-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4.003 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-.994-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-1.992 2.5-3c1 0 1 3 1 3" />
          <circle cx="15" cy="15.5" r="1.2" fill={detail} stroke="none" />
        </g>
      )}
      {piece.type === 'b' && (
        <g fill={fill} stroke={stroke} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.354.49-2.323.47-3-.5 1.354-1.94 3-2 3-2z" />
          <path d="M15 32c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z" />
          <circle cx="22.5" cy="8" r="2.5" />
          <path d="M17.5 26h10M15 30h15m-7.5-14.5v5M20 18h5" fill="none" stroke={detail} strokeWidth="1.5" />
        </g>
      )}
      {piece.type === 'q' && (
        <g fill={fill} stroke={stroke} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="6" cy="12" r="2.3" />
          <circle cx="14" cy="9" r="2.3" />
          <circle cx="22.5" cy="8" r="2.3" />
          <circle cx="31" cy="9" r="2.3" />
          <circle cx="39" cy="12" r="2.3" />
          <path d="M9 26c8.5-1.5 21-1.5 27 0l2.5-12.5L31 25l-.3-14.1-5.2 13.6-3-14.5-3 14.5-5.2-13.6L14 25 6.5 13.5 9 26z" />
          <path d="M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z" />
        </g>
      )}
      {piece.type === 'k' && (
        <g fill={fill} stroke={stroke} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M22.5 11.63V6M20 8h5" />
          <path d="M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5" />
          <path d="M11.5 37c5.5 3.5 15.5 3.5 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10V37z" />
          <path d="M11.5 30c5.5-3 15.5-3 21 0m-21 3.5c5.5-3 15.5-3 21 0" fill="none" stroke={detail} strokeWidth="1.4" />
        </g>
      )}
    </svg>
  );
}

export function ChessGame({ entryFee }: { entryFee: number }) {
  const { user, activeRoom, pendingInviteRoomCode, sendWs, showToast } = usePlatform();
  const isChessRoom = Boolean(activeRoom && activeRoom.gameId === 'chess');
  const room = isChessRoom ? activeRoom! : null;

  const [mode, setMode] = useState<PlayMode>(() =>
    isChessRoom || pendingInviteRoomCode ? 'online' : 'bot'
  );
  const [localChess, setLocalChess] = useState<ChessState>(() => createInitialChessState());
  const [selected, setSelected] = useState<[number, number] | null>(null);
  const [pendingPromo, setPendingPromo] = useState<{ from: [number, number]; to: [number, number] } | null>(null);
  const [confirmResign, setConfirmResign] = useState(false);

  useEffect(() => {
    if (isChessRoom || pendingInviteRoomCode) {
      setMode('online');
    }
  }, [isChessRoom, pendingInviteRoomCode]);

  const chessState: ChessState = useMemo(() => {
    if (mode === 'online' && room?.gameState && Array.isArray((room.gameState as Partial<ChessState>).board)) {
      return room.gameState as unknown as ChessState;
    }
    return localChess;
  }, [mode, room, localChess]);

  const myPlayer = room?.players.find((p) => p.uid === user?.uid);
  const mySeat = myPlayer?.seat ?? 0;

  const isActive = mode === 'online' ? room?.status === 'active' : chessState.outcome === 'ongoing';
  const controlColor: ChessColor =
    mode === 'bot' ? 'w' : mode === 'offline' ? chessState.turn : mySeat === 0 ? 'w' : 'b';
  const controlSeat = controlColor === 'w' ? 0 : 1;

  const isMyTurn =
    mode === 'online'
      ? Boolean(room?.status === 'active' && chessState.turn === (mySeat === 0 ? 'w' : 'b') && chessState.outcome === 'ongoing')
      : mode === 'bot'
        ? chessState.turn === 'w' && chessState.outcome === 'ongoing'
        : chessState.outcome === 'ongoing';

  // Bot turn scheduler (Zero coins, offline-capable)
  useEffect(() => {
    if (mode !== 'bot' || localChess.outcome !== 'ongoing' || localChess.turn !== 'b') return;
    const timer = setTimeout(() => {
      const botMove = pickChessBotMove(localChess);
      if (!botMove) return;
      const res = applyChessMove(localChess, 1, botMove.from, botMove.to, botMove.promotion);
      if (res.ok && res.state) {
        soundFx.playClick();
        setLocalChess(res.state);
      }
    }, 550);
    return () => clearTimeout(timer);
  }, [mode, localChess]);

  // Keep board rigid (only flips for Black seat in online multiplayer)
  const flipped = mode === 'online' && Boolean(room && mySeat === 1);

  const legalTargets = useMemo(() => {
    if (!selected || !isMyTurn) return [];
    return getLegalMovesForSquare(chessState, selected[0], selected[1]);
  }, [selected, isMyTurn, chessState]);

  const restartLocalMatch = () => {
    setLocalChess(createInitialChessState());
    setSelected(null);
    setPendingPromo(null);
    setConfirmResign(false);
    soundFx.playClick();
  };

  const handleModeChange = (next: PlayMode) => {
    setMode(next);
    setSelected(null);
    setPendingPromo(null);
    setConfirmResign(false);
    if (next !== 'online') {
      setLocalChess(createInitialChessState());
    }
  };

  const submitMove = (from: [number, number], to: [number, number], promotion?: ChessPieceType) => {
    soundFx.playClick();
    if (mode === 'online') {
      if (!room) return;
      sendWs('chess:move', { roomCode: room.roomCode, from, to, promotion });
    } else {
      const res = applyChessMove(localChess, controlSeat, from, to, promotion);
      if (res.ok && res.state) {
        setLocalChess(res.state);
      } else if (res.error) {
        showToast(res.error, 'error');
      }
    }
    setSelected(null);
    setPendingPromo(null);
  };

  const handleSquareClick = (r: number, c: number) => {
    if (mode === 'online' && !room) {
      showToast('Create or join a Room Code to play online Chess.', 'info');
      return;
    }
    if (mode === 'online' && !isActive) {
      showToast('Waiting for your opponent to join the room.', 'info');
      return;
    }
    if (!isMyTurn) {
      showToast(mode === 'bot' ? 'Arena Bot is thinking...' : 'Wait for your opponent to make their move.', 'info');
      return;
    }

    if (selected) {
      const isLegal = legalTargets.some(([lr, lc]) => lr === r && lc === c);
      if (isLegal) {
        const piece = chessState.board[selected[0]][selected[1]];
        if (piece?.type === 'p' && (r === 0 || r === 7)) {
          setPendingPromo({ from: selected, to: [r, c] });
          return;
        }
        submitMove(selected, [r, c]);
        return;
      }
    }

    const clickedPiece = chessState.board[r][c];
    if (clickedPiece && clickedPiece.color === controlColor) {
      setSelected([r, c]);
    } else {
      setSelected(null);
    }
  };

  const rowOrder = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
  const colOrder = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
  const files = 'abcdefgh';

  const seatLabels: [string, string] =
    mode === 'online'
      ? [room?.players[0]?.displayName || 'Waiting...', room?.players[1]?.displayName || 'Waiting...']
      : mode === 'bot'
        ? [user?.displayName || 'You', 'Chess Bot (AI)']
        : ['Player 1', 'Player 2'];

  return (
    <div>
      <GamePlayModeBar
        mode={mode}
        onModeChange={handleModeChange}
        onRestartLocal={restartLocalMatch}
        onlineLabel="2P Online (Room Code)"
        offlineLabel="2P Offline Pass & Play"
      />

      {mode === 'online' && (
        <MultiplayerRoomBar
          gameId="chess"
          entryFee={entryFee}
          playerCount={2}
          stakeOptions={[0, 25, 50, 100, 250, 500]}
          allowPractice={false}
          requireCoins={false}
        />
      )}

      <div className="flex flex-col items-start gap-6 lg:flex-row">
        {/* Rigid non-flexible 8x8 square board */}
        <div className="w-full max-w-[500px] shrink-0 rounded-2xl border border-emerald-900/60 bg-[#091c13] p-3.5 shadow-xl">
          <div className="relative aspect-square w-full overflow-hidden rounded-xl border-2 border-emerald-800/70">
            <div className="grid h-full w-full grid-cols-8 grid-rows-8">
              {rowOrder.map((r) =>
                colOrder.map((c) => {
                  const isDark = (r + c) % 2 === 1;
                  const piece = chessState.board[r][c];
                  const isSelected = selected?.[0] === r && selected?.[1] === c;
                  const isTarget = legalTargets.some(([lr, lc]) => lr === r && lc === c);
                  const isLast =
                    (chessState.lastMove?.from[0] === r && chessState.lastMove?.from[1] === c) ||
                    (chessState.lastMove?.to[0] === r && chessState.lastMove?.to[1] === c);
                  const isKingChecked =
                    piece?.type === 'k' && piece.color === chessState.inCheck;

                  return (
                    <button
                      key={`${r}-${c}`}
                      type="button"
                      onClick={() => handleSquareClick(r, c)}
                      className={`relative flex items-center justify-center transition-colors focus:outline-none ${
                        isKingChecked
                          ? 'bg-rose-600/85'
                          : isSelected
                            ? 'bg-amber-400/80'
                            : isLast
                              ? isDark
                                ? 'bg-emerald-600'
                                : 'bg-emerald-200'
                              : isDark
                                ? 'bg-[#166534]'
                                : 'bg-[#dcfce7]'
                      }`}
                    >
                      {c === colOrder[0] && (
                        <span
                          className={`pointer-events-none absolute top-0.5 left-1 font-mono text-[9px] font-bold ${
                            isDark ? 'text-emerald-200/70' : 'text-emerald-900/70'
                          }`}
                        >
                          {8 - r}
                        </span>
                      )}
                      {r === rowOrder[7] && (
                        <span
                          className={`pointer-events-none absolute right-1 bottom-0.5 font-mono text-[9px] font-bold ${
                            isDark ? 'text-emerald-200/70' : 'text-emerald-900/70'
                          }`}
                        >
                          {files[c]}
                        </span>
                      )}

                      {piece && <ChessPieceSvg piece={piece} />}

                      {isTarget && !piece && (
                        <span className="pointer-events-none h-3.5 w-3.5 rounded-full bg-slate-950/35 ring-2 ring-emerald-400" />
                      )}
                      {isTarget && piece && (
                        <span className="pointer-events-none absolute inset-1 rounded-full border-[3px] border-amber-400" />
                      )}
                    </button>
                  );
                })
              )}
            </div>

            {pendingPromo && (
              <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/75 p-4">
                <div className="rounded-xl border border-emerald-700 bg-[#091c13] p-4 text-center shadow-2xl">
                  <p className="font-display text-sm font-bold text-white">Promote Pawn</p>
                  <div className="mt-3 grid grid-cols-4 gap-2">
                    {(['q', 'r', 'b', 'n'] as ChessPieceType[]).map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => submitMove(pendingPromo.from, pendingPromo.to, t)}
                        className="flex h-14 w-14 items-center justify-center rounded-lg border border-emerald-700 bg-[#05120c] hover:border-amber-400"
                      >
                        <ChessPieceSvg piece={{ type: t, color: controlColor }} />
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Match HUD & Move Ledger */}
        <div className="w-full flex-1 space-y-4">
          <div className="rounded-xl border border-emerald-900/60 bg-[#091c13] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-emerald-400" />
                <span className="font-display text-sm font-bold text-white">
                  {mode === 'online'
                    ? room
                      ? `Room ${room.roomCode}`
                      : 'Online Chess'
                    : mode === 'bot'
                      ? 'Chess vs Bot (Free)'
                      : '2P Offline Chess (Free)'}
                </span>
              </div>
              <span
                className={`rounded-md px-2.5 py-1 font-mono text-xs font-semibold ${
                  chessState.outcome !== 'ongoing'
                    ? 'bg-amber-400/20 text-amber-300'
                    : isMyTurn
                      ? 'bg-emerald-500 text-slate-950'
                      : 'bg-[#05120c] text-slate-300'
                }`}
              >
                {chessState.outcome !== 'ongoing'
                  ? chessState.outcome.toUpperCase()
                  : mode === 'online' && !room
                    ? 'Join or Create Room'
                    : mode === 'online' && room?.status === 'waiting'
                      ? 'Waiting for Opponent'
                      : mode === 'offline'
                        ? `${chessState.turn === 'w' ? 'Player 1 (White)' : 'Player 2 (Black)'} Turn`
                        : isMyTurn
                          ? `Your Turn (${controlColor === 'w' ? 'White' : 'Black'})`
                          : mode === 'bot'
                            ? 'Bot Thinking...'
                            : `Opponent Turn (${chessState.turn === 'w' ? 'White' : 'Black'})`}
              </span>
            </div>

            <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
              {[0, 1].map((seatIdx) => {
                const isTurn = isActive && chessState.turn === (seatIdx === 0 ? 'w' : 'b');
                const captured = seatIdx === 0 ? chessState.capturedByWhite : chessState.capturedByBlack;
                const wonHere =
                  chessState.winnerSeat === seatIdx ||
                  (mode === 'online' && room?.winnerUid && room.players[seatIdx]?.uid === room.winnerUid);
                return (
                  <div
                    key={seatIdx}
                    className={`rounded-lg border p-3 ${
                      isTurn ? 'border-emerald-400 bg-emerald-500/10' : 'border-emerald-900/60 bg-[#05120c]'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-white">
                        {seatLabels[seatIdx]}{' '}
                        <span className="text-slate-400">({seatIdx === 0 ? 'White' : 'Black'})</span>
                      </span>
                      {wonHere && <Crown className="h-3.5 w-3.5 text-amber-300" />}
                    </div>
                    <div className="mt-2 flex min-h-[22px] flex-wrap items-center gap-0.5">
                      {captured.map((cp, i) => (
                        <div key={i} className="h-5 w-5">
                          <ChessPieceSvg piece={cp} />
                        </div>
                      ))}
                      {captured.length === 0 && (
                        <span className="text-[11px] text-slate-500">No captures yet</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {chessState.inCheck && chessState.outcome === 'ongoing' && (
              <div className="mt-3 flex items-center gap-2 rounded-lg border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-xs font-semibold text-rose-200">
                <ShieldAlert className="h-4 w-4 text-rose-400" />
                {chessState.inCheck === 'w' ? 'White King is in Check!' : 'Black King is in Check!'}
              </div>
            )}

            <p className="mt-3 text-xs text-slate-300">{chessState.lastEvent}</p>

            {isActive && chessState.outcome === 'ongoing' && (
              <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-emerald-900/60 pt-3">
                {!confirmResign ? (
                  <button
                    type="button"
                    onClick={() => setConfirmResign(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/20"
                  >
                    <Flag className="h-3.5 w-3.5" /> Resign Match
                  </button>
                ) : (
                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-rose-200">Confirm resign?</span>
                    <button
                      type="button"
                      onClick={() => {
                        if (mode === 'online' && room) {
                          sendWs('chess:resign', { roomCode: room.roomCode });
                        } else {
                          const loserSeat = mode === 'bot' ? 0 : chessState.turn === 'w' ? 0 : 1;
                          const winnerSeat = loserSeat === 0 ? 1 : 0;
                          setLocalChess((prev) => ({
                            ...prev,
                            outcome: 'resigned',
                            winnerSeat,
                            resignedSeat: loserSeat,
                            lastEvent: `${seatLabels[loserSeat]} resigned. ${seatLabels[winnerSeat]} wins!`,
                          }));
                        }
                        setConfirmResign(false);
                      }}
                      className="rounded-md bg-rose-500 px-3 py-1 font-semibold text-white"
                    >
                      Yes, Resign
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmResign(false)}
                      className="rounded-md border border-emerald-800/60 px-2.5 py-1 text-slate-300"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            )}

            {mode !== 'online' && chessState.outcome !== 'ongoing' && (
              <div className="mt-3 border-t border-emerald-900/60 pt-3">
                <button
                  type="button"
                  onClick={restartLocalMatch}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400"
                >
                  <RefreshCw className="h-3.5 w-3.5" /> Play Again
                </button>
              </div>
            )}
          </div>

          <div className="rounded-xl border border-emerald-900/60 bg-[#091c13] p-4">
            <h3 className="font-display text-sm font-bold text-white">Move History</h3>
            {chessState.moveHistory.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500">Moves will appear here once the match starts.</p>
            ) : (
              <div className="mt-2.5 grid max-h-56 grid-cols-2 gap-1.5 overflow-y-auto pr-1 font-mono text-xs">
                {chessState.moveHistory.map((m, idx) => (
                  <div
                    key={idx}
                    className="rounded border border-emerald-900/60 bg-[#05120c] px-2.5 py-1 text-slate-200"
                  >
                    <span className="mr-1.5 text-slate-500">
                      {Math.floor(idx / 2) + 1}.{idx % 2 === 0 ? '' : '..'}
                    </span>
                    {m.notation}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
