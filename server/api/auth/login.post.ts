import bcrypt from 'bcryptjs';
import { eq } from 'drizzle-orm';
import { db } from '../../utils/db';
import { users, roles } from '../../database/schema';
import { createToken, getAuthCookieOptions } from '../../utils/auth';
import { checkRateLimit, recordRateLimitFailure, resetRateLimit } from '../../utils/rateLimit';

const RATE_WINDOW_MS = 15 * 60 * 1000;
const MAX_IP_ATTEMPTS = 20;
const MAX_USER_ATTEMPTS = 8;

export default defineEventHandler(async (event) => {
  const body = await readBody(event);
  const rawUsername = body?.username;
  const rawPassword = body?.password;

  if (typeof rawUsername !== 'string' || typeof rawPassword !== 'string') {
    throw createError({
      statusCode: 400,
      statusMessage: 'Username and password are required',
    });
  }

  const username = rawUsername.trim();
  const password = rawPassword;

  if (!username || !password || username.length > 100 || password.length > 128) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Invalid username or password format',
    });
  }

  const ip = getRequestIP(event, { xForwardedFor: true }) || 'unknown';
  const ipKey = `login:ip:${ip}`;
  const userKey = `login:user:${ip}:${username.toLowerCase()}`;

  const ipLimit = checkRateLimit(ipKey, MAX_IP_ATTEMPTS, RATE_WINDOW_MS);
  const userLimit = checkRateLimit(userKey, MAX_USER_ATTEMPTS, RATE_WINDOW_MS);

  if (!ipLimit.allowed || !userLimit.allowed) {
    const retryAfter = Math.max(ipLimit.retryAfterSec, userLimit.retryAfterSec);
    setResponseHeader(event, 'Retry-After', String(retryAfter));
    throw createError({
      statusCode: 429,
      statusMessage: 'Too many login attempts. Please try again later.',
    });
  }

  const userList = await db
    .select({
      id: users.id,
      username: users.username,
      passwordHash: users.passwordHash,
      fullName: users.fullName,
      role: roles.name,
      agencyId: users.agencyId,
      isActive: users.isActive,
    })
    .from(users)
    .leftJoin(roles, eq(users.roleId, roles.id))
    .where(eq(users.username, username))
    .limit(1);

  const user = userList[0];

  if (!user || !user.passwordHash || user.isActive !== 1) {
    recordRateLimitFailure(ipKey, RATE_WINDOW_MS);
    recordRateLimitFailure(userKey, RATE_WINDOW_MS);
    throw createError({
      statusCode: 401,
      statusMessage: 'Invalid credentials',
    });
  }

  const isPasswordValid = await bcrypt.compare(password, user.passwordHash);
  if (!isPasswordValid) {
    recordRateLimitFailure(ipKey, RATE_WINDOW_MS);
    recordRateLimitFailure(userKey, RATE_WINDOW_MS);
    throw createError({
      statusCode: 401,
      statusMessage: 'Invalid credentials',
    });
  }

  resetRateLimit(userKey);

  const token = await createToken({
    id: user.id,
    username: user.username,
    fullName: user.fullName,
    role: user.role,
    agencyId: user.agencyId,
  });

  setCookie(event, 'token', token, getAuthCookieOptions());

  return {
    user: {
      id: user.id,
      username: user.username,
      fullName: user.fullName,
      role: user.role,
    },
  };
});
