import type {
  FantasyH2HLiveScore,
  FantasyH2HSquad,
  FantasyRole,
  RealCricketPlayerStat,
} from './types.ts';

export const FANTASY_MAX_PLAYERS = 11;
export const FANTASY_MAX_CREDITS = 100;
export const FANTASY_MAX_PER_TEAM = 7;

export const FANTASY_ROLE_LIMITS: Record<FantasyRole, { min: number; max: number }> = {
  WK: { min: 1, max: 4 },
  BAT: { min: 3, max: 6 },
  AR: { min: 1, max: 4 },
  BOWL: { min: 2, max: 6 },
};

/**
 * Computes official Dream11-style T20/Limited-Overs Fantasy Points from real match stats.
 */
export function computeDream11PlayerPoints(
  stats: Pick<
    RealCricketPlayerStat,
    'role' | 'playingXI' | 'runs' | 'balls' | 'fours' | 'sixes' | 'dismissed' | 'overs' | 'maidens' | 'wickets' | 'economyRate'
  >
): number {
  let pts = 0;

  if (stats.playingXI || stats.balls > 0 || stats.overs > 0) {
    pts += 4;
  }

  // Batting
  pts += stats.runs;
  pts += stats.fours * 1;
  pts += stats.sixes * 2;
  if (stats.runs >= 100) {
    pts += 16;
  } else if (stats.runs >= 50) {
    pts += 8;
  } else if (stats.runs >= 30) {
    pts += 4;
  }

  if (stats.dismissed && stats.runs === 0 && stats.role !== 'BOWL') {
    pts -= 2;
  }

  if (stats.balls >= 10 && stats.role !== 'BOWL') {
    const sr = (stats.runs / stats.balls) * 100;
    if (sr >= 170) pts += 6;
    else if (sr >= 150) pts += 4;
    else if (sr >= 130) pts += 2;
    else if (sr < 50) pts -= 6;
    else if (sr < 60) pts -= 4;
    else if (sr <= 70) pts -= 2;
  }

  // Bowling
  pts += stats.wickets * 25;
  pts += stats.maidens * 12;
  if (stats.wickets >= 5) pts += 16;
  else if (stats.wickets >= 4) pts += 8;
  else if (stats.wickets >= 3) pts += 4;

  if (stats.overs >= 2) {
    const econ = stats.economyRate;
    if (econ < 5) pts += 6;
    else if (econ < 6) pts += 4;
    else if (econ <= 7) pts += 2;
    else if (econ > 12) pts -= 6;
    else if (econ >= 11) pts -= 4;
    else if (econ >= 10) pts -= 2;
  }

  return pts;
}

export function getEffectiveRoleMins(pool: readonly RealCricketPlayerStat[]): Record<FantasyRole, number> {
  const available: Record<FantasyRole, number> = { WK: 0, BAT: 0, AR: 0, BOWL: 0 };
  for (const p of pool) available[p.role] += 1;
  return {
    WK: Math.min(FANTASY_ROLE_LIMITS.WK.min, available.WK),
    BAT: Math.min(FANTASY_ROLE_LIMITS.BAT.min, available.BAT),
    AR: Math.min(FANTASY_ROLE_LIMITS.AR.min, available.AR),
    BOWL: Math.min(FANTASY_ROLE_LIMITS.BOWL.min, available.BOWL),
  };
}

export function validateFantasySquad(
  playerIds: readonly string[],
  captainId: string,
  viceCaptainId: string,
  pool: readonly RealCricketPlayerStat[]
): { ok: boolean; error?: string; selected?: RealCricketPlayerStat[]; creditsUsed?: number } {
  const uniqueIds = Array.from(new Set(playerIds));
  if (uniqueIds.length !== FANTASY_MAX_PLAYERS) {
    return { ok: false, error: `Select exactly ${FANTASY_MAX_PLAYERS} unique players.` };
  }

  const byId = new Map(pool.map((p) => [p.id, p]));
  const selected = uniqueIds.map((id) => byId.get(id)).filter((p): p is RealCricketPlayerStat => Boolean(p));
  if (selected.length !== FANTASY_MAX_PLAYERS) {
    return { ok: false, error: 'Some selected players are not part of this match squad.' };
  }

  const creditsUsed = Number(selected.reduce((sum, p) => sum + p.credits, 0).toFixed(1));
  if (creditsUsed > FANTASY_MAX_CREDITS + 0.01) {
    return { ok: false, error: `Squad exceeds ${FANTASY_MAX_CREDITS}.0 credit limit (${creditsUsed.toFixed(1)} Cr).` };
  }

  const teamCounts = new Map<string, number>();
  for (const p of selected) {
    teamCounts.set(p.teamAbbr, (teamCounts.get(p.teamAbbr) || 0) + 1);
  }
  const distinctTeams = new Set(pool.map((p) => p.teamAbbr)).size;
  if (distinctTeams >= 2) {
    for (const [abbr, cnt] of teamCounts.entries()) {
      if (cnt > FANTASY_MAX_PER_TEAM) {
        return { ok: false, error: `Max ${FANTASY_MAX_PER_TEAM} players allowed from ${abbr} (Dream11 rule).` };
      }
    }
  }

  const roleCounts: Record<FantasyRole, number> = { WK: 0, BAT: 0, AR: 0, BOWL: 0 };
  for (const p of selected) roleCounts[p.role] += 1;
  const mins = getEffectiveRoleMins(pool);
  for (const role of ['WK', 'BAT', 'AR', 'BOWL'] as const) {
    if (roleCounts[role] < mins[role]) {
      return { ok: false, error: `Pick at least ${mins[role]} ${role} player(s).` };
    }
    if (roleCounts[role] > FANTASY_ROLE_LIMITS[role].max) {
      return { ok: false, error: `Max ${FANTASY_ROLE_LIMITS[role].max} ${role} players allowed.` };
    }
  }

  if (!uniqueIds.includes(captainId) || !uniqueIds.includes(viceCaptainId) || captainId === viceCaptainId) {
    return { ok: false, error: 'Pick two distinct players from your XI for Captain (2x) and Vice-Captain (1.5x).' };
  }

  return { ok: true, selected, creditsUsed };
}

export function formatPlayerStatLine(p: RealCricketPlayerStat): string {
  const parts: string[] = [];
  if (p.balls > 0 || p.runs > 0) {
    parts.push(`${p.runs}(${p.balls})`);
  }
  if (p.overs > 0 || p.wickets > 0) {
    parts.push(`${p.wickets}/${p.runsConceded} (${p.overs}ov)`);
  }
  if (parts.length === 0) {
    return p.playingXI ? 'In XI (+4)' : 'Yet to play';
  }
  return parts.join(' · ');
}

export function scoreFantasySquad(
  squad: FantasyH2HSquad,
  pool: readonly RealCricketPlayerStat[]
): FantasyH2HLiveScore {
  const byId = new Map(pool.map((p) => [p.id, p]));
  let totalPoints = 0;

  const breakdown = squad.playerIds.map((id) => {
    const p = byId.get(id);
    if (!p) {
      return {
        id,
        name: 'Player',
        teamAbbr: 'XI',
        role: 'BAT' as FantasyRole,
        mult: 1,
        basePoints: 0,
        totalPoints: 0,
        statLine: 'N/A',
      };
    }
    const mult = id === squad.captainId ? 2 : id === squad.viceCaptainId ? 1.5 : 1;
    const basePoints = p.fantasyPoints;
    const effective = Number((basePoints * mult).toFixed(1));
    totalPoints += effective;
    return {
      id: p.id,
      name: p.name,
      teamAbbr: p.teamAbbr,
      role: p.role,
      mult,
      basePoints,
      totalPoints: effective,
      statLine: formatPlayerStatLine(p),
    };
  });

  breakdown.sort((a, b) => b.totalPoints - a.totalPoints);
  return {
    totalPoints: Number(totalPoints.toFixed(1)),
    breakdown,
  };
}

/**
 * Picks a legal 11-player Dream11 squad from the real match pool (used for Quick Auto-Fill and H2H Arena Bot).
 */
export function pickBalancedFantasyXI(
  pool: readonly RealCricketPlayerStat[],
  seed = 0
): { playerIds: string[]; captainId: string; viceCaptainId: string } | null {
  if (pool.length < FANTASY_MAX_PLAYERS) return null;

  const mins = getEffectiveRoleMins(pool);
  const scored = [...pool].sort((a, b) => {
    const jitterA = ((a.name.charCodeAt(0) + seed * 17) % 7) - 3;
    const jitterB = ((b.name.charCodeAt(0) + seed * 17) % 7) - 3;
    const valA = a.credits + (a.playingXI ? 1.5 : 0) + jitterA * 0.25;
    const valB = b.credits + (b.playingXI ? 1.5 : 0) + jitterB * 0.25;
    return valB - valA;
  });

  const chosen: RealCricketPlayerStat[] = [];
  const chosenIds = new Set<string>();
  const teamCounts = new Map<string, number>();
  const roleCounts: Record<FantasyRole, number> = { WK: 0, BAT: 0, AR: 0, BOWL: 0 };
  let creditsUsed = 0;

  const canAdd = (p: RealCricketPlayerStat, reserveForRemaining: number) => {
    if (chosenIds.has(p.id)) return false;
    if ((teamCounts.get(p.teamAbbr) || 0) >= FANTASY_MAX_PER_TEAM) return false;
    if (roleCounts[p.role] >= FANTASY_ROLE_LIMITS[p.role].max) return false;
    if (creditsUsed + p.credits + reserveForRemaining * 7.5 > FANTASY_MAX_CREDITS + 0.01) return false;
    return true;
  };

  const addPlayer = (p: RealCricketPlayerStat) => {
    chosen.push(p);
    chosenIds.add(p.id);
    teamCounts.set(p.teamAbbr, (teamCounts.get(p.teamAbbr) || 0) + 1);
    roleCounts[p.role] += 1;
    creditsUsed += p.credits;
  };

  // First satisfy minimum role requirements
  for (const role of ['WK', 'BAT', 'AR', 'BOWL'] as const) {
    for (const p of scored) {
      if (roleCounts[role] >= mins[role]) break;
      if (p.role !== role) continue;
      const remainingAfter = Math.max(0, FANTASY_MAX_PLAYERS - chosen.length - 1);
      if (canAdd(p, remainingAfter)) {
        addPlayer(p);
      }
    }
  }

  // Fill remaining slots up to 11 with best-value players within budget
  const byLowestCreditsFirstIfTight = [...scored];
  for (const p of byLowestCreditsFirstIfTight) {
    if (chosen.length >= FANTASY_MAX_PLAYERS) break;
    const remainingAfter = Math.max(0, FANTASY_MAX_PLAYERS - chosen.length - 1);
    if (canAdd(p, remainingAfter)) {
      addPlayer(p);
    }
  }

  // Fallback pass prioritizing cheapest eligible players if credits were tight
  if (chosen.length < FANTASY_MAX_PLAYERS) {
    const cheapest = [...pool].sort((a, b) => a.credits - b.credits);
    for (const p of cheapest) {
      if (chosen.length >= FANTASY_MAX_PLAYERS) break;
      if (chosenIds.has(p.id)) continue;
      if ((teamCounts.get(p.teamAbbr) || 0) >= FANTASY_MAX_PER_TEAM) continue;
      if (roleCounts[p.role] >= FANTASY_ROLE_LIMITS[p.role].max) continue;
      if (creditsUsed + p.credits <= FANTASY_MAX_CREDITS + 0.01) {
        addPlayer(p);
      }
    }
  }

  if (chosen.length !== FANTASY_MAX_PLAYERS) return null;

  const ranked = [...chosen].sort((a, b) => b.credits - a.credits);
  return {
    playerIds: chosen.map((p) => p.id),
    captainId: ranked[0].id,
    viceCaptainId: ranked[1].id,
  };
}
