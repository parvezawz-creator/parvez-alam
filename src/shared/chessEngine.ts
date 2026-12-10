export type ChessColor = 'w' | 'b';
export type ChessPieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';

export interface ChessPiece {
  type: ChessPieceType;
  color: ChessColor;
}

export interface ChessMoveRecord {
  from: [number, number];
  to: [number, number];
  piece: ChessPiece;
  captured?: ChessPiece;
  promotion?: ChessPieceType;
  notation: string;
}

export interface ChessState {
  board: (ChessPiece | null)[][];
  turn: ChessColor;
  castling: { wK: boolean; wQ: boolean; bK: boolean; bQ: boolean };
  enPassant: [number, number] | null;
  capturedByWhite: ChessPiece[];
  capturedByBlack: ChessPiece[];
  moveHistory: ChessMoveRecord[];
  lastMove: { from: [number, number]; to: [number, number] } | null;
  inCheck: ChessColor | null;
  outcome: 'ongoing' | 'checkmate' | 'stalemate' | 'draw_insufficient' | 'resigned';
  winnerSeat: number | null;
  resignedSeat?: number;
  lastEvent: string;
}

export function createInitialChessState(): ChessState {
  const emptyRow = (): (ChessPiece | null)[] => Array(8).fill(null);
  const backRank = (color: ChessColor): ChessPiece[] => [
    { type: 'r', color },
    { type: 'n', color },
    { type: 'b', color },
    { type: 'q', color },
    { type: 'k', color },
    { type: 'b', color },
    { type: 'n', color },
    { type: 'r', color },
  ];
  const pawnRank = (color: ChessColor): ChessPiece[] =>
    Array.from({ length: 8 }, () => ({ type: 'p', color }));

  const board: (ChessPiece | null)[][] = [
    backRank('b'),
    pawnRank('b'),
    emptyRow(),
    emptyRow(),
    emptyRow(),
    emptyRow(),
    pawnRank('w'),
    backRank('w'),
  ];

  return {
    board,
    turn: 'w',
    castling: { wK: true, wQ: true, bK: true, bQ: true },
    enPassant: null,
    capturedByWhite: [],
    capturedByBlack: [],
    moveHistory: [],
    lastMove: null,
    inCheck: null,
    outcome: 'ongoing',
    winnerSeat: null,
    lastEvent: 'White moves first. Tap a piece to inspect legal squares.',
  };
}

function cloneBoard(board: (ChessPiece | null)[][]): (ChessPiece | null)[][] {
  return board.map((row) => row.map((cell) => (cell ? { ...cell } : null)));
}

function inBounds(r: number, c: number): boolean {
  return r >= 0 && r < 8 && c >= 0 && c < 8;
}

function squareName(r: number, c: number): string {
  const files = 'abcdefgh';
  return `${files[c]}${8 - r}`;
}

export function findKing(board: (ChessPiece | null)[][], color: ChessColor): [number, number] | null {
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (p && p.color === color && p.type === 'k') return [r, c];
    }
  }
  return null;
}

export function isSquareAttacked(
  board: (ChessPiece | null)[][],
  targetR: number,
  targetC: number,
  byColor: ChessColor
): boolean {
  // Pawn attacks
  const pawnFromRow = byColor === 'w' ? targetR + 1 : targetR - 1;
  if (inBounds(pawnFromRow, targetC - 1)) {
    const p = board[pawnFromRow][targetC - 1];
    if (p && p.color === byColor && p.type === 'p') return true;
  }
  if (inBounds(pawnFromRow, targetC + 1)) {
    const p = board[pawnFromRow][targetC + 1];
    if (p && p.color === byColor && p.type === 'p') return true;
  }

  // Knight attacks
  const knightSteps = [
    [-2, -1], [-2, 1], [-1, -2], [-1, 2],
    [1, -2], [1, 2], [2, -1], [2, 1],
  ];
  for (const [dr, dc] of knightSteps) {
    const nr = targetR + dr;
    const nc = targetC + dc;
    if (inBounds(nr, nc)) {
      const p = board[nr][nc];
      if (p && p.color === byColor && p.type === 'n') return true;
    }
  }

  // Orthogonal (Rook / Queen)
  const ortho = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  for (const [dr, dc] of ortho) {
    let nr = targetR + dr;
    let nc = targetC + dc;
    while (inBounds(nr, nc)) {
      const p = board[nr][nc];
      if (p) {
        if (p.color === byColor && (p.type === 'r' || p.type === 'q')) return true;
        break;
      }
      nr += dr;
      nc += dc;
    }
  }

  // Diagonal (Bishop / Queen)
  const diag = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  for (const [dr, dc] of diag) {
    let nr = targetR + dr;
    let nc = targetC + dc;
    while (inBounds(nr, nc)) {
      const p = board[nr][nc];
      if (p) {
        if (p.color === byColor && (p.type === 'b' || p.type === 'q')) return true;
        break;
      }
      nr += dr;
      nc += dc;
    }
  }

  // King adjacency
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const nr = targetR + dr;
      const nc = targetC + dc;
      if (inBounds(nr, nc)) {
        const p = board[nr][nc];
        if (p && p.color === byColor && p.type === 'k') return true;
      }
    }
  }

  return false;
}

export function isKingInCheck(board: (ChessPiece | null)[][], color: ChessColor): boolean {
  const kPos = findKing(board, color);
  if (!kPos) return false;
  return isSquareAttacked(board, kPos[0], kPos[1], color === 'w' ? 'b' : 'w');
}

function getPseudoMovesForSquare(state: ChessState, r: number, c: number): Array<[number, number]> {
  const piece = state.board[r]?.[c];
  if (!piece) return [];
  const moves: Array<[number, number]> = [];
  const enemy: ChessColor = piece.color === 'w' ? 'b' : 'w';

  if (piece.type === 'p') {
    const dir = piece.color === 'w' ? -1 : 1;
    const startRow = piece.color === 'w' ? 6 : 1;
    if (inBounds(r + dir, c) && !state.board[r + dir][c]) {
      moves.push([r + dir, c]);
      if (r === startRow && !state.board[r + 2 * dir][c]) {
        moves.push([r + 2 * dir, c]);
      }
    }
    for (const dc of [-1, 1]) {
      const nr = r + dir;
      const nc = c + dc;
      if (!inBounds(nr, nc)) continue;
      const target = state.board[nr][nc];
      if (target && target.color === enemy) {
        moves.push([nr, nc]);
      } else if (state.enPassant && state.enPassant[0] === nr && state.enPassant[1] === nc) {
        moves.push([nr, nc]);
      }
    }
  } else if (piece.type === 'n') {
    const steps = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
    for (const [dr, dc] of steps) {
      const nr = r + dr;
      const nc = c + dc;
      if (inBounds(nr, nc) && state.board[nr][nc]?.color !== piece.color) {
        moves.push([nr, nc]);
      }
    }
  } else if (piece.type === 'b' || piece.type === 'r' || piece.type === 'q') {
    const dirs: Array<[number, number]> = [];
    if (piece.type === 'b' || piece.type === 'q') dirs.push([-1, -1], [-1, 1], [1, -1], [1, 1]);
    if (piece.type === 'r' || piece.type === 'q') dirs.push([-1, 0], [1, 0], [0, -1], [0, 1]);
    for (const [dr, dc] of dirs) {
      let nr = r + dr;
      let nc = c + dc;
      while (inBounds(nr, nc)) {
        const occ = state.board[nr][nc];
        if (!occ) {
          moves.push([nr, nc]);
        } else {
          if (occ.color === enemy) moves.push([nr, nc]);
          break;
        }
        nr += dr;
        nc += dc;
      }
    }
  } else if (piece.type === 'k') {
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const nr = r + dr;
        const nc = c + dc;
        if (inBounds(nr, nc) && state.board[nr][nc]?.color !== piece.color) {
          moves.push([nr, nc]);
        }
      }
    }
    // Castling
    const homeRow = piece.color === 'w' ? 7 : 0;
    if (r === homeRow && c === 4 && !isKingInCheck(state.board, piece.color)) {
      const canK = piece.color === 'w' ? state.castling.wK : state.castling.bK;
      if (
        canK &&
        !state.board[homeRow][5] &&
        !state.board[homeRow][6] &&
        state.board[homeRow][7]?.type === 'r' &&
        state.board[homeRow][7]?.color === piece.color &&
        !isSquareAttacked(state.board, homeRow, 5, enemy) &&
        !isSquareAttacked(state.board, homeRow, 6, enemy)
      ) {
        moves.push([homeRow, 6]);
      }
      const canQ = piece.color === 'w' ? state.castling.wQ : state.castling.bQ;
      if (
        canQ &&
        !state.board[homeRow][3] &&
        !state.board[homeRow][2] &&
        !state.board[homeRow][1] &&
        state.board[homeRow][0]?.type === 'r' &&
        state.board[homeRow][0]?.color === piece.color &&
        !isSquareAttacked(state.board, homeRow, 3, enemy) &&
        !isSquareAttacked(state.board, homeRow, 2, enemy)
      ) {
        moves.push([homeRow, 2]);
      }
    }
  }

  return moves;
}

function applyRawMoveToBoard(
  board: (ChessPiece | null)[][],
  fromR: number,
  fromC: number,
  toR: number,
  toC: number,
  enPassant: [number, number] | null,
  promotion?: ChessPieceType
): { nextBoard: (ChessPiece | null)[][]; captured: ChessPiece | undefined; castled: 'K' | 'Q' | null; promotedTo?: ChessPieceType } {
  const nextBoard = cloneBoard(board);
  const piece = nextBoard[fromR][fromC]!;
  let captured = nextBoard[toR][toC] || undefined;
  let castled: 'K' | 'Q' | null = null;
  let promotedTo: ChessPieceType | undefined;

  // En passant capture
  if (piece.type === 'p' && enPassant && toR === enPassant[0] && toC === enPassant[1] && !captured) {
    captured = nextBoard[fromR][toC] || undefined;
    nextBoard[fromR][toC] = null;
  }

  nextBoard[fromR][fromC] = null;
  if (piece.type === 'p' && (toR === 0 || toR === 7)) {
    const validPromo: ChessPieceType =
      promotion === 'r' || promotion === 'b' || promotion === 'n' ? promotion : 'q';
    promotedTo = validPromo;
    nextBoard[toR][toC] = { type: validPromo, color: piece.color };
  } else {
    nextBoard[toR][toC] = { ...piece };
  }

  // Castling rook shift
  if (piece.type === 'k' && Math.abs(toC - fromC) === 2) {
    if (toC === 6) {
      nextBoard[fromR][5] = nextBoard[fromR][7];
      nextBoard[fromR][7] = null;
      castled = 'K';
    } else if (toC === 2) {
      nextBoard[fromR][3] = nextBoard[fromR][0];
      nextBoard[fromR][0] = null;
      castled = 'Q';
    }
  }

  return { nextBoard, captured, castled, promotedTo };
}

export function getLegalMovesForSquare(state: ChessState, r: number, c: number): Array<[number, number]> {
  if (state.outcome !== 'ongoing') return [];
  const piece = state.board[r]?.[c];
  if (!piece || piece.color !== state.turn) return [];

  const pseudo = getPseudoMovesForSquare(state, r, c);
  return pseudo.filter(([toR, toC]) => {
    const { nextBoard } = applyRawMoveToBoard(state.board, r, c, toR, toC, state.enPassant);
    return !isKingInCheck(nextBoard, piece.color);
  });
}

function hasAnyLegalMove(state: ChessState, color: ChessColor): boolean {
  const probeState: ChessState = { ...state, turn: color, outcome: 'ongoing' };
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = probeState.board[r][c];
      if (p && p.color === color && getLegalMovesForSquare(probeState, r, c).length > 0) {
        return true;
      }
    }
  }
  return false;
}

function isInsufficientMaterial(board: (ChessPiece | null)[][]): boolean {
  const nonKings: ChessPiece[] = [];
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (p && p.type !== 'k') nonKings.push(p);
    }
  }
  if (nonKings.length === 0) return true;
  if (nonKings.length === 1 && (nonKings[0].type === 'n' || nonKings[0].type === 'b')) return true;
  return false;
}

export function applyChessMove(
  state: ChessState,
  seat: number,
  from: [number, number],
  to: [number, number],
  promotion?: ChessPieceType
): { ok: boolean; state?: ChessState; error?: string } {
  if (state.outcome !== 'ongoing') {
    return { ok: false, error: 'This chess match has already finished.' };
  }
  const seatColor: ChessColor = seat === 0 ? 'w' : 'b';
  if (state.turn !== seatColor) {
    return { ok: false, error: 'It is not your turn.' };
  }
  const [fromR, fromC] = from;
  const [toR, toC] = to;
  if (!inBounds(fromR, fromC) || !inBounds(toR, toC)) {
    return { ok: false, error: 'Square is out of board bounds.' };
  }

  const legal = getLegalMovesForSquare(state, fromR, fromC);
  if (!legal.some(([lr, lc]) => lr === toR && lc === toC)) {
    return { ok: false, error: 'Illegal chess move.' };
  }

  const movingPiece = state.board[fromR][fromC]!;
  const { nextBoard, captured, castled, promotedTo } = applyRawMoveToBoard(
    state.board,
    fromR,
    fromC,
    toR,
    toC,
    state.enPassant,
    promotion
  );

  // Update castling rights
  const nextCastling = { ...state.castling };
  if (movingPiece.type === 'k') {
    if (movingPiece.color === 'w') {
      nextCastling.wK = false;
      nextCastling.wQ = false;
    } else {
      nextCastling.bK = false;
      nextCastling.bQ = false;
    }
  }
  if (movingPiece.type === 'r') {
    if (fromR === 7 && fromC === 7) nextCastling.wK = false;
    if (fromR === 7 && fromC === 0) nextCastling.wQ = false;
    if (fromR === 0 && fromC === 7) nextCastling.bK = false;
    if (fromR === 0 && fromC === 0) nextCastling.bQ = false;
  }
  if (toR === 7 && toC === 7) nextCastling.wK = false;
  if (toR === 7 && toC === 0) nextCastling.wQ = false;
  if (toR === 0 && toC === 7) nextCastling.bK = false;
  if (toR === 0 && toC === 0) nextCastling.bQ = false;

  const nextEnPassant: [number, number] | null =
    movingPiece.type === 'p' && Math.abs(toR - fromR) === 2 ? [(fromR + toR) / 2, fromC] : null;

  const opponent: ChessColor = seatColor === 'w' ? 'b' : 'w';
  const opponentInCheck = isKingInCheck(nextBoard, opponent);

  const nextCapturedWhite = [...state.capturedByWhite];
  const nextCapturedBlack = [...state.capturedByBlack];
  if (captured) {
    if (seatColor === 'w') nextCapturedWhite.push(captured);
    else nextCapturedBlack.push(captured);
  }

  let notation = '';
  if (castled === 'K') notation = 'O-O';
  else if (castled === 'Q') notation = 'O-O-O';
  else {
    const pieceChar = movingPiece.type === 'p' ? '' : movingPiece.type.toUpperCase();
    notation = `${pieceChar}${squareName(fromR, fromC)}${captured ? 'x' : '→'}${squareName(toR, toC)}`;
    if (promotedTo) notation += `=${promotedTo.toUpperCase()}`;
  }

  const nextState: ChessState = {
    board: nextBoard,
    turn: opponent,
    castling: nextCastling,
    enPassant: nextEnPassant,
    capturedByWhite: nextCapturedWhite,
    capturedByBlack: nextCapturedBlack,
    moveHistory: [
      ...state.moveHistory,
      { from: [fromR, fromC], to: [toR, toC], piece: movingPiece, captured, promotion: promotedTo, notation },
    ],
    lastMove: { from: [fromR, fromC], to: [toR, toC] },
    inCheck: opponentInCheck ? opponent : null,
    outcome: 'ongoing',
    winnerSeat: null,
    lastEvent: `${seatColor === 'w' ? 'White' : 'Black'} played ${notation}`,
  };

  const oppHasMove = hasAnyLegalMove(nextState, opponent);
  if (!oppHasMove) {
    if (opponentInCheck) {
      nextState.outcome = 'checkmate';
      nextState.winnerSeat = seat;
      nextState.moveHistory[nextState.moveHistory.length - 1].notation += '#';
      nextState.lastEvent = `Checkmate! ${seatColor === 'w' ? 'White' : 'Black'} wins!`;
    } else {
      nextState.outcome = 'stalemate';
      nextState.winnerSeat = null;
      nextState.lastEvent = 'Stalemate — Match drawn! Entry coins refunded.';
    }
  } else if (isInsufficientMaterial(nextBoard)) {
    nextState.outcome = 'draw_insufficient';
    nextState.winnerSeat = null;
    nextState.lastEvent = 'Draw by insufficient material — Entry coins refunded.';
  } else if (opponentInCheck) {
    nextState.moveHistory[nextState.moveHistory.length - 1].notation += '+';
    nextState.lastEvent = `${seatColor === 'w' ? 'White' : 'Black'} played ${notation} — Check!`;
  }

  return { ok: true, state: nextState };
}
