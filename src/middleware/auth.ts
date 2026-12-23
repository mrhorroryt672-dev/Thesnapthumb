import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';
import { findActiveUserBySessionHash } from '../db/queries.ts';

export const SESSION_COOKIE_NAME = 'st_session';
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export interface AuthPrincipal {
  uid: string;
  email?: string;
  name?: string;
  picture?: string;
}

export interface AuthRequest extends Request {
  user?: DecodedIdToken | AuthPrincipal;
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = await new Promise<Buffer>((resolve, reject) => {
    crypto.scrypt(password, salt, 64, { N: 16384, r: 8, p: 1 }, (err, key) => {
      if (err) reject(err);
      else resolve(key);
    });
  });
  return `scrypt$${salt}$${derived.toString('hex')}`;
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const derived = await new Promise<Buffer>((resolve, reject) => {
    crypto.scrypt(password, salt, expectedBuf.length, { N: 16384, r: 8, p: 1 }, (err, key) => {
      if (err) reject(err);
      else resolve(key);
    });
  });
  if (derived.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(derived, expectedBuf);
}

export function createRawSessionToken(): string {
  return `st_${crypto.randomBytes(32).toString('base64url')}`;
}

export function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function extractSessionCookie(req: Request): string {
  const cookieHeader = req.headers.cookie;
  if (!cookieHeader) return '';
  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const idx = pair.indexOf('=');
    if (idx <= 0) continue;
    const name = pair.slice(0, idx).trim();
    if (name === SESSION_COOKIE_NAME) {
      try {
        return decodeURIComponent(pair.slice(idx + 1).trim());
      } catch {
        return pair.slice(idx + 1).trim();
      }
    }
  }
  return '';
}

function isHttpsRequest(req: Request): boolean {
  const protoHeader = req.headers['x-forwarded-proto'];
  const rawProto = Array.isArray(protoHeader) ? protoHeader[0] : protoHeader;
  const firstProto = rawProto?.split(',')[0]?.trim().toLowerCase();
  return Boolean(req.secure || firstProto === 'https');
}

export function setSessionCookie(req: Request, res: Response, rawToken: string): void {
  const maxAgeSec = Math.floor(SESSION_TTL_MS / 1000);
  const encoded = encodeURIComponent(rawToken);
  if (isHttpsRequest(req)) {
    res.append(
      'Set-Cookie',
      `${SESSION_COOKIE_NAME}=${encoded}; Path=/; Max-Age=${maxAgeSec}; HttpOnly; Secure; SameSite=None; Partitioned`,
    );
  } else {
    res.append(
      'Set-Cookie',
      `${SESSION_COOKIE_NAME}=${encoded}; Path=/; Max-Age=${maxAgeSec}; HttpOnly; SameSite=Lax`,
    );
  }
}

export function clearSessionCookie(req: Request, res: Response): void {
  if (isHttpsRequest(req)) {
    res.append(
      'Set-Cookie',
      `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned`,
    );
  } else {
    res.append(
      'Set-Cookie',
      `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax`,
    );
  }
}

export function passesCookieCsrfCheck(req: Request): boolean {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true;
  if (req.headers['x-requested-with'] === 'SnapThumb') return true;
  const origin = req.headers.origin;
  if (!origin) return false;
  try {
    const originHost = new URL(origin).host.toLowerCase();
    const fwdHostHeader = req.headers['x-forwarded-host'];
    const rawFwdHost = Array.isArray(fwdHostHeader) ? fwdHostHeader[0] : fwdHostHeader;
    const expectedHost = (rawFwdHost?.split(',')[0]?.trim() || req.headers.host || '').toLowerCase();
    return Boolean(expectedHost && originHost === expectedHost);
  } catch {
    return false;
  }
}

export async function authenticateRequest(req: AuthRequest): Promise<AuthPrincipal | null> {
  const authHeader = req.headers.authorization;
  const bearerToken =
    authHeader && authHeader.startsWith('Bearer ')
      ? authHeader.slice('Bearer '.length).trim()
      : '';

  if (bearerToken) {
    if (bearerToken.startsWith('st_')) {
      const sessionUser = await findActiveUserBySessionHash(hashSessionToken(bearerToken));
      if (!sessionUser) {
        throw new Error('Invalid or expired session token');
      }
      return {
        uid: sessionUser.uid,
        email: sessionUser.email,
        name: sessionUser.displayName,
        picture: sessionUser.avatarUrl,
      };
    }
    return await adminAuth.verifyIdToken(bearerToken);
  }

  const cookieToken = extractSessionCookie(req);
  if (cookieToken && cookieToken.startsWith('st_')) {
    if (!passesCookieCsrfCheck(req)) {
      throw new Error('Cross-site mutation rejected');
    }
    const sessionUser = await findActiveUserBySessionHash(hashSessionToken(cookieToken));
    if (!sessionUser) {
      throw new Error('Invalid or expired session cookie');
    }
    return {
      uid: sessionUser.uid,
      email: sessionUser.email,
      name: sessionUser.displayName,
      picture: sessionUser.avatarUrl,
    };
  }

  return null;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const principal = await authenticateRequest(req);
    if (!principal) {
      res.status(401).json({ error: 'Unauthorized: Missing authentication token' });
      return;
    }
    req.user = principal;
    next();
  } catch (error) {
    console.error('Error verifying request auth:', error);
    res.status(401).json({ error: 'Unauthorized: Invalid or expired session' });
  }
};
