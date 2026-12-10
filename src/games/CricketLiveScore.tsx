import { useRef, useState } from 'react';
import { Radio, Zap } from 'lucide-react';
import { usePlatform } from '../context/PlatformContext.tsx';
import { useSmoothCountdownBar } from '../lib/frameLoop.ts';

export function CricketLiveScore() {
  const { cricketLive, user, apiFetch, showToast } = usePlatform();
  const [lockedPollId, setLockedPollId] = useState<string | null>(null);
  const pollBarRef = useRef<HTMLDivElement | null>(null);

  useSmoothCountdownBar(
    pollBarRef,
    cricketLive?.pollSecondsLeft ?? 0,
    12,
    Boolean(cricketLive && cricketLive.pollSecondsLeft > 0),
    cricketLive?.pollId
  );

  if (!cricketLive) {
    return (
      <div className="rounded-xl border border-emerald-900/60 bg-[#091c13] p-8 text-center text-sm text-slate-400">
        Connecting to live WebSocket cricket telemetry...
      </div>
    );
  }

  const handlePollPick = async (pick: 'run_or_dot' | 'boundary' | 'wicket') => {
    if (!user) {
      showToast('Sign in to enter free live ball prediction polls.', 'error');
      return;
    }
    try {
      await apiFetch('/api/cricket/poll', {
        method: 'POST',
        body: JSON.stringify({ pollId: cricketLive.pollId, pick }),
      });
      setLockedPollId(cricketLive.pollId);
      showToast('Prediction locked for next delivery!', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Poll closed', 'error');
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
      <div className="space-y-5 rounded-xl border border-emerald-900/60 bg-[#091c13] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-emerald-900/60 pb-4">
          <div>
            <p className="text-xs font-medium text-emerald-400">{cricketLive.series}</p>
            <h3 className="mt-1 font-display text-2xl font-bold text-white">
              {cricketLive.teamA} vs {cricketLive.teamB}
            </h3>
          </div>
          <div className="flex items-center gap-2 font-mono text-xs text-emerald-400">
            <Radio className="h-4 w-4" />
            <span>LIVE FEED</span>
          </div>
        </div>

        <div className="flex flex-wrap items-end justify-between gap-4 rounded-xl border border-emerald-900/60 bg-[#05120c] p-5">
          <div>
            <p className="text-xs text-slate-400">{cricketLive.battingTeam} Innings</p>
            <p className="mt-1 font-mono text-4xl font-bold tabular-nums text-white">
              {cricketLive.runs}/{cricketLive.wickets}
              <span className="ml-3 text-lg font-normal text-slate-400">({cricketLive.overs} ov)</span>
            </p>
          </div>
          <div className="flex gap-6 font-mono text-xs tabular-nums">
            <div>
              <p className="text-slate-400">Target</p>
              <p className="text-base font-bold text-amber-300">{cricketLive.target}</p>
            </div>
            <div>
              <p className="text-slate-400">CRR</p>
              <p className="text-base font-bold text-emerald-400">{cricketLive.runRate}</p>
            </div>
            <div>
              <p className="text-slate-400">RRR</p>
              <p className="text-base font-bold text-emerald-300">{cricketLive.reqRate}</p>
            </div>
          </div>
        </div>

        <div>
          <p className="text-xs font-medium text-slate-400">Recent Deliveries</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {cricketLive.recentBalls.map((b, idx) => (
              <span
                key={idx}
                className={`gpu-smooth inline-flex h-9 w-9 items-center justify-center rounded-lg font-mono text-sm font-bold transition-transform duration-150 ${
                  b === '6'
                    ? 'bg-amber-400 text-slate-950'
                    : b === '4'
                      ? 'bg-emerald-500 text-slate-950'
                      : b === 'W'
                        ? 'bg-rose-600 text-white'
                        : 'bg-slate-800 text-slate-200'
                }`}
              >
                {b}
              </span>
            ))}
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {cricketLive.batsmen.map((bat) => (
            <div key={bat.name} className="rounded-lg border border-emerald-900/60 bg-[#06150e] p-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-white">
                  {bat.name} {bat.onStrike ? '*' : ''}
                </span>
                <span className="font-mono text-sm font-bold tabular-nums text-amber-300">
                  {bat.runs} ({bat.balls})
                </span>
              </div>
              <p className="mt-1 font-mono text-xs text-slate-400">
                4s: {bat.fours} · 6s: {bat.sixes}
              </p>
            </div>
          ))}
        </div>
      </div>

      <div className="space-y-5 rounded-xl border border-emerald-900/60 bg-[#091c13] p-5">
        <div className="space-y-3 rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-4">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-200">
              <Zap className="h-4 w-4 text-amber-400" />
              {cricketLive.pollPrompt}
            </span>
            <span className="font-mono text-xs font-bold tabular-nums text-emerald-300">{cricketLive.pollSecondsLeft}s</span>
          </div>

          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#05120c]">
            <div ref={pollBarRef} className="gpu-bar h-full w-full bg-emerald-400" />
          </div>

          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              disabled={lockedPollId === cricketLive.pollId}
              onClick={() => handlePollPick('run_or_dot')}
              className="gpu-smooth rounded-lg border border-emerald-800/60 bg-[#06150e] px-2 py-2.5 text-xs font-semibold text-slate-100 transition-all duration-150 hover:border-emerald-400 active:scale-95 disabled:opacity-50"
            >
              0–2 Runs
            </button>
            <button
              type="button"
              disabled={lockedPollId === cricketLive.pollId}
              onClick={() => handlePollPick('boundary')}
              className="gpu-smooth rounded-lg border border-emerald-800/60 bg-[#06150e] px-2 py-2.5 text-xs font-semibold text-amber-300 transition-all duration-150 hover:border-amber-400 active:scale-95 disabled:opacity-50"
            >
              4 or 6
            </button>
            <button
              type="button"
              disabled={lockedPollId === cricketLive.pollId}
              onClick={() => handlePollPick('wicket')}
              className="gpu-smooth rounded-lg border border-emerald-800/60 bg-[#06150e] px-2 py-2.5 text-xs font-semibold text-rose-400 transition-all duration-150 hover:border-rose-400 active:scale-95 disabled:opacity-50"
            >
              Wicket
            </button>
          </div>
        </div>

        <div>
          <h4 className="text-xs font-semibold text-slate-400">Ball-by-Ball Commentary</h4>
          <div className="mt-2 max-h-72 space-y-2 overflow-y-auto pr-1">
            {cricketLive.commentary.map((c) => (
              <div key={c.id} className="rounded-lg border border-emerald-900/60 bg-[#06150e] p-3 text-xs">
                <div className="flex items-center justify-between font-mono text-emerald-400">
                  <span>Over {c.over}</span>
                  <span className="font-bold text-amber-300">{c.outcome}</span>
                </div>
                <p className="mt-1 text-slate-300">{c.text}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
