import { Module } from '@nestjs/common';
import { GameGateway } from './game/game.gateway';
import { WalletService } from './wallet/wallet.service';

@Module({
  providers: [GameGateway, WalletService],
})
export class AppModule {}
