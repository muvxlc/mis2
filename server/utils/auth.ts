import { SignJWT, jwtVerify } from 'jose';
import { getCookie, createError, type H3Event } from 'h3';
import { eq, and } from 'drizzle-orm';
import { db } from './db';
import { users, roles, agencies } from '../database/schema';

let cachedSecretStr: string | null = null;
let cachedSecretKey: Uint8Array | null = null;

function getJwtSecret(): Uint8Array {
  const jwtSecret = process.env.JWT_SECRET;
  if (!jwtSecret) {
    throw new Error('JWT_SECRET environment variable is not set');
  }
  if (process.env.NODE_ENV === 'production' && jwtSecret.length < 32) {
    throw new Error('JWT_SECRET must be at least 32 characters in production');
  }
  if (cachedSecretStr !== jwtSecret || !cachedSecretKey) {
    cachedSecretStr = jwtSecret;
    cachedSecretKey = new TextEncoder().encode(jwtSecret);
  }
  return cachedSecretKey;
}

export function isSecureCookie(): boolean {
  if (process.env.COOKIE_SECURE !== undefined) {
    return process.env.COOKIE_SECURE === 'true';
  }
  return process.env.NODE_ENV === 'production';
}

export function getAuthCookieOptions() {
  return {
    httpOnly: true,
    secure: isSecureCookie(),
    sameSite: 'lax' as const,
    maxAge: 60 * 60 * 2, // 2 hours
    path: '/',
  };
}

export interface AuthenticatedUser {
  id: number;
  username: string;
  fullName: string | null;
  role: string | null;
  roleId: number;
  agency: string | null;
  agencyId: number | null;
}

export const createToken = async (payload: Record<string, unknown>) => {
  return await new SignJWT(payload)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('2h')
    .sign(getJwtSecret());
};

export const verifyToken = async (token: string) => {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, getJwtSecret(), {
      algorithms: ['HS256'],
    });
    return payload;
  } catch {
    return null;
  }
};

export async function getAuthenticatedUser(event: H3Event): Promise<AuthenticatedUser | null> {
  const token = getCookie(event, 'token');
  if (!token) return null;

  const payload = await verifyToken(token);
  if (!payload || !payload.id) return null;

  const userId = Number(payload.id);
  if (!Number.isInteger(userId) || userId <= 0) return null;

  const [user] = await db
    .select({
      id: users.id,
      username: users.username,
      fullName: users.fullName,
      role: roles.name,
      roleId: users.roleId,
      agency: agencies.name,
      agencyId: users.agencyId,
    })
    .from(users)
    .leftJoin(roles, eq(users.roleId, roles.id))
    .leftJoin(agencies, eq(users.agencyId, agencies.id))
    .where(and(eq(users.id, userId), eq(users.isActive, 1)))
    .limit(1);

  return user ?? null;
}

export async function requireAuth(event: H3Event): Promise<AuthenticatedUser> {
  const user = await getAuthenticatedUser(event);
  if (!user) {
    throw createError({
      statusCode: 401,
      statusMessage: 'Unauthorized',
    });
  }
  return user;
}

export async function requireRole(event: H3Event, allowedRoles: string[]): Promise<AuthenticatedUser> {
  const user = await requireAuth(event);
  if (!user.role || !allowedRoles.includes(user.role)) {
    throw createError({
      statusCode: 403,
      statusMessage: 'Forbidden',
    });
  }
  return user;
}
