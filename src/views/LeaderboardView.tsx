import { Award, History } from 'lucide-react';
import { usePlatform } from '../context/PlatformContext.tsx';

export function LeaderboardView() {
  const { leaderboard, matches, user, isAdmin } = usePlatform();

  return (
    <div className={isAdmin ? 'grid gap-6 lg:grid-cols-2' : 'space-y-6'}>
      {isAdmin && (
        <div className="rounded-xl border border-emerald-900/60 bg-[#091c13] p-5">
          <div className="flex items-center justify-between gap-2 border-b border-emerald-900/60 pb-3">
            <div className="flex items-center gap-2">
              <Award className="h-5 w-5 text-amber-400" />
              <h3 className="font-display text-lg font-semibold text-white">Global Arena Standings</h3>
            </div>
            <span className="rounded border border-amber-400/40 bg-amber-400/10 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-amber-300">
              Admin Only
            </span>
          </div>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-emerald-900/60 text-slate-400">
                  <th className="py-2.5 pr-3 font-medium">Rank</th>
                  <th className="py-2.5 pr-3 font-medium">Player</th>
                  <th className="py-2.5 pr-3 text-right font-medium">Wins</th>
                  <th className="py-2.5 pr-3 text-right font-medium">Matches</th>
                  <th className="py-2.5 text-right font-medium">Points</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-emerald-900/50">
                {leaderboard.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-slate-500">
                      No ranked player profiles loaded yet.
                    </td>
                  </tr>
                ) : (
                  leaderboard.map((p, idx) => (
                    <tr key={p.uid} className={p.uid === user?.uid ? 'bg-emerald-500/10' : 'hover:bg-emerald-950/40'}>
                      <td className="py-2.5 pr-3 font-mono font-bold text-amber-300">#{idx + 1}</td>
                      <td className="py-2.5 pr-3 font-medium text-slate-100">{p.displayName}</td>
                      <td className="py-2.5 pr-3 text-right font-mono text-emerald-400">{p.wins}</td>
                      <td className="py-2.5 pr-3 text-right font-mono text-slate-300">{p.gamesPlayed}</td>
                      <td className="py-2.5 text-right font-mono font-semibold text-emerald-400">{p.rankPoints}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="rounded-xl border border-emerald-900/60 bg-[#091c13] p-5">
        <div className="flex items-center gap-2 border-b border-emerald-900/60 pb-3">
          <History className="h-5 w-5 text-emerald-400" />
          <h3 className="font-display text-lg font-semibold text-white">Your Recent Match History</h3>
        </div>
        <div className="mt-3 space-y-2.5">
          {matches.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">
              No completed matches yet. Launch any game from the lobby to record server-verified match results.
            </p>
          ) : (
            matches.map((m) => (
              <div key={m.id} className="flex items-center justify-between rounded-lg border border-emerald-900/60 bg-[#06150e] px-3.5 py-2.5 text-xs">
                <div>
                  <p className="font-semibold text-slate-100">{m.summary}</p>
                  <p className="mt-0.5 text-slate-400">
                    {m.gameId.replace('_', ' ')} · {m.mode} · Room {m.roomCode}
                  </p>
                </div>
                <span
                  className={`font-mono font-bold ${
                    m.winnerUid === user?.uid ? 'text-emerald-400' : 'text-slate-400'
                  }`}
                >
                  {m.winnerUid === user?.uid ? `+${m.potCoins}` : 'Completed'}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
