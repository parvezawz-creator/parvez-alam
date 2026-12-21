import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Coins, LogOut, ShieldCheck, Trophy, Volume2, VolumeX } from 'lucide-react';
import { AuthModal } from './components/AuthModal.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { OfflineIndicator } from './components/MobileInstallControls.tsx';
import { PlatformProvider, usePlatform } from './context/PlatformContext.tsx';
import { AndarBaharGame } from './games/AndarBaharGame.tsx';
import { ArcadeGame } from './games/ArcadeGame.tsx';
import { CandyCrushGame } from './games/CandyCrushGame.tsx';
import { CarromGame } from './games/CarromGame.tsx';
import { ChessGame } from './games/ChessGame.tsx';
import { CricketLiveScore } from './games/CricketLiveScore.tsx';
import { FantasyCricketGame } from './games/FantasyCricketGame.tsx';
import { FootballGame } from './games/FootballGame.tsx';
import { LudoGame } from './games/LudoGame.tsx';
import { PoolGame } from './games/PoolGame.tsx';
import { PredictionGames } from './games/PredictionGames.tsx';
import { QuizGame } from './games/QuizGame.tsx';
import { TournamentsView } from './games/TournamentsView.tsx';
import { lookupFirestoreArenaRoom } from './lib/firestoreRoomService.ts';
import { soundFx } from './lib/sound.ts';
import type { GameConfig, GameId } from './shared/types.ts';
import { AdminDashboard } from './views/AdminDashboard.tsx';
import { DeliverablesView } from './views/DeliverablesView.tsx';
import { GameLobbyView } from './views/GameLobbyView.tsx';
import { LeaderboardView } from './views/LeaderboardView.tsx';
import { SupportView } from './views/SupportView.tsx';
import { WalletView } from './views/WalletView.tsx';
import { WebsiteLandingView } from './views/WebsiteLandingView.tsx';

type NavSection = 'lobby' | 'games' | 'tournaments' | 'wallet' | 'standings' | 'support' | 'admin' | 'docs';

function isAdminEntryUrl(): boolean {
  if (typeof window === 'undefined') return false;
  const params = new URLSearchParams(window.location.search);
  const path = window.location.pathname.replace(/\/+$/, '');
  const hash = window.location.hash.replace(/\/+$/, '');
  return (
    params.get('admin') === '1' ||
    params.get('admin') === 'true' ||
    path === '/admin' ||
    hash === '#/admin'
  );
}

function PlatformShell() {
  const {
    user,
    wallet,
    isAdmin,
    adminSession,
    gameConfigs,
    notifications,
    toast,
    lastReceipt,
    clearLastReceipt,
    openAuthModal,
    logout,
    logoutAdmin,
    muted,
    toggleMute,
  } = usePlatform();

  const [adminRouteActive, setAdminRouteActive] = useState<boolean>(() => isAdminEntryUrl());
  const [section, setSection] = useState<NavSection>(() => (isAdminEntryUrl() ? 'admin' : 'lobby'));
  const [activeGameId, setActiveGameId] = useState<GameId | null>(null);
  const [inviteHandled, setInviteHandled] = useState(false);

  useEffect(() => {
    const syncAdminRoute = () => {
      const next = isAdminEntryUrl();
      setAdminRouteActive(next);
      if (next) {
        setSection('admin');
        setActiveGameId(null);
      }
    };
    window.addEventListener('popstate', syncAdminRoute);
    window.addEventListener('hashchange', syncAdminRoute);
    return () => {
      window.removeEventListener('popstate', syncAdminRoute);
      window.removeEventListener('hashchange', syncAdminRoute);
    };
  }, []);

  useEffect(() => {
    if (section === 'admin' && !isAdmin && !adminRouteActive) {
      setSection('lobby');
    }
  }, [section, isAdmin, adminRouteActive]);

  useEffect(() => {
    if (inviteHandled || gameConfigs.length === 0) return;
    let cancelled = false;

    const resolveInvite = async () => {
      try {
        const params = new URLSearchParams(window.location.search);
        const requestedGame = params.get('game') as GameId | null;
        const requestedRoom = (params.get('room') || '').trim().toUpperCase();

        if (requestedGame && gameConfigs.some((g) => g.id === requestedGame && g.enabled)) {
          if (!cancelled) {
            setSection('games');
            setActiveGameId(requestedGame);
            setInviteHandled(true);
          }
          return;
        }

        if (requestedRoom && /^[A-Z0-9_-]{4,16}$/.test(requestedRoom)) {
          let resolvedGameId: GameId | undefined;
          try {
            const resp = await fetch(`/api/rooms/${encodeURIComponent(requestedRoom)}`, { cache: 'no-store' });
            const ct = (resp.headers.get('content-type') || '').toLowerCase();
            if (resp.ok && ct.includes('application/json')) {
              const info = (await resp.json()) as { gameId?: GameId };
              resolvedGameId = info.gameId;
            }
          } catch {
            // fall through to Firestore lookup
          }
          if (!resolvedGameId && user) {
            const cloudInfo = await lookupFirestoreArenaRoom(requestedRoom);
            if (cloudInfo && !cloudInfo.cancelled) {
              resolvedGameId = cloudInfo.gameId;
            }
          }
          if (!cancelled && resolvedGameId && gameConfigs.some((g) => g.id === resolvedGameId && g.enabled)) {
            setSection('games');
            setActiveGameId(resolvedGameId);
          }
        }
      } catch {
        // Ignore malformed URL query or transient fetch failure
      } finally {
        if (!cancelled) setInviteHandled(true);
      }
    };

    void resolveInvite();
    return () => {
      cancelled = true;
    };
  }, [gameConfigs, inviteHandled, user]);

  const activeGame = useMemo(
    () => gameConfigs.find((g) => g.id === activeGameId) || null,
    [gameConfigs, activeGameId]
  );

  const navigateTo = (next: NavSection) => {
    if (next === 'admin' && !isAdmin && !adminRouteActive) {
      setSection('lobby');
      setActiveGameId(null);
      return;
    }
    if (next === 'standings' && !isAdmin) {
      setSection('lobby');
      setActiveGameId(null);
      return;
    }
    setSection(next);
    setActiveGameId(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const launchGame = (game: GameConfig) => {
    if (!game.enabled) return;
    soundFx.playClick();
    setSection('games');
    setActiveGameId(game.id);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const renderActiveGame = (game: GameConfig) => {
    switch (game.id) {
      case 'chess':
        return <ChessGame entryFee={game.entryFee} />;
      case 'carrom':
        return <CarromGame entryFee={game.entryFee} />;
      case 'ludo':
        return <LudoGame entryFee={game.entryFee} />;
      case 'pool':
        return <PoolGame entryFee={game.entryFee} />;
      case 'fantasy_cricket':
        return <FantasyCricketGame entryFee={game.entryFee} />;
      case 'cricket_live':
        return <CricketLiveScore />;
      case 'colour_game':
        return <PredictionGames mode="colour_game" />;
      case 'number_game':
        return <PredictionGames mode="number_game" />;
      case 'football':
        return <FootballGame entryFee={game.entryFee} />;
      case 'quiz':
        return <QuizGame entryFee={game.entryFee} />;
      case 'arcade':
        return <ArcadeGame entryFee={game.entryFee} />;
      case 'tournaments':
        return <TournamentsView />;
      case 'andar_bahar':
        return <AndarBaharGame entryFee={game.entryFee} />;
      case 'candy_crush':
        return <CandyCrushGame entryFee={game.entryFee} />;
    }
  };

  return (
    <div className="arena-grid-bg min-h-screen bg-[#04110b] text-slate-100">
      {/* 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-emerald-900/60 bg-[#04110b]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 py-3 sm:gap-6 sm:px-6 sm:py-3.5">
          <button
            type="button"
            onClick={() => {
              setSection('lobby');
              setActiveGameId(null);
            }}
            className="whitespace-nowrap shrink-0 font-display text-base font-extrabold tracking-tight text-emerald-300 sm:text-lg"
          >
            DHOOM
          </button>

          <nav className="hidden items-center gap-6 text-sm font-medium text-slate-300 md:flex">
            {[
              { id: 'lobby' as const, label: 'Home' },
              { id: 'games' as const, label: 'Game Lobby' },
              { id: 'tournaments' as const, label: 'Tournaments' },
              { id: 'wallet' as const, label: 'Wallet' },
              ...(isAdmin ? [{ id: 'standings' as const, label: 'Standings' }] : []),
              { id: 'support' as const, label: 'Support' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTo(item.id)}
                className={`whitespace-nowrap shrink-0 border-b-2 py-1 transition-colors ${
                  section === item.id
                    ? 'border-emerald-400 text-white'
                    : 'border-transparent hover:text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
            {isAdmin && (
              <button
                type="button"
                onClick={() => navigateTo('admin')}
                className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-amber-400/50 bg-amber-400/15 px-2.5 py-1.5 text-[11px] font-semibold text-amber-300 transition-colors hover:bg-amber-400/25 sm:px-3 sm:py-2 sm:text-xs"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>Admin Panel</span>
              </button>
            )}

            {user ? (
              <>
                <button
                  type="button"
                  onClick={() => navigateTo('wallet')}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-amber-400/40 bg-amber-400/10 px-2.5 py-1.5 font-mono text-[11px] font-semibold text-amber-300 hover:bg-amber-400/20 sm:gap-2 sm:px-3.5 sm:py-2 sm:text-xs"
                >
                  <Coins className="h-3.5 w-3.5" />
                  {(wallet?.coinBalance ?? 0).toLocaleString()}
                </button>
                <button
                  type="button"
                  title="Sign Out"
                  aria-label="Sign Out"
                  onClick={() => {
                    void logout();
                    if (adminSession) logoutAdmin();
                  }}
                  className="inline-flex items-center justify-center rounded-lg border border-emerald-800/60 bg-[#06150e] p-1.5 text-slate-300 transition-colors hover:border-rose-400/60 hover:text-rose-300 sm:p-2"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => openAuthModal('google')}
                className="whitespace-nowrap shrink-0 rounded-lg bg-emerald-500 px-3 py-1.5 text-[11px] font-semibold text-slate-950 transition-colors hover:bg-emerald-400 sm:px-4 sm:py-2 sm:text-xs"
              >
                Log In
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Mobile Bottom-Compact Nav Row (under 15% sticky cap) */}
      <div className="flex items-center justify-around border-b border-emerald-900/60 bg-[#06180f] px-2 py-2 text-xs font-medium text-slate-300 md:hidden">
        {([
          { id: 'lobby' as const, label: 'Home' },
          { id: 'games' as const, label: 'Lobby' },
          { id: 'tournaments' as const, label: 'Cups' },
          { id: 'wallet' as const, label: 'Wallet' },
          ...(isAdmin ? [{ id: 'standings' as const, label: 'Ranks' }] : []),
          { id: 'support' as const, label: 'Help' },
          ...(isAdmin ? [{ id: 'admin' as const, label: 'Admin' }] : []),
        ]).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => navigateTo(item.id)}
            className={`whitespace-nowrap ${section === item.id ? 'text-emerald-400' : 'text-slate-400'}`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <OfflineIndicator />

      {/* Toast & Receipt Notifications */}
      {toast && (
        <div className="fixed right-4 bottom-4 z-50 max-w-sm rounded-xl border border-emerald-800/70 bg-[#091c13] px-4 py-3 text-xs font-medium text-slate-100 shadow-2xl">
          <span
            className={
              toast.tone === 'success'
                ? 'text-emerald-300'
                : toast.tone === 'error'
                  ? 'text-rose-300'
                  : 'text-emerald-200'
            }
          >
            {toast.message}
          </span>
        </div>
      )}

      {lastReceipt && (
        <div className="mx-auto mt-4 max-w-7xl px-4 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-400/40 bg-amber-500/10 px-4 py-3 text-xs">
            <div className="flex items-center gap-2.5">
              <Trophy className="h-4 w-4 text-amber-400" />
              <span className="font-semibold text-amber-200">{lastReceipt.summary}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-emerald-300">
                {lastReceipt.netCoins > 0 ? `+${lastReceipt.netCoins} Coins` : 'Session Recorded'}
              </span>
            </div>
            <button type="button" onClick={clearLastReceipt} className="text-slate-300 hover:text-white">
              Dismiss
            </button>
          </div>
        </div>
      )}

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {/* Global Platform Broadcast Banner if present */}
        {notifications.length > 0 && section === 'lobby' && !activeGame && (
          <div className="mb-5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-100">
            <span className="font-semibold text-amber-300">{notifications[0].title}:</span> {notifications[0].message}
          </div>
        )}

        {/* Active Game Workspace */}
        {section === 'games' && activeGame && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-emerald-900/60 pb-4">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setActiveGameId(null)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-800/60 bg-[#091c13] px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-emerald-950"
                >
                  <ArrowLeft className="h-3.5 w-3.5" /> Game Lobby
                </button>
                <div>
                  <h1 className="font-display text-xl font-bold text-white">{activeGame.name}</h1>
                  <p className="text-xs text-slate-400">
                    {activeGame.category} · Entry {activeGame.entryFee} Coins · {activeGame.rewardMultiplier}x Reward
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={toggleMute}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-900/60 bg-[#091c13] px-3 py-2 text-xs text-slate-300 hover:text-white"
              >
                {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                {muted ? 'Sound Off' : 'Sound On'}
              </button>
            </div>
            {renderActiveGame(activeGame)}
          </div>
        )}

        {/* Dedicated All-Games Lobby */}
        {section === 'games' && !activeGame && <GameLobbyView onLaunchGame={launchGame} />}

        {/* Clean Front Panel (Home) */}
        {section === 'lobby' && (
          <WebsiteLandingView
            onLaunchGame={launchGame}
            onNavigateSection={(next) => navigateTo(next)}
          />
        )}

        {section === 'tournaments' && <TournamentsView />}
        {section === 'wallet' && <WalletView />}
        {section === 'standings' && (isAdmin ? <LeaderboardView /> : <GameLobbyView onLaunchGame={launchGame} />)}
        {section === 'support' && <SupportView />}
        {section === 'admin' &&
          (isAdmin || adminRouteActive ? (
            <AdminDashboard />
          ) : (
            <WebsiteLandingView
              onLaunchGame={launchGame}
              onNavigateSection={(next) => navigateTo(next)}
            />
          ))}
        {section === 'docs' && <DeliverablesView />}
      </main>

      <footer className="mt-16 border-t border-emerald-900/60 bg-[#030d08] py-10 text-xs text-slate-400">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 sm:px-6 md:grid-cols-4">
          <div className="space-y-2.5 md:col-span-2">
            <p className="font-display text-base font-extrabold tracking-tight text-emerald-300">DHOOM</p>
            <p className="max-w-md leading-relaxed text-slate-400">
              Multi-platform virtual-coin online gaming website and real-time multiplayer ecosystem spanning Web, Android APK, and iOS. Track coins, tournament brackets, and match outcomes securely on the server.
            </p>
          </div>

          <div className="space-y-2">
            <p className="font-mono text-[11px] font-semibold text-slate-200">Arenas &amp; Platform</p>
            <ul className="space-y-1.5">
              <li>
                <button type="button" onClick={() => navigateTo('lobby')} className="hover:text-white">
                  Website Home
                </button>
              </li>
              <li>
                <button type="button" onClick={() => navigateTo('games')} className="hover:text-white">
                  Game Lobby (All {gameConfigs.length} Games)
                </button>
              </li>
              <li>
                <button type="button" onClick={() => navigateTo('tournaments')} className="hover:text-white">
                  Championship Tournaments
                </button>
              </li>
              {isAdmin && (
                <li>
                  <button type="button" onClick={() => navigateTo('standings')} className="hover:text-white">
                    Global Player Standings
                  </button>
                </li>
              )}
              <li>
                <button type="button" onClick={() => navigateTo('wallet')} className="hover:text-white">
                  Virtual Coin Wallet
                </button>
              </li>
            </ul>
          </div>

          <div className="space-y-2">
            <p className="font-mono text-[11px] font-semibold text-slate-200">Support &amp; Engineering</p>
            <ul className="space-y-1.5">
              <li>
                <button type="button" onClick={() => navigateTo('support')} className="hover:text-white">
                  Help &amp; Support Center
                </button>
              </li>
              <li>
                <button type="button" onClick={() => navigateTo('docs')} className="hover:text-white">
                  Android APK &amp; Source Docs
                </button>
              </li>
              {isAdmin && (
                <li>
                  <button type="button" onClick={() => navigateTo('admin')} className="hover:text-white">
                    Admin Control Panel
                  </button>
                </li>
              )}
            </ul>
          </div>
        </div>

        <div className="mx-auto mt-8 flex max-w-7xl flex-wrap items-center justify-between gap-4 border-t border-emerald-900/60 px-4 pt-6 text-[11px] text-slate-500 sm:px-6">
          <p>© {new Date().getFullYear()} DHOOM · Server-Authoritative Gaming Arena</p>
          <p>Server Verified · HMAC-Signed Receipts</p>
        </div>
      </footer>

      <AuthModal onAdminSuccess={() => navigateTo('admin')} />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <PlatformProvider>
        <PlatformShell />
      </PlatformProvider>
    </ErrorBoundary>
  );
}
