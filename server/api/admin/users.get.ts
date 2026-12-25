import { eq, desc } from 'drizzle-orm';
import { db } from '../../utils/db';
import { users, roles, agencies } from '../../database/schema';
import { requireRole } from '../../utils/auth';

export default defineEventHandler(async (event) => {
  await requireRole(event, ['superadmin', 'admin']);

  return await db
    .select({
      id: users.id,
      username: users.username,
      fullName: users.fullName,
      thaiId: users.thaiId,
      role: roles.name,
      roleId: users.roleId,
      agency: agencies.name,
      agencyId: users.agencyId,
      isActive: users.isActive,
      createdAt: users.createdAt,
    })
    .from(users)
    .leftJoin(roles, eq(users.roleId, roles.id))
    .leftJoin(agencies, eq(users.agencyId, agencies.id))
    .orderBy(desc(users.createdAt));
});
