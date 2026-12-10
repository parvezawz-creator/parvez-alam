export type LudoColor = 'red' | 'green' | 'yellow' | 'blue';

export interface LudoState {
  playerColors: LudoColor[];
  tokens: Record<LudoColor, [number, number, number, number]>; // -1 yard, 0..50 track, 51..55 home col, 56 home
  turnSeat: number;
  diceValue: number | null;
  phase: 'await_roll' | 'await_move' | 'finished';
  movableTokens: number[];
  consecutiveSixes: number;
  winnerSeat: number | null;
  rollCount: number;
  lastEvent: string;
}

export const LUDO_START_OFFSETS: Record<LudoColor, number> = {
  red: 0,
  green: 13,
  yellow: 26,
  blue: 39,
};

export const LUDO_SAFE_GLOBAL_INDICES = new Set<number>([0, 8, 13, 21, 26, 34, 39, 47]);

export const LUDO_OUTER_TRACK: ReadonlyArray<readonly [number, number]> = [
  [6, 1], [6, 2], [6, 3], [6, 4], [6, 5],
  [5, 6], [4, 6], [3, 6], [2, 6], [1, 6], [0, 6],
  [0, 7], [0, 8],
  [1, 8], [2, 8], [3, 8], [4, 8], [5, 8],
  [6, 9], [6, 10], [6, 11], [6, 12], [6, 13], [6, 14],
  [7, 14], [8, 14],
  [8, 13], [8, 12], [8, 11], [8, 10], [8, 9],
  [9, 8], [10, 8], [11, 8], [12, 8], [13, 8], [14, 8],
  [14, 7], [14, 6],
  [13, 6], [12, 6], [11, 6], [10, 6], [9, 6],
  [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0],
  [7, 0], [6, 0],
];

const HOME_COLUMNS: Record<LudoColor, ReadonlyArray<readonly [number, number]>> = {
  red: [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5]],
  green: [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7]],
  yellow: [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9]],
  blue: [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7]],
};

const HOME_CENTER_POS: Record<LudoColor, readonly [number, number]> = {
  red: [7, 6.25],
  green: [6.25, 7],
  yellow: [7, 7.75],
  blue: [7.75, 7],
};

const YARD_SPOTS: Record<LudoColor, ReadonlyArray<readonly [number, number]>> = {
  red: [[1.8, 1.8], [1.8, 3.2], [3.2, 1.8], [3.2, 3.2]],
  green: [[1.8, 10.8], [1.8, 12.2], [3.2, 10.8], [3.2, 12.2]],
  yellow: [[10.8, 10.8], [10.8, 12.2], [12.2, 10.8], [12.2, 12.2]],
  blue: [[10.8, 1.8], [10.8, 3.2], [12.2, 1.8], [12.2, 3.2]],
};

export function getLudoColorsForCount(playerCount: number): LudoColor[] {
  if (playerCount <= 2) return ['red', 'yellow'];
  if (playerCount === 3) return ['red', 'green', 'yellow'];
  return ['red', 'green', 'yellow', 'blue'];
}

export function createInitialLudoState(playerCount = 2): LudoState {
  const playerColors = getLudoColorsForCount(playerCount);
  return {
    playerColors,
    tokens: {
      red: [-1, -1, -1, -1],
      green: [-1, -1, -1, -1],
      yellow: [-1, -1, -1, -1],
      blue: [-1, -1, -1, -1],
    },
    turnSeat: 0,
    diceValue: null,
    phase: 'await_roll',
    movableTokens: [],
    consecutiveSixes: 0,
    winnerSeat: null,
    rollCount: 0,
    lastEvent: `${playerColors[0].toUpperCase()} rolls first! Roll a 6 to release a token.`,
  };
}

export function getTokenBoardCoord(color: LudoColor, progress: number, tokenIdx: number): [number, number] {
  if (progress < 0) {
    const pt = YARD_SPOTS[color][tokenIdx] ?? YARD_SPOTS[color][0];
    return [pt[0], pt[1]];
  }
  if (progress <= 50) {
    const globalIdx = (LUDO_START_OFFSETS[color] + progress) % 52;
    const pt = LUDO_OUTER_TRACK[globalIdx];
    return [pt[0], pt[1]];
  }
  if (progress <= 55) {
    const pt = HOME_COLUMNS[color][progress - 51];
    return [pt[0], pt[1]];
  }
  const pt = HOME_CENTER_POS[color];
  return [pt[0], pt[1]];
}

export function getGlobalTrackIndex(color: LudoColor, progress: number): number | null {
  if (progress < 0 || progress > 50) return null;
  return (LUDO_START_OFFSETS[color] + progress) % 52;
}

export function getMovableLudoTokens(tokens: readonly number[], dice: number): number[] {
  const movable: number[] = [];
  for (let i = 0; i < 4; i++) {
    const prog = tokens[i];
    if (prog === -1) {
      if (dice === 6) movable.push(i);
    } else if (prog < 56 && prog + dice <= 56) {
      movable.push(i);
    }
  }
  return movable;
}

function advanceTurnSeat(state: LudoState): number {
  return (state.turnSeat + 1) % state.playerColors.length;
}

export function rollLudoDice(
  state: LudoState,
  seat: number,
  playerCount: number,
  rngInt: (min: number, max: number) => number
): { ok: boolean; state?: LudoState; error?: string } {
  if (state.phase === 'finished') {
    return { ok: false, error: 'Ludo match already finished.' };
  }
  const activeColors =
    state.playerColors.length === playerCount ? state.playerColors : getLudoColorsForCount(playerCount);
  if (seat !== state.turnSeat) {
    return { ok: false, error: 'Wait for your turn to roll the dice.' };
  }
  if (state.phase !== 'await_roll') {
    return { ok: false, error: 'Select a highlighted token to move first.' };
  }

  const color = activeColors[seat];
  const dice = rngInt(1, 7);
  const nextSixes = dice === 6 ? state.consecutiveSixes + 1 : 0;

  if (nextSixes >= 3) {
    const nextSeat = (seat + 1) % activeColors.length;
    return {
      ok: true,
      state: {
        ...state,
        playerColors: activeColors,
        diceValue: dice,
        consecutiveSixes: 0,
        movableTokens: [],
        phase: 'await_roll',
        turnSeat: nextSeat,
        rollCount: state.rollCount + 1,
        lastEvent: `${color.toUpperCase()} rolled three 6s in a row — Turn forfeited! ${activeColors[nextSeat].toUpperCase()}'s turn.`,
      },
    };
  }

  const movable = getMovableLudoTokens(state.tokens[color], dice);
  if (movable.length === 0) {
    const nextSeat = (seat + 1) % activeColors.length;
    return {
      ok: true,
      state: {
        ...state,
        playerColors: activeColors,
        diceValue: dice,
        consecutiveSixes: 0,
        movableTokens: [],
        phase: 'await_roll',
        turnSeat: nextSeat,
        rollCount: state.rollCount + 1,
        lastEvent: `${color.toUpperCase()} rolled ${dice} with no valid moves. ${activeColors[nextSeat].toUpperCase()}'s turn.`,
      },
    };
  }

  return {
    ok: true,
    state: {
      ...state,
      playerColors: activeColors,
      diceValue: dice,
      consecutiveSixes: nextSixes,
      movableTokens: movable,
      phase: 'await_move',
      rollCount: state.rollCount + 1,
      lastEvent: `${color.toUpperCase()} rolled ${dice}! Tap a glowing token to move.`,
    },
  };
}

export function moveLudoToken(
  state: LudoState,
  seat: number,
  tokenIndex: number
): { ok: boolean; state?: LudoState; error?: string } {
  if (state.phase === 'finished') {
    return { ok: false, error: 'Match already completed.' };
  }
  if (seat !== state.turnSeat) {
    return { ok: false, error: 'Not your turn.' };
  }
  if (state.phase !== 'await_move' || state.diceValue === null) {
    return { ok: false, error: 'Roll the dice before moving a token.' };
  }
  if (!state.movableTokens.includes(tokenIndex)) {
    return { ok: false, error: 'That token cannot make a legal move.' };
  }

  const color = state.playerColors[seat];
  const dice = state.diceValue;
  const currentProg = state.tokens[color][tokenIndex];
  const nextProg = currentProg === -1 ? 0 : currentProg + dice;

  const nextTokens: LudoState['tokens'] = {
    red: [...state.tokens.red] as [number, number, number, number],
    green: [...state.tokens.green] as [number, number, number, number],
    yellow: [...state.tokens.yellow] as [number, number, number, number],
    blue: [...state.tokens.blue] as [number, number, number, number],
  };
  nextTokens[color][tokenIndex] = nextProg;

  // Check capture on non-safe squares
  let capturedInfo = '';
  let capturedOpponent = false;
  const landedGlobal = getGlobalTrackIndex(color, nextProg);
  if (landedGlobal !== null && !LUDO_SAFE_GLOBAL_INDICES.has(landedGlobal)) {
    for (const oppColor of state.playerColors) {
      if (oppColor === color) continue;
      for (let i = 0; i < 4; i++) {
        const oppGlobal = getGlobalTrackIndex(oppColor, nextTokens[oppColor][i]);
        if (oppGlobal === landedGlobal) {
          nextTokens[oppColor][i] = -1;
          capturedOpponent = true;
          capturedInfo = ` & captured ${oppColor.toUpperCase()}!`;
        }
      }
    }
  }

  const allHome = nextTokens[color].every((p) => p === 56);
  if (allHome) {
    return {
      ok: true,
      state: {
        ...state,
        tokens: nextTokens,
        phase: 'finished',
        movableTokens: [],
        winnerSeat: seat,
        lastEvent: `${color.toUpperCase()} brought all 4 tokens Home and WINS the pot!`,
      },
    };
  }

  const reachedHome = nextProg === 56;
  const bonusTurn = dice === 6 || capturedOpponent || reachedHome;
  const nextTurnSeat = bonusTurn ? seat : advanceTurnSeat(state);
  const nextColor = state.playerColors[nextTurnSeat];

  return {
    ok: true,
    state: {
      ...state,
      tokens: nextTokens,
      turnSeat: nextTurnSeat,
      phase: 'await_roll',
      movableTokens: [],
      consecutiveSixes: bonusTurn ? state.consecutiveSixes : 0,
      lastEvent: bonusTurn
        ? `${color.toUpperCase()} moved${capturedInfo}${reachedHome ? ' Home!' : ''} — Bonus Roll!`
        : `${color.toUpperCase()} moved (${dice}). ${nextColor.toUpperCase()}'s roll.`,
    },
  };
}
