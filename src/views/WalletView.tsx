import { Coins, History, ShieldCheck } from 'lucide-react';
import { usePlatform } from '../context/PlatformContext.tsx';

export function WalletView() {
  const { user, wallet, transactions, openAuthModal } = usePlatform();

  if (!user) {
    return (
      <div className="mx-auto max-w-xl rounded-xl border border-slate-800 bg-[#0d142f] p-8 text-center">
        <Coins className="mx-auto h-10 w-10 text-amber-400" />
        <h2 className="mt-3 font-display text-2xl font-bold text-white">Virtual Entertainment Wallet</h2>
        <p className="mt-2 text-sm text-slate-300">
          Log in via Mobile OTP, Email, or Google to manage your virtual coins and view your match transaction ledger. New accounts start at 0 coins.
        </p>
        <p className="mt-2 text-xs text-slate-400">
          Coins are non-transferable entertainment credits with zero monetary value or cash redemption.
        </p>
        <button
          type="button"
          onClick={() => openAuthModal('google')}
          className="mt-5 rounded-lg bg-sky-500 px-5 py-2.5 text-sm font-semibold text-slate-950 hover:bg-sky-400"
        >
          Log In to Open Wallet
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-slate-800 bg-[#0d142f] p-5">
          <p className="text-xs text-slate-400">Main Coin Balance</p>
          <p className="mt-1.5 font-mono text-3xl font-bold tabular-nums text-amber-300">
            {(wallet?.coinBalance ?? 0).toLocaleString()}
          </p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#0d142f] p-5">
          <p className="text-xs text-slate-400">Total Coins Won</p>
          <p className="mt-1.5 font-mono text-3xl font-bold tabular-nums text-sky-400">
            {(wallet?.totalEarned ?? 0).toLocaleString()}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2.5 rounded-xl border border-slate-800 bg-[#0b1128] px-4 py-3 text-xs text-slate-300">
        <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-400" />
        <span>
          Entertainment Policy: All MALAMAL 365 coins are non-transferable virtual credits for gameplay only. No real-money wagering, cash-out, or cash-equivalent prizes exist on this platform.
        </span>
      </div>

      <div className="rounded-xl border border-slate-800 bg-[#0d142f] p-5">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-sky-400" />
            <h3 className="font-display text-base font-semibold text-white">Coin Transaction Ledger</h3>
          </div>
          <span className="font-mono text-xs text-slate-400">{transactions.length} entries</span>
        </div>

        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="py-2.5 pr-4 font-medium">Type</th>
                <th className="py-2.5 pr-4 font-medium">Game / Source</th>
                <th className="py-2.5 pr-4 font-medium">Note</th>
                <th className="py-2.5 pr-4 text-right font-medium">Amount</th>
                <th className="py-2.5 text-right font-medium">Balance After</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {transactions.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-slate-500">
                    No coin transactions recorded yet.
                  </td>
                </tr>
              ) : (
                transactions.map((tx) => (
                  <tr key={tx.id} className="hover:bg-slate-800/30">
                    <td className="py-2.5 pr-4 font-mono text-slate-200">{tx.type}</td>
                    <td className="py-2.5 pr-4 text-slate-300">{tx.gameId}</td>
                    <td className="max-w-xs truncate py-2.5 pr-4 text-slate-400">{tx.note}</td>
                    <td
                      className={`py-2.5 pr-4 text-right font-mono font-semibold ${
                        tx.amount >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {tx.amount >= 0 ? `+${tx.amount}` : tx.amount}
                    </td>
                    <td className="py-2.5 text-right font-mono text-slate-200">
                      {tx.balanceAfter.toLocaleString()}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
