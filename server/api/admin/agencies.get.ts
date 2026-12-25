import { db } from '../../utils/db';
import { agencies } from '../../database/schema';
import { requireRole } from '../../utils/auth';

export default defineEventHandler(async (event) => {
  await requireRole(event, ['superadmin', 'admin']);
  return await db.select().from(agencies);
});
