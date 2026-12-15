import { Bot, Globe, RotateCcw, Users } from 'lucide-react';

export type PlayMode = 'bot' | 'offline' | 'online';

interface GamePlayModeBarProps {
  mode: PlayMode;
  onModeChange: (next: PlayMode) => void;
  playerCount?: number;
  playerCountOptions?: number[];
  onPlayerCountChange?: (count: number) => void;
  onRestartLocal?: () => void;
  onlineLabel?: string;
  offlineLabel?: string;
  botLabel?: string;
  showOffline?: boolean;
}

export function GamePlayModeBar({
  mode,
  onModeChange,
  playerCount = 2,
  playerCountOptions,
  onPlayerCountChange,
  onRestartLocal,
  onlineLabel = 'Online Rooms',
  offlineLabel = 'Offline Pass & Play',
  botLabel = 'Vs Bot (Free)',
  showOffline = true,
}: GamePlayModeBarProps) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-900/60 bg-[#091c13] p-3">
      <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-emerald-900/60 bg-[#05120c] p-1">
        <button
          type="button"
          onClick={() => onModeChange('bot')}
          className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
            mode === 'bot' ? 'bg-emerald-500 text-slate-950' : 'text-slate-300 hover:text-white'
          }`}
        >
          <Bot className="h-3.5 w-3.5" />
          {botLabel}
        </button>

        {showOffline && (
          <button
            type="button"
            onClick={() => onModeChange('offline')}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
              mode === 'offline' ? 'bg-emerald-500 text-slate-950' : 'text-slate-300 hover:text-white'
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            {offlineLabel}
          </button>
        )}

        <button
          type="button"
          onClick={() => onModeChange('online')}
          className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
            mode === 'online' ? 'bg-amber-400 text-slate-950' : 'text-slate-300 hover:text-white'
          }`}
        >
          <Globe className="h-3.5 w-3.5" />
          {onlineLabel}
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        {mode !== 'online' && playerCountOptions && playerCountOptions.length > 0 && onPlayerCountChange && (
          <div className="flex items-center gap-1.5 rounded-lg border border-emerald-900/60 bg-[#05120c] px-2.5 py-1 text-xs">
            <span className="text-slate-400">Players:</span>
            {playerCountOptions.map((cnt) => (
              <button
                key={cnt}
                type="button"
                onClick={() => onPlayerCountChange(cnt)}
                className={`rounded px-2 py-0.5 font-mono text-[11px] font-semibold transition-colors ${
                  playerCount === cnt
                    ? 'bg-emerald-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {cnt}P
              </button>
            ))}
          </div>
        )}

        {mode !== 'online' && onRestartLocal && (
          <button
            type="button"
            onClick={onRestartLocal}
            className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-emerald-700/60 bg-[#05120c] px-3 py-1.5 text-xs font-semibold text-emerald-300 transition-colors hover:border-emerald-400 hover:text-white"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            New Match
          </button>
        )}
      </div>
    </div>
  );
}
