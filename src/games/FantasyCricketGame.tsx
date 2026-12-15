import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Crown,
  Radio,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Swords,
  Trophy,
  Users,
  Wand2,
} from 'lucide-react';
import { GamePlayModeBar, type PlayMode } from '../components/GamePlayModeBar.tsx';
import { MultiplayerRoomBar } from '../components/MultiplayerRoomBar.tsx';
import { usePlatform } from '../context/PlatformContext.tsx';
import { soundFx } from '../lib/sound.ts';
import {
  FANTASY_MAX_CREDITS,
  FANTASY_MAX_PER_TEAM,
  FANTASY_MAX_PLAYERS,
  getEffectiveRoleMins,
  pickBalancedFantasyXI,
  scoreFantasySquad,
  validateFantasySquad,
} from '../shared/fantasyCricket.ts';
import type {
  FantasyH2HState,
  FantasyRole,
  RealCricketMatchDetail,
  RealCricketMatchSummary,
  SignedReceipt,
} from '../shared/types.ts';

type RoleFilter = 'ALL' | FantasyRole;
type LiveViewTab = 'h2h' | 'scorecard';

const ROLE_LABELS: Record<FantasyRole, string> = {
  WK: 'WK',
  BAT: 'BAT',
  AR: 'AR',
  BOWL: 'BOWL',
};

export function FantasyCricketGame({ entryFee }: { entryFee: number }) {
  const {
    user,
    activeRoom,
    pendingInviteRoomCode,
    sendWs,
    apiFetch,
    deductEntryCoins,
    applyServerReceipt,
    showToast,
    openAuthModal,
  } = usePlatform();

  const isFantasyRoom = Boolean(activeRoom && activeRoom.gameId === 'fantasy_cricket');
  const room = isFantasyRoom ? activeRoom! : null;
  const h2hState = room?.gameState as unknown as FantasyH2HState | undefined;

  const [mode, setMode] = useState<PlayMode>(() =>
    isFantasyRoom || pendingInviteRoomCode ? 'online' : 'online'
  );

  // Real cricket matches + selected live match detail
  const [matches, setMatches] = useState<RealCricketMatchSummary[]>([]);
  const [selectedMatchKey, setSelectedMatchKey] = useState<{ leagueId: string; eventId: string } | null>(null);
  const [matchDetail, setMatchDetail] = useState<RealCricketMatchDetail | null>(null);
  const [loadingMatches, setLoadingMatches] = useState(true);
  const [refreshingLive, setRefreshingLive] = useState(false);

  // Dream11 Squad Builder state
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('ALL');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [captainId, setCaptainId] = useState<string>('');
  const [viceCaptainId, setViceCaptainId] = useState<string>('');
  const [liveViewTab, setLiveViewTab] = useState<LiveViewTab>('h2h');

  // Bot / Solo H2H state (when playing vs Arena Bot on real cricket score)
  const [botH2HSquads, setBotH2HSquads] = useState<{
    matchEventId: string;
    userSquad: { playerIds: string[]; captainId: string; viceCaptainId: string };
    botSquad: { playerIds: string[]; captainId: string; viceCaptainId: string };
    settled: boolean;
    paidCoinsResult?: { won: boolean; netCoins: number };
  } | null>(null);
  const [settlingBot, setSettlingBot] = useState(false);

  useEffect(() => {
    if (isFantasyRoom || pendingInviteRoomCode) {
      setMode('online');
    }
  }, [isFantasyRoom, pendingInviteRoomCode]);

  const loadMatches = useCallback(async (force = false) => {
    setLoadingMatches(true);
    try {
      const resp = await fetch(`/api/fantasy/matches${force ? '?refresh=1' : ''}`, { cache: 'no-store' });
      const data = (await resp.json()) as { ok?: boolean; matches?: RealCricketMatchSummary[] };
      if (data.matches && data.matches.length > 0) {
        setMatches(data.matches);
        setSelectedMatchKey((curr) => {
          if (curr && data.matches!.some((m) => m.eventId === curr.eventId)) return curr;
          return { leagueId: data.matches![0].leagueId, eventId: data.matches![0].eventId };
        });
      }
    } catch {
      // ignore transient fetch error
    } finally {
      setLoadingMatches(false);
    }
  }, []);

  const loadMatchDetail = useCallback(async (leagueId?: string, eventId?: string, force = false) => {
    if (force) setRefreshingLive(true);
    try {
      const qs = new URLSearchParams();
      if (leagueId) qs.set('leagueId', leagueId);
      if (eventId) qs.set('eventId', eventId);
      if (force) qs.set('refresh', '1');
      const resp = await fetch(`/api/fantasy/match?${qs.toString()}`, { cache: 'no-store' });
      const data = (await resp.json()) as { ok?: boolean; match?: RealCricketMatchDetail };
      if (data.match) {
        setMatchDetail(data.match);
      }
    } catch {
      // ignore transient error
    } finally {
      setRefreshingLive(false);
    }
  }, []);

  useEffect(() => {
    void loadMatches(false);
  }, [loadMatches]);

  // Keep selected match locked to H2H room if room already chose one
  useEffect(() => {
    if (mode === 'online' && h2hState?.leagueId && h2hState?.eventId) {
      setSelectedMatchKey({ leagueId: h2hState.leagueId, eventId: h2hState.eventId });
    }
  }, [mode, h2hState?.leagueId, h2hState?.eventId]);

  useEffect(() => {
    if (!selectedMatchKey) return;
    void loadMatchDetail(selectedMatchKey.leagueId, selectedMatchKey.eventId, false);
  }, [selectedMatchKey, loadMatchDetail]);

  // Poll real cricket scores every 12 seconds for live updates
  useEffect(() => {
    if (!selectedMatchKey) return;
    const timer = setInterval(() => {
      void loadMatchDetail(selectedMatchKey.leagueId, selectedMatchKey.eventId, true);
      if (mode === 'online' && room && room.status !== 'completed' && h2hState?.eventId) {
        sendWs('fantasy:refresh_live', { roomCode: room.roomCode });
      }
    }, 12_000);
    return () => clearInterval(timer);
  }, [selectedMatchKey, loadMatchDetail, mode, room, h2hState?.eventId, sendWs]);

  // Reset draft if match changes and user hasn't locked
  useEffect(() => {
    if (!matchDetail) return;
    setSelectedIds((prev) => prev.filter((id) => matchDetail.players.some((p) => p.id === id)));
  }, [matchDetail]);

  const myPlayer = room?.players.find((p) => p.uid === user?.uid);
  const mySeat = myPlayer?.seat ?? -1;
  const oppSeat = mySeat === 0 ? 1 : 0;
  const oppPlayer = room?.players.find((p) => p.seat === oppSeat);

  const onlineMyLockedSquad = mySeat >= 0 ? h2hState?.squads?.[mySeat] : undefined;
  const onlineOppLockedSquad = mySeat >= 0 ? h2hState?.squads?.[oppSeat] : undefined;
  const bothOnlineLocked = Boolean(onlineMyLockedSquad && onlineOppLockedSquad);

  const pool = matchDetail?.players || [];
  const selectedPlayers = useMemo(
    () => pool.filter((p) => selectedIds.includes(p.id)),
    [pool, selectedIds]
  );
  const creditsUsed = useMemo(
    () => Number(selectedPlayers.reduce((sum, p) => sum + p.credits, 0).toFixed(1)),
    [selectedPlayers]
  );
  const creditsLeft = Number((FANTASY_MAX_CREDITS - creditsUsed).toFixed(1));

  const roleCounts = useMemo(() => {
    const counts: Record<FantasyRole, number> = { WK: 0, BAT: 0, AR: 0, BOWL: 0 };
    selectedPlayers.forEach((p) => {
      counts[p.role] += 1;
    });
    return counts;
  }, [selectedPlayers]);

  const roleMins = useMemo(() => getEffectiveRoleMins(pool), [pool]);

  const teamSplit = useMemo(() => {
    if (!matchDetail) return { a: 0, b: 0 };
    let a = 0;
    let b = 0;
    for (const p of selectedPlayers) {
      if (p.teamAbbr === matchDetail.teamAAbbr) a += 1;
      else b += 1;
    }
    return { a, b };
  }, [selectedPlayers, matchDetail]);

  const validation = useMemo(
    () => validateFantasySquad(selectedIds, captainId, viceCaptainId, pool),
    [selectedIds, captainId, viceCaptainId, pool]
  );

  const filteredPool = useMemo(() => {
    if (roleFilter === 'ALL') return pool;
    return pool.filter((p) => p.role === roleFilter);
  }, [pool, roleFilter]);

  const handleSelectMatch = (m: RealCricketMatchSummary) => {
    if (mode === 'online' && room && h2hState?.eventId && Object.keys(h2hState.squads || {}).length > 0 && m.eventId !== h2hState.eventId) {
      showToast('Match is locked for this H2H room once a squad is submitted.', 'info');
      return;
    }
    setSelectedMatchKey({ leagueId: m.leagueId, eventId: m.eventId });
    setSelectedIds([]);
    setCaptainId('');
    setViceCaptainId('');
    setBotH2HSquads(null);
    if (mode === 'online' && room && room.hostUid === user?.uid) {
      sendWs('fantasy:select_match', {
        roomCode: room.roomCode,
        leagueId: m.leagueId,
        eventId: m.eventId,
      });
    }
  };

  const togglePlayer = (id: string) => {
    if (mode === 'online' && onlineMyLockedSquad) return;
    if (mode === 'bot' && botH2HSquads) return;

    const target = pool.find((p) => p.id === id);
    if (!target) return;

    if (selectedIds.includes(id)) {
      soundFx.playClick();
      setSelectedIds((prev) => prev.filter((x) => x !== id));
      if (captainId === id) setCaptainId('');
      if (viceCaptainId === id) setViceCaptainId('');
      return;
    }

    if (selectedIds.length >= FANTASY_MAX_PLAYERS) {
      showToast('11 players already selected. Remove one to swap.', 'info');
      return;
    }

    if (creditsUsed + target.credits > FANTASY_MAX_CREDITS + 0.01) {
      showToast(`Not enough credits! Only ${creditsLeft.toFixed(1)} Cr left.`, 'error');
      return;
    }

    const sameTeamCount = selectedPlayers.filter((p) => p.teamAbbr === target.teamAbbr).length;
    const distinctTeams = new Set(pool.map((p) => p.teamAbbr)).size;
    if (distinctTeams >= 2 && sameTeamCount >= FANTASY_MAX_PER_TEAM) {
      showToast(`Dream11 rule: Max ${FANTASY_MAX_PER_TEAM} players allowed from ${target.teamAbbr}.`, 'error');
      return;
    }

    soundFx.playClick();
    setSelectedIds((prev) => {
      const next = [...prev, id];
      if (!captainId) setCaptainId(id);
      else if (!viceCaptainId && id !== captainId) setViceCaptainId(id);
      return next;
    });
  };

  const handleAutoPick = () => {
    const picked = pickBalancedFantasyXI(pool, Math.floor(Math.random() * 50));
    if (!picked) {
      showToast('Unable to auto-pick from this squad pool.', 'error');
      return;
    }
    soundFx.playMove();
    setSelectedIds(picked.playerIds);
    setCaptainId(picked.captainId);
    setViceCaptainId(picked.viceCaptainId);
  };

  const handleClearSquad = () => {
    setSelectedIds([]);
    setCaptainId('');
    setViceCaptainId('');
  };

  const handleLockH2HSquad = () => {
    if (!matchDetail) return;
    if (!validation.ok) {
      showToast(validation.error || 'Complete your 11-player Dream11 squad first.', 'error');
      return;
    }

    if (mode === 'online') {
      if (!user) {
        openAuthModal('phone');
        showToast('Sign in to play Head-to-Head Fantasy Cricket.', 'error');
        return;
      }
      if (!room) {
        showToast('Create or join an H2H Room Code above first!', 'info');
        return;
      }
      soundFx.playCoin();
      sendWs('fantasy:lock_squad', {
        roomCode: room.roomCode,
        leagueId: matchDetail.leagueId,
        eventId: matchDetail.eventId,
        playerIds: selectedIds,
        captainId,
        viceCaptainId,
      });
      return;
    }

    // H2H vs Arena Bot on real live cricket score
    const botPick = pickBalancedFantasyXI(pool, Math.floor(Math.random() * 40) + 5);
    if (!botPick) {
      showToast('Need at least 11 players in match pool.', 'error');
      return;
    }
    soundFx.playCoin();
    setBotH2HSquads({
      matchEventId: matchDetail.eventId,
      userSquad: { playerIds: selectedIds, captainId, viceCaptainId },
      botSquad: botPick,
      settled: false,
    });
  };

  const handleBotCoinSettle = async () => {
    if (!botH2HSquads || !matchDetail) return;
    if (!user) {
      openAuthModal('phone');
      showToast('Sign in to play coin contests or use Free H2H!', 'info');
      return;
    }
    setSettlingBot(true);
    try {
      const ok = await deductEntryCoins(entryFee, 'fantasy_cricket', 'game_entry', `Fantasy H2H (${matchDetail.title})`);
      if (!ok) {
        setSettlingBot(false);
        return;
      }
      const res = await apiFetch<{
        ok: boolean;
        totalPoints: number;
        opponentPoints: number;
        receipt: SignedReceipt;
      }>('/api/fantasy/submit', {
        method: 'POST',
        body: JSON.stringify({
          playerIds: botH2HSquads.userSquad.playerIds,
          captainId: botH2HSquads.userSquad.captainId,
          viceCaptainId: botH2HSquads.userSquad.viceCaptainId,
          entryFee,
          leagueId: matchDetail.leagueId,
          eventId: matchDetail.eventId,
        }),
      });
      await applyServerReceipt(res.receipt, 'practice', 'FANTASY_H2H');
      setBotH2HSquads((prev) =>
        prev
          ? {
              ...prev,
              settled: true,
              paidCoinsResult: { won: res.receipt.won, netCoins: res.receipt.netCoins },
            }
          : null
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to settle Fantasy H2H.', 'error');
    } finally {
      setSettlingBot(false);
    }
  };

  const botLiveScores = useMemo(() => {
    if (mode !== 'bot' || !botH2HSquads || !matchDetail) return null;
    const mine = scoreFantasySquad({ ...botH2HSquads.userSquad, lockedAt: 0 }, matchDetail.players);
    const bot = scoreFantasySquad({ ...botH2HSquads.botSquad, lockedAt: 0 }, matchDetail.players);
    return { mine, bot };
  }, [mode, botH2HSquads, matchDetail]);

  const activeMyLiveScore =
    mode === 'online' && mySeat >= 0
      ? h2hState?.liveScores?.[mySeat] || (onlineMyLockedSquad ? scoreFantasySquad(onlineMyLockedSquad, pool) : null)
      : botLiveScores?.mine || null;

  const activeOppLiveScore =
    mode === 'online' && mySeat >= 0
      ? h2hState?.liveScores?.[oppSeat] || (onlineOppLockedSquad ? scoreFantasySquad(onlineOppLockedSquad, pool) : null)
      : botLiveScores?.bot || null;

  const showLiveH2HBoard =
    (mode === 'online' && Boolean(onlineMyLockedSquad)) ||
    (mode === 'bot' && Boolean(botH2HSquads));

  const diffPts =
    activeMyLiveScore && activeOppLiveScore
      ? Number((activeMyLiveScore.totalPoints - activeOppLiveScore.totalPoints).toFixed(1))
      : 0;

  return (
    <div className="space-y-5">
      {/* Mode Switcher: Online 2P Head-to-Head vs Bot H2H */}
      <GamePlayModeBar
        mode={mode}
        onModeChange={(next) => {
          if (next === 'offline') return;
          setMode(next);
          setBotH2HSquads(null);
        }}
        showOffline={false}
        onlineLabel="2P Head-to-Head"
        botLabel="H2H vs Arena Bot"
        onRestartLocal={() => {
          setBotH2HSquads(null);
          handleClearSquad();
        }}
      />

      {mode === 'online' && (
        <MultiplayerRoomBar
          gameId="fantasy_cricket"
          entryFee={entryFee}
          playerCount={2}
          stakeOptions={[0, 25, 50, 100, 250, 500]}
          allowPractice={false}
          requireCoins={false}
        />
      )}

      {/* Real Cricket Matches Strip (Live & Scheduled from ESPN Feed) */}
      <div className="rounded-xl border border-emerald-900/60 bg-[#091c13] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Radio className="h-4 w-4 text-emerald-400" />
            <h3 className="font-display text-sm font-bold text-white">
              Real Live Cricket Matches (Dream11 Scoring)
            </h3>
          </div>
          <button
            type="button"
            onClick={() => {
              void loadMatches(true);
              if (selectedMatchKey) {
                void loadMatchDetail(selectedMatchKey.leagueId, selectedMatchKey.eventId, true);
              }
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-800/60 bg-[#06150e] px-2.5 py-1 text-xs font-semibold text-emerald-300 hover:border-emerald-500/60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshingLive || loadingMatches ? 'animate-spin' : ''}`} />
            Refresh Live Feed
          </button>
        </div>

        <div className="mt-3 flex gap-3 overflow-x-auto pb-1">
          {matches.slice(0, 10).map((m) => {
            const isSelected = selectedMatchKey?.eventId === m.eventId;
            return (
              <button
                key={m.eventId}
                type="button"
                onClick={() => handleSelectMatch(m)}
                className={`min-w-[235px] shrink-0 rounded-xl border p-3 text-left transition-colors ${
                  isSelected
                    ? 'border-emerald-400 bg-emerald-500/15'
                    : 'border-emerald-900/60 bg-[#05120c] hover:border-emerald-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[10px]">
                  <span className="truncate font-mono text-slate-400">{m.leagueName}</span>
                  <span
                    className={`shrink-0 font-mono font-bold uppercase ${
                      m.state === 'in'
                        ? 'text-emerald-400'
                        : m.state === 'post'
                          ? 'text-amber-300'
                          : 'text-slate-400'
                    }`}
                  >
                    {m.state === 'in' ? '● LIVE' : m.state === 'post' ? 'RESULT' : 'UPCOMING'}
                  </span>
                </div>
                <div className="mt-2 space-y-1 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-white">{m.teamAAbbr}</span>
                    <span className="truncate font-mono text-amber-300">{m.teamAScore}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-white">{m.teamBAbbr}</span>
                    <span className="truncate font-mono text-emerald-300">{m.teamBScore}</span>
                  </div>
                </div>
                <p className="mt-1.5 truncate text-[11px] text-slate-400">
                  {m.statusSummary || m.statusDetail}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected Real Match Live Score Banner */}
      {matchDetail && (
        <div className="rounded-xl border border-emerald-900/60 bg-[#091c13] p-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="font-mono text-[11px] font-semibold text-emerald-400">
                {matchDetail.leagueName} · {matchDetail.source === 'espn_live' ? 'Real Live Cricket Data' : 'Server Cricket Feed'}
              </p>
              <h2 className="mt-0.5 font-display text-lg font-bold text-white sm:text-xl">
                {matchDetail.teamA} ({matchDetail.teamAScore}) vs {matchDetail.teamB} ({matchDetail.teamBScore})
              </h2>
              <p className="mt-0.5 text-xs text-amber-300">
                {matchDetail.statusSummary || matchDetail.statusDetail}
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <span
                className={`rounded-lg border px-2.5 py-1 font-mono font-bold uppercase ${
                  matchDetail.state === 'in'
                    ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-300'
                    : matchDetail.state === 'post'
                      ? 'border-amber-400/50 bg-amber-400/15 text-amber-300'
                      : 'border-slate-700 bg-slate-800/60 text-slate-300'
                }`}
              >
                {matchDetail.state === 'in' ? 'Match Live' : matchDetail.state === 'post' ? 'Full Time' : 'Scheduled'}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* LIVE HEAD-TO-HEAD SCOREBOARD & RESULT PANEL (shown once user locks XI) */}
      {showLiveH2HBoard && matchDetail && (
        <div className="space-y-4 rounded-2xl border border-emerald-500/40 bg-[#091c13] p-5 shadow-xl">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-emerald-900/60 pb-4">
            <div className="flex items-center gap-2">
              <Swords className="h-5 w-5 text-amber-300" />
              <div>
                <h3 className="font-display text-base font-bold text-white">
                  Head-to-Head Live Scorecard {room ? `· Room ${room.roomCode}` : '· vs Arena Bot'}
                </h3>
                <p className="text-xs text-slate-400">
                  {h2hState?.lastEvent || 'Points update automatically every 12 seconds from real cricket scores.'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  void loadMatchDetail(matchDetail.leagueId, matchDetail.eventId, true);
                  if (mode === 'online' && room) sendWs('fantasy:refresh_live', { roomCode: room.roomCode });
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-800/60 bg-[#05120c] px-3 py-1.5 text-xs font-semibold text-emerald-300 hover:border-emerald-400"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${refreshingLive ? 'animate-spin' : ''}`} />
                Sync Live Points
              </button>

              {mode === 'online' && room && room.status === 'active' && bothOnlineLocked && (
                <button
                  type="button"
                  onClick={() => sendWs('fantasy:settle_live', { roomCode: room.roomCode })}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-300"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {h2hState?.settleVotes?.includes(mySeat)
                    ? 'Waiting Opponent Confirm (1/2)'
                    : 'Settle on Live Score'}
                </button>
              )}

              {mode === 'bot' && botH2HSquads && !botH2HSquads.settled && entryFee > 0 && (
                <button
                  type="button"
                  disabled={settlingBot}
                  onClick={handleBotCoinSettle}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-300 disabled:opacity-50"
                >
                  <Trophy className="h-3.5 w-3.5" />
                  {settlingBot ? 'Settling...' : `Play Coin Contest (${entryFee} Coins)`}
                </button>
              )}
            </div>
          </div>

          {/* Side-by-side Live Score Comparison */}
          <div className="grid gap-4 rounded-xl border border-emerald-900/60 bg-[#05120c] p-4 sm:grid-cols-3 sm:items-center">
            <div>
              <p className="text-xs text-slate-400">Your Dream11 XI</p>
              <p className="mt-0.5 font-display text-sm font-bold text-white">
                {user?.displayName || 'You'}
              </p>
              <p className="mt-1 font-mono text-3xl font-extrabold tabular-nums text-amber-300">
                {activeMyLiveScore ? activeMyLiveScore.totalPoints : 0} <span className="text-xs font-normal text-slate-400">pts</span>
              </p>
            </div>

            <div className="text-center">
              {room?.status === 'completed' ? (
                <div className="inline-flex flex-col items-center gap-1 rounded-xl border border-amber-400/50 bg-amber-400/15 px-4 py-2">
                  <Crown className="h-5 w-5 text-amber-300" />
                  <span className="font-mono text-xs font-bold text-amber-200">
                    {room.winnerUid === user?.uid
                      ? `YOU WON ${room.potCoins > 0 ? `+${Math.round(room.potCoins * 0.9)} Coins` : 'H2H!'}`
                      : room.winnerUid === 'draw'
                        ? 'H2H TIED (REFUNDED)'
                        : `${oppPlayer?.displayName || 'Opponent'} WON`}
                  </span>
                </div>
              ) : botH2HSquads?.paidCoinsResult ? (
                <div className="inline-flex flex-col items-center gap-1 rounded-xl border border-emerald-400/50 bg-emerald-500/15 px-4 py-2">
                  <Trophy className="h-5 w-5 text-amber-300" />
                  <span className="font-mono text-xs font-bold text-emerald-200">
                    {botH2HSquads.paidCoinsResult.won
                      ? `WON +${botH2HSquads.paidCoinsResult.netCoins} Coins!`
                      : 'Bot Scored Higher'}
                  </span>
                </div>
              ) : (
                <div className="space-y-1">
                  <p className="font-mono text-xs font-bold text-slate-400">HEAD TO HEAD</p>
                  <p
                    className={`font-mono text-sm font-bold ${
                      !activeOppLiveScore
                        ? 'text-slate-400'
                        : diffPts > 0
                          ? 'text-emerald-400'
                          : diffPts < 0
                            ? 'text-rose-400'
                            : 'text-amber-300'
                    }`}
                  >
                    {!activeOppLiveScore
                      ? 'Waiting for Opponent XI...'
                      : diffPts > 0
                        ? `Leading by +${diffPts} pts`
                        : diffPts < 0
                          ? `Trailing by ${diffPts} pts`
                          : 'Scores Level!'}
                  </p>
                </div>
              )}
            </div>

            <div className="sm:text-right">
              <p className="text-xs text-slate-400">Opponent Dream11 XI</p>
              <p className="mt-0.5 font-display text-sm font-bold text-white">
                {mode === 'bot' ? 'Arena Bot XI' : oppPlayer?.displayName || 'Waiting for Opponent'}
              </p>
              <p className="mt-1 font-mono text-3xl font-extrabold tabular-nums text-emerald-300">
                {activeOppLiveScore ? activeOppLiveScore.totalPoints : '—'}{' '}
                {activeOppLiveScore && <span className="text-xs font-normal text-slate-400">pts</span>}
              </p>
            </div>
          </div>

          {/* Breakdown Tabs: H2H Players vs Live Cricket Scorecard */}
          <div className="flex gap-2 border-b border-emerald-900/60 pb-2">
            <button
              type="button"
              onClick={() => setLiveViewTab('h2h')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                liveViewTab === 'h2h' ? 'bg-emerald-500 text-slate-950' : 'bg-[#05120c] text-slate-300'
              }`}
            >
              Fantasy XI Points Breakdown
            </button>
            <button
              type="button"
              onClick={() => setLiveViewTab('scorecard')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                liveViewTab === 'scorecard' ? 'bg-emerald-500 text-slate-950' : 'bg-[#05120c] text-slate-300'
              }`}
            >
              Real Match Scorecard ({matchDetail.scorecards.length})
            </button>
          </div>

          {liveViewTab === 'h2h' && (
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="rounded-xl border border-emerald-900/60 bg-[#05120c] p-3.5">
                <p className="mb-2 font-mono text-xs font-semibold text-amber-300">Your XI Live Breakdown</p>
                <div className="space-y-1.5">
                  {(activeMyLiveScore?.breakdown || []).map((row) => (
                    <div
                      key={row.id}
                      className="flex items-center justify-between rounded-lg border border-emerald-900/40 bg-[#091c13] px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-white">
                          {row.name}{' '}
                          {row.mult === 2 && <span className="ml-1 rounded bg-amber-400 px-1 py-0.5 font-mono text-[10px] font-bold text-slate-950">C 2x</span>}
                          {row.mult === 1.5 && <span className="ml-1 rounded bg-sky-400 px-1 py-0.5 font-mono text-[10px] font-bold text-slate-950">VC 1.5x</span>}
                        </p>
                        <p className="text-[11px] text-slate-400">
                          {row.teamAbbr} · {row.role} · {row.statLine}
                        </p>
                      </div>
                      <span className="shrink-0 font-mono text-sm font-bold text-emerald-400">
                        {row.totalPoints}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-emerald-900/60 bg-[#05120c] p-3.5">
                <p className="mb-2 font-mono text-xs font-semibold text-emerald-300">
                  {mode === 'bot' ? 'Arena Bot XI' : oppPlayer?.displayName || 'Opponent XI'} Breakdown
                </p>
                {activeOppLiveScore && (mode === 'bot' || bothOnlineLocked || room?.status === 'completed') ? (
                  <div className="space-y-1.5">
                    {activeOppLiveScore.breakdown.map((row) => (
                      <div
                        key={row.id}
                        className="flex items-center justify-between rounded-lg border border-emerald-900/40 bg-[#091c13] px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-white">
                            {row.name}{' '}
                            {row.mult === 2 && <span className="ml-1 rounded bg-amber-400 px-1 py-0.5 font-mono text-[10px] font-bold text-slate-950">C 2x</span>}
                            {row.mult === 1.5 && <span className="ml-1 rounded bg-sky-400 px-1 py-0.5 font-mono text-[10px] font-bold text-slate-950">VC 1.5x</span>}
                          </p>
                          <p className="text-[11px] text-slate-400">
                            {row.teamAbbr} · {row.role} · {row.statLine}
                          </p>
                        </div>
                        <span className="shrink-0 font-mono text-sm font-bold text-amber-300">
                          {row.totalPoints}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="py-10 text-center text-xs text-slate-500">
                    Opponent XI will unlock automatically as soon as both Head-to-Head players lock their squads.
                  </p>
                )}
              </div>
            </div>
          )}

          {liveViewTab === 'scorecard' && (
            <div className="space-y-3">
              {matchDetail.scorecards.length === 0 ? (
                <p className="rounded-xl border border-emerald-900/60 bg-[#05120c] p-5 text-center text-xs text-slate-400">
                  Live batting &amp; bowling scorecard will appear as soon as innings play begins.
                </p>
              ) : (
                matchDetail.scorecards.map((card, i) => (
                  <div key={`${card.teamName}-${card.headline}-${i}`} className="rounded-xl border border-emerald-900/60 bg-[#05120c] p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-900/50 pb-2 text-xs">
                      <span className="font-display font-bold text-white">
                        {card.teamName} · {card.headline} (Inn {card.inningsNumber})
                      </span>
                      <span className="font-mono text-amber-300">{card.total}</span>
                    </div>
                    <div className="mt-2 space-y-1 text-xs">
                      {card.rows.map((r) => (
                        <div key={`${r.playerId}-${r.playerName}`} className="flex items-center justify-between gap-3 py-1">
                          <div className="min-w-0">
                            <span className="font-medium text-slate-100">{r.playerName}</span>
                            <span className="ml-2 text-[11px] text-slate-400">{r.primary}</span>
                          </div>
                          <div className="flex shrink-0 items-center gap-3 font-mono text-[11px]">
                            <span className="font-bold text-emerald-300">{r.secondary}</span>
                            <span className="text-slate-400">{r.statA}</span>
                            <span className="text-slate-400">{r.statB}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      )}

      {/* DREAM11 SQUAD BUILDER (shown when current player hasn't locked yet) */}
      {!showLiveH2HBoard && (
        <div className="grid gap-6 lg:grid-cols-[1.35fr_1fr]">
          <div className="rounded-xl border border-emerald-900/60 bg-[#091c13] p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-emerald-900/60 pb-4">
              <div>
                <h3 className="font-display text-lg font-bold text-white">
                  Build Dream11 XI · {matchDetail ? `${matchDetail.teamAAbbr} vs ${matchDetail.teamBAbbr}` : 'Loading...'}
                </h3>
                <p className="text-xs text-slate-400">
                  Pick 11 players · Max {FANTASY_MAX_PER_TEAM} from one team · Min {roleMins.WK} WK, {roleMins.BAT} BAT, {roleMins.AR} AR, {roleMins.BOWL} BOWL
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleAutoPick}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-700/60 bg-[#05120c] px-3 py-1.5 text-xs font-semibold text-emerald-300 hover:border-emerald-400"
                >
                  <Wand2 className="h-3.5 w-3.5" />
                  Auto-Pick XI
                </button>
                {selectedIds.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearSquad}
                    className="rounded-lg border border-slate-700 bg-[#05120c] px-2.5 py-1.5 text-xs text-slate-300 hover:text-white"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            {/* 11-Slot Progress Strip + Team Split + Credits Left */}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-900/60 bg-[#05120c] px-3.5 py-2.5 text-xs">
              <div className="flex items-center gap-1.5">
                {Array.from({ length: FANTASY_MAX_PLAYERS }, (_, idx) => (
                  <span
                    key={idx}
                    className={`h-2.5 w-4 rounded-sm transition-colors ${
                      idx < selectedIds.length ? 'bg-emerald-400' : 'bg-slate-800'
                    }`}
                  />
                ))}
                <span className="ml-2 font-mono font-bold text-white">
                  {selectedIds.length}/11
                </span>
              </div>

              {matchDetail && (
                <div className="flex items-center gap-3 font-mono">
                  <span className="text-slate-300">
                    {matchDetail.teamAAbbr}: <strong className="text-white">{teamSplit.a}</strong>
                  </span>
                  <span className="text-slate-500">·</span>
                  <span className="text-slate-300">
                    {matchDetail.teamBAbbr}: <strong className="text-white">{teamSplit.b}</strong>
                  </span>
                </div>
              )}

              <span className={`font-mono font-bold ${creditsLeft >= 0 ? 'text-amber-300' : 'text-rose-400'}`}>
                {creditsLeft.toFixed(1)} Cr Left
              </span>
            </div>

            {/* Dream11 Role Tabs */}
            <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
              {(
                [
                  { id: 'ALL' as const, label: `All (${pool.length})` },
                  { id: 'WK' as const, label: `WK (${roleCounts.WK})` },
                  { id: 'BAT' as const, label: `BAT (${roleCounts.BAT})` },
                  { id: 'AR' as const, label: `AR (${roleCounts.AR})` },
                  { id: 'BOWL' as const, label: `BOWL (${roleCounts.BOWL})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setRoleFilter(tab.id)}
                  className={`whitespace-nowrap shrink-0 rounded-lg px-3 py-1.5 font-mono text-xs font-semibold transition-colors ${
                    roleFilter === tab.id
                      ? 'bg-emerald-500 text-slate-950'
                      : 'border border-emerald-900/60 bg-[#05120c] text-slate-300 hover:border-emerald-600'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Real Player Pool */}
            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              {filteredPool.map((player) => {
                const active = selectedIds.includes(player.id);
                return (
                  <div
                    key={player.id}
                    onClick={() => togglePlayer(player.id)}
                    className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 py-2.5 transition-all ${
                      active
                        ? 'border-emerald-400 bg-emerald-500/15'
                        : 'border-emerald-900/60 bg-[#05120c] hover:border-emerald-700'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <p className="truncate text-sm font-semibold text-white">{player.name}</p>
                        {player.playingXI && (
                          <span className="shrink-0 font-mono text-[10px] font-semibold text-emerald-400">
                            • XI
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-400">
                        {player.teamAbbr} · {ROLE_LABELS[player.role]} ·{' '}
                        <span className="font-mono text-emerald-300">{player.fantasyPoints} pts</span>
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <span className="font-mono text-xs font-semibold tabular-nums text-amber-300">
                        {player.credits.toFixed(1)} Cr
                      </span>
                      {active && (
                        <div className="flex gap-1" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            onClick={() => {
                              if (viceCaptainId === player.id) setViceCaptainId(captainId);
                              setCaptainId(player.id);
                            }}
                            className={`rounded px-1.5 py-0.5 font-mono text-[11px] font-bold ${
                              captainId === player.id
                                ? 'bg-amber-400 text-slate-950'
                                : 'bg-slate-800 text-slate-400 hover:text-white'
                            }`}
                          >
                            C
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (captainId === player.id) setCaptainId(viceCaptainId);
                              setViceCaptainId(player.id);
                            }}
                            className={`rounded px-1.5 py-0.5 font-mono text-[11px] font-bold ${
                              viceCaptainId === player.id
                                ? 'bg-sky-400 text-slate-950'
                                : 'bg-slate-800 text-slate-400 hover:text-white'
                            }`}
                          >
                            VC
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right Panel: Contest Summary, Captain/VC, Lock Squad */}
          <div className="flex flex-col justify-between gap-4 rounded-xl border border-emerald-900/60 bg-[#091c13] p-5">
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-emerald-900/60 pb-3">
                <div>
                  <h3 className="font-display text-lg font-bold text-white">Head-to-Head Contest</h3>
                  <p className="text-xs text-slate-400">
                    Captain = 2.0x pts · Vice-Captain = 1.5x pts
                  </p>
                </div>
                <Users className="h-5 w-5 text-emerald-400" />
              </div>

              <div className="space-y-2 rounded-xl border border-emerald-900/60 bg-[#05120c] p-3.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Captain (2.0x)</span>
                  <span className="font-semibold text-amber-300">
                    {pool.find((p) => p.id === captainId)?.name || 'Pick C on selected player'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Vice-Captain (1.5x)</span>
                  <span className="font-semibold text-sky-300">
                    {pool.find((p) => p.id === viceCaptainId)?.name || 'Pick VC on selected player'}
                  </span>
                </div>
                <div className="flex items-center justify-between border-t border-emerald-900/50 pt-2">
                  <span className="text-slate-400">Scoring Source</span>
                  <span className="inline-flex items-center gap-1 font-mono text-emerald-300">
                    <Sparkles className="h-3.5 w-3.5" /> Real Live Scorecard
                  </span>
                </div>
              </div>

              {!validation.ok && (
                <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                  {validation.error}
                </div>
              )}

              <button
                type="button"
                disabled={!validation.ok || (mode === 'online' && !room)}
                onClick={handleLockH2HSquad}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-3 text-sm font-bold text-slate-950 transition-colors hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <ShieldCheck className="h-4 w-4" />
                {mode === 'online'
                  ? room
                    ? `Lock Dream11 XI in Room ${room.roomCode}`
                    : 'Create or Join H2H Room First'
                  : 'Lock Dream11 XI & Start Live H2H vs Bot'}
              </button>

              <p className="text-[11px] leading-relaxed text-slate-400">
                Both Head-to-Head players lock 11 players from the real match. Live points update automatically every 12 seconds as runs, 4s, 6s, and wickets happen, and the contest settles live on the real match result (or by mutual live-score agreement).
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
