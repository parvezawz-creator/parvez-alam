import { useState } from 'react';
import { GAME_CARD_IMAGES } from '../lib/gameImages.ts';
import type { GameId } from '../shared/types.ts';

interface GameArtworkProps {
  gameId: GameId;
  title: string;
  className?: string;
}

export function GameArtwork({ gameId, title, className = 'h-44 w-full' }: GameArtworkProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const src = GAME_CARD_IMAGES[gameId];

  if (src && !imgFailed) {
    return (
      <div className={`relative overflow-hidden bg-[#0c1229] ${className}`}>
        <img
          src={src}
          alt={title}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#060918]/90 via-[#060918]/25 to-transparent" />
      </div>
    );
  }

  return (
    <div className={`relative overflow-hidden bg-[#0b1128] ${className}`}>
      {gameId === 'colour_game' && (
        <svg viewBox="0 0 320 200" className="h-full w-full" aria-hidden="true">
          <defs>
            <linearGradient id="cgBg" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#0f172a" />
              <stop offset="100%" stopColor="#1e1b4b" />
            </linearGradient>
          </defs>
          <rect width="320" height="200" fill="url(#cgBg)" />
          <circle cx="88" cy="100" r="36" fill="#dc2626" fillOpacity="0.88" stroke="#fca5a5" strokeWidth="2" />
          <circle cx="160" cy="100" r="36" fill="#7c3aed" fillOpacity="0.9" stroke="#c4b5fd" strokeWidth="2" />
          <circle cx="232" cy="100" r="36" fill="#10b981" fillOpacity="0.88" stroke="#6ee7b7" strokeWidth="2" />
        </svg>
      )}
      {gameId === 'number_game' && (
        <svg viewBox="0 0 320 200" className="h-full w-full" aria-hidden="true">
          <rect width="320" height="200" fill="#0b132b" />
          <g fill="none" stroke="#38bdf8" strokeOpacity="0.25">
            <rect x="34" y="34" width="54" height="54" rx="10" />
            <rect x="98" y="34" width="54" height="54" rx="10" />
            <rect x="162" y="34" width="54" height="54" rx="10" stroke="#fbbf24" strokeOpacity="0.8" strokeWidth="2" />
            <rect x="226" y="34" width="54" height="54" rx="10" />
            <rect x="66" y="104" width="54" height="54" rx="10" />
            <rect x="130" y="104" width="54" height="54" rx="10" />
            <rect x="194" y="104" width="54" height="54" rx="10" />
          </g>
          <g fill="#e2e8f0" fontFamily="JetBrains Mono, monospace" fontSize="22" fontWeight="700" textAnchor="middle">
            <text x="61" y="68">0</text>
            <text x="125" y="68">3</text>
            <text x="189" y="68" fill="#fbbf24">7</text>
            <text x="253" y="68">9</text>
            <text x="93" y="138">2</text>
            <text x="157" y="138">5</text>
            <text x="221" y="138">8</text>
          </g>
        </svg>
      )}
      {gameId === 'football' && (
        <svg viewBox="0 0 320 200" className="h-full w-full" aria-hidden="true">
          <rect width="320" height="200" fill="#071923" />
          <rect x="0" y="132" width="320" height="68" fill="#064e3b" fillOpacity="0.65" />
          <path d="M70 132 L70 48 L250 48 L250 132" fill="none" stroke="#e2e8f0" strokeWidth="4" />
          <path d="M84 132 L84 60 M114 132 L114 48 M144 132 L144 48 M174 132 L174 48 M204 132 L204 48 M234 132 L234 60" stroke="#94a3b8" strokeOpacity="0.2" />
          <circle cx="160" cy="148" r="14" fill="#f8fafc" stroke="#38bdf8" strokeWidth="2" />
          <path d="M160 134 Q188 94 214 74" fill="none" stroke="#fbbf24" strokeWidth="2.5" strokeDasharray="5 4" />
          <circle cx="218" cy="70" r="8" fill="#fbbf24" fillOpacity="0.35" stroke="#fbbf24" strokeWidth="2" />
        </svg>
      )}
      {gameId === 'quiz' && (
        <svg viewBox="0 0 320 200" className="h-full w-full" aria-hidden="true">
          <rect width="320" height="200" fill="#101533" />
          <rect x="44" y="42" width="232" height="36" rx="8" fill="#1e293b" stroke="#38bdf8" strokeOpacity="0.5" />
          <rect x="44" y="90" width="110" height="32" rx="8" fill="#7c3aed" fillOpacity="0.35" stroke="#a78bfa" />
          <rect x="166" y="90" width="110" height="32" rx="8" fill="#1e293b" stroke="#334155" />
          <rect x="44" y="132" width="110" height="32" rx="8" fill="#1e293b" stroke="#334155" />
          <rect x="166" y="132" width="110" height="32" rx="8" fill="#059669" fillOpacity="0.35" stroke="#34d399" />
          <text x="160" y="65" textAnchor="middle" fill="#e2e8f0" fontFamily="Outfit, sans-serif" fontSize="14" fontWeight="600">
            TIMED TRIVIA ARENA
          </text>
        </svg>
      )}
      {gameId === 'arcade' && (
        <svg viewBox="0 0 320 200" className="h-full w-full" aria-hidden="true">
          <rect width="320" height="200" fill="#080d22" />
          <g>
            <rect x="40" y="34" width="44" height="14" rx="4" fill="#38bdf8" />
            <rect x="92" y="34" width="44" height="14" rx="4" fill="#7c3aed" />
            <rect x="144" y="34" width="44" height="14" rx="4" fill="#f59e0b" />
            <rect x="196" y="34" width="44" height="14" rx="4" fill="#38bdf8" />
            <rect x="248" y="34" width="32" height="14" rx="4" fill="#10b981" />
            <rect x="66" y="56" width="44" height="14" rx="4" fill="#f59e0b" />
            <rect x="118" y="56" width="44" height="14" rx="4" fill="#38bdf8" />
            <rect x="170" y="56" width="44" height="14" rx="4" fill="#7c3aed" />
            <rect x="222" y="56" width="44" height="14" rx="4" fill="#f59e0b" />
          </g>
          <circle cx="172" cy="112" r="7" fill="#fbbf24" />
          <rect x="122" y="164" width="76" height="10" rx="5" fill="#38bdf8" />
        </svg>
      )}
      {gameId === 'andar_bahar' && (
        <svg viewBox="0 0 320 200" className="h-full w-full" aria-hidden="true">
          <rect width="320" height="200" fill="#06281e" />
          <rect x="28" y="48" width="66" height="96" rx="8" fill="#ffffff" stroke="#38bdf8" strokeWidth="2.5" />
          <text x="61" y="106" textAnchor="middle" fill="#0f172a" fontFamily="Outfit, sans-serif" fontSize="24" fontWeight="800">
            A♠
          </text>
          <rect x="124" y="34" width="72" height="106" rx="9" fill="#ffffff" stroke="#fbbf24" strokeWidth="3" />
          <text x="160" y="96" textAnchor="middle" fill="#dc2626" fontFamily="Outfit, sans-serif" fontSize="28" fontWeight="800">
            A♥
          </text>
          <rect x="226" y="48" width="66" height="96" rx="8" fill="#ffffff" stroke="#f43f5e" strokeWidth="2.5" />
          <text x="259" y="106" textAnchor="middle" fill="#dc2626" fontFamily="Outfit, sans-serif" fontSize="24" fontWeight="800">
            7♦
          </text>
          <text x="61" y="168" textAnchor="middle" fill="#7dd3fc" fontFamily="JetBrains Mono, monospace" fontSize="11" fontWeight="700">
            ANDAR
          </text>
          <text x="160" y="168" textAnchor="middle" fill="#fcd34d" fontFamily="JetBrains Mono, monospace" fontSize="11" fontWeight="700">
            JOKER
          </text>
          <text x="259" y="168" textAnchor="middle" fill="#fda4af" fontFamily="JetBrains Mono, monospace" fontSize="11" fontWeight="700">
            BAHAR
          </text>
        </svg>
      )}
      {gameId === 'candy_crush' && (
        <svg viewBox="0 0 320 200" className="h-full w-full" aria-hidden="true">
          <rect width="320" height="200" fill="#130f30" />
          <g>
            <rect x="54" y="34" width="44" height="44" rx="10" fill="#ef4444" stroke="#fca5a5" strokeWidth="2" />
            <rect x="108" y="34" width="44" height="44" rx="10" fill="#ef4444" stroke="#fca5a5" strokeWidth="2" />
            <rect x="162" y="34" width="44" height="44" rx="10" fill="#ef4444" stroke="#fde047" strokeWidth="3" />
            <rect x="216" y="34" width="44" height="44" rx="10" fill="#3b82f6" stroke="#93c5fd" strokeWidth="2" />
            <rect x="54" y="88" width="44" height="44" rx="10" fill="#10b981" stroke="#6ee7b7" strokeWidth="2" />
            <rect x="108" y="88" width="44" height="44" rx="10" fill="#f59e0b" stroke="#fde68a" strokeWidth="2" />
            <rect x="162" y="88" width="44" height="44" rx="10" fill="#a855f7" stroke="#d8b4fe" strokeWidth="2" />
            <rect x="216" y="88" width="44" height="44" rx="10" fill="#10b981" stroke="#6ee7b7" strokeWidth="2" />
          </g>
          <text x="160" y="168" textAnchor="middle" fill="#fde047" fontFamily="Outfit, sans-serif" fontSize="14" fontWeight="700">
            2-PLAYER CANDY DUEL
          </text>
        </svg>
      )}
      {!['colour_game', 'number_game', 'football', 'quiz', 'arcade', 'andar_bahar', 'candy_crush'].includes(gameId) && (
        <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#101736] to-[#1e1b4b] p-6 text-center">
          <span className="font-display text-lg font-semibold text-slate-200">{title}</span>
        </div>
      )}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#060918]/85 via-transparent to-transparent" />
    </div>
  );
}
