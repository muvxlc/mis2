import { eq } from 'drizzle-orm';
import { db } from '../../../utils/db';
import { users, roles } from '../../../database/schema';
import { requireRole } from '../../../utils/auth';

export default defineEventHandler(async (event) => {
  const actor = await requireRole(event, ['superadmin', 'admin']);

  const id = Number(getRouterParam(event, 'id'));
  if (!Number.isInteger(id) || id <= 0) {
    throw createError({ statusCode: 400, statusMessage: 'ID is required' });
  }

  if (id === actor.id) {
    throw createError({ statusCode: 400, statusMessage: 'Cannot delete yourself' });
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

  await db.delete(users).where(eq(users.id, id));

  return { success: true };
});
