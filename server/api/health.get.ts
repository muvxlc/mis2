import { sql } from 'drizzle-orm';
import { db } from '../utils/db';

export default defineEventHandler(async () => {
  try {
    await db.execute(sql`SELECT 1`);

    const redisStatus = process.env.REDIS_HOST ? 'configured' : 'not configured';

    return {
      status: 'ok',
      timestamp: new Date().toISOString(),
      services: {
        database: 'connected',
        redis: redisStatus,
      },
      version: '1.0.0',
    };
  } catch (error: unknown) {
    console.error('[Health] DB check failed:', error);
    throw createError({
      statusCode: 503,
      statusMessage: 'Service unhealthy',
    });
  }
});
