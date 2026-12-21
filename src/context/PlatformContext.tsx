import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  auth,
  BOOTSTRAPPED_SUPER_ADMIN_EMAIL,
  createUserWithEmailAndPassword,
  db,
  googleAuthProvider,
  handleFirestoreError,
  OperationType,
  RecaptchaVerifier,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPhoneNumber,
  updateProfile,
  type ConfirmationResult,
} from '../lib/firebase.ts';
import {
  applyFirestoreArenaAction,
  cancelFirestoreArenaRoom,
  createFirestoreArenaRoom,
  findOrCreateFirestoreArenaRoom,
  isArenaFirestoreGame,
  joinFirestoreArenaRoom,
  lookupFirestoreArenaRoom,
  startFirestoreArenaRoomEarly,
  subscribeFirestoreArenaRoom,
} from '../lib/firestoreRoomService.ts';
import { soundFx } from '../lib/sound.ts';
import { DEFAULT_GAME_CONFIGS, DEFAULT_TOURNAMENTS } from '../shared/catalog.ts';
import {
  PREDICTION_ROUND_DURATION_MS,
  sha256Hex,
  StandaloneRoundManager,
  type ExternalLivePoolBet,
} from '../shared/standaloneRoundEngine.ts';
import type {
  AdminRole,
  AndarBaharRoundState,
  CoinTransaction,
  CoinTransactionType,
  CricketLiveMatchState,
  GameConfig,
  GameId,
  MatchRecord,
  MultiplayerRoomState,
  NotificationItem,
  PaymentRequest,
  PredictionRoundState,
  PublicProfile,
  SignedReceipt,
  SupportTicket,
  SupportTicketCategory,
  SupportTicketPriority,
  Tournament,
  UpiPaymentSettings,
  UserPrivate,
  VirtualWallet,
} from '../shared/types.ts';

interface AdminAuthStatus {
  envPasscodeConfigured: boolean;
  passwordClaimed: boolean;
  adminEmail: string;
}

interface AdminSessionInfo {
  email: string;
  role: AdminRole;
}

export interface ApkReleaseMeta {
  available: boolean;
  fileName: string;
  version: string;
  sizeBytes: number;
  sha256: string;
  releaseNotes: string;
  uploadedAt: string;
  uploadedBy: string;
}

export type AuthModalTab = 'phone' | 'email' | 'google' | 'admin';

interface PlatformContextValue {
  user: User | null;
  authReady: boolean;
  userProfile: UserPrivate | null;
  wallet: VirtualWallet | null;
  transactions: CoinTransaction[];
  gameConfigs: GameConfig[];
  leaderboard: PublicProfile[];
  tournaments: Tournament[];
  notifications: NotificationItem[];
  matches: MatchRecord[];
  supportTickets: SupportTicket[];
  isAdmin: boolean;
  adminRole: AdminRole;
  adminSession: AdminSessionInfo | null;
  adminAuthStatus: AdminAuthStatus | null;
  apkStatus: ApkReleaseMeta | null;
  hasFirebaseAdmin: boolean;
  backendAvailable: boolean | null;
  wsConnected: boolean;
  activeRoom: MultiplayerRoomState | null;
  colourRound: PredictionRoundState | null;
  numberRound: PredictionRoundState | null;
  andarBaharRound: AndarBaharRoundState | null;
  cricketLive: CricketLiveMatchState | null;
  lastReceipt: SignedReceipt | null;
  toast: { message: string; tone: 'info' | 'success' | 'error' } | null;
  authModalOpen: boolean;
  authModalDefaultTab: AuthModalTab;
  openAuthModal: (tab?: AuthModalTab) => void;
  closeAuthModal: () => void;
  signInWithGoogle: () => Promise<User | null>;
  sendPhoneOtp: (phoneE164: string, recaptchaContainerId: string) => Promise<void>;
  verifyPhoneOtp: (otpCode: string, displayName?: string) => Promise<void>;
  resetPhoneOtpSession: () => void;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (email: string, password: string, displayName?: string) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshAdminAuthStatus: () => Promise<void>;
  refreshApkStatus: () => Promise<void>;
  uploadApkFile: (file: File, version: string, releaseNotes: string) => Promise<ApkReleaseMeta>;
  removeApkFile: () => Promise<void>;
  submitSupportTicket: (input: {
    category: SupportTicketCategory;
    priority: SupportTicketPriority;
    subject: string;
    message: string;
  }) => Promise<void>;
  markTicketResolved: (ticketId: string) => Promise<void>;
  claimAdminPassword: (email: string, password: string) => Promise<void>;
  loginAdminPassword: (email: string, password: string) => Promise<void>;
  changeAdminPassword: (currentPassword: string, newPassword: string) => Promise<void>;
  logoutAdmin: () => void;
  apiFetch: <T>(url: string, options?: RequestInit) => Promise<T>;
  placePredictionBet: (
    gameId: 'colour_game' | 'number_game',
    pick: string,
    stake: number
  ) => Promise<{ ok: boolean; roundId?: string; seedHash?: string; pick?: string }>;
  placeAndarBaharPoolBet: (
    pick: 'andar' | 'bahar',
    stake: number
  ) => Promise<{ ok: boolean; roundId?: string }>;
  sendWs: (type: string, payload?: Record<string, unknown>) => void;
  createMultiplayerRoom: (params: {
    gameId: GameId;
    isPrivate: boolean;
    maxPlayers?: number;
    isFree?: boolean;
    entryFee?: number;
  }) => Promise<void>;
  joinMultiplayerRoomByCode: (roomCode: string, expectedGameId?: GameId) => Promise<boolean>;
  startRoomEarly: (roomCode: string) => Promise<void>;
  leaveActiveRoom: () => void;
  setActiveRoom: React.Dispatch<React.SetStateAction<MultiplayerRoomState | null>>;
  pendingInviteRoomCode: string;
  clearPendingInviteRoomCode: () => void;
  deductEntryCoins: (amount: number, gameId: GameId, type: CoinTransactionType, note: string) => Promise<boolean>;
  applyServerReceipt: (receipt: SignedReceipt, mode?: 'multiplayer' | 'practice' | 'tournament', roomCode?: string) => Promise<void>;
  showToast: (message: string, tone?: 'info' | 'success' | 'error') => void;
  clearLastReceipt: () => void;
  upiSettings: UpiPaymentSettings | null;
  paymentRequests: PaymentRequest[];
  submitDepositRequest: (input: { amount: number; utrNumber: string; note?: string }) => Promise<void>;
  submitWithdrawalRequest: (input: { amount: number; userUpiId: string; note?: string }) => Promise<void>;
  muted: boolean;
  toggleMute: () => void;
}

function isJsonResponse(resp: Response): boolean {
  const ct = resp.headers.get('content-type') || '';
  return ct.toLowerCase().includes('application/json');
}

const PlatformContext = createContext<PlatformContextValue | null>(null);

function makeId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function formatFirebaseAuthError(err: unknown): string {
  const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code?: unknown }).code) : '';
  switch (code) {
    case 'auth/operation-not-allowed':
      return 'Phone/Email login is not enabled yet in Firebase Console → Authentication → Sign-in method.';
    case 'auth/billing-not-enabled':
      return 'Live SMS OTP requires Firebase Blaze billing in Firebase Console (or add a Test Phone Number under Authentication → Sign-in method → Phone). Use Google Log In for instant access.';
    case 'auth/quota-exceeded':
      return 'Firebase SMS OTP quota exceeded for today. Please try again later or use Google Log In.';
    case 'auth/invalid-phone-number':
      return 'Please enter a valid mobile number with country code (e.g., +91 9876543210).';
    case 'auth/missing-phone-number':
      return 'Please enter your mobile phone number.';
    case 'auth/invalid-verification-code':
      return 'Invalid OTP code. Please check the 6-digit SMS code and try again.';
    case 'auth/code-expired':
      return 'OTP has expired. Please tap Resend OTP for a fresh code.';
    case 'auth/too-many-requests':
      return 'Too many OTP attempts from this number/device. Wait a few minutes or use Google Log In.';
    case 'auth/captcha-check-failed':
    case 'auth/invalid-app-credential':
    case 'auth/missing-client-identifier':
      return 'reCAPTCHA verification failed. Ensure this domain is added in Firebase Console → Authentication → Settings → Authorized domains, or use Google Log In.';
    case 'auth/unauthorized-domain':
      return 'This domain is not authorized in Firebase Auth → Settings → Authorized domains.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Switch to Email Sign In instead.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email or password. Double-check your credentials or reset your password.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters long.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/popup-closed-by-user':
      return 'Google sign-in popup was closed before completing.';
    case 'auth/popup-blocked':
      return 'Sign-in popup was blocked by your browser. Please allow popups or open this link in Chrome/Safari.';
    case 'auth/cancelled-popup-request':
      return 'Another sign-in window is already open. Please complete or close it and try again.';
    case 'auth/network-request-failed':
      return 'Network error while contacting Firebase Auth. Check your internet connection and retry.';
    default:
      return err instanceof Error ? err.message : 'Authentication failed. Please try again.';
  }
}

export function PlatformProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [userProfile, setUserProfile] = useState<UserPrivate | null>(null);
  const [wallet, setWallet] = useState<VirtualWallet | null>(null);
  const [transactions, setTransactions] = useState<CoinTransaction[]>([]);
  const [gameConfigs, setGameConfigs] = useState<GameConfig[]>(DEFAULT_GAME_CONFIGS);
  const [leaderboard, setLeaderboard] = useState<PublicProfile[]>([]);
  const [tournaments, setTournaments] = useState<Tournament[]>(
    DEFAULT_TOURNAMENTS.map((t) => ({ ...t, createdAt: '', updatedAt: '' }))
  );
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [matches, setMatches] = useState<MatchRecord[]>([]);
  const [supportTickets, setSupportTickets] = useState<SupportTicket[]>([]);
  const [upiSettings, setUpiSettings] = useState<UpiPaymentSettings | null>(null);
  const [paymentRequests, setPaymentRequests] = useState<PaymentRequest[]>([]);
  const [hasAdminDoc, setHasAdminDoc] = useState<AdminRole | null>(null);
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [adminSession, setAdminSession] = useState<AdminSessionInfo | null>(null);
  const [adminAuthStatus, setAdminAuthStatus] = useState<AdminAuthStatus | null>(null);
  const [apkStatus, setApkStatus] = useState<ApkReleaseMeta | null>(null);

  const [backendAvailable, setBackendAvailable] = useState<boolean | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [activeRoom, setActiveRoom] = useState<MultiplayerRoomState | null>(null);
  const [roomTransport, setRoomTransport] = useState<'server' | 'firestore'>('server');
  const [colourRound, setColourRound] = useState<PredictionRoundState | null>(null);
  const [numberRound, setNumberRound] = useState<PredictionRoundState | null>(null);
  const [andarBaharRound, setAndarBaharRound] = useState<AndarBaharRoundState | null>(null);
  const [cricketLive, setCricketLive] = useState<CricketLiveMatchState | null>(null);
  const [lastReceipt, setLastReceipt] = useState<SignedReceipt | null>(null);
  const [toast, setToast] = useState<{ message: string; tone: 'info' | 'success' | 'error' } | null>(null);
  const [muted, setMuted] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalDefaultTab, setAuthModalDefaultTab] = useState<AuthModalTab>('google');
  const [pendingInviteRoomCode, setPendingInviteRoomCode] = useState<string>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      return (params.get('room') || '').trim().toUpperCase();
    } catch {
      return '';
    }
  });
  const clearPendingInviteRoomCode = useCallback(() => setPendingInviteRoomCode(''), []);

  const [poolWindowEpoch, setPoolWindowEpoch] = useState<number>(() =>
    Math.floor(Math.floor(Date.now() / PREDICTION_ROUND_DURATION_MS) / 12)
  );
  const wsRef = useRef<WebSocket | null>(null);
  const wsAuthedRef = useRef<boolean>(false);
  const walletRef = useRef<VirtualWallet | null>(null);
  walletRef.current = wallet;
  const activeRoomRef = useRef<MultiplayerRoomState | null>(null);
  activeRoomRef.current = activeRoom;
  const roomTransportRef = useRef<'server' | 'firestore'>('server');
  roomTransportRef.current = roomTransport;
  const settledCloudRoomsRef = useRef<Set<string>>(
    new Set(
      (() => {
        try {
          const raw = typeof window !== 'undefined' ? window.localStorage.getItem('dhoom_settled_cloud_rooms_v1') : null;
          const parsed = raw ? JSON.parse(raw) : [];
          return Array.isArray(parsed) ? parsed.map(String) : [];
        } catch {
          return [];
        }
      })()
    )
  );
  const markCloudRoomSettled = useCallback((key: string) => {
    if (settledCloudRoomsRef.current.has(key)) return false;
    settledCloudRoomsRef.current.add(key);
    try {
      const recent = Array.from(settledCloudRoomsRef.current).slice(-80);
      if (typeof window !== 'undefined') {
        window.localStorage.setItem('dhoom_settled_cloud_rooms_v1', JSON.stringify(recent));
      }
    } catch {
      // ignore storage quota
    }
    return true;
  }, []);
  const gameConfigsRef = useRef<GameConfig[]>(DEFAULT_GAME_CONFIGS);
  gameConfigsRef.current = gameConfigs;
  const backendAvailableRef = useRef<boolean | null>(null);
  backendAvailableRef.current = backendAvailable;
  const standaloneManagerRef = useRef<StandaloneRoundManager | null>(null);
  const recaptchaVerifierRef = useRef<RecaptchaVerifier | null>(null);
  const phoneConfirmationRef = useRef<ConfirmationResult | null>(null);
  const pendingDisplayNameRef = useRef<string>('');

  const showToast = useCallback((message: string, tone: 'info' | 'success' | 'error' = 'info') => {
    setToast({ message, tone });
    setTimeout(() => {
      setToast((curr) => (curr?.message === message ? null : curr));
    }, 4200);
  }, []);

  const clearLastReceipt = useCallback(() => setLastReceipt(null), []);

  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      soundFx.muted = !prev;
      return !prev;
    });
  }, []);

  const isBootstrappedSuperAdmin = Boolean(
    user?.email && user.emailVerified && user.email === BOOTSTRAPPED_SUPER_ADMIN_EMAIL
  );
  const hasFirebaseAdmin =
    isBootstrappedSuperAdmin ||
    Boolean(hasAdminDoc) ||
    (userProfile?.role !== undefined && userProfile.role !== 'player');
  const adminRole: AdminRole = adminSession?.role
    ? adminSession.role
    : isBootstrappedSuperAdmin
      ? 'super_admin'
      : hasAdminDoc || userProfile?.role || 'player';
  const isAdmin = hasFirebaseAdmin || Boolean(adminToken && adminSession);

  const refreshAdminAuthStatus = useCallback(async () => {
    try {
      const resp = await fetch('/api/admin/auth/status');
      if (resp.ok && isJsonResponse(resp)) {
        const data = (await resp.json()) as AdminAuthStatus;
        setAdminAuthStatus(data);
      }
    } catch {
      // ignore offline or transient errors
    }
  }, []);

  const refreshApkStatus = useCallback(async () => {
    try {
      const resp = await fetch('/api/apk/status');
      if (resp.ok && isJsonResponse(resp)) {
        const data = (await resp.json()) as ApkReleaseMeta;
        setApkStatus(data);
      }
    } catch {
      // ignore transient error
    }
  }, []);

  useEffect(() => {
    void refreshAdminAuthStatus();
    void refreshApkStatus();
    void fetch('/api/games')
      .then((r) => (r.ok && isJsonResponse(r) ? r.json() : null))
      .then((data: { games?: GameConfig[]; announcements?: NotificationItem[] } | null) => {
        if (data?.games?.length) setGameConfigs(data.games);
        if (data?.announcements?.length) {
          setNotifications((prev) => (prev.length > 0 ? prev : data.announcements!));
        }
      })
      .catch(() => {});
  }, [refreshAdminAuthStatus, refreshApkStatus]);

  const uploadApkFile = useCallback(
    async (file: File, version: string, releaseNotes: string): Promise<ApkReleaseMeta> => {
      const headers = new Headers();
      headers.set('Content-Type', 'application/vnd.android.package-archive');
      headers.set('x-apk-filename', file.name);
      headers.set('x-apk-version', version.trim() || '1.0.0');
      headers.set('x-apk-notes', releaseNotes.trim() || 'Android APK Release');
      if (adminToken) {
        headers.set('Authorization', `Bearer ${adminToken}`);
      } else if (auth.currentUser) {
        const token = await auth.currentUser.getIdToken();
        headers.set('Authorization', `Bearer ${token}`);
      }
      const resp = await fetch('/api/admin/apk/upload', {
        method: 'POST',
        headers,
        body: file,
      });
      const data = (await resp.json()) as { ok?: boolean; meta?: ApkReleaseMeta; error?: string };
      if (!resp.ok || !data.ok || !data.meta) {
        throw new Error(data.error || 'APK upload failed.');
      }
      setApkStatus(data.meta);
      showToast(`APK v${data.meta.version} loaded and ready for mobile download!`, 'success');
      return data.meta;
    },
    [adminToken, showToast]
  );

  const removeApkFile = useCallback(async () => {
    const headers = new Headers();
    if (adminToken) {
      headers.set('Authorization', `Bearer ${adminToken}`);
    } else if (auth.currentUser) {
      const token = await auth.currentUser.getIdToken();
      headers.set('Authorization', `Bearer ${token}`);
    }
    const resp = await fetch('/api/admin/apk', { method: 'DELETE', headers });
    const data = (await resp.json()) as { ok?: boolean; error?: string };
    if (!resp.ok || !data.ok) {
      throw new Error(data.error || 'Unable to remove APK.');
    }
    await refreshApkStatus();
    showToast('Hosted APK removed.', 'info');
  }, [adminToken, refreshApkStatus, showToast]);

  const claimAdminPassword = useCallback(
    async (email: string, password: string) => {
      const resp = await fetch('/api/admin/auth/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        token?: string;
        email?: string;
        role?: AdminRole;
        error?: string;
      };
      if (!resp.ok || !data.ok || !data.token || !data.email) {
        throw new Error(data.error || 'Unable to configure admin password.');
      }
      setAdminToken(data.token);
      setAdminSession({ email: data.email, role: data.role || 'super_admin' });
      await refreshAdminAuthStatus();
      showToast('Admin credentials configured & authorized.', 'success');
    },
    [refreshAdminAuthStatus, showToast]
  );

  const loginAdminPassword = useCallback(
    async (email: string, password: string) => {
      const resp = await fetch('/api/admin/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        token?: string;
        email?: string;
        role?: AdminRole;
        error?: string;
      };
      if (!resp.ok || !data.ok || !data.token || !data.email) {
        throw new Error(data.error || 'Invalid admin credentials.');
      }
      setAdminToken(data.token);
      setAdminSession({ email: data.email, role: data.role || 'super_admin' });
      showToast('Admin authorization verified.', 'success');
    },
    [showToast]
  );

  const changeAdminPassword = useCallback(
    async (currentPassword: string, newPassword: string) => {
      if (!adminToken) {
        throw new Error('Sign in with your Admin Password session first to change the password.');
      }
      const resp = await fetch('/api/admin/auth/change-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = (await resp.json()) as { ok?: boolean; error?: string };
      if (!resp.ok || !data.ok) {
        throw new Error(data.error || 'Unable to update admin password.');
      }
      showToast('Admin password updated.', 'success');
    },
    [adminToken, showToast]
  );

  const logoutAdmin = useCallback(() => {
    setAdminToken(null);
    setAdminSession(null);
    showToast('Admin password session locked.', 'info');
  }, [showToast]);

  const apiFetch = useCallback(
    async <T,>(url: string, options: RequestInit = {}): Promise<T> => {
      const headers = new Headers(options.headers || {});
      if (!headers.has('Content-Type') && options.body) {
        headers.set('Content-Type', 'application/json');
      }
      if (url.startsWith('/api/admin/') && adminToken) {
        headers.set('Authorization', `Bearer ${adminToken}`);
      } else if (auth.currentUser) {
        const token = await auth.currentUser.getIdToken();
        headers.set('Authorization', `Bearer ${token}`);
      }
      const resp = await fetch(url, { ...options, headers });
      if (!isJsonResponse(resp)) {
        throw new Error('Server API is unavailable on this static host.');
      }
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Request failed');
      }
      return data as T;
    },
    [adminToken]
  );

  // Bootstrap initial user docs in Firestore on first login
  const ensureUserProvisioned = useCallback(async (u: User) => {
    const userDocRef = doc(db, 'users', u.uid);
    const publicDocRef = doc(db, 'publicProfiles', u.uid);
    const walletDocRef = doc(db, 'wallets', u.uid);
    const pendingName = pendingDisplayNameRef.current.trim();
    if (pendingName) pendingDisplayNameRef.current = '';
    const safeName = (pendingName || u.displayName || u.phoneNumber || u.email?.split('@')[0] || 'Player').trim().slice(0, 48) || 'Player';

    try {
      const existingUser = await getDoc(userDocRef);
      if (!existingUser.exists()) {
        await setDoc(userDocRef, {
          uid: u.uid,
          email: u.email || `${u.uid}@dhoom.app`,
          ...(u.phoneNumber ? { phoneNumber: u.phoneNumber.slice(0, 24) } : {}),
          displayName: safeName,
          role: 'player',
          status: 'active',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${u.uid}`);
    }

    try {
      const existingPub = await getDoc(publicDocRef);
      if (!existingPub.exists()) {
        await setDoc(publicDocRef, {
          uid: u.uid,
          displayName: safeName,
          avatarSeed: u.uid.slice(0, 8),
          rankPoints: 100,
          wins: 0,
          gamesPlayed: 0,
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `publicProfiles/${u.uid}`);
    }

    try {
      const existingWallet = await getDoc(walletDocRef);
      if (!existingWallet.exists()) {
        await setDoc(walletDocRef, {
          uid: u.uid,
          coinBalance: 0,
          bonusCoins: 0,
          promoCoins: 0,
          totalEarned: 0,
          lastDailyRewardAt: '',
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `wallets/${u.uid}`);
    }
  }, []);

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      if (u) {
        try {
          await ensureUserProvisioned(u);
        } catch (err) {
          console.error(err);
        }
      } else {
        setUserProfile(null);
        setWallet(null);
        setTransactions([]);
        setMatches([]);
        setSupportTickets([]);
        setPaymentRequests([]);
        setHasAdminDoc(null);
      }
      setAuthReady(true);
    });
    return () => unsub();
  }, [ensureUserProvisioned]);

  // Seed initial game configs & tournaments if bootstrapped admin is signed in and collections are empty
  useEffect(() => {
    if (!authReady || !user || !isBootstrappedSuperAdmin) return;
    const seedCatalog = async () => {
      for (const cfg of DEFAULT_GAME_CONFIGS) {
        const ref = doc(db, 'gameConfigs', cfg.id);
        const snap = await getDoc(ref);
        if (!snap.exists()) {
          await setDoc(ref, {
            id: cfg.id,
            name: cfg.name,
            category: cfg.category,
            enabled: cfg.enabled,
            entryFee: cfg.entryFee,
            rewardMultiplier: cfg.rewardMultiplier,
            minPlayers: cfg.minPlayers,
            maxPlayers: cfg.maxPlayers,
            description: cfg.description,
            updatedAt: serverTimestamp(),
          });
        }
      }
      for (const tour of DEFAULT_TOURNAMENTS) {
        const ref = doc(db, 'tournaments', tour.id);
        const snap = await getDoc(ref);
        if (!snap.exists()) {
          await setDoc(ref, {
            ...tour,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }
    };
    void seedCatalog();
  }, [authReady, user, isBootstrappedSuperAdmin]);

  // Firestore real-time listeners when authenticated
  useEffect(() => {
    if (!authReady || !user) return;

    const unsubs: Array<() => void> = [];

    unsubs.push(
      onSnapshot(
        doc(db, 'users', user.uid),
        (snap) => {
          if (snap.exists()) setUserProfile(snap.data() as UserPrivate);
        },
        (err) => handleFirestoreError(err, OperationType.GET, `users/${user.uid}`)
      )
    );

    unsubs.push(
      onSnapshot(
        doc(db, 'admins', user.uid),
        (snap) => {
          setHasAdminDoc(snap.exists() ? ((snap.data().role as AdminRole) || 'moderator') : null);
        },
        () => {
          setHasAdminDoc(null);
        }
      )
    );

    unsubs.push(
      onSnapshot(
        doc(db, 'wallets', user.uid),
        (snap) => {
          if (snap.exists()) setWallet(snap.data() as VirtualWallet);
        },
        (err) => handleFirestoreError(err, OperationType.GET, `wallets/${user.uid}`)
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'coinTransactions'), where('userId', '==', user.uid), orderBy('createdAt', 'desc'), limit(40)),
        (snap) => {
          setTransactions(snap.docs.map((d) => d.data() as CoinTransaction));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'coinTransactions')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'matches'), where('playerUids', 'array-contains', user.uid), orderBy('createdAt', 'desc'), limit(25)),
        (snap) => {
          setMatches(snap.docs.map((d) => d.data() as MatchRecord));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'matches')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'gameConfigs'), where('enabled', 'in', [true, false])),
        (snap) => {
          if (!snap.empty) {
            const byId = new Map(snap.docs.map((d) => [d.id, d.data() as GameConfig]));
            setGameConfigs(
              DEFAULT_GAME_CONFIGS.map((def) => ({
                ...def,
                ...(byId.get(def.id) || {}),
                supportsMultiplayer: def.supportsMultiplayer,
                minPlayers: def.minPlayers,
                maxPlayers: def.maxPlayers,
              }))
            );
          }
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'gameConfigs')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'tournaments'), where('status', 'in', ['open', 'active', 'completed', 'cancelled'])),
        (snap) => {
          if (!snap.empty) {
            const activeIds = new Set(DEFAULT_GAME_CONFIGS.map((g) => g.id));
            const filtered = snap.docs
              .map((d) => d.data() as Tournament)
              .filter((t) => activeIds.has(t.gameId));
            setTournaments(
              filtered.length > 0
                ? filtered
                : DEFAULT_TOURNAMENTS.map((t) => ({ ...t, createdAt: '', updatedAt: '' }))
            );
          }
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'tournaments')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'notifications'), where('targetUid', 'in', ['ALL', user.uid]), orderBy('createdAt', 'desc'), limit(20)),
        (snap) => {
          setNotifications(snap.docs.map((d) => d.data() as NotificationItem));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'notifications')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'supportTickets'), where('userId', '==', user.uid), orderBy('createdAt', 'desc'), limit(25)),
        (snap) => {
          setSupportTickets(snap.docs.map((d) => d.data() as SupportTicket));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'supportTickets')
      )
    );

    unsubs.push(
      onSnapshot(
        doc(db, 'platformSettings', 'upiConfig'),
        (snap) => {
          if (snap.exists()) {
            setUpiSettings(snap.data() as UpiPaymentSettings);
          }
        },
        (err) => handleFirestoreError(err, OperationType.GET, 'platformSettings/upiConfig')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'paymentRequests'), where('userId', '==', user.uid), orderBy('createdAt', 'desc'), limit(30)),
        (snap) => {
          setPaymentRequests(snap.docs.map((d) => d.data() as PaymentRequest));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'paymentRequests')
      )
    );

    void fetch('/api/wallet/upi-settings', { cache: 'no-store' })
      .then((r) => (r.ok && isJsonResponse(r) ? r.json() : null))
      .then((d: { settings?: UpiPaymentSettings } | null) => {
        if (d?.settings?.upiId) {
          setUpiSettings((prev) => (prev && prev.upiId ? prev : d.settings!));
        }
      })
      .catch(() => {});

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [authReady, user]);

  // Admin-only listener for global player rank standings
  useEffect(() => {
    if (!authReady || !user || !isAdmin) {
      setLeaderboard([]);
      return;
    }
    const unsub = onSnapshot(
      query(collection(db, 'publicProfiles'), where('gamesPlayed', '>=', 0), orderBy('gamesPlayed', 'desc'), limit(50)),
      (snap) => {
        const rows = snap.docs.map((d) => d.data() as PublicProfile);
        rows.sort((a, b) => b.rankPoints - a.rankPoints);
        setLeaderboard(rows);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'publicProfiles')
    );
    return () => unsub();
  }, [authReady, user, isAdmin]);

  // Shared Firestore pool synchronization on static deployments (Vercel / Netlify)
  useEffect(() => {
    if (!authReady || !user || backendAvailable !== false) return;

    const anchorSlot = Math.max(0, poolWindowEpoch * 12 - 12);
    const poolQuery = query(
      collection(db, 'livePoolBets'),
      where('slot', '>=', anchorSlot),
      orderBy('slot', 'desc'),
      limit(100)
    );

    const unsub = onSnapshot(
      poolQuery,
      (snap) => {
        const bets: ExternalLivePoolBet[] = snap.docs
          .map((d) => {
            const data = d.data() as Record<string, unknown>;
            const gameId = data.gameId;
            if (gameId !== 'colour_game' && gameId !== 'number_game' && gameId !== 'andar_bahar') {
              return null;
            }
            return {
              id: String(data.id || d.id),
              roundId: String(data.roundId || ''),
              gameId,
              slot: Number(data.slot || 0),
              userId: String(data.userId || ''),
              pick: String(data.pick || ''),
              stake: Number(data.stake || 0),
            };
          })
          .filter((b): b is ExternalLivePoolBet => b !== null);

        if (!standaloneManagerRef.current) {
          standaloneManagerRef.current = new StandaloneRoundManager(Date.now());
        }
        const synced = standaloneManagerRef.current.syncFirestorePoolBets(bets);
        setColourRound(synced.colourRound);
        setNumberRound(synced.numberRound);
        setAndarBaharRound(synced.andarBaharRound);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'livePoolBets')
    );

    return () => unsub();
  }, [authReady, user, backendAvailable, poolWindowEpoch]);

  // Apply signed server receipt to Firestore wallet & ledger
  const applyServerReceipt = useCallback(
    async (
      receipt: SignedReceipt,
      mode: 'multiplayer' | 'practice' | 'tournament' = 'practice',
      roomCode = 'SOLO'
    ) => {
      if (!auth.currentUser || receipt.uid !== auth.currentUser.uid) return;
      const uid = auth.currentUser.uid;
      const currWallet = walletRef.current;
      if (!currWallet) return;

      const nextBalance = Math.max(0, currWallet.coinBalance + receipt.netCoins);
      const nextEarned = currWallet.totalEarned + Math.max(0, receipt.netCoins);

      try {
        await updateDoc(doc(db, 'wallets', uid), {
          coinBalance: nextBalance,
          totalEarned: nextEarned,
          lastDailyRewardAt: currWallet.lastDailyRewardAt || '',
          updatedAt: serverTimestamp(),
        });

        const isRefundOnly = receipt.action === 'room_refund';

        if (receipt.netCoins > 0) {
          const txId = makeId('tx');
          const txType: CoinTransactionType =
            mode === 'tournament' ? 'tournament_win' : 'game_win';
          await setDoc(doc(db, 'coinTransactions', txId), {
            id: txId,
            userId: uid,
            type: txType,
            bucket: 'main',
            amount: receipt.netCoins,
            balanceAfter: nextBalance,
            gameId: receipt.gameId,
            referenceId: receipt.receiptId,
            note: receipt.summary.slice(0, 240),
            createdAt: serverTimestamp(),
          });
          if (!isRefundOnly) {
            soundFx.playWin();
          } else {
            soundFx.playCoin();
          }
        } else if (receipt.gameId !== 'wallet' && !isRefundOnly) {
          soundFx.playLose();
        }

        if (receipt.gameId !== 'wallet' && !isRefundOnly) {
          const pubSnap = await getDoc(doc(db, 'publicProfiles', uid));
          if (pubSnap.exists()) {
            const pub = pubSnap.data() as PublicProfile;
            await updateDoc(doc(db, 'publicProfiles', uid), {
              rankPoints: pub.rankPoints + receipt.rankPointsDelta,
              wins: pub.wins + (receipt.won ? 1 : 0),
              gamesPlayed: pub.gamesPlayed + 1,
              updatedAt: serverTimestamp(),
            });
          }

          const matchId = makeId('match');
          await setDoc(doc(db, 'matches', matchId), {
            id: matchId,
            gameId: receipt.gameId as GameId,
            mode,
            roomCode,
            hostUid: uid,
            playerUids: [uid],
            status: 'completed',
            winnerUid: receipt.won ? uid : 'opponent',
            entryFee: 0,
            potCoins: Math.max(0, receipt.netCoins),
            summary: receipt.summary.slice(0, 280),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        setLastReceipt(receipt);
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `wallets/${uid}`);
      }
    },
    []
  );

  const deductEntryCoins = useCallback(
    async (amount: number, gameId: GameId, type: CoinTransactionType, note: string): Promise<boolean> => {
      if (!auth.currentUser) {
        showToast('Sign in with Mobile OTP, Email, or Google to use virtual coins.', 'error');
        return false;
      }
      if (amount <= 0) return true;
      const uid = auth.currentUser.uid;
      const curr = walletRef.current;
      if (!curr || curr.coinBalance < amount) {
        showToast('Insufficient virtual coins. Try Free Practice mode.', 'error');
        return false;
      }
      const nextBalance = curr.coinBalance - amount;
      try {
        await updateDoc(doc(db, 'wallets', uid), {
          coinBalance: nextBalance,
          updatedAt: serverTimestamp(),
        });
        const txId = makeId('tx');
        await setDoc(doc(db, 'coinTransactions', txId), {
          id: txId,
          userId: uid,
          type,
          bucket: 'main',
          amount: -amount,
          balanceAfter: nextBalance,
          gameId,
          referenceId: makeId('entry'),
          note: note.slice(0, 240),
          createdAt: serverTimestamp(),
        });
        soundFx.playCoin();
        return true;
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `wallets/${uid}`);
      }
    },
    [showToast]
  );

  const submitSupportTicket = useCallback(
    async (input: {
      category: SupportTicketCategory;
      priority: SupportTicketPriority;
      subject: string;
      message: string;
    }) => {
      const current = auth.currentUser;
      if (!current) {
        showToast('Sign in to submit a tracked support ticket.', 'error');
        return;
      }
      const subject = input.subject.trim().slice(0, 120);
      const message = input.message.trim().slice(0, 1000);
      if (subject.length < 3 || message.length < 5) {
        throw new Error('Please enter a valid subject (3+ chars) and description (5+ chars).');
      }

      const id = makeId('tkt');
      const displayName = (current.displayName || current.phoneNumber || current.email?.split('@')[0] || 'Player').slice(0, 64);
      const userEmail = (current.email || `${current.uid}@dhoom.app`).slice(0, 254);

      try {
        await setDoc(doc(db, 'supportTickets', id), {
          id,
          userId: current.uid,
          displayName,
          userEmail,
          category: input.category,
          priority: input.priority,
          subject,
          message,
          status: 'open',
          adminReply: '',
          repliedBy: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `supportTickets/${id}`);
      }

      // Mirror to server engine so both Password Admin & Google Admin see it live
      try {
        await apiFetch('/api/support/tickets', {
          method: 'POST',
          body: JSON.stringify({
            id,
            displayName,
            category: input.category,
            priority: input.priority,
            subject,
            message,
          }),
        });
      } catch {
        // Firestore persistence already succeeded
      }

      showToast('Support ticket submitted! Track replies right here.', 'success');
    },
    [apiFetch, showToast]
  );

  const markTicketResolved = useCallback(
    async (ticketId: string) => {
      if (!auth.currentUser) return;
      try {
        await updateDoc(doc(db, 'supportTickets', ticketId), {
          status: 'resolved',
          updatedAt: serverTimestamp(),
        });
        setSupportTickets((prev) =>
          prev.map((t) => (t.id === ticketId ? { ...t, status: 'resolved' } : t))
        );
        showToast('Ticket marked as resolved.', 'info');
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `supportTickets/${ticketId}`);
      }
    },
    [showToast]
  );

  const submitDepositRequest = useCallback(
    async (input: { amount: number; utrNumber: string; note?: string }) => {
      const current = auth.currentUser;
      if (!current) {
        showToast('Sign in first to submit a deposit.', 'error');
        return;
      }
      if (!upiSettings || !upiSettings.upiId) {
        throw new Error('Admin has not configured an official UPI ID yet.');
      }
      if (!upiSettings.enabled) {
        throw new Error('Deposits are temporarily paused by Admin.');
      }
      const amount = Math.round(Number(input.amount));
      const minDep = Math.max(10, upiSettings.minDeposit || 100);
      if (!Number.isFinite(amount) || amount < minDep || amount > 1000000) {
        throw new Error(`Deposit amount must be between ${minDep} and 1,000,000.`);
      }
      const utrNumber = input.utrNumber.trim().replace(/\s+/g, '').slice(0, 64);
      if (utrNumber.length < 6 || !/^[a-zA-Z0-9-]+$/.test(utrNumber)) {
        throw new Error('Enter a valid 6+ character UTR / UPI Transaction Reference ID.');
      }
      const note = (input.note || '').trim().slice(0, 240);
      const id = makeId('dep');
      const userDisplayName = (current.displayName || current.phoneNumber || current.email?.split('@')[0] || 'Player').slice(0, 64);
      const userEmail = (current.email || `${current.uid}@dhoom.app`).slice(0, 254);

      try {
        await setDoc(doc(db, 'paymentRequests', id), {
          id,
          userId: current.uid,
          userDisplayName,
          userEmail,
          type: 'deposit',
          amount,
          upiId: upiSettings.upiId,
          utrNumber,
          note,
          status: 'pending',
          adminNote: '',
          processedBy: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `paymentRequests/${id}`);
      }

      try {
        await apiFetch('/api/wallet/requests', {
          method: 'POST',
          body: JSON.stringify({
            id,
            type: 'deposit',
            amount,
            upiId: upiSettings.upiId,
            utrNumber,
            note,
            displayName: userDisplayName,
          }),
        });
      } catch {
        // Firestore persistence already succeeded
      }

      soundFx.playClick();
      showToast('Deposit request submitted! Admin will verify UTR and credit coins.', 'success');
    },
    [upiSettings, apiFetch, showToast]
  );

  const submitWithdrawalRequest = useCallback(
    async (input: { amount: number; userUpiId: string; note?: string }) => {
      const current = auth.currentUser;
      if (!current) {
        showToast('Sign in first to request a withdrawal.', 'error');
        return;
      }
      if (upiSettings && !upiSettings.enabled) {
        throw new Error('Withdrawals are temporarily paused by Admin.');
      }
      const amount = Math.round(Number(input.amount));
      const minWd = Math.max(10, upiSettings?.minWithdrawal || 200);
      if (!Number.isFinite(amount) || amount < minWd || amount > 1000000) {
        throw new Error(`Withdrawal amount must be between ${minWd} and 1,000,000.`);
      }
      const cleanUpi = input.userUpiId.trim().slice(0, 100);
      if (!/^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9.-]{2,32}$/.test(cleanUpi)) {
        throw new Error('Enter a valid UPI ID (example: yourname@okicici or 9876543210@ybl).');
      }
      const currWallet = walletRef.current;
      if (!currWallet || currWallet.coinBalance < amount) {
        throw new Error('Insufficient wallet balance for this withdrawal amount.');
      }

      const id = makeId('wd');
      const txId = makeId('tx');
      const nextBalance = currWallet.coinBalance - amount;
      const note = (input.note || '').trim().slice(0, 240);
      const userDisplayName = (current.displayName || current.phoneNumber || current.email?.split('@')[0] || 'Player').slice(0, 64);
      const userEmail = (current.email || `${current.uid}@dhoom.app`).slice(0, 254);

      try {
        await updateDoc(doc(db, 'wallets', current.uid), {
          coinBalance: nextBalance,
          updatedAt: serverTimestamp(),
        });
        await setDoc(doc(db, 'coinTransactions', txId), {
          id: txId,
          userId: current.uid,
          type: 'withdrawal_hold',
          bucket: 'main',
          amount: -amount,
          balanceAfter: nextBalance,
          gameId: 'upi_withdrawal',
          referenceId: id,
          note: `Withdrawal requested to ${cleanUpi}`,
          createdAt: serverTimestamp(),
        });
        await setDoc(doc(db, 'paymentRequests', id), {
          id,
          userId: current.uid,
          userDisplayName,
          userEmail,
          type: 'withdrawal',
          amount,
          upiId: cleanUpi,
          utrNumber: '',
          note,
          status: 'pending',
          adminNote: '',
          processedBy: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `paymentRequests/${id}`);
      }

      try {
        await apiFetch('/api/wallet/requests', {
          method: 'POST',
          body: JSON.stringify({
            id,
            type: 'withdrawal',
            amount,
            upiId: cleanUpi,
            utrNumber: '',
            note,
            displayName: userDisplayName,
          }),
        });
      } catch {
        // Firestore persistence already succeeded
      }

      soundFx.playCoin();
      showToast(`Withdrawal request for ${amount} submitted! Admin will pay ${cleanUpi}.`, 'success');
    },
    [upiSettings, apiFetch, showToast]
  );

  // WebSocket Connection with Reconnection, Ping Keepalive, Token Auth & Room Rejoin
  useEffect(() => {
    let closedByUnmount = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let pingTimer: ReturnType<typeof setInterval> | null = null;
    let attempt = 0;

    const connect = () => {
      if (closedByUnmount) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = ws;
      wsAuthedRef.current = false;

      ws.onopen = async () => {
        attempt = 0;
        setWsConnected(true);
        setBackendAvailable(true);
        if (pingTimer) clearInterval(pingTimer);
        pingTimer = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ping' }));
          }
        }, 22_000);

        if (auth.currentUser) {
          try {
            const token = await auth.currentUser.getIdToken();
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(
                JSON.stringify({
                  type: 'auth',
                  payload: {
                    token,
                    roomCode: activeRoomRef.current?.roomCode || '',
                    displayName:
                      auth.currentUser.displayName ||
                      auth.currentUser.phoneNumber ||
                      auth.currentUser.email?.split('@')[0] ||
                      'Player',
                  },
                })
              );
            }
          } catch {
            // Token refresh error will retry on next user/reconnect
          }
        }
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data) as {
            type: string;
            payload: Record<string, unknown> | null;
            receipt?: SignedReceipt;
            receipts?: SignedReceipt[];
          };
          if (msg.type === 'pong') {
            return;
          } else if (msg.type === 'auth:ok') {
            wsAuthedRef.current = true;
            const currentRoomCode = activeRoomRef.current?.roomCode;
            if (currentRoomCode && ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: 'room:rejoin', payload: { roomCode: currentRoomCode } }));
            }
          } else if (msg.type === 'rounds:tick' && msg.payload) {
            setBackendAvailable(true);
            setColourRound(msg.payload.colourRound as PredictionRoundState);
            setNumberRound(msg.payload.numberRound as PredictionRoundState);
            if (msg.payload.andarBaharRound) {
              setAndarBaharRound(msg.payload.andarBaharRound as AndarBaharRoundState);
            }
          } else if (msg.type === 'round:settled' && msg.payload) {
            const settlements = (msg.payload.settlements as Array<{ uid: string; receipt: SignedReceipt }>) || [];
            const settledGameId = String(msg.payload.gameId || '');
            const tag = settledGameId === 'andar_bahar' ? 'ANDAR_BAHAR' : 'ROUND';
            const myUid = auth.currentUser?.uid;
            if (myUid) {
              for (const s of settlements) {
                if (s.uid === myUid) {
                  void applyServerReceipt(s.receipt, 'practice', tag);
                }
              }
            }
          } else if (msg.type === 'cricket:update' && msg.payload) {
            setCricketLive(msg.payload.match as CricketLiveMatchState);
            const winners = (msg.payload.pollWinners as Array<{ uid: string; receipt: SignedReceipt }>) || [];
            const myUid = auth.currentUser?.uid;
            if (myUid) {
              for (const w of winners) {
                if (w.uid === myUid) {
                  void applyServerReceipt(w.receipt, 'practice', 'CRICKET_LIVE');
                }
              }
            }
          } else if (msg.type === 'room:state') {
            setActiveRoom((msg.payload as unknown as MultiplayerRoomState) || null);
            const roomTag = String((msg.payload as { roomCode?: string } | null)?.roomCode || 'ROOM');
            const myUid = auth.currentUser?.uid;
            if (myUid && msg.receipt && msg.receipt.uid === myUid) {
              void applyServerReceipt(msg.receipt, 'multiplayer', roomTag);
            }
            if (myUid && Array.isArray(msg.receipts)) {
              for (const r of msg.receipts) {
                if (r.uid === myUid) {
                  void applyServerReceipt(r, 'multiplayer', roomTag);
                }
              }
            }
          } else if (msg.type === 'games:config_update' && msg.payload) {
            const updatedGames = (msg.payload.games as GameConfig[]) || [];
            if (updatedGames.length > 0) setGameConfigs(updatedGames);
          } else if (msg.type === 'notification:new' && msg.payload) {
            const notif = msg.payload as unknown as NotificationItem;
            setNotifications((prev) => [notif, ...prev.filter((n) => n.id !== notif.id)].slice(0, 20));
          } else if (msg.type === 'support:update' && msg.payload) {
            const updated = msg.payload as unknown as SupportTicket;
            setSupportTickets((prev) => {
              const idx = prev.findIndex((t) => t.id === updated.id);
              if (idx === -1) return [updated, ...prev];
              const next = [...prev];
              next[idx] = { ...next[idx], ...updated };
              return next;
            });
          } else if (msg.type === 'wallet:upi_settings' && msg.payload) {
            setUpiSettings(msg.payload as unknown as UpiPaymentSettings);
          } else if (msg.type === 'error' && msg.payload) {
            showToast(String(msg.payload.message || 'Server error'), 'error');
          }
        } catch {
          // ignore malformed frames
        }
      };

      ws.onclose = () => {
        wsAuthedRef.current = false;
        setWsConnected(false);
        if (pingTimer) {
          clearInterval(pingTimer);
          pingTimer = null;
        }
        if (!closedByUnmount) {
          attempt += 1;
          const delay = Math.min(10_000, 2000 * attempt);
          reconnectTimer = setTimeout(connect, delay);
        }
      };
    };

    connect();
    return () => {
      closedByUnmount = true;
      if (pingTimer) clearInterval(pingTimer);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, [applyServerReceipt, showToast]);

  // Real-time Firestore room subscription when running on static hosts (Netlify / Vercel / Android)
  useEffect(() => {
    const code = activeRoom?.roomCode;
    if (!code || roomTransport !== 'firestore' || !authReady || !user) return;
    const unsub = subscribeFirestoreArenaRoom(
      code,
      ({ room: nextRoom, cancelled }) => {
        const myUid = auth.currentUser?.uid;
        if (cancelled) {
          if (myUid && nextRoom.entryFee > 0 && nextRoom.players.some((p) => p.uid === myUid)) {
            if (markCloudRoomSettled(`refund:${nextRoom.roomCode}:${myUid}`)) {
              void applyServerReceipt(
                {
                  receiptId: `rcpt_cref_${nextRoom.roomCode}_${Date.now()}`,
                  uid: myUid,
                  action: 'room_refund',
                  gameId: nextRoom.gameId,
                  netCoins: nextRoom.entryFee,
                  rankPointsDelta: 0,
                  won: false,
                  summary: `Refund for cancelled ${nextRoom.gameId} room ${nextRoom.roomCode}`,
                  issuedAt: Date.now(),
                  signature: 'firestore_arena_refund',
                },
                'multiplayer',
                nextRoom.roomCode
              );
            }
          }
          setActiveRoom(null);
          setRoomTransport('server');
          showToast(`Room ${nextRoom.roomCode} was cancelled.`, 'info');
          return;
        }

        setActiveRoom((prev) =>
          !prev || prev.roomCode !== nextRoom.roomCode || nextRoom.updatedAt >= prev.updatedAt ? nextRoom : prev
        );

        if (nextRoom.status === 'completed' && myUid) {
          const payoutCoins =
            nextRoom.winnerUid === myUid && nextRoom.potCoins > 0
              ? Math.max(nextRoom.entryFee, Math.round(nextRoom.potCoins * 0.9))
              : 0;
          const isTieWithFee = !nextRoom.winnerUid && nextRoom.entryFee > 0;
          if (payoutCoins > 0 || isTieWithFee) {
            if (markCloudRoomSettled(`win:${nextRoom.roomCode}:${myUid}`)) {
              void applyServerReceipt(
                {
                  receiptId: `rcpt_cwin_${nextRoom.roomCode}_${Date.now()}`,
                  uid: myUid,
                  action: payoutCoins > 0 ? 'cloud_room_win' : 'room_refund',
                  gameId: nextRoom.gameId,
                  netCoins: payoutCoins > 0 ? payoutCoins : nextRoom.entryFee,
                  rankPointsDelta: payoutCoins > 0 ? 30 : 5,
                  won: payoutCoins > 0,
                  summary:
                    payoutCoins > 0
                      ? `Won ${nextRoom.gameId.toUpperCase()} online room ${nextRoom.roomCode}`
                      : `Draw refund for ${nextRoom.gameId.toUpperCase()} room ${nextRoom.roomCode}`,
                  issuedAt: Date.now(),
                  signature: 'firestore_arena_settle',
                },
                'multiplayer',
                nextRoom.roomCode
              );
            }
          }
        }
      },
      (err) => {
        console.warn('Firestore room sync error:', err);
      }
    );
    return () => unsub();
  }, [activeRoom?.roomCode, roomTransport, authReady, user, applyServerReceipt, markCloudRoomSettled, showToast]);

  // HTTP state sync fallback for active server-hosted multiplayer rooms while WS is reconnecting
  useEffect(() => {
    const code = activeRoom?.roomCode;
    if (!code || wsConnected || roomTransport === 'firestore' || backendAvailable === false) return;
    let cancelled = false;
    const pollRoom = async () => {
      try {
        const resp = await fetch(`/api/rooms/${encodeURIComponent(code)}/state`, { cache: 'no-store' });
        if (!resp.ok || !isJsonResponse(resp) || cancelled) return;
        const data = (await resp.json()) as { room?: MultiplayerRoomState };
        if (data.room && !cancelled) {
          setActiveRoom((prev) =>
            !prev || data.room!.updatedAt >= prev.updatedAt ? data.room! : prev
          );
        }
      } catch {
        // ignore transient polling error
      }
    };
    const timer = setInterval(() => {
      void pollRoom();
    }, 1800);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [activeRoom?.roomCode, wsConnected, roomTransport, backendAvailable]);

  // HTTP /api/rounds/current Polling + Vercel/Netlify Standalone 40s Engine Fallback
  useEffect(() => {
    if (wsConnected) return;

    let cancelled = false;
    let pollTimer: ReturnType<typeof setInterval> | null = null;
    let standaloneTimer: ReturnType<typeof setInterval> | null = null;

    const runStandaloneTick = () => {
      if (cancelled) return;
      if (!standaloneManagerRef.current) {
        standaloneManagerRef.current = new StandaloneRoundManager(Date.now());
      }
      const snap = standaloneManagerRef.current.tick(Date.now());
      const nextEpoch = Math.floor(standaloneManagerRef.current.getActiveSlot() / 12);
      setPoolWindowEpoch((prev) => (prev === nextEpoch ? prev : nextEpoch));
      setColourRound(snap.colourRound);
      setNumberRound(snap.numberRound);
      setAndarBaharRound(snap.andarBaharRound);
      setCricketLive(snap.cricketLive);

      const myUid = auth.currentUser?.uid;
      if (myUid && snap.settlements.length > 0) {
        for (const receipt of snap.settlements) {
          if (receipt.uid === myUid) {
            const tag = receipt.gameId === 'andar_bahar' ? 'ANDAR_BAHAR' : 'ROUND';
            void applyServerReceipt(receipt, 'practice', tag);
          }
        }
      }
    };

    const startStandaloneLoop = () => {
      if (standaloneTimer || cancelled) return;
      setBackendAvailable(false);
      runStandaloneTick();
      standaloneTimer = setInterval(runStandaloneTick, 1000);
    };

    let consecutiveFailures = 0;

    const fetchRoundsOnce = async (): Promise<'ok' | 'static' | 'transient_error'> => {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 2200);
      try {
        const resp = await fetch('/api/rounds/current', {
          cache: 'no-store',
          signal: controller.signal,
        });
        clearTimeout(timeoutId);
        if (resp.status === 404 || !isJsonResponse(resp)) return 'static';
        if (!resp.ok) return 'transient_error';
        const data = (await resp.json()) as {
          colourRound?: PredictionRoundState;
          numberRound?: PredictionRoundState;
          andarBaharRound?: AndarBaharRoundState;
        };
        if (!data.colourRound || !data.numberRound || cancelled) return 'transient_error';
        consecutiveFailures = 0;
        setBackendAvailable(true);
        setColourRound(data.colourRound);
        setNumberRound(data.numberRound);
        if (data.andarBaharRound) setAndarBaharRound(data.andarBaharRound);
        return 'ok';
      } catch {
        clearTimeout(timeoutId);
        return 'transient_error';
      }
    };

    const initFallback = async () => {
      if (backendAvailableRef.current === false) {
        startStandaloneLoop();
        return;
      }

      const status = await fetchRoundsOnce();
      if (cancelled) return;

      if (status === 'ok') {
        void fetch('/api/cricket/live', { cache: 'no-store' })
          .then((r) => (r.ok && isJsonResponse(r) ? r.json() : null))
          .then((d: { match?: CricketLiveMatchState } | null) => {
            if (d?.match && !cancelled) setCricketLive(d.match);
          })
          .catch(() => {});

        pollTimer = setInterval(() => {
          void fetchRoundsOnce().then((res) => {
            if (cancelled) return;
            if (res === 'static') {
              if (pollTimer) {
                clearInterval(pollTimer);
                pollTimer = null;
              }
              startStandaloneLoop();
            } else if (res === 'transient_error') {
              consecutiveFailures += 1;
              if (consecutiveFailures >= 3) {
                if (pollTimer) {
                  clearInterval(pollTimer);
                  pollTimer = null;
                }
                startStandaloneLoop();
              }
            }
          });
        }, 1000);
      } else {
        startStandaloneLoop();
      }
    };

    void initFallback();

    return () => {
      cancelled = true;
      if (pollTimer) clearInterval(pollTimer);
      if (standaloneTimer) clearInterval(standaloneTimer);
    };
  }, [wsConnected, applyServerReceipt]);

  const placePredictionBet = useCallback(
    async (
      gameId: 'colour_game' | 'number_game',
      pick: string,
      stake: number
    ): Promise<{ ok: boolean; roundId?: string; seedHash?: string; pick?: string }> => {
      if (backendAvailableRef.current === true) {
        return apiFetch<{ ok: boolean; roundId?: string; seedHash?: string; pick?: string }>('/api/rounds/bet', {
          method: 'POST',
          body: JSON.stringify({ gameId, pick, stake }),
        });
      }
      if (!standaloneManagerRef.current) {
        standaloneManagerRef.current = new StandaloneRoundManager(Date.now());
      }
      const betId = makeId('bet');
      const uid = auth.currentUser?.uid || 'guest';
      const res = standaloneManagerRef.current.placePredictionBet(uid, gameId, pick, stake, betId);
      if (!res.ok) {
        throw new Error(res.error || 'Unable to lock prediction.');
      }
      if (gameId === 'colour_game') {
        setColourRound({ ...standaloneManagerRef.current.colourRound });
      } else {
        setNumberRound({ ...standaloneManagerRef.current.numberRound });
      }

      if (auth.currentUser && res.roundId && typeof res.slot === 'number' && res.pick) {
        try {
          await setDoc(doc(db, 'livePoolBets', betId), {
            id: betId,
            roundId: res.roundId,
            gameId,
            slot: res.slot,
            userId: auth.currentUser.uid,
            pick: res.pick,
            stake,
            createdAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.WRITE, `livePoolBets/${betId}`);
        }
      }
      return res;
    },
    [apiFetch]
  );

  const placeAndarBaharPoolBet = useCallback(
    async (pick: 'andar' | 'bahar', stake: number): Promise<{ ok: boolean; roundId?: string }> => {
      if (backendAvailableRef.current === true) {
        return apiFetch<{ ok: boolean; roundId?: string }>('/api/andar-bahar/bet', {
          method: 'POST',
          body: JSON.stringify({ pick, stake }),
        });
      }
      if (!standaloneManagerRef.current) {
        standaloneManagerRef.current = new StandaloneRoundManager(Date.now());
      }
      const betId = makeId('bet');
      const uid = auth.currentUser?.uid || 'guest';
      const res = standaloneManagerRef.current.placeAndarBaharBet(uid, pick, stake, betId);
      if (!res.ok) {
        throw new Error(res.error || 'Unable to lock Andar Bahar bet.');
      }
      setAndarBaharRound({ ...standaloneManagerRef.current.andarBaharRound });

      if (auth.currentUser && res.roundId && typeof res.slot === 'number') {
        try {
          await setDoc(doc(db, 'livePoolBets', betId), {
            id: betId,
            roundId: res.roundId,
            gameId: 'andar_bahar',
            slot: res.slot,
            userId: auth.currentUser.uid,
            pick,
            stake,
            createdAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.WRITE, `livePoolBets/${betId}`);
        }
      }
      return res;
    },
    [apiFetch]
  );

  // Re-authenticate active WebSocket when user logs in
  useEffect(() => {
    if (!user || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    void user.getIdToken().then((token) => {
      wsRef.current?.send(
        JSON.stringify({
          type: 'auth',
          payload: {
            token,
            roomCode: activeRoomRef.current?.roomCode || '',
            displayName: user.displayName || user.phoneNumber || user.email?.split('@')[0] || 'Player',
          },
        })
      );
    });
  }, [user]);

  const sendWs = useCallback(
    (type: string, payload: Record<string, unknown> = {}) => {
      // If active room lives in Firestore (Netlify/Vercel/Android cloud mode), route actions directly to Firestore
      if (
        type !== 'room:matchmake' &&
        roomTransportRef.current === 'firestore' &&
        auth.currentUser
      ) {
        const targetCode = String(payload.roomCode || activeRoomRef.current?.roomCode || '').trim().toUpperCase();
        if (!targetCode) {
          showToast('Create or join a room code first.', 'error');
          return;
        }
        void applyFirestoreArenaAction({
          roomCode: targetCode,
          uid: auth.currentUser.uid,
          type,
          payload,
        })
          .then((nextRoom) => {
            setActiveRoom(nextRoom);
          })
          .catch((err) => {
            showToast(err instanceof Error ? err.message : 'Unable to apply move.', 'error');
          });
        return;
      }

      if (type === 'room:matchmake') {
        const reqGameId = String(payload.gameId || '') as GameId;
        const useCloudDirectly =
          isArenaFirestoreGame(reqGameId) &&
          backendAvailableRef.current === false &&
          Boolean(auth.currentUser);
        const displayName =
          auth.currentUser?.displayName ||
          auth.currentUser?.phoneNumber ||
          auth.currentUser?.email?.split('@')[0] ||
          'Player';

        const runCloudMatchmake = () => {
          if (!auth.currentUser || !isArenaFirestoreGame(reqGameId)) {
            showToast('Sign in to play online.', 'error');
            return;
          }
          void findOrCreateFirestoreArenaRoom({
            gameId: reqGameId,
            uid: auth.currentUser.uid,
            displayName,
            maxPlayers: typeof payload.maxPlayers === 'number' ? payload.maxPlayers : 2,
            entryFee: typeof payload.entryFee === 'number' ? payload.entryFee : 0,
          })
            .then(({ room, created, rejoined }) => {
              setRoomTransport('firestore');
              setActiveRoom(room);
              showToast(
                rejoined
                  ? `Reconnected to room ${room.roomCode}!`
                  : created
                    ? `Open room ${room.roomCode} created! Share code or wait for opponent.`
                    : `Matched into room ${room.roomCode}!`,
                'success'
              );
            })
            .catch((err) => {
              showToast(err instanceof Error ? err.message : 'Unable to find online match.', 'error');
            });
        };

        if (useCloudDirectly) {
          runCloudMatchmake();
          return;
        }
        if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN && wsAuthedRef.current) {
          setRoomTransport('server');
          wsRef.current.send(JSON.stringify({ type, payload }));
          return;
        }
        void apiFetch<{ ok: boolean; room: MultiplayerRoomState }>('/api/rooms/matchmake', {
          method: 'POST',
          body: JSON.stringify({ ...payload, displayName }),
        })
          .then((res) => {
            if (res.room) {
              setRoomTransport('server');
              setActiveRoom(res.room);
            }
          })
          .catch((err) => {
            if (isArenaFirestoreGame(reqGameId) && auth.currentUser) {
              setBackendAvailable(false);
              runCloudMatchmake();
              return;
            }
            showToast(err instanceof Error ? err.message : 'Unable to find match.', 'error');
          });
        return;
      }

      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN && wsAuthedRef.current) {
        wsRef.current.send(JSON.stringify({ type, payload }));
        return;
      }

      const targetCode = String(payload.roomCode || activeRoomRef.current?.roomCode || '').trim().toUpperCase();
      if (!targetCode) {
        showToast('Reconnecting to game server...', 'error');
        return;
      }

      void apiFetch<{
        ok: boolean;
        room?: MultiplayerRoomState;
        receipt?: SignedReceipt;
        receipts?: SignedReceipt[];
      }>(`/api/rooms/${encodeURIComponent(targetCode)}/action`, {
        method: 'POST',
        body: JSON.stringify({ type, payload }),
      })
        .then((res) => {
          if (res.room) setActiveRoom(res.room);
          const myUid = auth.currentUser?.uid;
          if (myUid && res.receipt && res.receipt.uid === myUid) {
            void applyServerReceipt(res.receipt, 'multiplayer', targetCode);
          }
          if (myUid && Array.isArray(res.receipts)) {
            for (const r of res.receipts) {
              if (r.uid === myUid) {
                void applyServerReceipt(r, 'multiplayer', targetCode);
              }
            }
          }
        })
        .catch((err) => {
          if (
            auth.currentUser &&
            activeRoomRef.current &&
            isArenaFirestoreGame(activeRoomRef.current.gameId) &&
            backendAvailableRef.current === false
          ) {
            void applyFirestoreArenaAction({
              roomCode: targetCode,
              uid: auth.currentUser.uid,
              type,
              payload,
            })
              .then((nextRoom) => setActiveRoom(nextRoom))
              .catch((e2) => {
                showToast(e2 instanceof Error ? e2.message : 'Unable to apply move.', 'error');
              });
            return;
          }
          showToast(err instanceof Error ? err.message : 'Action rejected by server.', 'error');
        });
    },
    [apiFetch, applyServerReceipt, showToast]
  );

  const leaveActiveRoom = useCallback(() => {
    const curr = activeRoomRef.current;
    const wasFirestore = roomTransportRef.current === 'firestore';
    if (curr && curr.status === 'waiting') {
      if (wasFirestore && auth.currentUser) {
        void cancelFirestoreArenaRoom({ roomCode: curr.roomCode, uid: auth.currentUser.uid });
      } else if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN && wsAuthedRef.current) {
        wsRef.current.send(JSON.stringify({ type: 'room:leave', payload: { roomCode: curr.roomCode } }));
      } else if (auth.currentUser) {
        void apiFetch<{ ok: boolean; receipt?: SignedReceipt }>(
          `/api/rooms/${encodeURIComponent(curr.roomCode)}/leave`,
          { method: 'POST', body: JSON.stringify({}) }
        )
          .then((res) => {
            if (res.receipt) {
              void applyServerReceipt(res.receipt, 'multiplayer', curr.roomCode);
            }
          })
          .catch(() => {});
      }
    }
    setActiveRoom(null);
    setRoomTransport('server');
  }, [apiFetch, applyServerReceipt]);

  const createMultiplayerRoom = useCallback(
    async ({
      gameId,
      isPrivate,
      maxPlayers = 2,
      isFree = false,
      entryFee,
    }: {
      gameId: GameId;
      isPrivate: boolean;
      maxPlayers?: number;
      isFree?: boolean;
      entryFee?: number;
    }) => {
      const current = auth.currentUser;
      if (!current) {
        showToast('Sign in first to create a multiplayer room.', 'error');
        return;
      }
      const cfg = gameConfigsRef.current.find((g) => g.id === gameId);
      const chosenFee =
        typeof entryFee === 'number' && Number.isFinite(entryFee)
          ? Math.max(0, Math.min(10000, Math.round(entryFee)))
          : cfg?.entryFee ?? 50;
      const effectiveFee = isFree ? 0 : chosenFee;
      if (effectiveFee > 0) {
        const currBal = walletRef.current?.coinBalance ?? 0;
        if (currBal < effectiveFee) {
          showToast('Insufficient virtual coins. Select Free room or top up your wallet.', 'error');
          return;
        }
      }

      const displayName =
        current.displayName || current.phoneNumber || current.email?.split('@')[0] || 'Player';

      const createViaCloud = async () => {
        if (!isArenaFirestoreGame(gameId)) {
          throw new Error('Server API is unavailable on this static host for this game mode.');
        }
        const room = await createFirestoreArenaRoom({
          gameId,
          hostUid: current.uid,
          hostDisplayName: displayName,
          isPrivate,
          maxPlayers,
          entryFee: effectiveFee,
        });
        if (effectiveFee > 0) {
          const ok = await deductEntryCoins(
            effectiveFee,
            gameId,
            'game_entry',
            `${isPrivate ? 'Private' : 'Online'} room ${room.roomCode} (${gameId})`
          );
          if (!ok) {
            void cancelFirestoreArenaRoom({ roomCode: room.roomCode, uid: current.uid });
            return;
          }
        }
        setRoomTransport('firestore');
        setActiveRoom(room);
        showToast(`Room ${room.roomCode} created! Share the code with friends.`, 'success');
      };

      try {
        if (backendAvailableRef.current === false && isArenaFirestoreGame(gameId)) {
          await createViaCloud();
          return;
        }

        const res = await apiFetch<{ ok: boolean; room: MultiplayerRoomState }>('/api/rooms/create', {
          method: 'POST',
          body: JSON.stringify({
            gameId,
            mode: 'multiplayer',
            isPrivate,
            maxPlayers,
            isFree: effectiveFee === 0,
            entryFee: effectiveFee,
            displayName,
          }),
        });
        if (effectiveFee > 0) {
          const ok = await deductEntryCoins(
            effectiveFee,
            gameId,
            'game_entry',
            `${isPrivate ? 'Private' : 'Online'} room ${res.room.roomCode} (${gameId})`
          );
          if (!ok) {
            void apiFetch(`/api/rooms/${encodeURIComponent(res.room.roomCode)}/leave`, {
              method: 'POST',
              body: JSON.stringify({}),
            }).catch(() => {});
            return;
          }
        }
        setRoomTransport('server');
        setActiveRoom(res.room);
        if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN && wsAuthedRef.current) {
          wsRef.current.send(JSON.stringify({ type: 'room:rejoin', payload: { roomCode: res.room.roomCode } }));
        }
        showToast(`Room ${res.room.roomCode} created! Share the code with friends.`, 'success');
      } catch (err) {
        if (isArenaFirestoreGame(gameId)) {
          try {
            setBackendAvailable(false);
            await createViaCloud();
            return;
          } catch (cloudErr) {
            showToast(cloudErr instanceof Error ? cloudErr.message : 'Unable to create cloud room.', 'error');
            return;
          }
        }
        showToast(err instanceof Error ? err.message : 'Unable to create room code.', 'error');
      }
    },
    [apiFetch, deductEntryCoins, showToast]
  );

  const joinMultiplayerRoomByCode = useCallback(
    async (rawCode: string, expectedGameId?: GameId): Promise<boolean> => {
      const current = auth.currentUser;
      if (!current) {
        showToast('Sign in first to join a room.', 'error');
        return false;
      }
      const code = rawCode.trim().toUpperCase();
      if (!/^[A-Z0-9_-]{4,16}$/.test(code)) {
        showToast('Enter a valid 6-character room code.', 'error');
        return false;
      }
      const displayName =
        current.displayName || current.phoneNumber || current.email?.split('@')[0] || 'Player';

      const joinViaCloud = async (): Promise<boolean> => {
        const cloudInfo = await lookupFirestoreArenaRoom(code);
        if (!cloudInfo || cloudInfo.cancelled) {
          showToast('Room code not found. Check code or ask host to create a fresh code.', 'error');
          return false;
        }
        if (expectedGameId && cloudInfo.gameId !== expectedGameId) {
          showToast(`This room code is for ${cloudInfo.gameId}, not ${expectedGameId}.`, 'error');
          return false;
        }
        const alreadyInCloud = cloudInfo.playerUids.includes(current.uid);
        if (!alreadyInCloud && cloudInfo.entryFee > 0) {
          const currBal = walletRef.current?.coinBalance ?? 0;
          if (currBal < cloudInfo.entryFee) {
            showToast(`This room requires ${cloudInfo.entryFee} coins to join.`, 'error');
            return false;
          }
        }
        const joined = await joinFirestoreArenaRoom({
          roomCode: code,
          uid: current.uid,
          displayName,
          expectedGameId: expectedGameId || cloudInfo.gameId,
        });
        if (!joined.rejoined && !alreadyInCloud && cloudInfo.entryFee > 0) {
          const ok = await deductEntryCoins(
            cloudInfo.entryFee,
            cloudInfo.gameId,
            'game_entry',
            `Joined room ${code}`
          );
          if (!ok) {
            void cancelFirestoreArenaRoom({ roomCode: code, uid: current.uid });
            return false;
          }
        }
        setRoomTransport('firestore');
        setActiveRoom(joined.room);
        showToast(
          joined.rejoined ? `Reconnected to room ${joined.room.roomCode}!` : `Joined room ${joined.room.roomCode}!`,
          'success'
        );
        return true;
      };

      try {
        if (backendAvailableRef.current === false && (!expectedGameId || isArenaFirestoreGame(expectedGameId))) {
          return await joinViaCloud();
        }

        const resp = await fetch(`/api/rooms/${encodeURIComponent(code)}`, { cache: 'no-store' });
        if (!resp.ok || !isJsonResponse(resp)) {
          if (!expectedGameId || isArenaFirestoreGame(expectedGameId)) {
            if (!isJsonResponse(resp)) setBackendAvailable(false);
            return await joinViaCloud();
          }
          showToast('Room code not found on server. Check code or ask host to recreate.', 'error');
          return false;
        }
        const info = (await resp.json()) as {
          gameId: GameId;
          entryFee: number;
          status: string;
          playerCount: number;
          maxPlayers: number;
          playerUids?: string[];
        };
        if (expectedGameId && info.gameId !== expectedGameId) {
          showToast(`This room code is for ${info.gameId}, not ${expectedGameId}.`, 'error');
          return false;
        }

        const alreadyInRoom =
          (Array.isArray(info.playerUids) && info.playerUids.includes(current.uid)) ||
          (activeRoomRef.current?.roomCode === code &&
            activeRoomRef.current.players.some((p) => p.uid === current.uid));

        if (!alreadyInRoom && info.entryFee > 0) {
          const currBal = walletRef.current?.coinBalance ?? 0;
          if (currBal < info.entryFee) {
            showToast(`This room requires ${info.entryFee} coins to join.`, 'error');
            return false;
          }
        }

        const joinRes = await apiFetch<{ ok: boolean; room: MultiplayerRoomState; rejoined?: boolean }>(
          '/api/rooms/join',
          {
            method: 'POST',
            body: JSON.stringify({
              roomCode: code,
              expectedGameId: expectedGameId || info.gameId,
              displayName,
            }),
          }
        );

        const wasAlreadySeated = Boolean(joinRes.rejoined) || alreadyInRoom;
        if (!wasAlreadySeated && info.entryFee > 0) {
          const ok = await deductEntryCoins(
            info.entryFee,
            info.gameId,
            'game_entry',
            `Joined room ${code}`
          );
          if (!ok) {
            void apiFetch(`/api/rooms/${encodeURIComponent(code)}/leave`, {
              method: 'POST',
              body: JSON.stringify({}),
            }).catch(() => {});
            return false;
          }
        }

        setRoomTransport('server');
        setActiveRoom(joinRes.room);
        if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN && wsAuthedRef.current) {
          wsRef.current.send(JSON.stringify({ type: 'room:rejoin', payload: { roomCode: joinRes.room.roomCode } }));
        }
        showToast(
          wasAlreadySeated ? `Reconnected to room ${joinRes.room.roomCode}!` : `Joined room ${joinRes.room.roomCode}!`,
          'success'
        );
        return true;
      } catch (err) {
        if (!expectedGameId || isArenaFirestoreGame(expectedGameId)) {
          try {
            return await joinViaCloud();
          } catch (cloudErr) {
            showToast(cloudErr instanceof Error ? cloudErr.message : 'Unable to join room code.', 'error');
            return false;
          }
        }
        showToast(err instanceof Error ? err.message : 'Unable to join room code.', 'error');
        return false;
      }
    },
    [apiFetch, deductEntryCoins, showToast]
  );

  const startRoomEarly = useCallback(
    async (roomCode: string) => {
      const current = auth.currentUser;
      const room = activeRoomRef.current;
      if (!current || !room || room.roomCode !== roomCode) return;
      if (room.hostUid !== current.uid) {
        showToast('Only the host can start the match early.', 'error');
        return;
      }
      if (room.players.length < 2) {
        showToast('Wait for at least 2 players to join.', 'info');
        return;
      }
      if (roomTransportRef.current === 'firestore') {
        try {
          const started = await startFirestoreArenaRoomEarly({ roomCode, uid: current.uid });
          setActiveRoom(started);
          showToast('Match started!', 'success');
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'Unable to start match.', 'error');
        }
        return;
      }
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN && wsAuthedRef.current) {
        wsRef.current.send(JSON.stringify({ type: 'room:start_early', payload: { roomCode } }));
        return;
      }
      try {
        const res = await apiFetch<{ ok: boolean; room: MultiplayerRoomState }>(
          `/api/rooms/${encodeURIComponent(roomCode)}/start`,
          { method: 'POST', body: JSON.stringify({}) }
        );
        if (res.room) setActiveRoom(res.room);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Unable to start match.', 'error');
      }
    },
    [apiFetch, showToast]
  );

  const resetPhoneOtpSession = useCallback(() => {
    phoneConfirmationRef.current = null;
    if (recaptchaVerifierRef.current) {
      try {
        recaptchaVerifierRef.current.clear();
      } catch {
        // ignore cleanup errors
      }
      recaptchaVerifierRef.current = null;
    }
  }, []);

  const openAuthModal = useCallback((tab: AuthModalTab = 'google') => {
    setAuthModalDefaultTab(tab);
    setAuthModalOpen(true);
  }, []);

  const closeAuthModal = useCallback(() => {
    setAuthModalOpen(false);
    resetPhoneOtpSession();
  }, [resetPhoneOtpSession]);

  const signInWithGoogle = useCallback(async (): Promise<User | null> => {
    try {
      const cred = await signInWithPopup(auth, googleAuthProvider);
      setAuthModalOpen(false);
      showToast('Signed in to DHOOM!', 'success');
      return cred.user;
    } catch (err) {
      const message = formatFirebaseAuthError(err);
      showToast(message, 'error');
      return null;
    }
  }, [showToast]);

  const sendPhoneOtp = useCallback(
    async (phoneE164: string, recaptchaContainerId: string) => {
      const normalized = phoneE164.replace(/[\s\-()]/g, '');
      if (!/^\+[1-9]\d{7,14}$/.test(normalized)) {
        throw new Error('Enter a valid mobile number with country code (e.g. +919876543210).');
      }

      resetPhoneOtpSession();
      const containerEl = document.getElementById(recaptchaContainerId);
      if (!containerEl) {
        throw new Error('Verification widget is not ready. Please reopen the sign-in dialog.');
      }
      const mountNode = document.createElement('div');
      containerEl.replaceChildren(mountNode);

      try {
        const verifier = new RecaptchaVerifier(auth, mountNode, {
          size: 'invisible',
          'expired-callback': () => {
            resetPhoneOtpSession();
          },
        });
        recaptchaVerifierRef.current = verifier;
        await verifier.render();
        const confirmation = await signInWithPhoneNumber(auth, normalized, verifier);
        phoneConfirmationRef.current = confirmation;
        showToast(`OTP sent via SMS to ${normalized}`, 'success');
      } catch (err) {
        resetPhoneOtpSession();
        containerEl.replaceChildren();
        const message = formatFirebaseAuthError(err);
        throw new Error(message);
      }
    },
    [resetPhoneOtpSession, showToast]
  );

  const verifyPhoneOtp = useCallback(
    async (otpCode: string, displayName?: string) => {
      const cleanedOtp = otpCode.replace(/\D/g, '');
      if (cleanedOtp.length !== 6) {
        throw new Error('Please enter the 6-digit OTP code sent to your mobile.');
      }
      if (!phoneConfirmationRef.current) {
        throw new Error('OTP session expired. Please request a new OTP code.');
      }

      const safeDisplayName = displayName?.trim().slice(0, 48) || '';
      if (safeDisplayName) {
        pendingDisplayNameRef.current = safeDisplayName;
      }

      try {
        const cred = await phoneConfirmationRef.current.confirm(cleanedOtp);
        if (safeDisplayName && !cred.user.displayName) {
          await updateProfile(cred.user, { displayName: safeDisplayName });
          await updateDoc(doc(db, 'users', cred.user.uid), {
            displayName: safeDisplayName,
            updatedAt: serverTimestamp(),
          }).catch(() => {});
          await updateDoc(doc(db, 'publicProfiles', cred.user.uid), {
            displayName: safeDisplayName,
            updatedAt: serverTimestamp(),
          }).catch(() => {});
        }
        resetPhoneOtpSession();
        setAuthModalOpen(false);
        showToast('Mobile number verified! Welcome to DHOOM.', 'success');
      } catch (err) {
        pendingDisplayNameRef.current = '';
        const message = formatFirebaseAuthError(err);
        throw new Error(message);
      }
    },
    [resetPhoneOtpSession, showToast]
  );

  const signInWithEmail = useCallback(
    async (email: string, password: string) => {
      const cleanEmail = email.trim();
      if (!cleanEmail || !password) {
        throw new Error('Please enter both your email address and password.');
      }
      try {
        await signInWithEmailAndPassword(auth, cleanEmail, password);
        setAuthModalOpen(false);
        showToast('Signed in with Email!', 'success');
      } catch (err) {
        throw new Error(formatFirebaseAuthError(err));
      }
    },
    [showToast]
  );

  const registerWithEmail = useCallback(
    async (email: string, password: string, displayName?: string) => {
      const cleanEmail = email.trim();
      if (!cleanEmail || !password) {
        throw new Error('Please enter a valid email address and password (6+ chars).');
      }
      if (password.length < 6) {
        throw new Error('Password must be at least 6 characters long.');
      }
      const safeDisplayName = displayName?.trim().slice(0, 48) || cleanEmail.split('@')[0] || 'Player';
      pendingDisplayNameRef.current = safeDisplayName;

      try {
        const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
        await updateProfile(cred.user, { displayName: safeDisplayName });
        await updateDoc(doc(db, 'users', cred.user.uid), {
          displayName: safeDisplayName,
          updatedAt: serverTimestamp(),
        }).catch(() => {});
        await updateDoc(doc(db, 'publicProfiles', cred.user.uid), {
          displayName: safeDisplayName,
          updatedAt: serverTimestamp(),
        }).catch(() => {});
        void sendEmailVerification(cred.user).catch(() => {});
        setAuthModalOpen(false);
        showToast('Account created! Verification email sent.', 'success');
      } catch (err) {
        pendingDisplayNameRef.current = '';
        throw new Error(formatFirebaseAuthError(err));
      }
    },
    [showToast]
  );

  const sendPasswordReset = useCallback(
    async (email: string) => {
      const cleanEmail = email.trim();
      if (!cleanEmail) {
        throw new Error('Enter your account email address first.');
      }
      try {
        await sendPasswordResetEmail(auth, cleanEmail);
        showToast('Password reset link sent to your email inbox.', 'success');
      } catch (err) {
        throw new Error(formatFirebaseAuthError(err));
      }
    },
    [showToast]
  );

  const logout = useCallback(async () => {
    await signOut(auth);
    setActiveRoom(null);
    showToast('Signed out.', 'info');
  }, [showToast]);

  const value = useMemo<PlatformContextValue>(
    () => ({
      user,
      authReady,
      userProfile,
      wallet,
      transactions,
      gameConfigs,
      leaderboard,
      tournaments,
      notifications,
      matches,
      supportTickets,
      isAdmin,
      adminRole,
      adminSession,
      adminAuthStatus,
      apkStatus,
      hasFirebaseAdmin,
      backendAvailable,
      wsConnected,
      activeRoom,
      colourRound,
      numberRound,
      andarBaharRound,
      cricketLive,
      lastReceipt,
      toast,
      authModalOpen,
      authModalDefaultTab,
      openAuthModal,
      closeAuthModal,
      signInWithGoogle,
      sendPhoneOtp,
      verifyPhoneOtp,
      resetPhoneOtpSession,
      signInWithEmail,
      registerWithEmail,
      sendPasswordReset,
      logout,
      refreshAdminAuthStatus,
      refreshApkStatus,
      uploadApkFile,
      removeApkFile,
      submitSupportTicket,
      markTicketResolved,
      claimAdminPassword,
      loginAdminPassword,
      changeAdminPassword,
      logoutAdmin,
      apiFetch,
      placePredictionBet,
      placeAndarBaharPoolBet,
      sendWs,
      createMultiplayerRoom,
      joinMultiplayerRoomByCode,
      startRoomEarly,
      leaveActiveRoom,
      setActiveRoom,
      pendingInviteRoomCode,
      clearPendingInviteRoomCode,
      deductEntryCoins,
      applyServerReceipt,
      showToast,
      clearLastReceipt,
      upiSettings,
      paymentRequests,
      submitDepositRequest,
      submitWithdrawalRequest,
      muted,
      toggleMute,
    }),
    [
      user,
      authReady,
      userProfile,
      wallet,
      transactions,
      gameConfigs,
      leaderboard,
      tournaments,
      notifications,
      matches,
      supportTickets,
      isAdmin,
      adminRole,
      adminSession,
      adminAuthStatus,
      apkStatus,
      hasFirebaseAdmin,
      backendAvailable,
      wsConnected,
      activeRoom,
      colourRound,
      numberRound,
      andarBaharRound,
      cricketLive,
      lastReceipt,
      toast,
      authModalOpen,
      authModalDefaultTab,
      openAuthModal,
      closeAuthModal,
      signInWithGoogle,
      sendPhoneOtp,
      verifyPhoneOtp,
      resetPhoneOtpSession,
      signInWithEmail,
      registerWithEmail,
      sendPasswordReset,
      logout,
      refreshAdminAuthStatus,
      refreshApkStatus,
      uploadApkFile,
      removeApkFile,
      submitSupportTicket,
      markTicketResolved,
      claimAdminPassword,
      loginAdminPassword,
      changeAdminPassword,
      logoutAdmin,
      apiFetch,
      placePredictionBet,
      placeAndarBaharPoolBet,
      sendWs,
      createMultiplayerRoom,
      joinMultiplayerRoomByCode,
      startRoomEarly,
      leaveActiveRoom,
      pendingInviteRoomCode,
      clearPendingInviteRoomCode,
      deductEntryCoins,
      applyServerReceipt,
      showToast,
      clearLastReceipt,
      upiSettings,
      paymentRequests,
      submitDepositRequest,
      submitWithdrawalRequest,
      muted,
      toggleMute,
    ]
  );

  return <PlatformContext.Provider value={value}>{children}</PlatformContext.Provider>;
}

export function usePlatform() {
  const ctx = useContext(PlatformContext);
  if (!ctx) throw new Error('usePlatform must be used within PlatformProvider');
  return ctx;
}
