import { useEffect, useMemo, useRef, useState } from 'react';
import { Coins, Lock, RotateCcw, Shuffle, Timer, Trophy, Users } from 'lucide-react';
import { usePlatform } from '../context/PlatformContext.tsx';
import { useSmoothCountdownBar } from '../lib/frameLoop.ts';
import { soundFx } from '../lib/sound.ts';
import type { SignedReceipt } from '../shared/types.ts';

interface PlayingCard {
  rank: string;
  suit: string;
  side?: 'andar' | 'bahar';
}

interface AndarBaharApiResult {
  ok: boolean;
  joker: PlayingCard;
  firstSide: 'andar' | 'bahar';
  dealtCards: Array<{ rank: string; suit: string; side: 'andar' | 'bahar' }>;
  winningSide: 'andar' | 'bahar';
  won: boolean;
  payout: number;
  receipt: SignedReceipt;
}

interface PoolSlipEntry {
  roundId: string;
  pick: 'andar' | 'bahar';
  stake: number;
}

const STAKE_OPTIONS = [0, 25, 50, 100, 250, 500];
const LIVE_POOL_STAKES = [25, 50, 100, 250, 500, 1000];

function CardTile({
  card,
  highlight = false,
  compact = false,
}: {
  card: PlayingCard;
  highlight?: boolean;
  compact?: boolean;
}) {
  const isRed = card.suit === '♥' || card.suit === '♦';
  return (
    <div
      className={`gpu-smooth flex flex-col justify-between rounded-xl border bg-white font-display shadow-md transition-transform duration-150 ${
        compact ? 'h-16 w-12 p-1.5 text-xs' : 'h-24 w-[68px] p-2 text-sm'
      } ${
        highlight
          ? 'scale-105 border-amber-400 ring-2 ring-amber-400 shadow-[0_0_20px_rgba(251,191,36,0.55)]'
          : 'border-slate-300'
      }`}
    >
      <div className={`leading-none font-bold ${isRed ? 'text-rose-600' : 'text-slate-900'}`}>
        {card.rank}
      </div>
      <div
        className={`self-center leading-none ${compact ? 'text-lg' : 'text-2xl'} ${
          isRed ? 'text-rose-600' : 'text-slate-900'
        }`}
      >
        {card.suit}
      </div>
      <div className={`self-end rotate-180 leading-none font-bold ${isRed ? 'text-rose-600' : 'text-slate-900'}`}>
        {card.rank}
      </div>
    </div>
  );
}

function dealLocalPracticeRound(pick: 'andar' | 'bahar') {
  const ranks = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
  const suits = ['♠', '♥', '♦', '♣'];
  const deck: PlayingCard[] = [];
  for (const suit of suits) {
    for (const rank of ranks) deck.push({ rank, suit });
  }
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = deck[i];
    deck[i] = deck[j];
    deck[j] = tmp;
  }
  const joker = deck[0];
  const firstSide: 'andar' | 'bahar' = joker.suit === '♠' || joker.suit === '♣' ? 'andar' : 'bahar';
  const dealtCards: Array<{ rank: string; suit: string; side: 'andar' | 'bahar' }> = [];
  let winningSide: 'andar' | 'bahar' = firstSide;

  for (let i = 1; i < deck.length; i++) {
    const side: 'andar' | 'bahar' =
      (i - 1) % 2 === 0 ? firstSide : firstSide === 'andar' ? 'bahar' : 'andar';
    const card = { ...deck[i], side };
    dealtCards.push(card);
    if (card.rank === joker.rank) {
      winningSide = side;
      break;
    }
  }

  return {
    joker,
    firstSide,
    dealtCards,
    winningSide,
    won: winningSide === pick,
    payout: 0,
  };
}

export function AndarBaharGame({ entryFee }: { entryFee: number }) {
  const {
    user,
    andarBaharRound,
    apiFetch,
    placeAndarBaharPoolBet,
    deductEntryCoins,
    applyServerReceipt,
    openAuthModal,
    showToast,
  } = usePlatform();

  const [tableMode, setTableMode] = useState<'live_pool' | 'quick_deal'>('live_pool');
  const [pick, setPick] = useState<'andar' | 'bahar'>('andar');
  const [stake, setStake] = useState<number>(entryFee > 0 ? entryFee : 50);
  const [joker, setJoker] = useState<PlayingCard>({ rank: 'A', suit: '♠' });
  const [allDealt, setAllDealt] = useState<Array<{ rank: string; suit: string; side: 'andar' | 'bahar' }>>([]);
  const [visibleCount, setVisibleCount] = useState(0);
  const [dealing, setDealing] = useState(false);
  const [placingBet, setPlacingBet] = useState(false);
  const [poolSlip, setPoolSlip] = useState<PoolSlipEntry[]>([]);
  const [resultInfo, setResultInfo] = useState<{
    winningSide: 'andar' | 'bahar';
    won: boolean;
    payout: number;
    pick: 'andar' | 'bahar';
  } | null>(null);
  const [history, setHistory] = useState<Array<{ joker: string; side: 'andar' | 'bahar'; won: boolean }>>([]);

  const rafRef = useRef<number>(0);
  const roundBarRef = useRef<HTMLDivElement | null>(null);
  const lastSettledRoundRef = useRef<string | null>(null);
  const poolSlipRef = useRef<PoolSlipEntry[]>([]);
  poolSlipRef.current = poolSlip;

  const roundDurationSec = andarBaharRound?.roundDurationSec ?? 40;
  useSmoothCountdownBar(
    roundBarRef,
    andarBaharRound?.secondsLeft ?? 0,
    roundDurationSec,
    tableMode === 'live_pool' && Boolean(andarBaharRound && andarBaharRound.secondsLeft > 0),
    andarBaharRound?.roundId
  );

  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const animateDealSequence = (
    cards: Array<{ rank: string; suit: string; side: 'andar' | 'bahar' }>,
    finalMeta: { winningSide: 'andar' | 'bahar'; won: boolean; payout: number; pick: 'andar' | 'bahar'; jokerLabel: string },
    receipt?: SignedReceipt
  ) => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    setAllDealt(cards);
    setVisibleCount(0);
    setResultInfo(null);
    setDealing(true);

    let lastStepTime = performance.now();
    let shown = 0;

    const step = (now: number) => {
      if (now - lastStepTime >= 155) {
        lastStepTime = now;
        shown += 1;
        setVisibleCount(shown);
        soundFx.playMove();

        if (shown >= cards.length) {
          setDealing(false);
          setResultInfo({
            winningSide: finalMeta.winningSide,
            won: finalMeta.won,
            payout: finalMeta.payout,
            pick: finalMeta.pick,
          });
          setHistory((prev) => [{ joker: finalMeta.jokerLabel, side: finalMeta.winningSide, won: finalMeta.won }, ...prev].slice(0, 12));
          if (finalMeta.won) soundFx.playWin();
          else soundFx.playLose();

          if (receipt) {
            void applyServerReceipt(receipt, 'practice', 'ANDAR_BAHAR');
          }
          return;
        }
      }
      rafRef.current = requestAnimationFrame(step);
    };

    rafRef.current = requestAnimationFrame(step);
  };

  // Sync live pool table joker & settlement animation
  useEffect(() => {
    if (tableMode !== 'live_pool' || !andarBaharRound) return;

    if (!dealing && allDealt.length === 0) {
      setJoker(andarBaharRound.joker);
    }

    const settled = andarBaharRound.lastSettled;
    if (settled && settled.roundId !== lastSettledRoundRef.current) {
      const isInitialMount = lastSettledRoundRef.current === null;
      lastSettledRoundRef.current = settled.roundId;

      if (!isInitialMount) {
        const roundBets = poolSlipRef.current.filter((b) => b.roundId === settled.roundId);
        let stakedOnWinner = 0;
        let totalStaked = 0;
        for (const b of roundBets) {
          totalStaked += b.stake;
          if (b.pick === settled.winningSide) stakedOnWinner += b.stake;
        }
        const payout = stakedOnWinner > 0 ? Math.round(stakedOnWinner * 1.95) : 0;
        const won = payout > 0 || (totalStaked === 0 && settled.winningSide === pick);

        setJoker(settled.joker);
        animateDealSequence(settled.dealtCards, {
          winningSide: settled.winningSide,
          won,
          payout,
          pick,
          jokerLabel: `${settled.joker.rank}${settled.joker.suit}`,
        });
        setPoolSlip((prev) => prev.filter((b) => b.roundId === andarBaharRound.roundId));
      } else {
        setJoker(andarBaharRound.joker);
      }
    } else if (!dealing && allDealt.length > 0 && andarBaharRound.secondsLeft >= roundDurationSec - 2) {
      // Clear previous cards cleanly once the next round opens
      setJoker(andarBaharRound.joker);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tableMode, andarBaharRound]);

  const handleLockLivePoolBet = async () => {
    if (!andarBaharRound || placingBet || dealing) return;
    if (!user) {
      openAuthModal('google');
      return;
    }
    if (andarBaharRound.phase !== 'open' || andarBaharRound.secondsLeft <= 3) {
      showToast('Bets locked for this round. Wait for the next 40s deal.', 'info');
      return;
    }
    const safeStake = stake <= 0 ? 50 : stake;
    setPlacingBet(true);
    try {
      const deducted = await deductEntryCoins(
        safeStake,
        'andar_bahar',
        'game_entry',
        `Andar Bahar Live Pool (${pick.toUpperCase()})`
      );
      if (!deducted) return;

      await placeAndarBaharPoolBet(pick, safeStake);
      soundFx.playCoin();
      setPoolSlip((prev) => [...prev, { roundId: andarBaharRound.roundId, pick, stake: safeStake }]);
      showToast(`Locked ${safeStake} Coins on ${pick.toUpperCase()}`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to lock Andar Bahar bet.', 'error');
    } finally {
      setPlacingBet(false);
    }
  };

  const handleDealRound = async () => {
    if (dealing) return;

    if (stake > 0) {
      if (!user) {
        openAuthModal('google');
        return;
      }
      const deducted = await deductEntryCoins(stake, 'andar_bahar', 'game_entry', `Andar Bahar (${pick.toUpperCase()})`);
      if (!deducted) return;

      try {
        const res = await apiFetch<AndarBaharApiResult>('/api/andar-bahar/deal', {
          method: 'POST',
          body: JSON.stringify({ pick, stake }),
        });
        setJoker(res.joker);
        animateDealSequence(
          res.dealtCards,
          {
            winningSide: res.winningSide,
            won: res.won,
            payout: res.payout,
            pick,
            jokerLabel: `${res.joker.rank}${res.joker.suit}`,
          },
          res.receipt
        );
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Unable to deal Andar Bahar round.', 'error');
      }
      return;
    }

    // Free practice round (works signed-in or guest; signed-in awards +25 practice coins on server)
    if (user) {
      try {
        const res = await apiFetch<AndarBaharApiResult>('/api/andar-bahar/deal', {
          method: 'POST',
          body: JSON.stringify({ pick, stake: 0 }),
        });
        setJoker(res.joker);
        animateDealSequence(
          res.dealtCards,
          {
            winningSide: res.winningSide,
            won: res.won,
            payout: res.payout,
            pick,
            jokerLabel: `${res.joker.rank}${res.joker.suit}`,
          },
          res.receipt
        );
        return;
      } catch {
        // Fallback to local deal if guest/offline
      }
    }

    const localRound = dealLocalPracticeRound(pick);
    setJoker(localRound.joker);
    animateDealSequence(localRound.dealtCards, {
      winningSide: localRound.winningSide,
      won: localRound.won,
      payout: 0,
      pick,
      jokerLabel: `${localRound.joker.rank}${localRound.joker.suit}`,
    });
  };

  const visibleCards = allDealt.slice(0, visibleCount);
  const andarCards = visibleCards.filter((c) => c.side === 'andar');
  const baharCards = visibleCards.filter((c) => c.side === 'bahar');

  const currentRoundSlip = useMemo(() => {
    if (!andarBaharRound) return { andar: 0, bahar: 0 };
    let andar = 0;
    let bahar = 0;
    for (const s of poolSlip) {
      if (s.roundId === andarBaharRound.roundId) {
        if (s.pick === 'andar') andar += s.stake;
        else bahar += s.stake;
      }
    }
    return { andar, bahar };
  }, [andarBaharRound, poolSlip]);

  const isLiveLocked =
    tableMode === 'live_pool' &&
    (!andarBaharRound || andarBaharRound.phase !== 'open' || andarBaharRound.secondsLeft <= 3);
  const activeJoker = tableMode === 'live_pool' && !dealing && allDealt.length === 0 && andarBaharRound
    ? andarBaharRound.joker
    : joker;

  return (
    <div className="space-y-4">
      {/* Mode Switch Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-900/60 bg-[#091c13] px-4 py-3">
        <div className="flex items-center gap-1 rounded-lg border border-emerald-900/60 bg-[#05120c] p-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => {
              setTableMode('live_pool');
              if (stake === 0) setStake(50);
              setAllDealt([]);
              setVisibleCount(0);
              setResultInfo(null);
            }}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 transition-colors ${
              tableMode === 'live_pool' ? 'bg-emerald-500 text-slate-950' : 'text-slate-300 hover:text-white'
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            Live Pool Table (40s)
          </button>
          <button
            type="button"
            onClick={() => {
              setTableMode('quick_deal');
              setAllDealt([]);
              setVisibleCount(0);
              setResultInfo(null);
            }}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 transition-colors ${
              tableMode === 'quick_deal' ? 'bg-emerald-400 text-slate-950' : 'text-slate-300 hover:text-white'
            }`}
          >
            <Shuffle className="h-3.5 w-3.5" />
            Quick Deal / Practice
          </button>
        </div>

        {tableMode === 'live_pool' && andarBaharRound && (
          <div className="flex items-center gap-3 font-mono text-xs tabular-nums">
            <span className="text-slate-400">Round {andarBaharRound.roundId}</span>
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-800/60 bg-[#05120c] px-3 py-1 font-bold text-white">
              {isLiveLocked ? (
                <Lock className="h-3.5 w-3.5 text-amber-400" />
              ) : (
                <Timer className="h-3.5 w-3.5 text-emerald-400" />
              )}
              {andarBaharRound.secondsLeft}s · {isLiveLocked ? 'Locked' : 'Open'}
            </span>
          </div>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        {/* Classic Andar Bahar Felt Table */}
        <div className="rounded-2xl border border-emerald-800/70 bg-gradient-to-b from-[#0b3327] via-[#07261d] to-[#051a14] p-5 shadow-2xl">
          {tableMode === 'live_pool' && (
            <div className="mb-4 h-1.5 w-full overflow-hidden rounded-full bg-black/40">
              <div
                ref={roundBarRef}
                className={`gpu-bar h-full w-full ${isLiveLocked ? 'bg-amber-400' : 'bg-emerald-400'}`}
              />
            </div>
          )}

          {/* Joker Center Header */}
          <div className="flex flex-col items-center justify-center rounded-xl border border-emerald-700/50 bg-black/25 p-4">
            <p className="font-mono text-xs font-semibold text-amber-300">
              Joker (Middle Card)
            </p>
            <div className="mt-3 flex items-center gap-4">
              <CardTile card={activeJoker} highlight={Boolean(resultInfo)} />
            </div>
            <p className="mt-2.5 text-xs text-emerald-100/80">
              {dealing
                ? `Dealing cards... (${visibleCount}/${allDealt.length})`
                : resultInfo
                  ? `Matched ${activeJoker.rank} on ${resultInfo.winningSide.toUpperCase()}!`
                  : tableMode === 'live_pool'
                    ? 'Place your coins before timer locks — lowest pool side wins!'
                    : 'Choose Andar or Bahar and deal cards'}
            </p>
          </div>

          {/* Andar vs Bahar Dealing Zones */}
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            {/* ANDAR ZONE */}
            <div
              className={`rounded-xl border p-4 transition-colors ${
                resultInfo?.winningSide === 'andar'
                  ? 'border-amber-400 bg-amber-500/15'
                  : pick === 'andar'
                    ? 'border-emerald-400/70 bg-emerald-500/10'
                    : 'border-emerald-800/70 bg-black/20'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-display text-base font-bold text-white">ANDAR (Inside)</span>
                <span className="font-mono text-xs tabular-nums text-emerald-200">
                  {tableMode === 'live_pool' && andarBaharRound
                    ? `Pool ${andarBaharRound.andarPoolCoins.toLocaleString()}`
                    : `${andarCards.length} cards`}
                </span>
              </div>
              {currentRoundSlip.andar > 0 && (
                <p className="mt-1 font-mono text-[11px] font-semibold tabular-nums text-amber-300">
                  Your Bet: {currentRoundSlip.andar.toLocaleString()} Coins
                </p>
              )}
              <div className="mt-3 flex min-h-[76px] flex-wrap items-center gap-2">
                {andarCards.length === 0 ? (
                  <span className="text-xs text-emerald-200/50">Waiting for cards...</span>
                ) : (
                  andarCards.map((c, idx) => {
                    const isMatch =
                      !dealing &&
                      resultInfo?.winningSide === 'andar' &&
                      idx === andarCards.length - 1 &&
                      c.rank === activeJoker.rank;
                    return <CardTile key={`a-${idx}`} card={c} compact highlight={isMatch} />;
                  })
                )}
              </div>
            </div>

            {/* BAHAR ZONE */}
            <div
              className={`rounded-xl border p-4 transition-colors ${
                resultInfo?.winningSide === 'bahar'
                  ? 'border-amber-400 bg-amber-500/15'
                  : pick === 'bahar'
                    ? 'border-rose-400/70 bg-rose-500/10'
                    : 'border-emerald-800/70 bg-black/20'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-display text-base font-bold text-white">BAHAR (Outside)</span>
                <span className="font-mono text-xs tabular-nums text-emerald-200">
                  {tableMode === 'live_pool' && andarBaharRound
                    ? `Pool ${andarBaharRound.baharPoolCoins.toLocaleString()}`
                    : `${baharCards.length} cards`}
                </span>
              </div>
              {currentRoundSlip.bahar > 0 && (
                <p className="mt-1 font-mono text-[11px] font-semibold tabular-nums text-amber-300">
                  Your Bet: {currentRoundSlip.bahar.toLocaleString()} Coins
                </p>
              )}
              <div className="mt-3 flex min-h-[76px] flex-wrap items-center gap-2">
                {baharCards.length === 0 ? (
                  <span className="text-xs text-emerald-200/50">Waiting for cards...</span>
                ) : (
                  baharCards.map((c, idx) => {
                    const isMatch =
                      !dealing &&
                      resultInfo?.winningSide === 'bahar' &&
                      idx === baharCards.length - 1 &&
                      c.rank === activeJoker.rank;
                    return <CardTile key={`b-${idx}`} card={c} compact highlight={isMatch} />;
                  })
                )}
              </div>
            </div>
          </div>

          {/* Result Banner */}
          {resultInfo && (
            <div
              className={`mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3.5 text-sm ${
                resultInfo.won
                  ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-100'
                  : 'border-rose-500/40 bg-rose-500/15 text-rose-100'
              }`}
            >
              <span className="inline-flex items-center gap-2 font-display font-bold">
                <Trophy className={`h-4 w-4 ${resultInfo.won ? 'text-amber-300' : 'text-rose-300'}`} />
                {resultInfo.won
                  ? `Won on ${resultInfo.winningSide.toUpperCase()}!`
                  : `Matched on ${resultInfo.winningSide.toUpperCase()} — Try next deal`}
              </span>
              <span className="font-mono text-xs font-bold tabular-nums">
                {resultInfo.payout > 0 ? `+${resultInfo.payout} Virtual Coins` : resultInfo.won ? 'Practice Win' : '0 Coins'}
              </span>
            </div>
          )}
        </div>

        {/* Side Picker & Stake Control Panel */}
        <div className="flex flex-col justify-between gap-5 rounded-xl border border-emerald-900/60 bg-[#091c13] p-5">
          <div className="space-y-5">
            <div>
              <h3 className="font-display text-lg font-bold text-white">Place Your Call</h3>
              <p className="mt-1 text-xs text-slate-400">
                {tableMode === 'live_pool'
                  ? '40s multiplayer pool settlement: side with lower total stakes wins (1.95x).'
                  : 'Pick Andar or Bahar (1.95x virtual coin reward), or choose Free Practice.'}
              </p>
            </div>

            {/* Andar / Bahar Buttons */}
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                disabled={dealing || placingBet}
                onClick={() => setPick('andar')}
                className={`gpu-smooth rounded-xl border py-3.5 text-center font-display text-sm font-bold transition-all active:scale-95 ${
                  pick === 'andar'
                    ? 'border-emerald-400 bg-emerald-500 text-slate-950 shadow-lg'
                    : 'border-emerald-800/60 bg-[#06150e] text-slate-200 hover:border-emerald-500/50'
                }`}
              >
                ANDAR
              </button>
              <button
                type="button"
                disabled={dealing || placingBet}
                onClick={() => setPick('bahar')}
                className={`gpu-smooth rounded-xl border py-3.5 text-center font-display text-sm font-bold transition-all active:scale-95 ${
                  pick === 'bahar'
                    ? 'border-rose-400 bg-rose-500 text-white shadow-lg'
                    : 'border-emerald-800/60 bg-[#06150e] text-slate-200 hover:border-rose-500/50'
                }`}
              >
                BAHAR
              </button>
            </div>

            {/* Virtual Coin Stake Selector */}
            <div>
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-300">
                  <Coins className="h-3.5 w-3.5 text-amber-400" />
                  Virtual Coin Stake
                </span>
                <span className="font-mono tabular-nums text-amber-300">
                  {stake === 0 && tableMode === 'quick_deal' ? 'Free Practice' : `${stake <= 0 ? 50 : stake} Coins`}
                </span>
              </div>
              <div className="mt-2.5 grid grid-cols-3 gap-2">
                {(tableMode === 'live_pool' ? LIVE_POOL_STAKES : STAKE_OPTIONS).map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    disabled={dealing || placingBet}
                    onClick={() => setStake(amt)}
                    className={`rounded-lg border py-2 font-mono text-xs font-semibold tabular-nums transition-colors ${
                      stake === amt
                        ? 'border-amber-400 bg-amber-400/20 text-amber-200'
                        : 'border-emerald-900/60 bg-[#06150e] text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    {amt === 0 ? 'Free' : amt}
                  </button>
                ))}
              </div>
            </div>

            {/* Recent Deals History */}
            {(tableMode === 'live_pool' ? andarBaharRound?.history?.length : history.length) ? (
              <div>
                <p className="font-mono text-[11px] font-semibold text-slate-400">Recent Deals</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {tableMode === 'live_pool' && andarBaharRound
                    ? andarBaharRound.history.slice(0, 12).map((item) => (
                        <span
                          key={item.roundId}
                          className={`rounded-md border px-2 py-1 font-mono text-[11px] font-bold ${
                            item.winningSide === 'andar'
                              ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                              : 'border-rose-500/40 bg-rose-500/15 text-rose-300'
                          }`}
                        >
                          {item.winningSide === 'andar' ? 'A' : 'B'} · {item.joker.rank}
                          {item.joker.suit}
                        </span>
                      ))
                    : history.map((item, idx) => (
                        <span
                          key={idx}
                          className={`rounded-md border px-2 py-1 font-mono text-[11px] font-bold ${
                            item.side === 'andar'
                              ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                              : 'border-rose-500/40 bg-rose-500/15 text-rose-300'
                          }`}
                        >
                          {item.side === 'andar' ? 'A' : 'B'} · {item.joker}
                        </span>
                      ))}
                </div>
              </div>
            ) : null}
          </div>

          <div className="space-y-2.5 border-t border-emerald-900/60 pt-4">
            {tableMode === 'live_pool' ? (
              <button
                type="button"
                disabled={dealing || placingBet || isLiveLocked}
                onClick={() => void handleLockLivePoolBet()}
                className="gpu-smooth inline-flex w-full items-center justify-center gap-2 rounded-xl bg-amber-400 px-4 py-3 text-sm font-bold text-slate-950 transition-all hover:bg-amber-300 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Coins className="h-4 w-4" />
                {placingBet
                  ? 'Locking Bet...'
                  : isLiveLocked
                    ? 'Round Locked — Dealing Soon'
                    : `Lock ${stake <= 0 ? 50 : stake} Coins on ${pick.toUpperCase()}`}
              </button>
            ) : (
              <button
                type="button"
                disabled={dealing}
                onClick={handleDealRound}
                className="gpu-smooth inline-flex w-full items-center justify-center gap-2 rounded-xl bg-amber-400 px-4 py-3 text-sm font-bold text-slate-950 transition-all hover:bg-amber-300 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Shuffle className="h-4 w-4" />
                {dealing
                  ? 'Dealing Cards...'
                  : `Deal Cards (${pick.toUpperCase()} · ${stake === 0 ? 'Free' : `${stake} Coins`})`}
              </button>
            )}

            {resultInfo && !dealing && (
              <button
                type="button"
                onClick={() => {
                  setAllDealt([]);
                  setVisibleCount(0);
                  setResultInfo(null);
                }}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-emerald-800/60 bg-slate-800/70 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Clear Table
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
