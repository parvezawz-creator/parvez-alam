import { useEffect, useState } from 'react';
import { Copy, Check, Users, Swords, KeyRound, Play, LogOut, Share2, Link2, RefreshCw } from 'lucide-react';
import { usePlatform } from '../context/PlatformContext.tsx';
import type { GameId } from '../shared/types.ts';

interface OpenRoomSummary {
  roomCode: string;
  gameId: GameId;
  hostName: string;
  entryFee: number;
  potCoins: number;
  playerCount: number;
  maxPlayers: number;
}

interface MultiplayerRoomBarProps {
  gameId: GameId;
  entryFee: number;
  playerCount?: number;
  playerCountOptions?: number[];
  stakeOptions?: number[];
  allowPractice?: boolean;
  requireCoins?: boolean;
  onPracticeStart?: () => void;
}

export function MultiplayerRoomBar({
  gameId,
  entryFee,
  playerCount = 2,
  playerCountOptions,
  stakeOptions,
  allowPractice = true,
  requireCoins = false,
  onPracticeStart,
}: MultiplayerRoomBarProps) {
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
    pendingInviteRoomCode,
    clearPendingInviteRoomCode,
    showToast,
    openAuthModal,
  } = usePlatform();

  const [joinCode, setJoinCode] = useState('');
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);
  const [roomStakeMode, setRoomStakeMode] = useState<'auto' | 'free' | 'paid'>(requireCoins ? 'paid' : 'auto');
  const [selectedStake, setSelectedStake] = useState<number>(entryFee > 0 ? entryFee : stakeOptions?.[0] ?? 50);
  const [selectedPlayerCount, setSelectedPlayerCount] = useState<number>(playerCount);
  const [openRooms, setOpenRooms] = useState<OpenRoomSummary[]>([]);
  const [loadingOpen, setLoadingOpen] = useState(false);

  useEffect(() => {
    if (pendingInviteRoomCode) {
      setJoinCode(pendingInviteRoomCode);
    }
  }, [pendingInviteRoomCode]);

  const effectiveEntryFee = stakeOptions && stakeOptions.length > 0 ? selectedStake : entryFee;
  const hasEnoughCoins = (wallet?.coinBalance ?? 0) >= effectiveEntryFee;
  const useFreeRoom = !requireCoins && (roomStakeMode === 'free' || (roomStakeMode === 'auto' && !hasEnoughCoins));
  const isThisGameRoom = Boolean(activeRoom && activeRoom.gameId === gameId);

  const fetchOpenRooms = async () => {
    setLoadingOpen(true);
    try {
      const resp = await fetch(`/api/rooms/open/${encodeURIComponent(gameId)}`, { cache: 'no-store' });
      if (resp.ok) {
        const data = (await resp.json()) as { rooms?: OpenRoomSummary[] };
        setOpenRooms(data.rooms || []);
      }
    } catch {
      // ignore offline error
    } finally {
      setLoadingOpen(false);
    }
  };

  useEffect(() => {
    if (isThisGameRoom) return;
    void fetchOpenRooms();
    const timer = setInterval(() => {
      void fetchOpenRooms();
    }, 4500);
    return () => clearInterval(timer);
  }, [gameId, isThisGameRoom]);

  const handleMatchmake = async () => {
    if (!user) {
      openAuthModal('phone');
      showToast('Sign in to play online with Coins.', 'error');
      return;
    }
    if (!wsConnected) {
      showToast('Live multiplayer server is connecting. Please wait a second.', 'info');
      return;
    }
    const ok = await deductEntryCoins(
      effectiveEntryFee,
      gameId,
      'game_entry',
      `Matchmaking entry (${gameId})`
    );
    if (!ok) return;
    sendWs('room:matchmake', {
      gameId,
      maxPlayers: selectedPlayerCount,
      entryFee: effectiveEntryFee,
    });
  };

  const handlePrivateCreate = async () => {
    if (!user) {
      openAuthModal('phone');
      showToast('Sign in to create a room code.', 'error');
      return;
    }
    await createMultiplayerRoom({
      gameId,
      isPrivate: true,
      maxPlayers: selectedPlayerCount,
      isFree: useFreeRoom,
      entryFee: useFreeRoom ? 0 : effectiveEntryFee,
    });
  };

  const handleJoinRoom = async (codeOverride?: string) => {
    if (!user) {
      openAuthModal('phone');
      showToast('Sign in to join this room.', 'error');
      return;
    }
    const target = (codeOverride ?? joinCode).trim().toUpperCase();
    await joinMultiplayerRoomByCode(target, gameId);
    if (pendingInviteRoomCode) clearPendingInviteRoomCode();
  };

  const getInviteUrl = (code: string) => {
    if (typeof window === 'undefined') return code;
    const url = new URL(window.location.href);
    url.searchParams.set('game', gameId);
    url.searchParams.set('room', code);
    return url.toString();
  };

  const copyCode = () => {
    if (!activeRoom) return;
    void navigator.clipboard.writeText(activeRoom.roomCode);
    setCopied('code');
    showToast(`Room code ${activeRoom.roomCode} copied!`, 'success');
    setTimeout(() => setCopied(null), 1800);
  };

  const copyInviteLink = () => {
    if (!activeRoom) return;
    const link = getInviteUrl(activeRoom.roomCode);
    void navigator.clipboard.writeText(link);
    setCopied('link');
    showToast('Invite link copied! Send it to your friend.', 'success');
    setTimeout(() => setCopied(null), 1800);
  };

  const shareInvite = async () => {
    if (!activeRoom) return;
    const link = getInviteUrl(activeRoom.roomCode);
    const text = `Join my DHOOM match! Game: ${gameId.toUpperCase()} | Room Code: ${activeRoom.roomCode} | Entry: ${activeRoom.entryFee} Coins\n${link}`;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `DHOOM ${gameId.toUpperCase()} Invite`,
          text,
          url: link,
        });
        return;
      } catch {
        // user cancelled share or fallback to clipboard
      }
    }
    void navigator.clipboard.writeText(text);
    showToast('Room code & invite message copied for WhatsApp/Telegram!', 'success');
  };

  const canHostStartEarly =
    isThisGameRoom &&
    activeRoom?.status === 'waiting' &&
    activeRoom?.hostUid === user?.uid &&
    (activeRoom?.players.length ?? 0) >= 2;

  return (
    <div className="mb-5 space-y-3 rounded-xl border border-emerald-900/60 bg-[#091c13] p-4">
      {(stakeOptions?.length || playerCountOptions?.length) && !isThisGameRoom && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-emerald-900/60 pb-3 text-xs">
          {stakeOptions && stakeOptions.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 font-medium text-slate-400">Stake:</span>
              {stakeOptions.map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => setSelectedStake(amt)}
                  className={`rounded-md px-2.5 py-1 font-mono text-[11px] font-semibold transition-colors ${
                    selectedStake === amt
                      ? 'bg-amber-400 text-slate-950'
                      : 'border border-emerald-800/60 bg-[#05120c] text-slate-300 hover:border-amber-400/50'
                  }`}
                >
                  {amt} Coins
                </button>
              ))}
            </div>
          )}

          {playerCountOptions && playerCountOptions.length > 0 && (
            <div className="flex items-center gap-1.5">
              <span className="mr-1 font-medium text-slate-400">Players:</span>
              {playerCountOptions.map((cnt) => (
                <button
                  key={cnt}
                  type="button"
                  onClick={() => setSelectedPlayerCount(cnt)}
                  className={`rounded-md px-2.5 py-1 font-mono text-[11px] font-semibold transition-colors ${
                    selectedPlayerCount === cnt
                      ? 'bg-emerald-500 text-slate-950'
                      : 'border border-emerald-800/60 bg-[#05120c] text-slate-300 hover:border-emerald-400/50'
                  }`}
                >
                  {cnt}P
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleMatchmake}
            className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-emerald-400"
          >
            <Swords className="h-3.5 w-3.5" />
            Find Online {selectedPlayerCount}P ({effectiveEntryFee} Coins)
          </button>

          <button
            type="button"
            onClick={handlePrivateCreate}
            className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2 text-xs font-semibold text-emerald-200 transition-colors hover:bg-emerald-500/25"
          >
            <KeyRound className="h-3.5 w-3.5" />
            Create Room Code ({useFreeRoom ? 'Free' : `${effectiveEntryFee} Coins`})
          </button>

          {!requireCoins && entryFee > 0 && (
            <div className="flex items-center rounded-lg border border-emerald-800/60 bg-[#05120c] p-0.5 text-[11px] font-semibold">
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

          {allowPractice && onPracticeStart && (
            <button
              type="button"
              onClick={() => {
                leaveActiveRoom();
                onPracticeStart();
              }}
              className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg border border-emerald-800/60 bg-slate-800/70 px-3.5 py-2 text-xs font-semibold text-slate-200 transition-colors hover:bg-slate-800"
            >
              Local Practice
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <input
            type="text"
            value={joinCode}
            onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void handleJoinRoom();
            }}
            placeholder="Enter room code"
            maxLength={8}
            className="w-36 rounded-lg border border-emerald-800/60 bg-[#05120c] px-3 py-2 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => void handleJoinRoom()}
            className="whitespace-nowrap rounded-lg border border-amber-400/50 bg-amber-400/15 px-3.5 py-2 text-xs font-semibold text-amber-200 hover:bg-amber-400/25"
          >
            Join Room
          </button>
        </div>
      </div>

      {!isThisGameRoom && openRooms.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-emerald-900/60 pt-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-emerald-300">Open Coin Tables:</span>
            {openRooms.slice(0, 4).map((r) => (
              <button
                key={r.roomCode}
                type="button"
                onClick={() => void handleJoinRoom(r.roomCode)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-700/60 bg-[#05120c] px-2.5 py-1.5 font-mono text-[11px] text-slate-200 transition-colors hover:border-emerald-400 hover:text-white"
              >
                <span className="text-amber-300">{r.hostName}</span>
                <span aria-hidden="true">·</span>
                <span>{r.playerCount}/{r.maxPlayers}P</span>
                <span aria-hidden="true">·</span>
                <span className="text-emerald-400">{r.entryFee} Coins</span>
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => void fetchOpenRooms()}
            disabled={loadingOpen}
            className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-emerald-300"
          >
            <RefreshCw className={`h-3 w-3 ${loadingOpen ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      )}

      {isThisGameRoom && activeRoom && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-emerald-900/60 pt-3 text-xs text-slate-300">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="rounded-md border border-amber-400/40 bg-amber-400/10 px-2.5 py-1 font-mono text-sm font-bold tracking-wider text-amber-300">
              {activeRoom.roomCode}
            </span>
            <button
              type="button"
              onClick={copyCode}
              className="inline-flex items-center gap-1 rounded-md border border-emerald-800/60 bg-[#05120c] px-2.5 py-1 text-emerald-300 hover:border-emerald-400"
            >
              {copied === 'code' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copied === 'code' ? 'Copied' : 'Copy Code'}
            </button>
            <button
              type="button"
              onClick={copyInviteLink}
              className="inline-flex items-center gap-1 rounded-md border border-emerald-800/60 bg-[#05120c] px-2.5 py-1 text-slate-200 hover:border-emerald-400"
            >
              {copied === 'link' ? <Check className="h-3.5 w-3.5" /> : <Link2 className="h-3.5 w-3.5" />}
              {copied === 'link' ? 'Link Copied' : 'Copy Link'}
            </button>
            <button
              type="button"
              onClick={() => void shareInvite()}
              className="inline-flex items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 font-semibold text-emerald-200 hover:bg-emerald-500/25"
            >
              <Share2 className="h-3.5 w-3.5" />
              Send Code
            </button>
            <span aria-hidden="true">·</span>
            <span>
              {activeRoom.status === 'waiting'
                ? `Waiting (${activeRoom.players.length}/${activeRoom.maxPlayers ?? 2} joined)`
                : activeRoom.status === 'active'
                  ? 'Match Live'
                  : 'Completed'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono text-amber-300">
              {activeRoom.potCoins > 0 ? `Pot: ${activeRoom.potCoins} Coins` : 'Friendly Match'}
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
            <div className="flex items-center gap-2 text-slate-300">
              <Users className="h-3.5 w-3.5 text-emerald-400" />
              <span>{activeRoom.players.map((p) => `${p.displayName}${p.connected ? '' : ' (Offline)'}`).join(' vs ')}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                leaveActiveRoom();
                if (allowPractice && onPracticeStart) onPracticeStart();
              }}
              className="inline-flex items-center gap-1 rounded-md border border-emerald-800/60 px-2.5 py-1 text-[11px] text-slate-300 hover:border-rose-400/50 hover:text-rose-200"
            >
              <LogOut className="h-3 w-3" />
              {activeRoom.status === 'waiting' ? 'Cancel & Refund' : 'Leave'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
