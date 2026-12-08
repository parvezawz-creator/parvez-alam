import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  claimFirstRunAdminPassword,
  loginAdminWithPassword,
  updateClaimedAdminPassword,
  verifyAdminToken,
} from '../src/server/adminAuth.ts';
import {
  deleteUploadedApk,
  getApkStatus,
  isValidApkZipBuffer,
  sanitizeApkFileName,
  saveUploadedApk,
} from '../src/server/apkStorage.ts';
import { findBestCandyMove } from '../src/shared/candyEngine.ts';
import {
  formatSlotRoundId,
  isStandaloneHigherWinSlot,
  PREDICTION_ROUND_DURATION_MS,
  sha256Hex,
  StandaloneRoundManager,
  type ExternalLivePoolBet,
} from '../src/shared/standaloneRoundEngine.ts';
import {
  applyLudoMove,
  createInitialLudoState,
  gameEngine,
  getLegalLudoTokens,
  signReceipt,
  verifyReceipt,
} from '../src/server/gameEngine.ts';
import { buildDirectoryZipBuffer } from '../src/server/zipBuilder.ts';
import {
  createInitialChessState,
  getLegalMovesForSquare,
  makeChessMove,
  pickBotChessMove,
} from '../src/games/chessEngine.ts';

describe('MALAMAL 365 Server-Authoritative Engine', () => {
  it('Ludo requires a 6 to launch from yard and handles opponent capture', () => {
    const state = createInitialLudoState();
    expect(getLegalLudoTokens(state, 0, 4)).toEqual([]);
    expect(getLegalLudoTokens(state, 0, 6)).toEqual([0, 1, 2, 3]);

    // Put seat 0 at progress 14 (global 14, non-safe) and seat 1 at progress 1 (global 14)
    state.tokens[0][0] = 10;
    state.tokens[1][0] = 1; // global tile 14
    state.lastDice = 4;
    state.mustRoll = false;

    const res = applyLudoMove(state, 0, 0, 2);
    expect(res.error).toBeUndefined();
    expect(res.nextState.tokens[0][0]).toBe(14);
    expect(res.nextState.tokens[1][0]).toBe(-1); // captured back to yard
    expect(res.nextTurnSeat).toBe(0); // bonus turn on capture
  });

  it('Chess generates 20 legal opening moves for White and detects checkmate', () => {
    const chess = createInitialChessState();
    let totalMoves = 0;
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        totalMoves += getLegalMovesForSquare(chess, r, c).length;
      }
    }
    expect(totalMoves).toBe(20);

    // Fool's Mate sequence: f3, e5, g4, Qh4#
    let s = makeChessMove(chess, [6, 5], [5, 5]);
    s = makeChessMove(s, [1, 4], [3, 4]);
    s = makeChessMove(s, [6, 6], [4, 6]);
    s = makeChessMove(s, [0, 3], [4, 7]);
    expect(s.winner).toBe('b');
    expect(s.inCheck).toBe(true);
    expect(pickBotChessMove(chess)).not.toBeNull();
  });

  it('HMAC settlement receipt verifies valid payloads and rejects tampering', () => {
    const receipt = signReceipt({
      uid: 'user_abc',
      action: 'ludo_win',
      gameId: 'ludo',
      netCoins: 180,
      rankPointsDelta: 30,
      won: true,
      summary: 'Won Royal Ludo',
    });
    expect(verifyReceipt(receipt)).toBe(true);
    expect(verifyReceipt({ ...receipt, netCoins: 99999 })).toBe(false);
  });

  it('Fantasy Cricket enforces 11 players and 100 credit cap', () => {
    const validIds = ['fp_1', 'fp_3', 'fp_4', 'fp_5', 'fp_6', 'fp_8', 'fp_9', 'fp_11', 'fp_13', 'fp_14', 'fp_18'];
    const ok = gameEngine.evaluateFantasySquad('u1', validIds, 'fp_1', 'fp_5', 100);
    expect(ok.ok).toBe(true);
    expect(ok.totalPoints).toBeGreaterThan(0);

    const invalid = gameEngine.evaluateFantasySquad('u1', validIds.slice(0, 9), 'fp_2', 'fp_7', 100);
    expect(invalid.ok).toBe(false);
  });

  it('Arcade anti-cheat rejects impossible score rates', () => {
    const sid = gameEngine.startArcadeSession('u_arc', 20);
    const cheat = gameEngine.submitArcadeScore('u_arc', sid, 999999, 32);
    expect(cheat.ok).toBe(false);
  });

  it('Admin Auth handles first-run password claim, scrypt login, token verification, and password update', () => {
    const claimed = claimFirstRunAdminPassword('parvezawz@gmail.com', 'SecretPass123!');
    expect(claimed.ok).toBe(true);
    expect(claimed.token?.startsWith('adm.')).toBe(true);
    expect(verifyAdminToken(claimed.token || '')?.email).toBe('parvezawz@gmail.com');

    const duplicate = claimFirstRunAdminPassword('other@example.com', 'AnotherPass123!');
    expect(duplicate.ok).toBe(false);

    const badLogin = loginAdminWithPassword('parvezawz@gmail.com', 'WrongPassword!');
    expect(badLogin.ok).toBe(false);

    const goodLogin = loginAdminWithPassword('parvezawz@gmail.com', 'SecretPass123!');
    expect(goodLogin.ok).toBe(true);

    const updated = updateClaimedAdminPassword('SecretPass123!', 'UpdatedPass456!');
    expect(updated.ok).toBe(true);

    const oldAfterUpdate = loginAdminWithPassword('parvezawz@gmail.com', 'SecretPass123!');
    expect(oldAfterUpdate.ok).toBe(false);

    const newAfterUpdate = loginAdminWithPassword('parvezawz@gmail.com', 'UpdatedPass456!');
    expect(newAfterUpdate.ok).toBe(true);
  });

  it('Packages Flutter Android APK kit into a valid PKZIP archive', () => {
    const flutterDir = path.resolve(process.cwd(), 'deliverables', 'flutter_app');
    const zipBuf = buildDirectoryZipBuffer(flutterDir, 'malamal365-android-apk-kit');
    expect(zipBuf.subarray(0, 2).toString('utf8')).toBe('PK');
    expect(zipBuf.byteLength).toBeGreaterThan(2000);
  });

  it('Validates, stores, reads, and deletes Android APK releases safely', () => {
    expect(sanitizeApkFileName('../evil/path/my-build')).toBe('my-build.apk');
    expect(isValidApkZipBuffer(Buffer.from('not-a-zip-binary'))).toBe(false);

    const fakeApk = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.alloc(128, 0x41)]);
    expect(isValidApkZipBuffer(fakeApk)).toBe(true);

    const saved = saveUploadedApk({
      buffer: fakeApk,
      fileName: 'malamal-v2.apk',
      version: '2.1.0',
      releaseNotes: 'Unit test APK release',
      uploadedBy: 'admin_test',
    });
    expect(saved.ok).toBe(true);
    expect(saved.meta?.sha256).toHaveLength(64);
    expect(getApkStatus().available).toBe(true);
    expect(getApkStatus().version).toBe('2.1.0');

    deleteUploadedApk();
    expect(getApkStatus().available).toBe(false);
  });

  it('Supports Admin live game configuration, global broadcasts, and closing rooms', () => {
    const original = gameEngine.gameConfigs.find((g) => g.id === 'chess');
    const prevFee = original?.entryFee ?? 50;

    const updated = gameEngine.updateGameConfig('chess', { entryFee: 75, rewardMultiplier: 2.5 }, 'admin_test');
    expect(updated.ok).toBe(true);
    expect(updated.game?.entryFee).toBe(75);
    expect(updated.game?.rewardMultiplier).toBe(2.5);

    // Restore original entryFee
    gameEngine.updateGameConfig('chess', { entryFee: prevFee, rewardMultiplier: original?.rewardMultiplier ?? 1.9 }, 'admin_test');

    const broadcast = gameEngine.publishBroadcast('Test Notice', 'Maintenance complete', 'system', 'admin_test');
    expect(broadcast.title).toBe('Test Notice');
    expect(gameEngine.announcements[0]?.id).toBe(broadcast.id);

    const room = gameEngine.createRoom('ludo', 'host_u1', 'Host', 'multiplayer', true);
    const closed = gameEngine.closeRoomByAdmin(room.roomCode, 'admin_test');
    expect(closed.ok).toBe(true);
    expect(gameEngine.rooms.has(room.roomCode)).toBe(false);
  });

  it('Creates and resolves player Help & Support tickets cleanly', () => {
    const created = gameEngine.createSupportTicket({
      userId: 'player_1',
      displayName: 'Test Player',
      userEmail: 'player1@example.com',
      category: 'apk_install',
      priority: 'high',
      subject: 'Need APK install help',
      message: 'How do I allow unknown sources on Android 14?',
    });
    expect(created.ok).toBe(true);
    expect(created.ticket?.status).toBe('open');

    const replied = gameEngine.replySupportTicket({
      ticketId: created.ticket!.id,
      status: 'resolved',
      adminReply: 'Enable Install Unknown Apps in Android Settings -> Browser.',
      repliedBy: 'parvezawz@gmail.com',
    });
    expect(replied.ok).toBe(true);
    expect(replied.ticket?.status).toBe('resolved');
    expect(replied.ticket?.adminReply).toContain('Android Settings');
  });

  it('Supports 3-player and 4-player Ludo rooms and cycles turns cleanly', () => {
    const room4 = gameEngine.createRoom('ludo', 'p1', 'Player 1', 'multiplayer', true, 4);
    expect(room4.maxPlayers).toBe(4);
    expect(room4.status).toBe('waiting');

    gameEngine.joinRoom(room4.roomCode, 'p2', 'Player 2');
    gameEngine.joinRoom(room4.roomCode, 'p3', 'Player 3');
    expect(room4.status).toBe('waiting');

    const full = gameEngine.joinRoom(room4.roomCode, 'p4', 'Player 4');
    expect(full.room?.status).toBe('active');
    expect(full.room?.players).toHaveLength(4);

    const state = createInitialLudoState();
    state.tokens[0][0] = 5;
    state.lastDice = 3;
    state.mustRoll = false;
    const step = applyLudoMove(state, 0, 0, 4);
    expect(step.nextTurnSeat).toBe(1);

    state.tokens[3][0] = 5;
    state.lastDice = 4;
    state.mustRoll = false;
    const wrap = applyLudoMove(state, 3, 0, 4);
    expect(wrap.nextTurnSeat).toBe(0);
  });

  it('Deals server-authoritative Andar Bahar rounds and handles 2-Player Candy Crush swaps', () => {
    const ab = gameEngine.playAndarBaharRound('u_ab', 'andar', 100);
    expect(ab.ok).toBe(true);
    expect(ab.dealtCards && ab.dealtCards.length).toBeGreaterThan(0);
    const lastCard = ab.dealtCards![ab.dealtCards!.length - 1];
    expect(lastCard.rank).toBe(ab.joker?.rank);
    expect(verifyReceipt(ab.receipt!)).toBe(true);

    const candyRoom = gameEngine.createRoom('candy_crush', 'c_p1', 'Candy 1', 'multiplayer', true, 2);
    gameEngine.joinRoom(candyRoom.roomCode, 'c_p2', 'Candy 2');
    expect(candyRoom.status).toBe('active');

    const board = (candyRoom.gameState as { board: number[][] }).board;
    const move = findBestCandyMove(board);
    expect(move).not.toBeNull();

    const swapRes = gameEngine.handleCandyAction(
      candyRoom.roomCode,
      'c_p1',
      move!.r1,
      move!.c1,
      move!.r2,
      move!.c2
    );
    expect(swapRes.error).toBeUndefined();
    expect(swapRes.steps && swapRes.steps.length).toBeGreaterThanOrEqual(1);
    expect(candyRoom.players[0].score).toBeGreaterThan(0);
  });

  it('Validates Colour Prediction combo picks (colour, big/small, number) and rejects invalid picks', () => {
    gameEngine.colourRound.secondsLeft = 12;
    gameEngine.colourRound.phase = 'open';
    expect(gameEngine.colourRound.roundDurationSec).toBe(40);
    expect(gameEngine.numberRound.roundDurationSec).toBe(40);
    expect(gameEngine.andarBaharRound.roundDurationSec).toBe(40);

    const okColour = gameEngine.placePredictionBet('u_pred', 'colour_game', 'emerald', 50);
    expect(okColour.ok).toBe(true);

    const okSize = gameEngine.placePredictionBet('u_pred', 'colour_game', 'big', 100);
    expect(okSize.ok).toBe(true);

    const okNum = gameEngine.placePredictionBet('u_pred', 'colour_game', '5', 25);
    expect(okNum.ok).toBe(true);

    const badPick = gameEngine.placePredictionBet('u_pred', 'colour_game', 'invalid_colour', 50);
    expect(badPick.ok).toBe(false);
  });

  it('Enforces highest-bet-loses settlement in Andar Bahar, Colour Prediction, and Number Prediction', async () => {
    const cryptoNode = await import('node:crypto');

    // 1. Andar Bahar: Paid quick deal forces staked side to lose with authentic card match
    const paidAb = gameEngine.playAndarBaharRound('u_ab_high', 'andar', 500);
    expect(paidAb.ok).toBe(true);
    expect(paidAb.winningSide).toBe('bahar');
    expect(paidAb.won).toBe(false);
    expect(paidAb.payout).toBe(0);
    const lastAbCard = paidAb.dealtCards![paidAb.dealtCards!.length - 1];
    expect(lastAbCard.rank).toBe(paidAb.joker?.rank);
    expect(lastAbCard.side).toBe('bahar');

    // 2. Andar Bahar Live Pool: Higher pool side loses
    gameEngine.andarBaharRound.secondsLeft = 12;
    gameEngine.andarBaharRound.phase = 'open';
    gameEngine.placeAndarBaharBet('u_ab_p1', 'andar', 500);
    gameEngine.placeAndarBaharBet('u_ab_p2', 'bahar', 100);
    gameEngine.settleAndarBaharRound();
    expect(gameEngine.andarBaharRound.lastSettled?.winningSide).toBe('bahar');

    gameEngine.andarBaharRound.secondsLeft = 12;
    gameEngine.andarBaharRound.phase = 'open';
    gameEngine.placeAndarBaharBet('u_ab_p3', 'andar', 150);
    gameEngine.placeAndarBaharBet('u_ab_p4', 'bahar', 600);
    gameEngine.settleAndarBaharRound();
    expect(gameEngine.andarBaharRound.lastSettled?.winningSide).toBe('andar');

    // 3. Colour Prediction: Clear previous round bets then verify Emerald (500) loses against Crimson (100) & Violet (100)
    gameEngine.settleRound('colour_game');
    gameEngine.colourRound.secondsLeft = 12;
    gameEngine.colourRound.phase = 'open';
    gameEngine.placePredictionBet('u_cp1', 'colour_game', 'emerald', 500);
    gameEngine.placePredictionBet('u_cp2', 'colour_game', 'crimson', 100);
    gameEngine.placePredictionBet('u_cp3', 'colour_game', 'violet', 100);
    gameEngine.settleRound('colour_game');
    const settledCol = gameEngine.colourRound.lastSettled!;
    expect(settledCol.colour).toBe('crimson'); // 200 liability < 450 (violet) < 1000 (emerald)
    const colSha = cryptoNode.createHash('sha256').update(settledCol.seedReveal).digest('hex');
    expect(colSha).toBe(settledCol.seedHash);

    // 4. Number Prediction: #7 (500) loses against all other digits (50 each), and Big (500) loses against Small (100)
    gameEngine.settleRound('number_game');
    gameEngine.numberRound.secondsLeft = 12;
    gameEngine.numberRound.phase = 'open';
    for (let d = 0; d <= 9; d++) {
      gameEngine.placePredictionBet(`u_np_${Math.floor(d / 5)}`, 'number_game', String(d), d === 7 ? 500 : 50);
    }
    gameEngine.settleRound('number_game');
    expect(gameEngine.numberRound.lastSettled?.number).not.toBe(7);

    gameEngine.numberRound.secondsLeft = 12;
    gameEngine.numberRound.phase = 'open';
    gameEngine.placePredictionBet('u_size_1', 'number_game', 'big', 500);
    gameEngine.placePredictionBet('u_size_2', 'number_game', 'small', 100);
    gameEngine.settleRound('number_game');
    expect(gameEngine.numberRound.lastSettled!.number).toBeLessThan(5);
  });

  it('StandaloneRoundManager runs Colour & Number Prediction cleanly without Node WebSocket server (Vercel/Netlify)', async () => {
    const cryptoNode = await import('node:crypto');
    const sample = 'colour_game:1700000000000:4:abcd1234';
    expect(sha256Hex(sample)).toBe(cryptoNode.createHash('sha256').update(sample).digest('hex'));

    let baseSlot = 45000000;
    while (
      isStandaloneHigherWinSlot('colour_game', baseSlot) ||
      isStandaloneHigherWinSlot('number_game', baseSlot)
    ) {
      baseSlot++;
    }
    const tStart = baseSlot * PREDICTION_ROUND_DURATION_MS + 2000; // 38s left
    const manager = new StandaloneRoundManager(tStart);

    expect(manager.colourRound.secondsLeft).toBe(38);
    expect(manager.colourRound.phase).toBe('open');
    expect(manager.numberRound.secondsLeft).toBe(38);
    expect(manager.numberRound.phase).toBe('open');
    expect(manager.colourRound.history.length).toBe(10);
    expect(manager.numberRound.history.length).toBe(10);

    // Place standalone Colour & Number bets
    const cBet1 = manager.placePredictionBet('u_static_1', 'colour_game', 'emerald', 500);
    const cBet2 = manager.placePredictionBet('u_static_2', 'colour_game', 'crimson', 100);
    const cBet3 = manager.placePredictionBet('u_static_3', 'colour_game', 'violet', 100);
    const nBet1 = manager.placePredictionBet('u_static_1', 'number_game', 'big', 500);
    const nBet2 = manager.placePredictionBet('u_static_2', 'number_game', 'small', 100);
    expect(cBet1.ok && cBet2.ok && cBet3.ok && nBet1.ok && nBet2.ok).toBe(true);

    // Lock phase at <= 3s
    const tLocked = baseSlot * PREDICTION_ROUND_DURATION_MS + 38000; // 2s left
    const lockedTick = manager.tick(tLocked);
    expect(lockedTick.colourRound.secondsLeft).toBe(2);
    expect(lockedTick.colourRound.phase).toBe('locked');
    expect(manager.placePredictionBet('u_static_3', 'colour_game', 'violet', 50).ok).toBe(false);

    // Advance into next 40s slot -> settles round and issues verifiable SHA-256 + receipts
    const tNext = (baseSlot + 1) * PREDICTION_ROUND_DURATION_MS + 500;
    const settledTick = manager.tick(tNext);
    expect(settledTick.colourRound.secondsLeft).toBe(40);
    expect(settledTick.colourRound.phase).toBe('open');
    expect(settledTick.colourRound.lastSettled?.colour).toBe('crimson');
    expect(settledTick.numberRound.lastSettled?.number).toBeLessThan(5);
    expect(settledTick.settlements.length).toBeGreaterThanOrEqual(4);

    const colReveal = settledTick.colourRound.lastSettled!.seedReveal;
    expect(cryptoNode.createHash('sha256').update(colReveal).digest('hex')).toBe(
      settledTick.colourRound.lastSettled!.seedHash
    );
  });

  it('Guarantees identical cross-user results and ~20% occasional higher-bet wins on server and static hosts', () => {
    // 1. Server engine occasional higher-bet wins (round sequence + explicit policy)
    gameEngine.colourRound.secondsLeft = 12;
    gameEngine.colourRound.phase = 'open';
    gameEngine.placePredictionBet('u_high_1', 'colour_game', 'emerald', 800);
    gameEngine.placePredictionBet('u_high_2', 'colour_game', 'crimson', 100);
    gameEngine.placePredictionBet('u_high_3', 'colour_game', 'violet', 100);
    gameEngine.settleRound('colour_game', 'highest');
    expect(gameEngine.colourRound.lastSettled?.colour).toBe('emerald');

    gameEngine.andarBaharRound.secondsLeft = 12;
    gameEngine.andarBaharRound.phase = 'open';
    gameEngine.placeAndarBaharBet('u_ab_high_1', 'andar', 700);
    gameEngine.placeAndarBaharBet('u_ab_high_2', 'bahar', 100);
    gameEngine.settleAndarBaharRound('highest');
    expect(gameEngine.andarBaharRound.lastSettled?.winningSide).toBe('andar');

    // 2. StandaloneRoundManager: Two separate browsers receiving multi-user bets in different order get identical results
    let lowSlot = 45000001;
    while (
      isStandaloneHigherWinSlot('colour_game', lowSlot) ||
      isStandaloneHigherWinSlot('number_game', lowSlot) ||
      isStandaloneHigherWinSlot('andar_bahar', lowSlot)
    ) {
      lowSlot++;
    }
    let highSlot = 45000001;
    while (!isStandaloneHigherWinSlot('colour_game', highSlot)) {
      highSlot++;
    }

    const deviceA = new StandaloneRoundManager(lowSlot * PREDICTION_ROUND_DURATION_MS + 3000);
    const deviceB = new StandaloneRoundManager(lowSlot * PREDICTION_ROUND_DURATION_MS + 3000);

    const betA = deviceA.placePredictionBet('user_a', 'colour_game', 'emerald', 600, 'bet_a1');
    expect(betA.ok).toBe(true);

    const sharedBets: ExternalLivePoolBet[] = [
      {
        id: 'bet_a1',
        roundId: formatSlotRoundId('colour_game', lowSlot),
        gameId: 'colour_game',
        slot: lowSlot,
        userId: 'user_a',
        pick: 'emerald',
        stake: 600,
      },
      {
        id: 'bet_b1',
        roundId: formatSlotRoundId('colour_game', lowSlot),
        gameId: 'colour_game',
        slot: lowSlot,
        userId: 'user_b',
        pick: 'crimson',
        stake: 150,
      },
      {
        id: 'bet_c1',
        roundId: formatSlotRoundId('colour_game', lowSlot),
        gameId: 'colour_game',
        slot: lowSlot,
        userId: 'user_c',
        pick: 'violet',
        stake: 150,
      },
      {
        id: 'bet_ab1',
        roundId: formatSlotRoundId('andar_bahar', lowSlot),
        gameId: 'andar_bahar',
        slot: lowSlot,
        userId: 'user_a',
        pick: 'andar',
        stake: 500,
      },
      {
        id: 'bet_ab2',
        roundId: formatSlotRoundId('andar_bahar', lowSlot),
        gameId: 'andar_bahar',
        slot: lowSlot,
        userId: 'user_b',
        pick: 'bahar',
        stake: 100,
      },
    ];

    deviceA.syncFirestorePoolBets(sharedBets);
    // Device B receives same bets in reverse order
    deviceB.syncFirestorePoolBets([...sharedBets].reverse());

    // Dedup ensures bet_a1 isn't double counted on deviceA, and both devices see identical pools
    expect(deviceA.colourRound.poolTotals).toEqual({ emerald: 600, crimson: 150, violet: 150 });
    expect(deviceB.colourRound.poolTotals).toEqual(deviceA.colourRound.poolTotals);
    expect(deviceA.andarBaharRound.andarPoolCoins).toBe(500);
    expect(deviceB.andarBaharRound.andarPoolCoins).toBe(500);

    const tickA = deviceA.tick((lowSlot + 1) * PREDICTION_ROUND_DURATION_MS + 500);
    const tickB = deviceB.tick((lowSlot + 1) * PREDICTION_ROUND_DURATION_MS + 500);
    expect(tickA.colourRound.lastSettled).toEqual(tickB.colourRound.lastSettled);
    expect(tickA.colourRound.lastSettled?.colour).toBe('crimson');
    expect(tickA.andarBaharRound.lastSettled?.winningSide).toBe('bahar');
    expect(tickB.andarBaharRound.lastSettled?.winningSide).toBe('bahar');

    // 3. Standalone higher-bet-wins slot (45%) lets the highest pooled option win for everyone
    const highMgr = new StandaloneRoundManager(highSlot * PREDICTION_ROUND_DURATION_MS + 3000);
    highMgr.syncFirestorePoolBets([
      {
        id: 'h_1',
        roundId: formatSlotRoundId('colour_game', highSlot),
        gameId: 'colour_game',
        slot: highSlot,
        userId: 'user_1',
        pick: 'emerald',
        stake: 900,
      },
      {
        id: 'h_2',
        roundId: formatSlotRoundId('colour_game', highSlot),
        gameId: 'colour_game',
        slot: highSlot,
        userId: 'user_2',
        pick: 'crimson',
        stake: 100,
      },
    ]);
    const settledHigh = highMgr.tick((highSlot + 1) * PREDICTION_ROUND_DURATION_MS + 500);
    expect(settledHigh.colourRound.lastSettled?.colour).toBe('emerald');
  });

  it('Enforces 55% lower-bet / 45% higher-bet split across server & standalone rounds', () => {
    let serverHighCount = 0;
    let serverLowCount = 0;

    for (let i = 0; i < 20; i++) {
      gameEngine.colourRound.secondsLeft = 12;
      gameEngine.colourRound.phase = 'open';
      gameEngine.placePredictionBet('pool_high', 'colour_game', 'emerald', 800);
      gameEngine.placePredictionBet('pool_low_1', 'colour_game', 'crimson', 100);
      gameEngine.placePredictionBet('pool_low_2', 'colour_game', 'violet', 100);
      gameEngine.settleRound('colour_game', 'auto');
      const winner = gameEngine.colourRound.lastSettled?.colour;
      if (winner === 'emerald') serverHighCount++;
      else if (winner === 'crimson') serverLowCount++;
    }

    expect(serverHighCount).toBe(9);
    expect(serverLowCount).toBe(11);

    let standaloneHighCount = 0;
    for (let slot = 46000000; slot < 46001000; slot++) {
      if (isStandaloneHigherWinSlot('colour_game', slot)) standaloneHighCount++;
    }
    expect(standaloneHighCount).toBeGreaterThanOrEqual(390);
    expect(standaloneHighCount).toBeLessThanOrEqual(510);
  });

  it('Supports Free Ludo Rooms, expectedGameId validation, and host startRoomEarly with 2+ players', () => {
    const freeLudo = gameEngine.createRoom('ludo', 'host_f1', 'Host Free', 'multiplayer', true, 4, 0);
    expect(freeLudo.entryFee).toBe(0);
    expect(freeLudo.potCoins).toBe(0);
    expect(freeLudo.maxPlayers).toBe(4);

    // Reject joining a Ludo room from Chess
    const wrongGame = gameEngine.joinRoom(freeLudo.roomCode, 'guest_1', 'Guest 1', 'chess');
    expect(wrongGame.error).toContain('ludo');

    // Reject startRoomEarly with only 1 player
    const tooEarly = gameEngine.startRoomEarly(freeLudo.roomCode, 'host_f1');
    expect(tooEarly.error).toContain('2 players');

    // Second player joins Ludo room
    const joined = gameEngine.joinRoom(freeLudo.roomCode, 'guest_1', 'Guest 1', 'ludo');
    expect(joined.error).toBeUndefined();
    expect(joined.room?.status).toBe('waiting');

    // Non-host cannot start early
    const nonHostStart = gameEngine.startRoomEarly(freeLudo.roomCode, 'guest_1');
    expect(nonHostStart.error).toContain('host');

    // Host starts 4P room early with 2 players active
    const hostStart = gameEngine.startRoomEarly(freeLudo.roomCode, 'host_f1');
    expect(hostStart.error).toBeUndefined();
    expect(hostStart.room?.status).toBe('active');
    expect(hostStart.room?.players).toHaveLength(2);
  });
});


