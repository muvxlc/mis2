import { timingSafeEqual } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { db } from '../../../utils/db';
import { users, roles } from '../../../database/schema';
import { exchangeThaIDCode, getThaIDUserInfo } from '../../../utils/thaid';
import { createToken, getAuthCookieOptions, isSecureCookie } from '../../../utils/auth';

export default defineEventHandler(async (event) => {
  const query = getQuery(event);
  const code = query.code;
  const returnedState = query.state;
  const expectedState = getCookie(event, 'thaid_oauth_state');

  // Always clear one-time OAuth state cookie immediately
  deleteCookie(event, 'thaid_oauth_state', {
    httpOnly: true,
    secure: isSecureCookie(),
    sameSite: 'lax',
    path: '/api/auth/thaid',
  });

  if (
    typeof returnedState !== 'string' ||
    typeof expectedState !== 'string' ||
    !returnedState ||
    !expectedState
  ) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid OAuth state' });
  }

  const returnedBuf = Buffer.from(returnedState, 'utf8');
  const expectedBuf = Buffer.from(expectedState, 'utf8');
  if (returnedBuf.length !== expectedBuf.length || !timingSafeEqual(returnedBuf, expectedBuf)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid OAuth state' });
  }

  if (typeof code !== 'string' || !code) {
    throw createError({ statusCode: 400, statusMessage: 'Authorization code missing' });
  }

  try {
    // 1. Exchange code for access token
    const tokenResponse = await exchangeThaIDCode(code);

    // 2. Get user info using access token
    const thaidUser = await getThaIDUserInfo(tokenResponse.access_token);

    const pid = typeof thaidUser?.pid === 'string' ? thaidUser.pid.trim() : '';
    const fullName = typeof thaidUser?.name === 'string' ? thaidUser.name.trim() : '';

    if (!pid) {
      throw createError({ statusCode: 400, statusMessage: 'PID not found in ThaiID response' });
    }

    // 3. Find or Create user in our database
    let [user] = await db.select().from(users).where(eq(users.thaiId, pid)).limit(1);

    if (user && user.isActive !== 1) {
      throw createError({ statusCode: 403, statusMessage: 'Account is inactive' });
    }

    let roleName = 'user';

    if (!user) {
      const [userRole] = await db.select().from(roles).where(eq(roles.name, 'user')).limit(1);
      if (!userRole) {
        console.error('[ThaiID] Default user role not found in database');
        throw createError({ statusCode: 500, statusMessage: 'Authentication configuration error' });
      }

      const newUser = {
        username: `thaid_${pid}`,
        thaiId: pid,
        fullName: fullName || 'ThaiID User',
        roleId: userRole.id,
        agencyId: null,
        isActive: 1,
      };

      const result = await db.insert(users).values(newUser);
      user = { id: result[0].insertId, ...newUser } as typeof user;
      roleName = userRole.name;
    } else {
      const [assignedRole] = await db.select().from(roles).where(eq(roles.id, user.roleId)).limit(1);
      roleName = assignedRole?.name || 'user';
    }

    // 4. Create JWT Token
    const token = await createToken({
      id: user.id,
      username: user.username,
      fullName: user.fullName,
      role: roleName,
      agencyId: user.agencyId,
    });

    // 5. Set Cookie
    setCookie(event, 'token', token, getAuthCookieOptions());

    // 6. Redirect to dashboard
    return sendRedirect(event, '/');
  } catch (e: unknown) {
    if (e && typeof e === 'object' && 'statusCode' in e) {
      const statusCode = Number((e as { statusCode?: unknown }).statusCode);
      if (statusCode >= 400 && statusCode < 500) {
        throw e;
      }
    }
    console.error('[ThaiID] Login Error:', e);
    throw createError({ statusCode: 500, statusMessage: 'Authentication failed' });
  }
});
