import {
  CARROM_BASELINE_MAX_X,
  CARROM_BASELINE_MIN_X,
  CARROM_COIN_R,
  CARROM_POCKETS,
  CARROM_STRIKER_R,
  getCarromBaselineY,
  isCarromStrikerValid,
  type CarromState,
} from './carromEngine.ts';
import {
  applyChessMove,
  getLegalMovesForSquare,
  type ChessPieceType,
  type ChessState,
} from './chessEngine.ts';
import {
  getGlobalTrackIndex,
  LUDO_SAFE_GLOBAL_INDICES,
  type LudoState,
} from './ludoEngine.ts';
import {
  isValidCuePosition,
  POOL_BALL_R,
  POOL_HEAD_STRING_X,
  POOL_POCKETS,
  POOL_RAIL,
  POOL_TABLE_H,
  POOL_TABLE_W,
  type PoolBall,
  type PoolState,
} from './poolEngine.ts';

// ---------------------------------------------------------------------------
// 1. CHESS BOT (Tactical 2-ply Material + Check + Safety Evaluator)
// ---------------------------------------------------------------------------
const CHESS_PIECE_VALUE: Record<ChessPieceType, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 0,
};

function evaluateBoardMaterial(state: ChessState, perspectiveColor: 'w' | 'b'): number {
  let score = 0;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const piece = state.board[r][c];
      if (!piece) continue;
      let val = CHESS_PIECE_VALUE[piece.type];
      if (r >= 2 && r <= 5 && c >= 2 && c <= 5) {
        val += piece.type === 'p' || piece.type === 'n' ? 14 : 6;
      }
      if (r >= 3 && r <= 4 && c >= 3 && c <= 4) {
        val += 12;
      }
      score += piece.color === perspectiveColor ? val : -val;
    }
  }
  return score;
}

export function pickChessBotMove(
  state: ChessState
): { from: [number, number]; to: [number, number]; promotion?: ChessPieceType } | null {
  if (state.outcome !== 'ongoing') return null;
  const botColor = state.turn;
  const botSeat = botColor === 'w' ? 0 : 1;

  const candidates: Array<{
    from: [number, number];
    to: [number, number];
    promotion?: ChessPieceType;
    nextState: ChessState;
    quickScore: number;
  }> = [];

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const piece = state.board[r][c];
      if (!piece || piece.color !== botColor) continue;
      const targets = getLegalMovesForSquare(state, r, c);
      for (const [tr, tc] of targets) {
        const promo: ChessPieceType | undefined =
          piece.type === 'p' && (tr === 0 || tr === 7) ? 'q' : undefined;
        const applied = applyChessMove(state, botSeat, [r, c], [tr, tc], promo);
        if (!applied.ok || !applied.state) continue;
        if (applied.state.outcome === 'checkmate') {
          return { from: [r, c], to: [tr, tc], promotion: promo };
        }
        let quickScore = evaluateBoardMaterial(applied.state, botColor);
        if (applied.state.inCheck) quickScore += 30;
        if (piece.type === 'k' && Math.abs(tc - c) === 2) quickScore += 45;
        if (applied.state.outcome === 'stalemate' || applied.state.outcome === 'draw_insufficient') {
          quickScore -= 150;
        }
        candidates.push({ from: [r, c], to: [tr, tc], promotion: promo, nextState: applied.state, quickScore });
      }
    }
  }

  if (candidates.length === 0) return null;

  // Order top candidates first and perform shallow opponent best-reply lookahead
  candidates.sort((a, b) => b.quickScore - a.quickScore);
  const pool = candidates.slice(0, 18);

  let bestMove = pool[0];
  let bestFinalScore = -Infinity;
  const oppSeat = botSeat === 0 ? 1 : 0;
  const oppColor = botColor === 'w' ? 'b' : 'w';

  for (const cand of pool) {
    let worstForBot = cand.quickScore;
    if (cand.nextState.outcome === 'ongoing') {
      let oppBest = -Infinity;
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const p = cand.nextState.board[r][c];
          if (!p || p.color !== oppColor) continue;
          const oppMoves = getLegalMovesForSquare(cand.nextState, r, c);
          for (const [tr, tc] of oppMoves) {
            const targetPiece = cand.nextState.board[tr][tc];
            // Always check captures, checks, or promotions cleanly
            if (!targetPiece && p.type !== 'p') continue;
            const oppPromo: ChessPieceType | undefined = p.type === 'p' && (tr === 0 || tr === 7) ? 'q' : undefined;
            const oppApplied = applyChessMove(cand.nextState, oppSeat, [r, c], [tr, tc], oppPromo);
            if (!oppApplied.ok || !oppApplied.state) continue;
            if (oppApplied.state.outcome === 'checkmate') {
              oppBest = 100000;
              break;
            }
            const evalOpp = -evaluateBoardMaterial(oppApplied.state, botColor);
            if (evalOpp > oppBest) oppBest = evalOpp;
          }
          if (oppBest >= 100000) break;
        }
        if (oppBest >= 100000) break;
      }
      if (oppBest > -Infinity) {
        worstForBot = -oppBest;
      }
    }
    const jitter = (Math.random() - 0.5) * 6;
    if (worstForBot + jitter > bestFinalScore) {
      bestFinalScore = worstForBot + jitter;
      bestMove = cand;
    }
  }

  return {
    from: bestMove.from,
    to: bestMove.to,
    promotion: bestMove.promotion,
  };
}

// ---------------------------------------------------------------------------
// 2. LUDO BOT
// ---------------------------------------------------------------------------
export function pickLudoBotToken(state: LudoState): number | null {
  if (state.phase !== 'await_move' || state.movableTokens.length === 0 || state.diceValue === null) {
    return null;
  }
  const color = state.playerColors[state.turnSeat];
  const dice = state.diceValue;
  const ownTokens = state.tokens[color];

  let bestIdx = state.movableTokens[0];
  let bestScore = -Infinity;

  for (const idx of state.movableTokens) {
    const curProg = ownTokens[idx];
    const nextProg = curProg === -1 ? 0 : curProg + dice;
    let score = 0;

    if (nextProg === 56) {
      score += 320;
    } else if (curProg === -1) {
      score += 95;
    } else if (nextProg >= 51) {
      score += 140 + nextProg;
    } else {
      const destGlobal = getGlobalTrackIndex(color, nextProg);
      if (destGlobal !== null) {
        if (LUDO_SAFE_GLOBAL_INDICES.has(destGlobal)) {
          score += 110;
        } else {
          // Check capture opportunity
          let captures = false;
          for (const oppColor of state.playerColors) {
            if (oppColor === color) continue;
            for (const oppProg of state.tokens[oppColor]) {
              if (getGlobalTrackIndex(oppColor, oppProg) === destGlobal) {
                captures = true;
                break;
              }
            }
          }
          if (captures) score += 240;
        }
      }
      const curGlobal = getGlobalTrackIndex(color, curProg);
      if (curGlobal !== null && LUDO_SAFE_GLOBAL_INDICES.has(curGlobal)) {
        score -= 22; // Slight reluctance to leave a star cell unless capturing/entering home
      }
      score += nextProg * 1.4;
    }

    score += Math.random() * 4;
    if (score > bestScore) {
      bestScore = score;
      bestIdx = idx;
    }
  }

  return bestIdx;
}

// ---------------------------------------------------------------------------
// 3. CARROM BOT
// ---------------------------------------------------------------------------
function isSegmentBlocked(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  obstacles: Array<{ x: number; y: number }>,
  clearance: number
): boolean {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1) return false;
  for (const ob of obstacles) {
    const t = ((ob.x - ax) * dx + (ob.y - ay) * dy) / lenSq;
    if (t <= 0.04 || t >= 0.96) continue;
    const px = ax + t * dx;
    const py = ay + t * dy;
    const dist = Math.hypot(ob.x - px, ob.y - py);
    if (dist < clearance) return true;
  }
  return false;
}

export function pickCarromBotShot(
  state: CarromState,
  seat: number
): { strikerX: number; angle: number; power: number } {
  const ownColor = seat === 0 ? 'white' : 'black';
  const sy = getCarromBaselineY(seat);

  const validXs: number[] = [];
  for (let x = CARROM_BASELINE_MIN_X; x <= CARROM_BASELINE_MAX_X; x += 24) {
    if (isCarromStrikerValid(state.pucks, seat, x)) validXs.push(x);
  }
  if (validXs.length === 0) validXs.push(300);

  const activePucks = state.pucks.filter((p) => !p.pocketed);
  const targets = activePucks.filter((p) => p.color === ownColor || p.color === 'queen');
  const pool = targets.length > 0 ? targets : activePucks;

  let bestShot = {
    strikerX: validXs[Math.floor(validXs.length / 2)],
    angle: seat === 0 ? -Math.PI / 2 : Math.PI / 2,
    power: 0.82,
  };
  let bestScore = -Infinity;

  for (const sx of validXs) {
    for (const target of pool) {
      const others = activePucks
        .filter((p) => p.id !== target.id)
        .map((p) => ({ x: p.x, y: p.y }));

      for (const pocket of CARROM_POCKETS) {
        const pDx = pocket.x - target.x;
        const pDy = pocket.y - target.y;
        const pDist = Math.hypot(pDx, pDy);
        if (pDist < 1) continue;
        const ux = pDx / pDist;
        const uy = pDy / pDist;

        const ghostX = target.x - ux * (CARROM_COIN_R + CARROM_STRIKER_R);
        const ghostY = target.y - uy * (CARROM_COIN_R + CARROM_STRIKER_R);
        const sDx = ghostX - sx;
        const sDy = ghostY - sy;
        const sDist = Math.hypot(sDx, sDy);
        if (sDist < 12) continue;

        const sxu = sDx / sDist;
        const syu = sDy / sDist;
        const cutDot = sxu * ux + syu * uy;
        if (cutDot < 0.28) continue;

        const blocked =
          isSegmentBlocked(sx, sy, ghostX, ghostY, others, CARROM_STRIKER_R + CARROM_COIN_R - 2) ||
          isSegmentBlocked(target.x, target.y, pocket.x, pocket.y, others, CARROM_COIN_R * 2 - 2);

        let score = cutDot * 110 - sDist * 0.08 - pDist * 0.08;
        if (target.color === 'queen' && state.queenStatus === 'on_board') score += 16;
        if (state.queenStatus === 'pending_cover' && state.queenHolderSeat === seat && target.color === ownColor) {
          score += 50;
        }
        if (blocked) score -= 55;
        score += (Math.random() - 0.5) * 4;

        if (score > bestScore) {
          bestScore = score;
          bestShot = {
            strikerX: sx,
            angle: Math.atan2(sDy, sDx),
            power: Math.max(0.55, Math.min(0.95, 0.52 + (sDist + pDist) / 950)),
          };
        }
      }
    }
  }

  return bestShot;
}

// ---------------------------------------------------------------------------
// 4. 8 BALL POOL BOT
// ---------------------------------------------------------------------------
function getPoolTargetBalls(state: PoolState, seat: number): PoolBall[] {
  const grp = state.seatGroups[seat];
  const active = state.balls.filter((b) => b.num > 0 && !b.pocketed);
  if (grp === 'solid') {
    const solids = active.filter((b) => b.num >= 1 && b.num <= 7);
    return solids.length > 0 ? solids : active.filter((b) => b.num === 8);
  }
  if (grp === 'stripe') {
    const stripes = active.filter((b) => b.num >= 9 && b.num <= 15);
    return stripes.length > 0 ? stripes : active.filter((b) => b.num === 8);
  }
  return active.filter((b) => b.num !== 8);
}

export function pickPoolBotShot(
  state: PoolState,
  seat: number
): { angle: number; power: number; cuePos?: { x: number; y: number } } {
  if (state.isBreakShot) {
    return {
      angle: 0.015,
      power: 0.94,
      cuePos: { x: 225, y: 240 },
    };
  }

  const cueBall = state.balls.find((b) => b.num === 0)!;
  const targets = getPoolTargetBalls(state, seat);
  const activeOther = state.balls.filter((b) => b.num > 0 && !b.pocketed);

  const cueCandidates: Array<{ x: number; y: number }> = [];
  if (state.ballInHand) {
    const maxX = state.isBreakShot ? POOL_HEAD_STRING_X - 4 : POOL_TABLE_W - POOL_RAIL - 40;
    for (let x = POOL_RAIL + 50; x <= maxX; x += 85) {
      for (let y = POOL_RAIL + 50; y <= POOL_TABLE_H - POOL_RAIL - 50; y += 75) {
        if (isValidCuePosition(state.balls, x, y, state.isBreakShot)) {
          cueCandidates.push({ x, y });
        }
      }
    }
  }
  if (cueCandidates.length === 0) {
    cueCandidates.push({ x: cueBall.x, y: cueBall.y });
  }

  let bestAngle = 0;
  let bestPower = 0.72;
  let bestCuePos: { x: number; y: number } | undefined = state.ballInHand ? cueCandidates[0] : undefined;
  let bestScore = -Infinity;

  for (const cp of cueCandidates) {
    for (const target of targets) {
      const others = activeOther
        .filter((b) => b.num !== target.num)
        .map((b) => ({ x: b.x, y: b.y }));

      for (const pocket of POOL_POCKETS) {
        const pDx = pocket.x - target.x;
        const pDy = pocket.y - target.y;
        const pDist = Math.hypot(pDx, pDy);
        if (pDist < 1) continue;
        const ux = pDx / pDist;
        const uy = pDy / pDist;

        const ghostX = target.x - ux * (POOL_BALL_R * 2);
        const ghostY = target.y - uy * (POOL_BALL_R * 2);
        const cDx = ghostX - cp.x;
        const cDy = ghostY - cp.y;
        const cDist = Math.hypot(cDx, cDy);
        if (cDist < 10) continue;

        const cxu = cDx / cDist;
        const cyu = cDy / cDist;
        const cutDot = cxu * ux + cyu * uy;
        if (cutDot < 0.22) continue;

        const blocked =
          isSegmentBlocked(cp.x, cp.y, ghostX, ghostY, others, POOL_BALL_R * 1.95) ||
          isSegmentBlocked(target.x, target.y, pocket.x, pocket.y, others, POOL_BALL_R * 1.9);

        let score = cutDot * 120 - cDist * 0.06 - pDist * 0.06;
        if (blocked) score -= 70;
        score += (Math.random() - 0.5) * 4;

        if (score > bestScore) {
          bestScore = score;
          bestAngle = Math.atan2(cDy, cDx);
          bestPower = Math.max(0.45, Math.min(0.92, 0.45 + (cDist + pDist) / 1150));
          bestCuePos = state.ballInHand ? cp : undefined;
        }
      }
    }
  }

  // Fallback: direct hit on closest legal ball if all pockets were awkwardly blocked
  if (bestScore === -Infinity && targets.length > 0) {
    const cp = cueCandidates[0];
    const t = targets[0];
    bestAngle = Math.atan2(t.y - cp.y, t.x - cp.x);
    bestPower = 0.72;
    bestCuePos = state.ballInHand ? cp : undefined;
  }

  return {
    angle: bestAngle,
    power: bestPower,
    cuePos: bestCuePos,
  };
}
