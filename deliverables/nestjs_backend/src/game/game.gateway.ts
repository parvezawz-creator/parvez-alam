import {
  ConnectedSocket,
  MessageBody,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import crypto from 'node:crypto';

@WebSocketGateway({ namespace: '/ws', cors: { origin: false } })
export class GameGateway {
  @WebSocketServer()
  server: unknown;

  @SubscribeMessage('ludo:roll')
  handleLudoRoll(@MessageBody() data: { roomCode: string }, @ConnectedSocket() client: { id: string }) {
    const dice = crypto.randomInt(1, 7);
    return { event: 'ludo:rolled', data: { roomCode: data.roomCode, playerId: client.id, dice } };
  }
}
