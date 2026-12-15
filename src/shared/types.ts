export type GameId =
  | 'chess'
  | 'carrom'
  | 'ludo'
  | 'pool'
  | 'fantasy_cricket'
  | 'cricket_live'
  | 'colour_game'
  | 'number_game'
  | 'football'
  | 'quiz'
  | 'arcade'
  | 'tournaments'
  | 'andar_bahar'
  | 'candy_crush';

export type GameCategory = 'board' | 'cue' | 'cricket' | 'prediction' | 'sports' | 'trivia' | 'arcade' | 'tournament';

export type AdminRole = 'player' | 'moderator' | 'finance_admin' | 'tournament_admin' | 'super_admin';

export interface GameConfig {
  id: GameId;
  name: string;
  category: GameCategory;
  enabled: boolean;
  entryFee: number;
  rewardMultiplier: number;
  minPlayers: number;
  maxPlayers: number;
  description: string;
  supportsMultiplayer: boolean;
  updatedAt?: unknown;
}

export interface UserPrivate {
  uid: string;
  email: string;
  phoneNumber?: string;
  displayName: string;
  role: AdminRole;
  status: 'active' | 'suspended';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PublicProfile {
  uid: string;
  displayName: string;
  avatarSeed: string;
  rankPoints: number;
  wins: number;
  gamesPlayed: number;
  updatedAt?: unknown;
}

export interface VirtualWallet {
  uid: string;
  coinBalance: number;
  bonusCoins: number;
  promoCoins: number;
  totalEarned: number;
  lastDailyRewardAt: string;
  updatedAt?: unknown;
}

export type CoinTransactionType =
  | 'welcome_bonus'
  | 'daily_reward'
  | 'game_entry'
  | 'game_win'
  | 'tournament_entry'
  | 'tournament_win'
  | 'admin_credit'
  | 'admin_debit'
  | 'refund'
  | 'deposit_credit'
  | 'withdrawal_hold';

export type CoinBucket = 'main' | 'bonus' | 'promo';

export interface CoinTransaction {
  id: string;
  userId: string;
  type: CoinTransactionType;
  bucket: CoinBucket;
  amount: number;
  balanceAfter: number;
  gameId: string;
  referenceId: string;
  note: string;
  createdAt?: unknown;
}

export interface MatchRecord {
  id: string;
  gameId: GameId;
  mode: 'multiplayer' | 'practice' | 'tournament';
  roomCode: string;
  hostUid: string;
  playerUids: string[];
  status: 'waiting' | 'active' | 'completed' | 'cancelled';
  winnerUid: string;
  entryFee: number;
  potCoins: number;
  summary: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Tournament {
  id: string;
  title: string;
  gameId: GameId;
  entryFee: number;
  prizePool: number;
  maxParticipants: number;
  participantCount: number;
  status: 'open' | 'active' | 'completed' | 'cancelled';
  startsAt: string;
  winnerUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TournamentEntry {
  uid: string;
  displayName: string;
  joinedAt?: unknown;
}

export interface NotificationItem {
  id: string;
  targetUid: string;
  title: string;
  message: string;
  category: 'system' | 'reward' | 'tournament' | 'security';
  read: boolean;
  createdAt?: unknown;
}

export interface SecurityLogItem {
  id: string;
  actorUid: string;
  eventType: string;
  severity: 'info' | 'warning' | 'critical';
  details: string;
  createdAt?: unknown;
}

export interface SignedReceipt {
  receiptId: string;
  uid: string;
  action: string;
  gameId: string;
  netCoins: number;
  rankPointsDelta: number;
  won: boolean;
  summary: string;
  issuedAt: number;
  signature: string;
}

export interface RoomPlayer {
  uid: string;
  displayName: string;
  seat: number;
  connected: boolean;
  ready: boolean;
  score: number;
}

export interface MultiplayerRoomState {
  roomCode: string;
  gameId: GameId;
  mode: 'multiplayer' | 'practice';
  isPrivate: boolean;
  hostUid: string;
  entryFee: number;
  potCoins: number;
  maxPlayers?: number;
  status: 'waiting' | 'active' | 'completed';
  players: RoomPlayer[];
  turnSeat: number;
  winnerUid: string | null;
  gameState: Record<string, unknown>;
  updatedAt: number;
}

export interface PredictionRoundHistoryItem {
  roundId: string;
  colour: 'crimson' | 'emerald' | 'violet';
  number: number;
  seedHash: string;
  seedReveal?: string;
}

export interface PredictionRoundState {
  roundId: string;
  gameId: 'colour_game' | 'number_game';
  phase: 'open' | 'locked' | 'settled';
  secondsLeft: number;
  roundDurationSec?: number;
  seedHash: string;
  seedReveal?: string;
  winningColour?: 'crimson' | 'emerald' | 'violet';
  winningNumber?: number;
  poolTotals?: Record<string, number>;
  lastSettled?: {
    roundId: string;
    colour: 'crimson' | 'emerald' | 'violet';
    number: number;
    seedHash: string;
    seedReveal: string;
    settledAt: number;
  };
  history: PredictionRoundHistoryItem[];
}

export interface AndarBaharCard {
  rank: string;
  suit: string;
  side?: 'andar' | 'bahar';
}

export interface AndarBaharSettledInfo {
  roundId: string;
  joker: AndarBaharCard;
  firstSide: 'andar' | 'bahar';
  dealtCards: Array<{ rank: string; suit: string; side: 'andar' | 'bahar' }>;
  winningSide: 'andar' | 'bahar';
  andarPoolCoins: number;
  baharPoolCoins: number;
  settledAt: number;
}

export interface AndarBaharRoundState {
  roundId: string;
  phase: 'open' | 'locked' | 'settled';
  secondsLeft: number;
  roundDurationSec: number;
  andarPoolCoins: number;
  baharPoolCoins: number;
  joker: AndarBaharCard;
  lastSettled?: AndarBaharSettledInfo;
  history: Array<{
    roundId: string;
    joker: AndarBaharCard;
    winningSide: 'andar' | 'bahar';
    andarPoolCoins: number;
    baharPoolCoins: number;
  }>;
}

export interface CricketBatsmanStat {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  onStrike: boolean;
}

export interface CricketBowlerStat {
  name: string;
  overs: string;
  runs: number;
  wickets: number;
}

export interface CricketLiveMatchState {
  matchId: string;
  series: string;
  teamA: string;
  teamB: string;
  battingTeam: string;
  runs: number;
  wickets: number;
  overs: string;
  target: number;
  runRate: string;
  reqRate: string;
  recentBalls: string[];
  batsmen: CricketBatsmanStat[];
  bowler: CricketBowlerStat;
  commentary: Array<{ id: string; over: string; text: string; outcome: string }>;
  pollId: string;
  pollPrompt: string;
  pollSecondsLeft: number;
}

export type FantasyRole = 'WK' | 'BAT' | 'AR' | 'BOWL';

export interface FantasyPlayer {
  id: string;
  name: string;
  team: 'IND-XI' | 'AUS-XI';
  role: FantasyRole;
  credits: number;
  avgPoints: number;
}

export interface RealCricketMatchSummary {
  eventId: string;
  leagueId: string;
  leagueName: string;
  title: string;
  teamA: string;
  teamAAbbr: string;
  teamAScore: string;
  teamALogo?: string;
  teamB: string;
  teamBAbbr: string;
  teamBScore: string;
  teamBLogo?: string;
  state: 'pre' | 'in' | 'post';
  statusDetail: string;
  statusSummary: string;
  startTimeIso?: string;
}

export interface RealCricketPlayerStat {
  id: string;
  name: string;
  team: string;
  teamAbbr: string;
  role: FantasyRole;
  credits: number;
  playingXI: boolean;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  dismissed: boolean;
  overs: number;
  maidens: number;
  runsConceded: number;
  wickets: number;
  economyRate: number;
  fantasyPoints: number;
}

export interface RealCricketScorecardCard {
  headline: 'Batting' | 'Bowling';
  teamName: string;
  inningsNumber: string;
  total: string;
  extras: string;
  rows: Array<{
    playerId: string;
    playerName: string;
    primary: string;
    secondary: string;
    statA: string;
    statB: string;
    statC: string;
  }>;
}

export interface RealCricketMatchDetail extends RealCricketMatchSummary {
  source: 'espn_live' | 'server_fallback';
  players: RealCricketPlayerStat[];
  scorecards: RealCricketScorecardCard[];
  lastUpdatedAt: number;
}

export interface FantasyH2HSquad {
  playerIds: string[];
  captainId: string;
  viceCaptainId: string;
  lockedAt: number;
}

export interface FantasyH2HLiveScore {
  totalPoints: number;
  breakdown: Array<{
    id: string;
    name: string;
    teamAbbr: string;
    role: FantasyRole;
    mult: number;
    basePoints: number;
    totalPoints: number;
    statLine: string;
  }>;
}

export interface FantasyH2HState {
  leagueId: string;
  eventId: string;
  matchTitle: string;
  leagueName: string;
  teamA: string;
  teamAAbbr: string;
  teamAScore: string;
  teamB: string;
  teamBAbbr: string;
  teamBScore: string;
  matchState: 'pre' | 'in' | 'post';
  statusSummary: string;
  squads: Record<number, FantasyH2HSquad>;
  liveScores: Record<number, FantasyH2HLiveScore>;
  settleVotes: number[];
  lastUpdatedAt: number;
  lastEvent: string;
}

export interface QuizQuestionPublic {
  id: string;
  category: string;
  prompt: string;
  options: string[];
}

export type SupportTicketCategory =
  | 'wallet'
  | 'gameplay'
  | 'apk_install'
  | 'tournament'
  | 'account'
  | 'bug_report';

export type SupportTicketPriority = 'low' | 'medium' | 'high';
export type SupportTicketStatus = 'open' | 'in_progress' | 'resolved';

export interface SupportTicket {
  id: string;
  userId: string;
  displayName: string;
  userEmail: string;
  category: SupportTicketCategory;
  priority: SupportTicketPriority;
  subject: string;
  message: string;
  status: SupportTicketStatus;
  adminReply: string;
  repliedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UpiPaymentSettings {
  id: string;
  upiId: string;
  upiName: string;
  minDeposit: number;
  minWithdrawal: number;
  depositNote: string;
  enabled: boolean;
  updatedBy: string;
  updatedAt?: unknown;
}

export type PaymentRequestType = 'deposit' | 'withdrawal';
export type PaymentRequestStatus = 'pending' | 'approved' | 'rejected';

export interface PaymentRequest {
  id: string;
  userId: string;
  userDisplayName: string;
  userEmail: string;
  type: PaymentRequestType;
  amount: number;
  upiId: string;
  utrNumber: string;
  note: string;
  status: PaymentRequestStatus;
  adminNote: string;
  processedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

