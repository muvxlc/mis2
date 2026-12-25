import { desc } from 'drizzle-orm';
import { db } from '../../utils/db';
import { externalDatabases } from '../../database/schema';
import { requireRole } from '../../utils/auth';

export default defineEventHandler(async (event) => {
  await requireRole(event, ['superadmin', 'admin']);

  try {
    const list = await db
      .select({
        id: externalDatabases.id,
        name: externalDatabases.name,
        type: externalDatabases.type,
        host: externalDatabases.host,
        port: externalDatabases.port,
        username: externalDatabases.username,
        database: externalDatabases.database,
        isActive: externalDatabases.isActive,
        createdAt: externalDatabases.createdAt,
        updatedAt: externalDatabases.updatedAt,
      })
      .from(externalDatabases)
      .orderBy(desc(externalDatabases.createdAt));

    return list.map((item) => ({
      ...item,
      password: '••••••••',
    }));
  } catch (e: unknown) {
    console.error('[External DB] Fetch error:', e);
    throw createError({
      statusCode: 500,
      statusMessage: 'Failed to fetch external databases',
    });
  }
});
