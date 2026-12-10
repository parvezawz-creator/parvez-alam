import { useState } from 'react';
import { doc, increment, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { Calendar, Trophy, Users } from 'lucide-react';
import { usePlatform } from '../context/PlatformContext.tsx';
import { db, handleFirestoreError, OperationType } from '../lib/firebase.ts';
import type { Tournament } from '../shared/types.ts';

export function TournamentsView() {
  const { user, tournaments, deductEntryCoins, showToast } = usePlatform();
  const [joinedIds, setJoinedIds] = useState<string[]>([]);

  const handleJoin = async (tour: Tournament) => {
    if (!user) {
      showToast('Sign in with Google to register for tournaments.', 'error');
      return;
    }
    if (tour.status !== 'open' || tour.participantCount >= tour.maxParticipants) {
      showToast('Tournament registration is closed.', 'info');
      return;
    }
    const ok = await deductEntryCoins(
      tour.entryFee,
      tour.gameId,
      'tournament_entry',
      `Registered for ${tour.title}`
    );
    if (!ok) return;

    try {
      await setDoc(doc(db, 'tournaments', tour.id, 'entries', user.uid), {
        uid: user.uid,
        displayName: user.displayName || user.email?.split('@')[0] || 'Player',
        joinedAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'tournaments', tour.id), {
        participantCount: increment(1),
        updatedAt: serverTimestamp(),
      });
      setJoinedIds((prev) => [...prev, tour.id]);
      showToast(`Registered for ${tour.title}!`, 'success');
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `tournaments/${tour.id}/entries/${user.uid}`);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid gap-4 md:grid-cols-3">
        {tournaments.map((t) => {
          const isJoined = joinedIds.includes(t.id);
          const fillRatio = t.maxParticipants > 0 ? Math.min(1, t.participantCount / t.maxParticipants) : 0;
          return (
            <div
              key={t.id}
              className="gpu-smooth flex flex-col justify-between rounded-xl border border-emerald-900/60 bg-[#091c13] p-5 transition-transform duration-150 hover:-translate-y-0.5 hover:border-emerald-500/40"
            >
              <div>
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span className="font-mono uppercase text-emerald-400">{t.gameId.replace('_', ' ')}</span>
                  <span>{t.status}</span>
                </div>
                <h3 className="mt-2 font-display text-lg font-bold text-white">{t.title}</h3>
                <div className="mt-3 space-y-1.5 text-xs text-slate-300">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">Virtual Prize Pool</span>
                    <span className="font-mono font-bold tabular-nums text-amber-300">{t.prizePool.toLocaleString()} Coins</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">Entry Fee</span>
                    <span className="font-mono tabular-nums text-slate-200">{t.entryFee} Coins</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1 text-slate-400">
                      <Users className="h-3.5 w-3.5" /> Players
                    </span>
                    <span className="font-mono tabular-nums">
                      {t.participantCount}/{t.maxParticipants}
                    </span>
                  </div>
                  <div className="h-1 w-full overflow-hidden rounded-full bg-slate-800">
                    <div
                      className="gpu-bar gpu-smooth h-full w-full bg-emerald-400 transition-transform duration-200"
                      style={{ transform: `scaleX(${fillRatio})` }}
                    />
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1 text-slate-400">
                      <Calendar className="h-3.5 w-3.5" /> Schedule
                    </span>
                    <span className="font-mono">{t.startsAt.slice(0, 10)}</span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                disabled={isJoined || t.status !== 'open'}
                onClick={() => handleJoin(t)}
                className="gpu-smooth mt-5 w-full rounded-lg bg-emerald-500 px-4 py-2.5 text-xs font-semibold text-slate-950 transition-all duration-150 hover:bg-emerald-400 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isJoined ? 'Registered' : t.status === 'open' ? `Join Bracket (${t.entryFee} Coins)` : 'Closed'}
              </button>
            </div>
          );
        })}
      </div>

      {/* Live Sample Elimination Bracket Visualization */}
      <div className="rounded-xl border border-emerald-900/60 bg-[#091c13] p-5">
        <div className="flex items-center gap-2">
          <Trophy className="h-5 w-5 text-amber-400" />
          <h4 className="font-display text-base font-semibold text-white">Championship Elimination Bracket</h4>
        </div>
        <div className="mt-4 grid gap-4 md:grid-cols-3">
          <div className="space-y-3">
            <p className="font-mono text-xs text-slate-400">Quarterfinals</p>
            {['A. Verma vs R. Patel', 'S. Khan vs M. Das', 'K. Nair vs P. Joshi', 'T. Roy vs N. Gill'].map((pair, i) => (
              <div key={i} className="rounded-lg border border-emerald-900/60 bg-[#06150e] px-3 py-2 text-xs text-slate-200">
                {pair}
              </div>
            ))}
          </div>
          <div className="flex flex-col justify-around space-y-3">
            <p className="font-mono text-xs text-slate-400">Semifinals</p>
            <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 py-3 text-xs text-emerald-200">
              A. Verma vs S. Khan
            </div>
            <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 py-3 text-xs text-emerald-200">
              K. Nair vs N. Gill
            </div>
          </div>
          <div className="flex flex-col justify-center space-y-3">
            <p className="font-mono text-xs text-amber-400">Grand Final</p>
            <div className="rounded-lg border border-amber-400/50 bg-amber-500/10 px-4 py-5 text-center text-sm font-bold text-amber-200">
              Champion Crowned Live
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
