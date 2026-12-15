import { useCallback, useEffect, useState } from 'react';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  Activity,
  Bell,
  Check,
  CheckCircle2,
  Coins,
  Copy,
  Download,
  ExternalLink,
  Gamepad2,
  KeyRound,
  LifeBuoy,
  Lock,
  LogOut,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Trash2,
  Trophy,
  Upload,
  Users,
  Wallet,
  XCircle,
} from 'lucide-react';
import { usePlatform } from '../context/PlatformContext.tsx';
import { db, handleFirestoreError, OperationType } from '../lib/firebase.ts';
import type {
  AdminRole,
  CoinBucket,
  GameConfig,
  GameId,
  MultiplayerRoomState,
  PaymentRequest,
  PublicProfile,
  SecurityLogItem,
  SupportTicket,
  SupportTicketStatus,
  UpiPaymentSettings,
  UserPrivate,
  VirtualWallet,
} from '../shared/types.ts';

type AdminTab =
  | 'analytics'
  | 'upi'
  | 'apk'
  | 'games'
  | 'support'
  | 'notifications'
  | 'users'
  | 'wallet'
  | 'tournaments'
  | 'security';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function AdminDashboard() {
  const {
    user,
    isAdmin,
    adminRole,
    adminSession,
    adminAuthStatus,
    apkStatus,
    hasFirebaseAdmin,
    gameConfigs,
    leaderboard,
    tournaments,
    apiFetch,
    showToast,
    signInWithGoogle,
    uploadApkFile,
    removeApkFile,
    claimAdminPassword,
    loginAdminPassword,
    changeAdminPassword,
    logoutAdmin,
    refreshAdminAuthStatus,
  } = usePlatform();

  const [tab, setTab] = useState<AdminTab>('analytics');
  const [usersList, setUsersList] = useState<UserPrivate[]>([]);
  const [walletsMap, setWalletsMap] = useState<Record<string, VirtualWallet>>({});
  const [adminRanks, setAdminRanks] = useState<PublicProfile[]>([]);
  const [securityLogs, setSecurityLogs] = useState<SecurityLogItem[]>([]);
  const [supportTickets, setSupportTickets] = useState<SupportTicket[]>([]);
  const [ticketDrafts, setTicketDrafts] = useState<Record<string, { status: SupportTicketStatus; reply: string }>>({});
  const [activeRooms, setActiveRooms] = useState<MultiplayerRoomState[]>([]);
  const [activeBetsCount, setActiveBetsCount] = useState(0);

  // Admin UPI Settings & Payment Requests state
  const [paymentRequests, setPaymentRequests] = useState<PaymentRequest[]>([]);
  const [paymentFilter, setPaymentFilter] = useState<'all' | 'pending' | 'deposit' | 'withdrawal'>('pending');
  const [paymentDrafts, setPaymentDrafts] = useState<Record<string, { utrNumber: string; adminNote: string }>>({});
  const [processingReqId, setProcessingReqId] = useState<string | null>(null);
  const [copiedUpiReqId, setCopiedUpiReqId] = useState<string | null>(null);
  const [upiSaving, setUpiSaving] = useState(false);
  const [upiDraft, setUpiDraft] = useState({
    upiId: '',
    upiName: 'DHOOM Desk',
    minDeposit: 100,
    minWithdrawal: 200,
    depositNote: 'Pay to the official Admin UPI ID via GPay / PhonePe / Paytm and enter your 12-digit UTR number.',
    enabled: true,
  });

  // Admin Login / First-Run Setup Gate state
  const [adminEmail, setAdminEmail] = useState('parvezawz@gmail.com');
  const [adminPassword, setAdminPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Change Password form inside authenticated console
  const [currPassInput, setCurrPassInput] = useState('');
  const [newPassInput, setNewPassInput] = useState('');
  const [passChanging, setPassChanging] = useState(false);

  // APK upload form
  const [selectedApkFile, setSelectedApkFile] = useState<File | null>(null);
  const [apkVersion, setApkVersion] = useState('1.0.0');
  const [apkNotes, setApkNotes] = useState('Official DHOOM Android release build');
  const [apkUploading, setApkUploading] = useState(false);

  // Editable game config drafts
  const [gameDrafts, setGameDrafts] = useState<Record<string, { entryFee: number; rewardMultiplier: number }>>({});

  // Wallet credit/debit/refund form
  const [targetUid, setTargetUid] = useState('');
  const [coinAmount, setCoinAmount] = useState(500);
  const [coinAction, setCoinAction] = useState<'admin_credit' | 'admin_debit' | 'refund'>('admin_credit');
  const [coinBucket, setCoinBucket] = useState<CoinBucket>('main');
  const [coinNote, setCoinNote] = useState('Admin promotional credit');

  // New tournament form
  const [tourTitle, setTourTitle] = useState('');
  const [tourGame, setTourGame] = useState<GameId>('candy_crush');
  const [tourFee, setTourFee] = useState(100);
  const [tourPrize, setTourPrize] = useState(2000);

  // Notification broadcast form
  const [notifTitle, setNotifTitle] = useState('');
  const [notifMsg, setNotifMsg] = useState('');
  const [notifCat, setNotifCat] = useState<'system' | 'reward' | 'tournament' | 'security'>('system');

  useEffect(() => {
    if (adminAuthStatus?.adminEmail) {
      setAdminEmail(adminAuthStatus.adminEmail);
    }
  }, [adminAuthStatus?.adminEmail]);

  useEffect(() => {
    setGameDrafts((prev) => {
      const next: Record<string, { entryFee: number; rewardMultiplier: number }> = { ...prev };
      for (const cfg of gameConfigs) {
        if (!next[cfg.id]) {
          next[cfg.id] = { entryFee: cfg.entryFee, rewardMultiplier: cfg.rewardMultiplier };
        }
      }
      return next;
    });
  }, [gameConfigs]);

  const loadAdminData = useCallback(async () => {
    if (!isAdmin) return;
    let fsLogs: SecurityLogItem[] = [];
    let fsTickets: SupportTicket[] = [];
    let fsPayments: PaymentRequest[] = [];
    let fsUpiSettings: UpiPaymentSettings | null = null;

    if (user && hasFirebaseAdmin) {
      try {
        const [usersSnap, walletsSnap, secSnap, tktSnap, upiSnap, paySnap, pubSnap] = await Promise.all([
          getDocs(query(collection(db, 'users'), limit(50))),
          getDocs(query(collection(db, 'wallets'), limit(50))),
          getDocs(query(collection(db, 'securityLogs'), orderBy('createdAt', 'desc'), limit(40))),
          getDocs(query(collection(db, 'supportTickets'), orderBy('createdAt', 'desc'), limit(40))),
          getDoc(doc(db, 'platformSettings', 'upiConfig')),
          getDocs(query(collection(db, 'paymentRequests'), orderBy('createdAt', 'desc'), limit(60))),
          getDocs(query(collection(db, 'publicProfiles'), where('gamesPlayed', '>=', 0), orderBy('gamesPlayed', 'desc'), limit(50))),
        ]);
        const loadedUsers = usersSnap.docs.map((d) => d.data() as UserPrivate);
        setUsersList(loadedUsers);
        if (!targetUid && loadedUsers.length > 0) setTargetUid(loadedUsers[0].uid);

        const wMap: Record<string, VirtualWallet> = {};
        walletsSnap.docs.forEach((d) => {
          wMap[d.id] = d.data() as VirtualWallet;
        });
        setWalletsMap(wMap);
        const loadedRanks = pubSnap.docs.map((d) => d.data() as PublicProfile);
        loadedRanks.sort((a, b) => b.rankPoints - a.rankPoints);
        setAdminRanks(loadedRanks);
        fsLogs = secSnap.docs.map((d) => d.data() as SecurityLogItem);
        fsTickets = tktSnap.docs.map((d) => d.data() as SupportTicket);
        fsPayments = paySnap.docs.map((d) => d.data() as PaymentRequest);
        if (upiSnap.exists()) {
          fsUpiSettings = upiSnap.data() as UpiPaymentSettings;
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, 'admin_dashboard');
      }
    }

    try {
      const srv = await apiFetch<{
        activeRooms: MultiplayerRoomState[];
        securityLogs: SecurityLogItem[];
        supportTickets?: SupportTicket[];
        upiSettings?: UpiPaymentSettings;
        paymentRequests?: PaymentRequest[];
        activeBetsCount: number;
      }>('/api/admin/overview');
      setActiveRooms(srv.activeRooms || []);
      setActiveBetsCount(srv.activeBetsCount || 0);
      setSecurityLogs([...(srv.securityLogs || []), ...fsLogs].slice(0, 50));

      const mergedMap = new Map<string, SupportTicket>();
      for (const t of srv.supportTickets || []) mergedMap.set(t.id, t);
      for (const t of fsTickets) {
        const prev = mergedMap.get(t.id);
        mergedMap.set(t.id, prev ? { ...t, status: prev.status, adminReply: prev.adminReply || t.adminReply } : t);
      }
      setSupportTickets(Array.from(mergedMap.values()));

      const effectiveUpi = fsUpiSettings?.upiId ? fsUpiSettings : srv.upiSettings;
      if (effectiveUpi) {
        setUpiDraft({
          upiId: effectiveUpi.upiId || '',
          upiName: effectiveUpi.upiName || 'DHOOM Desk',
          minDeposit: effectiveUpi.minDeposit || 100,
          minWithdrawal: effectiveUpi.minWithdrawal || 200,
          depositNote:
            effectiveUpi.depositNote ||
            'Pay to the official Admin UPI ID via GPay / PhonePe / Paytm and enter your 12-digit UTR number.',
          enabled: effectiveUpi.enabled !== false,
        });
      }

      const mergedPay = new Map<string, PaymentRequest>();
      for (const p of srv.paymentRequests || []) mergedPay.set(p.id, p);
      for (const p of fsPayments) mergedPay.set(p.id, p);
      setPaymentRequests(Array.from(mergedPay.values()));
    } catch {
      setSecurityLogs(fsLogs);
      setSupportTickets(fsTickets);
      setPaymentRequests(fsPayments);
      if (fsUpiSettings) {
        setUpiDraft({
          upiId: fsUpiSettings.upiId || '',
          upiName: fsUpiSettings.upiName || 'DHOOM Desk',
          minDeposit: fsUpiSettings.minDeposit || 100,
          minWithdrawal: fsUpiSettings.minWithdrawal || 200,
          depositNote:
            fsUpiSettings.depositNote ||
            'Pay to the official Admin UPI ID via GPay / PhonePe / Paytm and enter your 12-digit UTR number.',
          enabled: fsUpiSettings.enabled !== false,
        });
      }
    }
  }, [isAdmin, user, hasFirebaseAdmin, apiFetch, targetUid]);

  useEffect(() => {
    void loadAdminData();
  }, [loadAdminData]);

  const handleAdminSetupOrLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    const needsSetup = Boolean(
      adminAuthStatus && !adminAuthStatus.passwordClaimed && !adminAuthStatus.envPasscodeConfigured
    );

    if (needsSetup) {
      if (adminPassword.length < 8) {
        setAuthError('Password must be at least 8 characters long.');
        return;
      }
      if (adminPassword !== confirmPassword) {
        setAuthError('Passwords do not match.');
        return;
      }
      setAuthSubmitting(true);
      try {
        await claimAdminPassword(adminEmail, adminPassword);
        setAdminPassword('');
        setConfirmPassword('');
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Unable to set up admin password.');
      } finally {
        setAuthSubmitting(false);
      }
      return;
    }

    setAuthSubmitting(true);
    try {
      await loginAdminPassword(adminEmail, adminPassword);
      setAdminPassword('');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Invalid admin credentials.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassInput.length < 8) {
      showToast('New password must be at least 8 characters.', 'error');
      return;
    }
    setPassChanging(true);
    try {
      await changeAdminPassword(currPassInput, newPassInput);
      setCurrPassInput('');
      setNewPassInput('');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update password', 'error');
    } finally {
      setPassChanging(false);
    }
  };

  const handleApkUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedApkFile) {
      showToast('Select an .apk file first.', 'error');
      return;
    }
    setApkUploading(true);
    try {
      await uploadApkFile(selectedApkFile, apkVersion, apkNotes);
      setSelectedApkFile(null);
      void loadAdminData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to upload APK', 'error');
    } finally {
      setApkUploading(false);
    }
  };

  const handleForceCloseRoom = async (roomCode: string) => {
    try {
      await apiFetch('/api/admin/rooms/close', {
        method: 'POST',
        body: JSON.stringify({ roomCode }),
      });
      showToast(`Room ${roomCode} closed by Admin.`, 'info');
      void loadAdminData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to close room', 'error');
    }
  };

  const handleReplyTicket = async (ticket: SupportTicket) => {
    const draft = ticketDrafts[ticket.id] || {
      status: ticket.status,
      reply: ticket.adminReply || '',
    };
    const replyText = draft.reply.trim();
    if (!replyText && draft.status === 'open') {
      showToast('Enter a reply message or update the ticket status.', 'error');
      return;
    }
    const actor = adminSession?.email || user?.email || 'Admin Support';
    try {
      await apiFetch('/api/admin/support/reply', {
        method: 'POST',
        body: JSON.stringify({
          ticketId: ticket.id,
          status: draft.status,
          adminReply: replyText,
        }),
      }).catch(() => {});

      if (user && hasFirebaseAdmin) {
        await updateDoc(doc(db, 'supportTickets', ticket.id), {
          status: draft.status,
          adminReply: replyText.slice(0, 1000),
          repliedBy: actor.slice(0, 128),
          updatedAt: serverTimestamp(),
        });
      }

      setSupportTickets((prev) =>
        prev.map((t) =>
          t.id === ticket.id
            ? { ...t, status: draft.status, adminReply: replyText, repliedBy: actor }
            : t
        )
      );
      showToast(`Updated support ticket ${ticket.id}`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update support ticket', 'error');
    }
  };

  if (!isAdmin) {
    const isFirstRunSetup = Boolean(
      adminAuthStatus && !adminAuthStatus.passwordClaimed && !adminAuthStatus.envPasscodeConfigured
    );

    return (
      <div className="mx-auto max-w-md rounded-2xl border border-emerald-900/60 bg-[#091c13] p-7">
        <div className="text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-emerald-500/40 bg-emerald-500/10">
            <Lock className="h-6 w-6 text-emerald-400" />
          </div>
          <h2 className="mt-4 font-display text-xl font-bold text-white">
            {isFirstRunSetup ? 'Set Up Admin Login & Password' : 'Admin Authorization'}
          </h2>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
            {isFirstRunSetup
              ? 'First-run admin initialization: choose your Super Admin email and password (8+ characters) to unlock the server console.'
              : 'Sign in with your verified Admin Email & Password or authenticate with Google Super Admin.'}
          </p>
        </div>

        <form onSubmit={handleAdminSetupOrLogin} className="mt-6 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-300">Admin Email</label>
            <input
              type="email"
              required
              value={adminEmail}
              onChange={(e) => setAdminEmail(e.target.value)}
              placeholder="parvezawz@gmail.com"
              className="mt-1 w-full rounded-lg border border-emerald-800/60 bg-[#05120c] px-3.5 py-2.5 text-xs text-slate-100 focus:border-emerald-400 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300">
              {isFirstRunSetup ? 'Create Admin Password' : 'Admin Password'}
            </label>
            <input
              type="password"
              required
              minLength={8}
              value={adminPassword}
              onChange={(e) => setAdminPassword(e.target.value)}
              placeholder="Minimum 8 characters"
              className="mt-1 w-full rounded-lg border border-emerald-800/60 bg-[#05120c] px-3.5 py-2.5 text-xs text-slate-100 focus:border-emerald-400 focus:outline-none"
            />
          </div>

          {isFirstRunSetup && (
            <div>
              <label className="block text-xs font-medium text-slate-300">Confirm Admin Password</label>
              <input
                type="password"
                required
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter password"
                className="mt-1 w-full rounded-lg border border-emerald-800/60 bg-[#05120c] px-3.5 py-2.5 text-xs text-slate-100 focus:border-emerald-400 focus:outline-none"
              />
            </div>
          )}

          {authError && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {authError}
            </div>
          )}

          <button
            type="submit"
            disabled={authSubmitting}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-500 px-4 py-2.5 text-xs font-semibold text-slate-950 transition-colors hover:bg-emerald-400 disabled:opacity-50"
          >
            <KeyRound className="h-3.5 w-3.5" />
            {authSubmitting
              ? 'Verifying...'
              : isFirstRunSetup
                ? 'Save Password & Enter Admin Panel'
                : 'Login to Admin Panel'}
          </button>
        </form>

        <div className="mt-5 border-t border-emerald-900/60 pt-4">
          <button
            type="button"
            onClick={signInWithGoogle}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-emerald-800/60 bg-[#06150e] px-4 py-2.5 text-xs font-semibold text-slate-200 hover:border-emerald-400"
          >
            <ShieldCheck className="h-4 w-4 text-amber-400" />
            Sign In with Google Super Admin
          </button>
          <button
            type="button"
            onClick={refreshAdminAuthStatus}
            className="mt-2.5 w-full text-center text-[11px] text-slate-400 hover:text-slate-200"
          >
            Refresh Authorization Status
          </button>
        </div>
      </div>
    );
  }

  const totalCirculating = Object.values(walletsMap).reduce(
    (sum, w) => sum + w.coinBalance + w.bonusCoins + w.promoCoins,
    0
  );

  const requireFirebaseWriteAccess = (): boolean => {
    if (!user || !hasFirebaseAdmin) {
      showToast('Link Google Super Admin (`parvezawz@gmail.com`) for Firestore user & wallet edits.', 'error');
      return false;
    }
    return true;
  };

  const handleRoleUpdate = async (u: UserPrivate, nextRole: AdminRole) => {
    if (!requireFirebaseWriteAccess() || !user) return;
    try {
      await updateDoc(doc(db, 'users', u.uid), { role: nextRole, updatedAt: serverTimestamp() });
      if (nextRole !== 'player') {
        await setDoc(doc(db, 'admins', u.uid), {
          uid: u.uid,
          email: u.email,
          role: nextRole,
          grantedBy: user.uid,
          createdAt: serverTimestamp(),
        });
      }
      await setDoc(doc(db, 'securityLogs', `sec_${Date.now()}`), {
        id: `sec_${Date.now()}`,
        actorUid: user.uid,
        eventType: 'ADMIN_ROLE_CHANGED',
        severity: 'warning',
        details: `Updated ${u.email} role to ${nextRole}`,
        createdAt: serverTimestamp(),
      });
      showToast(`Role updated to ${nextRole}`, 'success');
      void loadAdminData();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${u.uid}`);
    }
  };

  const handleToggleSuspend = async (u: UserPrivate) => {
    if (!requireFirebaseWriteAccess()) return;
    const nextStatus = u.status === 'active' ? 'suspended' : 'active';
    try {
      await updateDoc(doc(db, 'users', u.uid), { status: nextStatus, updatedAt: serverTimestamp() });
      showToast(`${u.displayName} marked ${nextStatus}`, 'info');
      void loadAdminData();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${u.uid}`);
    }
  };

  const handleWalletAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requireFirebaseWriteAccess() || !user) return;
    if (!targetUid || coinAmount <= 0) return;
    const w = walletsMap[targetUid];
    if (!w) {
      showToast('Target wallet not found.', 'error');
      return;
    }
    const delta = coinAction === 'admin_debit' ? -Math.abs(coinAmount) : Math.abs(coinAmount);
    const field = coinBucket === 'main' ? 'coinBalance' : coinBucket === 'bonus' ? 'bonusCoins' : 'promoCoins';
    const nextVal = Math.max(0, w[field] + delta);

    try {
      await updateDoc(doc(db, 'wallets', targetUid), {
        [field]: nextVal,
        updatedAt: serverTimestamp(),
      });
      const txId = `tx_${Date.now()}`;
      await setDoc(doc(db, 'coinTransactions', txId), {
        id: txId,
        userId: targetUid,
        type: coinAction,
        bucket: coinBucket,
        amount: delta,
        balanceAfter: coinBucket === 'main' ? nextVal : w.coinBalance,
        gameId: 'admin_panel',
        referenceId: `adm_${user.uid.slice(0, 6)}`,
        note: coinNote.slice(0, 240) || 'Admin wallet adjustment',
        createdAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'securityLogs', `sec_${Date.now()}`), {
        id: `sec_${Date.now()}`,
        actorUid: user.uid,
        eventType: 'ADMIN_WALLET_ADJUSTMENT',
        severity: 'info',
        details: `${coinAction} ${delta} (${coinBucket}) on ${targetUid}: ${coinNote}`,
        createdAt: serverTimestamp(),
      });
      showToast(`Wallet updated (${delta >= 0 ? `+${delta}` : delta} ${coinBucket} coins)`, 'success');
      void loadAdminData();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `wallets/${targetUid}`);
    }
  };

  const handleSaveGameConfig = async (cfg: GameConfig, patch: Partial<GameConfig>) => {
    try {
      await apiFetch('/api/admin/games/update', {
        method: 'POST',
        body: JSON.stringify({
          gameId: cfg.id,
          enabled: patch.enabled ?? cfg.enabled,
          entryFee: patch.entryFee ?? cfg.entryFee,
          rewardMultiplier: patch.rewardMultiplier ?? cfg.rewardMultiplier,
        }),
      });
      if (user && hasFirebaseAdmin) {
        await setDoc(doc(db, 'gameConfigs', cfg.id), {
          id: cfg.id,
          name: cfg.name,
          category: cfg.category,
          enabled: patch.enabled ?? cfg.enabled,
          entryFee: patch.entryFee ?? cfg.entryFee,
          rewardMultiplier: patch.rewardMultiplier ?? cfg.rewardMultiplier,
          minPlayers: cfg.minPlayers,
          maxPlayers: cfg.maxPlayers,
          description: cfg.description,
          updatedAt: serverTimestamp(),
        });
      }
      showToast(`Updated ${cfg.name} live configuration`, 'success');
      void loadAdminData();
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Unable to update game config', 'error');
    }
  };

  const handleCreateTournament = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requireFirebaseWriteAccess()) return;
    if (!tourTitle.trim()) return;
    const id = `tour_${Date.now()}`;
    try {
      await setDoc(doc(db, 'tournaments', id), {
        id,
        title: tourTitle.trim().slice(0, 100),
        gameId: tourGame,
        entryFee: Number(tourFee),
        prizePool: Number(tourPrize),
        maxParticipants: 16,
        participantCount: 0,
        status: 'open',
        startsAt: new Date(Date.now() + 86400000).toISOString(),
        winnerUid: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setTourTitle('');
      showToast('Tournament published!', 'success');
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `tournaments/${id}`);
    }
  };

  const handleBroadcastNotification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!notifTitle.trim() || !notifMsg.trim()) return;
    try {
      await apiFetch('/api/admin/broadcast', {
        method: 'POST',
        body: JSON.stringify({
          title: notifTitle.trim(),
          message: notifMsg.trim(),
          category: notifCat,
        }),
      });
      if (user && hasFirebaseAdmin) {
        const id = `notif_${Date.now()}`;
        await setDoc(doc(db, 'notifications', id), {
          id,
          targetUid: 'ALL',
          title: notifTitle.trim().slice(0, 100),
          message: notifMsg.trim().slice(0, 400),
          category: notifCat,
          read: false,
          createdAt: serverTimestamp(),
        });
      }
      setNotifTitle('');
      setNotifMsg('');
      showToast('Live broadcast pushed to all connected players!', 'success');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Broadcast failed', 'error');
    }
  };

  const handleSaveUpiSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUpi = upiDraft.upiId.trim().slice(0, 100);
    if (!/^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9.-]{2,32}$/.test(cleanUpi)) {
      showToast('Enter a valid receiving UPI ID (e.g. merchant@okaxis or 9876543210@ybl).', 'error');
      return;
    }
    const cleanName = (upiDraft.upiName.trim() || 'DHOOM Desk').slice(0, 64);
    const safeMinDep = Math.max(10, Math.min(100000, Math.round(Number(upiDraft.minDeposit) || 100)));
    const safeMinWd = Math.max(10, Math.min(100000, Math.round(Number(upiDraft.minWithdrawal) || 200)));
    const cleanNote = upiDraft.depositNote.trim().slice(0, 300);
    const actor = (adminSession?.email || user?.email || 'parvezawz@gmail.com').slice(0, 128);

    setUpiSaving(true);
    try {
      await apiFetch('/api/admin/upi-settings', {
        method: 'POST',
        body: JSON.stringify({
          upiId: cleanUpi,
          upiName: cleanName,
          minDeposit: safeMinDep,
          minWithdrawal: safeMinWd,
          depositNote: cleanNote,
          enabled: upiDraft.enabled,
        }),
      }).catch(() => {});

      if (user && hasFirebaseAdmin) {
        await setDoc(doc(db, 'platformSettings', 'upiConfig'), {
          id: 'upiConfig',
          upiId: cleanUpi,
          upiName: cleanName,
          minDeposit: safeMinDep,
          minWithdrawal: safeMinWd,
          depositNote: cleanNote,
          enabled: Boolean(upiDraft.enabled),
          updatedBy: actor,
          updatedAt: serverTimestamp(),
        });
        showToast(`Admin UPI saved (${cleanUpi}) — live for all users!`, 'success');
      } else {
        showToast(
          'Saved to Express server. Link Google Super Admin (`parvezawz@gmail.com`) to sync UPI ID to Firestore for all players.',
          'info'
        );
      }
      void loadAdminData();
    } catch (error) {
      if (user && hasFirebaseAdmin) {
        handleFirestoreError(error, OperationType.WRITE, 'platformSettings/upiConfig');
      } else {
        showToast(error instanceof Error ? error.message : 'Unable to save UPI settings', 'error');
      }
    } finally {
      setUpiSaving(false);
    }
  };

  const handleProcessPaymentRequest = async (reqItem: PaymentRequest, action: 'approve' | 'reject') => {
    if (processingReqId || reqItem.status !== 'pending') return;
    if (!requireFirebaseWriteAccess() || !user) return;

    const draft = paymentDrafts[reqItem.id] || { utrNumber: reqItem.utrNumber || '', adminNote: '' };
    const cleanUtr = (draft.utrNumber || reqItem.utrNumber || '').trim().slice(0, 64);
    const cleanAdminNote = draft.adminNote.trim().slice(0, 240);
    const actor = (adminSession?.email || user.email || user.uid).slice(0, 128);
    const nextStatus = action === 'approve' ? 'approved' : 'rejected';

    setProcessingReqId(reqItem.id);
    try {
      const walletRef = doc(db, 'wallets', reqItem.userId);
      const walletSnap = await getDoc(walletRef);
      if (!walletSnap.exists()) {
        showToast('Player wallet not found in Firestore.', 'error');
        return;
      }
      const currWallet = walletSnap.data() as VirtualWallet;

      // Update payment request first so terminal-state rule guards against concurrent double-processing
      await updateDoc(doc(db, 'paymentRequests', reqItem.id), {
        status: nextStatus,
        utrNumber: cleanUtr,
        adminNote: cleanAdminNote,
        processedBy: actor,
        updatedAt: serverTimestamp(),
      });

      const txId = `tx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      if (reqItem.type === 'deposit' && action === 'approve') {
        const nextBalance = currWallet.coinBalance + reqItem.amount;
        await updateDoc(walletRef, {
          coinBalance: nextBalance,
          totalEarned: currWallet.totalEarned + reqItem.amount,
          updatedAt: serverTimestamp(),
        });
        await setDoc(doc(db, 'coinTransactions', txId), {
          id: txId,
          userId: reqItem.userId,
          type: 'deposit_credit',
          bucket: 'main',
          amount: reqItem.amount,
          balanceAfter: nextBalance,
          gameId: 'upi_deposit',
          referenceId: cleanUtr || reqItem.id,
          note: `UPI Deposit approved (UTR: ${cleanUtr || 'Verified'})`,
          createdAt: serverTimestamp(),
        });
      } else if (reqItem.type === 'withdrawal' && action === 'reject') {
        const nextBalance = currWallet.coinBalance + reqItem.amount;
        await updateDoc(walletRef, {
          coinBalance: nextBalance,
          updatedAt: serverTimestamp(),
        });
        await setDoc(doc(db, 'coinTransactions', txId), {
          id: txId,
          userId: reqItem.userId,
          type: 'refund',
          bucket: 'main',
          amount: reqItem.amount,
          balanceAfter: nextBalance,
          gameId: 'upi_withdrawal',
          referenceId: reqItem.id,
          note: cleanAdminNote
            ? `Withdrawal rejected & refunded: ${cleanAdminNote}`.slice(0, 240)
            : `Withdrawal rejected & refunded to wallet (${reqItem.upiId})`,
          createdAt: serverTimestamp(),
        });
      }

      const notifId = `notif_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const notifMsgText =
        reqItem.type === 'deposit'
          ? action === 'approve'
            ? `Your deposit of ₹${reqItem.amount} (UTR: ${cleanUtr || reqItem.utrNumber}) is approved & added to your wallet.`
            : `Your deposit of ₹${reqItem.amount} was rejected. ${cleanAdminNote || 'Contact support if deducted.'}`
          : action === 'approve'
            ? `Your withdrawal of ₹${reqItem.amount} has been paid to ${reqItem.upiId}${cleanUtr ? ` (Ref: ${cleanUtr})` : ''}.`
            : `Your withdrawal of ₹${reqItem.amount} was declined and refunded to your wallet. ${cleanAdminNote}`;

      await setDoc(doc(db, 'notifications', notifId), {
        id: notifId,
        targetUid: reqItem.userId,
        title:
          reqItem.type === 'deposit'
            ? action === 'approve'
              ? 'Deposit Credited'
              : 'Deposit Rejected'
            : action === 'approve'
              ? 'Withdrawal Paid'
              : 'Withdrawal Refunded',
        message: notifMsgText.slice(0, 400),
        category: action === 'approve' ? 'reward' : 'system',
        read: false,
        createdAt: serverTimestamp(),
      });

      await setDoc(doc(db, 'securityLogs', `sec_${Date.now()}`), {
        id: `sec_${Date.now()}`,
        actorUid: user.uid,
        eventType: `PAYMENT_REQUEST_${nextStatus.toUpperCase()}`,
        severity: 'info',
        details: `${reqItem.type.toUpperCase()} ₹${reqItem.amount} for ${reqItem.userEmail} (${reqItem.upiId}) -> ${nextStatus}`,
        createdAt: serverTimestamp(),
      });

      await apiFetch('/api/admin/payment-requests/process', {
        method: 'POST',
        body: JSON.stringify({
          requestId: reqItem.id,
          action,
          utrNumber: cleanUtr,
          adminNote: cleanAdminNote,
        }),
      }).catch(() => {});

      setPaymentRequests((prev) =>
        prev.map((p) =>
          p.id === reqItem.id
            ? { ...p, status: nextStatus, utrNumber: cleanUtr, adminNote: cleanAdminNote, processedBy: actor }
            : p
        )
      );
      showToast(
        reqItem.type === 'deposit'
          ? action === 'approve'
            ? `Deposit approved & ₹${reqItem.amount} credited!`
            : 'Deposit rejected.'
          : action === 'approve'
            ? `Withdrawal marked PAID to ${reqItem.upiId}!`
            : `Withdrawal rejected & ₹${reqItem.amount} refunded to player wallet.`,
        action === 'approve' ? 'success' : 'info'
      );
      void loadAdminData();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `paymentRequests/${reqItem.id}`);
    } finally {
      setProcessingReqId(null);
    }
  };

  const pendingPaymentsCount = paymentRequests.filter((p) => p.status === 'pending').length;

  const tabs: Array<{ id: AdminTab; label: string; icon: typeof Activity; badge?: number }> = [
    { id: 'analytics', label: 'Analytics & Rooms', icon: Activity },
    { id: 'upi', label: 'UPI, Deposits & Withdraws', icon: Wallet, badge: pendingPaymentsCount },
    { id: 'apk', label: 'Android APK Release', icon: Smartphone },
    { id: 'games', label: 'Game Controls', icon: Gamepad2 },
    { id: 'support', label: 'Help & Support Desk', icon: LifeBuoy },
    { id: 'notifications', label: 'Live Broadcast', icon: Bell },
    { id: 'users', label: 'Users & Roles', icon: Users },
    { id: 'wallet', label: 'Coins & Refunds', icon: Coins },
    { id: 'tournaments', label: 'Tournaments', icon: Trophy },
    { id: 'security', label: 'Security & Password', icon: ShieldAlert },
  ];

  return (
    <div className="grid gap-6 lg:grid-cols-[240px_1fr]">
      <aside className="flex flex-col justify-between rounded-xl border border-emerald-900/60 bg-[#091c13] p-4">
        <div>
          <div className="border-b border-emerald-900/60 pb-3">
            <p className="font-display text-sm font-bold text-white">Admin Control Center</p>
            <p className="mt-0.5 font-mono text-xs text-amber-300">{adminRole}</p>
            {adminSession && (
              <p className="mt-1 truncate font-mono text-[11px] text-emerald-400">{adminSession.email}</p>
            )}
          </div>
          <nav className="mt-3 space-y-1">
            {tabs.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium transition-colors ${
                    tab === item.id ? 'bg-emerald-500 font-semibold text-slate-950' : 'text-slate-300 hover:bg-slate-800/70'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="flex-1">{item.label}</span>
                  {item.badge && item.badge > 0 ? (
                    <span className="rounded-full bg-amber-400 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-950">
                      {item.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>
        </div>

        {adminSession && (
          <button
            type="button"
            onClick={logoutAdmin}
            className="mt-5 flex w-full items-center justify-center gap-2 rounded-lg border border-emerald-800/60 bg-slate-800/70 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700"
          >
            <LogOut className="h-3.5 w-3.5" /> Lock Admin Session
          </button>
        )}
      </aside>

      <div className="space-y-6">
        {!hasFirebaseAdmin && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
            <span>
              Server Admin active (APK hosting, Game Controls, Live Rooms, Broadcasts & Security enabled). Link Google Super Admin (`parvezawz@gmail.com`) for Firestore user & wallet edits.
            </span>
            <button
              type="button"
              onClick={signInWithGoogle}
              className="rounded-lg bg-amber-400 px-3 py-1.5 font-semibold text-slate-950 hover:bg-amber-300"
            >
              Link Google Admin
            </button>
          </div>
        )}

        {tab === 'analytics' && (
          <div className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl border border-emerald-900/60 bg-[#091c13] p-5">
                <p className="text-xs text-slate-400">Live WebSocket Rooms</p>
                <p className="mt-1 font-mono text-3xl font-bold text-emerald-400">{activeRooms.length}</p>
              </div>
              <div className="rounded-xl border border-emerald-900/60 bg-[#091c13] p-5">
                <p className="text-xs text-slate-400">Active Prediction Stakes</p>
                <p className="mt-1 font-mono text-3xl font-bold text-amber-300">{activeBetsCount}</p>
              </div>
              <div className="rounded-xl border border-emerald-900/60 bg-[#091c13] p-5">
                <p className="text-xs text-slate-400">Hosted Android APK</p>
                <p className={`mt-1 font-mono text-xl font-bold ${apkStatus?.available ? 'text-emerald-400' : 'text-slate-400'}`}>
                  {apkStatus?.available ? `v${apkStatus.version}` : 'Not Uploaded'}
                </p>
              </div>
              <div className="rounded-xl border border-emerald-900/60 bg-[#091c13] p-5">
                <p className="text-xs text-slate-400">Accounts / Coins</p>
                <p className="mt-1 font-mono text-xl font-bold text-white">
                  {usersList.length} · {totalCirculating.toLocaleString()}
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-emerald-900/60 bg-[#091c13] p-5">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-semibold text-white">Live Multiplayer Rooms Control</h3>
                <button
                  type="button"
                  onClick={() => void loadAdminData()}
                  className="rounded border border-emerald-800/60 px-2.5 py-1 text-xs text-slate-300 hover:border-emerald-400"
                >
                  Refresh
                </button>
              </div>
              <div className="mt-4 space-y-2">
                {activeRooms.length === 0 ? (
                  <p className="text-xs text-slate-500">No active WebSocket rooms at the moment.</p>
                ) : (
                  activeRooms.map((room) => (
                    <div
                      key={room.roomCode}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-900/60 bg-[#06150e] px-4 py-3 text-xs"
                    >
                      <div>
                        <p className="font-mono font-bold text-white">
                          Room {room.roomCode} · <span className="text-emerald-400 uppercase">{room.gameId}</span>
                        </p>
                        <p className="text-slate-400">
                          {room.mode} · {room.players.length} players · Pot {room.potCoins} Coins · Status: {room.status}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleForceCloseRoom(room.roomCode)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 font-semibold text-rose-200 hover:bg-rose-500/25"
                      >
                        <XCircle className="h-3.5 w-3.5" /> Close Room
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {tab === 'upi' && (
          <div className="space-y-5">
            {/* Admin Receiving UPI ID Configuration */}
            <form onSubmit={handleSaveUpiSettings} className="space-y-4 rounded-xl border border-emerald-900/60 bg-[#091c13] p-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-emerald-900/60 pb-3">
                <div>
                  <h3 className="font-display text-base font-semibold text-white">
                    Official Admin UPI Receiving Settings
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-400">
                    Set the UPI ID where all player deposits will be sent. Players see this UPI ID automatically inside their Wallet.
                  </p>
                </div>
                <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-emerald-800/60 bg-[#06150e] px-3 py-1.5 text-xs font-semibold text-slate-200">
                  <input
                    type="checkbox"
                    checked={upiDraft.enabled}
                    onChange={(e) => setUpiDraft((prev) => ({ ...prev, enabled: e.target.checked }))}
                    className="h-4 w-4 accent-emerald-400"
                  />
                  {upiDraft.enabled ? 'Deposits & Withdraws Enabled' : 'Payments Paused'}
                </label>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="sm:col-span-2">
                  <label className="text-xs font-medium text-slate-300">Admin UPI ID (Receiving Address)</label>
                  <input
                    type="text"
                    required
                    value={upiDraft.upiId}
                    onChange={(e) => setUpiDraft((prev) => ({ ...prev, upiId: e.target.value }))}
                    placeholder="e.g. parvezmerchant@okicici"
                    className="mt-1 w-full rounded-lg border border-emerald-800/60 bg-[#05120c] px-3 py-2 font-mono text-xs text-slate-100 focus:border-emerald-400 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-300">Receiver / Business Name</label>
                  <input
                    type="text"
                    required
                    maxLength={64}
                    value={upiDraft.upiName}
                    onChange={(e) => setUpiDraft((prev) => ({ ...prev, upiName: e.target.value }))}
                    placeholder="DHOOM Desk"
                    className="mt-1 w-full rounded-lg border border-emerald-800/60 bg-[#05120c] px-3 py-2 text-xs text-slate-100 focus:border-emerald-400 focus:outline-none"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-xs font-medium text-slate-300">Min Deposit</label>
                    <input
                      type="number"
                      min={10}
                      max={100000}
                      value={upiDraft.minDeposit}
                      onChange={(e) => setUpiDraft((prev) => ({ ...prev, minDeposit: Number(e.target.value) }))}
                      className="mt-1 w-full rounded-lg border border-emerald-800/60 bg-[#05120c] px-2.5 py-2 font-mono text-xs text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-slate-300">Min Withdraw</label>
                    <input
                      type="number"
                      min={10}
                      max={100000}
                      value={upiDraft.minWithdrawal}
                      onChange={(e) => setUpiDraft((prev) => ({ ...prev, minWithdrawal: Number(e.target.value) }))}
                      className="mt-1 w-full rounded-lg border border-emerald-800/60 bg-[#05120c] px-2.5 py-2 font-mono text-xs text-slate-100"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="text-xs font-medium text-slate-300">Payment Instructions for Users</label>
                <input
                  type="text"
                  maxLength={300}
                  value={upiDraft.depositNote}
                  onChange={(e) => setUpiDraft((prev) => ({ ...prev, depositNote: e.target.value }))}
                  className="mt-1 w-full rounded-lg border border-emerald-800/60 bg-[#05120c] px-3 py-2 text-xs text-slate-100"
                />
              </div>

              <button
                type="submit"
                disabled={upiSaving}
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-400 px-5 py-2.5 text-xs font-bold text-slate-950 hover:bg-emerald-300 disabled:opacity-50"
              >
                <CheckCircle2 className="h-4 w-4" />
                {upiSaving ? 'Saving Admin UPI...' : 'Save Admin UPI ID & Payment Limits'}
              </button>
            </form>

            {/* Deposit & Withdrawal Requests Queue */}
            <div className="rounded-xl border border-emerald-900/60 bg-[#091c13] p-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-emerald-900/60 pb-3">
                <div>
                  <h3 className="font-display text-base font-semibold text-white">
                    Deposit Verification &amp; Withdrawal Payouts
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-400">
                    Approve Deposits after checking UTR to credit coins, or pay User&apos;s UPI ID for Withdrawals and mark Paid.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  {(['pending', 'deposit', 'withdrawal', 'all'] as const).map((flt) => (
                    <button
                      key={flt}
                      type="button"
                      onClick={() => setPaymentFilter(flt)}
                      className={`rounded-lg px-3 py-1.5 font-semibold capitalize ${
                        paymentFilter === flt
                          ? 'bg-emerald-500 text-slate-950'
                          : 'border border-emerald-800/60 bg-[#06150e] text-slate-300 hover:border-slate-500'
                      }`}
                    >
                      {flt === 'pending' ? `Pending (${pendingPaymentsCount})` : flt}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => void loadAdminData()}
                    className="rounded-lg border border-emerald-800/60 px-3 py-1.5 text-slate-300 hover:border-emerald-400"
                  >
                    Refresh
                  </button>
                </div>
              </div>

              <div className="mt-4 space-y-3">
                {(() => {
                  const visible = paymentRequests.filter((reqItem) => {
                    if (paymentFilter === 'pending') return reqItem.status === 'pending';
                    if (paymentFilter === 'deposit') return reqItem.type === 'deposit';
                    if (paymentFilter === 'withdrawal') return reqItem.type === 'withdrawal';
                    return true;
                  });
                  if (visible.length === 0) {
                    return (
                      <p className="py-4 text-center text-xs text-slate-500">
                        No {paymentFilter === 'all' ? '' : paymentFilter} deposit or withdrawal requests found.
                      </p>
                    );
                  }
                  return visible.map((reqItem) => {
                    const draft = paymentDrafts[reqItem.id] || {
                      utrNumber: reqItem.utrNumber || '',
                      adminNote: reqItem.adminNote || '',
                    };
                    const isWd = reqItem.type === 'withdrawal';
                    const payUserLink = isWd
                      ? `upi://pay?pa=${encodeURIComponent(reqItem.upiId)}&pn=${encodeURIComponent(reqItem.userDisplayName)}&am=${reqItem.amount}&cu=INR&tn=${encodeURIComponent('DHOOM Withdrawal Payout')}`
                      : '';
                    return (
                      <div
                        key={reqItem.id}
                        className="space-y-3 rounded-xl border border-emerald-900/60 bg-[#06150e] p-4 text-xs"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`rounded px-2 py-0.5 font-mono text-[11px] font-bold uppercase ${
                                  isWd
                                    ? 'bg-amber-500/20 text-amber-300'
                                    : 'bg-emerald-500/20 text-emerald-300'
                                }`}
                              >
                                {isWd ? 'Withdrawal' : 'Deposit'}
                              </span>
                              <span className="font-mono text-base font-bold text-white">
                                ₹{reqItem.amount.toLocaleString()}
                              </span>
                              <span className="text-slate-300">
                                · {reqItem.userDisplayName} ({reqItem.userEmail})
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-2 text-slate-300">
                              <span>
                                {isWd ? 'Pay to User UPI:' : 'Paid to Admin UPI:'}{' '}
                                <strong className="font-mono text-emerald-300">{reqItem.upiId}</strong>
                              </span>
                              {isWd && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      void navigator.clipboard.writeText(reqItem.upiId);
                                      setCopiedUpiReqId(reqItem.id);
                                      setTimeout(() => setCopiedUpiReqId(null), 1500);
                                    }}
                                    className="inline-flex items-center gap-1 rounded border border-emerald-800/60 bg-[#05120c] px-2 py-0.5 text-[11px] text-slate-200 hover:border-emerald-400"
                                  >
                                    {copiedUpiReqId === reqItem.id ? (
                                      <Check className="h-3 w-3 text-emerald-400" />
                                    ) : (
                                      <Copy className="h-3 w-3" />
                                    )}
                                    {copiedUpiReqId === reqItem.id ? 'Copied' : 'Copy UPI'}
                                  </button>
                                  <a
                                    href={payUserLink}
                                    className="inline-flex items-center gap-1 rounded bg-amber-400 px-2.5 py-0.5 text-[11px] font-bold text-slate-950 hover:bg-amber-300"
                                  >
                                    <ExternalLink className="h-3 w-3" /> Pay Now (UPI App)
                                  </a>
                                </>
                              )}
                            </div>
                            {reqItem.utrNumber && (
                              <p className="text-slate-400">
                                UTR / Reference: <span className="font-mono text-slate-200">{reqItem.utrNumber}</span>
                              </p>
                            )}
                            {reqItem.note && <p className="text-slate-400">User Note: {reqItem.note}</p>}
                          </div>

                          <span
                            className={`rounded-md px-2.5 py-1 font-mono text-[11px] font-bold uppercase ${
                              reqItem.status === 'approved'
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : reqItem.status === 'rejected'
                                  ? 'bg-rose-500/20 text-rose-300'
                                  : 'bg-emerald-500/20 text-emerald-300'
                            }`}
                          >
                            {reqItem.status === 'approved'
                              ? isWd
                                ? 'PAID'
                                : 'APPROVED'
                              : reqItem.status.toUpperCase()}
                          </span>
                        </div>

                        {reqItem.status === 'pending' ? (
                          <div className="grid gap-2.5 border-t border-emerald-900/60 pt-3 sm:grid-cols-[1fr_1fr_auto_auto]">
                            {isWd && (
                              <input
                                type="text"
                                maxLength={64}
                                value={draft.utrNumber}
                                onChange={(e) =>
                                  setPaymentDrafts((prev) => ({
                                    ...prev,
                                    [reqItem.id]: { ...draft, utrNumber: e.target.value },
                                  }))
                                }
                                placeholder="Payout UTR / Ref (optional)"
                                className="rounded-lg border border-emerald-800/60 bg-[#05120c] px-3 py-2 font-mono text-xs text-slate-100"
                              />
                            )}
                            <input
                              type="text"
                              maxLength={240}
                              value={draft.adminNote}
                              onChange={(e) =>
                                setPaymentDrafts((prev) => ({
                                  ...prev,
                                  [reqItem.id]: { ...draft, adminNote: e.target.value },
                                }))
                              }
                              placeholder="Admin note / remark (optional)"
                              className={`rounded-lg border border-emerald-800/60 bg-[#05120c] px-3 py-2 text-xs text-slate-100 ${
                                isWd ? '' : 'sm:col-span-2'
                              }`}
                            />
                            <button
                              type="button"
                              disabled={processingReqId === reqItem.id}
                              onClick={() => void handleProcessPaymentRequest(reqItem, 'approve')}
                              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-2 font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              {processingReqId === reqItem.id
                                ? 'Processing...'
                                : isWd
                                  ? 'Mark Paid'
                                  : 'Approve & Credit'}
                            </button>
                            <button
                              type="button"
                              disabled={processingReqId === reqItem.id}
                              onClick={() => void handleProcessPaymentRequest(reqItem, 'reject')}
                              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/15 px-3.5 py-2 font-semibold text-rose-200 hover:bg-rose-500/25 disabled:opacity-50"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              {isWd ? 'Reject & Refund' : 'Reject'}
                            </button>
                          </div>
                        ) : (
                          (reqItem.adminNote || reqItem.processedBy) && (
                            <p className="border-t border-emerald-900/60 pt-2 text-[11px] text-slate-400">
                              Processed by {reqItem.processedBy || 'Admin'}
                              {reqItem.adminNote ? ` · Note: ${reqItem.adminNote}` : ''}
                            </p>
                          )
                        )}
                      </div>
                    );
                  });
                })()}
              </div>
            </div>
          </div>
        )}

        {tab === 'apk' && (
          <div className="space-y-5">
            <form onSubmit={handleApkUpload} className="space-y-4 rounded-xl border border-emerald-900/60 bg-[#091c13] p-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-emerald-900/60 pb-3">
                <div>
                  <h3 className="font-display text-base font-semibold text-white">
                    Load Android APK File for Mobile Install
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-400">
                    Upload your signed Android `.apk` build (up to 80 MB). Once loaded, any user can download & install it directly on their Android phone from the Lobby.
                  </p>
                </div>
                <a
                  href="/api/download/android-apk-kit"
                  download="dhoom-android-apk-kit.zip"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-800/60 bg-[#06150e] px-3 py-2 text-xs font-semibold text-amber-300 hover:border-amber-400"
                >
                  <Download className="h-3.5 w-3.5" /> Download Flutter APK Kit (.zip)
                </a>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="text-xs text-slate-300">Select `.apk` Binary File</label>
                  <input
                    type="file"
                    accept=".apk,application/vnd.android.package-archive"
                    onChange={(e) => setSelectedApkFile(e.target.files?.[0] || null)}
                    className="mt-1.5 block w-full cursor-pointer rounded-lg border border-emerald-800/60 bg-[#05120c] px-3 py-2 text-xs text-slate-200 file:mr-3 file:rounded file:border-0 file:bg-emerald-500 file:px-3 file:py-1 file:text-xs file:font-semibold file:text-slate-950"
                  />
                  {selectedApkFile && (
                    <p className="mt-1 font-mono text-[11px] text-emerald-400">
                      Ready: {selectedApkFile.name} ({formatBytes(selectedApkFile.size)})
                    </p>
                  )}
                </div>

                <div>
                  <label className="text-xs text-slate-300">App Version Tag</label>
                  <input
                    type="text"
                    value={apkVersion}
                    onChange={(e) => setApkVersion(e.target.value)}
                    placeholder="1.0.0"
                    className="mt-1.5 w-full rounded-lg border border-emerald-800/60 bg-[#05120c] px-3 py-2.5 font-mono text-xs text-slate-100"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs text-slate-300">Release Notes (Shown on Mobile Download Modal)</label>
                <input
                  type="text"
                  value={apkNotes}
                  onChange={(e) => setApkNotes(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-emerald-800/60 bg-[#05120c] px-3 py-2 text-xs text-slate-100"
                />
              </div>

              <button
                type="submit"
                disabled={apkUploading || !selectedApkFile}
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-400 px-5 py-2.5 text-xs font-bold text-slate-950 hover:bg-emerald-300 disabled:opacity-50"
              >
                <Upload className="h-4 w-4" />
                {apkUploading ? 'Uploading & Verifying APK...' : 'Upload & Publish APK for Mobile Install'}
              </button>
            </form>

            <div className="rounded-xl border border-emerald-900/60 bg-[#091c13] p-5">
              <h4 className="font-display text-sm font-semibold text-white">Currently Hosted Mobile Package</h4>
              {apkStatus?.available ? (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-4 rounded-lg border border-emerald-500/35 bg-emerald-500/10 p-4 text-xs">
                  <div className="space-y-1">
                    <p className="font-semibold text-emerald-200">
                      {apkStatus.fileName} · v{apkStatus.version} ({formatBytes(apkStatus.sizeBytes)})
                    </p>
                    <p className="font-mono text-[11px] text-slate-300">SHA-256: {apkStatus.sha256}</p>
                    <p className="text-slate-400">
                      Uploaded by {apkStatus.uploadedBy} on {apkStatus.uploadedAt.slice(0, 19).replace('T', ' ')}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <a
                      href="/api/download/android-apk"
                      download={apkStatus.fileName}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-400 px-3 py-2 font-bold text-slate-950 hover:bg-emerald-300"
                    >
                      <Download className="h-3.5 w-3.5" /> Test Download
                    </a>
                    <button
                      type="button"
                      onClick={() => void removeApkFile()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/15 px-3 py-2 font-semibold text-rose-200 hover:bg-rose-500/25"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Remove
                    </button>
                  </div>
                </div>
              ) : (
                <p className="mt-2 text-xs text-slate-400">
                  No binary `.apk` loaded yet. Players currently see instant Android WebAPK/PWA install and the Flutter Source Kit (`.zip`) download.
                </p>
              )}
            </div>
          </div>
        )}

        {tab === 'games' && (
          <div className="rounded-xl border border-emerald-900/60 bg-[#091c13] p-5">
            <h3 className="font-display text-base font-semibold text-white">{gameConfigs.length}-Module Live Game Control</h3>
            <p className="mt-1 text-xs text-slate-400">
              Adjust entry fees, reward multipliers, or enable/disable modules in real time across all connected players.
            </p>
            <div className="mt-4 space-y-2.5">
              {gameConfigs.map((cfg) => {
                const draft = gameDrafts[cfg.id] || {
                  entryFee: cfg.entryFee,
                  rewardMultiplier: cfg.rewardMultiplier,
                };
                return (
                  <div
                    key={cfg.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-900/60 bg-[#06150e] px-4 py-3 text-xs"
                  >
                    <div className="min-w-[180px]">
                      <p className="font-semibold text-white">{cfg.name}</p>
                      <p className="text-slate-400">
                        Live: {cfg.entryFee} Coins · {cfg.rewardMultiplier}x
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="flex items-center gap-1.5 text-slate-400">
                        <span>Entry</span>
                        <input
                          type="number"
                          min={0}
                          max={10000}
                          value={draft.entryFee}
                          onChange={(e) =>
                            setGameDrafts((prev) => ({
                              ...prev,
                              [cfg.id]: { ...draft, entryFee: Number(e.target.value) },
                            }))
                          }
                          className="w-20 rounded border border-emerald-800/60 bg-[#05120c] px-2 py-1 font-mono text-slate-100"
                        />
                      </label>
                      <label className="flex items-center gap-1.5 text-slate-400">
                        <span>Mult</span>
                        <input
                          type="number"
                          min={1}
                          max={20}
                          step={0.1}
                          value={draft.rewardMultiplier}
                          onChange={(e) =>
                            setGameDrafts((prev) => ({
                              ...prev,
                              [cfg.id]: { ...draft, rewardMultiplier: Number(e.target.value) },
                            }))
                          }
                          className="w-16 rounded border border-emerald-800/60 bg-[#05120c] px-2 py-1 font-mono text-slate-100"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          handleSaveGameConfig(cfg, {
                            entryFee: draft.entryFee,
                            rewardMultiplier: draft.rewardMultiplier,
                          })
                        }
                        className="rounded bg-emerald-500 px-3 py-1 font-semibold text-slate-950 hover:bg-emerald-400"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSaveGameConfig(cfg, { enabled: !cfg.enabled })}
                        className={`rounded px-3 py-1 font-semibold ${
                          cfg.enabled ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'
                        }`}
                      >
                        {cfg.enabled ? 'Enabled' : 'Disabled'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {tab === 'support' && (
          <div className="rounded-xl border border-emerald-900/60 bg-[#091c13] p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-semibold text-white">Player Help & Support Desk</h3>
                <p className="mt-0.5 text-xs text-slate-400">
                  Review player tickets, update status, and send official Admin responses.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void loadAdminData()}
                className="rounded border border-emerald-800/60 px-3 py-1.5 text-xs text-slate-300 hover:border-emerald-400"
              >
                Refresh Tickets
              </button>
            </div>

            <div className="mt-4 space-y-3">
              {supportTickets.length === 0 ? (
                <p className="text-xs text-slate-500">No player support tickets submitted yet.</p>
              ) : (
                supportTickets.map((ticket) => {
                  const draft = ticketDrafts[ticket.id] || {
                    status: ticket.status,
                    reply: ticket.adminReply || '',
                  };
                  return (
                    <div key={ticket.id} className="space-y-3 rounded-xl border border-emerald-900/60 bg-[#06150e] p-4 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="font-semibold text-white">{ticket.subject}</p>
                          <p className="text-slate-400">
                            {ticket.displayName} ({ticket.userEmail}) · {ticket.category} · Priority: {ticket.priority}
                          </p>
                        </div>
                        <span
                          className={`font-mono font-semibold uppercase ${
                            ticket.status === 'resolved'
                              ? 'text-emerald-400'
                              : ticket.status === 'in_progress'
                                ? 'text-amber-300'
                                : 'text-emerald-400'
                          }`}
                        >
                          {ticket.status.replace('_', ' ')}
                        </span>
                      </div>

                      <p className="rounded-lg border border-emerald-900/60 bg-[#05120c] p-3 text-slate-300">
                        {ticket.message}
                      </p>

                      <div className="grid gap-3 sm:grid-cols-[160px_1fr_auto]">
                        <select
                          value={draft.status}
                          onChange={(e) =>
                            setTicketDrafts((prev) => ({
                              ...prev,
                              [ticket.id]: { ...draft, status: e.target.value as SupportTicketStatus },
                            }))
                          }
                          className="rounded-lg border border-emerald-800/60 bg-[#05120c] px-2.5 py-2 text-xs text-slate-100"
                        >
                          <option value="open">Open</option>
                          <option value="in_progress">In Progress</option>
                          <option value="resolved">Resolved</option>
                        </select>
                        <input
                          type="text"
                          value={draft.reply}
                          onChange={(e) =>
                            setTicketDrafts((prev) => ({
                              ...prev,
                              [ticket.id]: { ...draft, reply: e.target.value },
                            }))
                          }
                          placeholder="Write official Admin response..."
                          className="rounded-lg border border-emerald-800/60 bg-[#05120c] px-3 py-2 text-xs text-slate-100"
                        />
                        <button
                          type="button"
                          onClick={() => void handleReplyTicket(ticket)}
                          className="rounded-lg bg-emerald-500 px-4 py-2 font-semibold text-slate-950 hover:bg-emerald-400"
                        >
                          Send Reply
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {tab === 'users' && (() => {
          const rankedProfiles = adminRanks.length > 0 ? adminRanks : leaderboard;
          const rankMap = new Map<string, { rank: number; profile: PublicProfile }>();
          rankedProfiles.forEach((p, idx) => {
            rankMap.set(p.uid, { rank: idx + 1, profile: p });
          });

          return (
            <div className="space-y-5">
              <div className="rounded-xl border border-emerald-900/60 bg-[#091c13] p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-display text-base font-semibold text-white">User &amp; RBAC Role Management</h3>
                  <span className="rounded border border-amber-400/40 bg-amber-400/10 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-amber-300">
                    Rank Visible to Admin Only
                  </span>
                </div>
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-emerald-900/60 text-slate-400">
                        <th className="py-2 pr-3">Rank</th>
                        <th className="py-2 pr-3">Player</th>
                        <th className="py-2 pr-3">Email</th>
                        <th className="py-2 pr-3">Points</th>
                        <th className="py-2 pr-3">Wallet</th>
                        <th className="py-2 pr-3">Role</th>
                        <th className="py-2 text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {usersList.map((u) => {
                        const rankInfo = rankMap.get(u.uid);
                        return (
                          <tr key={u.uid}>
                            <td className="py-2.5 pr-3 font-mono font-bold text-amber-300">
                              {rankInfo ? `#${rankInfo.rank}` : '—'}
                            </td>
                            <td className="py-2.5 pr-3 font-medium text-white">{u.displayName}</td>
                            <td className="py-2.5 pr-3 text-slate-400">{u.email}</td>
                            <td className="py-2.5 pr-3 font-mono text-emerald-300">
                              {rankInfo ? `${rankInfo.profile.rankPoints} pts` : '—'}
                            </td>
                            <td className="py-2.5 pr-3 font-mono text-amber-300">
                              {(walletsMap[u.uid]?.coinBalance ?? 0).toLocaleString()}
                            </td>
                            <td className="py-2.5 pr-3">
                              <select
                                value={u.role}
                                onChange={(e) => handleRoleUpdate(u, e.target.value as AdminRole)}
                                className="rounded border border-emerald-800/60 bg-[#05120c] px-2 py-1 text-xs text-slate-200"
                              >
                                <option value="player">player</option>
                                <option value="moderator">moderator</option>
                                <option value="finance_admin">finance_admin</option>
                                <option value="tournament_admin">tournament_admin</option>
                                <option value="super_admin">super_admin</option>
                              </select>
                            </td>
                            <td className="py-2.5 text-right">
                              <button
                                type="button"
                                onClick={() => handleToggleSuspend(u)}
                                className={`rounded px-2.5 py-1 font-medium ${
                                  u.status === 'active'
                                    ? 'bg-emerald-500/15 text-emerald-300'
                                    : 'bg-rose-500/15 text-rose-300'
                                }`}
                              >
                                {u.status}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="rounded-xl border border-emerald-900/60 bg-[#091c13] p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-display text-base font-semibold text-white">Global Player Rank Standings (Admin Only)</h3>
                  <span className="text-xs text-slate-400">{rankedProfiles.length} ranked accounts</span>
                </div>
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-emerald-900/60 text-slate-400">
                        <th className="py-2 pr-3">Rank</th>
                        <th className="py-2 pr-3">Player</th>
                        <th className="py-2 pr-3 text-right">Wins</th>
                        <th className="py-2 pr-3 text-right">Matches</th>
                        <th className="py-2 text-right">Rank Points</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {rankedProfiles.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-5 text-center text-slate-500">
                            No ranked player records available yet.
                          </td>
                        </tr>
                      ) : (
                        rankedProfiles.map((p, idx) => (
                          <tr key={p.uid} className="hover:bg-emerald-950/40">
                            <td className="py-2.5 pr-3 font-mono font-bold text-amber-300">#{idx + 1}</td>
                            <td className="py-2.5 pr-3 font-medium text-white">{p.displayName}</td>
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
            </div>
          );
        })()}

        {tab === 'wallet' && (
          <form onSubmit={handleWalletAdjustment} className="space-y-4 rounded-xl border border-emerald-900/60 bg-[#091c13] p-5">
            <h3 className="font-display text-base font-semibold text-white">Credit, Debit & Refund Correction System</h3>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="text-xs text-slate-400">Target Account</label>
                <select
                  value={targetUid}
                  onChange={(e) => setTargetUid(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-emerald-800/60 bg-[#05120c] px-3 py-2 text-xs text-slate-100"
                >
                  {usersList.map((u) => (
                    <option key={u.uid} value={u.uid}>
                      {u.displayName} ({u.email})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs text-slate-400">Operation Type</label>
                <select
                  value={coinAction}
                  onChange={(e) => setCoinAction(e.target.value as 'admin_credit' | 'admin_debit' | 'refund')}
                  className="mt-1 w-full rounded-lg border border-emerald-800/60 bg-[#05120c] px-3 py-2 text-xs text-slate-100"
                >
                  <option value="admin_credit">Admin Credit (+)</option>
                  <option value="admin_debit">Admin Debit (-)</option>
                  <option value="refund">Match Refund / Correction (+)</option>
                </select>
              </div>
              <div>
                <label className="text-xs text-slate-400">Coin Bucket</label>
                <select
                  value={coinBucket}
                  onChange={(e) => setCoinBucket(e.target.value as CoinBucket)}
                  className="mt-1 w-full rounded-lg border border-emerald-800/60 bg-[#05120c] px-3 py-2 text-xs text-slate-100"
                >
                  <option value="main">Main Coins</option>
                  <option value="promo">Promotional Credits</option>
                </select>
              </div>
              <div>
                <label className="text-xs text-slate-400">Virtual Coin Amount</label>
                <input
                  type="number"
                  min={1}
                  max={100000}
                  value={coinAmount}
                  onChange={(e) => setCoinAmount(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-emerald-800/60 bg-[#05120c] px-3 py-2 font-mono text-xs text-slate-100"
                />
              </div>
            </div>
            <div>
              <label className="text-xs text-slate-400">Audit Reason / Ticket Reference</label>
              <input
                type="text"
                value={coinNote}
                onChange={(e) => setCoinNote(e.target.value)}
                className="mt-1 w-full rounded-lg border border-emerald-800/60 bg-[#05120c] px-3 py-2 text-xs text-slate-100"
              />
            </div>
            <button
              type="submit"
              className="rounded-lg bg-amber-400 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-300"
            >
              Execute Logged Adjustment
            </button>
          </form>
        )}

        {tab === 'tournaments' && (
          <div className="space-y-5">
            <form onSubmit={handleCreateTournament} className="grid gap-4 rounded-xl border border-emerald-900/60 bg-[#091c13] p-5 sm:grid-cols-4">
              <input
                type="text"
                placeholder="Tournament title"
                value={tourTitle}
                onChange={(e) => setTourTitle(e.target.value)}
                className="rounded-lg border border-emerald-800/60 bg-[#05120c] px-3 py-2 text-xs text-slate-100 sm:col-span-2"
              />
              <select
                value={tourGame}
                onChange={(e) => setTourGame(e.target.value as GameId)}
                className="rounded-lg border border-emerald-800/60 bg-[#05120c] px-3 py-2 text-xs text-slate-100"
              >
                <option value="candy_crush">Candy Crush 2P</option>
                <option value="football">Football Champions</option>
                <option value="quiz">Quiz &amp; Trivia</option>
                <option value="andar_bahar">Andar Bahar</option>
                <option value="arcade">Arcade Neon Breaker</option>
              </select>
              <input
                type="number"
                value={tourPrize}
                onChange={(e) => setTourPrize(Number(e.target.value))}
                placeholder="Prize Pool"
                className="rounded-lg border border-emerald-800/60 bg-[#05120c] px-3 py-2 font-mono text-xs text-slate-100"
              />
              <input
                type="number"
                value={tourFee}
                onChange={(e) => setTourFee(Number(e.target.value))}
                placeholder="Entry Fee"
                className="rounded-lg border border-emerald-800/60 bg-[#05120c] px-3 py-2 font-mono text-xs text-slate-100"
              />
              <button
                type="submit"
                className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
              >
                Create Tournament
              </button>
            </form>

            <div className="space-y-2 rounded-xl border border-emerald-900/60 bg-[#091c13] p-5">
              {tournaments.map((t) => (
                <div key={t.id} className="flex items-center justify-between rounded-lg border border-emerald-900/60 bg-[#06150e] px-4 py-3 text-xs">
                  <div>
                    <p className="font-semibold text-white">{t.title}</p>
                    <p className="text-slate-400">
                      {t.gameId} · {t.participantCount}/{t.maxParticipants} players · Prize {t.prizePool} Coins
                    </p>
                  </div>
                  <span className="font-mono text-emerald-400">{t.status}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'security' && (
          <div className="space-y-5">
            <div className="rounded-xl border border-emerald-900/60 bg-[#091c13] p-5">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-semibold text-white">Admin Password Credentials</h3>
                <span className="font-mono text-xs text-emerald-400">
                  {adminAuthStatus?.envPasscodeConfigured ? 'Managed via ADMIN_PASSCODE Secret' : 'Server Scrypt Hash'}
                </span>
              </div>

              {adminAuthStatus?.envPasscodeConfigured ? (
                <p className="mt-2 text-xs text-slate-300">
                  Admin passcode is currently configured via the `ADMIN_PASSCODE` environment secret in AI Studio Settings.
                </p>
              ) : adminSession ? (
                <form onSubmit={handlePasswordChange} className="mt-4 grid gap-3 sm:grid-cols-3">
                  <input
                    type="password"
                    required
                    placeholder="Current password"
                    value={currPassInput}
                    onChange={(e) => setCurrPassInput(e.target.value)}
                    className="rounded-lg border border-emerald-800/60 bg-[#05120c] px-3 py-2 text-xs text-slate-100"
                  />
                  <input
                    type="password"
                    required
                    minLength={8}
                    placeholder="New password (8+ chars)"
                    value={newPassInput}
                    onChange={(e) => setNewPassInput(e.target.value)}
                    className="rounded-lg border border-emerald-800/60 bg-[#05120c] px-3 py-2 text-xs text-slate-100"
                  />
                  <button
                    type="submit"
                    disabled={passChanging}
                    className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                  >
                    {passChanging ? 'Updating...' : 'Update Admin Password'}
                  </button>
                </form>
              ) : (
                <p className="mt-2 text-xs text-slate-400">
                  You are signed in via Google Super Admin. Sign out or configure `ADMIN_PASSCODE` in Settings to use a standalone passcode.
                </p>
              )}
            </div>

            <div className="rounded-xl border border-emerald-900/60 bg-[#091c13] p-5">
              <h3 className="font-display text-base font-semibold text-white">Security & Anti-Cheat Logs</h3>
              <div className="mt-4 space-y-2">
                {securityLogs.length === 0 ? (
                  <p className="text-xs text-slate-500">No security anomalies logged yet.</p>
                ) : (
                  securityLogs.map((log) => (
                    <div key={log.id} className="rounded-lg border border-emerald-900/60 bg-[#06150e] p-3 text-xs">
                      <div className="flex items-center justify-between font-mono">
                        <span className="font-semibold text-emerald-400">{log.eventType}</span>
                        <span
                          className={
                            log.severity === 'critical'
                              ? 'text-rose-400'
                              : log.severity === 'warning'
                                ? 'text-amber-300'
                                : 'text-slate-400'
                          }
                        >
                          {log.severity}
                        </span>
                      </div>
                      <p className="mt-1 text-slate-300">{log.details}</p>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {tab === 'notifications' && (
          <form onSubmit={handleBroadcastNotification} className="space-y-4 rounded-xl border border-emerald-900/60 bg-[#091c13] p-5">
            <h3 className="font-display text-base font-semibold text-white">Platform Broadcast Notifications</h3>
            <p className="text-xs text-slate-400">
              Pushes live banners immediately over WebSocket to every active player lobby.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <input
                type="text"
                placeholder="Announcement title"
                value={notifTitle}
                onChange={(e) => setNotifTitle(e.target.value)}
                className="rounded-lg border border-emerald-800/60 bg-[#05120c] px-3 py-2 text-xs text-slate-100"
              />
              <select
                value={notifCat}
                onChange={(e) => setNotifCat(e.target.value as 'system' | 'reward' | 'tournament' | 'security')}
                className="rounded-lg border border-emerald-800/60 bg-[#05120c] px-3 py-2 text-xs text-slate-100"
              >
                <option value="system">System Announcement</option>
                <option value="reward">Platform Event</option>
                <option value="tournament">Tournament Alert</option>
                <option value="security">Security Notice</option>
              </select>
            </div>
            <textarea
              rows={3}
              placeholder="Write announcement message..."
              value={notifMsg}
              onChange={(e) => setNotifMsg(e.target.value)}
              className="w-full rounded-lg border border-emerald-800/60 bg-[#05120c] px-3 py-2 text-xs text-slate-100"
            />
            <button
              type="submit"
              className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
            >
              Send Global Broadcast
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
