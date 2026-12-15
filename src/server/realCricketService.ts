import { computeDream11PlayerPoints } from '../shared/fantasyCricket.ts';
import { FANTASY_PLAYER_POOL } from '../shared/catalog.ts';
import type {
  FantasyRole,
  RealCricketMatchDetail,
  RealCricketMatchSummary,
  RealCricketPlayerStat,
  RealCricketScorecardCard,
} from '../shared/types.ts';

const SCOREPANEL_URL = 'https://site.web.api.espn.com/apis/site/v2/sports/cricket/scorepanel';
const SUMMARY_URL = (leagueId: string, eventId: string) =>
  `https://site.web.api.espn.com/apis/site/v2/sports/cricket/${encodeURIComponent(leagueId)}/summary?event=${encodeURIComponent(eventId)}`;

function mapEspnRole(abbr?: string, isKeeper?: boolean, battingOnly = false, bowlingOnly = false): FantasyRole {
  if (isKeeper) return 'WK';
  const norm = (abbr || '').toUpperCase();
  if (norm === 'WK' || norm === 'WBT' || norm === 'WKT') return 'WK';
  if (norm === 'AR' || norm === 'ALR' || norm === 'BLA' || norm === 'BTA') return 'AR';
  if (norm === 'BL' || norm === 'BWL' || norm === 'BOWL') return 'BOWL';
  if (norm === 'BT' || norm === 'OBT' || norm === 'TBT' || norm === 'MBT' || norm === 'BAT') return 'BAT';
  if (bowlingOnly) return 'BOWL';
  if (battingOnly) return 'BAT';
  return 'AR';
}

function deterministicCredits(id: string, role: FantasyRole, runs: number, wickets: number): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) {
    h = (h * 31 + id.charCodeAt(i)) >>> 0;
  }
  const baseOptions = [8.0, 8.5, 9.0, 9.5, 10.0];
  let cr = baseOptions[h % baseOptions.length];
  if (role === 'WK' || role === 'AR') cr = Math.min(10.0, cr);
  if (runs >= 40 || wickets >= 2) cr = Math.min(10.5, cr + 0.5);
  return Number(cr.toFixed(1));
}

function parseOversFloat(raw: unknown): number {
  const s = String(raw || '0').trim();
  const [w, b] = s.split('.');
  const whole = Number(w) || 0;
  const balls = Number(b) || 0;
  return Number((whole + balls / 6).toFixed(2));
}

function ensureTeamAbbr(name: string, fallback: string): string {
  if (fallback && fallback.trim().length > 0 && fallback.length <= 6) return fallback.trim().toUpperCase();
  const words = name.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return words
      .slice(0, 3)
      .map((w) => w[0])
      .join('')
      .toUpperCase();
  }
  return name.slice(0, 4).toUpperCase() || 'XI';
}

interface EspnCompetitor {
  homeAway?: string;
  score?: string;
  team?: {
    id?: string;
    displayName?: string;
    shortDisplayName?: string;
    abbreviation?: string;
    logos?: Array<{ href?: string }>;
  };
}

interface EspnEvent {
  id?: string;
  name?: string;
  shortName?: string;
  date?: string;
  status?: {
    summary?: string;
    type?: {
      state?: string;
      detail?: string;
      description?: string;
      shortDetail?: string;
    };
  };
  competitions?: Array<{
    competitors?: EspnCompetitor[];
    status?: {
      summary?: string;
      type?: {
        state?: string;
        detail?: string;
        description?: string;
      };
    };
  }>;
}

class RealCricketService {
  private matchesCache: { fetchedAt: number; items: RealCricketMatchSummary[] } | null = null;
  private detailCache = new Map<string, { fetchedAt: number; detail: RealCricketMatchDetail }>();

  async listMatches(forceRefresh = false): Promise<RealCricketMatchSummary[]> {
    const now = Date.now();
    if (!forceRefresh && this.matchesCache && now - this.matchesCache.fetchedAt < 20_000) {
      return this.matchesCache.items;
    }

    try {
      const resp = await fetch(SCOREPANEL_URL, {
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; DhoomArena/1.0)' },
        signal: AbortSignal.timeout(6000),
      });
      if (!resp.ok) throw new Error(`ESPN scorepanel HTTP ${resp.status}`);
      const json = (await resp.json()) as {
        scores?: Array<{
          leagues?: Array<{ id?: string; name?: string; abbreviation?: string }>;
          events?: EspnEvent[];
        }>;
      };

      const list: RealCricketMatchSummary[] = [];
      for (const block of json.scores || []) {
        const league = block.leagues?.[0];
        const leagueId = String(league?.id || '').trim();
        const leagueName = String(league?.name || league?.abbreviation || 'Cricket Series').trim();
        if (!leagueId) continue;

        for (const ev of block.events || []) {
          const eventId = String(ev.id || '').trim();
          const comp = ev.competitions?.[0];
          const competitors = comp?.competitors || [];
          if (!eventId || competitors.length < 2) continue;

          const c0 = competitors[0];
          const c1 = competitors[1];
          const teamA = String(c0.team?.displayName || c0.team?.shortDisplayName || 'Team A');
          const teamB = String(c1.team?.displayName || c1.team?.shortDisplayName || 'Team B');
          const rawState = ev.status?.type?.state || comp?.status?.type?.state || 'pre';
          const state: 'pre' | 'in' | 'post' =
            rawState === 'post' ? 'post' : rawState === 'in' ? 'in' : 'pre';

          list.push({
            eventId,
            leagueId,
            leagueName,
            title: String(ev.name || `${teamA} v ${teamB}`),
            teamA,
            teamAAbbr: ensureTeamAbbr(teamA, c0.team?.abbreviation || ''),
            teamAScore: String(c0.score || (state === 'pre' ? 'Yet to bat' : '—')),
            teamALogo: c0.team?.logos?.[0]?.href,
            teamB,
            teamBAbbr: ensureTeamAbbr(teamB, c1.team?.abbreviation || ''),
            teamBScore: String(c1.score || (state === 'pre' ? 'Yet to bat' : '—')),
            teamBLogo: c1.team?.logos?.[0]?.href,
            state,
            statusDetail: String(
              ev.status?.type?.description || ev.status?.type?.detail || comp?.status?.type?.description || state
            ),
            statusSummary: String(
              comp?.status?.summary || ev.status?.summary || ev.status?.type?.detail || ev.status?.type?.description || ''
            ),
            startTimeIso: ev.date,
          });
        }
      }

      // Prioritize live matches with real active scores, then other live, then scheduled, then completed
      const rankWeight = (m: RealCricketMatchSummary) => {
        const hasScores = /\d/.test(m.teamAScore) || /\d/.test(m.teamBScore);
        if (m.state === 'in' && hasScores) return 0;
        if (m.state === 'in') return 1;
        if (m.state === 'pre') return 2;
        return 3;
      };
      list.sort((a, b) => rankWeight(a) - rankWeight(b));

      if (list.length > 0) {
        this.matchesCache = { fetchedAt: now, items: list.slice(0, 24) };
        return this.matchesCache.items;
      }
    } catch {
      // Fallback below if ESPN unreachable
    }

    if (this.matchesCache && this.matchesCache.items.length > 0) {
      return this.matchesCache.items;
    }

    const fallback = this.buildFallbackMatchDetail();
    return [fallback];
  }

  async getMatchDetail(leagueId?: string, eventId?: string, forceRefresh = false): Promise<RealCricketMatchDetail> {
    let targetLeague = (leagueId || '').trim();
    let targetEvent = (eventId || '').trim();

    if (!targetLeague || !targetEvent || targetLeague === 'fallback') {
      const matches = await this.listMatches(forceRefresh);
      const liveFirst = matches.find((m) => m.leagueId !== 'fallback') || matches[0];
      if (!liveFirst || liveFirst.leagueId === 'fallback') {
        return this.buildFallbackMatchDetail();
      }
      targetLeague = liveFirst.leagueId;
      targetEvent = liveFirst.eventId;
    }

    const cacheKey = `${targetLeague}:${targetEvent}`;
    const now = Date.now();
    const cached = this.detailCache.get(cacheKey);
    if (!forceRefresh && cached && now - cached.fetchedAt < 12_000) {
      return cached.detail;
    }

    try {
      const resp = await fetch(SUMMARY_URL(targetLeague, targetEvent), {
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; DhoomArena/1.0)' },
        signal: AbortSignal.timeout(7000),
      });
      if (!resp.ok) throw new Error(`ESPN summary HTTP ${resp.status}`);

      const sum = (await resp.json()) as {
        header?: {
          league?: { name?: string };
          competitions?: Array<{
            competitors?: EspnCompetitor[];
            status?: {
              summary?: string;
              type?: { state?: string; detail?: string; description?: string };
            };
          }>;
        };
        rosters?: Array<{
          team?: { id?: string; displayName?: string; abbreviation?: string; logos?: Array<{ href?: string }> };
          roster?: Array<{
            captain?: boolean;
            keeper?: boolean;
            position?: { abbreviation?: string };
            athlete?: {
              id?: string;
              displayName?: string;
              shortName?: string;
              position?: { abbreviation?: string };
              style?: Array<{ type?: string; description?: string }>;
            };
          }>;
        }>;
        squads?: Array<{
          team?: { id?: string; displayName?: string; abbreviation?: string; logos?: Array<{ href?: string }> };
          athletes?: Array<{
            id?: string;
            displayName?: string;
            shortName?: string;
            captain?: boolean;
            keeper?: boolean;
            position?: { abbreviation?: string };
          }>;
        }>;
        matchcards?: Array<{
          headline?: string;
          teamName?: string;
          inningsNumber?: string;
          total?: string;
          extras?: string;
          playerDetails?: Array<Record<string, unknown>>;
        }>;
      };

      const comp = sum.header?.competitions?.[0];
      const comps = comp?.competitors || [];
      const c0 = comps[0];
      const c1 = comps[1];
      const teamA = String(c0?.team?.displayName || sum.rosters?.[0]?.team?.displayName || sum.squads?.[0]?.team?.displayName || 'Team A');
      const teamB = String(c1?.team?.displayName || sum.rosters?.[1]?.team?.displayName || sum.squads?.[1]?.team?.displayName || 'Team B');
      const teamAAbbr = ensureTeamAbbr(teamA, c0?.team?.abbreviation || sum.rosters?.[0]?.team?.abbreviation || '');
      const teamBAbbr = ensureTeamAbbr(teamB, c1?.team?.abbreviation || sum.rosters?.[1]?.team?.abbreviation || '');
      const rawState = comp?.status?.type?.state || 'pre';
      const state: 'pre' | 'in' | 'post' =
        rawState === 'post' ? 'post' : rawState === 'in' ? 'in' : 'pre';

      const playersMap = new Map<string, RealCricketPlayerStat>();

      const upsertPlayer = (
        id: string,
        name: string,
        team: string,
        teamAbbr: string,
        role: FantasyRole,
        playingXI: boolean
      ) => {
        if (!id || !name) return;
        const existing = playersMap.get(id);
        if (existing) {
          if (playingXI) existing.playingXI = true;
          return;
        }
        playersMap.set(id, {
          id,
          name,
          team,
          teamAbbr,
          role,
          credits: deterministicCredits(id, role, 0, 0),
          playingXI,
          runs: 0,
          balls: 0,
          fours: 0,
          sixes: 0,
          dismissed: false,
          overs: 0,
          maidens: 0,
          runsConceded: 0,
          wickets: 0,
          economyRate: 0,
          fantasyPoints: 0,
        });
      };

      // 1. Parse Playing XI rosters first
      (sum.rosters || []).forEach((rTeam, idx) => {
        const tName = String(rTeam.team?.displayName || (idx === 0 ? teamA : teamB));
        const tAbbr = ensureTeamAbbr(tName, rTeam.team?.abbreviation || (idx === 0 ? teamAAbbr : teamBAbbr));
        for (const item of rTeam.roster || []) {
          const ath = item.athlete;
          if (!ath?.id) continue;
          const posAbbr = ath.position?.abbreviation || item.position?.abbreviation;
          const hasBowling = (ath.style || []).some((s) => s.type === 'bowling' && !/none/i.test(s.description || ''));
          const role = mapEspnRole(posAbbr, item.keeper, !hasBowling, false);
          upsertPlayer(String(ath.id), String(ath.displayName || ath.shortName || 'Player'), tName, tAbbr, role, true);
        }
      });

      // 2. If rosters empty (pre-match / toss pending), load from squads
      if (playersMap.size < 11) {
        (sum.squads || []).forEach((sqTeam, idx) => {
          const tName = String(sqTeam.team?.displayName || (idx === 0 ? teamA : teamB));
          const tAbbr = ensureTeamAbbr(tName, sqTeam.team?.abbreviation || (idx === 0 ? teamAAbbr : teamBAbbr));
          for (const ath of sqTeam.athletes || []) {
            if (!ath.id) continue;
            const role = mapEspnRole(ath.position?.abbreviation, ath.keeper);
            upsertPlayer(String(ath.id), String(ath.displayName || ath.shortName || 'Player'), tName, tAbbr, role, false);
          }
        });
      }

      // 3. Parse live Batting & Bowling matchcards
      const scorecards: RealCricketScorecardCard[] = [];
      for (const mc of sum.matchcards || []) {
        const headline = /bowl/i.test(mc.headline || '') ? 'Bowling' : 'Batting';
        const mcTeamName = String(mc.teamName || teamA);
        const matchAbbr =
          mcTeamName.toLowerCase().includes(teamB.split(' ')[0].toLowerCase()) ||
          mcTeamName.toUpperCase() === teamBAbbr
            ? teamBAbbr
            : teamAAbbr;
        const rows: RealCricketScorecardCard['rows'] = [];

        for (const pd of mc.playerDetails || []) {
          const pid = String(pd.playerID || '').trim();
          const pname = String(pd.playerName || '').trim();
          if (!pid || !pname) continue;

          if (headline === 'Batting') {
            const runs = Number(pd.runs || 0) || 0;
            const balls = Number(pd.ballsFaced || 0) || 0;
            const fours = Number(pd.fours || 0) || 0;
            const sixes = Number(pd.sixes || 0) || 0;
            const dismissal = String(pd.dismissal || '').trim();
            const isOut = Boolean(dismissal && !/not out|absent/i.test(dismissal));

            upsertPlayer(pid, pname, mcTeamName, matchAbbr, 'BAT', true);
            const st = playersMap.get(pid)!;
            st.playingXI = true;
            st.runs += runs;
            st.balls += balls;
            st.fours += fours;
            st.sixes += sixes;
            if (isOut) st.dismissed = true;

            if (balls > 0 || dismissal) {
              rows.push({
                playerId: pid,
                playerName: pname,
                primary: dismissal || 'not out',
                secondary: `${runs}`,
                statA: `${balls}b`,
                statB: `${fours}x4`,
                statC: `${sixes}x6`,
              });
            }
          } else {
            const overs = parseOversFloat(pd.overs);
            const maidens = Number(pd.maidens || 0) || 0;
            const conceded = Number(pd.conceded || 0) || 0;
            const wickets = Number(pd.wickets || 0) || 0;
            const econ = Number(pd.economyRate || 0) || 0;

            upsertPlayer(pid, pname, mcTeamName, matchAbbr, 'BOWL', true);
            const st = playersMap.get(pid)!;
            st.playingXI = true;
            st.overs = Number((st.overs + overs).toFixed(1));
            st.maidens += maidens;
            st.runsConceded += conceded;
            st.wickets += wickets;
            st.economyRate = st.overs > 0 ? Number((st.runsConceded / st.overs).toFixed(2)) : econ;

            if (overs > 0 || wickets > 0) {
              rows.push({
                playerId: pid,
                playerName: pname,
                primary: `${pd.overs || '0'} ov`,
                secondary: `${wickets}/${conceded}`,
                statA: `${maidens}M`,
                statB: `Econ ${econ || st.economyRate}`,
                statC: String(pd.nbw || ''),
              });
            }
          }
        }

        if (rows.length > 0) {
          scorecards.push({
            headline,
            teamName: mcTeamName,
            inningsNumber: String(mc.inningsNumber || '1'),
            total: String(mc.total || ''),
            extras: String(mc.extras || ''),
            rows,
          });
        }
      }

      // 4. Normalize roles if ESPN lacked WK/BOWL annotations so every 11+ player match works cleanly with Dream11 rules
      const players = Array.from(playersMap.values());
      this.ensureBalancedFantasyRoles(players);
      for (const p of players) {
        p.credits = deterministicCredits(p.id, p.role, p.runs, p.wickets);
        p.fantasyPoints = computeDream11PlayerPoints(p);
      }

      // Sort by highest live fantasy points first, then credits
      players.sort((a, b) => b.fantasyPoints - a.fantasyPoints || b.credits - a.credits);

      // If match has fewer than 11 players announced on ESPN (rare edge case), supplement from fallback
      if (players.length < 11) {
        return this.buildFallbackMatchDetail(targetLeague, targetEvent);
      }

      const detail: RealCricketMatchDetail = {
        eventId: targetEvent,
        leagueId: targetLeague,
        leagueName: String(sum.header?.league?.name || 'Cricket Live'),
        title: `${teamA} v ${teamB}`,
        teamA,
        teamAAbbr,
        teamAScore: String(c0?.score || (state === 'pre' ? 'Yet to bat' : '—')),
        teamALogo: c0?.team?.logos?.[0]?.href,
        teamB,
        teamBAbbr,
        teamBScore: String(c1?.score || (state === 'pre' ? 'Yet to bat' : '—')),
        teamBLogo: c1?.team?.logos?.[0]?.href,
        state,
        statusDetail: String(comp?.status?.type?.description || comp?.status?.type?.detail || state),
        statusSummary: String(comp?.status?.summary || comp?.status?.type?.detail || ''),
        source: 'espn_live',
        players,
        scorecards,
        lastUpdatedAt: now,
      };

      this.detailCache.set(cacheKey, { fetchedAt: now, detail });
      return detail;
    } catch {
      if (cached) return cached.detail;
      return this.buildFallbackMatchDetail(targetLeague, targetEvent);
    }
  }

  private ensureBalancedFantasyRoles(players: RealCricketPlayerStat[]) {
    if (players.length < 11) return;
    const counts: Record<FantasyRole, number> = { WK: 0, BAT: 0, AR: 0, BOWL: 0 };
    for (const p of players) counts[p.role] += 1;

    if (counts.WK < 2) {
      const candidate = players.find((p) => p.role === 'BAT' || p.role === 'AR');
      if (candidate) {
        counts[candidate.role] -= 1;
        candidate.role = 'WK';
        counts.WK += 1;
      }
    }
    while (counts.BAT < 4) {
      const candidate = players.find((p) => p.role === 'AR' && counts.AR > 2) || players.find((p) => p.role === 'BOWL' && counts.BOWL > 4);
      if (!candidate) break;
      counts[candidate.role] -= 1;
      candidate.role = 'BAT';
      counts.BAT += 1;
    }
    while (counts.BOWL < 3) {
      const candidate = players.find((p) => p.role === 'AR' && counts.AR > 2) || players.find((p) => p.role === 'BAT' && counts.BAT > 4);
      if (!candidate) break;
      counts[candidate.role] -= 1;
      candidate.role = 'BOWL';
      counts.BOWL += 1;
    }
  }

  private buildFallbackMatchDetail(leagueId = 'fallback', eventId = 'ind_aus_live'): RealCricketMatchDetail {
    const players: RealCricketPlayerStat[] = FANTASY_PLAYER_POOL.map((p, idx) => {
      const runs = p.role === 'BOWL' ? (idx % 12) : 14 + ((idx * 17) % 48);
      const balls = Math.max(8, Math.round(runs * 0.78));
      const fours = Math.floor(runs / 10);
      const sixes = Math.floor(runs / 22);
      const overs = p.role === 'BOWL' || p.role === 'AR' ? 3 + (idx % 2) : 0;
      const wickets = overs > 0 ? (idx % 3) : 0;
      const runsConceded = overs > 0 ? overs * 7 : 0;
      const stat: RealCricketPlayerStat = {
        id: p.id,
        name: p.name,
        team: p.team,
        teamAbbr: p.team === 'IND-XI' ? 'IND' : 'AUS',
        role: p.role,
        credits: p.credits,
        playingXI: true,
        runs,
        balls,
        fours,
        sixes,
        dismissed: idx % 3 === 0,
        overs,
        maidens: overs >= 4 && idx % 2 === 0 ? 1 : 0,
        runsConceded,
        wickets,
        economyRate: overs > 0 ? Number((runsConceded / overs).toFixed(2)) : 0,
        fantasyPoints: 0,
      };
      stat.fantasyPoints = computeDream11PlayerPoints(stat);
      return stat;
    });

    return {
      eventId,
      leagueId,
      leagueName: 'DHOOM T20 International Feed',
      title: 'IND-XI v AUS-XI',
      teamA: 'IND-XI',
      teamAAbbr: 'IND',
      teamAScore: '184/5 (20.0 ov)',
      teamB: 'AUS-XI',
      teamBAbbr: 'AUS',
      teamBScore: '162/6 (18.2 ov)',
      state: 'in',
      statusDetail: 'Live',
      statusSummary: 'AUS-XI need 23 runs in 10 balls',
      source: 'server_fallback',
      players,
      scorecards: [],
      lastUpdatedAt: Date.now(),
    };
  }
}

export const realCricketService = new RealCricketService();
