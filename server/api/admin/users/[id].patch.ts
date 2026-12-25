import bcrypt from 'bcryptjs';
import { eq } from 'drizzle-orm';
import { db } from '../../../utils/db';
import { users, roles } from '../../../database/schema';
import { requireRole } from '../../../utils/auth';

function isDuplicateEntryError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: unknown; cause?: { code?: unknown } };
  return e.code === 'ER_DUP_ENTRY' || e.cause?.code === 'ER_DUP_ENTRY';
}

export default defineEventHandler(async (event) => {
  const actor = await requireRole(event, ['superadmin', 'admin']);

  const id = Number(getRouterParam(event, 'id'));
  if (!Number.isInteger(id) || id <= 0) {
    throw createError({ statusCode: 400, statusMessage: 'Valid ID is required' });
  }

  const [existing] = await db
    .select({
      id: users.id,
      roleName: roles.name,
    })
    .from(users)
    .leftJoin(roles, eq(users.roleId, roles.id))
    .where(eq(users.id, id))
    .limit(1);

  if (!existing) {
    throw createError({ statusCode: 404, statusMessage: 'User not found' });
  }

  if (existing.roleName === 'superadmin' && actor.role !== 'superadmin') {
    throw createError({ statusCode: 403, statusMessage: 'Forbidden' });
  }

  const body = await readBody(event);
  const username = typeof body?.username === 'string' ? body.username.trim() : '';
  const fullName = typeof body?.fullName === 'string' ? body.fullName.trim() : null;
  const rawThaiId = typeof body?.thaiId === 'string' ? body.thaiId.trim() : '';
  const password = typeof body?.password === 'string' ? body.password : '';
  const roleId = Number(body?.roleId);
  const agencyId = body?.agencyId ? Number(body.agencyId) : null;

  if (!username || username.length > 100) {
    throw createError({ statusCode: 400, statusMessage: 'Valid username is required' });
  }

  if (!Number.isInteger(roleId) || roleId <= 0) {
    throw createError({ statusCode: 400, statusMessage: 'Valid roleId is required' });
  }

  const [targetRole] = await db.select().from(roles).where(eq(roles.id, roleId)).limit(1);
  if (!targetRole) {
    throw createError({ statusCode: 400, statusMessage: 'Role not found' });
  }

  if (targetRole.name === 'superadmin' && actor.role !== 'superadmin') {
    throw createError({ statusCode: 403, statusMessage: 'Forbidden' });
  }

  if (agencyId !== null && (!Number.isInteger(agencyId) || agencyId <= 0)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid agencyId' });
  }

  let thaiId: string | null = null;
  if (rawThaiId) {
    if (!/^\d{13}$/.test(rawThaiId)) {
      throw createError({ statusCode: 400, statusMessage: 'Thai ID must be exactly 13 digits' });
    }
    thaiId = rawThaiId;
  }

  const values: Record<string, unknown> = {
    username,
    fullName: fullName || null,
    roleId: targetRole.id,
    agencyId,
    thaiId,
  };

  if (password) {
    if (password.length < 8 || password.length > 128) {
      throw createError({ statusCode: 400, statusMessage: 'Password must be between 8 and 128 characters' });
    }
    values.passwordHash = await bcrypt.hash(password, 12);
  }

  try {
    await db.update(users).set(values).where(eq(users.id, id));
    return { success: true };
  } catch (err: unknown) {
    if (isDuplicateEntryError(err)) {
      throw createError({ statusCode: 409, statusMessage: 'Username or Thai ID already exists' });
    }
    console.error('[Admin Users] Update error:', err);
    throw createError({ statusCode: 500, statusMessage: 'Failed to update user' });
  }
});
