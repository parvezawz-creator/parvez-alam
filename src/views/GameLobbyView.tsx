import { useMemo, useState } from 'react';
import { Gamepad2, KeyRound, LogOut, Search, Volume2, VolumeX } from 'lucide-react';
import { GameArtwork } from '../components/GameArtwork.tsx';
import { usePlatform } from '../context/PlatformContext.tsx';
import { lookupFirestoreArenaRoom } from '../lib/firestoreRoomService.ts';
import type { GameConfig, GameId } from '../shared/types.ts';

export type LobbyCategoryFilter =
  | 'all'
  | 'board_cue'
  | 'cricket'
  | 'prediction'
  | 'sports_trivia'
  | 'arcade';

interface GameLobbyViewProps {
  onLaunchGame: (game: GameConfig) => void;
}

export function GameLobbyView({ onLaunchGame }: GameLobbyViewProps) {
  const {
    user,
    gameConfigs,
    logout,
    muted,
    toggleMute,
    joinMultiplayerRoomByCode,
    pendingInviteRoomCode,
    openAuthModal,
    showToast,
  } = usePlatform();
  const [filter, setFilter] = useState<LobbyCategoryFilter>('all');
  const [query, setQuery] = useState('');
  const [roomCodeInput, setRoomCodeInput] = useState(pendingInviteRoomCode || '');
  const [joiningLobbyRoom, setJoiningLobbyRoom] = useState(false);

  const handleLobbyJoinRoom = async () => {
    if (joiningLobbyRoom) return;
    if (!user) {
      openAuthModal('google');
      showToast('Sign in first to join a friend room.', 'error');
      return;
    }
    const cleanCode = roomCodeInput.trim().toUpperCase();
    if (!/^[A-Z0-9_-]{4,16}$/.test(cleanCode)) {
      showToast('Enter a valid 6-character room code.', 'error');
      return;
    }
    setJoiningLobbyRoom(true);
    try {
      let resolvedGameId: GameId | undefined;
      try {
        const resp = await fetch(`/api/rooms/${encodeURIComponent(cleanCode)}`, { cache: 'no-store' });
        const ct = (resp.headers.get('content-type') || '').toLowerCase();
        if (resp.ok && ct.includes('application/json')) {
          const info = (await resp.json()) as { gameId?: GameId };
          resolvedGameId = info.gameId;
        }
      } catch {
        // fall through to cloud lookup
      }

      if (!resolvedGameId) {
        const cloudInfo = await lookupFirestoreArenaRoom(cleanCode);
        if (cloudInfo && !cloudInfo.cancelled) {
          resolvedGameId = cloudInfo.gameId;
        }
      }

      if (!resolvedGameId) {
        showToast('Room code not found. Ask friend to create a fresh code.', 'error');
        return;
      }
      const targetGame = gameConfigs.find((g) => g.id === resolvedGameId && g.enabled);
      if (!targetGame) {
        showToast('Game for this room code is unavailable.', 'error');
        return;
      }
      const joined = await joinMultiplayerRoomByCode(cleanCode, targetGame.id);
      if (joined) {
        onLaunchGame(targetGame);
      }
    } catch {
      showToast('Unable to check room code right now.', 'error');
    } finally {
      setJoiningLobbyRoom(false);
    }
  };

  const filteredGames = useMemo(() => {
    const q = query.trim().toLowerCase();
    return gameConfigs.filter((g) => {
      const matchesCategory =
        filter === 'all'
          ? true
          : filter === 'board_cue'
            ? g.category === 'board' || g.category === 'cue'
            : filter === 'cricket'
              ? g.category === 'cricket'
              : filter === 'prediction'
                ? g.category === 'prediction'
                : filter === 'sports_trivia'
                  ? g.category === 'sports' || g.category === 'trivia'
                  : filter === 'arcade'
                    ? g.category === 'arcade' || g.category === 'tournament'
                    : true;

      if (!matchesCategory) return false;
      if (!q) return true;
      return (
        g.name.toLowerCase().includes(q) ||
        g.description.toLowerCase().includes(q) ||
        g.category.toLowerCase().includes(q)
      );
    });
  }, [gameConfigs, filter, query]);

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 rounded-2xl border border-emerald-900/60 bg-[#091c13] p-6">
        <div>
          <p className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-emerald-400">
            <Gamepad2 className="h-3.5 w-3.5" />
            Unified Game Lobby · {gameConfigs.length} Playable Arenas
          </p>
          <h1 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
            All DHOOM Games
          </h1>
          <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-slate-300 sm:text-sm">
            Play Chess, Carrom, Ludo (2P–4P), and 8 Ball Pool vs AI Bot (Free), Offline Pass &amp; Play, or Online Room Codes, plus Fantasy Cricket H2H, Colour Prediction, Andar Bahar, Football, Quiz, and Arcade.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <div className="flex items-center gap-1.5 rounded-lg border border-amber-400/35 bg-[#05120c] p-1">
            <KeyRound className="ml-2 h-3.5 w-3.5 text-amber-300" />
            <input
              type="text"
              value={roomCodeInput}
              onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase())}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleLobbyJoinRoom();
              }}
              placeholder="Room code..."
              maxLength={8}
              aria-label="Friend room code"
              className="w-28 bg-transparent px-1.5 py-1 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none"
            />
            <button
              type="button"
              disabled={joiningLobbyRoom}
              onClick={() => void handleLobbyJoinRoom()}
              className="whitespace-nowrap shrink-0 rounded-md bg-amber-400 px-2.5 py-1 font-semibold text-slate-950 hover:bg-amber-300 disabled:opacity-60"
            >
              {joiningLobbyRoom ? 'Joining...' : 'Join Code'}
            </button>
          </div>

          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search games..."
              aria-label="Search games in lobby"
              className="w-44 rounded-lg border border-emerald-800/60 bg-[#05120c] py-2 pr-3 pl-9 text-xs text-slate-100 placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none sm:w-52"
            />
          </div>

          <button
            type="button"
            onClick={toggleMute}
            className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-emerald-900/60 bg-[#06150e] px-3 py-2 text-slate-300 hover:text-white"
          >
            {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
            {muted ? 'Muted' : 'Audio FX'}
          </button>

          {user && (
            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-emerald-900/60 bg-[#06150e] px-3 py-2 text-slate-300 hover:text-white"
            >
              <LogOut className="h-3.5 w-3.5" /> Sign Out
            </button>
          )}
        </div>
      </div>

      {/* Category Filter Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-emerald-900/60 bg-[#091c13] p-1">
        {[
          { id: 'all' as const, label: `All ${gameConfigs.length} Games` },
          { id: 'board_cue' as const, label: 'Board, Cue & Cards' },
          { id: 'prediction' as const, label: 'Prediction' },
          { id: 'cricket' as const, label: 'Cricket' },
          { id: 'sports_trivia' as const, label: 'Sports & Quiz' },
          { id: 'arcade' as const, label: 'Arcade & Cups' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`whitespace-nowrap shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              filter === tab.id ? 'bg-emerald-500 text-slate-950' : 'text-slate-300 hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* All Games Grid */}
      {filteredGames.length === 0 ? (
        <div className="rounded-xl border border-emerald-900/60 bg-[#091c13] p-10 text-center">
          <p className="text-sm font-semibold text-white">No matching games found</p>
          <p className="mt-1 text-xs text-slate-400">Try clearing your search filter to view all arenas.</p>
          <button
            type="button"
            onClick={() => {
              setFilter('all');
              setQuery('');
            }}
            className="mt-4 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
          >
            Show All {gameConfigs.length} Games
          </button>
        </div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filteredGames.map((game) => (
            <article
              key={game.id}
              onClick={() => onLaunchGame(game)}
              className={`group flex cursor-pointer flex-col overflow-hidden rounded-xl border border-emerald-900/60 bg-[#091c13] transition-transform duration-200 hover:-translate-y-0.5 hover:border-emerald-500/50 ${
                !game.enabled ? 'opacity-50' : ''
              }`}
            >
              <GameArtwork gameId={game.id} title={game.name} className="h-40 w-full" />
              <div className="flex flex-1 flex-col justify-between p-4">
                <div>
                  <p className="text-xs text-slate-400">
                    <span className="capitalize">{game.category}</span>
                    <span aria-hidden="true"> · </span>
                    <span>
                      {game.minPlayers === game.maxPlayers
                        ? `${game.minPlayers} Player${game.minPlayers > 1 ? 's' : ''}`
                        : `${game.minPlayers}–${game.maxPlayers} Players`}
                    </span>
                    <span aria-hidden="true"> · </span>
                    <span className="font-mono text-amber-300">{game.entryFee} Coins</span>
                  </p>
                  <h2 className="mt-1.5 font-display text-lg font-bold text-white">{game.name}</h2>
                  <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-slate-300">
                    {game.description}
                  </p>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-emerald-900/60 pt-3">
                  <span className="font-mono text-xs text-emerald-400">{game.rewardMultiplier}x Reward</span>
                  <span className="text-xs font-semibold text-white group-hover:text-emerald-300">
                    {game.enabled ? 'Play Now →' : 'Disabled'}
                  </span>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
