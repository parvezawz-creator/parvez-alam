import crypto from 'node:crypto';
import type { AdminRole } from '../shared/types.ts';

const ADMIN_TOKEN_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

interface ClaimedAdminCredential {
  email: string;
  salt: string;
  hash: string;
  role: AdminRole;
  claimedAt: number;
}

let claimedCredential: ClaimedAdminCredential | null = null;

function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function constantTimeMatch(aHex: string, bHex: string): boolean {
  try {
    const a = Buffer.from(aHex, 'hex');
    const b = Buffer.from(bHex, 'hex');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export function getAdminAuthStatus() {
  const envConfigured = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0);
  return {
    envPasscodeConfigured: envConfigured,
    passwordClaimed: envConfigured || claimedCredential !== null,
    adminEmail: claimedCredential?.email || 'parvezawz@gmail.com',
  };
}

export function signAdminToken(email: string, role: AdminRole): string {
  const payload = Buffer.from(
    JSON.stringify({
      email,
      role,
      exp: Date.now() + 12 * 60 * 60 * 1000,
      nonce: crypto.randomBytes(8).toString('hex'),
    })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', ADMIN_TOKEN_SECRET).update(payload).digest('base64url');
  return `adm.${payload}.${sig}`;
}

export function verifyAdminToken(token: string): { email: string; role: AdminRole } | null {
  if (!token || !token.startsWith('adm.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [, payload, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', ADMIN_TOKEN_SECRET).update(payload).digest('base64url');
  try {
    if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig))) {
      return null;
    }
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      email: string;
      role: AdminRole;
      exp: number;
    };
    if (!decoded.exp || decoded.exp < Date.now()) return null;
    return { email: decoded.email, role: decoded.role };
  } catch {
    return null;
  }
}

export function claimFirstRunAdminPassword(
  email: string,
  password: string
): { ok: boolean; token?: string; email?: string; role?: AdminRole; error?: string } {
  const envPass = process.env.ADMIN_PASSCODE?.trim();
  if (envPass) {
    return { ok: false, error: 'Admin passcode is managed via server environment secrets.' };
  }
  if (claimedCredential) {
    return { ok: false, error: 'Admin password has already been claimed. Please sign in.' };
  }
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail.includes('@') || cleanEmail.length < 5) {
    return { ok: false, error: 'Enter a valid admin email address.' };
  }
  if (password.length < 8 || password.length > 128) {
    return { ok: false, error: 'Admin password must be between 8 and 128 characters.' };
  }

  const salt = crypto.randomBytes(16).toString('hex');
  const hash = hashPassword(password, salt);
  claimedCredential = {
    email: cleanEmail,
    salt,
    hash,
    role: 'super_admin',
    claimedAt: Date.now(),
  };

  const token = signAdminToken(cleanEmail, 'super_admin');
  return { ok: true, token, email: cleanEmail, role: 'super_admin' };
}

export function loginAdminWithPassword(
  email: string,
  password: string
): { ok: boolean; token?: string; email?: string; role?: AdminRole; error?: string } {
  const envPass = process.env.ADMIN_PASSCODE?.trim();
  const cleanEmail = email.trim().toLowerCase() || 'parvezawz@gmail.com';

  if (envPass) {
    const a = crypto.createHash('sha256').update(password).digest();
    const b = crypto.createHash('sha256').update(envPass).digest();
    if (!crypto.timingSafeEqual(a, b)) {
      return { ok: false, error: 'Invalid admin credentials.' };
    }
    const token = signAdminToken(cleanEmail, 'super_admin');
    return { ok: true, token, email: cleanEmail, role: 'super_admin' };
  }

  if (!claimedCredential) {
    return { ok: false, error: 'Admin password has not been set up yet.' };
  }
  if (cleanEmail !== claimedCredential.email) {
    return { ok: false, error: 'Invalid admin email or password.' };
  }
  const candidate = hashPassword(password, claimedCredential.salt);
  if (!constantTimeMatch(candidate, claimedCredential.hash)) {
    return { ok: false, error: 'Invalid admin email or password.' };
  }
  const token = signAdminToken(claimedCredential.email, claimedCredential.role);
  return { ok: true, token, email: claimedCredential.email, role: claimedCredential.role };
}

export function updateClaimedAdminPassword(
  currentPassword: string,
  newPassword: string
): { ok: boolean; error?: string } {
  if (process.env.ADMIN_PASSCODE?.trim()) {
    return { ok: false, error: 'Password is controlled by ADMIN_PASSCODE secret in Settings.' };
  }
  if (!claimedCredential) {
    return { ok: false, error: 'No admin credential claimed yet.' };
  }
  const candidate = hashPassword(currentPassword, claimedCredential.salt);
  if (!constantTimeMatch(candidate, claimedCredential.hash)) {
    return { ok: false, error: 'Current password does not match.' };
  }
  if (newPassword.length < 8 || newPassword.length > 128) {
    return { ok: false, error: 'New password must be 8–128 characters.' };
  }
  const salt = crypto.randomBytes(16).toString('hex');
  claimedCredential = {
    ...claimedCredential,
    salt,
    hash: hashPassword(newPassword, salt),
  };
  return { ok: true };
}
