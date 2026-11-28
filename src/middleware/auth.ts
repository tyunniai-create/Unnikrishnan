import type { NextFunction, Request, Response } from 'express';
import { eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { userSessions, users } from '../db/schema.ts';
import { getOrCreateFirebaseUser, type UserRole } from '../db/users.ts';
import { sha256Hex, verifyToken } from '../../server/security/crypto.ts';

export interface AuthenticatedUser {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  role: UserRole;
  totpEnabled: boolean;
  authProvider: 'LOCAL' | 'FIREBASE';
}

export interface AuthRequest extends Request {
  authUser?: AuthenticatedUser;
}

const SESSION_IDLE_TIMEOUT_MS = 30 * 60 * 1000; // 30 minutes
const VALID_ROLES: UserRole[] = [
  'SUPER_ADMIN',
  'PRICING_MANAGER',
  'SALES_ENGINEER',
  'VIEWER_APPROVER',
];

const WORKSPACE_PROFILES: Record<UserRole, AuthenticatedUser> = {
  SUPER_ADMIN: {
    id: 1,
    uid: 'workspace-super-admin',
    email: 'admin@servegas.com',
    fullName: 'Chief Estimation Admin',
    role: 'SUPER_ADMIN',
    totpEnabled: false,
    authProvider: 'LOCAL',
  },
  PRICING_MANAGER: {
    id: 2,
    uid: 'workspace-pricing-manager',
    email: 'pricing@servegas.com',
    fullName: 'Commercial Pricing Manager',
    role: 'PRICING_MANAGER',
    totpEnabled: false,
    authProvider: 'LOCAL',
  },
  SALES_ENGINEER: {
    id: 3,
    uid: 'workspace-sales-engineer',
    email: 'estimation@servegas.com',
    fullName: 'Senior Estimation Engineer',
    role: 'SALES_ENGINEER',
    totpEnabled: false,
    authProvider: 'LOCAL',
  },
  VIEWER_APPROVER: {
    id: 4,
    uid: 'workspace-viewer-approver',
    email: 'approvals@servegas.com',
    fullName: 'Commercial Approver',
    role: 'VIEWER_APPROVER',
    totpEnabled: false,
    authProvider: 'LOCAL',
  },
};

export const isAuthRequired = () => process.env.REQUIRE_AUTH === 'true';

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    if (!isAuthRequired()) {
      const requestedRole = String(req.headers['x-workspace-role'] || 'SUPER_ADMIN').toUpperCase();
      const role: UserRole = VALID_ROLES.includes(requestedRole as UserRole)
        ? (requestedRole as UserRole)
        : 'SUPER_ADMIN';
      req.authUser = { ...WORKSPACE_PROFILES[role] };
      return next();
    }
    return res.status(401).json({ error: 'Authentication required.' });
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    return res.status(401).json({ error: 'Authentication token is missing.' });
  }

  // 1. Try local signed session token first (Email + Password + TOTP)
  const localPayload = verifyToken(token);
  if (localPayload && localPayload.purpose === 'SESSION') {
    try {
      const tokenHash = sha256Hex(token);
      const sessionRows = await db
        .select()
        .from(userSessions)
        .where(eq(userSessions.tokenHash, tokenHash))
        .limit(1);

      const session = sessionRows[0];
      if (!session || session.revoked || new Date() > session.expiresAt) {
        return res.status(401).json({ error: 'Session expired or revoked. Please sign in again.' });
      }

      if (Date.now() - session.lastActivityAt.getTime() > SESSION_IDLE_TIMEOUT_MS) {
        await db
          .update(userSessions)
          .set({ revoked: true })
          .where(eq(userSessions.id, session.id));
        return res
          .status(401)
          .json({ error: 'Session timed out due to inactivity. Please sign in again.' });
      }

      const userRows = await db
        .select()
        .from(users)
        .where(eq(users.id, session.userId))
        .limit(1);
      const dbUser = userRows[0];
      if (!dbUser || !dbUser.isActive) {
        return res.status(403).json({ error: 'Account is disabled.' });
      }

      // Refresh idle timer
      await db
        .update(userSessions)
        .set({ lastActivityAt: new Date() })
        .where(eq(userSessions.id, session.id));

      req.authUser = {
        id: dbUser.id,
        uid: dbUser.uid,
        email: dbUser.email,
        fullName: dbUser.fullName,
        role: dbUser.role as UserRole,
        totpEnabled: dbUser.totpEnabled,
        authProvider: 'LOCAL',
      };
      return next();
    } catch (error) {
      console.error('Local session verification error:', error);
      return res.status(500).json({ error: 'Unable to verify session.' });
    }
  }

  // 2. Try Firebase ID Token (Google Sign-In)
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    if (!decoded.email) {
      return res.status(401).json({ error: 'Authenticated account must have an email address.' });
    }
    const dbUser = await getOrCreateFirebaseUser(
      decoded.uid,
      decoded.email,
      decoded.name || decoded.email.split('@')[0]
    );
    if (!dbUser.isActive) {
      return res.status(403).json({ error: 'Account is disabled.' });
    }

    req.authUser = {
      id: dbUser.id,
      uid: dbUser.uid,
      email: dbUser.email,
      fullName: dbUser.fullName,
      role: dbUser.role as UserRole,
      totpEnabled: dbUser.totpEnabled,
      authProvider: 'FIREBASE',
    };
    return next();
  } catch (error) {
    console.error('Token verification failed:', error);
    return res.status(401).json({ error: 'Invalid or expired authentication token.' });
  }
};

export function requireRoles(...allowedRoles: UserRole[]) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.authUser) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    if (!allowedRoles.includes(req.authUser.role)) {
      return res.status(403).json({
        error: 'Forbidden: Your role does not have permission to access this resource.',
      });
    }
    return next();
  };
}

// Simple in-memory sliding-window rate limiter per IP + bucket
const rateBuckets = new Map<string, number[]>();

export function rateLimit(bucket: string, maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip =
      (typeof req.headers['x-forwarded-for'] === 'string'
        ? req.headers['x-forwarded-for'].split(',')[0].trim()
        : req.socket?.remoteAddress) || 'unknown';
    const key = `${bucket}:${ip}`;
    const now = Date.now();
    const timestamps = (rateBuckets.get(key) || []).filter((t) => now - t < windowMs);
    if (timestamps.length >= maxRequests) {
      return res
        .status(429)
        .json({ error: 'Too many requests. Please wait a moment and try again.' });
    }
    timestamps.push(now);
    rateBuckets.set(key, timestamps);
    return next();
  };
}
