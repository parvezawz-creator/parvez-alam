import { useMemo, useState } from 'react';
import { Crown, Dices, Star, Users } from 'lucide-react';
import { MultiplayerRoomBar } from '../components/MultiplayerRoomBar.tsx';
import { usePlatform } from '../context/PlatformContext.tsx';
import { soundFx } from '../lib/sound.ts';
import {
  createInitialLudoState,
  getTokenBoardCoord,
  LUDO_OUTER_TRACK,
  LUDO_SAFE_GLOBAL_INDICES,
  type LudoColor,
  type LudoState,
} from '../shared/ludoEngine.ts';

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

function DiceFace({ value, rolling }: { value: number; rolling: boolean }) {
  const pipMap: Record<number, number[]> = {
    1: [4],
    2: [0, 8],
    3: [0, 4, 8],
    4: [0, 2, 6, 8],
    5: [0, 2, 4, 6, 8],
    6: [0, 2, 3, 5, 6, 8],
  };
  const pips = pipMap[value] || pipMap[1];
  return (
    <div
      className={`grid h-14 w-14 grid-cols-3 grid-rows-3 gap-1 rounded-xl border-2 border-emerald-300/70 bg-white p-2 shadow-lg transition-transform duration-150 ${
        rolling ? 'scale-110 rotate-12' : ''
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

export function LudoGame({ entryFee }: { entryFee: number }) {
  const { user, activeRoom, sendWs, showToast } = usePlatform();
  const [rollingAnim, setRollingAnim] = useState(false);

  const isLudoRoom = Boolean(activeRoom && activeRoom.gameId === 'ludo');
  const room = isLudoRoom ? activeRoom! : null;

  const ludo: LudoState = useMemo(() => {
    if (room?.gameState && (room.gameState as Partial<LudoState>).tokens) {
      return room.gameState as unknown as LudoState;
    }
    return createInitialLudoState(2);
  }, [room]);

  const myPlayer = room?.players.find((p) => p.uid === user?.uid);
  const mySeat = myPlayer?.seat ?? -1;
  const myColor: LudoColor | null = mySeat >= 0 ? ludo.playerColors[mySeat] ?? null : null;
  const isActive = room?.status === 'active';
  const isMyTurn = isActive && mySeat === ludo.turnSeat && ludo.phase !== 'finished';

  const handleRoll = () => {
    if (!room || !isMyTurn || ludo.phase !== 'await_roll') return;
    soundFx.playClick();
    setRollingAnim(true);
    setTimeout(() => setRollingAnim(false), 260);
    sendWs('ludo:roll', { roomCode: room.roomCode });
  };

  const handleMoveToken = (color: LudoColor, tokenIdx: number) => {
    if (!room) {
      showToast('Create or join a Ludo room code to play.', 'info');
      return;
    }
    if (!isMyTurn || color !== myColor || ludo.phase !== 'await_move') return;
    if (!ludo.movableTokens.includes(tokenIdx)) return;
    soundFx.playCoin();
    sendWs('ludo:move', { roomCode: room.roomCode, tokenIndex: tokenIdx });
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
          movable: isMyTurn && ludo.phase === 'await_move' && color === myColor && ludo.movableTokens.includes(i),
        });
      }
    }
    return items;
  }, [ludo, isMyTurn, myColor]);

  // Build 15x15 static cell background styling
  const renderCellBg = (r: number, c: number) => {
    // Corner yards
    if (r < 6 && c < 6) return 'bg-rose-500/20 border-rose-500/30';
    if (r < 6 && c > 8) return 'bg-emerald-500/20 border-emerald-500/30';
    if (r > 8 && c > 8) return 'bg-amber-400/20 border-amber-400/30';
    if (r > 8 && c < 6) return 'bg-sky-500/20 border-sky-500/30';
    // Center 3x3 home
    if (r >= 6 && r <= 8 && c >= 6 && c <= 8) return 'bg-[#091c13] border-emerald-700/60';
    // Home stretch columns
    if (r === 7 && c >= 1 && c <= 5) return 'bg-rose-500/65 border-rose-300/40';
    if (c === 7 && r >= 1 && r <= 5) return 'bg-emerald-500/65 border-emerald-300/40';
    if (r === 7 && c >= 9 && c <= 13) return 'bg-amber-400/75 border-amber-200/50';
    if (c === 7 && r >= 9 && r <= 13) return 'bg-sky-500/65 border-sky-300/40';
    // Colored start squares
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

  return (
    <div>
      <MultiplayerRoomBar
        gameId="ludo"
        entryFee={entryFee}
        playerCount={2}
        playerCountOptions={[2, 3, 4]}
        stakeOptions={[25, 50, 100, 250, 500]}
        allowPractice={false}
        requireCoins={true}
      />

      {!room && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-800/60 bg-[#091c13] px-4 py-3 text-xs text-slate-300">
          <span>
            <strong className="text-emerald-300">Real 2P–4P User Ludo:</strong> Choose 2P, 3P, or 4P coin room, create a room code, and share it with friends. Zero bots!
          </span>
          <span className="font-mono text-amber-300">90% Pot Winner</span>
        </div>
      )}

      <div className="flex flex-col items-start gap-6 lg:flex-row">
        {/* 15x15 Ludo Board */}
        <div className="w-full max-w-[540px] shrink-0 rounded-2xl border border-emerald-900/60 bg-[#091c13] p-3.5 shadow-xl">
          <div className="relative aspect-square w-full overflow-hidden rounded-xl border-2 border-emerald-800/80 bg-[#04110b]">
            <div className="grid h-full w-full grid-cols-[repeat(15,minmax(0,1fr))] grid-rows-[repeat(15,minmax(0,1fr))]">
              {Array.from({ length: 15 }, (_, r) =>
                Array.from({ length: 15 }, (_, c) => {
                  const star = isStarCell(r, c);
                  return (
                    <div
                      key={`${r}-${c}`}
                      className={`relative flex items-center justify-center border-[0.5px] ${renderCellBg(r, c)}`}
                    >
                      {star && (
                        <Star className="h-3.5 w-3.5 text-slate-700/75" />
                      )}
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
              <circle cx="50" cy="50" r="14" fill="#04110b" stroke="#a7f3d0" strokeWidth="2" />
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
          </div>
        </div>

        {/* Dice, Turn Control & Player Standings */}
        <div className="w-full flex-1 space-y-4">
          <div className="rounded-xl border border-emerald-900/60 bg-[#091c13] p-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <DiceFace value={ludo.diceValue ?? 6} rolling={rollingAnim} />
                <div>
                  <p className="font-mono text-xs text-emerald-400">
                    {room ? `Room ${room.roomCode} · ${room.potCoins} Coins Pot` : 'Create or Join Room'}
                  </p>
                  <p className="mt-1 font-display text-base font-bold text-white">
                    {ludo.phase === 'finished' && ludo.winnerSeat !== null
                      ? `${room?.players[ludo.winnerSeat]?.displayName || 'Winner'} Wins!`
                      : isMyTurn
                        ? ludo.phase === 'await_roll'
                          ? 'Your Turn — Roll Dice!'
                          : `Rolled ${ludo.diceValue} — Pick a Token`
                        : room?.status === 'waiting'
                          ? `Waiting for players (${room.players.length}/${room.maxPlayers ?? 2})`
                          : `${room?.players[ludo.turnSeat]?.displayName || ludo.playerColors[ludo.turnSeat]?.toUpperCase()}'s Turn`}
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={!isMyTurn || ludo.phase !== 'await_roll'}
                onClick={handleRoll}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-3 text-sm font-bold text-slate-950 transition-colors hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Dices className="h-4 w-4" />
                {ludo.phase === 'await_move' && isMyTurn ? `Select Token (${ludo.diceValue})` : 'Roll Dice'}
              </button>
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
                const p = room?.players[idx];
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
                        {p ? p.displayName : `Seat ${idx + 1} (${st.label})`}
                        {p?.uid === user?.uid ? ' (You)' : ''}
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
