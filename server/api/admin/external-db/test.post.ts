import { requireRole } from '../../../utils/auth';
import { testExternalConnection, validateExternalDbInput } from '../../../utils/externalDb';

const SAFE_ERROR_CODES = new Set([
  'ECONNREFUSED',
  'ETIMEDOUT',
  'ENOTFOUND',
  'EHOSTUNREACH',
  'ECONNRESET',
  'ER_ACCESS_DENIED_ERROR',
  'ER_BAD_DB_ERROR',
  '28P01',
  '3D000',
]);

export default defineEventHandler(async (event) => {
  await requireRole(event, ['superadmin', 'admin']);

  const body = await readBody(event);
  const password = typeof body?.password === 'string' ? body.password : '';

  if (!password) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Missing required fields for testing connection',
    });
  }

  let validated;
  try {
    validated = validateExternalDbInput({
      type: body?.type,
      host: body?.host,
      port: body?.port,
      username: body?.username,
      database: body?.database,
    });
  } catch (err: unknown) {
    throw createError({
      statusCode: 400,
      statusMessage: err instanceof Error ? err.message : 'Invalid database configuration',
    });
  }

  try {
    const success = await testExternalConnection({
      type: validated.type,
      host: validated.host,
      port: validated.port,
      username: validated.username,
      password,
      database: validated.database,
    });
    return { success };
  } catch (e: unknown) {
    console.error('[External DB] Connection test failed:', e);
    const code =
      e && typeof e === 'object' && 'code' in e && typeof (e as { code?: unknown }).code === 'string'
        ? (e as { code: string }).code
        : '';
    const detail = SAFE_ERROR_CODES.has(code) ? ` (${code})` : '';
    throw createError({
      statusCode: 400,
      statusMessage: `Connection failed${detail}`,
    });
  }
});
