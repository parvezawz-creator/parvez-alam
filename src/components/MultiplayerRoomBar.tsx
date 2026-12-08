import { useState } from 'react';
import { Copy, Check, Users, Swords, KeyRound, Play, LogOut } from 'lucide-react';
import { usePlatform } from '../context/PlatformContext.tsx';
import type { GameId } from '../shared/types.ts';

interface MultiplayerRoomBarProps {
  gameId: GameId;
  entryFee: number;
  playerCount?: number;
  onPracticeStart: () => void;
}

export function MultiplayerRoomBar({ gameId, entryFee, playerCount = 2, onPracticeStart }: MultiplayerRoomBarProps) {
  const {
    user,
    wallet,
    wsConnected,
    activeRoom,
    sendWs,
    createMultiplayerRoom,
    joinMultiplayerRoomByCode,
    startRoomEarly,
    leaveActiveRoom,
    deductEntryCoins,
    showToast,
    openAuthModal,
  } = usePlatform();
  const [joinCode, setJoinCode] = useState('');
  const [copied, setCopied] = useState(false);
  const [roomStakeMode, setRoomStakeMode] = useState<'auto' | 'free' | 'paid'>('auto');

  const hasEnoughCoins = (wallet?.coinBalance ?? 0) >= entryFee;
  const useFreeRoom = roomStakeMode === 'free' || (roomStakeMode === 'auto' && !hasEnoughCoins);

  const handleMatchmake = async () => {
    if (!user) {
      openAuthModal('google');
      showToast('Sign in to join online matchmaking.', 'error');
      return;
    }
    if (!wsConnected) {
      showToast(
        gameId === 'ludo'
          ? 'Use "Private Room (Room Code)" below — works on all devices!'
          : 'Live matchmaking server is unavailable right now.',
        'info'
      );
      return;
    }
    const ok = await deductEntryCoins(entryFee, gameId, 'game_entry', `Matchmaking entry (${gameId})`);
    if (!ok) return;
    sendWs('room:matchmake', { gameId, maxPlayers: playerCount });
  };

  const handlePrivateCreate = async () => {
    if (!user) {
      openAuthModal('google');
      showToast('Sign in to create a room code.', 'error');
      return;
    }
    await createMultiplayerRoom({
      gameId,
      isPrivate: true,
      maxPlayers: playerCount,
      isFree: useFreeRoom,
    });
  };

  const handleJoinRoom = async () => {
    if (!user) {
      openAuthModal('google');
      showToast('Sign in to join a room code.', 'error');
      return;
    }
    await joinMultiplayerRoomByCode(joinCode, gameId);
  };

  const copyCode = () => {
    if (!activeRoom) return;
    void navigator.clipboard.writeText(activeRoom.roomCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const isThisGameRoom = activeRoom && activeRoom.gameId === gameId;
  const canHostStartEarly =
    Boolean(isThisGameRoom) &&
    activeRoom?.status === 'waiting' &&
    activeRoom?.hostUid === user?.uid &&
    (activeRoom?.players.length ?? 0) >= 2;

  return (
    <div className="mb-5 rounded-xl border border-slate-800/80 bg-[#0d142f] p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleMatchmake}
            className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg bg-sky-500 px-3.5 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-sky-400"
          >
            <Swords className="h-3.5 w-3.5" />
            Online {playerCount}P ({entryFee} Coins)
          </button>

          <button
            type="button"
            onClick={handlePrivateCreate}
            className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg border border-violet-500/40 bg-violet-500/15 px-3.5 py-2 text-xs font-semibold text-violet-200 transition-colors hover:bg-violet-500/25"
          >
            <KeyRound className="h-3.5 w-3.5" />
            Create {playerCount}P Room ({useFreeRoom ? 'Free' : `${entryFee} Coins`})
          </button>

          {entryFee > 0 && (
            <div className="flex items-center rounded-lg border border-slate-700/80 bg-[#070b1e] p-0.5 text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => setRoomStakeMode('free')}
                className={`rounded-md px-2.5 py-1 transition-colors ${
                  useFreeRoom ? 'bg-emerald-500 text-slate-950' : 'text-slate-400 hover:text-white'
                }`}
              >
                Free Room
              </button>
              <button
                type="button"
                onClick={() => setRoomStakeMode('paid')}
                className={`rounded-md px-2.5 py-1 transition-colors ${
                  !useFreeRoom ? 'bg-amber-400 text-slate-950' : 'text-slate-400 hover:text-white'
                }`}
              >
                {entryFee} Coins
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              leaveActiveRoom();
              onPracticeStart();
            }}
            className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg border border-slate-700 bg-slate-800/70 px-3.5 py-2 text-xs font-semibold text-slate-200 transition-colors hover:bg-slate-800"
          >
            Local Practice
          </button>
        </div>

        <div className="flex items-center gap-2">
          <input
            type="text"
            value={joinCode}
            onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void handleJoinRoom();
            }}
            placeholder="Room code"
            maxLength={8}
            className="w-28 rounded-lg border border-slate-700 bg-[#070b1e] px-3 py-2 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={handleJoinRoom}
            className="whitespace-nowrap rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700"
          >
            Join Room
          </button>
        </div>
      </div>

      {isThisGameRoom && activeRoom && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 pt-3 text-xs text-slate-300">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-mono font-semibold text-amber-400">Room: {activeRoom.roomCode}</span>
            <button
              type="button"
              onClick={copyCode}
              className="inline-flex items-center gap-1 text-sky-400 hover:text-sky-300"
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Copied' : 'Copy'}
            </button>
            <span aria-hidden="true">·</span>
            <span>
              Status:{' '}
              {activeRoom.status === 'waiting'
                ? `Waiting (${activeRoom.players.length}/${activeRoom.maxPlayers ?? 2} joined)`
                : activeRoom.status}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono text-amber-300">
              {activeRoom.potCoins > 0 ? `Pot: ${activeRoom.potCoins} Coins` : 'Free Friendly Match'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {canHostStartEarly && (
              <button
                type="button"
                onClick={() => void startRoomEarly(activeRoom.roomCode)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition-colors hover:bg-emerald-400"
              >
                <Play className="h-3 w-3" />
                Start Match Now
              </button>
            )}
            <div className="flex items-center gap-2 text-slate-400">
              <Users className="h-3.5 w-3.5 text-sky-400" />
              <span>{activeRoom.players.map((p) => `${p.displayName}${p.connected ? '' : ' (Offline)'}`).join(' vs ')}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                leaveActiveRoom();
                onPracticeStart();
              }}
              className="inline-flex items-center gap-1 rounded-md border border-slate-700 px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-800"
            >
              <LogOut className="h-3 w-3" />
              Leave
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

