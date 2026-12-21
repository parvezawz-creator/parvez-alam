import { useMemo, useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  Coins,
  Gamepad2,
  HelpCircle,
  ShieldCheck,
  Smartphone,
  Trophy,
} from 'lucide-react';
import { GameArtwork } from '../components/GameArtwork.tsx';
import { MobileInstallActions } from '../components/MobileInstallControls.tsx';
import { usePlatform } from '../context/PlatformContext.tsx';
import { HERO_BANNER_IMAGE, TOURNAMENT_TROPHY_IMAGE } from '../lib/gameImages.ts';
import type { GameConfig, GameId } from '../shared/types.ts';

const FEATURED_GAME_IDS: GameId[] = ['chess', 'carrom', 'ludo', 'pool'];

interface WebsiteLandingViewProps {
  onLaunchGame: (game: GameConfig) => void;
  onNavigateSection: (section: 'games' | 'tournaments' | 'wallet' | 'standings' | 'support' | 'admin' | 'docs') => void;
}

const WEBSITE_FAQS = [
  {
    q: 'Are DHOOM coins real money or redeemable for cash?',
    a: 'No. Every coin in your Virtual Wallet is a non-transferable entertainment credit with zero monetary value, zero withdrawals, and zero real-money wagering.',
  },
  {
    q: 'How do I install DHOOM on Android or iPhone?',
    a: 'Tap Download Android APK in the Mobile Download section to install the verified APK release (or download the full Flutter Android project kit). On iPhone, iPad, or Chrome desktop/Android, tap Install Instant App (PWA) for full-screen home screen access.',
  },
  {
    q: 'How are Colour Prediction, Number Pulse, and Andar Bahar rounds secured?',
    a: 'All critical match state runs on the server: Prediction and Andar Bahar rounds publish SHA-256 seed commitments prior to settlement, multiplayer rooms validate turn authority and escrow, and every win issues an HMAC-signed receipt.',
  },
  {
    q: 'Where can I get help for coin credits, APK installation, or gameplay bugs?',
    a: 'Open the Help & Support Center to submit a categorized ticket directly to the DHOOM Admin Support Desk and track live staff replies inside your account.',
  },
];

export function WebsiteLandingView({ onLaunchGame, onNavigateSection }: WebsiteLandingViewProps) {
  const {
    user,
    wallet,
    isAdmin,
    gameConfigs,
    tournaments,
    cricketLive,
    colourRound,
    apkStatus,
    openAuthModal,
  } = usePlatform();

  const [openFaqIdx, setOpenFaqIdx] = useState<number>(0);

  const featuredGames = useMemo(() => {
    const picked: GameConfig[] = [];
    for (const id of FEATURED_GAME_IDS) {
      const match = gameConfigs.find((g) => g.id === id && g.enabled);
      if (match) picked.push(match);
    }
    if (picked.length < 4) {
      for (const g of gameConfigs) {
        if (g.enabled && !picked.some((p) => p.id === g.id)) {
          picked.push(g);
        }
        if (picked.length >= 4) break;
      }
    }
    return picked.slice(0, 4);
  }, [gameConfigs]);

  const openTournaments = useMemo(
    () => tournaments.filter((t) => t.status === 'open' || t.status === 'active'),
    [tournaments]
  );

  const topPrizePool = useMemo(
    () => openTournaments.reduce((max, t) => Math.max(max, t.prizePool), 0),
    [openTournaments]
  );

  const quickLaunchById = (id: GameId) => {
    const found = gameConfigs.find((g) => g.id === id) || gameConfigs[0];
    if (found) onLaunchGame(found);
  };

  return (
    <div className="space-y-12">
      {/* 1. Website Hero Showcase */}
      <section className="overflow-hidden rounded-2xl border border-emerald-900/60 bg-[#091c13]">
        <div className="grid items-stretch lg:grid-cols-12">
          <div className="flex flex-col justify-center p-6 sm:p-10 lg:col-span-6 lg:p-12">
            <p className="font-mono text-xs font-semibold tracking-wide text-emerald-400">
              {gameConfigs.length} Server-Authoritative Games · Web, Android APK &amp; iOS
            </p>
            <h1 className="mt-3 max-w-xl font-display text-[clamp(2.15rem,4vw,3.5rem)] leading-[1.08] font-extrabold tracking-tight text-white [text-wrap:balance]">
              Competitive Multi-Game Arena for Virtual Coin Play
            </h1>
            <p className="mt-4 max-w-lg text-sm leading-relaxed text-slate-300 sm:text-base">
              Play Chess, Carrom, Ludo (2P–4P), and 8 Ball Pool vs AI Bots (0 Coins), Offline Pass &amp; Play, or Online Room Codes — plus Colour Prediction, Number Pulse, Andar Bahar, Cricket, and Tournaments.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3.5">
              <button
                type="button"
                onClick={() => onNavigateSection('games')}
                className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-lg bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-emerald-400"
              >
                <Gamepad2 className="h-4 w-4" />
                Open Game Lobby ({gameConfigs.length})
                <ArrowRight className="h-4 w-4" />
              </button>

              {user ? (
                <button
                  type="button"
                  onClick={() => onNavigateSection('wallet')}
                  className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-lg border border-amber-400/45 bg-amber-400/10 px-4 py-2.5 text-sm font-semibold text-amber-200 transition-colors hover:bg-amber-400/20"
                >
                  <Coins className="h-4 w-4 text-amber-300" />
                  Open Virtual Wallet
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => openAuthModal('google')}
                  className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-lg border border-emerald-800/60 bg-[#06150e] px-4 py-2.5 text-sm font-semibold text-slate-200 transition-colors hover:border-slate-600 hover:text-white"
                >
                  Log In / Sign Up
                </button>
              )}

              {isAdmin && (
                <button
                  type="button"
                  onClick={() => onNavigateSection('admin')}
                  className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-lg border border-amber-400/40 bg-[#06150e] px-4 py-2.5 text-sm font-semibold text-amber-300 transition-colors hover:border-amber-400 hover:text-amber-200"
                >
                  <ShieldCheck className="h-4 w-4" />
                  Admin Console
                </button>
              )}
            </div>

            <div className="mt-6 border-t border-emerald-900/60 pt-5">
              <MobileInstallActions compact />
            </div>
          </div>

          <div className="relative min-h-[260px] lg:col-span-6">
            <img
              src={HERO_BANNER_IMAGE}
              alt="DHOOM esports gaming arena"
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#091c13] via-[#091c13]/40 to-transparent" />
          </div>
        </div>

        {/* Anchored 4-Column Proof Strip */}
        <div className="grid grid-cols-2 divide-y divide-emerald-900/60 border-t border-emerald-900/60 bg-[#06150e]/85 sm:grid-cols-4 sm:divide-x sm:divide-y-0">
          <div className="px-5 py-4">
            <p className="font-mono text-lg font-bold tabular-nums text-white sm:text-xl">{gameConfigs.length} Modules</p>
            <p className="mt-0.5 text-xs text-slate-400">Chess, Ludo, Carrom, Pool &amp; More</p>
          </div>
          <div className="px-5 py-4">
            <p className="font-mono text-lg font-bold tabular-nums text-emerald-400 sm:text-xl">100% Server</p>
            <p className="mt-0.5 text-xs text-slate-400">CSPRNG &amp; HMAC Receipts</p>
          </div>
          <div className="px-5 py-4">
            <p className="font-mono text-lg font-bold tabular-nums text-amber-300 sm:text-xl">Zero Cash</p>
            <p className="mt-0.5 text-xs text-slate-400">Entertainment Credits Only</p>
          </div>
          <div className="px-5 py-4">
            <p className="font-mono text-lg font-bold tabular-nums text-emerald-300 sm:text-xl">
              {apkStatus?.available ? `APK v${apkStatus.version}` : 'Web · APK · iOS'}
            </p>
            <p className="mt-0.5 text-xs text-slate-400">Cross-Platform Delivery</p>
          </div>
        </div>
      </section>

      {/* 2. Live Arena Pulse Bar (Real Server Feed Only) */}
      {(cricketLive || colourRound || openTournaments.length > 0) && (
        <section
          aria-label="Live arena activity"
          className="grid gap-4 md:grid-cols-3"
        >
          {cricketLive && (
            <div className="flex items-center justify-between gap-4 rounded-xl border border-emerald-900/60 bg-[#091c13] p-4">
              <div className="min-w-0">
                <p className="font-mono text-[11px] font-semibold text-emerald-400">
                  Cricket Scoreboard · {cricketLive.series}
                </p>
                <p className="mt-1 truncate font-display text-base font-bold text-white">
                  {cricketLive.battingTeam} {cricketLive.runs}/{cricketLive.wickets}{' '}
                  <span className="font-mono text-xs font-normal text-slate-400">({cricketLive.overs} ov)</span>
                </p>
              </div>
              <div className="flex shrink-0 flex-col gap-1.5">
                <button
                  type="button"
                  onClick={() => quickLaunchById('cricket_live')}
                  className="whitespace-nowrap shrink-0 rounded-lg border border-emerald-800/60 bg-[#06150e] px-3 py-1.5 text-xs font-semibold text-emerald-300 hover:border-emerald-500/50 hover:text-white"
                >
                  Watch Live →
                </button>
                <button
                  type="button"
                  onClick={() => quickLaunchById('fantasy_cricket')}
                  className="whitespace-nowrap shrink-0 rounded-lg bg-emerald-500/15 px-3 py-1 text-[11px] font-semibold text-amber-300 hover:bg-emerald-500/25"
                >
                  Fantasy H2H →
                </button>
              </div>
            </div>
          )}

          {colourRound && (
            <div className="flex items-center justify-between gap-4 rounded-xl border border-emerald-900/60 bg-[#091c13] p-4">
              <div className="min-w-0">
                <p className="font-mono text-[11px] font-semibold text-emerald-400">
                  Colour Arena · Round #{colourRound.roundId.slice(-5)}
                </p>
                <p className="mt-1 truncate font-display text-base font-bold text-white">
                  <span className="font-mono tabular-nums text-amber-300">{colourRound.secondsLeft}s</span>{' '}
                  <span className="text-xs font-normal text-slate-400">
                    {colourRound.phase === 'open' ? 'entries open' : colourRound.phase}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => quickLaunchById('colour_game')}
                className="whitespace-nowrap shrink-0 rounded-lg border border-emerald-800/60 bg-[#06150e] px-3 py-1.5 text-xs font-semibold text-emerald-300 hover:border-emerald-500/50 hover:text-white"
              >
                Join Round →
              </button>
            </div>
          )}

          <div className="flex items-center justify-between gap-4 rounded-xl border border-emerald-900/60 bg-[#091c13] p-4">
            <div className="min-w-0">
              <p className="font-mono text-[11px] font-semibold text-amber-300">
                Championship Brackets · {openTournaments.length} Open
              </p>
              <p className="mt-1 truncate font-display text-base font-bold text-white">
                Up to {topPrizePool.toLocaleString()} Coins
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateSection('tournaments')}
              className="whitespace-nowrap shrink-0 rounded-lg border border-emerald-800/60 bg-[#06150e] px-3 py-1.5 text-xs font-semibold text-emerald-300 hover:border-emerald-500/50 hover:text-white"
            >
              View Cups →
            </button>
          </div>
        </section>
      )}

      {/* 3. Featured Spotlight (Top 4 Games on Front Panel, All Games inside Game Lobby) */}
      <section id="games-showcase" className="space-y-6 scroll-mt-24">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="font-mono text-xs font-semibold text-emerald-400">Featured Spotlight</p>
            <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
              Top Played Arenas
            </h2>
          </div>

          <button
            type="button"
            onClick={() => onNavigateSection('games')}
            className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-4 py-2 text-xs font-semibold text-emerald-300 transition-colors hover:bg-emerald-500/25 hover:text-white"
          >
            <Gamepad2 className="h-3.5 w-3.5" />
            View All {gameConfigs.length} Games in Lobby
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {featuredGames.map((game) => (
            <article
              key={game.id}
              onClick={() => onLaunchGame(game)}
              className="group flex cursor-pointer flex-col overflow-hidden rounded-xl border border-emerald-900/60 bg-[#091c13] transition-transform duration-200 hover:-translate-y-0.5 hover:border-emerald-500/50"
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
                  <h3 className="mt-1.5 font-display text-lg font-bold text-white">{game.name}</h3>
                  <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-slate-300">
                    {game.description}
                  </p>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-emerald-900/60 pt-3">
                  <span className="font-mono text-xs text-emerald-400">{game.rewardMultiplier}x Reward</span>
                  <span className="text-xs font-semibold text-white group-hover:text-emerald-300">
                    Play Now →
                  </span>
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* 4. Asymmetric Ecosystem Bento Grid */}
      <section className="space-y-6">
        <div>
          <p className="font-mono text-xs font-semibold text-emerald-400">Platform Architecture &amp; Controls</p>
          <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
            Built for Fair Multiplayer, Mobile APK &amp; Governance
          </h2>
        </div>

        <div className="grid gap-5 lg:grid-cols-12">
          {/* Card 01 */}
          <div className="flex flex-col justify-between rounded-2xl border border-emerald-900/60 bg-[#091c13] p-6 lg:col-span-7">
            <div>
              <p className="font-mono text-xs font-semibold text-emerald-400">01. Server-Authoritative Engine</p>
              <h3 className="mt-2 font-display text-xl font-bold text-white">
                Verified Multiplayer Rooms &amp; 60fps Skill Physics
              </h3>
              <p className="mt-2.5 text-sm leading-relaxed text-slate-300">
                Every WebSocket room coordinates reconnection, turn authority, and coin escrow on the server. Colour Prediction, Number Pulse, and Andar Bahar publish SHA-256 seed commitments before settlement, while Candy Crush 2P, Football, and Neon Breaker run smooth 60fps skill physics.
              </p>
              <div className="mt-5 grid grid-cols-3 gap-3 border-t border-emerald-900/60 pt-4 text-xs">
                <div>
                  <p className="font-mono font-bold tabular-nums text-white">60fps</p>
                  <p className="text-slate-400">Skill Physics Engine</p>
                </div>
                <div>
                  <p className="font-mono font-bold tabular-nums text-emerald-400">SHA-256</p>
                  <p className="text-slate-400">Seed Commitments</p>
                </div>
                <div>
                  <p className="font-mono font-bold tabular-nums text-emerald-300">HMAC</p>
                  <p className="text-slate-400">Signed Match Receipts</p>
                </div>
              </div>
            </div>
            <div className="mt-6 flex flex-wrap gap-3">
              {isAdmin ? (
                <button
                  type="button"
                  onClick={() => onNavigateSection('standings')}
                  className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-lg border border-emerald-800/60 bg-[#06150e] px-4 py-2 text-xs font-semibold text-slate-200 hover:border-emerald-500/50 hover:text-white"
                >
                  View Global Standings →
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onNavigateSection('games')}
                  className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-lg border border-emerald-800/60 bg-[#06150e] px-4 py-2 text-xs font-semibold text-slate-200 hover:border-emerald-500/50 hover:text-white"
                >
                  Explore Game Lobby →
                </button>
              )}
              <button
                type="button"
                onClick={() => quickLaunchById('candy_crush')}
                className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-lg bg-emerald-500/15 px-4 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25"
              >
                Play Candy Crush 2P
              </button>
            </div>
          </div>

          {/* Card 02 */}
          <div className="relative overflow-hidden rounded-2xl border border-emerald-900/60 bg-[#091c13] lg:col-span-5">
            <div className="grid h-full sm:grid-cols-12 lg:grid-cols-1">
              <div className="relative h-44 sm:col-span-5 sm:h-auto lg:h-40">
                <img
                  src={TOURNAMENT_TROPHY_IMAGE}
                  alt="DHOOM Championship Trophy and Virtual Coins"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#091c13] via-[#091c13]/25 to-transparent" />
              </div>
              <div className="flex flex-col justify-between p-6 sm:col-span-7">
                <div>
                  <p className="font-mono text-xs font-semibold text-amber-300">02. Entertainment Virtual Wallet</p>
                  <h3 className="mt-1.5 font-display text-xl font-bold text-white">
                    Non-Cash Coin Ledger &amp; Brackets
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-300">
                    Track your Virtual Coin Balance, enter championship brackets, and inspect every server-validated credit or refund.
                  </p>
                </div>
                <div className="mt-5 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => onNavigateSection('wallet')}
                    className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-amber-400 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-300"
                  >
                    <Coins className="h-3.5 w-3.5" />
                    {wallet ? `Wallet (${wallet.coinBalance.toLocaleString()} Coins)` : 'Open Virtual Wallet'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigateSection('tournaments')}
                    className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-emerald-800/60 bg-[#06150e] px-3.5 py-2 text-xs font-semibold text-slate-200 hover:text-white"
                  >
                    <Trophy className="h-3.5 w-3.5 text-amber-300" />
                    Tournaments
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Card 03 */}
          <div className="flex flex-col justify-between rounded-2xl border border-emerald-900/60 bg-[#091c13] p-6 lg:col-span-5">
            <div>
              <p className="font-mono text-xs font-semibold text-emerald-400">03. Mobile &amp; Native Delivery</p>
              <h3 className="mt-2 flex items-center gap-2 font-display text-xl font-bold text-white">
                <Smartphone className="h-5 w-5 text-emerald-400" />
                Android APK &amp; Cross-Platform Source
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-300">
                Download the hosted Android APK installer directly onto your mobile phone, install the offline-capable PWA, or inspect the Flutter (Android/iOS), Next.js, NestJS, and PostgreSQL 16 deliverables.
              </p>
            </div>
            <div className="mt-5 space-y-4">
              <MobileInstallActions />
              <div className="border-t border-emerald-900/60 pt-3">
                <button
                  type="button"
                  onClick={() => onNavigateSection('docs')}
                  className="text-xs font-semibold text-emerald-400 hover:text-emerald-300"
                >
                  Inspect Architecture, Schema &amp; Flutter Source →
                </button>
              </div>
            </div>
          </div>

          {/* Card 04: FAQ & Help Desk */}
          <div className="flex flex-col justify-between rounded-2xl border border-emerald-900/60 bg-[#091c13] p-6 lg:col-span-7">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-mono text-xs font-semibold text-emerald-300">04. Player Support &amp; FAQs</p>
                  <h3 className="mt-1 font-display text-xl font-bold text-white">
                    Help Desk &amp; Platform Transparency
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigateSection('support')}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-3.5 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25"
                >
                  <HelpCircle className="h-3.5 w-3.5 text-emerald-300" />
                  Open Help &amp; Support
                </button>
              </div>

              <div className="mt-4 divide-y divide-emerald-900/60 border-t border-emerald-900/60">
                {WEBSITE_FAQS.map((item, idx) => {
                  const isOpen = openFaqIdx === idx;
                  return (
                    <div key={item.q} className="py-3">
                      <button
                        type="button"
                        onClick={() => setOpenFaqIdx(isOpen ? -1 : idx)}
                        className="flex w-full items-center justify-between gap-4 text-left text-sm font-semibold text-slate-100 hover:text-emerald-300"
                      >
                        <span>{item.q}</span>
                        <ChevronDown
                          className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${
                            isOpen ? 'rotate-180 text-emerald-400' : ''
                          }`}
                        />
                      </button>
                      {isOpen && (
                        <p className="mt-2 text-xs leading-relaxed text-slate-300">{item.a}</p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-emerald-900/60 pt-3 text-xs text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-emerald-400" />
                Protected by Firestore Rules &amp; Server-Verified Controls
              </span>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => onNavigateSection('admin')}
                  className="font-semibold text-slate-300 hover:text-white"
                >
                  Admin Console →
                </button>
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
