import { useState } from 'react';
import { Code2, Database, FileText, Layers, Smartphone } from 'lucide-react';
import { MobileInstallActions } from '../components/MobileInstallControls.tsx';

type DocTab = 'architecture' | 'schema' | 'mobile' | 'backend' | 'api';

const PG_SCHEMA_PREVIEW = `CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  external_uid VARCHAR(128) NOT NULL UNIQUE,
  email VARCHAR(254) NOT NULL UNIQUE,
  display_name VARCHAR(64) NOT NULL,
  role admin_role_enum NOT NULL DEFAULT 'player',
  status user_status_enum NOT NULL DEFAULT 'active',
  rank_points INTEGER NOT NULL DEFAULT 100
);

CREATE TABLE virtual_wallets (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  coin_balance INTEGER NOT NULL DEFAULT 0 CHECK (coin_balance >= 0),
  bonus_coins INTEGER NOT NULL DEFAULT 0 CHECK (bonus_coins >= 0),
  promo_coins INTEGER NOT NULL DEFAULT 0 CHECK (promo_coins >= 0)
);`;

const FLUTTER_SNIPPET = `// deliverables/flutter_app/lib/main.dart
class ArenaLobbyScreen extends StatefulWidget {
  const ArenaLobbyScreen({super.key});
  // Connects to wss://.../ws via ArenaSocketClient
  // Supports all 14 DHOOM modules on Android & iOS
}`;

const NESTJS_SNIPPET = `// deliverables/nestjs_backend/src/game/game.gateway.ts
@WebSocketGateway({ namespace: '/ws', cors: { origin: false } })
export class GameGateway {
  @SubscribeMessage('prediction:bet')
  handlePredictionBet(@MessageBody() data: { roundId: string; pick: string; stake: number }) {
    return { event: 'prediction:locked', data };
  }
}`;

export function DeliverablesView() {
  const [tab, setTab] = useState<DocTab>('architecture');

  const tabs: Array<{ id: DocTab; label: string; icon: typeof Layers }> = [
    { id: 'architecture', label: 'Architecture & Deliverables', icon: Layers },
    { id: 'schema', label: 'PostgreSQL Schema', icon: Database },
    { id: 'mobile', label: 'Flutter Android / iOS', icon: Smartphone },
    { id: 'backend', label: 'NestJS & Docker', icon: Code2 },
    { id: 'api', label: 'API & Testing Docs', icon: FileText },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2">
        {tabs.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                tab === t.id
                  ? 'bg-emerald-500 text-slate-950'
                  : 'border border-emerald-900/60 bg-[#091c13] text-slate-300 hover:border-emerald-800/60'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {tab === 'architecture' && (
        <div className="grid gap-4 md:grid-cols-2">
          {[
            { title: '01. Flutter Android & iOS Source', path: 'deliverables/flutter_app/', desc: 'Dart Material 3 gaming lobby, WebSocket channel, AndroidManifest.xml & iOS Info.plist.' },
            { title: '02. Responsive Web Platform', path: 'src/ + server.ts', desc: 'Live Express + WebSocket + React SPA running all 14 server-authoritative games.' },
            { title: '03. Next.js Web Scaffold', path: 'deliverables/nextjs_web/', desc: 'App Router layout and metadata blueprint for SSR deployment.' },
            { title: '04. Dedicated Admin Dashboard', path: 'src/views/AdminDashboard.tsx', desc: 'Multi-role RBAC console for users, coins/refunds, game config, tournaments, security logs.' },
            { title: '05. NestJS & Redis Backend', path: 'deliverables/nestjs_backend/', desc: 'Modular NestJS WebSocket gateway, HMAC wallet signer, and Docker Compose stack.' },
            { title: '06. PostgreSQL 16 Schema', path: 'deliverables/database/schema.sql', desc: 'Normalized DDL with virtual wallet constraints, ledgers, tournaments, and security logs.' },
          ].map((item) => (
            <div key={item.title} className="rounded-xl border border-emerald-900/60 bg-[#091c13] p-5">
              <p className="font-display text-base font-bold text-white">{item.title}</p>
              <p className="mt-1 font-mono text-xs text-emerald-400">{item.path}</p>
              <p className="mt-2 text-xs text-slate-300">{item.desc}</p>
            </div>
          ))}
        </div>
      )}

      {tab === 'schema' && (
        <div className="rounded-xl border border-emerald-900/60 bg-[#091c13] p-5">
          <p className="font-mono text-xs text-emerald-400">deliverables/database/schema.sql</p>
          <pre className="mt-3 overflow-x-auto rounded-lg border border-emerald-900/60 bg-[#05120c] p-4 font-mono text-xs text-slate-200">
            {PG_SCHEMA_PREVIEW}
          </pre>
        </div>
      )}

      {tab === 'mobile' && (
        <div className="space-y-4 rounded-xl border border-emerald-900/60 bg-[#091c13] p-5">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-emerald-900/60 pb-4">
            <div>
              <h3 className="font-display text-base font-bold text-white">Android APK & Installable Mobile App</h3>
              <p className="mt-1 text-xs text-slate-300">
                Install directly on Android via Chrome WebAPK or download the complete Flutter Android Gradle project to compile a signed release APK (`flutter build apk --release`).
              </p>
            </div>
            <MobileInstallActions />
          </div>
          <p className="font-mono text-xs text-emerald-400">deliverables/flutter_app/lib/main.dart</p>
          <pre className="overflow-x-auto rounded-lg border border-emerald-900/60 bg-[#05120c] p-4 font-mono text-xs text-slate-200">
            {FLUTTER_SNIPPET}
          </pre>
        </div>
      )}

      {tab === 'backend' && (
        <div className="rounded-xl border border-emerald-900/60 bg-[#091c13] p-5">
          <p className="font-mono text-xs text-emerald-400">deliverables/nestjs_backend/src/game/game.gateway.ts</p>
          <pre className="mt-3 overflow-x-auto rounded-lg border border-emerald-900/60 bg-[#05120c] p-4 font-mono text-xs text-slate-200">
            {NESTJS_SNIPPET}
          </pre>
        </div>
      )}

      {tab === 'api' && (
        <div className="space-y-4 rounded-xl border border-emerald-900/60 bg-[#091c13] p-5 text-xs text-slate-300">
          <h3 className="font-display text-base font-bold text-white">REST, WebSocket & Documentation Files</h3>
          <ul className="space-y-2 font-mono text-emerald-300">
            <li>deliverables/docs/ARCHITECTURE.md</li>
            <li>deliverables/docs/API_DOCUMENTATION.md (and live /api/docs/openapi.json)</li>
            <li>deliverables/docs/INSTALLATION_GUIDE.md</li>
            <li>deliverables/docs/PRODUCTION_DEPLOYMENT_GUIDE.md</li>
            <li>deliverables/docs/TESTING_REPORT.md + tests/malamal.test.ts</li>
          </ul>
        </div>
      )}
    </div>
  );
}
