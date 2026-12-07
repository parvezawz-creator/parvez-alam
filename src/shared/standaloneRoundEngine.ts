import type {
  AndarBaharCard,
  AndarBaharRoundState,
  CricketLiveMatchState,
  PredictionRoundHistoryItem,
  PredictionRoundState,
  SignedReceipt,
} from './types.ts';

export const PREDICTION_ROUND_DURATION_SEC = 40;
export const PREDICTION_ROUND_DURATION_MS = PREDICTION_ROUND_DURATION_SEC * 1000;

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

/**
 * Pure TypeScript synchronous SHA-256 digest (UTF-8 input -> lowercase 64-char hex)
 * matching Node crypto & Web Crypto SubtleCrypto so fairness verification always passes.
 */
export function sha256Hex(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;

  const view = new DataView(padded.buffer);
  const hi = Math.floor(bitLen / 0x100000000);
  const lo = bitLen >>> 0;
  view.setUint32(paddedLen - 8, hi, false);
  view.setUint32(paddedLen - 4, lo, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);
  const rotr = (n: number, x: number) => (x >>> n) | (x << (32 - n));

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(7, w[i - 15]) ^ rotr(18, w[i - 15]) ^ (w[i - 15] >>> 3);
      const s1 = rotr(17, w[i - 2]) ^ rotr(19, w[i - 2]) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 = rotr(6, e) ^ rotr(11, e) ^ rotr(25, e);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rotr(2, a) ^ rotr(13, a) ^ rotr(22, a);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((val) => val.toString(16).padStart(8, '0'))
    .join('');
}

function hashSeedUint32(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function deterministicNumberForSlot(gameId: 'colour_game' | 'number_game', slot: number): number {
  const h = hashSeedUint32(`malamal365:${gameId}:${slot}:num`);
  return h % 10;
}

function getColourForNum(num: number): 'crimson' | 'emerald' | 'violet' {
  if (num === 0 || num === 5) return 'violet';
  return num % 2 === 0 ? 'emerald' : 'crimson';
}

function formatSlotRoundId(gameId: 'colour_game' | 'number_game' | 'andar_bahar', slot: number): string {
  const prefix = gameId === 'colour_game' ? 'rnd_c_' : gameId === 'number_game' ? 'rnd_n_' : 'ab_';
  return `${prefix}${slot.toString(36)}`;
}

export interface StandalonePredictionBet {
  uid: string;
  gameId: 'colour_game' | 'number_game';
  pick: string;
  stake: number;
}

export interface StandaloneAndarBaharBet {
  uid: string;
  pick: 'andar' | 'bahar';
  stake: number;
}

function buildPredictionSeedReveal(
  gameId: 'colour_game' | 'number_game',
  slot: number,
  winningNumber: number
): string {
  const entropy = hashSeedUint32(`entropy:${gameId}:${slot}:${winningNumber}`).toString(16).padStart(8, '0');
  return `${gameId}:${slot * PREDICTION_ROUND_DURATION_MS}:${winningNumber}:${entropy}`;
}

export function computePredictionCandidateOutcome(
  gameId: 'colour_game' | 'number_game',
  slot: number,
  bets: StandalonePredictionBet[]
): { winningNumber: number; winningColour: 'crimson' | 'emerald' | 'violet' } {
  if (bets.length === 0) {
    const n = deterministicNumberForSlot(gameId, slot);
    return { winningNumber: n, winningColour: getColourForNum(n) };
  }

  const candidates: Array<{
    num: number;
    col: 'crimson' | 'emerald' | 'violet';
    liability: number;
    stakeExposure: number;
  }> = [];

  for (let num = 0; num <= 9; num++) {
    const col = getColourForNum(num);
    let liability = 0;
    let stakeExposure = 0;

    for (const bet of bets) {
      let won = false;
      let multiplier = 0;
      if (bet.pick === 'crimson' || bet.pick === 'emerald' || bet.pick === 'violet') {
        if (bet.pick === col) {
          won = true;
          multiplier = col === 'violet' ? 4.5 : 2.0;
        }
      } else if (bet.pick === 'big') {
        if (num >= 5) {
          won = true;
          multiplier = 1.9;
        }
      } else if (bet.pick === 'small') {
        if (num < 5) {
          won = true;
          multiplier = 1.9;
        }
      } else if (/^[0-9]$/.test(bet.pick) && bet.pick === String(num)) {
        won = true;
        multiplier = 8.0;
      }

      if (won) {
        liability += Math.round(bet.stake * multiplier);
        stakeExposure += bet.stake;
      }
    }

    candidates.push({ num, col, liability, stakeExposure });
  }

  const minLiability = Math.min(...candidates.map((c) => c.liability));
  const minLiabilityPool = candidates.filter((c) => c.liability === minLiability);
  const minExposure = Math.min(...minLiabilityPool.map((c) => c.stakeExposure));
  const lowestPool = minLiabilityPool.filter((c) => c.stakeExposure === minExposure);
  const idx = hashSeedUint32(`pick:${gameId}:${slot}`) % lowestPool.length;
  const chosen = lowestPool[idx];
  return { winningNumber: chosen.num, winningColour: chosen.col };
}

function buildStandaloneAndarBaharDeal(
  slot: number,
  fixedJoker?: AndarBaharCard,
  targetWinningSide?: 'andar' | 'bahar'
): {
  joker: AndarBaharCard;
  firstSide: 'andar' | 'bahar';
  dealtCards: Array<{ rank: string; suit: string; side: 'andar' | 'bahar' }>;
  winningSide: 'andar' | 'bahar';
} {
  const ranks = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
  const suits = ['♠', '♥', '♦', '♣'];

  const createDeck = (exclude?: AndarBaharCard) => {
    const deck: AndarBaharCard[] = [];
    for (const suit of suits) {
      for (const rank of ranks) {
        if (exclude && exclude.rank === rank && exclude.suit === suit) continue;
        deck.push({ rank, suit });
      }
    }
    let state = hashSeedUint32(`ab_deck:${slot}`) || 13579;
    for (let i = deck.length - 1; i > 0; i--) {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      const j = state % (i + 1);
      const tmp = deck[i];
      deck[i] = deck[j];
      deck[j] = tmp;
    }
    return deck;
  };

  const deck = createDeck(fixedJoker);
  const joker = fixedJoker ?? deck.shift()!;
  const firstSide: 'andar' | 'bahar' = joker.suit === '♠' || joker.suit === '♣' ? 'andar' : 'bahar';

  if (!targetWinningSide) {
    const dealtCards: Array<{ rank: string; suit: string; side: 'andar' | 'bahar' }> = [];
    let winningSide: 'andar' | 'bahar' = firstSide;
    for (let i = 0; i < deck.length; i++) {
      const side: 'andar' | 'bahar' = i % 2 === 0 ? firstSide : firstSide === 'andar' ? 'bahar' : 'andar';
      const card = { ...deck[i], side };
      dealtCards.push(card);
      if (card.rank === joker.rank) {
        winningSide = side;
        break;
      }
    }
    return { joker, firstSide, dealtCards, winningSide };
  }

  const desiredParity = targetWinningSide === firstSide ? 0 : 1;
  const matchIdx = deck.findIndex((c) => c.rank === joker.rank);
  const matchCard = deck[matchIdx];
  const nonMatch = deck.filter((_, idx) => idx !== matchIdx);
  const dealtCards: Array<{ rank: string; suit: string; side: 'andar' | 'bahar' }> = [];
  for (let i = 0; i <= desiredParity; i++) {
    const side: 'andar' | 'bahar' = i % 2 === 0 ? firstSide : firstSide === 'andar' ? 'bahar' : 'andar';
    dealtCards.push(i === desiredParity ? { ...matchCard, side } : { ...nonMatch[i], side });
  }
  return { joker, firstSide, dealtCards, winningSide: targetWinningSide };
}

function slotJoker(slot: number): AndarBaharCard {
  const ranks = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
  const suits = ['♠', '♥', '♦', '♣'];
  const h = hashSeedUint32(`ab_joker:${slot}`);
  return {
    rank: ranks[h % ranks.length],
    suit: suits[(h >>> 4) % suits.length],
  };
}

function makeStandaloneReceipt(params: Omit<SignedReceipt, 'receiptId' | 'issuedAt' | 'signature'>): SignedReceipt {
  const issuedAt = Date.now();
  const receiptId = `rcpt_${hashSeedUint32(`${params.uid}:${params.action}:${issuedAt}:${params.summary}`).toString(16)}`;
  return {
    ...params,
    receiptId,
    issuedAt,
    signature: sha256Hex(`${receiptId}:${params.uid}:${params.netCoins}:${issuedAt}`).slice(0, 32),
  };
}

export class StandaloneRoundManager {
  private activeSlot: number;
  colourRound: PredictionRoundState;
  numberRound: PredictionRoundState;
  andarBaharRound: AndarBaharRoundState;
  cricketLive: CricketLiveMatchState;

  private predictionBets = new Map<string, StandalonePredictionBet[]>();
  private andarBaharBets = new Map<string, StandaloneAndarBaharBet[]>();
  private lastCricketStepSlot = -1;

  constructor(nowMs = Date.now()) {
    this.activeSlot = Math.floor(nowMs / PREDICTION_ROUND_DURATION_MS);
    const secondsLeft = this.computeSecondsLeft(nowMs);
    this.colourRound = this.buildInitialPredictionRound('colour_game', this.activeSlot, secondsLeft);
    this.numberRound = this.buildInitialPredictionRound('number_game', this.activeSlot, secondsLeft);
    this.andarBaharRound = this.buildInitialAndarBaharRound(this.activeSlot, secondsLeft);
    this.cricketLive = this.buildInitialCricketMatch(nowMs);
    this.lastCricketStepSlot = Math.floor(nowMs / 5000);
  }

  private computeSecondsLeft(nowMs: number): number {
    const elapsedSec = Math.floor((nowMs % PREDICTION_ROUND_DURATION_MS) / 1000);
    return Math.max(1, PREDICTION_ROUND_DURATION_SEC - elapsedSec);
  }

  private buildInitialPredictionRound(
    gameId: 'colour_game' | 'number_game',
    currentSlot: number,
    secondsLeft: number
  ): PredictionRoundState {
    const history: PredictionRoundHistoryItem[] = [];
    for (let offset = 1; offset <= 8; offset++) {
      const slot = currentSlot - offset;
      const num = deterministicNumberForSlot(gameId, slot);
      const col = getColourForNum(num);
      const seedReveal = buildPredictionSeedReveal(gameId, slot, num);
      const seedHash = sha256Hex(seedReveal);
      history.push({
        roundId: formatSlotRoundId(gameId, slot),
        colour: col,
        number: num,
        seedHash,
        seedReveal,
      });
    }

    const prev = history[0];
    const currentNum = deterministicNumberForSlot(gameId, currentSlot);
    const currentHash = sha256Hex(buildPredictionSeedReveal(gameId, currentSlot, currentNum));

    return {
      roundId: formatSlotRoundId(gameId, currentSlot),
      gameId,
      phase: secondsLeft <= 3 ? 'locked' : 'open',
      secondsLeft,
      roundDurationSec: PREDICTION_ROUND_DURATION_SEC,
      seedHash: currentHash,
      poolTotals: {},
      lastSettled: prev
        ? {
            roundId: prev.roundId,
            colour: prev.colour,
            number: prev.number,
            seedHash: prev.seedHash,
            seedReveal: prev.seedReveal || '',
            settledAt: (currentSlot) * PREDICTION_ROUND_DURATION_MS,
          }
        : undefined,
      history,
    };
  }

  private buildInitialAndarBaharRound(currentSlot: number, secondsLeft: number): AndarBaharRoundState {
    const history: AndarBaharRoundState['history'] = [];
    for (let offset = 1; offset <= 6; offset++) {
      const slot = currentSlot - offset;
      const joker = slotJoker(slot);
      const deal = buildStandaloneAndarBaharDeal(slot, joker);
      history.push({
        roundId: formatSlotRoundId('andar_bahar', slot),
        joker,
        winningSide: deal.winningSide,
        andarPoolCoins: 0,
        baharPoolCoins: 0,
      });
    }

    return {
      roundId: formatSlotRoundId('andar_bahar', currentSlot),
      phase: secondsLeft <= 3 ? 'locked' : 'open',
      secondsLeft,
      roundDurationSec: PREDICTION_ROUND_DURATION_SEC,
      andarPoolCoins: 0,
      baharPoolCoins: 0,
      joker: slotJoker(currentSlot),
      history,
    };
  }

  private buildInitialCricketMatch(nowMs: number): CricketLiveMatchState {
    const step = Math.floor(nowMs / 5000);
    return {
      matchId: 'ind_vs_aus_t20',
      series: 'MALAMAL T20 Champions Series',
      teamA: 'IND-XI',
      teamB: 'AUS-XI',
      battingTeam: 'IND-XI',
      runs: 142,
      wickets: 3,
      overs: '15.2',
      target: 189,
      runRate: '9.26',
      reqRate: '10.07',
      recentBalls: ['1', '4', '0', '6', '1', '2'],
      batsmen: [
        { name: 'V. Kohli', runs: 64, balls: 39, fours: 6, sixes: 2, onStrike: true },
        { name: 'H. Pandya', runs: 28, balls: 15, fours: 2, sixes: 2, onStrike: false },
      ],
      bowler: { name: 'P. Cummins', overs: '3.2', runs: 31, wickets: 1 },
      commentary: [
        { id: 'c1', over: '15.2', text: 'Cummins bowls back of a length, Kohli pulls firmly for two runs.', outcome: '2' },
        { id: 'c2', over: '15.1', text: 'Crisp single guided down to third man.', outcome: '1' },
        { id: 'c3', over: '14.6', text: 'SIX! High over deep mid-wicket into the upper tier!', outcome: '6' },
      ],
      pollId: `poll_${step.toString(36)}`,
      pollPrompt: 'Next Ball Outcome Challenge (+40 Free Coins)',
      pollSecondsLeft: Math.max(1, 5 - Math.floor((nowMs % 5000) / 1000)),
    };
  }

  placePredictionBet(
    uid: string,
    gameId: 'colour_game' | 'number_game',
    pick: string,
    stake: number
  ): { ok: boolean; error?: string; roundId?: string; seedHash?: string; pick?: string } {
    const round = gameId === 'colour_game' ? this.colourRound : this.numberRound;
    if (round.phase !== 'open' || round.secondsLeft <= 3) {
      return { ok: false, error: 'Predictions are locked for the current round.' };
    }
    const normalizedPick = pick.trim().toLowerCase();
    const validPicks = new Set([
      'crimson',
      'emerald',
      'violet',
      'big',
      'small',
      '0',
      '1',
      '2',
      '3',
      '4',
      '5',
      '6',
      '7',
      '8',
      '9',
    ]);
    if (!validPicks.has(normalizedPick)) {
      return { ok: false, error: 'Invalid prediction pick selected.' };
    }
    if (!Number.isInteger(stake) || stake < 10 || stake > 5000) {
      return { ok: false, error: 'Stake must be between 10 and 5,000 virtual coins.' };
    }
    const list = this.predictionBets.get(round.roundId) || [];
    if (list.filter((b) => b.uid === uid).length >= 6) {
      return { ok: false, error: 'Maximum 6 picks per round reached.' };
    }
    list.push({ uid, gameId, pick: normalizedPick, stake });
    this.predictionBets.set(round.roundId, list);

    const updatedRound: PredictionRoundState = {
      ...round,
      poolTotals: {
        ...(round.poolTotals ?? {}),
        [normalizedPick]: (round.poolTotals?.[normalizedPick] ?? 0) + stake,
      },
    };
    if (gameId === 'colour_game') this.colourRound = updatedRound;
    else this.numberRound = updatedRound;

    return { ok: true, roundId: updatedRound.roundId, seedHash: updatedRound.seedHash, pick: normalizedPick };
  }

  placeAndarBaharBet(
    uid: string,
    pick: 'andar' | 'bahar',
    stake: number
  ): { ok: boolean; error?: string; roundId?: string } {
    const round = this.andarBaharRound;
    if (round.phase !== 'open' || round.secondsLeft <= 3) {
      return { ok: false, error: 'Table bets are locked for the current deal.' };
    }
    if (pick !== 'andar' && pick !== 'bahar') {
      return { ok: false, error: 'Pick either Andar or Bahar.' };
    }
    if (!Number.isInteger(stake) || stake < 10 || stake > 5000) {
      return { ok: false, error: 'Stake must be between 10 and 5,000 virtual coins.' };
    }
    const list = this.andarBaharBets.get(round.roundId) || [];
    if (list.filter((b) => b.uid === uid).length >= 6) {
      return { ok: false, error: 'Maximum 6 bets per Andar Bahar deal reached.' };
    }
    list.push({ uid, pick, stake });
    this.andarBaharBets.set(round.roundId, list);
    this.andarBaharRound = {
      ...round,
      andarPoolCoins: round.andarPoolCoins + (pick === 'andar' ? stake : 0),
      baharPoolCoins: round.baharPoolCoins + (pick === 'bahar' ? stake : 0),
    };
    return { ok: true, roundId: round.roundId };
  }

  private settlePredictionSlot(
    gameId: 'colour_game' | 'number_game',
    finishedSlot: number,
    nextSlot: number,
    secondsLeft: number
  ): SignedReceipt[] {
    const prevRound = gameId === 'colour_game' ? this.colourRound : this.numberRound;
    const bets = this.predictionBets.get(prevRound.roundId) || [];
    const { winningNumber, winningColour } = computePredictionCandidateOutcome(gameId, finishedSlot, bets);
    const seedReveal = buildPredictionSeedReveal(gameId, finishedSlot, winningNumber);
    const seedHash = sha256Hex(seedReveal);

    const receipts: SignedReceipt[] = [];
    for (const bet of bets) {
      let won = false;
      let multiplier = 0;
      if (bet.pick === 'crimson' || bet.pick === 'emerald' || bet.pick === 'violet') {
        if (bet.pick === winningColour) {
          won = true;
          multiplier = winningColour === 'violet' ? 4.5 : 2.0;
        }
      } else if (bet.pick === 'big') {
        if (winningNumber >= 5) {
          won = true;
          multiplier = 1.9;
        }
      } else if (bet.pick === 'small') {
        if (winningNumber < 5) {
          won = true;
          multiplier = 1.9;
        }
      } else if (/^[0-9]$/.test(bet.pick) && bet.pick === String(winningNumber)) {
        won = true;
        multiplier = 8.0;
      }

      const payout = won ? Math.round(bet.stake * multiplier) : 0;
      receipts.push(
        makeStandaloneReceipt({
          uid: bet.uid,
          action: `${gameId}_settle`,
          gameId,
          netCoins: payout,
          rankPointsDelta: won ? 15 : 2,
          won,
          summary: won
            ? `Won ${payout} coins on ${bet.pick.toUpperCase()} (Result: ${winningColour} #${winningNumber})`
            : `Round ${prevRound.roundId} settled on ${winningColour} #${winningNumber}`,
        })
      );
    }
    this.predictionBets.delete(prevRound.roundId);

    const settledSnapshot: NonNullable<PredictionRoundState['lastSettled']> = {
      roundId: prevRound.roundId,
      colour: winningColour,
      number: winningNumber,
      seedHash,
      seedReveal,
      settledAt: nextSlot * PREDICTION_ROUND_DURATION_MS,
    };

    const nextHistory: PredictionRoundHistoryItem[] = [
      {
        roundId: prevRound.roundId,
        colour: winningColour,
        number: winningNumber,
        seedHash,
        seedReveal,
      },
      ...prevRound.history,
    ].slice(0, 14);

    const nextNum = deterministicNumberForSlot(gameId, nextSlot);
    const nextSeedHash = sha256Hex(buildPredictionSeedReveal(gameId, nextSlot, nextNum));

    const nextRound: PredictionRoundState = {
      roundId: formatSlotRoundId(gameId, nextSlot),
      gameId,
      phase: secondsLeft <= 3 ? 'locked' : 'open',
      secondsLeft,
      roundDurationSec: PREDICTION_ROUND_DURATION_SEC,
      seedHash: nextSeedHash,
      poolTotals: {},
      lastSettled: settledSnapshot,
      history: nextHistory,
    };

    if (gameId === 'colour_game') this.colourRound = nextRound;
    else this.numberRound = nextRound;

    return receipts;
  }

  private settleAndarBaharSlot(finishedSlot: number, nextSlot: number, secondsLeft: number): SignedReceipt[] {
    const prevRound = this.andarBaharRound;
    const bets = this.andarBaharBets.get(prevRound.roundId) || [];
    let andarTotal = 0;
    let baharTotal = 0;
    for (const b of bets) {
      if (b.pick === 'andar') andarTotal += b.stake;
      else baharTotal += b.stake;
    }

    const targetSide: 'andar' | 'bahar' | undefined =
      andarTotal > baharTotal ? 'bahar' : baharTotal > andarTotal ? 'andar' : undefined;
    const deal = buildStandaloneAndarBaharDeal(finishedSlot, prevRound.joker, targetSide);

    const receipts: SignedReceipt[] = [];
    for (const bet of bets) {
      const won = bet.pick === deal.winningSide;
      const payout = won ? Math.round(bet.stake * 1.95) : 0;
      receipts.push(
        makeStandaloneReceipt({
          uid: bet.uid,
          action: 'andar_bahar_pool_settle',
          gameId: 'andar_bahar',
          netCoins: payout,
          rankPointsDelta: won ? 18 : 3,
          won,
          summary: won
            ? `Andar Bahar (${deal.joker.rank}${deal.joker.suit}): won +${payout} on ${deal.winningSide.toUpperCase()}`
            : `Andar Bahar (${deal.joker.rank}${deal.joker.suit}): matched on ${deal.winningSide.toUpperCase()}`,
        })
      );
    }
    this.andarBaharBets.delete(prevRound.roundId);

    const lastSettled = {
      roundId: prevRound.roundId,
      joker: deal.joker,
      firstSide: deal.firstSide,
      dealtCards: deal.dealtCards,
      winningSide: deal.winningSide,
      andarPoolCoins: andarTotal,
      baharPoolCoins: baharTotal,
      settledAt: nextSlot * PREDICTION_ROUND_DURATION_MS,
    };

    this.andarBaharRound = {
      roundId: formatSlotRoundId('andar_bahar', nextSlot),
      phase: secondsLeft <= 3 ? 'locked' : 'open',
      secondsLeft,
      roundDurationSec: PREDICTION_ROUND_DURATION_SEC,
      andarPoolCoins: 0,
      baharPoolCoins: 0,
      joker: slotJoker(nextSlot),
      lastSettled,
      history: [
        {
          roundId: prevRound.roundId,
          joker: deal.joker,
          winningSide: deal.winningSide,
          andarPoolCoins: andarTotal,
          baharPoolCoins: baharTotal,
        },
        ...prevRound.history,
      ].slice(0, 14),
    };

    return receipts;
  }

  private advanceCricket(nowMs: number) {
    const step = Math.floor(nowMs / 5000);
    const pollSecondsLeft = Math.max(1, 5 - Math.floor((nowMs % 5000) / 1000));
    if (step === this.lastCricketStepSlot) {
      this.cricketLive = { ...this.cricketLive, pollSecondsLeft };
      return;
    }
    this.lastCricketStepSlot = step;

    const outcomes = ['0', '1', '1', '2', '4', '6', 'W'] as const;
    const outcome = outcomes[hashSeedUint32(`cricket:${step}`) % outcomes.length];
    const m = this.cricketLive;
    const [wholeStr, ballStr] = m.overs.split('.');
    let whole = Number(wholeStr);
    let ball = Number(ballStr) + 1;
    if (ball >= 6) {
      whole += 1;
      ball = 0;
    }
    if (whole >= 20 || m.wickets >= 10 || m.runs >= m.target) {
      this.cricketLive = this.buildInitialCricketMatch(nowMs);
      return;
    }

    const runsScored = outcome === 'W' ? 0 : Number(outcome);
    const nextRuns = m.runs + runsScored;
    const nextWickets = outcome === 'W' ? m.wickets + 1 : m.wickets;
    const nextOvers = `${whole}.${ball}`;
    const totalBalls = whole * 6 + ball;
    const runRate = totalBalls > 0 ? ((nextRuns * 6) / totalBalls).toFixed(2) : '0.00';
    const remBalls = Math.max(1, 120 - totalBalls);
    const reqRate = (((m.target - nextRuns) * 6) / remBalls).toFixed(2);
    const batsmen = m.batsmen.map((b) => {
      if (!b.onStrike) return runsScored % 2 === 1 ? { ...b, onStrike: true } : b;
      return {
        ...b,
        balls: b.balls + 1,
        runs: b.runs + runsScored,
        fours: b.fours + (outcome === '4' ? 1 : 0),
        sixes: b.sixes + (outcome === '6' ? 1 : 0),
        onStrike: runsScored % 2 === 1 ? false : true,
      };
    });

    const textMap: Record<string, string> = {
      '0': 'Dot ball! Tight seam delivery outside off stump.',
      '1': 'Quick single worked into the leg side.',
      '2': 'Driven into the gap at cover for a brisk couple.',
      '4': 'FOUR! Pierces the infield with surgical timing!',
      '6': 'MAXIMUM! Clean strike launched straight down the ground!',
      W: 'WICKET! Big edge carried cleanly through to the keeper!',
    };

    this.cricketLive = {
      ...m,
      overs: nextOvers,
      runs: nextRuns,
      wickets: nextWickets,
      runRate,
      reqRate,
      recentBalls: [...m.recentBalls.slice(-7), outcome],
      batsmen,
      commentary: [
        { id: `c_${step}`, over: nextOvers, text: textMap[outcome], outcome },
        ...m.commentary,
      ].slice(0, 10),
      pollId: `poll_${step.toString(36)}`,
      pollSecondsLeft,
    };
  }

  tick(nowMs = Date.now()): {
    colourRound: PredictionRoundState;
    numberRound: PredictionRoundState;
    andarBaharRound: AndarBaharRoundState;
    cricketLive: CricketLiveMatchState;
    settlements: SignedReceipt[];
  } {
    const nextSlot = Math.floor(nowMs / PREDICTION_ROUND_DURATION_MS);
    const secondsLeft = this.computeSecondsLeft(nowMs);
    const phase: 'open' | 'locked' = secondsLeft <= 3 ? 'locked' : 'open';
    const settlements: SignedReceipt[] = [];

    if (nextSlot > this.activeSlot) {
      const finishedSlot = nextSlot - 1;
      settlements.push(...this.settlePredictionSlot('colour_game', finishedSlot, nextSlot, secondsLeft));
      settlements.push(...this.settlePredictionSlot('number_game', finishedSlot, nextSlot, secondsLeft));
      settlements.push(...this.settleAndarBaharSlot(finishedSlot, nextSlot, secondsLeft));
      this.activeSlot = nextSlot;
    } else if (nextSlot < this.activeSlot) {
      this.activeSlot = nextSlot;
      this.colourRound = this.buildInitialPredictionRound('colour_game', nextSlot, secondsLeft);
      this.numberRound = this.buildInitialPredictionRound('number_game', nextSlot, secondsLeft);
      this.andarBaharRound = this.buildInitialAndarBaharRound(nextSlot, secondsLeft);
    } else {
      this.colourRound = { ...this.colourRound, secondsLeft, phase };
      this.numberRound = { ...this.numberRound, secondsLeft, phase };
      this.andarBaharRound = { ...this.andarBaharRound, secondsLeft, phase };
    }

    this.advanceCricket(nowMs);

    return {
      colourRound: this.colourRound,
      numberRound: this.numberRound,
      andarBaharRound: this.andarBaharRound,
      cricketLive: this.cricketLive,
      settlements,
    };
  }
}
