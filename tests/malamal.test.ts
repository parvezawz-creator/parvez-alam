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
  gameEngine,
  signReceipt,
  verifyReceipt,
} from '../src/server/gameEngine.ts';
import { buildDirectoryZipBuffer } from '../src/server/zipBuilder.ts';

describe('DHOOM Server-Authoritative Engine', () => {
  it('Includes chess, ludo, carrom, and pool in active multiplayer game catalog (14 modules)', () => {
    const ids = new Set(gameEngine.gameConfigs.map((g) => g.id as string));
    expect(ids.has('ludo')).toBe(true);
    expect(ids.has('chess')).toBe(true);
    expect(ids.has('carrom')).toBe(true);
    expect(ids.has('pool')).toBe(true);
    for (const id of ['chess', 'carrom', 'ludo', 'pool'] as const) {
      const cfg = gameEngine.gameConfigs.find((g) => g.id === id);
      expect(cfg?.supportsMultiplayer).toBe(true);
      expect(cfg?.enabled).toBe(true);
    }
    expect(gameEngine.gameConfigs).toHaveLength(14);
  });

  it('HMAC settlement receipt verifies valid payloads and rejects tampering', () => {
    const receipt = signReceipt({
      uid: 'user_abc',
      action: 'candy_win',
      gameId: 'candy_crush',
      netCoins: 180,
      rankPointsDelta: 30,
      won: true,
      summary: 'Won Candy Crush 2P',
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
    const zipBuf = buildDirectoryZipBuffer(flutterDir, 'dhoom-android-apk-kit');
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
    const original = gameEngine.gameConfigs.find((g) => g.id === 'candy_crush');
    const prevFee = original?.entryFee ?? 50;

    const updated = gameEngine.updateGameConfig('candy_crush', { entryFee: 75, rewardMultiplier: 2.5 }, 'admin_test');
    expect(updated.ok).toBe(true);
    expect(updated.game?.entryFee).toBe(75);
    expect(updated.game?.rewardMultiplier).toBe(2.5);

    // Restore original entryFee
    gameEngine.updateGameConfig('candy_crush', { entryFee: prevFee, rewardMultiplier: original?.rewardMultiplier ?? 1.9 }, 'admin_test');

    const broadcast = gameEngine.publishBroadcast('Test Notice', 'Maintenance complete', 'system', 'admin_test');
    expect(broadcast.title).toBe('Test Notice');
    expect(gameEngine.announcements[0]?.id).toBe(broadcast.id);

    const room = gameEngine.createRoom('arcade', 'host_u1', 'Host', 'multiplayer', true);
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

    // 3. Standalone higher-bet-wins slot (~20%) lets the highest pooled option win for everyone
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

  it('Enforces 80% maximum-bet loss / 20% higher-bet win split across server & standalone rounds', () => {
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

    expect(serverHighCount).toBe(4);
    expect(serverLowCount).toBe(16);

    let standaloneHighCount = 0;
    for (let slot = 46000000; slot < 46001000; slot++) {
      if (isStandaloneHigherWinSlot('colour_game', slot)) standaloneHighCount++;
    }
    expect(standaloneHighCount).toBeGreaterThanOrEqual(150);
    expect(standaloneHighCount).toBeLessThanOrEqual(250);
  });

  it('Supports Free Multiplayer Rooms, expectedGameId validation, and host startRoomEarly with 2+ players', () => {
    const freeQuizRoom = gameEngine.createRoom('quiz', 'host_f1', 'Host Free', 'multiplayer', true, 4, 0);
    expect(freeQuizRoom.entryFee).toBe(0);
    expect(freeQuizRoom.potCoins).toBe(0);
    expect(freeQuizRoom.maxPlayers).toBe(4);

    // Reject joining a Quiz room from Football
    const wrongGame = gameEngine.joinRoom(freeQuizRoom.roomCode, 'guest_1', 'Guest 1', 'football');
    expect(wrongGame.error).toContain('quiz');

    // Reject startRoomEarly with only 1 player
    const tooEarly = gameEngine.startRoomEarly(freeQuizRoom.roomCode, 'host_f1');
    expect(tooEarly.error).toContain('2 players');

    // Second player joins Quiz room
    const joined = gameEngine.joinRoom(freeQuizRoom.roomCode, 'guest_1', 'Guest 1', 'quiz');
    expect(joined.error).toBeUndefined();
    expect(joined.room?.status).toBe('waiting');

    // Non-host cannot start early
    const nonHostStart = gameEngine.startRoomEarly(freeQuizRoom.roomCode, 'guest_1');
    expect(nonHostStart.error).toContain('host');

    // Host starts 4P room early with 2 players active
    const hostStart = gameEngine.startRoomEarly(freeQuizRoom.roomCode, 'host_f1');
    expect(hostStart.error).toBeUndefined();
    expect(hostStart.room?.status).toBe('active');
    expect(hostStart.room?.players).toHaveLength(2);
  });

  it('Configures Admin UPI, validates Deposit UTR & Withdrawal user UPI, and prevents double-processing', () => {
    const badUpi = gameEngine.updateUpiSettings({ upiId: 'invalid-upi-without-at' }, 'parvezawz@gmail.com');
    expect(badUpi.ok).toBe(false);

    const savedUpi = gameEngine.updateUpiSettings(
      {
        upiId: 'malamaldesk@okicici',
        upiName: 'DHOOM Desk',
        minDeposit: 100,
        minWithdrawal: 200,
        enabled: true,
      },
      'parvezawz@gmail.com'
    );
    expect(savedUpi.ok).toBe(true);
    expect(savedUpi.settings?.upiId).toBe('malamaldesk@okicici');

    // Deposit requires valid 6+ char UTR
    const badDep = gameEngine.createPaymentRequest({
      userId: 'u_pay1',
      userDisplayName: 'Player One',
      userEmail: 'u1@example.com',
      type: 'deposit',
      amount: 500,
      upiId: 'malamaldesk@okicici',
      utrNumber: '123',
    });
    expect(badDep.ok).toBe(false);

    const okDep = gameEngine.createPaymentRequest({
      id: 'dep_test_1',
      userId: 'u_pay1',
      userDisplayName: 'Player One',
      userEmail: 'u1@example.com',
      type: 'deposit',
      amount: 500,
      upiId: 'malamaldesk@okicici',
      utrNumber: '432198765432',
    });
    expect(okDep.ok).toBe(true);
    expect(okDep.request?.status).toBe('pending');

    const approvedDep = gameEngine.processPaymentRequest({
      requestId: 'dep_test_1',
      action: 'approve',
      adminNote: 'UTR verified in bank statement',
      processedBy: 'parvezawz@gmail.com',
    });
    expect(approvedDep.ok).toBe(true);
    expect(approvedDep.request?.status).toBe('approved');

    // Double-processing guard blocks approving/rejecting again
    const doubleProcess = gameEngine.processPaymentRequest({
      requestId: 'dep_test_1',
      action: 'approve',
      processedBy: 'parvezawz@gmail.com',
    });
    expect(doubleProcess.ok).toBe(false);

    // Withdrawal validates user UPI ID
    const badWd = gameEngine.createPaymentRequest({
      userId: 'u_pay1',
      userDisplayName: 'Player One',
      userEmail: 'u1@example.com',
      type: 'withdrawal',
      amount: 300,
      upiId: 'not_a_upi',
    });
    expect(badWd.ok).toBe(false);

    const okWd = gameEngine.createPaymentRequest({
      id: 'wd_test_1',
      userId: 'u_pay1',
      userDisplayName: 'Player One',
      userEmail: 'u1@example.com',
      type: 'withdrawal',
      amount: 300,
      upiId: 'playerone@ybl',
    });
    expect(okWd.ok).toBe(true);
    expect(okWd.request?.upiId).toBe('playerone@ybl');

    const paidWd = gameEngine.processPaymentRequest({
      requestId: 'wd_test_1',
      action: 'approve',
      utrNumber: '987654321098',
      adminNote: 'Paid via PhonePe UPI',
      processedBy: 'parvezawz@gmail.com',
    });
    expect(paidWd.ok).toBe(true);
    expect(paidWd.request?.status).toBe('approved');
    expect(paidWd.request?.utrNumber).toBe('987654321098');
  });

  it('Enforces zero bots and coin-only rooms for Chess, Carrom, Ludo, and 8 Ball Pool with waiting room refunds', () => {
    for (const id of ['chess', 'carrom', 'ludo', 'pool'] as const) {
      const room = gameEngine.createRoom(id, `host_${id}`, 'Host User', 'practice', true, 2, 0);
      expect(room.mode).toBe('multiplayer');
      expect(room.status).toBe('waiting');
      expect(room.entryFee).toBeGreaterThanOrEqual(10);
      expect(room.players.some((p) => p.uid === 'server_ai_bot')).toBe(false);
    }

    // Open room listing + waiting room cancel refund
    const openLudo = gameEngine.createRoom('ludo', 'ludo_host', 'Ludo Host', 'multiplayer', false, 4, 100);
    expect(gameEngine.listOpenRooms('ludo').some((r) => r.roomCode === openLudo.roomCode)).toBe(true);
    const joinLudoGuest = gameEngine.joinRoom(openLudo.roomCode, 'ludo_guest', 'Ludo Guest', 'ludo');
    expect(joinLudoGuest.room?.players).toHaveLength(2);

    const cancelled = gameEngine.leaveWaitingRoom(openLudo.roomCode, 'ludo_host');
    expect(cancelled.cancelled).toBe(true);
    expect(cancelled.refunds).toHaveLength(2);
    expect(cancelled.refunds![0].action).toBe('room_refund');
    expect(cancelled.refunds![0].netCoins).toBe(100);
    expect(verifyReceipt(cancelled.refunds![0])).toBe(true);
    expect(gameEngine.rooms.has(openLudo.roomCode)).toBe(false);
  });

  it('Runs real user-vs-user Chess, Ludo, Carrom, and 8 Ball Pool matches with server validation and receipts', () => {
    // 1. Chess: White opens e2->e4, Black responds e7->e5, Black resigns -> White wins 90% pot
    const chessRoom = gameEngine.createRoom('chess', 'ch_w', 'White Player', 'multiplayer', true, 2, 100);
    gameEngine.joinRoom(chessRoom.roomCode, 'ch_b', 'Black Player', 'chess');
    expect(chessRoom.status).toBe('active');
    expect(chessRoom.potCoins).toBe(200);

    // Reject Black moving out of turn
    const outOfTurn = gameEngine.handleChessMove(chessRoom.roomCode, 'ch_b', [1, 4], [3, 4]);
    expect(outOfTurn.error).toBeTruthy();

    const m1 = gameEngine.handleChessMove(chessRoom.roomCode, 'ch_w', [6, 4], [4, 4]);
    expect(m1.error).toBeUndefined();
    expect(m1.room?.turnSeat).toBe(1);

    const m2 = gameEngine.handleChessMove(chessRoom.roomCode, 'ch_b', [1, 4], [3, 4]);
    expect(m2.error).toBeUndefined();
    expect(m2.room?.turnSeat).toBe(0);

    const resigned = gameEngine.handleChessResign(chessRoom.roomCode, 'ch_b');
    expect(resigned.error).toBeUndefined();
    expect(resigned.room?.status).toBe('completed');
    expect(resigned.room?.winnerUid).toBe('ch_w');
    expect(resigned.receipt?.netCoins).toBe(180);
    expect(verifyReceipt(resigned.receipt!)).toBe(true);

    // 2. Ludo: 3P startRoomEarly adjusts playerColors & handles dice rolls
    const ludoRoom = gameEngine.createRoom('ludo', 'lu_1', 'Ludo 1', 'multiplayer', true, 4, 50);
    gameEngine.joinRoom(ludoRoom.roomCode, 'lu_2', 'Ludo 2', 'ludo');
    gameEngine.joinRoom(ludoRoom.roomCode, 'lu_3', 'Ludo 3', 'ludo');
    const started = gameEngine.startRoomEarly(ludoRoom.roomCode, 'lu_1');
    expect(started.error).toBeUndefined();
    expect(started.room?.status).toBe('active');
    expect((started.room?.gameState as { playerColors: string[] }).playerColors).toHaveLength(3);

    const rolled = gameEngine.handleLudoRoll(ludoRoom.roomCode, 'lu_1');
    expect(rolled.error).toBeUndefined();
    const ludoState = rolled.room?.gameState as { diceValue: number | null; rollCount: number };
    expect(ludoState.rollCount).toBe(1);
    expect(ludoState.diceValue).toBeGreaterThanOrEqual(1);
    expect(ludoState.diceValue).toBeLessThanOrEqual(6);

    // 3. Carrom: 2P user match validates striker shot & simulates physics
    const carromRoom = gameEngine.createRoom('carrom', 'ca_1', 'Carrom 1', 'multiplayer', true, 2, 50);
    gameEngine.joinRoom(carromRoom.roomCode, 'ca_2', 'Carrom 2', 'carrom');
    const shot = gameEngine.handleCarromShoot(carromRoom.roomCode, 'ca_1', 300, -Math.PI / 2, 0.85);
    expect(shot.error).toBeUndefined();
    const cState = shot.room?.gameState as { lastShot: { prePucks: unknown[] } | null };
    expect(cState.lastShot?.prePucks.length).toBeGreaterThan(0);

    // 4. 8 Ball Pool: 2P user match breaks rack & computes deterministic physics replay
    const poolRoom = gameEngine.createRoom('pool', 'po_1', 'Pool 1', 'multiplayer', true, 2, 100);
    gameEngine.joinRoom(poolRoom.roomCode, 'po_2', 'Pool 2', 'pool');
    const breakRes = gameEngine.handlePoolShoot(poolRoom.roomCode, 'po_1', 0, 0.92);
    expect(breakRes.error).toBeUndefined();
    const pState = breakRes.room?.gameState as { shotCount: number; lastShot: { preBalls: unknown[] } | null };
    expect(pState.shotCount).toBe(1);
    expect(pState.lastShot?.preBalls).toHaveLength(16);
  });
});



