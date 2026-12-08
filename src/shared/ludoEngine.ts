export const LUDO_SAFE_INDICES = new Set([0, 8, 13, 21, 26, 34, 39, 47]);

export interface LudoState {
  tokens: Record<number, number[]>; // seat -> 4 token progress (-1 yard, 0..51 track, 52..56 home stretch, 57 finished)
  lastDice: number | null;
  mustRoll: boolean;
  consecutiveSixes: number;
  lastEvent: string;
}

export function createInitialLudoState(): LudoState {
  return {
    tokens: {
      0: [-1, -1, -1, -1],
      1: [-1, -1, -1, -1],
      2: [-1, -1, -1, -1],
      3: [-1, -1, -1, -1],
    },
    lastDice: null,
    mustRoll: true,
    consecutiveSixes: 0,
    lastEvent: 'Match started. Seat 1 rolls first.',
  };
}

export function ludoGlobalTile(seat: number, progress: number): number | null {
  if (progress < 0 || progress >= 52) return null;
  const startOffsets = [0, 13, 26, 39];
  return (startOffsets[seat % 4] + progress) % 52;
}

export function getLegalLudoTokens(state: LudoState, seat: number, dice: number): number[] {
  const list = state.tokens[seat] || [-1, -1, -1, -1];
  const legal: number[] = [];
  for (let i = 0; i < 4; i++) {
    const pos = list[i];
    if (pos === -1 && dice === 6) {
      legal.push(i);
    } else if (pos >= 0 && pos + dice <= 57) {
      legal.push(i);
    }
  }
  return legal;
}

export function applyLudoMove(
  state: LudoState,
  seat: number,
  tokenIndex: number,
  playerCount: number
): { nextState: LudoState; nextTurnSeat: number; winnerSeat: number | null; error?: string } {
  if (state.mustRoll || state.lastDice === null) {
    return { nextState: state, nextTurnSeat: seat, winnerSeat: null, error: 'Roll dice before moving a token.' };
  }
  const dice = state.lastDice;
  const legal = getLegalLudoTokens(state, seat, dice);
  if (!legal.includes(tokenIndex)) {
    return { nextState: state, nextTurnSeat: seat, winnerSeat: null, error: 'Illegal token selection for current roll.' };
  }

  const nextTokens: Record<number, number[]> = {
    0: [...(state.tokens[0] || [-1, -1, -1, -1])],
    1: [...(state.tokens[1] || [-1, -1, -1, -1])],
    2: [...(state.tokens[2] || [-1, -1, -1, -1])],
    3: [...(state.tokens[3] || [-1, -1, -1, -1])],
  };

  const currentPos = nextTokens[seat][tokenIndex];
  const newPos = currentPos === -1 ? 0 : currentPos + dice;
  nextTokens[seat][tokenIndex] = newPos;

  let captured = false;
  const landedGlobal = ludoGlobalTile(seat, newPos);
  if (landedGlobal !== null && !LUDO_SAFE_INDICES.has(landedGlobal)) {
    for (let otherSeat = 0; otherSeat < playerCount; otherSeat++) {
      if (otherSeat === seat) continue;
      for (let j = 0; j < 4; j++) {
        const oppPos = nextTokens[otherSeat][j];
        const oppGlobal = ludoGlobalTile(otherSeat, oppPos);
        if (oppGlobal === landedGlobal) {
          nextTokens[otherSeat][j] = -1;
          captured = true;
        }
      }
    }
  }

  const won = nextTokens[seat].every((p) => p === 57);
  const bonusTurn = dice === 6 || captured || newPos === 57;
  const nextTurnSeat = won ? seat : bonusTurn ? seat : (seat + 1) % playerCount;

  const eventParts = [`Seat ${seat + 1} moved token #${tokenIndex + 1} (${dice})`];
  if (captured) eventParts.push('captured an opponent!');
  if (newPos === 57) eventParts.push('reached Home!');
  if (won) eventParts.push(`Seat ${seat + 1} WINS!`);

  return {
    nextState: {
      tokens: nextTokens,
      lastDice: null,
      mustRoll: !won,
      consecutiveSixes: bonusTurn && dice === 6 ? state.consecutiveSixes : 0,
      lastEvent: eventParts.join(' · '),
    },
    nextTurnSeat,
    winnerSeat: won ? seat : null,
  };
}
