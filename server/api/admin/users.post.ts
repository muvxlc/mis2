import bcrypt from 'bcryptjs';
import { eq } from 'drizzle-orm';
import { db } from '../../utils/db';
import { users, roles } from '../../database/schema';
import { requireRole } from '../../utils/auth';

function isDuplicateEntryError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: unknown; cause?: { code?: unknown } };
  return e.code === 'ER_DUP_ENTRY' || e.cause?.code === 'ER_DUP_ENTRY';
}

export default defineEventHandler(async (event) => {
  const actor = await requireRole(event, ['superadmin', 'admin']);

  const body = await readBody(event);
  const username = typeof body?.username === 'string' ? body.username.trim() : '';
  const password = typeof body?.password === 'string' ? body.password : '';
  const fullName = typeof body?.fullName === 'string' ? body.fullName.trim() : null;
  const rawThaiId = typeof body?.thaiId === 'string' ? body.thaiId.trim() : '';
  const roleId = Number(body?.roleId);
  const agencyId = body?.agencyId ? Number(body.agencyId) : null;

  if (!username || username.length > 100) {
    throw createError({ statusCode: 400, statusMessage: 'Valid username is required' });
  }

  if (!password && !rawThaiId) {
    throw createError({ statusCode: 400, statusMessage: 'Password or Thai ID is required' });
  }

  if (password && (password.length < 8 || password.length > 128)) {
    throw createError({ statusCode: 400, statusMessage: 'Password must be between 8 and 128 characters' });
  }

  let thaiId: string | null = null;
  if (rawThaiId) {
    if (!/^\d{13}$/.test(rawThaiId)) {
      throw createError({ statusCode: 400, statusMessage: 'Thai ID must be exactly 13 digits' });
    }
    thaiId = rawThaiId;
  }

  if (!Number.isInteger(roleId) || roleId <= 0) {
    throw createError({ statusCode: 400, statusMessage: 'Valid roleId is required' });
  }

  if (agencyId !== null && (!Number.isInteger(agencyId) || agencyId <= 0)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid agencyId' });
  }

  const [targetRole] = await db.select().from(roles).where(eq(roles.id, roleId)).limit(1);
  if (!targetRole) {
    throw createError({ statusCode: 400, statusMessage: 'Role not found' });
  }

  if (targetRole.name === 'superadmin' && actor.role !== 'superadmin') {
    throw createError({ statusCode: 403, statusMessage: 'Forbidden' });
  }

  const passwordHash = password ? await bcrypt.hash(password, 12) : null;

  try {
    const result = await db.insert(users).values({
      username,
      passwordHash,
      fullName: fullName || null,
      roleId: targetRole.id,
      agencyId,
      thaiId,
    });
    return { id: result[0].insertId };
  } catch (err: unknown) {
    if (isDuplicateEntryError(err)) {
      throw createError({ statusCode: 409, statusMessage: 'Username or Thai ID already exists' });
    }
    console.error('[Admin Users] Create error:', err);
    throw createError({ statusCode: 500, statusMessage: 'Failed to create user' });
  }
});
