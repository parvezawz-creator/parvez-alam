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
      <div className={`relative overflow-hidden bg-[#06180f] ${className}`}>
        <img
          src={src}
          alt={title}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#04110b]/90 via-[#04110b]/25 to-transparent" />
      </div>
    );
  }

  return (
    <div className={`relative overflow-hidden bg-[#06180f] ${className}`}>
      {gameId === 'colour_game' && (
        <svg viewBox="0 0 320 200" className="h-full w-full" aria-hidden="true">
          <defs>
            <linearGradient id="cgBg" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#051c12" />
              <stop offset="100%" stopColor="#064e3b" />
            </linearGradient>
          </defs>
          <rect width="320" height="200" fill="url(#cgBg)" />
          <circle cx="88" cy="100" r="36" fill="#dc2626" fillOpacity="0.88" stroke="#fca5a5" strokeWidth="2" />
          <circle cx="160" cy="100" r="36" fill="#7c3aed" fillOpacity="0.9" stroke="#c4b5fd" strokeWidth="2" />
          <circle cx="232" cy="100" r="36" fill="#10b981" fillOpacity="0.95" stroke="#6ee7b7" strokeWidth="2.5" />
        </svg>
      )}
      {gameId === 'number_game' && (
        <svg viewBox="0 0 320 200" className="h-full w-full" aria-hidden="true">
          <rect width="320" height="200" fill="#062115" />
          <g fill="none" stroke="#10b981" strokeOpacity="0.35">
            <rect x="34" y="34" width="54" height="54" rx="10" />
            <rect x="98" y="34" width="54" height="54" rx="10" />
            <rect x="162" y="34" width="54" height="54" rx="10" stroke="#34d399" strokeOpacity="0.9" strokeWidth="2" />
            <rect x="226" y="34" width="54" height="54" rx="10" />
            <rect x="66" y="104" width="54" height="54" rx="10" />
            <rect x="130" y="104" width="54" height="54" rx="10" />
            <rect x="194" y="104" width="54" height="54" rx="10" />
          </g>
          <g fill="#e2e8f0" fontFamily="JetBrains Mono, monospace" fontSize="22" fontWeight="700" textAnchor="middle">
            <text x="61" y="68">0</text>
            <text x="125" y="68">3</text>
            <text x="189" y="68" fill="#34d399">7</text>
            <text x="253" y="68">9</text>
            <text x="93" y="138">2</text>
            <text x="157" y="138">5</text>
            <text x="221" y="138">8</text>
          </g>
        </svg>
      )}
      {gameId === 'football' && (
        <svg viewBox="0 0 320 200" className="h-full w-full" aria-hidden="true">
          <rect width="320" height="200" fill="#052116" />
          <rect x="0" y="132" width="320" height="68" fill="#065f46" fillOpacity="0.75" />
          <path d="M70 132 L70 48 L250 48 L250 132" fill="none" stroke="#e2e8f0" strokeWidth="4" />
          <path d="M84 132 L84 60 M114 132 L114 48 M144 132 L144 48 M174 132 L174 48 M204 132 L204 48 M234 132 L234 60" stroke="#a7f3d0" strokeOpacity="0.22" />
          <circle cx="160" cy="148" r="14" fill="#f8fafc" stroke="#10b981" strokeWidth="2.5" />
          <path d="M160 134 Q188 94 214 74" fill="none" stroke="#34d399" strokeWidth="2.5" strokeDasharray="5 4" />
          <circle cx="218" cy="70" r="8" fill="#10b981" fillOpacity="0.4" stroke="#34d399" strokeWidth="2" />
        </svg>
      )}
      {gameId === 'quiz' && (
        <svg viewBox="0 0 320 200" className="h-full w-full" aria-hidden="true">
          <rect width="320" height="200" fill="#062115" />
          <rect x="44" y="42" width="232" height="36" rx="8" fill="#0b2e1e" stroke="#10b981" strokeOpacity="0.65" />
          <rect x="44" y="90" width="110" height="32" rx="8" fill="#064e3b" fillOpacity="0.55" stroke="#34d399" />
          <rect x="166" y="90" width="110" height="32" rx="8" fill="#0b2e1e" stroke="#14532d" />
          <rect x="44" y="132" width="110" height="32" rx="8" fill="#0b2e1e" stroke="#14532d" />
          <rect x="166" y="132" width="110" height="32" rx="8" fill="#10b981" fillOpacity="0.35" stroke="#34d399" />
          <text x="160" y="65" textAnchor="middle" fill="#ecfdf5" fontFamily="Outfit, sans-serif" fontSize="14" fontWeight="600">
            TIMED TRIVIA ARENA
          </text>
        </svg>
      )}
      {gameId === 'arcade' && (
        <svg viewBox="0 0 320 200" className="h-full w-full" aria-hidden="true">
          <rect width="320" height="200" fill="#051c12" />
          <g>
            <rect x="40" y="34" width="44" height="14" rx="4" fill="#10b981" />
            <rect x="92" y="34" width="44" height="14" rx="4" fill="#34d399" />
            <rect x="144" y="34" width="44" height="14" rx="4" fill="#fbbf24" />
            <rect x="196" y="34" width="44" height="14" rx="4" fill="#22c55e" />
            <rect x="248" y="34" width="32" height="14" rx="4" fill="#10b981" />
            <rect x="66" y="56" width="44" height="14" rx="4" fill="#fbbf24" />
            <rect x="118" y="56" width="44" height="14" rx="4" fill="#10b981" />
            <rect x="170" y="56" width="44" height="14" rx="4" fill="#34d399" />
            <rect x="222" y="56" width="44" height="14" rx="4" fill="#22c55e" />
          </g>
          <circle cx="172" cy="112" r="7" fill="#fbbf24" />
          <rect x="122" y="164" width="76" height="10" rx="5" fill="#10b981" />
        </svg>
      )}
      {gameId === 'andar_bahar' && (
        <svg viewBox="0 0 320 200" className="h-full w-full" aria-hidden="true">
          <rect width="320" height="200" fill="#062e1e" />
          <rect x="28" y="48" width="66" height="96" rx="8" fill="#ffffff" stroke="#10b981" strokeWidth="2.5" />
          <text x="61" y="106" textAnchor="middle" fill="#064e3b" fontFamily="Outfit, sans-serif" fontSize="24" fontWeight="800">
            A♠
          </text>
          <rect x="124" y="34" width="72" height="106" rx="9" fill="#ffffff" stroke="#34d399" strokeWidth="3" />
          <text x="160" y="96" textAnchor="middle" fill="#dc2626" fontFamily="Outfit, sans-serif" fontSize="28" fontWeight="800">
            A♥
          </text>
          <rect x="226" y="48" width="66" height="96" rx="8" fill="#ffffff" stroke="#f43f5e" strokeWidth="2.5" />
          <text x="259" y="106" textAnchor="middle" fill="#dc2626" fontFamily="Outfit, sans-serif" fontSize="24" fontWeight="800">
            7♦
          </text>
          <text x="61" y="168" textAnchor="middle" fill="#6ee7b7" fontFamily="JetBrains Mono, monospace" fontSize="11" fontWeight="700">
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
          <rect width="320" height="200" fill="#062115" />
          <g>
            <rect x="54" y="34" width="44" height="44" rx="10" fill="#10b981" stroke="#6ee7b7" strokeWidth="2" />
            <rect x="108" y="34" width="44" height="44" rx="10" fill="#10b981" stroke="#6ee7b7" strokeWidth="2" />
            <rect x="162" y="34" width="44" height="44" rx="10" fill="#10b981" stroke="#fde047" strokeWidth="3" />
            <rect x="216" y="34" width="44" height="44" rx="10" fill="#ef4444" stroke="#fca5a5" strokeWidth="2" />
            <rect x="54" y="88" width="44" height="44" rx="10" fill="#22c55e" stroke="#86efac" strokeWidth="2" />
            <rect x="108" y="88" width="44" height="44" rx="10" fill="#f59e0b" stroke="#fde68a" strokeWidth="2" />
            <rect x="162" y="88" width="44" height="44" rx="10" fill="#34d399" stroke="#a7f3d0" strokeWidth="2" />
            <rect x="216" y="88" width="44" height="44" rx="10" fill="#22c55e" stroke="#86efac" strokeWidth="2" />
          </g>
          <text x="160" y="168" textAnchor="middle" fill="#6ee7b7" fontFamily="Outfit, sans-serif" fontSize="14" fontWeight="700">
            2-PLAYER CANDY DUEL
          </text>
        </svg>
      )}
      {gameId === 'chess' && (
        <svg viewBox="0 0 320 200" className="h-full w-full" aria-hidden="true">
          <rect width="320" height="200" fill="#051c12" />
          <g transform="translate(88, 22)">
            {[0, 1, 2, 3].map((r) =>
              [0, 1, 2, 3].map((c) => (
                <rect
                  key={`${r}-${c}`}
                  x={c * 36}
                  y={r * 36}
                  width="36"
                  height="36"
                  fill={(r + c) % 2 === 0 ? '#a7f3d0' : '#065f46'}
                  fillOpacity="0.92"
                />
              ))
            )}
            <text x="54" y="65" textAnchor="middle" fontSize="28" fill="#04110b">♛</text>
            <text x="90" y="101" textAnchor="middle" fontSize="28" fill="#fbbf24">♔</text>
          </g>
          <text x="160" y="185" textAnchor="middle" fill="#6ee7b7" fontFamily="Outfit, sans-serif" fontSize="13" fontWeight="700">
            REAL 2P CHESS · ZERO BOTS
          </text>
        </svg>
      )}
      {gameId === 'carrom' && (
        <svg viewBox="0 0 320 200" className="h-full w-full" aria-hidden="true">
          <rect width="320" height="200" fill="#061e14" />
          <rect x="86" y="20" width="148" height="148" rx="14" fill="#d6b47b" stroke="#5c3a1e" strokeWidth="10" />
          <circle cx="102" cy="36" r="8" fill="#04110b" />
          <circle cx="218" cy="36" r="8" fill="#04110b" />
          <circle cx="102" cy="152" r="8" fill="#04110b" />
          <circle cx="218" cy="152" r="8" fill="#04110b" />
          <circle cx="160" cy="94" r="24" fill="none" stroke="#991b1b" strokeWidth="2" />
          <circle cx="160" cy="94" r="7" fill="#e11d48" />
          <circle cx="147" cy="86" r="6" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="1" />
          <circle cx="173" cy="86" r="6" fill="#1e293b" stroke="#94a3b8" strokeWidth="1" />
          <circle cx="160" cy="138" r="9" fill="#34d399" stroke="#ecfdf5" strokeWidth="2" />
          <text x="160" y="188" textAnchor="middle" fill="#6ee7b7" fontFamily="Outfit, sans-serif" fontSize="13" fontWeight="700">
            CARROM STRIKER DUEL
          </text>
        </svg>
      )}
      {gameId === 'ludo' && (
        <svg viewBox="0 0 320 200" className="h-full w-full" aria-hidden="true">
          <rect width="320" height="200" fill="#051c12" />
          <g transform="translate(92, 18)">
            <rect x="0" y="0" width="136" height="136" rx="10" fill="#f8fafc" stroke="#10b981" strokeWidth="3" />
            <rect x="4" y="4" width="50" height="50" rx="6" fill="#f43f5e" />
            <rect x="82" y="4" width="50" height="50" rx="6" fill="#10b981" />
            <rect x="82" y="82" width="50" height="50" rx="6" fill="#fbbf24" />
            <rect x="4" y="82" width="50" height="50" rx="6" fill="#0ea5e9" />
            <polygon points="54,54 82,54 68,68" fill="#10b981" />
            <polygon points="54,54 54,82 68,68" fill="#f43f5e" />
            <polygon points="82,54 82,82 68,68" fill="#fbbf24" />
            <polygon points="54,82 82,82 68,68" fill="#0ea5e9" />
          </g>
          <text x="160" y="180" textAnchor="middle" fill="#6ee7b7" fontFamily="Outfit, sans-serif" fontSize="13" fontWeight="700">
            2P–4P LUDO ROOMS
          </text>
        </svg>
      )}
      {gameId === 'pool' && (
        <svg viewBox="0 0 320 200" className="h-full w-full" aria-hidden="true">
          <rect width="320" height="200" fill="#051c12" />
          <rect x="34" y="30" width="252" height="124" rx="14" fill="#0f766e" stroke="#6b3e1b" strokeWidth="10" />
          <circle cx="46" cy="42" r="8" fill="#020617" />
          <circle cx="160" cy="39" r="7" fill="#020617" />
          <circle cx="274" cy="42" r="8" fill="#020617" />
          <circle cx="46" cy="142" r="8" fill="#020617" />
          <circle cx="160" cy="145" r="7" fill="#020617" />
          <circle cx="274" cy="142" r="8" fill="#020617" />
          <circle cx="102" cy="92" r="9" fill="#f8fafc" />
          <circle cx="198" cy="92" r="9" fill="#111827" stroke="#f8fafc" strokeWidth="1.5" />
          <circle cx="182" cy="83" r="8" fill="#eab308" />
          <circle cx="182" cy="101" r="8" fill="#dc2626" />
          <circle cx="214" cy="83" r="8" fill="#2563eb" />
          <circle cx="214" cy="101" r="8" fill="#9333ea" />
          <line x1="48" y1="118" x2="94" y2="96" stroke="#fde68a" strokeWidth="3.5" strokeLinecap="round" />
          <text x="160" y="182" textAnchor="middle" fill="#6ee7b7" fontFamily="Outfit, sans-serif" fontSize="13" fontWeight="700">
            8 BALL POOL · USER VS USER
          </text>
        </svg>
      )}
      {!['chess', 'carrom', 'ludo', 'pool', 'colour_game', 'number_game', 'football', 'quiz', 'arcade', 'andar_bahar', 'candy_crush'].includes(gameId) && (
        <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#062115] to-[#064e3b] p-6 text-center">
          <span className="font-display text-lg font-semibold text-emerald-100">{title}</span>
        </div>
      )}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#04110b]/85 via-transparent to-transparent" />
    </div>
  );
}
