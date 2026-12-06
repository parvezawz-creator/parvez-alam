export const CANDY_GRID_SIZE = 8;
export const CANDY_TYPE_COUNT = 6;

export interface CandyCascadeStep {
  clearedCount: number;
  points: number;
  comboLevel: number;
  clearedKeys: string[];
  boardAfter: number[][];
}

export interface CandySwapResult {
  valid: boolean;
  error?: string;
  board: number[][];
  steps: CandyCascadeStep[];
  totalPoints: number;
  maxRun: number;
  extraTurn: boolean;
}

export interface CandyDuelState {
  board: number[][];
  scores: [number, number];
  turnsLeft: [number, number];
  bonusUsedThisTurn: boolean;
  lastMove: {
    seat: number;
    from: [number, number];
    to: [number, number];
    points: number;
    comboCount: number;
    extraTurn: boolean;
  } | null;
  lastEvent: string;
}

export type RngIntFn = (min: number, maxExclusive: number) => number;

const defaultRng: RngIntFn = (min, maxExclusive) =>
  min + Math.floor(Math.random() * (maxExclusive - min));

export function cloneBoard(board: number[][]): number[][] {
  return board.map((row) => [...row]);
}

export function findMatchRuns(board: number[][]): {
  matchedKeys: Set<string>;
  maxRun: number;
} {
  const matchedKeys = new Set<string>();
  let maxRun = 0;

  // Horizontal runs
  for (let r = 0; r < CANDY_GRID_SIZE; r++) {
    let c = 0;
    while (c < CANDY_GRID_SIZE) {
      const val = board[r][c];
      let end = c + 1;
      while (end < CANDY_GRID_SIZE && board[r][end] === val) {
        end++;
      }
      const len = end - c;
      if (val >= 0 && len >= 3) {
        maxRun = Math.max(maxRun, len);
        for (let k = c; k < end; k++) {
          matchedKeys.add(`${r},${k}`);
        }
      }
      c = end;
    }
  }

  // Vertical runs
  for (let c = 0; c < CANDY_GRID_SIZE; c++) {
    let r = 0;
    while (r < CANDY_GRID_SIZE) {
      const val = board[r][c];
      let end = r + 1;
      while (end < CANDY_GRID_SIZE && board[end][c] === val) {
        end++;
      }
      const len = end - r;
      if (val >= 0 && len >= 3) {
        maxRun = Math.max(maxRun, len);
        for (let k = r; k < end; k++) {
          matchedKeys.add(`${k},${c}`);
        }
      }
      r = end;
    }
  }

  return { matchedKeys, maxRun };
}

export function findBestCandyMove(
  board: number[][]
): { r1: number; c1: number; r2: number; c2: number; estimatedMatches: number } | null {
  let best: { r1: number; c1: number; r2: number; c2: number; estimatedMatches: number } | null = null;
  const copy = cloneBoard(board);

  const trySwap = (r1: number, c1: number, r2: number, c2: number) => {
    if (copy[r1][c1] === copy[r2][c2]) return;
    const tmp = copy[r1][c1];
    copy[r1][c1] = copy[r2][c2];
    copy[r2][c2] = tmp;

    const { matchedKeys, maxRun } = findMatchRuns(copy);
    if (matchedKeys.size > 0) {
      const score = matchedKeys.size * 10 + (maxRun >= 4 ? 25 : 0);
      if (!best || score > best.estimatedMatches) {
        best = { r1, c1, r2, c2, estimatedMatches: score };
      }
    }

    copy[r2][c2] = copy[r1][c1];
    copy[r1][c1] = tmp;
  };

  for (let r = 0; r < CANDY_GRID_SIZE; r++) {
    for (let c = 0; c < CANDY_GRID_SIZE; c++) {
      if (c + 1 < CANDY_GRID_SIZE) trySwap(r, c, r, c + 1);
      if (r + 1 < CANDY_GRID_SIZE) trySwap(r, c, r + 1, c);
    }
  }
  return best;
}

export function createInitialCandyBoard(rng: RngIntFn = defaultRng): number[][] {
  for (let attempt = 0; attempt < 25; attempt++) {
    const board: number[][] = Array.from({ length: CANDY_GRID_SIZE }, () =>
      Array.from({ length: CANDY_GRID_SIZE }, () => 0)
    );

    for (let r = 0; r < CANDY_GRID_SIZE; r++) {
      for (let c = 0; c < CANDY_GRID_SIZE; c++) {
        const forbidden = new Set<number>();
        if (c >= 2 && board[r][c - 1] === board[r][c - 2]) forbidden.add(board[r][c - 1]);
        if (r >= 2 && board[r - 1][c] === board[r - 2][c]) forbidden.add(board[r - 1][c]);
        const choices: number[] = [];
        for (let t = 0; t < CANDY_TYPE_COUNT; t++) {
          if (!forbidden.has(t)) choices.push(t);
        }
        board[r][c] = choices[rng(0, choices.length)];
      }
    }

    if (findBestCandyMove(board)) {
      return board;
    }
  }
  // Fallback guaranteed board
  return [
    [0, 1, 2, 3, 4, 5, 0, 1],
    [2, 3, 4, 5, 0, 1, 2, 3],
    [0, 0, 1, 2, 3, 4, 5, 0],
    [1, 2, 0, 4, 5, 0, 1, 2],
    [3, 4, 5, 0, 1, 2, 3, 4],
    [5, 0, 1, 2, 3, 4, 5, 0],
    [1, 2, 3, 4, 5, 0, 1, 2],
    [4, 5, 0, 1, 2, 3, 4, 5],
  ];
}

export function resolveCandySwap(
  currentBoard: number[][],
  r1: number,
  c1: number,
  r2: number,
  c2: number,
  rng: RngIntFn = defaultRng
): CandySwapResult {
  if (
    r1 < 0 || r1 >= CANDY_GRID_SIZE || c1 < 0 || c1 >= CANDY_GRID_SIZE ||
    r2 < 0 || r2 >= CANDY_GRID_SIZE || c2 < 0 || c2 >= CANDY_GRID_SIZE
  ) {
    return { valid: false, error: 'Invalid board coordinates.', board: currentBoard, steps: [], totalPoints: 0, maxRun: 0, extraTurn: false };
  }
  if (Math.abs(r1 - r2) + Math.abs(c1 - c2) !== 1) {
    return { valid: false, error: 'Swap two adjacent candies.', board: currentBoard, steps: [], totalPoints: 0, maxRun: 0, extraTurn: false };
  }

  const work = cloneBoard(currentBoard);
  const tmp = work[r1][c1];
  work[r1][c1] = work[r2][c2];
  work[r2][c2] = tmp;

  let firstCheck = findMatchRuns(work);
  if (firstCheck.matchedKeys.size === 0) {
    return {
      valid: false,
      error: 'Swap must match 3 or more candies.',
      board: currentBoard,
      steps: [],
      totalPoints: 0,
      maxRun: 0,
      extraTurn: false,
    };
  }

  const steps: CandyCascadeStep[] = [];
  let totalPoints = 0;
  let overallMaxRun = firstCheck.maxRun;
  let comboLevel = 1;

  while (firstCheck.matchedKeys.size > 0) {
    overallMaxRun = Math.max(overallMaxRun, firstCheck.maxRun);
    const clearedKeys = Array.from(firstCheck.matchedKeys);
    const basePts = clearedKeys.length * 25;
    const bonusPts = firstCheck.maxRun >= 4 ? (firstCheck.maxRun - 3) * 50 : 0;
    const stepPoints = Math.round((basePts + bonusPts) * (1 + (comboLevel - 1) * 0.4));
    totalPoints += stepPoints;

    // Clear matched cells
    for (const key of clearedKeys) {
      const [rr, cc] = key.split(',').map(Number);
      work[rr][cc] = -1;
    }

    // Gravity drop & refill column by column
    for (let c = 0; c < CANDY_GRID_SIZE; c++) {
      let writeRow = CANDY_GRID_SIZE - 1;
      for (let r = CANDY_GRID_SIZE - 1; r >= 0; r--) {
        if (work[r][c] >= 0) {
          work[writeRow][c] = work[r][c];
          writeRow--;
        }
      }
      while (writeRow >= 0) {
        work[writeRow][c] = rng(0, CANDY_TYPE_COUNT);
        writeRow--;
      }
    }

    steps.push({
      clearedCount: clearedKeys.length,
      points: stepPoints,
      comboLevel,
      clearedKeys,
      boardAfter: cloneBoard(work),
    });

    comboLevel++;
    firstCheck = findMatchRuns(work);
  }

  // Ensure next turn always has at least 1 valid swap
  const finalBoard = findBestCandyMove(work) ? work : createInitialCandyBoard(rng);
  const extraTurn = overallMaxRun >= 4 || steps.length >= 3;

  return {
    valid: true,
    board: finalBoard,
    steps,
    totalPoints,
    maxRun: overallMaxRun,
    extraTurn,
  };
}

export function createInitialCandyDuelState(rng: RngIntFn = defaultRng): CandyDuelState {
  return {
    board: createInitialCandyBoard(rng),
    scores: [0, 0],
    turnsLeft: [8, 8],
    bonusUsedThisTurn: false,
    lastMove: null,
    lastEvent: '2-Player Candy Duel ready! Player 1 swaps first (8 turns each).',
  };
}
