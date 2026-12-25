import { db } from '../../utils/db';
import { roles } from '../../database/schema';
import { requireRole } from '../../utils/auth';

export default defineEventHandler(async (event) => {
  const actor = await requireRole(event, ['superadmin', 'admin']);
  const allRoles = await db.select().from(roles);

  if (actor.role !== 'superadmin') {
    return allRoles.filter((role) => role.name !== 'superadmin');
  }

  return allRoles;
});
