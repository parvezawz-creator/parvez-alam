import { useMemo, useState } from 'react';
import { Trophy, Users } from 'lucide-react';
import { usePlatform } from '../context/PlatformContext.tsx';
import { FANTASY_PLAYER_POOL } from '../shared/catalog.ts';
import type { SignedReceipt } from '../shared/types.ts';

export function FantasyCricketGame({ entryFee }: { entryFee: number }) {
  const { user, deductEntryCoins, apiFetch, applyServerReceipt, showToast } = usePlatform();
  const [selectedIds, setSelectedIds] = useState<string[]>([
    'fp_1', 'fp_3', 'fp_4', 'fp_5', 'fp_6', 'fp_8', 'fp_9', 'fp_11', 'fp_13', 'fp_14', 'fp_18',
  ]);
  const [captainId, setCaptainId] = useState('fp_1');
  const [viceCaptainId, setViceCaptainId] = useState('fp_5');
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<{
    totalPoints: number;
    opponentPoints: number;
    breakdown: Array<{ name: string; points: number }>;
  } | null>(null);

  const selectedPlayers = useMemo(
    () => FANTASY_PLAYER_POOL.filter((p) => selectedIds.includes(p.id)),
    [selectedIds]
  );
  const creditsUsed = useMemo(
    () => selectedPlayers.reduce((sum, p) => sum + p.credits, 0),
    [selectedPlayers]
  );

  const roleCounts = useMemo(() => {
    const counts = { WK: 0, BAT: 0, AR: 0, BOWL: 0 };
    selectedPlayers.forEach((p) => {
      counts[p.role] += 1;
    });
    return counts;
  }, [selectedPlayers]);

  const togglePlayer = (id: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) {
        return prev.filter((x) => x !== id);
      }
      if (prev.length >= 11) {
        showToast('Squad already has 11 players. Deselect one first.', 'info');
        return prev;
      }
      return [...prev, id];
    });
  };

  const handleSubmitSquad = async () => {
    if (!user) {
      showToast('Sign in with Google to enter Fantasy Cricket contests.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const ok = await deductEntryCoins(entryFee, 'fantasy_cricket', 'game_entry', 'Fantasy Cricket XI Entry');
      if (!ok) {
        setSubmitting(false);
        return;
      }
      const res = await apiFetch<{
        ok: boolean;
        totalPoints: number;
        opponentPoints: number;
        breakdown: Array<{ name: string; points: number }>;
        receipt: SignedReceipt;
      }>('/api/fantasy/submit', {
        method: 'POST',
        body: JSON.stringify({
          playerIds: selectedIds,
          captainId,
          viceCaptainId,
          entryFee,
        }),
      });
      setResult({
        totalPoints: res.totalPoints,
        opponentPoints: res.opponentPoints,
        breakdown: res.breakdown,
      });
      await applyServerReceipt(res.receipt, 'practice', 'FANTASY_XI');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Squad validation failed', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
      <div className="rounded-xl border border-emerald-900/60 bg-[#091c13] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-emerald-900/60 pb-4">
          <div>
            <h3 className="font-display text-lg font-semibold text-white">IND-XI vs AUS-XI Fantasy Squad</h3>
            <p className="text-xs text-slate-400">Pick 11 players under 100.0 credits · Min 1 WK, 3 BAT, 1 AR, 2 BOWL</p>
          </div>
          <div className="flex items-center gap-4 font-mono text-xs">
            <span className={selectedIds.length === 11 ? 'text-emerald-400' : 'text-amber-300'}>
              {selectedIds.length}/11 Players
            </span>
            <span className={creditsUsed <= 100 ? 'text-emerald-400' : 'text-rose-400'}>
              {creditsUsed.toFixed(1)}/100 Cr
            </span>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
          <div className="flex flex-wrap gap-3">
            <span>WK: {roleCounts.WK}</span>
            <span aria-hidden="true">·</span>
            <span>BAT: {roleCounts.BAT}</span>
            <span aria-hidden="true">·</span>
            <span>AR: {roleCounts.AR}</span>
            <span aria-hidden="true">·</span>
            <span>BOWL: {roleCounts.BOWL}</span>
          </div>
          <div className="h-1.5 w-36 overflow-hidden rounded-full bg-slate-800">
            <div
              className={`gpu-bar gpu-smooth h-full w-full transition-transform duration-150 ${
                creditsUsed > 100 ? 'bg-rose-500' : 'bg-emerald-400'
              }`}
              style={{ transform: `scaleX(${Math.min(1, creditsUsed / 100)})` }}
            />
          </div>
        </div>

        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          {FANTASY_PLAYER_POOL.map((player) => {
            const active = selectedIds.includes(player.id);
            return (
              <div
                key={player.id}
                onClick={() => togglePlayer(player.id)}
                className={`gpu-smooth flex cursor-pointer items-center justify-between rounded-lg border px-3 py-2.5 transition-all duration-150 active:scale-[0.99] ${
                  active ? 'border-emerald-500/60 bg-emerald-500/10' : 'border-emerald-900/60 bg-[#06150e] hover:border-emerald-800/60'
                }`}
              >
                <div>
                  <p className="text-sm font-semibold text-slate-100">{player.name}</p>
                  <p className="text-xs text-slate-400">
                    {player.team} · {player.role} · Avg {player.avgPoints} pts
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-semibold tabular-nums text-amber-300">{player.credits} Cr</span>
                  {active && (
                    <div className="flex gap-1" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => setCaptainId(player.id)}
                        className={`gpu-smooth rounded px-1.5 py-0.5 font-mono text-[11px] font-bold transition-transform duration-150 active:scale-90 ${
                          captainId === player.id ? 'bg-amber-400 text-slate-950' : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        C
                      </button>
                      <button
                        type="button"
                        onClick={() => setViceCaptainId(player.id)}
                        className={`gpu-smooth rounded px-1.5 py-0.5 font-mono text-[11px] font-bold transition-transform duration-150 active:scale-90 ${
                          viceCaptainId === player.id ? 'bg-violet-400 text-slate-950' : 'bg-slate-800 text-slate-400'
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

      <div className="flex flex-col justify-between gap-4 rounded-xl border border-emerald-900/60 bg-[#091c13] p-5">
        <div>
          <div className="flex items-center justify-between">
            <h3 className="font-display text-lg font-semibold text-white">Contest Summary</h3>
            <Users className="h-4 w-4 text-emerald-400" />
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Captain earns 2.0x points · Vice-Captain earns 1.5x points
          </p>

          <button
            type="button"
            disabled={submitting || selectedIds.length !== 11 || creditsUsed > 100}
            onClick={handleSubmitSquad}
            className="mt-4 w-full rounded-lg bg-emerald-500 px-4 py-3 text-sm font-semibold text-slate-950 transition-colors hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-45"
          >
            {submitting ? 'Simulating Server Match...' : `Enter Fantasy Contest (${entryFee} Coins)`}
          </button>

          {result && (
            <div className="mt-5 space-y-3 rounded-lg border border-emerald-900/60 bg-[#06150e] p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs text-slate-400">Your XI Total</p>
                  <p className="font-mono text-2xl font-bold text-amber-300">{result.totalPoints} pts</p>
                </div>
                <Trophy className={`h-6 w-6 ${result.totalPoints >= result.opponentPoints ? 'text-amber-400' : 'text-slate-600'}`} />
                <div className="text-right">
                  <p className="text-xs text-slate-400">Opponent XI</p>
                  <p className="font-mono text-2xl font-bold text-slate-300">{result.opponentPoints} pts</p>
                </div>
              </div>
              <div className="max-h-56 space-y-1 overflow-y-auto border-t border-emerald-900/60 pt-3 text-xs">
                {result.breakdown.map((row) => (
                  <div key={row.name} className="flex justify-between text-slate-300">
                    <span>{row.name}</span>
                    <span className="font-mono text-emerald-400">{row.points} pts</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
