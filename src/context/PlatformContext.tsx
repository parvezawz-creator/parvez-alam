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
import { soundFx } from '../lib/sound.ts';
import { DEFAULT_GAME_CONFIGS, DEFAULT_TOURNAMENTS } from '../shared/catalog.ts';
import {
  applyLudoMove,
  createInitialLudoState,
  getLegalLudoTokens,
  type LudoState,
} from '../shared/ludoEngine.ts';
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
  PredictionRoundState,
  PublicProfile,
  SignedReceipt,
  SupportTicket,
  SupportTicketCategory,
  SupportTicketPriority,
  Tournament,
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
  }) => Promise<void>;
  joinMultiplayerRoomByCode: (roomCode: string, expectedGameId: GameId) => Promise<void>;
  startRoomEarly: (roomCode: string) => Promise<void>;
  sendLudoAction: (roomCode: string, action: 'roll' | 'move', tokenIndex?: number) => Promise<void>;
  leaveActiveRoom: () => void;
  setActiveRoom: React.Dispatch<React.SetStateAction<MultiplayerRoomState | null>>;
  deductEntryCoins: (amount: number, gameId: GameId, type: CoinTransactionType, note: string) => Promise<boolean>;
  applyServerReceipt: (receipt: SignedReceipt, mode?: 'multiplayer' | 'practice' | 'tournament', roomCode?: string) => Promise<void>;
  showToast: (message: string, tone?: 'info' | 'success' | 'error') => void;
  clearLastReceipt: () => void;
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
  const [hasAdminDoc, setHasAdminDoc] = useState<AdminRole | null>(null);
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [adminSession, setAdminSession] = useState<AdminSessionInfo | null>(null);
  const [adminAuthStatus, setAdminAuthStatus] = useState<AdminAuthStatus | null>(null);
  const [apkStatus, setApkStatus] = useState<ApkReleaseMeta | null>(null);

  const [backendAvailable, setBackendAvailable] = useState<boolean | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [activeRoom, setActiveRoom] = useState<MultiplayerRoomState | null>(null);
  const [colourRound, setColourRound] = useState<PredictionRoundState | null>(null);
  const [numberRound, setNumberRound] = useState<PredictionRoundState | null>(null);
  const [andarBaharRound, setAndarBaharRound] = useState<AndarBaharRoundState | null>(null);
  const [cricketLive, setCricketLive] = useState<CricketLiveMatchState | null>(null);
  const [lastReceipt, setLastReceipt] = useState<SignedReceipt | null>(null);
  const [toast, setToast] = useState<{ message: string; tone: 'info' | 'success' | 'error' } | null>(null);
  const [muted, setMuted] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalDefaultTab, setAuthModalDefaultTab] = useState<AuthModalTab>('google');

  const [poolWindowEpoch, setPoolWindowEpoch] = useState<number>(() =>
    Math.floor(Math.floor(Date.now() / PREDICTION_ROUND_DURATION_MS) / 12)
  );
  const [firestoreLudoCode, setFirestoreLudoCode] = useState<string | null>(null);
  const settledLudoRoomsRef = useRef<Set<string>>(new Set());
  const wsRef = useRef<WebSocket | null>(null);
  const walletRef = useRef<VirtualWallet | null>(null);
  walletRef.current = wallet;
  const activeRoomRef = useRef<MultiplayerRoomState | null>(null);
  activeRoomRef.current = activeRoom;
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
          email: u.email || `${u.uid}@malamal365.app`,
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
        query(collection(db, 'publicProfiles'), where('gamesPlayed', '>=', 0), orderBy('gamesPlayed', 'desc'), limit(25)),
        (snap) => {
          const rows = snap.docs.map((d) => d.data() as PublicProfile);
          rows.sort((a, b) => b.rankPoints - a.rankPoints);
          setLeaderboard(rows);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'publicProfiles')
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
            setTournaments(snap.docs.map((d) => d.data() as Tournament));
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

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [authReady, user]);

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
          soundFx.playWin();
        } else if (receipt.gameId !== 'wallet') {
          soundFx.playLose();
        }

        if (receipt.gameId !== 'wallet') {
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
      const userEmail = (current.email || `${current.uid}@malamal365.app`).slice(0, 254);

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

  // WebSocket Connection with Reconnection & Token Auth
  useEffect(() => {
    let closedByUnmount = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const connect = () => {
      if (backendAvailableRef.current === false) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = async () => {
        setWsConnected(true);
        setBackendAvailable(true);
        if (auth.currentUser) {
          const token = await auth.currentUser.getIdToken();
          ws.send(
            JSON.stringify({
              type: 'auth',
              payload: {
                token,
                displayName:
                  auth.currentUser.displayName ||
                  auth.currentUser.phoneNumber ||
                  auth.currentUser.email?.split('@')[0] ||
                  'Player',
              },
            })
          );
        }
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data) as {
            type: string;
            payload: Record<string, unknown>;
            receipt?: SignedReceipt;
          };
          if (msg.type === 'rounds:tick') {
            setBackendAvailable(true);
            setColourRound(msg.payload.colourRound as PredictionRoundState);
            setNumberRound(msg.payload.numberRound as PredictionRoundState);
            if (msg.payload.andarBaharRound) {
              setAndarBaharRound(msg.payload.andarBaharRound as AndarBaharRoundState);
            }
          } else if (msg.type === 'round:settled') {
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
          } else if (msg.type === 'cricket:update') {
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
            setActiveRoom(msg.payload as unknown as MultiplayerRoomState);
            if (msg.receipt && auth.currentUser?.uid === msg.receipt.uid) {
              void applyServerReceipt(msg.receipt, 'multiplayer', String((msg.payload as { roomCode?: string }).roomCode || 'ROOM'));
            }
          } else if (msg.type === 'games:config_update') {
            const updatedGames = (msg.payload.games as GameConfig[]) || [];
            if (updatedGames.length > 0) setGameConfigs(updatedGames);
          } else if (msg.type === 'notification:new') {
            const notif = msg.payload as unknown as NotificationItem;
            setNotifications((prev) => [notif, ...prev.filter((n) => n.id !== notif.id)].slice(0, 20));
          } else if (msg.type === 'support:update') {
            const updated = msg.payload as unknown as SupportTicket;
            setSupportTickets((prev) => {
              const idx = prev.findIndex((t) => t.id === updated.id);
              if (idx === -1) return [updated, ...prev];
              const next = [...prev];
              next[idx] = { ...next[idx], ...updated };
              return next;
            });
          } else if (msg.type === 'error') {
            showToast(String(msg.payload.message || 'Server error'), 'error');
          }
        } catch {
          // ignore malformed frames
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        if (!closedByUnmount && backendAvailableRef.current !== false) {
          reconnectTimer = setTimeout(connect, 2500);
        }
      };
    };

    connect();
    return () => {
      closedByUnmount = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, [applyServerReceipt, showToast]);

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
            displayName: user.displayName || user.phoneNumber || user.email?.split('@')[0] || 'Player',
          },
        })
      );
    });
  }, [user]);

  const sendWs = useCallback((type: string, payload: Record<string, unknown> = {}) => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
      showToast('Reconnecting to game server...', 'error');
      return;
    }
    wsRef.current.send(JSON.stringify({ type, payload }));
  }, [showToast]);

  // Firestore Real-Time Listener for Room Code Ludo on static hosts / WS offline
  useEffect(() => {
    if (!authReady || !user || !firestoreLudoCode) return;

    const unsub = onSnapshot(
      doc(db, 'ludoRooms', firestoreLudoCode),
      (snap) => {
        if (!snap.exists()) return;
        const data = snap.data() as {
          roomCode: string;
          hostUid: string;
          status: 'waiting' | 'active' | 'completed';
          maxPlayers: number;
          entryFee: number;
          potCoins: number;
          turnSeat: number;
          winnerUid: string;
          stateJson: string;
          updatedAt?: { toMillis?: () => number };
        };
        let parsed: { players?: MultiplayerRoomState['players']; gameState?: LudoState } = {};
        try {
          parsed = JSON.parse(data.stateJson || '{}') as typeof parsed;
        } catch {
          parsed = {};
        }
        const roomState: MultiplayerRoomState = {
          roomCode: data.roomCode,
          gameId: 'ludo',
          mode: 'multiplayer',
          isPrivate: true,
          hostUid: data.hostUid,
          entryFee: data.entryFee,
          potCoins: data.potCoins,
          maxPlayers: data.maxPlayers,
          status: data.status,
          players: parsed.players || [],
          turnSeat: data.turnSeat,
          winnerUid: data.winnerUid || null,
          gameState: (parsed.gameState || createInitialLudoState()) as unknown as Record<string, unknown>,
          updatedAt: data.updatedAt?.toMillis ? data.updatedAt.toMillis() : Date.now(),
        };
        setActiveRoom(roomState);

        if (
          roomState.status === 'completed' &&
          roomState.winnerUid === user.uid &&
          !settledLudoRoomsRef.current.has(roomState.roomCode)
        ) {
          settledLudoRoomsRef.current.add(roomState.roomCode);
          const winCoins =
            roomState.entryFee === 0 ? 50 : Math.max(25, Math.round(roomState.potCoins * 0.9));
          const issuedAt = Date.now();
          const receiptId = `rcpt_ludo_${roomState.roomCode}_${issuedAt}`;
          const receipt: SignedReceipt = {
            receiptId,
            uid: user.uid,
            action: 'ludo_win',
            gameId: 'ludo',
            netCoins: winCoins,
            rankPointsDelta: 30,
            won: true,
            summary: `Won Royal Ludo room ${roomState.roomCode}`,
            issuedAt,
            signature: sha256Hex(`${receiptId}:${user.uid}:${winCoins}:${issuedAt}`).slice(0, 32),
          };
          void applyServerReceipt(receipt, 'multiplayer', roomState.roomCode);
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `ludoRooms/${firestoreLudoCode}`)
    );

    return () => unsub();
  }, [authReady, user, firestoreLudoCode, applyServerReceipt]);

  const leaveActiveRoom = useCallback(() => {
    setFirestoreLudoCode(null);
    setActiveRoom(null);
  }, []);

  const createMultiplayerRoom = useCallback(
    async ({
      gameId,
      isPrivate,
      maxPlayers = 2,
      isFree = false,
    }: {
      gameId: GameId;
      isPrivate: boolean;
      maxPlayers?: number;
      isFree?: boolean;
    }) => {
      const current = auth.currentUser;
      if (!current) {
        showToast('Sign in first to create a multiplayer room.', 'error');
        return;
      }
      const cfg = gameConfigsRef.current.find((g) => g.id === gameId);
      const effectiveFee = isFree ? 0 : cfg?.entryFee ?? 50;

      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        if (effectiveFee > 0) {
          const ok = await deductEntryCoins(
            effectiveFee,
            gameId,
            'game_entry',
            `${isPrivate ? 'Private' : 'Online'} room entry (${gameId})`
          );
          if (!ok) return;
        }
        setFirestoreLudoCode(null);
        wsRef.current.send(
          JSON.stringify({
            type: 'room:create',
            payload: { gameId, mode: 'multiplayer', isPrivate, maxPlayers, isFree },
          })
        );
        return;
      }

      if (gameId !== 'ludo') {
        showToast('Live WebSocket server is required for this game room.', 'error');
        return;
      }

      if (effectiveFee > 0) {
        const ok = await deductEntryCoins(
          effectiveFee,
          'ludo',
          'game_entry',
          `Ludo Room entry (${maxPlayers}P)`
        );
        if (!ok) return;
      }

      const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
      let code = '';
      for (let i = 0; i < 6; i++) {
        code += chars[Math.floor(Math.random() * chars.length)];
      }
      const displayName =
        (current.displayName || current.phoneNumber || current.email?.split('@')[0] || 'Player').slice(0, 32);
      const targetPlayers = Math.max(2, Math.min(4, Math.round(maxPlayers)));
      const initialPlayers = [{ uid: current.uid, displayName, seat: 0, connected: true, ready: true, score: 0 }];
      const initialLudo = createInitialLudoState();

      try {
        await setDoc(doc(db, 'ludoRooms', code), {
          roomCode: code,
          hostUid: current.uid,
          status: 'waiting',
          maxPlayers: targetPlayers,
          entryFee: effectiveFee,
          potCoins: effectiveFee * targetPlayers,
          turnSeat: 0,
          winnerUid: '',
          playerUids: [current.uid],
          stateJson: JSON.stringify({ players: initialPlayers, gameState: initialLudo }),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setFirestoreLudoCode(code);
        showToast(`Ludo Room ${code} created! Share code with friends.`, 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `ludoRooms/${code}`);
      }
    },
    [deductEntryCoins, showToast]
  );

  const joinMultiplayerRoomByCode = useCallback(
    async (rawCode: string, expectedGameId: GameId) => {
      const current = auth.currentUser;
      if (!current) {
        showToast('Sign in first to join a room.', 'error');
        return;
      }
      const code = rawCode.trim().toUpperCase();
      if (!/^[A-Z0-9_-]{4,16}$/.test(code)) {
        showToast('Enter a valid 6-character room code.', 'error');
        return;
      }

      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        try {
          const resp = await fetch(`/api/rooms/${encodeURIComponent(code)}`);
          if (!resp.ok || !isJsonResponse(resp)) {
            showToast('Room code not found.', 'error');
            return;
          }
          const info = (await resp.json()) as {
            gameId: GameId;
            entryFee: number;
            status: string;
            playerCount: number;
            maxPlayers: number;
          };
          if (info.gameId !== expectedGameId) {
            showToast(`This room code is for ${info.gameId}, not ${expectedGameId}.`, 'error');
            return;
          }
          if (info.status !== 'waiting' || info.playerCount >= info.maxPlayers) {
            showToast('Room is already full or active.', 'error');
            return;
          }
          if (info.entryFee > 0) {
            const ok = await deductEntryCoins(info.entryFee, expectedGameId, 'game_entry', `Joined room ${code}`);
            if (!ok) return;
          }
          setFirestoreLudoCode(null);
          wsRef.current.send(
            JSON.stringify({ type: 'room:join', payload: { roomCode: code, expectedGameId } })
          );
          return;
        } catch {
          showToast('Unable to look up room code.', 'error');
          return;
        }
      }

      if (expectedGameId !== 'ludo') {
        showToast('Live WebSocket server is required to join this game room.', 'error');
        return;
      }

      try {
        const roomRef = doc(db, 'ludoRooms', code);
        const snap = await getDoc(roomRef);
        if (!snap.exists()) {
          showToast('Ludo room code not found.', 'error');
          return;
        }
        const data = snap.data() as {
          status: 'waiting' | 'active' | 'completed';
          maxPlayers: number;
          entryFee: number;
          playerUids: string[];
          stateJson: string;
        };
        if (data.playerUids.includes(current.uid)) {
          setFirestoreLudoCode(code);
          showToast(`Reconnected to Ludo room ${code}!`, 'success');
          return;
        }
        if (data.status !== 'waiting' || data.playerUids.length >= data.maxPlayers) {
          showToast(data.status === 'completed' ? 'Match already completed.' : 'Room is already full.', 'error');
          return;
        }
        if (data.entryFee > 0) {
          const ok = await deductEntryCoins(data.entryFee, 'ludo', 'game_entry', `Joined Ludo room ${code}`);
          if (!ok) return;
        }

        const parsed = JSON.parse(data.stateJson || '{}') as {
          players?: MultiplayerRoomState['players'];
          gameState?: LudoState;
        };
        const players = parsed.players || [];
        const displayName =
          (current.displayName || current.phoneNumber || current.email?.split('@')[0] || 'Player').slice(0, 32);
        const nextPlayers = [
          ...players,
          { uid: current.uid, displayName, seat: players.length, connected: true, ready: true, score: 0 },
        ];
        const nextUids = [...data.playerUids, current.uid];
        const nextStatus = nextPlayers.length >= data.maxPlayers ? 'active' : 'waiting';

        await updateDoc(roomRef, {
          playerUids: nextUids,
          status: nextStatus,
          potCoins: data.entryFee * nextPlayers.length,
          stateJson: JSON.stringify({
            players: nextPlayers,
            gameState: parsed.gameState || createInitialLudoState(),
          }),
          updatedAt: serverTimestamp(),
        });
        setFirestoreLudoCode(code);
        showToast(`Joined Ludo room ${code}!`, 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `ludoRooms/${code}`);
      }
    },
    [deductEntryCoins, showToast]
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

      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'room:start_early', payload: { roomCode } }));
        return;
      }

      if (firestoreLudoCode === roomCode) {
        try {
          await updateDoc(doc(db, 'ludoRooms', roomCode), {
            status: 'active',
            potCoins: room.entryFee * room.players.length,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `ludoRooms/${roomCode}`);
        }
      }
    },
    [firestoreLudoCode, showToast]
  );

  const sendLudoAction = useCallback(
    async (roomCode: string, action: 'roll' | 'move', tokenIndex?: number) => {
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({ type: 'ludo:action', payload: { roomCode, action, tokenIndex } })
        );
        return;
      }

      const current = auth.currentUser;
      const room = activeRoomRef.current;
      if (!current || !room || room.roomCode !== roomCode || firestoreLudoCode !== roomCode) {
        showToast('Room connection unavailable.', 'error');
        return;
      }
      if (room.status !== 'active') return;
      const player = room.players.find((p) => p.uid === current.uid);
      if (!player || player.seat !== room.turnSeat) {
        showToast('Wait for your turn.', 'info');
        return;
      }

      const ludo = { ...(room.gameState as unknown as LudoState) };
      let nextTurnSeat = room.turnSeat;
      let nextStatus: 'waiting' | 'active' | 'completed' = room.status;
      let nextWinnerUid = room.winnerUid || '';

      if (action === 'roll') {
        if (!ludo.mustRoll) return;
        const dice = Math.floor(Math.random() * 6) + 1;
        const consecutiveSixes = dice === 6 ? (ludo.consecutiveSixes || 0) + 1 : 0;
        if (consecutiveSixes >= 3) {
          ludo.lastDice = null;
          ludo.mustRoll = true;
          ludo.consecutiveSixes = 0;
          ludo.lastEvent = `${player.displayName} rolled three 6s in a row — turn skipped!`;
          nextTurnSeat = (room.turnSeat + 1) % room.players.length;
        } else {
          ludo.lastDice = dice;
          ludo.consecutiveSixes = consecutiveSixes;
          const legal = getLegalLudoTokens(ludo, player.seat, dice);
          if (legal.length === 0) {
            ludo.lastEvent = `${player.displayName} rolled ${dice} with no legal moves.`;
            ludo.mustRoll = true;
            nextTurnSeat = (room.turnSeat + 1) % room.players.length;
          } else {
            ludo.mustRoll = false;
            ludo.lastEvent = `${player.displayName} rolled ${dice}. Choose a highlighted coin.`;
          }
        }
      } else {
        if (typeof tokenIndex !== 'number') return;
        const moved = applyLudoMove(ludo, player.seat, tokenIndex, room.players.length);
        if (moved.error) {
          showToast(moved.error, 'error');
          return;
        }
        Object.assign(ludo, moved.nextState);
        nextTurnSeat = moved.nextTurnSeat;
        if (moved.winnerSeat !== null) {
          nextStatus = 'completed';
          nextWinnerUid = room.players[moved.winnerSeat]?.uid || '';
        }
      }

      try {
        await updateDoc(doc(db, 'ludoRooms', roomCode), {
          status: nextStatus,
          turnSeat: nextTurnSeat,
          winnerUid: nextWinnerUid,
          potCoins: room.entryFee * room.players.length,
          stateJson: JSON.stringify({ players: room.players, gameState: ludo }),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `ludoRooms/${roomCode}`);
      }
    },
    [firestoreLudoCode, showToast]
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
      showToast('Signed in to MALAMAL 365!', 'success');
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
        showToast('Mobile number verified! Welcome to MALAMAL 365.', 'success');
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
      sendLudoAction,
      leaveActiveRoom,
      setActiveRoom,
      deductEntryCoins,
      applyServerReceipt,
      showToast,
      clearLastReceipt,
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
      sendLudoAction,
      leaveActiveRoom,
      deductEntryCoins,
      applyServerReceipt,
      showToast,
      clearLastReceipt,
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
