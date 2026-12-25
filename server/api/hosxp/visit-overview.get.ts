import { sql } from 'drizzle-orm';
import { requireAuth } from '../../utils/auth';
import { getActiveHosxpDb } from '../../utils/externalDb';

export default defineEventHandler(async (event) => {
  await requireAuth(event);

  try {
    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth() + 1;

    const hosxp = await getActiveHosxpDb();
    if (!hosxp) {
      return { data: [], status: 'no_config' };
    }

    const query = sql`
      SELECT
        DAY(vstdate) as day,
        COUNT(vn) as count
      FROM ovst
      WHERE MONTH(vstdate) = ${currentMonth}
        AND YEAR(vstdate) = ${currentYear}
      GROUP BY DAY(vstdate)
      ORDER BY day ASC
    `;

    const result = await hosxp.extDb.execute(query);
    const rows = Array.isArray(result) ? result[0] : result;

    const lastDay = new Date(currentYear, currentMonth, 0).getDate();
    const dailyData = [];

    const resultMap = new Map<number, number>();
    if (Array.isArray(rows)) {
      rows.forEach((row: { day?: number | string; count?: number | string }) => {
        resultMap.set(Number(row.day), Number(row.count));
      });
    }

    for (let d = 1; d <= lastDay; d++) {
      dailyData.push({
        day: d,
        count: resultMap.get(d) || 0,
      });
    }

    return {
      data: dailyData,
      month: currentMonth,
      year: currentYear,
      status: 'success',
      dbName: hosxp.config.name,
    };
  } catch (e: unknown) {
    console.error('Failed to query HOSxP Visit Overview:', e);
    return {
      data: [],
      status: 'error',
      message: 'Failed to query HOSxP database',
    };
  }
});
