import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';
import {
  isSuperAdminToken,
  requireAuth,
  verifyBearerToken,
  type AuthRequest,
} from './src/server/authMiddleware.ts';
import {
  claimFirstRunAdminPassword,
  getAdminAuthStatus,
  loginAdminWithPassword,
  updateClaimedAdminPassword,
  verifyAdminToken,
} from './src/server/adminAuth.ts';
import {
  deleteUploadedApk,
  getApkFilePath,
  getApkStatus,
  saveUploadedApk,
} from './src/server/apkStorage.ts';
import { gameEngine, signReceipt } from './src/server/gameEngine.ts';
import { realCricketService } from './src/server/realCricketService.ts';
import { buildDirectoryZipBuffer } from './src/server/zipBuilder.ts';
import { FANTASY_PLAYER_POOL } from './src/shared/catalog.ts';
import type { FantasyH2HState, GameId } from './src/shared/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);

interface ClientSocketMeta {
  ws: WebSocket;
  uid: string | null;
  displayName: string;
  roomCode: string | null;
  isAlive: boolean;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '256kb' }));

  const clients = new Set<ClientSocketMeta>();

  const broadcastToRoom = (roomCode: string, payload: unknown) => {
    const msg = JSON.stringify(payload);
    for (const c of clients) {
      if (c.roomCode === roomCode && c.ws.readyState === WebSocket.OPEN) {
        c.ws.send(msg);
      }
    }
  };

  const bindUidToRoom = (uid: string, roomCode: string | null) => {
    for (const c of clients) {
      if (c.uid === uid) {
        c.roomCode = roomCode;
      }
    }
  };

  const executeRoomAction = async (
    type: string,
    roomCodeRaw: string,
    uid: string,
    payload: Record<string, unknown>
  ): Promise<{ room?: unknown; receipt?: unknown; receipts?: unknown[]; error?: string }> => {
    const roomCode = roomCodeRaw.trim().toUpperCase();
    if (!roomCode) return { error: 'Room code is required.' };

    if (type === 'chess:move') {
      const from = payload.from as [number, number];
      const to = payload.to as [number, number];
      const promotion = typeof payload.promotion === 'string' ? payload.promotion : undefined;
      if (!Array.isArray(from) || !Array.isArray(to) || from.length !== 2 || to.length !== 2) {
        return { error: 'Invalid chess coordinates.' };
      }
      const res = gameEngine.handleChessMove(
        roomCode,
        uid,
        [Number(from[0]), Number(from[1])],
        [Number(to[0]), Number(to[1])],
        promotion as 'q' | 'r' | 'b' | 'n' | undefined
      );
      if (res.error || !res.room) return { error: res.error || 'Chess move rejected.' };
      broadcastToRoom(res.room.roomCode, {
        type: 'room:state',
        payload: res.room,
        receipt: res.receipt,
        receipts: res.receipts,
      });
      return res;
    }

    if (type === 'chess:resign') {
      const res = gameEngine.handleChessResign(roomCode, uid);
      if (res.error || !res.room) return { error: res.error || 'Cannot resign.' };
      broadcastToRoom(res.room.roomCode, { type: 'room:state', payload: res.room, receipt: res.receipt });
      return res;
    }

    if (type === 'ludo:roll') {
      const res = gameEngine.handleLudoRoll(roomCode, uid);
      if (res.error || !res.room) return { error: res.error || 'Cannot roll dice.' };
      broadcastToRoom(res.room.roomCode, { type: 'room:state', payload: res.room });
      return res;
    }

    if (type === 'ludo:move') {
      const tokenIndex = Number(payload.tokenIndex);
      const res = gameEngine.handleLudoMove(roomCode, uid, tokenIndex);
      if (res.error || !res.room) return { error: res.error || 'Ludo move rejected.' };
      broadcastToRoom(res.room.roomCode, { type: 'room:state', payload: res.room, receipt: res.receipt });
      return res;
    }

    if (type === 'carrom:shoot') {
      const res = gameEngine.handleCarromShoot(
        roomCode,
        uid,
        Number(payload.strikerX),
        Number(payload.angle),
        Number(payload.power)
      );
      if (res.error || !res.room) return { error: res.error || 'Carrom shot rejected.' };
      broadcastToRoom(res.room.roomCode, { type: 'room:state', payload: res.room, receipt: res.receipt });
      return res;
    }

    if (type === 'pool:shoot') {
      const cuePosRaw = payload.cuePos as { x?: unknown; y?: unknown } | undefined;
      const cuePos =
        cuePosRaw && typeof cuePosRaw.x === 'number' && typeof cuePosRaw.y === 'number'
          ? { x: cuePosRaw.x, y: cuePosRaw.y }
          : undefined;
      const res = gameEngine.handlePoolShoot(roomCode, uid, Number(payload.angle), Number(payload.power), cuePos);
      if (res.error || !res.room) return { error: res.error || 'Pool shot rejected.' };
      broadcastToRoom(res.room.roomCode, { type: 'room:state', payload: res.room, receipt: res.receipt });
      return res;
    }

    if (type === 'candy:action') {
      const res = gameEngine.handleCandyAction(
        roomCode,
        uid,
        Number(payload.r1),
        Number(payload.c1),
        Number(payload.r2),
        Number(payload.c2)
      );
      if (res.error || !res.room) return { error: res.error || 'Candy swap rejected.' };
      broadcastToRoom(res.room.roomCode, { type: 'room:state', payload: res.room, receipt: res.receipt });
      return res;
    }

    if (type === 'fantasy:select_match') {
      const leagueId = String(payload.leagueId || '');
      const eventId = String(payload.eventId || '');
      const match = await realCricketService.getMatchDetail(leagueId, eventId, false);
      const res = gameEngine.setFantasyRoomMatch(roomCode, uid, match);
      if (res.error || !res.room) return { error: res.error || 'Cannot set match.' };
      broadcastToRoom(res.room.roomCode, { type: 'room:state', payload: res.room });
      return res;
    }

    if (type === 'fantasy:lock_squad') {
      const leagueId = String(payload.leagueId || '');
      const eventId = String(payload.eventId || '');
      const playerIds = Array.isArray(payload.playerIds) ? payload.playerIds.map(String) : [];
      const captainId = String(payload.captainId || '');
      const viceCaptainId = String(payload.viceCaptainId || '');
      const match = await realCricketService.getMatchDetail(leagueId, eventId, true);
      const res = gameEngine.lockFantasyRoomSquad(roomCode, uid, match, playerIds, captainId, viceCaptainId);
      if (res.error || !res.room) return { error: res.error || 'Squad lock rejected.' };
      broadcastToRoom(res.room.roomCode, {
        type: 'room:state',
        payload: res.room,
        receipt: res.receipt,
        receipts: res.receipts,
      });
      return res;
    }

    if (type === 'fantasy:refresh_live') {
      const room = gameEngine.rooms.get(roomCode);
      if (!room || room.gameId !== 'fantasy_cricket') return { error: 'Fantasy H2H room not found.' };
      const st = room.gameState as unknown as FantasyH2HState;
      const match = await realCricketService.getMatchDetail(st.leagueId, st.eventId, true);
      const res = gameEngine.refreshFantasyRoomScores(room.roomCode, match);
      if (res.room) {
        broadcastToRoom(res.room.roomCode, {
          type: 'room:state',
          payload: res.room,
          receipt: res.receipt,
          receipts: res.receipts,
        });
      }
      return res;
    }

    if (type === 'fantasy:settle_live') {
      const room = gameEngine.rooms.get(roomCode);
      if (!room || room.gameId !== 'fantasy_cricket') return { error: 'Fantasy H2H room not found.' };
      const st = room.gameState as unknown as FantasyH2HState;
      const match = await realCricketService.getMatchDetail(st.leagueId, st.eventId, true);
      const res = gameEngine.voteFantasyLiveSettle(room.roomCode, uid, match);
      if (res.error || !res.room) return { error: res.error || 'Cannot settle yet.' };
      broadcastToRoom(res.room.roomCode, {
        type: 'room:state',
        payload: res.room,
        receipt: res.receipt,
        receipts: res.receipts,
      });
      return res;
    }

    if (type === 'room:sync_state') {
      const room = gameEngine.rooms.get(roomCode);
      if (!room) return { error: 'Room not found.' };
      const player = room.players.find((p) => p.uid === uid);
      if (!player) return { error: 'You are not seated in this room.' };
      if (payload.nextTurnSeat !== undefined) {
        room.turnSeat = Number(payload.nextTurnSeat);
      }
      if (payload.gameState && typeof payload.gameState === 'object') {
        room.gameState = payload.gameState as Record<string, unknown>;
      }
      if (payload.scores && typeof payload.scores === 'object') {
        const scores = payload.scores as Record<string, number>;
        for (const p of room.players) {
          if (typeof scores[p.uid] === 'number') p.score = scores[p.uid];
        }
      }
      let receipt = undefined;
      if (payload.winnerUid) {
        room.status = 'completed';
        room.winnerUid = String(payload.winnerUid);
        const cfg = gameEngine.gameConfigs.find((g) => g.id === room.gameId);
        const payout =
          room.mode === 'practice'
            ? Math.round((cfg?.entryFee ?? 50) * 1.4)
            : Math.round(room.potCoins * 0.9);
        receipt = signReceipt({
          uid: room.winnerUid,
          action: `${room.gameId}_win`,
          gameId: room.gameId,
          netCoins: payout,
          rankPointsDelta: 30,
          won: true,
          summary: `Won ${cfg?.name || room.gameId} room ${room.roomCode}`,
        });
      }
      room.updatedAt = Date.now();
      broadcastToRoom(room.roomCode, { type: 'room:state', payload: room, receipt });
      return { room, receipt };
    }

    return { error: `Unknown room action: ${type}` };
  };

  // Health & Public Config Endpoints
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'dhoom-engine',
      activeRooms: gameEngine.rooms.size,
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/games', (_req, res) => {
    res.json({
      games: gameEngine.gameConfigs,
      announcements: gameEngine.announcements,
    });
  });

  app.get('/api/apk/status', (_req, res) => {
    res.json(getApkStatus());
  });

  app.get('/api/download/android-apk', (_req, res) => {
    const apk = getApkFilePath();
    if (!apk) {
      res.status(404).json({ error: 'No compiled Android APK has been uploaded yet.' });
      return;
    }
    const safeDownloadName = `dhoom-v${apk.meta.version || '1.0.0'}.apk`;
    res.setHeader('Content-Type', 'application/vnd.android.package-archive');
    res.setHeader('Content-Disposition', `attachment; filename="${safeDownloadName}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(apk.path);
  });

  app.get('/api/rounds/current', (_req, res) => {
    res.json({
      colourRound: gameEngine.colourRound,
      numberRound: gameEngine.numberRound,
      andarBaharRound: gameEngine.andarBaharRound,
    });
  });

  app.get('/api/rooms/open/:gameId', (req, res) => {
    const gameId = String(req.params.gameId || '') as GameId;
    res.json({ rooms: gameEngine.listOpenRooms(gameId) });
  });

  app.get('/api/rooms/:roomCode', (req, res) => {
    const code = String(req.params.roomCode || '').trim().toUpperCase();
    const room = gameEngine.rooms.get(code);
    if (!room) {
      res.status(404).json({ error: 'Room code not found.' });
      return;
    }
    res.json({
      roomCode: room.roomCode,
      gameId: room.gameId,
      entryFee: room.entryFee,
      status: room.status,
      playerCount: room.players.length,
      maxPlayers: room.maxPlayers ?? 2,
      playerUids: room.players.map((p) => p.uid),
    });
  });

  app.get('/api/rooms/:roomCode/state', (req, res) => {
    const code = String(req.params.roomCode || '').trim().toUpperCase();
    const room = gameEngine.rooms.get(code);
    if (!room) {
      res.status(404).json({ error: 'Room code not found.' });
      return;
    }
    res.json({ ok: true, room });
  });

  app.post('/api/rooms/create', requireAuth, (req: AuthRequest, res) => {
    const uid = req.user!.uid;
    const { gameId, mode, isPrivate, maxPlayers, isFree, entryFee, displayName } = req.body ?? {};
    const validGame = gameEngine.gameConfigs.find((g) => g.id === gameId);
    if (!validGame || !validGame.enabled) {
      res.status(400).json({ error: 'Invalid or disabled game selected.' });
      return;
    }
    const safeName = String(displayName || req.user?.name || req.user?.email?.split('@')[0] || 'Player').slice(0, 32);
    const entryFeeOverride =
      isFree === true ? 0 : typeof entryFee === 'number' && Number.isFinite(entryFee) ? entryFee : undefined;
    const room = gameEngine.createRoom(
      validGame.id,
      uid,
      safeName,
      mode === 'practice' ? 'practice' : 'multiplayer',
      isPrivate !== false,
      typeof maxPlayers === 'number' ? maxPlayers : undefined,
      entryFeeOverride
    );
    bindUidToRoom(uid, room.roomCode);
    broadcastToRoom(room.roomCode, { type: 'room:state', payload: room });
    res.json({ ok: true, room });
  });

  app.post('/api/rooms/matchmake', requireAuth, (req: AuthRequest, res) => {
    const uid = req.user!.uid;
    const { gameId, maxPlayers, entryFee, displayName } = req.body ?? {};
    const validGame = gameEngine.gameConfigs.find((g) => g.id === gameId);
    if (!validGame || !validGame.enabled) {
      res.status(400).json({ error: 'Invalid or disabled game selected.' });
      return;
    }
    const safeName = String(displayName || req.user?.name || req.user?.email?.split('@')[0] || 'Player').slice(0, 32);
    const room = gameEngine.findOrCreateMatchmaking(
      validGame.id,
      uid,
      safeName,
      typeof maxPlayers === 'number' ? maxPlayers : undefined,
      typeof entryFee === 'number' ? entryFee : undefined
    );
    bindUidToRoom(uid, room.roomCode);
    broadcastToRoom(room.roomCode, { type: 'room:state', payload: room });
    res.json({ ok: true, room });
  });

  app.post('/api/rooms/join', requireAuth, (req: AuthRequest, res) => {
    const uid = req.user!.uid;
    const { roomCode, expectedGameId, displayName } = req.body ?? {};
    const safeName = String(displayName || req.user?.name || req.user?.email?.split('@')[0] || 'Player').slice(0, 32);
    const result = gameEngine.joinRoom(
      String(roomCode || ''),
      uid,
      safeName,
      typeof expectedGameId === 'string' && expectedGameId ? (expectedGameId as GameId) : undefined
    );
    if (result.error || !result.room) {
      res.status(400).json({ error: result.error || 'Cannot join room.' });
      return;
    }
    bindUidToRoom(uid, result.room.roomCode);
    broadcastToRoom(result.room.roomCode, { type: 'room:state', payload: result.room });
    res.json({ ok: true, room: result.room, rejoined: Boolean(result.rejoined) });
  });

  app.post('/api/rooms/:roomCode/start', requireAuth, (req: AuthRequest, res) => {
    const code = String(req.params.roomCode || '').trim().toUpperCase();
    const result = gameEngine.startRoomEarly(code, req.user!.uid);
    if (result.error || !result.room) {
      res.status(400).json({ error: result.error || 'Cannot start room.' });
      return;
    }
    broadcastToRoom(result.room.roomCode, { type: 'room:state', payload: result.room });
    res.json({ ok: true, room: result.room });
  });

  app.post('/api/rooms/:roomCode/leave', requireAuth, (req: AuthRequest, res) => {
    const uid = req.user!.uid;
    const code = String(req.params.roomCode || '').trim().toUpperCase();
    const result = gameEngine.leaveWaitingRoom(code, uid);
    if (result.refunds && result.refunds.length > 0) {
      for (const c of clients) {
        if (c.roomCode === code && c.ws.readyState === WebSocket.OPEN) {
          const mine = result.refunds.find((r) => r.uid === c.uid);
          c.ws.send(
            JSON.stringify({
              type: 'room:state',
              payload: result.cancelled ? null : result.room ?? null,
              receipt: mine,
            })
          );
          if (result.cancelled || c.uid === uid) {
            c.roomCode = null;
          }
        }
      }
    } else if (result.room) {
      bindUidToRoom(uid, null);
      broadcastToRoom(result.room.roomCode, { type: 'room:state', payload: result.room });
    } else {
      bindUidToRoom(uid, null);
    }
    const myReceipt = result.refunds?.find((r) => r.uid === uid);
    res.json({ ok: true, cancelled: Boolean(result.cancelled), room: result.room ?? null, receipt: myReceipt });
  });

  app.post('/api/rooms/:roomCode/action', requireAuth, async (req: AuthRequest, res) => {
    const uid = req.user!.uid;
    const code = String(req.params.roomCode || '').trim().toUpperCase();
    const { type, payload } = (req.body ?? {}) as { type?: string; payload?: Record<string, unknown> };
    if (typeof type !== 'string' || !type) {
      res.status(400).json({ error: 'Action type is required.' });
      return;
    }
    const result = await executeRoomAction(type, code, uid, payload ?? {});
    if (result.error) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ ok: true, ...result });
  });

  app.get('/api/cricket/live', (_req, res) => {
    res.json({
      match: gameEngine.cricketLive,
      fantasyPool: FANTASY_PLAYER_POOL,
    });
  });

  app.get('/api/docs/openapi.json', (_req, res) => {
    res.json({
      openapi: '3.0.3',
      info: {
        title: 'DHOOM Server-Authoritative Gaming API',
        version: '1.0.0',
        description: 'Virtual-coin entertainment ecosystem REST & WebSocket API specification.',
      },
      paths: {
        '/api/health': { get: { summary: 'Health check' } },
        '/api/games': { get: { summary: 'List all active game modules' } },
        '/api/rounds/bet': { post: { summary: 'Place virtual coin prediction on active Colour or Number round' } },
        '/api/cricket/poll': { post: { summary: 'Submit live Cricket over-ball prediction' } },
        '/api/quiz/start': { post: { summary: 'Start timed server-verified quiz session' } },
        '/api/quiz/answer': { post: { summary: 'Submit quiz answer for server validation' } },
        '/api/fantasy/submit': { post: { summary: 'Validate & score 11-player Fantasy Cricket squad' } },
        '/api/arcade/start': { post: { summary: 'Start anti-cheat tracked arcade session' } },
        '/api/arcade/submit': { post: { summary: 'Submit arcade score for server verification' } },
        '/api/match/settle': { post: { summary: 'Issue signed settlement receipt for match completion' } },
        '/api/admin/overview': { get: { summary: 'Live server rooms, security logs, and telemetry for admins' } },
      },
    });
  });

  // Authenticated Game & Wallet Endpoints
  app.post('/api/rounds/bet', requireAuth, (req: AuthRequest, res) => {
    const uid = req.user!.uid;
    if (!gameEngine.checkRateLimit(uid)) {
      res.status(429).json({ error: 'Rate limit exceeded.' });
      return;
    }
    const { gameId, pick, stake } = req.body ?? {};
    if (gameId !== 'colour_game' && gameId !== 'number_game') {
      res.status(400).json({ error: 'Invalid prediction gameId.' });
      return;
    }
    if (typeof pick !== 'string' || !pick) {
      res.status(400).json({ error: 'Invalid pick.' });
      return;
    }
    const result = gameEngine.placePredictionBet(uid, gameId, pick, Number(stake));
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  });

  app.post('/api/cricket/poll', requireAuth, (req: AuthRequest, res) => {
    const uid = req.user!.uid;
    const { pollId, pick } = req.body ?? {};
    if (typeof pollId !== 'string' || typeof pick !== 'string') {
      res.status(400).json({ error: 'pollId and pick required.' });
      return;
    }
    const result = gameEngine.submitCricketPollPick(uid, pollId, pick);
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  });

  app.post('/api/quiz/start', requireAuth, (req: AuthRequest, res) => {
    const uid = req.user!.uid;
    const entryFee = Number(req.body?.entryFee ?? 30);
    const data = gameEngine.startQuizSession(uid, Math.max(0, Math.min(1000, entryFee)));
    res.json(data);
  });

  app.post('/api/quiz/answer', requireAuth, (req: AuthRequest, res) => {
    const uid = req.user!.uid;
    const { sessionId, questionId, choiceIndex } = req.body ?? {};
    if (typeof sessionId !== 'string' || typeof questionId !== 'string' || typeof choiceIndex !== 'number') {
      res.status(400).json({ error: 'Invalid quiz submission payload.' });
      return;
    }
    const result = gameEngine.answerQuizQuestion(uid, sessionId, questionId, choiceIndex);
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  });

  app.get('/api/fantasy/matches', async (req, res) => {
    try {
      const force = req.query.refresh === '1';
      const matches = await realCricketService.listMatches(force);
      res.json({ ok: true, matches });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to fetch cricket matches.' });
    }
  });

  app.get('/api/fantasy/match', async (req, res) => {
    try {
      const leagueId = typeof req.query.leagueId === 'string' ? req.query.leagueId : undefined;
      const eventId = typeof req.query.eventId === 'string' ? req.query.eventId : undefined;
      const force = req.query.refresh === '1';
      const match = await realCricketService.getMatchDetail(leagueId, eventId, force);
      res.json({ ok: true, match });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to fetch live scorecard.' });
    }
  });

  app.post('/api/fantasy/submit', requireAuth, async (req: AuthRequest, res) => {
    const uid = req.user!.uid;
    const { playerIds, captainId, viceCaptainId, entryFee, leagueId, eventId } = req.body ?? {};
    if (!Array.isArray(playerIds) || typeof captainId !== 'string' || typeof viceCaptainId !== 'string') {
      res.status(400).json({ error: 'Invalid Fantasy Cricket squad payload.' });
      return;
    }
    const realMatch =
      typeof leagueId === 'string' && typeof eventId === 'string' && leagueId && eventId
        ? await realCricketService.getMatchDetail(leagueId, eventId, true)
        : undefined;
    const result = gameEngine.evaluateFantasySquad(
      uid,
      playerIds,
      captainId,
      viceCaptainId,
      Math.max(0, Math.min(5000, Number(entryFee ?? 50))),
      realMatch
    );
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  });

  app.post('/api/arcade/start', requireAuth, (req: AuthRequest, res) => {
    const uid = req.user!.uid;
    const entryFee = Math.max(0, Math.min(1000, Number(req.body?.entryFee ?? 20)));
    const sessionId = gameEngine.startArcadeSession(uid, entryFee);
    res.json({ sessionId });
  });

  app.post('/api/arcade/submit', requireAuth, (req: AuthRequest, res) => {
    const uid = req.user!.uid;
    const { sessionId, score, bricksCleared } = req.body ?? {};
    if (typeof sessionId !== 'string' || typeof score !== 'number' || typeof bricksCleared !== 'number') {
      res.status(400).json({ error: 'Invalid arcade submission.' });
      return;
    }
    const result = gameEngine.submitArcadeScore(uid, sessionId, score, bricksCleared);
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  });

  app.post('/api/andar-bahar/deal', requireAuth, (req: AuthRequest, res) => {
    const cfg = gameEngine.gameConfigs.find((g) => g.id === 'andar_bahar');
    if (cfg && !cfg.enabled) {
      res.status(403).json({ error: `${cfg.name} is temporarily disabled by Admin.` });
      return;
    }
    const uid = req.user!.uid;
    const { pick, stake } = req.body ?? {};
    if ((pick !== 'andar' && pick !== 'bahar') || typeof stake !== 'number') {
      res.status(400).json({ error: 'Pick (andar/bahar) and virtual coin stake are required.' });
      return;
    }
    const result = gameEngine.playAndarBaharRound(uid, pick, Math.round(stake));
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  });

  app.post('/api/andar-bahar/bet', requireAuth, (req: AuthRequest, res) => {
    const cfg = gameEngine.gameConfigs.find((g) => g.id === 'andar_bahar');
    if (cfg && !cfg.enabled) {
      res.status(403).json({ error: `${cfg.name} is temporarily disabled by Admin.` });
      return;
    }
    const uid = req.user!.uid;
    if (!gameEngine.checkRateLimit(uid)) {
      res.status(429).json({ error: 'Rate limit exceeded.' });
      return;
    }
    const { pick, stake } = req.body ?? {};
    if ((pick !== 'andar' && pick !== 'bahar') || typeof stake !== 'number') {
      res.status(400).json({ error: 'Pick (andar/bahar) and virtual coin stake are required.' });
      return;
    }
    const result = gameEngine.placeAndarBaharBet(uid, pick, Math.round(stake));
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  });

  app.post('/api/match/settle', requireAuth, (req: AuthRequest, res) => {
    const uid = req.user!.uid;
    const { gameId, won, entryFee, summary } = req.body ?? {};
    const cfg = gameEngine.gameConfigs.find((g) => g.id === gameId);
    if (!cfg) {
      res.status(400).json({ error: 'Unknown gameId.' });
      return;
    }
    if (!cfg.enabled) {
      res.status(403).json({ error: `${cfg.name} is temporarily disabled by Admin.` });
      return;
    }
    const safeFee = Math.max(0, Math.min(10000, Number(entryFee ?? cfg.entryFee)));
    const payout = won ? Math.max(25, Math.round(safeFee * cfg.rewardMultiplier)) : 0;
    const receipt = signReceipt({
      uid,
      action: `${gameId}_settle`,
      gameId,
      netCoins: payout,
      rankPointsDelta: won ? 25 : 4,
      won: Boolean(won),
      summary: typeof summary === 'string' ? summary.slice(0, 200) : `${cfg.name} session settled`,
    });
    res.json({ receipt });
  });

  app.get('/api/download/android-apk-kit', (_req, res) => {
    try {
      const flutterDir = path.resolve(__dirname, 'deliverables', 'flutter_app');
      const zipBuffer = buildDirectoryZipBuffer(flutterDir, 'dhoom-android-apk-kit');
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename="dhoom-android-apk-kit.zip"');
      res.send(zipBuffer);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to package Android APK kit.' });
    }
  });

  app.get('/api/admin/auth/status', (_req, res) => {
    res.json(getAdminAuthStatus());
  });

  app.post('/api/admin/auth/claim', (req, res) => {
    const rateKey = `admin_auth:${req.ip || 'unknown'}`;
    if (!gameEngine.checkRateLimit(rateKey, 15, 60_000)) {
      res.status(429).json({ error: 'Too many admin setup attempts. Please wait a minute.' });
      return;
    }
    const { email, password } = req.body ?? {};
    if (typeof email !== 'string' || typeof password !== 'string') {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }
    const result = claimFirstRunAdminPassword(email, password);
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    gameEngine.logSecurity(result.email || 'admin', 'ADMIN_PASSWORD_CLAIMED', 'info', 'First-run admin password configured.');
    res.json(result);
  });

  app.post('/api/admin/auth/login', (req, res) => {
    const rateKey = `admin_auth:${req.ip || 'unknown'}`;
    if (!gameEngine.checkRateLimit(rateKey, 15, 60_000)) {
      res.status(429).json({ error: 'Too many admin login attempts. Please wait a minute.' });
      return;
    }
    const { email, password } = req.body ?? {};
    if (typeof email !== 'string' || typeof password !== 'string') {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }
    const result = loginAdminWithPassword(email, password);
    if (!result.ok) {
      gameEngine.logSecurity(email.slice(0, 64), 'ADMIN_LOGIN_FAILED', 'warning', 'Failed admin password login attempt.');
      res.status(401).json(result);
      return;
    }
    res.json(result);
  });

  app.post('/api/admin/auth/change-password', (req, res) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const adminSession = verifyAdminToken(token);
    if (!adminSession) {
      res.status(401).json({ error: 'Valid Admin session token required.' });
      return;
    }
    const { currentPassword, newPassword } = req.body ?? {};
    if (typeof currentPassword !== 'string' || typeof newPassword !== 'string') {
      res.status(400).json({ error: 'Current and new passwords are required.' });
      return;
    }
    const result = updateClaimedAdminPassword(currentPassword, newPassword);
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  });

  const resolveAdminActor = async (req: AuthRequest): Promise<string | null> => {
    const authHeader = req.headers.authorization || '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const adminBearer = verifyAdminToken(bearer);
    if (adminBearer) return adminBearer.email;
    const fbUser = await verifyBearerToken(bearer);
    if (fbUser && isSuperAdminToken(fbUser)) {
      return fbUser.email || fbUser.uid;
    }
    if (fbUser) {
      gameEngine.logSecurity(fbUser.uid, 'UNAUTHORIZED_ADMIN_API', 'warning', `Unauthorized request to ${req.path}`);
    }
    return null;
  };

  app.get('/api/admin/overview', async (req: AuthRequest, res) => {
    const actor = await resolveAdminActor(req);
    if (!actor) {
      res.status(403).json({ error: 'Admin privileges required.' });
      return;
    }
    res.json({
      activeRooms: Array.from(gameEngine.rooms.values()),
      securityLogs: gameEngine.securityLogs,
      activeBetsCount: Array.from(gameEngine.activeBets.values()).reduce((sum, list) => sum + list.length, 0),
      gameConfigs: gameEngine.gameConfigs,
      announcements: gameEngine.announcements,
      supportTickets: gameEngine.supportTickets,
      upiSettings: gameEngine.upiSettings,
      paymentRequests: gameEngine.paymentRequests,
      apkStatus: getApkStatus(),
    });
  });

  app.get('/api/wallet/upi-settings', (_req, res) => {
    res.json({ settings: gameEngine.upiSettings });
  });

  app.get('/api/wallet/requests', requireAuth, (req: AuthRequest, res) => {
    const uid = req.user!.uid;
    const requests = gameEngine.paymentRequests.filter((r) => r.userId === uid);
    res.json({ requests });
  });

  app.post('/api/wallet/requests', requireAuth, (req: AuthRequest, res) => {
    const uid = req.user!.uid;
    if (!gameEngine.checkRateLimit(uid, 20, 10000)) {
      res.status(429).json({ error: 'Rate limit exceeded. Please wait.' });
      return;
    }
    const { id, type, amount, upiId, utrNumber, note, displayName } = req.body ?? {};
    const result = gameEngine.createPaymentRequest({
      id: typeof id === 'string' ? id : undefined,
      userId: uid,
      userDisplayName: typeof displayName === 'string' ? displayName : req.user?.name || 'Player',
      userEmail: req.user?.email || `${uid}@dhoom.app`,
      type,
      amount: Number(amount),
      upiId: typeof upiId === 'string' ? upiId : '',
      utrNumber: typeof utrNumber === 'string' ? utrNumber : '',
      note: typeof note === 'string' ? note : '',
    });
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  });

  app.post('/api/admin/upi-settings', async (req: AuthRequest, res) => {
    const actor = await resolveAdminActor(req);
    if (!actor) {
      res.status(403).json({ error: 'Admin privileges required.' });
      return;
    }
    const { upiId, upiName, minDeposit, minWithdrawal, depositNote, enabled } = req.body ?? {};
    const result = gameEngine.updateUpiSettings(
      {
        upiId,
        upiName,
        minDeposit: minDeposit !== undefined ? Number(minDeposit) : undefined,
        minWithdrawal: minWithdrawal !== undefined ? Number(minWithdrawal) : undefined,
        depositNote,
        enabled,
      },
      actor
    );
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  });

  app.post('/api/admin/payment-requests/process', async (req: AuthRequest, res) => {
    const actor = await resolveAdminActor(req);
    if (!actor) {
      res.status(403).json({ error: 'Admin privileges required.' });
      return;
    }
    const { requestId, action, utrNumber, adminNote } = req.body ?? {};
    if (typeof requestId !== 'string' || (action !== 'approve' && action !== 'reject')) {
      res.status(400).json({ error: 'requestId and action (approve/reject) are required.' });
      return;
    }
    const result = gameEngine.processPaymentRequest({
      requestId: requestId.trim(),
      action,
      utrNumber: typeof utrNumber === 'string' ? utrNumber : undefined,
      adminNote: typeof adminNote === 'string' ? adminNote : '',
      processedBy: actor,
    });
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  });

  app.get('/api/support/my-tickets', requireAuth, (req: AuthRequest, res) => {
    const uid = req.user!.uid;
    const tickets = gameEngine.supportTickets.filter((t) => t.userId === uid);
    res.json({ tickets });
  });

  app.post('/api/support/tickets', requireAuth, (req: AuthRequest, res) => {
    const uid = req.user!.uid;
    if (!gameEngine.checkRateLimit(uid, 20, 10000)) {
      res.status(429).json({ error: 'Rate limit exceeded. Slow down.' });
      return;
    }
    const { id, category, priority, subject, message, displayName } = req.body ?? {};
    if (typeof subject !== 'string' || typeof message !== 'string') {
      res.status(400).json({ error: 'Subject and message are required.' });
      return;
    }
    const result = gameEngine.createSupportTicket({
      id: typeof id === 'string' ? id : undefined,
      userId: uid,
      displayName: typeof displayName === 'string' ? displayName : req.user?.name || 'Player',
      userEmail: req.user?.email || `${uid}@dhoom.app`,
      category,
      priority,
      subject,
      message,
    });
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  });

  app.post('/api/admin/support/reply', async (req: AuthRequest, res) => {
    const actor = await resolveAdminActor(req);
    if (!actor) {
      res.status(403).json({ error: 'Admin privileges required.' });
      return;
    }
    const { ticketId, status, adminReply } = req.body ?? {};
    if (typeof ticketId !== 'string' || !ticketId.trim() || typeof adminReply !== 'string') {
      res.status(400).json({ error: 'ticketId and adminReply are required.' });
      return;
    }
    const result = gameEngine.replySupportTicket({
      ticketId: ticketId.trim(),
      status,
      adminReply,
      repliedBy: actor,
    });
    if (!result.ok) {
      res.status(404).json(result);
      return;
    }
    res.json(result);
  });

  app.post('/api/admin/games/update', async (req: AuthRequest, res) => {
    const actor = await resolveAdminActor(req);
    if (!actor) {
      res.status(403).json({ error: 'Admin privileges required.' });
      return;
    }
    const { gameId, enabled, entryFee, rewardMultiplier } = req.body ?? {};
    if (typeof gameId !== 'string') {
      res.status(400).json({ error: 'gameId required.' });
      return;
    }
    const result = gameEngine.updateGameConfig(
      gameId as GameId,
      { enabled, entryFee, rewardMultiplier },
      actor
    );
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  });

  app.post('/api/admin/rooms/close', async (req: AuthRequest, res) => {
    const actor = await resolveAdminActor(req);
    if (!actor) {
      res.status(403).json({ error: 'Admin privileges required.' });
      return;
    }
    const { roomCode } = req.body ?? {};
    if (typeof roomCode !== 'string' || !roomCode.trim()) {
      res.status(400).json({ error: 'roomCode required.' });
      return;
    }
    const result = gameEngine.closeRoomByAdmin(roomCode, actor);
    if (!result.ok) {
      res.status(404).json(result);
      return;
    }
    res.json(result);
  });

  app.post('/api/admin/broadcast', async (req: AuthRequest, res) => {
    const actor = await resolveAdminActor(req);
    if (!actor) {
      res.status(403).json({ error: 'Admin privileges required.' });
      return;
    }
    const { title, message, category } = req.body ?? {};
    if (typeof title !== 'string' || typeof message !== 'string' || !title.trim() || !message.trim()) {
      res.status(400).json({ error: 'Title and message are required.' });
      return;
    }
    const safeCat =
      category === 'reward' || category === 'tournament' || category === 'security' ? category : 'system';
    const item = gameEngine.publishBroadcast(title, message, safeCat, actor);
    res.json({ ok: true, notification: item });
  });

  app.post(
    '/api/admin/apk/upload',
    express.raw({
      type: ['application/vnd.android.package-archive', 'application/octet-stream'],
      limit: '82mb',
    }),
    async (req: AuthRequest, res) => {
      const actor = await resolveAdminActor(req);
      if (!actor) {
        res.status(403).json({ error: 'Admin privileges required.' });
        return;
      }
      if (!Buffer.isBuffer(req.body)) {
        res.status(400).json({ error: 'Send raw .apk binary payload with application/octet-stream.' });
        return;
      }
      const fileName = String(req.headers['x-apk-filename'] || req.query.fileName || 'dhoom-release.apk');
      const version = String(req.headers['x-apk-version'] || req.query.version || '1.0.0');
      const releaseNotes = String(req.headers['x-apk-notes'] || req.query.notes || 'Android APK Release');

      const result = saveUploadedApk({
        buffer: req.body,
        fileName,
        version,
        releaseNotes,
        uploadedBy: actor,
      });
      if (!result.ok) {
        res.status(400).json(result);
        return;
      }
      gameEngine.logSecurity(
        actor,
        'ADMIN_APK_UPLOADED',
        'info',
        `Loaded APK ${result.meta?.fileName} v${result.meta?.version} (${result.meta?.sizeBytes} bytes)`
      );
      res.json(result);
    }
  );

  app.delete('/api/admin/apk', async (req: AuthRequest, res) => {
    const actor = await resolveAdminActor(req);
    if (!actor) {
      res.status(403).json({ error: 'Admin privileges required.' });
      return;
    }
    deleteUploadedApk();
    gameEngine.logSecurity(actor, 'ADMIN_APK_REMOVED', 'warning', 'Removed hosted Android APK release.');
    res.json({ ok: true });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });
  server.on('upgrade', (request, socket, head) => {
    const pathname = (request.url || '').split('?')[0];
    if (pathname === '/ws') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    }
  });

  gameEngine.subscribe((event) => {
    const msg = JSON.stringify(event);
    if (event.type === 'support:update') {
      const targetUid = (event.payload as { userId?: string })?.userId;
      for (const c of clients) {
        if (targetUid && c.uid === targetUid && c.ws.readyState === WebSocket.OPEN) {
          c.ws.send(msg);
        }
      }
      return;
    }
    if (event.roomCode) {
      broadcastToRoom(event.roomCode, event);
      return;
    }
    for (const c of clients) {
      if (c.ws.readyState === WebSocket.OPEN) {
        c.ws.send(msg);
      }
    }
  });

  wss.on('connection', (ws) => {
    const meta: ClientSocketMeta = { ws, uid: null, displayName: 'Guest', roomCode: null, isAlive: true };
    clients.add(meta);

    ws.on('pong', () => {
      meta.isAlive = true;
    });

    // Send immediate state snapshot
    ws.send(
      JSON.stringify({
        type: 'rounds:tick',
        payload: {
          colourRound: gameEngine.colourRound,
          numberRound: gameEngine.numberRound,
          andarBaharRound: gameEngine.andarBaharRound,
        },
      })
    );
    ws.send(
      JSON.stringify({
        type: 'cricket:update',
        payload: { match: gameEngine.cricketLive, pollWinners: [] },
      })
    );

    ws.on('message', async (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as { type: string; payload?: Record<string, unknown> };
        const payload = msg.payload ?? {};

        if (msg.type === 'ping') {
          meta.isAlive = true;
          ws.send(JSON.stringify({ type: 'pong' }));
          return;
        }

        if (msg.type === 'auth') {
          const token = String(payload.token || '');
          const decoded = await verifyBearerToken(token);
          if (!decoded) {
            ws.send(JSON.stringify({ type: 'error', payload: { message: 'WebSocket authentication failed.' } }));
            return;
          }
          meta.uid = decoded.uid;
          meta.displayName = String(payload.displayName || decoded.name || decoded.email?.split('@')[0] || 'Player').slice(0, 32);

          // Automatically re-bind to active room on auth or explicit roomCode
          const requestedRoom = typeof payload.roomCode === 'string' ? payload.roomCode.trim().toUpperCase() : '';
          let activeUserRoom = requestedRoom ? gameEngine.rooms.get(requestedRoom) : undefined;
          if (!activeUserRoom || !activeUserRoom.players.some((p) => p.uid === meta.uid)) {
            activeUserRoom = Array.from(gameEngine.rooms.values()).find(
              (r) => r.status !== 'completed' && r.players.some((p) => p.uid === meta.uid)
            );
          }
          if (activeUserRoom) {
            meta.roomCode = activeUserRoom.roomCode;
            const seatPlayer = activeUserRoom.players.find((p) => p.uid === meta.uid);
            if (seatPlayer && !seatPlayer.connected) {
              seatPlayer.connected = true;
              activeUserRoom.updatedAt = Date.now();
              broadcastToRoom(activeUserRoom.roomCode, { type: 'room:state', payload: activeUserRoom });
            } else {
              ws.send(JSON.stringify({ type: 'room:state', payload: activeUserRoom }));
            }
          }

          ws.send(JSON.stringify({ type: 'auth:ok', payload: { uid: meta.uid, displayName: meta.displayName } }));
          return;
        }

        if (!meta.uid) {
          ws.send(JSON.stringify({ type: 'error', payload: { message: 'Sign in required for multiplayer actions.' } }));
          return;
        }

        if (msg.type === 'room:rejoin') {
          const code = String(payload.roomCode || '').trim().toUpperCase();
          const room = gameEngine.rooms.get(code);
          if (room && room.players.some((p) => p.uid === meta.uid)) {
            meta.roomCode = room.roomCode;
            const p = room.players.find((x) => x.uid === meta.uid);
            if (p) p.connected = true;
            room.updatedAt = Date.now();
            broadcastToRoom(room.roomCode, { type: 'room:state', payload: room });
          }
          return;
        }

        if (!gameEngine.checkRateLimit(meta.uid, 90, 10000)) {
          ws.send(JSON.stringify({ type: 'error', payload: { message: 'Action rate limit exceeded.' } }));
          return;
        }

        if (msg.type === 'room:create') {
          const gameId = payload.gameId as GameId;
          const mode = payload.mode === 'practice' ? 'practice' : 'multiplayer';
          const isPrivate = Boolean(payload.isPrivate);
          const maxPlayers = typeof payload.maxPlayers === 'number' ? payload.maxPlayers : undefined;
          const entryFeeOverride =
            payload.isFree === true
              ? 0
              : typeof payload.entryFee === 'number'
                ? payload.entryFee
                : undefined;
          const room = gameEngine.createRoom(
            gameId,
            meta.uid,
            meta.displayName,
            mode,
            isPrivate,
            maxPlayers,
            entryFeeOverride
          );
          meta.roomCode = room.roomCode;
          broadcastToRoom(room.roomCode, { type: 'room:state', payload: room });
          return;
        }

        if (msg.type === 'room:matchmake') {
          const gameId = payload.gameId as GameId;
          const maxPlayers = typeof payload.maxPlayers === 'number' ? payload.maxPlayers : undefined;
          const entryFeeOverride = typeof payload.entryFee === 'number' ? payload.entryFee : undefined;
          const room = gameEngine.findOrCreateMatchmaking(
            gameId,
            meta.uid,
            meta.displayName,
            maxPlayers,
            entryFeeOverride
          );
          meta.roomCode = room.roomCode;
          broadcastToRoom(room.roomCode, { type: 'room:state', payload: room });
          return;
        }

        if (msg.type === 'room:join') {
          const code = String(payload.roomCode || '');
          const expectedGameId = typeof payload.expectedGameId === 'string' ? (payload.expectedGameId as GameId) : undefined;
          const result = gameEngine.joinRoom(code, meta.uid, meta.displayName, expectedGameId);
          if (result.error || !result.room) {
            ws.send(JSON.stringify({ type: 'error', payload: { message: result.error || 'Cannot join room.' } }));
            return;
          }
          meta.roomCode = result.room.roomCode;
          broadcastToRoom(result.room.roomCode, { type: 'room:state', payload: result.room });
          return;
        }

        if (msg.type === 'room:start_early') {
          const code = String(payload.roomCode || meta.roomCode || '');
          const result = gameEngine.startRoomEarly(code, meta.uid);
          if (result.error || !result.room) {
            ws.send(JSON.stringify({ type: 'error', payload: { message: result.error || 'Cannot start room.' } }));
            return;
          }
          broadcastToRoom(result.room.roomCode, { type: 'room:state', payload: result.room });
          return;
        }

        if (msg.type === 'room:leave') {
          const code = String(payload.roomCode || meta.roomCode || '');
          const res = gameEngine.leaveWaitingRoom(code, meta.uid);
          if (res.refunds && res.refunds.length > 0) {
            for (const c of clients) {
              if (c.roomCode === code && c.ws.readyState === WebSocket.OPEN) {
                const mine = res.refunds.find((r) => r.uid === c.uid);
                c.ws.send(
                  JSON.stringify({
                    type: 'room:state',
                    payload: res.cancelled ? null : res.room ?? null,
                    receipt: mine,
                  })
                );
                if (res.cancelled || c.uid === meta.uid) {
                  c.roomCode = null;
                }
              }
            }
          } else if (res.room) {
            meta.roomCode = null;
            broadcastToRoom(res.room.roomCode, { type: 'room:state', payload: res.room });
          } else {
            meta.roomCode = null;
          }
          return;
        }

        const actionCode = String(payload.roomCode || meta.roomCode || '');
        const actionRes = await executeRoomAction(msg.type, actionCode, meta.uid, payload);
        if (actionRes.error) {
          ws.send(JSON.stringify({ type: 'error', payload: { message: actionRes.error } }));
        }
      } catch {
        ws.send(JSON.stringify({ type: 'error', payload: { message: 'Malformed WebSocket message.' } }));
      }
    });

    ws.on('close', () => {
      if (meta.uid) {
        gameEngine.markDisconnected(meta.uid);
      }
      clients.delete(meta);
    });
  });

  // WebSocket 25s ping keepalive (prevents Cloud Run idle connection drops)
  setInterval(() => {
    for (const c of clients) {
      if (!c.isAlive) {
        c.ws.terminate();
        clients.delete(c);
        continue;
      }
      c.isAlive = false;
      if (c.ws.readyState === WebSocket.OPEN) {
        c.ws.ping();
      }
    }
  }, 25_000);

  // Live Real-Cricket Fantasy H2H auto-sync every 15 seconds
  setInterval(() => {
    void (async () => {
      for (const room of gameEngine.rooms.values()) {
        if (room.gameId !== 'fantasy_cricket' || room.status === 'completed') continue;
        const st = room.gameState as unknown as FantasyH2HState;
        if (!st?.eventId || Object.keys(st.squads || {}).length === 0) continue;
        try {
          const match = await realCricketService.getMatchDetail(st.leagueId, st.eventId, true);
          const res = gameEngine.refreshFantasyRoomScores(room.roomCode, match);
          if (res.room) {
            broadcastToRoom(res.room.roomCode, {
              type: 'room:state',
              payload: res.room,
              receipt: res.receipt,
              receipts: res.receipts,
            });
          }
        } catch {
          // ignore transient external API fetch error
        }
      }
    })();
  }, 15_000);

  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: process.env.DISABLE_HMR === 'true' ? false : { server },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`DHOOM server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
