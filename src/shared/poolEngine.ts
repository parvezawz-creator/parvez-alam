export type PoolGroup = 'solid' | 'stripe';

export interface PoolBall {
  num: number; // 0 = cue, 1..7 = solid, 8 = black, 9..15 = stripe
  x: number;
  y: number;
  vx: number;
  vy: number;
  pocketed: boolean;
}

export interface PoolShotPlayback {
  id: string;
  seat: number;
  angle: number;
  power: number;
  cuePos: { x: number; y: number };
  preBalls: PoolBall[];
}

export interface PoolState {
  balls: PoolBall[];
  turnSeat: number;
  seatGroups: [PoolGroup | null, PoolGroup | null];
  ballInHand: boolean;
  isBreakShot: boolean;
  winnerSeat: number | null;
  shotCount: number;
  lastShot: PoolShotPlayback | null;
  lastEvent: string;
}

export const POOL_TABLE_W = 880;
export const POOL_TABLE_H = 480;
export const POOL_RAIL = 40;
export const POOL_BALL_R = 11.5;
export const POOL_HEAD_STRING_X = 240;

export const POOL_POCKETS: ReadonlyArray<{ x: number; y: number; r: number }> = [
  { x: 42, y: 42, r: 24 },
  { x: 440, y: 34, r: 22 },
  { x: 838, y: 42, r: 24 },
  { x: 42, y: 438, r: 24 },
  { x: 440, y: 446, r: 22 },
  { x: 838, y: 438, r: 24 },
];

export function createInitialPoolState(): PoolState {
  const balls: PoolBall[] = [
    { num: 0, x: 225, y: 240, vx: 0, vy: 0, pocketed: false },
  ];

  // Classic 8-ball triangle rack at (620, 240): 8 in center (row 2 col 1), corners 1 solid + 1 stripe
  const rackOrder = [
    1,
    9, 2,
    3, 8, 10,
    11, 4, 12, 5,
    6, 13, 14, 7, 15,
  ];
  const startX = 620;
  const startY = 240;
  const spacing = POOL_BALL_R * 2 + 0.8;
  const colStep = spacing * Math.cos(Math.PI / 6);

  let idx = 0;
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col <= row; col++) {
      const x = startX + row * colStep;
      const y = startY + (col - row / 2) * spacing;
      balls.push({
        num: rackOrder[idx++],
        x: Number(x.toFixed(2)),
        y: Number(y.toFixed(2)),
        vx: 0,
        vy: 0,
        pocketed: false,
      });
    }
  }

  return {
    balls,
    turnSeat: 0,
    seatGroups: [null, null],
    ballInHand: true,
    isBreakShot: true,
    winnerSeat: null,
    shotCount: 0,
    lastShot: null,
    lastEvent: 'Break shot! Place cue ball behind the line or drag back cue stick to break.',
  };
}

export function isValidCuePosition(
  balls: PoolBall[],
  x: number,
  y: number,
  isBreakShot: boolean
): boolean {
  const minX = POOL_RAIL + POOL_BALL_R + 2;
  const maxX = isBreakShot ? POOL_HEAD_STRING_X : POOL_TABLE_W - POOL_RAIL - POOL_BALL_R - 2;
  const minY = POOL_RAIL + POOL_BALL_R + 2;
  const maxY = POOL_TABLE_H - POOL_RAIL - POOL_BALL_R - 2;
  if (x < minX || x > maxX || y < minY || y > maxY) return false;
  for (const b of balls) {
    if (b.num === 0 || b.pocketed) continue;
    const dx = b.x - x;
    const dy = b.y - y;
    if (dx * dx + dy * dy < (POOL_BALL_R * 2 + 1) * (POOL_BALL_R * 2 + 1)) return false;
  }
  return true;
}

function findSafeRespot(balls: PoolBall[], prefX: number, prefY: number): { x: number; y: number } {
  for (let offset = 0; offset <= 240; offset += 14) {
    const candidates: Array<[number, number]> = offset === 0
      ? [[prefX, prefY]]
      : [[prefX + offset, prefY], [prefX - offset, prefY], [prefX, prefY + offset], [prefX, prefY - offset]];
    for (const [cx, cy] of candidates) {
      if (isValidCuePosition(balls, cx, cy, false)) {
        return { x: Number(cx.toFixed(2)), y: Number(cy.toFixed(2)) };
      }
    }
  }
  return { x: 225, y: 240 };
}

export function stepPoolBalls(balls: PoolBall[]): {
  pocketedNow: number[];
  firstHit: number | null;
  anyMoving: boolean;
} {
  const pocketedNow: number[] = [];
  let firstHit: number | null = null;
  const subSteps = 4;
  const dt = 1 / subSteps;
  const frictionPerSub = Math.pow(0.986, dt);

  for (let step = 0; step < subSteps; step++) {
    for (const b of balls) {
      if (b.pocketed) continue;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.vx *= frictionPerSub;
      b.vy *= frictionPerSub;

      for (const p of POOL_POCKETS) {
        const dx = b.x - p.x;
        const dy = b.y - p.y;
        if (dx * dx + dy * dy <= (p.r - 3) * (p.r - 3)) {
          b.pocketed = true;
          b.vx = 0;
          b.vy = 0;
          pocketedNow.push(b.num);
          break;
        }
      }
      if (b.pocketed) continue;

      const minX = POOL_RAIL + POOL_BALL_R;
      const maxX = POOL_TABLE_W - POOL_RAIL - POOL_BALL_R;
      const minY = POOL_RAIL + POOL_BALL_R;
      const maxY = POOL_TABLE_H - POOL_RAIL - POOL_BALL_R;

      if (b.x < minX) {
        b.x = minX;
        b.vx = Math.abs(b.vx) * 0.82;
      } else if (b.x > maxX) {
        b.x = maxX;
        b.vx = -Math.abs(b.vx) * 0.82;
      }
      if (b.y < minY) {
        b.y = minY;
        b.vy = Math.abs(b.vy) * 0.82;
      } else if (b.y > maxY) {
        b.y = maxY;
        b.vy = -Math.abs(b.vy) * 0.82;
      }
    }

    for (let i = 0; i < balls.length; i++) {
      const a = balls[i];
      if (a.pocketed) continue;
      for (let j = i + 1; j < balls.length; j++) {
        const b = balls[j];
        if (b.pocketed) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const distSq = dx * dx + dy * dy;
        const minDist = POOL_BALL_R * 2;
        if (distSq > 0 && distSq < minDist * minDist) {
          const dist = Math.sqrt(distSq);
          const nx = dx / dist;
          const ny = dy / dist;
          const overlap = (minDist - dist) / 2;
          a.x -= nx * overlap;
          a.y -= ny * overlap;
          b.x += nx * overlap;
          b.y += ny * overlap;

          if (firstHit === null) {
            if (a.num === 0) firstHit = b.num;
            else if (b.num === 0) firstHit = a.num;
          }

          const rvx = b.vx - a.vx;
          const rvy = b.vy - a.vy;
          const velAlongNormal = rvx * nx + rvy * ny;
          if (velAlongNormal < 0) {
            const restitution = 0.94;
            const jImpulse = (-(1 + restitution) * velAlongNormal) / 2;
            const impX = jImpulse * nx;
            const impY = jImpulse * ny;
            a.vx -= impX;
            a.vy -= impY;
            b.vx += impX;
            b.vy += impY;
          }
        }
      }
    }
  }

  let anyMoving = false;
  for (const b of balls) {
    if (b.pocketed) continue;
    if (b.vx * b.vx + b.vy * b.vy < 0.03) {
      b.vx = 0;
      b.vy = 0;
    } else {
      anyMoving = true;
    }
  }

  return { pocketedNow, firstHit, anyMoving };
}

function getBallGroup(num: number): PoolGroup | null {
  if (num >= 1 && num <= 7) return 'solid';
  if (num >= 9 && num <= 15) return 'stripe';
  return null;
}

export function executePoolShot(
  state: PoolState,
  seat: number,
  angle: number,
  power: number,
  shotId: string,
  cuePos?: { x: number; y: number }
): { ok: boolean; state?: PoolState; error?: string } {
  if (state.winnerSeat !== null) {
    return { ok: false, error: '8 Ball Pool match already finished.' };
  }
  if (seat !== state.turnSeat) {
    return { ok: false, error: 'Wait for your turn to take a shot.' };
  }
  if (!Number.isFinite(angle) || !Number.isFinite(power)) {
    return { ok: false, error: 'Invalid aim angle or shot power.' };
  }

  const preBalls: PoolBall[] = state.balls.map((b) => ({ ...b, vx: 0, vy: 0 }));
  const cueBall = preBalls.find((b) => b.num === 0)!;
  if (state.ballInHand && cuePos && Number.isFinite(cuePos.x) && Number.isFinite(cuePos.y)) {
    if (!isValidCuePosition(preBalls, cuePos.x, cuePos.y, state.isBreakShot)) {
      return {
        ok: false,
        error: state.isBreakShot
          ? 'Place cue ball cleanly behind the break line without overlapping balls.'
          : 'Cue ball placement overlaps another ball or rail.',
      };
    }
    cueBall.x = Number(cuePos.x.toFixed(2));
    cueBall.y = Number(cuePos.y.toFixed(2));
    cueBall.pocketed = false;
  }

  const clampedPower = Math.max(0.08, Math.min(1.0, Number(power.toFixed(3))));
  const speed = clampedPower * 25;
  const simBalls: PoolBall[] = preBalls.map((b) =>
    b.num === 0
      ? { ...b, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed }
      : { ...b }
  );

  let firstHit: number | null = null;
  const pocketedIds: number[] = [];

  for (let frame = 0; frame < 460; frame++) {
    const res = stepPoolBalls(simBalls);
    if (firstHit === null && res.firstHit !== null) firstHit = res.firstHit;
    if (res.pocketedNow.length > 0) pocketedIds.push(...res.pocketedNow);
    if (!res.anyMoving) break;
  }

  const nextBalls: PoolBall[] = simBalls.map((b) => ({
    ...b,
    x: Number(b.x.toFixed(2)),
    y: Number(b.y.toFixed(2)),
    vx: 0,
    vy: 0,
  }));

  const otherSeat = seat === 0 ? 1 : 0;
  const scratched = pocketedIds.includes(0);
  const eightPocketed = pocketedIds.includes(8);
  const seatGroup = state.seatGroups[seat];
  const remainingOwnBefore =
    seatGroup === null
      ? 7
      : state.balls.filter((b) => !b.pocketed && getBallGroup(b.num) === seatGroup).length;

  let nextGroups: [PoolGroup | null, PoolGroup | null] = [...state.seatGroups] as [PoolGroup | null, PoolGroup | null];
  let foul = false;
  const notes: string[] = [];

  if (scratched) {
    foul = true;
    notes.push('Cue ball scratched!');
  } else if (firstHit === null) {
    foul = true;
    notes.push('Foul: no ball hit!');
  } else if (!state.isBreakShot && seatGroup !== null) {
    const firstGroup = getBallGroup(firstHit);
    if (remainingOwnBefore > 0 && firstGroup !== seatGroup) {
      foul = true;
      notes.push(`Foul: hit wrong ball first (#${firstHit})!`);
    } else if (remainingOwnBefore === 0 && firstHit !== 8) {
      foul = true;
      notes.push('Foul: must hit the 8-Ball!');
    }
  }

  // Handle 8-ball pocketed
  let winnerSeat: number | null = null;
  if (eightPocketed) {
    if (state.isBreakShot) {
      // Re-spot 8-ball on break cleanly
      const eight = nextBalls.find((b) => b.num === 8)!;
      const spot = findSafeRespot(nextBalls, 620, 240);
      eight.pocketed = false;
      eight.x = spot.x;
      eight.y = spot.y;
      notes.push('8-Ball re-spotted from break!');
    } else if (foul || seatGroup === null || remainingOwnBefore > 0) {
      winnerSeat = otherSeat;
      notes.push(`8-Ball pocketed illegally — Seat ${otherSeat + 1} WINS!`);
    } else {
      winnerSeat = seat;
      notes.push(`Legal 8-Ball sink — Seat ${seat + 1} WINS!`);
    }
  }

  // Assign Solids vs Stripes on first legal post-break object pocket
  const objectPockets = pocketedIds.filter((n) => n !== 0 && n !== 8);
  if (winnerSeat === null && !foul && !state.isBreakShot && nextGroups[0] === null && objectPockets.length > 0) {
    const firstGrp = getBallGroup(objectPockets[0]);
    if (firstGrp) {
      nextGroups[seat] = firstGrp;
      nextGroups[otherSeat] = firstGrp === 'solid' ? 'stripe' : 'solid';
      notes.push(`Seat ${seat + 1} takes ${firstGrp.toUpperCase()}S!`);
    }
  }

  // Re-spot cue ball if scratched
  const cueAfter = nextBalls.find((b) => b.num === 0)!;
  if (scratched) {
    const spot = findSafeRespot(nextBalls, 225, 240);
    cueAfter.pocketed = false;
    cueAfter.x = spot.x;
    cueAfter.y = spot.y;
  }

  const pocketedOwn =
    nextGroups[seat] === null
      ? objectPockets.length > 0
      : objectPockets.some((n) => getBallGroup(n) === nextGroups[seat]);

  const keepTurn = winnerSeat === null && !foul && pocketedOwn;
  const nextTurnSeat = winnerSeat !== null ? seat : keepTurn ? seat : otherSeat;

  if (notes.length === 0) {
    notes.push(
      keepTurn
        ? `Great shot! Seat ${seat + 1} keeps the table.`
        : `Turn passed to Seat ${nextTurnSeat + 1}.`
    );
  } else if (winnerSeat === null && foul) {
    notes.push(`Seat ${nextTurnSeat + 1} gets Ball-in-Hand.`);
  }

  return {
    ok: true,
    state: {
      balls: nextBalls,
      turnSeat: nextTurnSeat,
      seatGroups: nextGroups,
      ballInHand: winnerSeat === null && foul,
      isBreakShot: false,
      winnerSeat,
      shotCount: state.shotCount + 1,
      lastShot: {
        id: shotId,
        seat,
        angle: Number(angle.toFixed(4)),
        power: clampedPower,
        cuePos: { x: cueBall.x, y: cueBall.y },
        preBalls,
      },
      lastEvent: notes.join(' '),
    },
  };
}
