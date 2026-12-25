import { sql } from 'drizzle-orm';
import { requireAuth } from '../../utils/auth';
import { getActiveHosxpDb } from '../../utils/externalDb';

export default defineEventHandler(async (event) => {
  await requireAuth(event);

  try {
    const hosxp = await getActiveHosxpDb();
    if (!hosxp) {
      return { count: 0, status: 'no_config' };
    }

    const result = await hosxp.extDb.execute(
      sql`SELECT COUNT(vn) as total FROM ovst WHERE vstdate = CURRENT_DATE()`
    );

    const rows = Array.isArray(result) ? result[0] : result;
    const count = (rows as Array<{ total?: number | string }> | undefined)?.[0]?.total || 0;

    return {
      count: Number(count),
      status: 'success',
      dbName: hosxp.config.name,
    };
  } catch (e: unknown) {
    console.error('Failed to query HOSxP:', e);
    return {
      count: 0,
      status: 'error',
      message: 'Failed to query HOSxP database',
    };
  }
});
