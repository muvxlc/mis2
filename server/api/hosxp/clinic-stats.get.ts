import { sql } from 'drizzle-orm';
import { requireAuth } from '../../utils/auth';
import { getActiveHosxpDb } from '../../utils/externalDb';

export default defineEventHandler(async (event) => {
  await requireAuth(event);

  try {
    const hosxp = await getActiveHosxpDb();
    if (!hosxp) {
      return { clinics: [], status: 'no_config' };
    }

    const query = sql`
      SELECT
        k.department as clinic_name,
        COUNT(o.vn) as total
      FROM ovst o
      LEFT JOIN kskdepartment k ON k.depcode = o.main_dep
      WHERE o.vstdate = CURRENT_DATE()
      GROUP BY o.main_dep, k.department
      ORDER BY total DESC
    `;

    const result = await hosxp.extDb.execute(query);
    const rows = Array.isArray(result) ? result[0] : result;

    return {
      clinics: rows as unknown[],
      status: 'success',
    };
  } catch (e: unknown) {
    console.error('Failed to query HOSxP Clinic Stats:', e);
    return {
      clinics: [],
      status: 'error',
      message: 'Failed to query HOSxP database',
    };
  }
});
