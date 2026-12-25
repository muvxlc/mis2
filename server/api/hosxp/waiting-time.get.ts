import { sql } from 'drizzle-orm';
import { requireAuth } from '../../utils/auth';
import { getActiveHosxpDb } from '../../utils/externalDb';
import { validateDateRangeAndTime, setBoundedCache } from '../../utils/hosxpQuery';

const MAX_CACHE_ENTRIES = 100;

interface CacheEntry {
  visits: unknown[];
  expiresAt: number;
}
const rawVisitsCache = new Map<string, CacheEntry>();

export default defineEventHandler(async (event) => {
  await requireAuth(event);

  const query = getQuery(event);
  const { startDate, endDate, startTime, endTime } = validateDateRangeAndTime({
    startDate: query.startDate,
    endDate: query.endDate,
    startTime: query.startTime,
    endTime: query.endTime,
  });

  const cacheKey = `${startDate}_${endDate}_${startTime}_${endTime}`;
  const now = Date.now();

  if (rawVisitsCache.has(cacheKey)) {
    const cached = rawVisitsCache.get(cacheKey)!;
    if (now < cached.expiresAt) {
      return { visits: cached.visits, cached: true, status: 'success' };
    }
    rawVisitsCache.delete(cacheKey);
  }

  const dateTimeStart = `${startDate} ${startTime}`;
  const dateTimeEnd = `${endDate} ${endTime}`;

  try {
    const hosxp = await getActiveHosxpDb();
    if (!hosxp) {
      return { visits: [], status: 'no_config', message: 'No external HOSxP database configured' };
    }

    const [visits] = (await hosxp.extDb.execute(sql`
      SELECT
        o.vn,
        o.vstdate,
        o.vsttime,
        o.departmentname,
        HOUR(o.vsttime) AS visit_hour,
        TIMESTAMPDIFF(MINUTE, t1.service_end_datetime, t2.service_begin_datetime) AS wait_screen_m,
        ROUND(t2.service_time_second / 60, 2) AS screen_m,
        IFNULL(TIMESTAMPDIFF(MINUTE, t2.service_end_datetime, t3.service_begin_datetime), 0) AS wait_doctor_m,
        ROUND(IFNULL(t3.service_time_second / 60, 0), 2) AS doctor_m,
        IFNULL(TIMESTAMPDIFF(MINUTE, t3.service_end_datetime, rx.rx_dispenser_datetime), 0) AS wait_drug_m,
        IF(DAYOFWEEK(o.vstdate) IN (1, 7), 1, 0) AS is_weekend,
        IF(EXISTS(SELECT 1 FROM oapp oa WHERE oa.visit_vn = o.vn AND oa.nextdate = o.vstdate), 1, 0) AS is_appointed,
        IF(EXISTS(SELECT 1 FROM lab_head lh WHERE lh.vn = o.vn), 1, 0) AS has_lab,
        IF(EXISTS(SELECT 1 FROM xray_head xh WHERE xh.vn = o.vn), 1, 0) AS has_xray
      FROM (
        SELECT
          o.vn,
          o.vstdate,
          o.vsttime,
          s.department AS departmentname
        FROM ovst o
        JOIN kskdepartment s ON o.main_dep = s.depcode
        WHERE CONCAT(o.vstdate, ' ', o.vsttime) BETWEEN ${dateTimeStart} AND ${dateTimeEnd}
          AND o.main_dep = '010'
          AND o.spclty = '01'
          AND o.vsttime BETWEEN ${startTime} AND ${endTime}
      ) o
      JOIN
        ovst_service_time t1 ON t1.vn = o.vn AND t1.ovst_service_time_type_code = 'OPD-NEW-VISIT'
      JOIN
        ovst_service_time t2 ON t2.vn = o.vn AND t2.ovst_service_time_type_code = 'OPD-SCREEN'
      LEFT JOIN
        ovst_service_time t3 ON t3.vn = o.vn AND t3.ovst_service_time_type_code = 'OPD-DOCTOR'
        AND t3.service_begin_datetime >= t2.service_end_datetime
      LEFT JOIN
        rx_dispenser_detail rx ON rx.vn = o.vn AND rx.rx_dispenser_type_id='4' AND rx.confirm_substock_transaction = 'Y'
        AND rx.rx_dispenser_datetime >= t3.service_end_datetime
      WHERE t2.service_begin_datetime >= t1.service_end_datetime
    `)) as unknown as [unknown[]];

    const resultVisits = visits || [];

    const todayStr = new Date().toISOString().split('T')[0]!;
    const isToday = endDate >= todayStr;
    const ttlMs = isToday ? 5 * 60 * 1000 : 24 * 60 * 60 * 1000;

    setBoundedCache(
      rawVisitsCache,
      cacheKey,
      {
        visits: resultVisits,
        expiresAt: now + ttlMs,
      },
      MAX_CACHE_ENTRIES
    );

    return {
      visits: resultVisits,
      cached: false,
      status: 'success',
    };
  } catch (err: unknown) {
    console.error('Waiting Time API Error:', err);
    return { visits: [], status: 'error', message: 'Failed to query HOSxP database' };
  }
});
