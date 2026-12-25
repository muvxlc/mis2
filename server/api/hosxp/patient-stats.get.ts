import { sql } from 'drizzle-orm';
import { requireAuth } from '../../utils/auth';
import { getActiveHosxpDb } from '../../utils/externalDb';

export default defineEventHandler(async (event) => {
  await requireAuth(event);

  try {
    const hosxp = await getActiveHosxpDb();
    if (!hosxp) {
      return {
        opd: 0,
        ipd_ward: 0,
        ipd_lr: 0,
        status: 'no_config',
      };
    }

    const opdQuery = sql`SELECT COUNT(vn) as total FROM ovst WHERE vstdate = CURRENT_DATE()`;
    const ipdWardQuery = sql`SELECT COUNT(an) as total FROM an_stat WHERE regdate = CURRENT_DATE() AND ward = '11'`;
    const ipdLrQuery = sql`SELECT COUNT(an) as total FROM an_stat WHERE regdate = CURRENT_DATE() AND ward = '12'`;

    const [opdRes, ipdWardRes, ipdLrRes] = await Promise.all([
      hosxp.extDb.execute(opdQuery),
      hosxp.extDb.execute(ipdWardQuery),
      hosxp.extDb.execute(ipdLrQuery),
    ]);

    const getCount = (res: unknown) => {
      const rows = Array.isArray(res) ? res[0] : res;
      return Number((rows as Array<{ total?: number | string }> | undefined)?.[0]?.total || 0);
    };

    return {
      opd: getCount(opdRes),
      ipd_ward: getCount(ipdWardRes),
      ipd_lr: getCount(ipdLrRes),
      status: 'success',
      dbName: hosxp.config.name,
    };
  } catch (e: unknown) {
    console.error('Failed to query HOSxP Stats:', e);
    return {
      opd: 0,
      ipd_ward: 0,
      ipd_lr: 0,
      status: 'error',
      message: 'Failed to query HOSxP database',
    };
  }
});
