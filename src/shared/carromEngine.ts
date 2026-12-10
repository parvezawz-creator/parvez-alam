export type CarromPuckColor = 'white' | 'black' | 'queen';

export interface CarromPuck {
  id: string;
  color: CarromPuckColor;
  x: number;
  y: number;
  vx: number;
  vy: number;
  pocketed: boolean;
}

export interface CarromShotPlayback {
  id: string;
  seat: number;
  strikerX: number;
  angle: number;
  power: number;
  prePucks: CarromPuck[];
}

export interface CarromState {
  pucks: CarromPuck[];
  turnSeat: number; // 0 = white coins (bottom baseline), 1 = black coins (top baseline)
  queenStatus: 'on_board' | 'pending_cover' | 'covered_0' | 'covered_1';
  queenHolderSeat: number | null;
  scores: [number, number];
  winnerSeat: number | null;
  shotCount: number;
  lastShot: CarromShotPlayback | null;
  lastEvent: string;
}

export const CARROM_BOARD_SIZE = 600;
export const CARROM_WALL = 36;
export const CARROM_COIN_R = 12.5;
export const CARROM_STRIKER_R = 16.5;
export const CARROM_POCKET_R = 23;
export const CARROM_BASELINE_MIN_X = 132;
export const CARROM_BASELINE_MAX_X = 468;
export const CARROM_POCKETS: ReadonlyArray<{ x: number; y: number }> = [
  { x: 56, y: 56 },
  { x: 544, y: 56 },
  { x: 56, y: 544 },
  { x: 544, y: 544 },
];

export function getCarromBaselineY(seat: number): number {
  return seat === 0 ? 486 : 114;
}

export function createInitialCarromState(): CarromState {
  const cx = 300;
  const cy = 300;
  const pucks: CarromPuck[] = [
    { id: 'queen', color: 'queen', x: cx, y: cy, vx: 0, vy: 0, pocketed: false },
  ];

  let wIdx = 1;
  let bIdx = 1;
  const pushCoin = (color: 'white' | 'black', x: number, y: number) => {
    const id = color === 'white' ? `w${wIdx++}` : `b${bIdx++}`;
    pucks.push({ id, color, x: Number(x.toFixed(2)), y: Number(y.toFixed(2)), vx: 0, vy: 0, pocketed: false });
  };

  // Inner ring: 6 coins alternating white & black
  const r1 = CARROM_COIN_R * 2 + 1.2;
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3 - Math.PI / 2;
    pushCoin(i % 2 === 0 ? 'white' : 'black', cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
  }

  // Outer ring: 12 coins (6 white, 6 black) completing 9 white + 9 black
  const r2 = r1 * 1.92;
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6 - Math.PI / 2;
    const color: 'white' | 'black' = i % 2 === 0 ? 'white' : 'black';
    pushCoin(color, cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
  }

  return {
    pucks,
    turnSeat: 0,
    queenStatus: 'on_board',
    queenHolderSeat: null,
    scores: [0, 0],
    winnerSeat: null,
    shotCount: 0,
    lastShot: null,
    lastEvent: 'Seat 1 (White) breaks! Slide striker and drag back to shoot.',
  };
}

export function isCarromStrikerValid(pucks: CarromPuck[], seat: number, strikerX: number): boolean {
  const sy = getCarromBaselineY(seat);
  const minDist = CARROM_COIN_R + CARROM_STRIKER_R + 1;
  for (const p of pucks) {
    if (p.pocketed) continue;
    const dx = p.x - strikerX;
    const dy = p.y - sy;
    if (dx * dx + dy * dy < minDist * minDist) return false;
  }
  return true;
}

function findFreeCenterSpot(pucks: CarromPuck[], radius: number): { x: number; y: number } {
  const cx = 300;
  const cy = 300;
  const candidates: Array<[number, number]> = [[cx, cy]];
  for (let ring = 1; ring <= 6; ring++) {
    const dist = ring * (radius * 2 + 2);
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      candidates.push([cx + Math.cos(a) * dist, cy + Math.sin(a) * dist]);
    }
  }
  for (const [x, y] of candidates) {
    const clear = pucks.every((p) => {
      if (p.pocketed) return true;
      const dx = p.x - x;
      const dy = p.y - y;
      return dx * dx + dy * dy >= (radius * 2 + 1) * (radius * 2 + 1);
    });
    if (clear) return { x: Number(x.toFixed(2)), y: Number(y.toFixed(2)) };
  }
  return { x: cx, y: cy };
}

interface SimBody {
  id: string;
  color: CarromPuckColor | 'striker';
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  mass: number;
  pocketed: boolean;
}

export function stepCarromBodies(bodies: SimBody[]): { pocketedNow: Array<CarromPuckColor | 'striker'>; anyMoving: boolean } {
  const pocketedNow: Array<CarromPuckColor | 'striker'> = [];
  const subSteps = 3;
  const dt = 1 / subSteps;
  const frictionPerSub = Math.pow(0.982, dt);

  for (let step = 0; step < subSteps; step++) {
    for (const b of bodies) {
      if (b.pocketed) continue;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.vx *= frictionPerSub;
      b.vy *= frictionPerSub;

      // Pocket check before wall rebound so corner shots sink cleanly
      for (const p of CARROM_POCKETS) {
        const dx = b.x - p.x;
        const dy = b.y - p.y;
        if (dx * dx + dy * dy <= (CARROM_POCKET_R - 2) * (CARROM_POCKET_R - 2)) {
          b.pocketed = true;
          b.vx = 0;
          b.vy = 0;
          pocketedNow.push(b.color);
          break;
        }
      }
      if (b.pocketed) continue;

      // Cushion bounces
      const minB = CARROM_WALL + b.r;
      const maxB = CARROM_BOARD_SIZE - CARROM_WALL - b.r;
      if (b.x < minB) {
        b.x = minB;
        b.vx = Math.abs(b.vx) * 0.8;
      } else if (b.x > maxB) {
        b.x = maxB;
        b.vx = -Math.abs(b.vx) * 0.8;
      }
      if (b.y < minB) {
        b.y = minB;
        b.vy = Math.abs(b.vy) * 0.8;
      } else if (b.y > maxB) {
        b.y = maxB;
        b.vy = -Math.abs(b.vy) * 0.8;
      }
    }

    // Circle-circle collisions
    for (let i = 0; i < bodies.length; i++) {
      const a = bodies[i];
      if (a.pocketed) continue;
      for (let j = i + 1; j < bodies.length; j++) {
        const b = bodies[j];
        if (b.pocketed) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const distSq = dx * dx + dy * dy;
        const minDist = a.r + b.r;
        if (distSq > 0 && distSq < minDist * minDist) {
          const dist = Math.sqrt(distSq);
          const nx = dx / dist;
          const ny = dy / dist;
          const overlap = minDist - dist;
          const totalMass = a.mass + b.mass;
          a.x -= nx * overlap * (b.mass / totalMass);
          a.y -= ny * overlap * (b.mass / totalMass);
          b.x += nx * overlap * (a.mass / totalMass);
          b.y += ny * overlap * (a.mass / totalMass);

          const rvx = b.vx - a.vx;
          const rvy = b.vy - a.vy;
          const velAlongNormal = rvx * nx + rvy * ny;
          if (velAlongNormal < 0) {
            const restitution = 0.88;
            const jImpulse = (-(1 + restitution) * velAlongNormal) / (1 / a.mass + 1 / b.mass);
            const impX = jImpulse * nx;
            const impY = jImpulse * ny;
            a.vx -= impX / a.mass;
            a.vy -= impY / a.mass;
            b.vx += impX / b.mass;
            b.vy += impY / b.mass;
          }
        }
      }
    }
  }

  let anyMoving = false;
  for (const b of bodies) {
    if (b.pocketed) continue;
    const spdSq = b.vx * b.vx + b.vy * b.vy;
    if (spdSq < 0.04) {
      b.vx = 0;
      b.vy = 0;
    } else {
      anyMoving = true;
    }
  }

  return { pocketedNow, anyMoving };
}

export function createCarromSimBodies(pucks: CarromPuck[], seat: number, strikerX: number, angle: number, power: number): SimBody[] {
  const speed = Math.max(2.5, Math.min(26, power * 26));
  const bodies: SimBody[] = pucks.map((p) => ({
    id: p.id,
    color: p.color,
    x: p.x,
    y: p.y,
    vx: 0,
    vy: 0,
    r: CARROM_COIN_R,
    mass: 1,
    pocketed: p.pocketed,
  }));
  bodies.push({
    id: 'striker',
    color: 'striker',
    x: strikerX,
    y: getCarromBaselineY(seat),
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed,
    r: CARROM_STRIKER_R,
    mass: 2.1,
    pocketed: false,
  });
  return bodies;
}

export function executeCarromShot(
  state: CarromState,
  seat: number,
  strikerX: number,
  angle: number,
  power: number,
  shotId: string
): { ok: boolean; state?: CarromState; error?: string } {
  if (state.winnerSeat !== null) {
    return { ok: false, error: 'Carrom match already finished.' };
  }
  if (seat !== state.turnSeat) {
    return { ok: false, error: 'Wait for your turn to shoot.' };
  }
  if (!Number.isFinite(strikerX) || !Number.isFinite(angle) || !Number.isFinite(power)) {
    return { ok: false, error: 'Invalid shot parameters.' };
  }

  const clampedX = Math.max(CARROM_BASELINE_MIN_X, Math.min(CARROM_BASELINE_MAX_X, Number(strikerX.toFixed(2))));
  const clampedPower = Math.max(0.1, Math.min(1.0, Number(power.toFixed(3))));
  if (!isCarromStrikerValid(state.pucks, seat, clampedX)) {
    return { ok: false, error: 'Move striker to a clear spot on your baseline.' };
  }

  const prePucks = state.pucks.map((p) => ({ ...p, vx: 0, vy: 0 }));
  const bodies = createCarromSimBodies(prePucks, seat, clampedX, angle, clampedPower);
  const pocketedThisShot: Array<CarromPuckColor | 'striker'> = [];

  for (let frame = 0; frame < 420; frame++) {
    const res = stepCarromBodies(bodies);
    if (res.pocketedNow.length > 0) pocketedThisShot.push(...res.pocketedNow);
    if (!res.anyMoving) break;
  }

  const nextPucks: CarromPuck[] = bodies
    .filter((b) => b.color !== 'striker')
    .map((b) => ({
      id: b.id,
      color: b.color as CarromPuckColor,
      x: Number(b.x.toFixed(2)),
      y: Number(b.y.toFixed(2)),
      vx: 0,
      vy: 0,
      pocketed: b.pocketed,
    }));

  const ownColor: 'white' | 'black' = seat === 0 ? 'white' : 'black';
  const strikerFoul = pocketedThisShot.includes('striker');
  const pocketedOwn = pocketedThisShot.filter((c) => c === ownColor).length;
  const pocketedQueen = pocketedThisShot.includes('queen');

  let nextQueenStatus = state.queenStatus;
  let nextQueenHolder = state.queenHolderSeat;
  const eventParts: string[] = [];

  if (strikerFoul) {
    eventParts.push('Striker foul! Penalty coin returned.');
    // Return 1 pocketed own coin to center if any
    const ret = nextPucks.find((p) => p.color === ownColor && p.pocketed);
    if (ret) {
      const spot = findFreeCenterSpot(nextPucks, CARROM_COIN_R);
      ret.pocketed = false;
      ret.x = spot.x;
      ret.y = spot.y;
    }
    if (nextQueenStatus === 'pending_cover' || pocketedQueen) {
      const q = nextPucks.find((p) => p.color === 'queen');
      if (q) {
        const spot = findFreeCenterSpot(nextPucks, CARROM_COIN_R);
        q.pocketed = false;
        q.x = spot.x;
        q.y = spot.y;
      }
      nextQueenStatus = 'on_board';
      nextQueenHolder = null;
    }
  } else {
    if (pocketedQueen) {
      if (pocketedOwn > 0) {
        nextQueenStatus = seat === 0 ? 'covered_0' : 'covered_1';
        nextQueenHolder = seat;
        eventParts.push('Queen pocketed & covered!');
      } else {
        nextQueenStatus = 'pending_cover';
        nextQueenHolder = seat;
        eventParts.push('Queen pocketed! Pocket your coin next shot to cover.');
      }
    } else if (nextQueenStatus === 'pending_cover' && nextQueenHolder === seat) {
      if (pocketedOwn > 0) {
        nextQueenStatus = seat === 0 ? 'covered_0' : 'covered_1';
        eventParts.push('Queen covered!');
      } else {
        // Failed to cover Queen -> return Queen to center
        const q = nextPucks.find((p) => p.color === 'queen');
        if (q) {
          const spot = findFreeCenterSpot(nextPucks, CARROM_COIN_R);
          q.pocketed = false;
          q.x = spot.x;
          q.y = spot.y;
        }
        nextQueenStatus = 'on_board';
        nextQueenHolder = null;
        eventParts.push('Queen cover missed — Queen returned to center.');
      }
    }
  }

  const whitePocketedTotal = nextPucks.filter((p) => p.color === 'white' && p.pocketed).length;
  const blackPocketedTotal = nextPucks.filter((p) => p.color === 'black' && p.pocketed).length;
  const nextScores: [number, number] = [
    whitePocketedTotal + (nextQueenStatus === 'covered_0' ? 3 : 0),
    blackPocketedTotal + (nextQueenStatus === 'covered_1' ? 3 : 0),
  ];

  // Win check: all 9 own coins pocketed (or opponent cleared all 9 opponent coins for you!)
  let winnerSeat: number | null = null;
  if (whitePocketedTotal === 9 && nextQueenStatus !== 'pending_cover') {
    winnerSeat = 0;
  } else if (blackPocketedTotal === 9 && nextQueenStatus !== 'pending_cover') {
    winnerSeat = 1;
  }

  const keepTurn =
    winnerSeat === null &&
    !strikerFoul &&
    (pocketedOwn > 0 || (pocketedQueen && nextQueenStatus === 'pending_cover'));
  const nextTurnSeat = winnerSeat !== null ? seat : keepTurn ? seat : seat === 0 ? 1 : 0;

  if (winnerSeat !== null) {
    eventParts.push(`${winnerSeat === 0 ? 'Seat 1 (White)' : 'Seat 2 (Black)'} cleared the board and WINS!`);
  } else if (eventParts.length === 0) {
    eventParts.push(
      pocketedOwn > 0
        ? `Pocketed ${pocketedOwn} ${ownColor} coin(s) — Bonus shot!`
        : `Turn passed to ${nextTurnSeat === 0 ? 'Seat 1 (White)' : 'Seat 2 (Black)'}.`
    );
  }

  return {
    ok: true,
    state: {
      pucks: nextPucks,
      turnSeat: nextTurnSeat,
      queenStatus: nextQueenStatus,
      queenHolderSeat: nextQueenHolder,
      scores: nextScores,
      winnerSeat,
      shotCount: state.shotCount + 1,
      lastShot: {
        id: shotId,
        seat,
        strikerX: clampedX,
        angle: Number(angle.toFixed(4)),
        power: clampedPower,
        prePucks,
      },
      lastEvent: eventParts.join(' '),
    },
  };
}
