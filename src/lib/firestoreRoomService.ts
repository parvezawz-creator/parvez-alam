import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase.ts';
import { executeCarromShot, createInitialCarromState, type CarromState } from '../shared/carromEngine.ts';
import { applyChessMove, createInitialChessState, type ChessPieceType, type ChessState } from '../shared/chessEngine.ts';
import { createInitialLudoState, moveLudoToken, rollLudoDice, type LudoState } from '../shared/ludoEngine.ts';
import { createInitialPoolState, executePoolShot, type PoolState } from '../shared/poolEngine.ts';
import type { GameId, MultiplayerRoomState, RoomPlayer } from '../shared/types.ts';

export type ArenaFirestoreGameId = 'ludo' | 'chess' | 'carrom' | 'pool';

export interface FirestoreOpenRoomSummary {
  roomCode: string;
  gameId: ArenaFirestoreGameId;
  hostName: string;
  entryFee: number;
  potCoins: number;
  playerCount: number;
  maxPlayers: number;
}

export interface ArenaRoomSnapshotResult {
  room: MultiplayerRoomState;
  cancelled: boolean;
}

const ARENA_ROOM_COLLECTION = 'arenaRooms';
const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_STATE_JSON_LEN = 58_000;

export function isArenaFirestoreGame(gameId: GameId | string): gameId is ArenaFirestoreGameId {
  return gameId === 'ludo' || gameId === 'chess' || gameId === 'carrom' || gameId === 'pool';
}

export function generateArenaRoomCode(): string {
  const bytes = new Uint8Array(6);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += ROOM_CODE_ALPHABET[bytes[i] % ROOM_CODE_ALPHABET.length];
  }
  return code;
}

function fairDiceRng(min: number, max: number): number {
  const span = Math.max(1, max - min);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    return min + (arr[0] % span);
  }
  return min + Math.floor(Math.random() * span);
}

function createInitialGameState(gameId: ArenaFirestoreGameId, playerCount: number): Record<string, unknown> {
  if (gameId === 'ludo') {
    return createInitialLudoState(Math.max(2, Math.min(4, playerCount))) as unknown as Record<string, unknown>;
  }
  if (gameId === 'chess') {
    return createInitialChessState() as unknown as Record<string, unknown>;
  }
  if (gameId === 'carrom') {
    return createInitialCarromState() as unknown as Record<string, unknown>;
  }
  return createInitialPoolState() as unknown as Record<string, unknown>;
}

function serializeGameState(gameId: ArenaFirestoreGameId, state: Record<string, unknown>): string {
  let json = JSON.stringify(state);
  if (json.length > MAX_STATE_JSON_LEN && gameId === 'chess') {
    const chess = state as unknown as ChessState;
    const trimmed: ChessState = {
      ...chess,
      moveHistory: chess.moveHistory.slice(-40),
    };
    json = JSON.stringify(trimmed);
  }
  return json;
}

function parseTimestampMs(raw: unknown): number {
  if (raw && typeof (raw as { toMillis?: () => number }).toMillis === 'function') {
    return (raw as { toMillis: () => number }).toMillis();
  }
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  return Date.now();
}

function safeName(raw: string): string {
  const cleaned = raw.trim().slice(0, 32);
  return cleaned || 'Player';
}

function docDataToRoom(data: Record<string, unknown>): ArenaRoomSnapshotResult {
  const statusRaw = String(data.status || 'waiting');
  const cancelled = statusRaw === 'cancelled';
  let players: RoomPlayer[] = [];
  let gameState: Record<string, unknown> = {};
  try {
    const parsedPlayers = JSON.parse(String(data.playersJson || '[]'));
    if (Array.isArray(parsedPlayers)) {
      players = parsedPlayers as RoomPlayer[];
    }
  } catch {
    players = [];
  }
  try {
    const parsedState = JSON.parse(String(data.stateJson || '{}'));
    if (parsedState && typeof parsedState === 'object') {
      gameState = parsedState as Record<string, unknown>;
    }
  } catch {
    gameState = {};
  }

  const room: MultiplayerRoomState = {
    roomCode: String(data.roomCode || ''),
    gameId: String(data.gameId || 'ludo') as GameId,
    mode: 'multiplayer',
    isPrivate: Boolean(data.isPrivate),
    hostUid: String(data.hostUid || ''),
    entryFee: Number(data.entryFee || 0),
    potCoins: Number(data.potCoins || 0),
    maxPlayers: Number(data.maxPlayers || 2),
    status: (statusRaw === 'active' || statusRaw === 'completed' ? statusRaw : 'waiting'),
    players,
    turnSeat: Number(data.turnSeat || 0),
    winnerUid: data.winnerUid ? String(data.winnerUid) : null,
    gameState,
    updatedAt: parseTimestampMs(data.updatedAt),
  };

  return { room, cancelled };
}

export async function createFirestoreArenaRoom(params: {
  gameId: ArenaFirestoreGameId;
  hostUid: string;
  hostDisplayName: string;
  isPrivate: boolean;
  maxPlayers?: number;
  entryFee?: number;
}): Promise<MultiplayerRoomState> {
  const maxPlayers = params.gameId === 'ludo' ? Math.max(2, Math.min(4, Math.round(params.maxPlayers ?? 4))) : 2;
  const entryFee = Math.max(0, Math.min(10000, Math.round(params.entryFee ?? 0)));
  const hostPlayer: RoomPlayer = {
    uid: params.hostUid,
    displayName: safeName(params.hostDisplayName),
    seat: 0,
    connected: true,
    ready: true,
    score: 0,
  };

  for (let attempt = 0; attempt < 5; attempt++) {
    const roomCode = generateArenaRoomCode();
    const ref = doc(db, ARENA_ROOM_COLLECTION, roomCode);
    const existing = await getDoc(ref);
    if (existing.exists()) continue;

    const initialState = createInitialGameState(params.gameId, maxPlayers);
    const payload = {
      roomCode,
      gameId: params.gameId,
      hostUid: params.hostUid,
      isPrivate: params.isPrivate,
      status: 'waiting',
      maxPlayers,
      entryFee,
      potCoins: entryFee,
      turnSeat: 0,
      winnerUid: '',
      playerUids: [params.hostUid],
      playersJson: JSON.stringify([hostPlayer]),
      stateJson: serializeGameState(params.gameId, initialState),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    try {
      await setDoc(ref, payload);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `${ARENA_ROOM_COLLECTION}/${roomCode}`);
    }

    return {
      roomCode,
      gameId: params.gameId,
      mode: 'multiplayer',
      isPrivate: params.isPrivate,
      hostUid: params.hostUid,
      entryFee,
      potCoins: entryFee,
      maxPlayers,
      status: 'waiting',
      players: [hostPlayer],
      turnSeat: 0,
      winnerUid: null,
      gameState: initialState,
      updatedAt: Date.now(),
    };
  }

  throw new Error('Could not generate a unique room code. Please try again.');
}

export async function lookupFirestoreArenaRoom(roomCode: string): Promise<{
  roomCode: string;
  gameId: ArenaFirestoreGameId;
  entryFee: number;
  potCoins: number;
  status: string;
  playerCount: number;
  maxPlayers: number;
  playerUids: string[];
  cancelled: boolean;
} | null> {
  const code = roomCode.trim().toUpperCase();
  if (!/^[A-Z0-9_-]{4,16}$/.test(code)) return null;
  try {
    const snap = await getDoc(doc(db, ARENA_ROOM_COLLECTION, code));
    if (!snap.exists()) return null;
    const data = snap.data() as Record<string, unknown>;
    const gameId = String(data.gameId || '');
    if (!isArenaFirestoreGame(gameId)) return null;
    const playerUids = Array.isArray(data.playerUids) ? (data.playerUids as string[]) : [];
    const statusRaw = String(data.status || 'waiting');
    return {
      roomCode: String(data.roomCode || code),
      gameId,
      entryFee: Number(data.entryFee || 0),
      potCoins: Number(data.potCoins || 0),
      status: statusRaw,
      playerCount: playerUids.length,
      maxPlayers: Number(data.maxPlayers || 2),
      playerUids,
      cancelled: statusRaw === 'cancelled',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `${ARENA_ROOM_COLLECTION}/${code}`);
  }
}

export async function listFirestoreOpenRooms(gameId: ArenaFirestoreGameId): Promise<FirestoreOpenRoomSummary[]> {
  try {
    const q = query(
      collection(db, ARENA_ROOM_COLLECTION),
      where('status', '==', 'waiting'),
      where('isPrivate', '==', false),
      limit(30)
    );
    const snap = await getDocs(q);
    const rows: Array<FirestoreOpenRoomSummary & { updatedAt: number }> = [];
    for (const d of snap.docs) {
      const data = d.data() as Record<string, unknown>;
      if (String(data.gameId) !== gameId) continue;
      const { room, cancelled } = docDataToRoom(data);
      if (cancelled || room.players.length >= (room.maxPlayers ?? 2)) continue;
      rows.push({
        roomCode: room.roomCode,
        gameId,
        hostName: room.players[0]?.displayName || 'Player',
        entryFee: room.entryFee,
        potCoins: room.potCoins,
        playerCount: room.players.length,
        maxPlayers: room.maxPlayers ?? 2,
        updatedAt: room.updatedAt,
      });
    }
    rows.sort((a, b) => b.updatedAt - a.updatedAt);
    return rows.slice(0, 10).map(({ updatedAt: _omit, ...rest }) => rest);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, ARENA_ROOM_COLLECTION);
  }
}

export async function joinFirestoreArenaRoom(params: {
  roomCode: string;
  uid: string;
  displayName: string;
  expectedGameId?: GameId;
}): Promise<{ room: MultiplayerRoomState; rejoined: boolean }> {
  const code = params.roomCode.trim().toUpperCase();
  const ref = doc(db, ARENA_ROOM_COLLECTION, code);

  try {
    return await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) {
        throw new Error('Room code not found. Ask your friend to create a fresh code.');
      }
      const data = snap.data() as Record<string, unknown>;
      const gameId = String(data.gameId || '') as GameId;
      if (!isArenaFirestoreGame(gameId)) {
        throw new Error('Unsupported cloud room game.');
      }
      if (params.expectedGameId && gameId !== params.expectedGameId) {
        throw new Error(`This room code is for ${gameId}, not ${params.expectedGameId}.`);
      }

      const statusRaw = String(data.status || 'waiting');
      if (statusRaw === 'cancelled') {
        throw new Error('This room was cancelled by the host.');
      }

      const { room } = docDataToRoom(data);
      const existingPlayer = room.players.find((p) => p.uid === params.uid);
      if (existingPlayer) {
        return { room, rejoined: true };
      }
      if (statusRaw !== 'waiting') {
        throw new Error('This match has already started.');
      }
      const maxPlayers = room.maxPlayers ?? 2;
      if (room.players.length >= maxPlayers) {
        throw new Error('This room is already full.');
      }

      const nextSeat = room.players.length;
      const newPlayer: RoomPlayer = {
        uid: params.uid,
        displayName: safeName(params.displayName),
        seat: nextSeat,
        connected: true,
        ready: true,
        score: 0,
      };
      const nextPlayers = [...room.players, newPlayer];
      const nextPlayerUids = nextPlayers.map((p) => p.uid);
      const nextPot = room.potCoins + room.entryFee;
      const nextStatus = nextPlayers.length >= maxPlayers ? 'active' : 'waiting';
      const nextGameState =
        gameId === 'ludo' && nextStatus === 'active'
          ? (createInitialLudoState(nextPlayers.length) as unknown as Record<string, unknown>)
          : room.gameState;

      tx.update(ref, {
        playerUids: nextPlayerUids,
        playersJson: JSON.stringify(nextPlayers),
        status: nextStatus,
        potCoins: nextPot,
        stateJson: serializeGameState(gameId, nextGameState),
        updatedAt: serverTimestamp(),
      });

      return {
        room: {
          ...room,
          players: nextPlayers,
          potCoins: nextPot,
          status: nextStatus,
          gameState: nextGameState,
          updatedAt: Date.now(),
        },
        rejoined: false,
      };
    });
  } catch (error) {
    if (error instanceof Error && !error.message.toLowerCase().includes('permission')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `${ARENA_ROOM_COLLECTION}/${code}`);
  }
}

export async function findOrCreateFirestoreArenaRoom(params: {
  gameId: ArenaFirestoreGameId;
  uid: string;
  displayName: string;
  maxPlayers?: number;
  entryFee?: number;
}): Promise<{ room: MultiplayerRoomState; created: boolean; rejoined: boolean }> {
  const maxPlayers = params.gameId === 'ludo' ? Math.max(2, Math.min(4, Math.round(params.maxPlayers ?? 4))) : 2;
  const entryFee = Math.max(0, Math.min(10000, Math.round(params.entryFee ?? 0)));

  const q = query(
    collection(db, ARENA_ROOM_COLLECTION),
    where('status', '==', 'waiting'),
    where('isPrivate', '==', false),
    limit(30)
  );

  try {
    const snap = await getDocs(q);
    for (const d of snap.docs) {
      const data = d.data() as Record<string, unknown>;
      if (String(data.gameId) !== params.gameId) continue;
      if (Number(data.maxPlayers || 2) !== maxPlayers) continue;
      if (Number(data.entryFee || 0) !== entryFee) continue;
      const playerUids = Array.isArray(data.playerUids) ? (data.playerUids as string[]) : [];
      if (playerUids.includes(params.uid)) {
        const { room } = docDataToRoom(data);
        return { room, created: false, rejoined: true };
      }
      if (playerUids.length >= maxPlayers) continue;
      try {
        const joined = await joinFirestoreArenaRoom({
          roomCode: String(data.roomCode || d.id),
          uid: params.uid,
          displayName: params.displayName,
          expectedGameId: params.gameId,
        });
        return { room: joined.room, created: false, rejoined: joined.rejoined };
      } catch {
        // Race with another joiner; try next open room
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, ARENA_ROOM_COLLECTION);
  }

  const created = await createFirestoreArenaRoom({
    gameId: params.gameId,
    hostUid: params.uid,
    hostDisplayName: params.displayName,
    isPrivate: false,
    maxPlayers,
    entryFee,
  });
  return { room: created, created: true, rejoined: false };
}

export async function startFirestoreArenaRoomEarly(params: {
  roomCode: string;
  uid: string;
}): Promise<MultiplayerRoomState> {
  const code = params.roomCode.trim().toUpperCase();
  const ref = doc(db, ARENA_ROOM_COLLECTION, code);

  try {
    return await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) throw new Error('Room not found.');
      const data = snap.data() as Record<string, unknown>;
      const { room, cancelled } = docDataToRoom(data);
      if (cancelled) throw new Error('Room was cancelled.');
      if (room.hostUid !== params.uid) throw new Error('Only the host can start the match early.');
      if (room.status !== 'waiting') throw new Error('Match is already active.');
      if (room.players.length < 2) throw new Error('Wait for at least 2 players to join.');
      if (!isArenaFirestoreGame(room.gameId)) throw new Error('Unsupported game.');

      const nextState =
        room.gameId === 'ludo'
          ? (createInitialLudoState(room.players.length) as unknown as Record<string, unknown>)
          : room.gameState;

      tx.update(ref, {
        status: 'active',
        turnSeat: 0,
        playersJson: JSON.stringify(room.players),
        stateJson: serializeGameState(room.gameId, nextState),
        updatedAt: serverTimestamp(),
      });

      return {
        ...room,
        status: 'active',
        turnSeat: 0,
        gameState: nextState,
        updatedAt: Date.now(),
      };
    });
  } catch (error) {
    if (error instanceof Error && !error.message.toLowerCase().includes('permission')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `${ARENA_ROOM_COLLECTION}/${code}`);
  }
}

export async function cancelFirestoreArenaRoom(params: {
  roomCode: string;
  uid: string;
}): Promise<boolean> {
  const code = params.roomCode.trim().toUpperCase();
  const ref = doc(db, ARENA_ROOM_COLLECTION, code);

  try {
    return await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) return false;
      const data = snap.data() as Record<string, unknown>;
      if (String(data.status || '') !== 'waiting') return false;
      const playerUids = Array.isArray(data.playerUids) ? (data.playerUids as string[]) : [];
      if (!playerUids.includes(params.uid)) return false;

      tx.update(ref, {
        status: 'cancelled',
        updatedAt: serverTimestamp(),
      });
      return true;
    });
  } catch {
    return false;
  }
}

export async function applyFirestoreArenaAction(params: {
  roomCode: string;
  uid: string;
  type: string;
  payload: Record<string, unknown>;
}): Promise<MultiplayerRoomState> {
  const code = params.roomCode.trim().toUpperCase();
  const ref = doc(db, ARENA_ROOM_COLLECTION, code);

  try {
    return await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) throw new Error('Room not found.');
      const data = snap.data() as Record<string, unknown>;
      const { room, cancelled } = docDataToRoom(data);
      if (cancelled) throw new Error('This room was cancelled.');
      if (room.status !== 'active') {
        throw new Error(room.status === 'waiting' ? 'Wait for opponent to join first.' : 'Match already completed.');
      }
      if (!isArenaFirestoreGame(room.gameId)) throw new Error('Unsupported game.');

      const player = room.players.find((p) => p.uid === params.uid);
      if (!player) throw new Error('You are not seated in this room.');

      let nextState: Record<string, unknown> = room.gameState;
      let nextTurnSeat = room.turnSeat;
      let nextStatus: 'active' | 'completed' = 'active';
      let nextWinnerUid = '';
      const nextPlayers = room.players.map((p) => ({ ...p }));

      if (params.type === 'ludo:roll' && room.gameId === 'ludo') {
        const res = rollLudoDice(room.gameState as unknown as LudoState, player.seat, nextPlayers.length, fairDiceRng);
        if (!res.ok || !res.state) throw new Error(res.error || 'Cannot roll right now.');
        nextState = res.state as unknown as Record<string, unknown>;
        nextTurnSeat = res.state.turnSeat;
      } else if (params.type === 'ludo:move' && room.gameId === 'ludo') {
        const tokenIndex = Number(params.payload.tokenIndex);
        const res = moveLudoToken(room.gameState as unknown as LudoState, player.seat, tokenIndex);
        if (!res.ok || !res.state) throw new Error(res.error || 'Invalid token move.');
        res.state.playerColors.forEach((col, idx) => {
          if (nextPlayers[idx]) {
            nextPlayers[idx].score = res.state!.tokens[col].filter((p) => p === 56).length;
          }
        });
        nextState = res.state as unknown as Record<string, unknown>;
        nextTurnSeat = res.state.turnSeat;
        if (res.state.phase === 'finished' && res.state.winnerSeat !== null) {
          nextStatus = 'completed';
          nextWinnerUid = nextPlayers[res.state.winnerSeat]?.uid || '';
        }
      } else if (params.type === 'chess:move' && room.gameId === 'chess') {
        const from = params.payload.from as [number, number];
        const to = params.payload.to as [number, number];
        const promotion = params.payload.promotion as ChessPieceType | undefined;
        const res = applyChessMove(room.gameState as unknown as ChessState, player.seat, from, to, promotion);
        if (!res.ok || !res.state) throw new Error(res.error || 'Illegal chess move.');
        nextState = res.state as unknown as Record<string, unknown>;
        nextTurnSeat = res.state.turn === 'w' ? 0 : 1;
        if (res.state.outcome !== 'ongoing') {
          nextStatus = 'completed';
          if (res.state.winnerSeat !== null && nextPlayers[res.state.winnerSeat]) {
            nextWinnerUid = nextPlayers[res.state.winnerSeat].uid;
            nextPlayers[res.state.winnerSeat].score = 1;
          }
        }
      } else if (params.type === 'chess:resign' && room.gameId === 'chess') {
        const currChess = room.gameState as unknown as ChessState;
        const winnerSeat = player.seat === 0 ? 1 : 0;
        const updatedChess: ChessState = {
          ...currChess,
          outcome: 'resigned',
          winnerSeat,
          resignedSeat: player.seat,
          lastEvent: `${player.displayName} resigned. ${nextPlayers[winnerSeat]?.displayName || 'Opponent'} wins!`,
        };
        nextState = updatedChess as unknown as Record<string, unknown>;
        nextStatus = 'completed';
        nextWinnerUid = nextPlayers[winnerSeat]?.uid || '';
        if (nextPlayers[winnerSeat]) nextPlayers[winnerSeat].score = 1;
      } else if (params.type === 'carrom:shoot' && room.gameId === 'carrom') {
        const shotId = `cs_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        const res = executeCarromShot(
          room.gameState as unknown as CarromState,
          player.seat,
          Number(params.payload.strikerX),
          Number(params.payload.angle),
          Number(params.payload.power),
          shotId
        );
        if (!res.ok || !res.state) throw new Error(res.error || 'Carrom shot rejected.');
        if (nextPlayers[0]) nextPlayers[0].score = res.state.scores[0];
        if (nextPlayers[1]) nextPlayers[1].score = res.state.scores[1];
        nextState = res.state as unknown as Record<string, unknown>;
        nextTurnSeat = res.state.turnSeat;
        if (res.state.winnerSeat !== null) {
          nextStatus = 'completed';
          nextWinnerUid = nextPlayers[res.state.winnerSeat]?.uid || '';
        }
      } else if (params.type === 'pool:shoot' && room.gameId === 'pool') {
        const shotId = `ps_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        const cuePos = params.payload.cuePos as { x: number; y: number } | undefined;
        const res = executePoolShot(
          room.gameState as unknown as PoolState,
          player.seat,
          Number(params.payload.angle),
          Number(params.payload.power),
          shotId,
          cuePos
        );
        if (!res.ok || !res.state) throw new Error(res.error || 'Pool shot rejected.');
        for (let s = 0; s < 2; s++) {
          const grp = res.state.seatGroups[s];
          if (nextPlayers[s]) {
            nextPlayers[s].score = grp
              ? res.state.balls.filter(
                  (b) => b.pocketed && (grp === 'solid' ? b.num >= 1 && b.num <= 7 : b.num >= 9 && b.num <= 15)
                ).length
              : 0;
          }
        }
        nextState = res.state as unknown as Record<string, unknown>;
        nextTurnSeat = res.state.turnSeat;
        if (res.state.winnerSeat !== null) {
          nextStatus = 'completed';
          nextWinnerUid = nextPlayers[res.state.winnerSeat]?.uid || '';
        }
      } else {
        throw new Error('Action not supported in cloud room mode.');
      }

      tx.update(ref, {
        status: nextStatus,
        turnSeat: nextTurnSeat,
        winnerUid: nextWinnerUid,
        playersJson: JSON.stringify(nextPlayers),
        stateJson: serializeGameState(room.gameId, nextState),
        updatedAt: serverTimestamp(),
      });

      return {
        ...room,
        status: nextStatus,
        turnSeat: nextTurnSeat,
        winnerUid: nextWinnerUid || null,
        players: nextPlayers,
        gameState: nextState,
        updatedAt: Date.now(),
      };
    });
  } catch (error) {
    if (error instanceof Error && !error.message.toLowerCase().includes('permission')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `${ARENA_ROOM_COLLECTION}/${code}`);
  }
}

export function subscribeFirestoreArenaRoom(
  roomCode: string,
  onUpdate: (result: ArenaRoomSnapshotResult) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const code = roomCode.trim().toUpperCase();
  const ref = doc(db, ARENA_ROOM_COLLECTION, code);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) return;
      onUpdate(docDataToRoom(snap.data() as Record<string, unknown>));
    },
    (err) => {
      if (onError) onError(err);
      else handleFirestoreError(err, OperationType.GET, `${ARENA_ROOM_COLLECTION}/${code}`);
    }
  );
}
