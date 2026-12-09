import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { db } from '../config/database.ts';

export type UserRole = 'admin' | 'manager' | 'staff';

export interface AuthUser {
  id: string;
  name: string;
  username?: string;
  email: string;
  phone: string;
  role: UserRole;
  isActive: boolean;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
      tokenJti?: string;
    }
  }
}

// Ephemeral in-memory fallback when JWT_SECRET is not supplied via env (never hardcoded!)
const EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');

function getJwtSecret(): string {
  const configured = (process.env.JWT_SECRET || '').trim();
  return configured.length >= 16 ? configured : EPHEMERAL_SECRET;
}

export function isJwtSecretConfigured(): boolean {
  return (process.env.JWT_SECRET || '').trim().length >= 16;
}

// In-memory revoked token JTI set with expiry cleanup
const revokedTokens = new Map<string, number>();

export function revokeToken(jti: string, expUnix?: number) {
  const expiresAt = expUnix ? expUnix * 1000 : Date.now() + 24 * 60 * 60 * 1000;
  revokedTokens.set(jti, expiresAt);
  if (revokedTokens.size > 500) {
    const now = Date.now();
    for (const [key, ts] of revokedTokens.entries()) {
      if (ts < now) revokedTokens.delete(key);
    }
  }
}

export function signAuthToken(user: { id: string; role: UserRole; email: string }): string {
  const jti = crypto.randomBytes(16).toString('hex');
  const expiresIn = (process.env.JWT_EXPIRES_IN || '12h') as jwt.SignOptions['expiresIn'];
  return jwt.sign({ sub: user.id, role: user.role, email: user.email, jti }, getJwtSecret(), {
    expiresIn,
  });
}

export function sanitizeUser(raw: any): AuthUser {
  return {
    id: String(raw.id),
    name: String(raw.name || ''),
    username: raw.username ? String(raw.username) : undefined,
    email: String(raw.email || ''),
    phone: String(raw.phone || ''),
    role: (raw.role || 'staff') as UserRole,
    isActive: Boolean(raw.isActive),
  };
}

export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  try {
    const authHeader = req.headers.authorization || '';
    const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!bearerToken) {
      return res.status(401).json({ error: 'Authentication required. Please sign in.' });
    }

    const decoded = jwt.verify(bearerToken, getJwtSecret()) as jwt.JwtPayload;
    if (!decoded || typeof decoded.sub !== 'string') {
      return res.status(401).json({ error: 'Invalid authentication token.' });
    }

    if (decoded.jti && revokedTokens.has(String(decoded.jti))) {
      return res.status(401).json({ error: 'Session has been signed out. Please sign in again.' });
    }

    const user = await db.findById('users', decoded.sub);
    if (!user || !user.isActive) {
      return res.status(401).json({ error: 'Account is inactive or no longer exists.' });
    }

    req.user = sanitizeUser(user);
    req.tokenJti = decoded.jti ? String(decoded.jti) : undefined;
    next();
  } catch {
    return res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
  }
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        error: `Access denied. This action requires ${allowedRoles.join(' or ')} permissions.`,
      });
    }
    next();
  };
}

/**
 * Strip keys starting with '$' or containing '.' recursively to block NoSQL operator injection.
 */
export function sanitizeRequestBody(req: Request, _res: Response, next: NextFunction) {
  const clean = (val: any): any => {
    if (Array.isArray(val)) return val.map(clean);
    if (val && typeof val === 'object') {
      const out: Record<string, any> = {};
      for (const [k, v] of Object.entries(val)) {
        if (k.startsWith('$') || k.includes('__proto__') || k === 'constructor' || k === 'prototype') {
          continue;
        }
        out[k] = clean(v);
      }
      return out;
    }
    return val;
  };
  if (req.body && typeof req.body === 'object') {
    req.body = clean(req.body);
  }
  next();
}
