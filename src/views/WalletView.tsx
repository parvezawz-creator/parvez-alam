import { useState } from 'react';
import {
  ArrowDownCircle,
  ArrowUpCircle,
  Check,
  Coins,
  Copy,
  ExternalLink,
  History,
  ShieldCheck,
} from 'lucide-react';
import { usePlatform } from '../context/PlatformContext.tsx';

export function WalletView() {
  const {
    user,
    wallet,
    transactions,
    upiSettings,
    paymentRequests,
    submitDepositRequest,
    submitWithdrawalRequest,
    openAuthModal,
  } = usePlatform();

  const [activeTab, setActiveTab] = useState<'deposit' | 'withdraw'>('deposit');
  const [copiedUpi, setCopiedUpi] = useState(false);

  // Deposit form state
  const [depAmount, setDepAmount] = useState<number>(500);
  const [depUtr, setDepUtr] = useState('');
  const [depNote, setDepNote] = useState('');
  const [depSubmitting, setDepSubmitting] = useState(false);
  const [depError, setDepError] = useState<string | null>(null);

  // Withdrawal form state
  const [wdAmount, setWdAmount] = useState<number>(200);
  const [wdUpiId, setWdUpiId] = useState('');
  const [wdNote, setWdNote] = useState('');
  const [wdSubmitting, setWdSubmitting] = useState(false);
  const [wdError, setWdError] = useState<string | null>(null);

  if (!user) {
    return (
      <div className="mx-auto max-w-xl rounded-xl border border-emerald-900/60 bg-[#091c13] p-8 text-center">
        <Coins className="mx-auto h-10 w-10 text-amber-400" />
        <h2 className="mt-3 font-display text-2xl font-bold text-white">UPI Wallet · Deposit &amp; Withdraw</h2>
        <p className="mt-2 text-sm text-slate-300">
          Log in via Mobile OTP, Email, or Google to deposit via Admin UPI, request UPI withdrawals, and view your transaction ledger.
        </p>
        <button
          type="button"
          onClick={() => openAuthModal('google')}
          className="mt-5 rounded-lg bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400"
        >
          Log In to Open Wallet
        </button>
      </div>
    );
  }

  const adminUpi = (upiSettings?.upiId || '').trim();
  const adminUpiName = (upiSettings?.upiName || 'DHOOM Desk').trim();
  const minDeposit = upiSettings?.minDeposit ?? 100;
  const minWithdrawal = upiSettings?.minWithdrawal ?? 200;
  const paymentsEnabled = upiSettings ? upiSettings.enabled : true;
  const validAdminUpi = /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9.-]{2,32}$/.test(adminUpi);
  const safeDepAmount = Number.isFinite(depAmount) && depAmount >= minDeposit ? Math.round(depAmount) : minDeposit;

  const upiDeepLink = validAdminUpi
    ? `upi://pay?pa=${encodeURIComponent(adminUpi)}&pn=${encodeURIComponent(adminUpiName)}&am=${safeDepAmount}&cu=INR&tn=${encodeURIComponent('DHOOM Deposit')}`
    : '';

  const pendingCount = paymentRequests.filter((r) => r.status === 'pending').length;

  const copyAdminUpi = () => {
    if (!adminUpi) return;
    void navigator.clipboard.writeText(adminUpi);
    setCopiedUpi(true);
    setTimeout(() => setCopiedUpi(false), 1800);
  };

  const handleDepositSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setDepError(null);
    setDepSubmitting(true);
    try {
      await submitDepositRequest({
        amount: depAmount,
        utrNumber: depUtr,
        note: depNote,
      });
      setDepUtr('');
      setDepNote('');
    } catch (err) {
      setDepError(err instanceof Error ? err.message : 'Unable to submit deposit request.');
    } finally {
      setDepSubmitting(false);
    }
  };

  const handleWithdrawalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setWdError(null);
    setWdSubmitting(true);
    try {
      await submitWithdrawalRequest({
        amount: wdAmount,
        userUpiId: wdUpiId,
        note: wdNote,
      });
      setWdNote('');
    } catch (err) {
      setWdError(err instanceof Error ? err.message : 'Unable to submit withdrawal request.');
    } finally {
      setWdSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid gap-4 md:grid-cols-3">
        <div className="rounded-xl border border-emerald-900/60 bg-[#091c13] p-5">
          <p className="text-xs text-slate-400">Available Balance</p>
          <p className="mt-1.5 font-mono text-3xl font-bold tabular-nums text-amber-300">
            {(wallet?.coinBalance ?? 0).toLocaleString()}
          </p>
        </div>
        <div className="rounded-xl border border-emerald-900/60 bg-[#091c13] p-5">
          <p className="text-xs text-slate-400">Total Coins Won</p>
          <p className="mt-1.5 font-mono text-3xl font-bold tabular-nums text-emerald-400">
            {(wallet?.totalEarned ?? 0).toLocaleString()}
          </p>
        </div>
        <div className="rounded-xl border border-emerald-900/60 bg-[#091c13] p-5">
          <p className="text-xs text-slate-400">Pending UPI Requests</p>
          <p className="mt-1.5 font-mono text-3xl font-bold tabular-nums text-emerald-400">{pendingCount}</p>
        </div>
      </div>

      {/* Deposit & Withdraw UPI Desk */}
      <div className="rounded-xl border border-emerald-900/60 bg-[#091c13] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-emerald-900/60 pb-4">
          <div>
            <h2 className="font-display text-lg font-bold text-white">UPI Deposit &amp; Withdrawal</h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Deposit directly to Admin&apos;s UPI ID or enter your own UPI ID for fast withdrawal payouts.
            </p>
          </div>

          <div className="flex items-center gap-1.5 rounded-lg border border-emerald-800/60 bg-[#05120c] p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setActiveTab('deposit')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 transition-colors ${
                activeTab === 'deposit'
                  ? 'bg-emerald-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <ArrowDownCircle className="h-3.5 w-3.5" />
              Deposit (Add Balance)
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('withdraw')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 transition-colors ${
                activeTab === 'withdraw'
                  ? 'bg-amber-400 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <ArrowUpCircle className="h-3.5 w-3.5" />
              Withdraw (To Your UPI)
            </button>
          </div>
        </div>

        {activeTab === 'deposit' ? (
          <div className="mt-5 grid gap-6 lg:grid-cols-2">
            {/* Step 1: Official Admin UPI Details */}
            <div className="space-y-4 rounded-xl border border-emerald-900/60 bg-[#06150e] p-4">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-semibold text-emerald-400">STEP 1 · PAY TO ADMIN UPI</span>
                <span className="font-mono text-[11px] text-slate-400">Min: {minDeposit}</span>
              </div>

              {validAdminUpi && paymentsEnabled ? (
                <>
                  <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 p-4">
                    <p className="text-[11px] text-emerald-300">Official Receiver Name: {adminUpiName}</p>
                    <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-base font-bold text-white break-all">{adminUpi}</span>
                      <button
                        type="button"
                        onClick={copyAdminUpi}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
                      >
                        {copiedUpi ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                        {copiedUpi ? 'Copied UPI' : 'Copy UPI ID'}
                      </button>
                    </div>
                  </div>

                  {upiSettings?.depositNote && (
                    <p className="text-xs leading-relaxed text-slate-300">{upiSettings.depositNote}</p>
                  )}

                  {upiDeepLink && (
                    <a
                      href={upiDeepLink}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-4 py-2.5 text-xs font-semibold text-emerald-200 transition-colors hover:bg-emerald-500/25"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Open UPI App to Pay ₹{safeDepAmount.toLocaleString()}
                    </a>
                  )}
                </>
              ) : (
                <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 text-xs leading-relaxed text-amber-200">
                  {!paymentsEnabled
                    ? 'UPI Deposits are temporarily paused by Admin.'
                    : 'Admin has not set an official UPI ID yet. Once Admin updates the UPI ID in the Admin Panel, it will appear here automatically.'}
                </div>
              )}
            </div>

            {/* Step 2: Submit Deposit Proof / UTR */}
            <form onSubmit={handleDepositSubmit} className="space-y-4 rounded-xl border border-emerald-900/60 bg-[#06150e] p-4">
              <span className="block font-mono text-xs font-semibold text-emerald-400">
                STEP 2 · ENTER UTR &amp; SUBMIT REQUEST
              </span>

              <div>
                <label className="text-xs font-medium text-slate-300">Deposit Amount</label>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  {[100, 500, 1000, 2000, 5000].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setDepAmount(preset)}
                      className={`rounded-md border px-2.5 py-1 font-mono text-xs font-semibold transition-colors ${
                        depAmount === preset
                          ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300'
                          : 'border-emerald-800/60 bg-[#05120c] text-slate-300 hover:border-slate-500'
                      }`}
                    >
                      ₹{preset}
                    </button>
                  ))}
                </div>
                <input
                  type="number"
                  min={minDeposit}
                  max={1000000}
                  required
                  value={depAmount}
                  onChange={(e) => setDepAmount(Number(e.target.value))}
                  className="mt-2 w-full rounded-lg border border-emerald-800/60 bg-[#05120c] px-3 py-2 font-mono text-xs text-slate-100 focus:border-emerald-400 focus:outline-none"
                />
              </div>

              <div>
                <label className="text-xs font-medium text-slate-300">UTR / UPI Reference Number (12 Digits)</label>
                <input
                  type="text"
                  required
                  minLength={6}
                  maxLength={64}
                  value={depUtr}
                  onChange={(e) => setDepUtr(e.target.value)}
                  placeholder="e.g. 432198765432"
                  className="mt-1 w-full rounded-lg border border-emerald-800/60 bg-[#05120c] px-3 py-2 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
                />
              </div>

              <div>
                <label className="text-xs font-medium text-slate-300">Sender Name / Note (Optional)</label>
                <input
                  type="text"
                  maxLength={200}
                  value={depNote}
                  onChange={(e) => setDepNote(e.target.value)}
                  placeholder="Paid via GPay / PhonePe"
                  className="mt-1 w-full rounded-lg border border-emerald-800/60 bg-[#05120c] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
                />
              </div>

              {depError && (
                <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                  {depError}
                </div>
              )}

              <button
                type="submit"
                disabled={depSubmitting || !validAdminUpi || !paymentsEnabled}
                className="w-full rounded-lg bg-emerald-500 px-4 py-2.5 text-xs font-bold text-slate-950 transition-colors hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {depSubmitting ? 'Submitting Deposit...' : 'Submit Deposit Request for Admin Approval'}
              </button>
            </form>
          </div>
        ) : (
          <form onSubmit={handleWithdrawalSubmit} className="mt-5 grid gap-5 rounded-xl border border-emerald-900/60 bg-[#06150e] p-5 lg:grid-cols-2">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-semibold text-amber-400">REQUEST WITHDRAWAL TO YOUR UPI</span>
                <span className="font-mono text-[11px] text-slate-400">Min: {minWithdrawal}</span>
              </div>

              <div>
                <label className="text-xs font-medium text-slate-300">Withdrawal Amount</label>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  {[200, 500, 1000, 2500, 5000].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setWdAmount(preset)}
                      className={`rounded-md border px-2.5 py-1 font-mono text-xs font-semibold transition-colors ${
                        wdAmount === preset
                          ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                          : 'border-emerald-800/60 bg-[#05120c] text-slate-300 hover:border-slate-500'
                      }`}
                    >
                      ₹{preset}
                    </button>
                  ))}
                </div>
                <input
                  type="number"
                  min={minWithdrawal}
                  max={Math.max(minWithdrawal, wallet?.coinBalance ?? minWithdrawal)}
                  required
                  value={wdAmount}
                  onChange={(e) => setWdAmount(Number(e.target.value))}
                  className="mt-2 w-full rounded-lg border border-emerald-800/60 bg-[#05120c] px-3 py-2 font-mono text-xs text-slate-100 focus:border-amber-400 focus:outline-none"
                />
              </div>

              <div>
                <label className="text-xs font-medium text-slate-300">Your UPI ID (Admin will pay to this UPI)</label>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={wdUpiId}
                  onChange={(e) => setWdUpiId(e.target.value)}
                  placeholder="yourname@okicici or 9876543210@ybl"
                  className="mt-1 w-full rounded-lg border border-emerald-800/60 bg-[#05120c] px-3 py-2 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-col justify-between space-y-4">
              <div className="space-y-3">
                <div>
                  <label className="text-xs font-medium text-slate-300">Account Holder Name / Note (Optional)</label>
                  <input
                    type="text"
                    maxLength={200}
                    value={wdNote}
                    onChange={(e) => setWdNote(e.target.value)}
                    placeholder="UPI registered name"
                    className="mt-1 w-full rounded-lg border border-emerald-800/60 bg-[#05120c] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                  />
                </div>
                <div className="rounded-lg border border-emerald-900/60 bg-[#05120c] p-3 text-xs text-slate-300">
                  Requested amount is temporarily held from your wallet while Admin sends the UPI payment. If rejected, full amount is refunded automatically.
                </div>
              </div>

              {wdError && (
                <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                  {wdError}
                </div>
              )}

              <button
                type="submit"
                disabled={wdSubmitting || !paymentsEnabled || (wallet?.coinBalance ?? 0) < minWithdrawal}
                className="w-full rounded-lg bg-amber-400 px-4 py-2.5 text-xs font-bold text-slate-950 transition-colors hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {wdSubmitting ? 'Submitting Withdrawal...' : 'Submit Withdrawal Request'}
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Deposit & Withdrawal Requests Tracker */}
      <div className="rounded-xl border border-emerald-900/60 bg-[#091c13] p-5">
        <div className="flex items-center justify-between border-b border-emerald-900/60 pb-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            <h3 className="font-display text-base font-semibold text-white">Deposit &amp; Withdrawal Requests</h3>
          </div>
          <span className="font-mono text-xs text-slate-400">{paymentRequests.length} requests</span>
        </div>

        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-emerald-900/60 text-slate-400">
                <th className="py-2.5 pr-4 font-medium">Type</th>
                <th className="py-2.5 pr-4 font-medium">Amount</th>
                <th className="py-2.5 pr-4 font-medium">UPI ID</th>
                <th className="py-2.5 pr-4 font-medium">UTR / Ref</th>
                <th className="py-2.5 pr-4 font-medium">Status</th>
                <th className="py-2.5 font-medium">Admin Remark</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {paymentRequests.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-slate-500">
                    No deposit or withdrawal requests yet.
                  </td>
                </tr>
              ) : (
                paymentRequests.map((req) => (
                  <tr key={req.id} className="hover:bg-slate-800/30">
                    <td className="py-2.5 pr-4 font-mono font-semibold uppercase">
                      <span className={req.type === 'deposit' ? 'text-emerald-400' : 'text-amber-300'}>
                        {req.type}
                      </span>
                    </td>
                    <td className="py-2.5 pr-4 font-mono font-bold text-white">
                      ₹{req.amount.toLocaleString()}
                    </td>
                    <td className="py-2.5 pr-4 font-mono text-slate-300">{req.upiId}</td>
                    <td className="py-2.5 pr-4 font-mono text-slate-400">{req.utrNumber || '—'}</td>
                    <td className="py-2.5 pr-4 font-mono font-semibold uppercase">
                      <span
                        className={
                          req.status === 'approved'
                            ? 'text-emerald-400'
                            : req.status === 'rejected'
                              ? 'text-rose-400'
                              : 'text-emerald-400'
                        }
                      >
                        {req.status === 'approved'
                          ? req.type === 'deposit'
                            ? 'Credited'
                            : 'Paid'
                          : req.status}
                      </span>
                    </td>
                    <td className="max-w-xs truncate py-2.5 text-slate-400">{req.adminNote || '—'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="rounded-xl border border-emerald-900/60 bg-[#091c13] p-5">
        <div className="flex items-center justify-between border-b border-emerald-900/60 pb-3">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-emerald-400" />
            <h3 className="font-display text-base font-semibold text-white">Coin Transaction Ledger</h3>
          </div>
          <span className="font-mono text-xs text-slate-400">{transactions.length} entries</span>
        </div>

        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-emerald-900/60 text-slate-400">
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

