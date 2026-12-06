import { Injectable } from '@nestjs/common';
import crypto from 'node:crypto';

@Injectable()
export class WalletService {
  signCreditReceipt(userId: string, amount: number, reason: string) {
    const issuedAt = Date.now();
    const payload = `${userId}:${amount}:${reason}:${issuedAt}`;
    const secret = process.env.WALLET_HMAC_SECRET || 'dev-secret-change-in-prod';
    const signature = crypto.createHmac('sha256', secret).update(payload).digest('hex');
    return { userId, amount, reason, issuedAt, signature };
  }
}
