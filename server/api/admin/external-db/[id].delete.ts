import { eq } from 'drizzle-orm';
import { db } from '../../../utils/db';
import { externalDatabases } from '../../../database/schema';
import { requireRole } from '../../../utils/auth';
import { closeExternalPool, type DBType } from '../../../utils/externalDb';

export default defineEventHandler(async (event) => {
  await requireRole(event, ['superadmin', 'admin']);

  const id = Number(getRouterParam(event, 'id'));
  if (!Number.isInteger(id) || id <= 0) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Invalid ID',
    });
  }

  try {
    const [existing] = await db
      .select()
      .from(externalDatabases)
      .where(eq(externalDatabases.id, id))
      .limit(1);

    if (existing) {
      await closeExternalPool(id, existing.type as DBType);
      await db.delete(externalDatabases).where(eq(externalDatabases.id, id));
    }

    return { success: true };
  } catch (e: unknown) {
    console.error('[External DB] Delete error:', e);
    throw createError({
      statusCode: 500,
      statusMessage: 'Failed to delete external database connection',
    });
  }
});
