export type PieceColor = 'w' | 'b';
export type PieceType = 'K' | 'Q' | 'R' | 'B' | 'N' | 'P';

export interface ChessPiece {
  color: PieceColor;
  type: PieceType;
}

export interface ChessMove {
  from: [number, number];
  to: [number, number];
  promotion?: PieceType;
  notation: string;
}

export interface ChessState {
  board: (ChessPiece | null)[][];
  turn: PieceColor;
  castling: { wK: boolean; wQ: boolean; bK: boolean; bQ: boolean };
  enPassant: [number, number] | null;
  history: string[];
  captured: { w: ChessPiece[]; b: ChessPiece[] };
  winner: PieceColor | 'draw' | null;
  inCheck: boolean;
}

const UNICODE_PIECES: Record<string, string> = {
  wK: '♔',
  wQ: '♕',
  wR: '♖',
  wB: '♗',
  wN: '♘',
  wP: '♙',
  bK: '♚',
  bQ: '♛',
  bR: '♜',
  bB: '♝',
  bN: '♞',
  bP: '♟',
};

export function pieceGlyph(p: ChessPiece): string {
  return UNICODE_PIECES[`${p.color}${p.type}`] || '';
}

export function createInitialChessState(): ChessState {
  const emptyRow = (): (ChessPiece | null)[] => Array(8).fill(null);
  const backRank: PieceType[] = ['R', 'N', 'B', 'Q', 'K', 'B', 'N', 'R'];
  const board: (ChessPiece | null)[][] = [
    backRank.map((type) => ({ color: 'b', type })),
    Array(8)
      .fill(null)
      .map(() => ({ color: 'b', type: 'P' })),
    emptyRow(),
    emptyRow(),
    emptyRow(),
    emptyRow(),
    Array(8)
      .fill(null)
      .map(() => ({ color: 'w', type: 'P' })),
    backRank.map((type) => ({ color: 'w', type })),
  ];
  return {
    board,
    turn: 'w',
    castling: { wK: true, wQ: true, bK: true, bQ: true },
    enPassant: null,
    history: [],
    captured: { w: [], b: [] },
    winner: null,
    inCheck: false,
  };
}

function cloneBoard(board: (ChessPiece | null)[][]): (ChessPiece | null)[][] {
  return board.map((r) => r.map((c) => (c ? { ...c } : null)));
}

function inBounds(r: number, c: number): boolean {
  return r >= 0 && r < 8 && c >= 0 && c < 8;
}

function pseudoMovesForSquare(
  board: (ChessPiece | null)[][],
  r: number,
  c: number,
  castling: ChessState['castling'],
  enPassant: [number, number] | null
): Array<[number, number]> {
  const piece = board[r][c];
  if (!piece) return [];
  const moves: Array<[number, number]> = [];
  const enemy: PieceColor = piece.color === 'w' ? 'b' : 'w';

  if (piece.type === 'P') {
    const dir = piece.color === 'w' ? -1 : 1;
    const startRow = piece.color === 'w' ? 6 : 1;
    if (inBounds(r + dir, c) && !board[r + dir][c]) {
      moves.push([r + dir, c]);
      if (r === startRow && !board[r + 2 * dir][c]) {
        moves.push([r + 2 * dir, c]);
      }
    }
    for (const dc of [-1, 1]) {
      const nr = r + dir;
      const nc = c + dc;
      if (!inBounds(nr, nc)) continue;
      if (board[nr][nc]?.color === enemy) {
        moves.push([nr, nc]);
      } else if (enPassant && enPassant[0] === nr && enPassant[1] === nc) {
        moves.push([nr, nc]);
      }
    }
    return moves;
  }

  if (piece.type === 'N') {
    const jumps = [
      [-2, -1],
      [-2, 1],
      [-1, -2],
      [-1, 2],
      [1, -2],
      [1, 2],
      [2, -1],
      [2, 1],
    ];
    for (const [dr, dc] of jumps) {
      const nr = r + dr;
      const nc = c + dc;
      if (inBounds(nr, nc) && board[nr][nc]?.color !== piece.color) {
        moves.push([nr, nc]);
      }
    }
    return moves;
  }

  if (piece.type === 'K') {
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const nr = r + dr;
        const nc = c + dc;
        if (inBounds(nr, nc) && board[nr][nc]?.color !== piece.color) {
          moves.push([nr, nc]);
        }
      }
    }
    // Castling candidates
    if (piece.color === 'w' && r === 7 && c === 4) {
      if (castling.wK && !board[7][5] && !board[7][6] && board[7][7]?.type === 'R') moves.push([7, 6]);
      if (castling.wQ && !board[7][3] && !board[7][2] && !board[7][1] && board[7][0]?.type === 'R') moves.push([7, 2]);
    }
    if (piece.color === 'b' && r === 0 && c === 4) {
      if (castling.bK && !board[0][5] && !board[0][6] && board[0][7]?.type === 'R') moves.push([0, 6]);
      if (castling.bQ && !board[0][3] && !board[0][2] && !board[0][1] && board[0][0]?.type === 'R') moves.push([0, 2]);
    }
    return moves;
  }

  const dirs: Array<[number, number]> = [];
  if (piece.type === 'R' || piece.type === 'Q') {
    dirs.push([-1, 0], [1, 0], [0, -1], [0, 1]);
  }
  if (piece.type === 'B' || piece.type === 'Q') {
    dirs.push([-1, -1], [-1, 1], [1, -1], [1, 1]);
  }
  for (const [dr, dc] of dirs) {
    let nr = r + dr;
    let nc = c + dc;
    while (inBounds(nr, nc)) {
      const target = board[nr][nc];
      if (!target) {
        moves.push([nr, nc]);
      } else {
        if (target.color === enemy) moves.push([nr, nc]);
        break;
      }
      nr += dr;
      nc += dc;
    }
  }
  return moves;
}

export function isSquareAttacked(board: (ChessPiece | null)[][], targetR: number, targetC: number, byColor: PieceColor): boolean {
  const dummyCastling = { wK: false, wQ: false, bK: false, bQ: false };
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (!p || p.color !== byColor) continue;
      const attacks = pseudoMovesForSquare(board, r, c, dummyCastling, null);
      if (attacks.some(([ar, ac]) => ar === targetR && ac === targetC)) {
        return true;
      }
    }
  }
  return false;
}

export function isKingInCheck(board: (ChessPiece | null)[][], color: PieceColor): boolean {
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (p && p.color === color && p.type === 'K') {
        return isSquareAttacked(board, r, c, color === 'w' ? 'b' : 'w');
      }
    }
  }
  return false;
}

export function getLegalMovesForSquare(state: ChessState, r: number, c: number): Array<[number, number]> {
  const piece = state.board[r][c];
  if (!piece || piece.color !== state.turn || state.winner) return [];
  const candidates = pseudoMovesForSquare(state.board, r, c, state.castling, state.enPassant);
  const enemy: PieceColor = piece.color === 'w' ? 'b' : 'w';

  return candidates.filter(([tr, tc]) => {
    // Prevent castling through or out of check
    if (piece.type === 'K' && Math.abs(tc - c) === 2) {
      if (isKingInCheck(state.board, piece.color)) return false;
      const midC = (c + tc) / 2;
      if (isSquareAttacked(state.board, r, midC, enemy)) return false;
    }
    const next = cloneBoard(state.board);
    next[tr][tc] = next[r][c];
    next[r][c] = null;
    if (piece.type === 'P' && state.enPassant && tr === state.enPassant[0] && tc === state.enPassant[1]) {
      next[r][tc] = null;
    }
    return !isKingInCheck(next, piece.color);
  });
}

function squareToAlgebraic(r: number, c: number): string {
  return `${'abcdefgh'[c]}${8 - r}`;
}

export function makeChessMove(state: ChessState, from: [number, number], to: [number, number]): ChessState {
  const [fr, fc] = from;
  const [tr, tc] = to;
  const piece = state.board[fr][fc];
  if (!piece) return state;

  const nextBoard = cloneBoard(state.board);
  const nextCaptured = { w: [...state.captured.w], b: [...state.captured.b] };
  let capturedPiece = nextBoard[tr][tc];

  // En passant capture
  if (piece.type === 'P' && state.enPassant && tr === state.enPassant[0] && tc === state.enPassant[1] && !capturedPiece) {
    capturedPiece = nextBoard[fr][tc];
    nextBoard[fr][tc] = null;
  }

  if (capturedPiece) {
    nextCaptured[piece.color].push(capturedPiece);
  }

  // Promotion to Queen automatically
  const movedPiece: ChessPiece =
    piece.type === 'P' && (tr === 0 || tr === 7) ? { color: piece.color, type: 'Q' } : { ...piece };

  nextBoard[tr][tc] = movedPiece;
  nextBoard[fr][fc] = null;

  // Castling rook move
  if (piece.type === 'K' && Math.abs(tc - fc) === 2) {
    if (tc === 6) {
      nextBoard[tr][5] = nextBoard[tr][7];
      nextBoard[tr][7] = null;
    } else if (tc === 2) {
      nextBoard[tr][3] = nextBoard[tr][0];
      nextBoard[tr][0] = null;
    }
  }

  const nextCastling = { ...state.castling };
  if (piece.type === 'K') {
    if (piece.color === 'w') {
      nextCastling.wK = false;
      nextCastling.wQ = false;
    } else {
      nextCastling.bK = false;
      nextCastling.bQ = false;
    }
  }
  if (piece.type === 'R') {
    if (fr === 7 && fc === 7) nextCastling.wK = false;
    if (fr === 7 && fc === 0) nextCastling.wQ = false;
    if (fr === 0 && fc === 7) nextCastling.bK = false;
    if (fr === 0 && fc === 0) nextCastling.bQ = false;
  }

  const nextEnPassant: [number, number] | null =
    piece.type === 'P' && Math.abs(tr - fr) === 2 ? [(fr + tr) / 2, fc] : null;

  const nextTurn: PieceColor = state.turn === 'w' ? 'b' : 'w';
  const inCheck = isKingInCheck(nextBoard, nextTurn);

  const prefix = piece.type === 'P' ? '' : piece.type;
  const captureSign = capturedPiece ? 'x' : '';
  const notation =
    piece.type === 'K' && Math.abs(tc - fc) === 2
      ? tc === 6
        ? 'O-O'
        : 'O-O-O'
      : `${prefix}${captureSign}${squareToAlgebraic(tr, tc)}${inCheck ? '+' : ''}`;

  const intermediate: ChessState = {
    board: nextBoard,
    turn: nextTurn,
    castling: nextCastling,
    enPassant: nextEnPassant,
    history: [...state.history, notation],
    captured: nextCaptured,
    winner: null,
    inCheck,
  };

  // Check if opponent has any legal moves
  let hasLegal = false;
  for (let r = 0; r < 8 && !hasLegal; r++) {
    for (let c = 0; c < 8 && !hasLegal; c++) {
      if (nextBoard[r][c]?.color === nextTurn && getLegalMovesForSquare(intermediate, r, c).length > 0) {
        hasLegal = true;
      }
    }
  }

  if (!hasLegal) {
    intermediate.winner = inCheck ? state.turn : 'draw';
  }
  return intermediate;
}

export function pickBotChessMove(state: ChessState): { from: [number, number]; to: [number, number] } | null {
  const values: Record<PieceType, number> = { P: 1, N: 3, B: 3.2, R: 5, Q: 9, K: 100 };
  const candidates: Array<{ from: [number, number]; to: [number, number]; score: number }> = [];

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = state.board[r][c];
      if (!p || p.color !== state.turn) continue;
      const moves = getLegalMovesForSquare(state, r, c);
      for (const [tr, tc] of moves) {
        let score = Math.random() * 0.4;
        const target = state.board[tr][tc];
        if (target) score += values[target.type] * 10;
        if (tr >= 2 && tr <= 5 && tc >= 2 && tc <= 5) score += 0.6;
        const next = makeChessMove(state, [r, c], [tr, tc]);
        if (next.winner === state.turn) score += 1000;
        if (next.inCheck) score += 2.5;
        candidates.push({ from: [r, c], to: [tr, tc], score });
      }
    }
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => b.score - a.score);
  return { from: candidates[0].from, to: candidates[0].to };
}
