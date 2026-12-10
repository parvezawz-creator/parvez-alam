import { useEffect, useState } from 'react';
import { ArrowRight, KeyRound, Lock, LogOut, Mail, Phone, RefreshCw, ShieldCheck, Smartphone, UserCheck, X } from 'lucide-react';
import { type AuthModalTab, usePlatform } from '../context/PlatformContext.tsx';

const COUNTRY_CODES = [
  { code: '+91', label: '+91 (IN)' },
  { code: '+1', label: '+1 (US/CA)' },
  { code: '+44', label: '+44 (UK)' },
  { code: '+971', label: '+971 (UAE)' },
  { code: '+977', label: '+977 (NP)' },
  { code: '+880', label: '+880 (BD)' },
  { code: '+92', label: '+92 (PK)' },
];

const RECAPTCHA_CONTAINER_ID = 'dhoom-recaptcha-container';

type EmailMode = 'signin' | 'signup' | 'reset';

interface AuthModalProps {
  onAdminSuccess?: () => void;
}

export function AuthModal({ onAdminSuccess }: AuthModalProps) {
  const {
    authModalOpen,
    authModalDefaultTab,
    closeAuthModal,
    sendPhoneOtp,
    verifyPhoneOtp,
    resetPhoneOtpSession,
    signInWithEmail,
    registerWithEmail,
    sendPasswordReset,
    signInWithGoogle,
    isAdmin,
    adminRole,
    adminSession,
    adminAuthStatus,
    claimAdminPassword,
    loginAdminPassword,
    logoutAdmin,
  } = usePlatform();

  const [activeTab, setActiveTab] = useState<AuthModalTab>(authModalDefaultTab);

  // Phone OTP state
  const [countryCode, setCountryCode] = useState('+91');
  const [phoneInput, setPhoneInput] = useState('');
  const [phoneName, setPhoneName] = useState('');
  const [otpSentTo, setOtpSentTo] = useState<string | null>(null);
  const [otpCode, setOtpCode] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);

  // Email state
  const [emailMode, setEmailMode] = useState<EmailMode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [emailName, setEmailName] = useState('');

  // Admin login state
  const [adminEmail, setAdminEmail] = useState('parvezawz@gmail.com');
  const [adminPassword, setAdminPassword] = useState('');
  const [adminConfirmPassword, setAdminConfirmPassword] = useState('');

  // Shared UI state
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  useEffect(() => {
    if (adminAuthStatus?.adminEmail) {
      setAdminEmail(adminAuthStatus.adminEmail);
    }
  }, [adminAuthStatus?.adminEmail]);

  useEffect(() => {
    if (authModalOpen) {
      setActiveTab(authModalDefaultTab);
      setErrorMsg(null);
      setInfoMsg(null);
    }
  }, [authModalOpen, authModalDefaultTab]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setTimeout(() => setResendCooldown((prev) => Math.max(0, prev - 1)), 1000);
    return () => clearTimeout(timer);
  }, [resendCooldown]);

  useEffect(() => {
    if (!authModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) closeAuthModal();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [authModalOpen, busy, closeAuthModal]);

  if (!authModalOpen) return null;

  const isFirstRunAdminSetup = Boolean(
    adminAuthStatus && !adminAuthStatus.passwordClaimed && !adminAuthStatus.envPasscodeConfigured
  );

  const formatPhoneE164 = () => {
    const trimmed = phoneInput.trim().replace(/[\s\-()]/g, '');
    if (trimmed.startsWith('+')) return trimmed;
    const digitsOnly = trimmed.replace(/^0+/, '').replace(/\D/g, '');
    return `${countryCode}${digitsOnly}`;
  };

  const handleSendOtp = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    const fullPhone = formatPhoneE164();
    setBusy(true);
    try {
      await sendPhoneOtp(fullPhone, RECAPTCHA_CONTAINER_ID);
      setOtpSentTo(fullPhone);
      setOtpCode('');
      setResendCooldown(30);
      setInfoMsg(`6-digit OTP sent to ${fullPhone}. Enter it below to verify.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to send OTP.');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setBusy(true);
    try {
      await verifyPhoneOtp(otpCode, phoneName);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'OTP verification failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleChangePhone = () => {
    resetPhoneOtpSession();
    setOtpSentTo(null);
    setOtpCode('');
    setErrorMsg(null);
    setInfoMsg(null);
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setBusy(true);
    try {
      if (emailMode === 'signin') {
        await signInWithEmail(email, password);
      } else if (emailMode === 'signup') {
        await registerWithEmail(email, password, emailName);
      } else {
        await sendPasswordReset(email);
        setInfoMsg('Password reset link sent! Check your inbox and spam folder.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Email authentication failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleLogin = async (fromAdminTab = false) => {
    setErrorMsg(null);
    setInfoMsg(null);
    setBusy(true);
    try {
      const signedInUser = await signInWithGoogle();
      if (fromAdminTab && signedInUser) {
        onAdminSuccess?.();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    if (isFirstRunAdminSetup) {
      if (adminPassword.length < 8) {
        setErrorMsg('Admin password must be at least 8 characters long.');
        return;
      }
      if (adminPassword !== adminConfirmPassword) {
        setErrorMsg('Passwords do not match.');
        return;
      }
      setBusy(true);
      try {
        await claimAdminPassword(adminEmail, adminPassword);
        setAdminPassword('');
        setAdminConfirmPassword('');
        closeAuthModal();
        onAdminSuccess?.();
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to set up admin password.');
      } finally {
        setBusy(false);
      }
      return;
    }

    setBusy(true);
    try {
      await loginAdminPassword(adminEmail, adminPassword);
      setAdminPassword('');
      closeAuthModal();
      onAdminSuccess?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Invalid admin credentials.');
    } finally {
      setBusy(false);
    }
  };

  const switchTab = (tab: AuthModalTab) => {
    setActiveTab(tab);
    setErrorMsg(null);
    setInfoMsg(null);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#020a06]/80 p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) closeAuthModal();
      }}
    >
      <div className="relative max-h-[92vh] w-full max-w-md overflow-y-auto rounded-2xl border border-emerald-800/70 bg-[#091c13] shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between border-b border-emerald-900/60 px-6 py-4">
          <div>
            <p className="font-mono text-[11px] font-semibold text-emerald-400">
              {activeTab === 'admin' ? 'DHOOM ADMIN ACCESS' : 'DHOOM PLAYER ACCOUNT'}
            </p>
            <h2 id="auth-modal-title" className="mt-0.5 font-display text-xl font-bold text-white">
              {activeTab === 'admin'
                ? isFirstRunAdminSetup
                  ? 'Set Up Admin Login'
                  : 'Admin Console Sign In'
                : 'Log In / Create Account'}
            </h2>
          </div>
          <button
            type="button"
            onClick={closeAuthModal}
            disabled={busy}
            aria-label="Close sign-in modal"
            className="rounded-lg border border-emerald-900/60 bg-[#05120c] p-1.5 text-slate-400 hover:text-white disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Auth Method Tabs */}
        <div className="grid grid-cols-4 gap-1 border-b border-emerald-900/60 bg-[#06150e] p-2">
          <button
            type="button"
            onClick={() => switchTab('google')}
            className={`inline-flex items-center justify-center gap-1 rounded-lg px-2 py-2 text-[11px] font-semibold transition-colors ${
              activeTab === 'google'
                ? 'bg-emerald-500 text-slate-950'
                : 'text-slate-300 hover:bg-emerald-900/40 hover:text-white'
            }`}
          >
            <UserCheck className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Google</span>
          </button>
          <button
            type="button"
            onClick={() => switchTab('phone')}
            className={`inline-flex items-center justify-center gap-1 rounded-lg px-2 py-2 text-[11px] font-semibold transition-colors ${
              activeTab === 'phone'
                ? 'bg-emerald-500 text-slate-950'
                : 'text-slate-300 hover:bg-emerald-900/40 hover:text-white'
            }`}
          >
            <Phone className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Mobile</span>
          </button>
          <button
            type="button"
            onClick={() => switchTab('email')}
            className={`inline-flex items-center justify-center gap-1 rounded-lg px-2 py-2 text-[11px] font-semibold transition-colors ${
              activeTab === 'email'
                ? 'bg-emerald-500 text-slate-950'
                : 'text-slate-300 hover:bg-emerald-900/40 hover:text-white'
            }`}
          >
            <Mail className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Email</span>
          </button>
          <button
            type="button"
            onClick={() => switchTab('admin')}
            className={`inline-flex items-center justify-center gap-1 rounded-lg px-2 py-2 text-[11px] font-semibold transition-colors ${
              activeTab === 'admin'
                ? 'bg-amber-400 text-slate-950'
                : 'text-amber-300/90 hover:bg-slate-800/60 hover:text-amber-200'
            }`}
          >
            <Lock className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Admin</span>
          </button>
        </div>

        <div className="space-y-4 p-6">
          {errorMsg && (
            <div className="space-y-2 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs leading-relaxed text-rose-200">
              <p>{errorMsg}</p>
              {activeTab !== 'google' && activeTab !== 'admin' && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleGoogleLogin(false)}
                    className="rounded-lg bg-amber-400 px-3 py-1.5 text-[11px] font-bold text-slate-950 hover:bg-amber-300"
                  >
                    Log In with Google Instead
                  </button>
                  {(errorMsg.includes('Firebase Console') || errorMsg.includes('Authorized domains')) && (
                    <a
                      href={
                        errorMsg.includes('Authorized domains')
                          ? 'https://console.firebase.google.com/project/gen-lang-client-0168272202/authentication/settings'
                          : 'https://console.firebase.google.com/project/gen-lang-client-0168272202/authentication/providers'
                      }
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] font-semibold text-emerald-300 underline hover:text-emerald-200"
                    >
                      Open Firebase Settings →
                    </a>
                  )}
                </div>
              )}
              {errorMsg.includes('Authorized domains') && (
                <p className="font-mono text-[10px] text-amber-200">
                  Domain: {typeof window !== 'undefined' ? window.location.hostname : ''}
                </p>
              )}
            </div>
          )}
          {infoMsg && (
            <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2.5 text-xs leading-relaxed text-emerald-200">
              {infoMsg}
            </div>
          )}

          {/* TAB 1: MOBILE PHONE OTP */}
          {activeTab === 'phone' && (
            <>
              {!otpSentTo ? (
                <form onSubmit={handleSendOtp} className="space-y-3.5">
                  <div>
                    <label htmlFor="auth-phone-name" className="block text-xs font-medium text-slate-300">
                      Player Name (Optional)
                    </label>
                    <input
                      id="auth-phone-name"
                      type="text"
                      maxLength={48}
                      value={phoneName}
                      onChange={(e) => setPhoneName(e.target.value)}
                      placeholder="e.g., Rahul_365"
                      className="mt-1 w-full rounded-lg border border-emerald-800/60 bg-[#05120c] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="auth-phone-number" className="block text-xs font-medium text-slate-300">
                      Mobile Phone Number
                    </label>
                    <div className="mt-1 flex gap-2">
                      <select
                        aria-label="Country code"
                        value={countryCode}
                        onChange={(e) => setCountryCode(e.target.value)}
                        className="rounded-lg border border-emerald-800/60 bg-[#05120c] px-2.5 py-2 font-mono text-xs text-slate-100 focus:border-emerald-400 focus:outline-none"
                      >
                        {COUNTRY_CODES.map((c) => (
                          <option key={c.code} value={c.code}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                      <input
                        id="auth-phone-number"
                        type="tel"
                        required
                        inputMode="tel"
                        autoComplete="tel-national"
                        value={phoneInput}
                        onChange={(e) => setPhoneInput(e.target.value)}
                        placeholder="9876543210"
                        className="w-full rounded-lg border border-emerald-800/60 bg-[#05120c] px-3 py-2 font-mono text-xs text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
                      />
                    </div>
                    <p className="mt-1 text-[11px] text-slate-400">
                      We&apos;ll send a 6-digit SMS verification OTP via Firebase Phone Auth.
                    </p>
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-500 px-4 py-2.5 text-xs font-bold text-slate-950 transition-colors hover:bg-emerald-400 disabled:opacity-50"
                  >
                    <Smartphone className="h-3.5 w-3.5" />
                    {busy ? 'Sending OTP...' : 'Send Verification OTP'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleVerifyOtp} className="space-y-3.5">
                  <div className="flex items-center justify-between rounded-lg border border-emerald-900/60 bg-[#06150e] px-3 py-2 text-xs">
                    <span className="font-mono text-slate-200">{otpSentTo}</span>
                    <button
                      type="button"
                      onClick={handleChangePhone}
                      disabled={busy}
                      className="text-[11px] font-semibold text-emerald-400 hover:text-emerald-300"
                    >
                      Change Number
                    </button>
                  </div>

                  <div>
                    <label htmlFor="auth-otp-code" className="block text-xs font-medium text-slate-300">
                      Enter 6-Digit SMS OTP
                    </label>
                    <input
                      id="auth-otp-code"
                      type="text"
                      required
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="123456"
                      className="mt-1 w-full rounded-lg border border-emerald-800/60 bg-[#05120c] px-3 py-2.5 text-center font-mono text-base font-bold tracking-[0.35em] text-amber-300 placeholder:tracking-normal placeholder:text-slate-600 focus:border-emerald-400 focus:outline-none"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={busy || otpCode.length !== 6}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-400 px-4 py-2.5 text-xs font-bold text-slate-950 transition-colors hover:bg-emerald-300 disabled:opacity-50"
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    {busy ? 'Verifying OTP...' : 'Verify OTP & Sign In'}
                  </button>

                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>Didn&apos;t receive SMS?</span>
                    <button
                      type="button"
                      disabled={busy || resendCooldown > 0}
                      onClick={() => void handleSendOtp()}
                      className="inline-flex items-center gap-1 font-semibold text-emerald-400 hover:text-emerald-300 disabled:text-slate-500"
                    >
                      <RefreshCw className="h-3 w-3" />
                      {resendCooldown > 0 ? `Resend in ${resendCooldown}s` : 'Resend OTP'}
                    </button>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleGoogleLogin(false)}
                    className="w-full rounded-lg border border-emerald-800/60 bg-[#06150e] px-3 py-2 text-[11px] font-semibold text-amber-300 hover:border-amber-400"
                  >
                    SMS not arriving? Log In with Google instead
                  </button>
                </form>
              )}
              <div id={RECAPTCHA_CONTAINER_ID} />
            </>
          )}

          {/* TAB 2: EMAIL SIGN-IN / REGISTER / RESET */}
          {activeTab === 'email' && (
            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-1 rounded-lg border border-emerald-900/60 bg-[#06150e] p-1 text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => {
                    setEmailMode('signin');
                    setErrorMsg(null);
                    setInfoMsg(null);
                  }}
                  className={`rounded-md py-1.5 ${
                    emailMode === 'signin' ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEmailMode('signup');
                    setErrorMsg(null);
                    setInfoMsg(null);
                  }}
                  className={`rounded-md py-1.5 ${
                    emailMode === 'signup' ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Create Account
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEmailMode('reset');
                    setErrorMsg(null);
                    setInfoMsg(null);
                  }}
                  className={`rounded-md py-1.5 ${
                    emailMode === 'reset' ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Reset
                </button>
              </div>

              <form onSubmit={handleEmailSubmit} className="space-y-3.5">
                {emailMode === 'signup' && (
                  <div>
                    <label htmlFor="auth-email-name" className="block text-xs font-medium text-slate-300">
                      Player Name
                    </label>
                    <input
                      id="auth-email-name"
                      type="text"
                      maxLength={48}
                      value={emailName}
                      onChange={(e) => setEmailName(e.target.value)}
                      placeholder="e.g., Champion_07"
                      className="mt-1 w-full rounded-lg border border-emerald-800/60 bg-[#05120c] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
                    />
                  </div>
                )}

                <div>
                  <label htmlFor="auth-email-input" className="block text-xs font-medium text-slate-300">
                    Email Address
                  </label>
                  <input
                    id="auth-email-input"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="player@example.com"
                    className="mt-1 w-full rounded-lg border border-emerald-800/60 bg-[#05120c] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
                  />
                </div>

                {emailMode !== 'reset' && (
                  <div>
                    <label htmlFor="auth-email-password" className="block text-xs font-medium text-slate-300">
                      Password
                    </label>
                    <input
                      id="auth-email-password"
                      type="password"
                      required
                      minLength={6}
                      autoComplete={emailMode === 'signup' ? 'new-password' : 'current-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Minimum 6 characters"
                      className="mt-1 w-full rounded-lg border border-emerald-800/60 bg-[#05120c] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-500 px-4 py-2.5 text-xs font-bold text-slate-950 transition-colors hover:bg-emerald-400 disabled:opacity-50"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  {busy
                    ? 'Please wait...'
                    : emailMode === 'signin'
                      ? 'Log In with Email'
                      : emailMode === 'signup'
                        ? 'Create Player Account'
                        : 'Send Password Reset Link'}
                </button>
              </form>
            </div>
          )}

          {/* TAB 3: GOOGLE SIGN-IN */}
          {activeTab === 'google' && (
            <div className="space-y-4 text-center">
              <div className="rounded-xl border border-emerald-900/60 bg-[#06150e] p-4">
                <UserCheck className="mx-auto h-7 w-7 text-amber-300" />
                <p className="mt-2 text-xs font-semibold text-white">One-Tap Google Account Login</p>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                  Sync your Virtual Wallet, match history, and tournament rankings instantly with your Google account.
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleGoogleLogin(false)}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-amber-400 px-4 py-2.5 text-xs font-bold text-slate-950 transition-colors hover:bg-amber-300 disabled:opacity-50"
              >
                {busy ? 'Opening Google...' : 'Continue with Google'}
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* TAB 4: ADMIN LOGIN */}
          {activeTab === 'admin' && (
            <div className="space-y-4">
              {isAdmin ? (
                <div className="space-y-3.5 text-center">
                  <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4">
                    <ShieldCheck className="mx-auto h-7 w-7 text-emerald-400" />
                    <p className="mt-2 text-xs font-semibold text-white">Admin Session Active</p>
                    <p className="mt-1 font-mono text-[11px] text-emerald-200">
                      {adminSession?.email || adminAuthStatus?.adminEmail} · {adminRole}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      closeAuthModal();
                      onAdminSuccess?.();
                    }}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-amber-400 px-4 py-2.5 text-xs font-bold text-slate-950 transition-colors hover:bg-amber-300"
                  >
                    Open Admin Control Panel
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                  {adminSession && (
                    <button
                      type="button"
                      onClick={logoutAdmin}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-emerald-800/60 bg-[#06150e] px-4 py-2 text-xs font-medium text-slate-300 hover:text-white"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      Lock Admin Session
                    </button>
                  )}
                </div>
              ) : (
                <>
                  <form onSubmit={handleAdminSubmit} className="space-y-3.5">
                    <div>
                      <label htmlFor="auth-admin-email" className="block text-xs font-medium text-slate-300">
                        Admin Email
                      </label>
                      <input
                        id="auth-admin-email"
                        type="email"
                        required
                        autoComplete="username"
                        value={adminEmail}
                        onChange={(e) => setAdminEmail(e.target.value)}
                        placeholder="parvezawz@gmail.com"
                        className="mt-1 w-full rounded-lg border border-emerald-800/60 bg-[#05120c] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label htmlFor="auth-admin-password" className="block text-xs font-medium text-slate-300">
                        {isFirstRunAdminSetup ? 'Create Admin Password' : 'Admin Password'}
                      </label>
                      <input
                        id="auth-admin-password"
                        type="password"
                        required
                        minLength={8}
                        autoComplete={isFirstRunAdminSetup ? 'new-password' : 'current-password'}
                        value={adminPassword}
                        onChange={(e) => setAdminPassword(e.target.value)}
                        placeholder="Minimum 8 characters"
                        className="mt-1 w-full rounded-lg border border-emerald-800/60 bg-[#05120c] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                      />
                    </div>

                    {isFirstRunAdminSetup && (
                      <div>
                        <label htmlFor="auth-admin-confirm" className="block text-xs font-medium text-slate-300">
                          Confirm Admin Password
                        </label>
                        <input
                          id="auth-admin-confirm"
                          type="password"
                          required
                          minLength={8}
                          autoComplete="new-password"
                          value={adminConfirmPassword}
                          onChange={(e) => setAdminConfirmPassword(e.target.value)}
                          placeholder="Re-enter password"
                          className="mt-1 w-full rounded-lg border border-emerald-800/60 bg-[#05120c] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                        />
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={busy}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-amber-400 px-4 py-2.5 text-xs font-bold text-slate-950 transition-colors hover:bg-amber-300 disabled:opacity-50"
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                      {busy
                        ? 'Verifying...'
                        : isFirstRunAdminSetup
                          ? 'Save Password & Enter Admin Panel'
                          : 'Sign In as Admin'}
                    </button>
                  </form>

                  <div className="border-t border-emerald-900/60 pt-3">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleGoogleLogin(true)}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-emerald-800/60 bg-[#06150e] px-4 py-2.5 text-xs font-semibold text-slate-200 transition-colors hover:border-amber-400 hover:text-white disabled:opacity-50"
                    >
                      <ShieldCheck className="h-4 w-4 text-amber-400" />
                      Sign In with Google Super Admin
                    </button>
                  </div>
                </>
              )}
            </div>
          )}

          <p className="border-t border-emerald-900/60 pt-3 text-center text-[11px] text-slate-400">
            {activeTab === 'admin'
              ? 'Protected by server-side scrypt verification & HMAC admin session tokens.'
              : 'New accounts start with 0 virtual coins. Play Free Practice mode anytime.'}
          </p>
        </div>
      </div>
    </div>
  );
}
