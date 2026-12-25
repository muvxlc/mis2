import { db } from '../../utils/db';
import { externalDatabases } from '../../database/schema';
import { requireRole } from '../../utils/auth';
import { encryptSecret } from '../../utils/crypto';
import { validateExternalDbInput } from '../../utils/externalDb';

export default defineEventHandler(async (event) => {
  await requireRole(event, ['superadmin', 'admin']);

  const body = await readBody(event);
  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  const password = typeof body?.password === 'string' ? body.password : '';

  if (!name || name.length > 255 || !password) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Missing required fields',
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

  const isActive = body?.isActive !== undefined ? (body.isActive ? 1 : 0) : 1;

  try {
    const result = await db.insert(externalDatabases).values({
      name,
      type: validated.type,
      host: validated.host,
      port: validated.port,
      username: validated.username,
      password: encryptSecret(password),
      database: validated.database,
      isActive,
    });

    return { success: true, id: result[0].insertId };
  } catch (e: unknown) {
    console.error('[External DB] Create error:', e);
    throw createError({
      statusCode: 500,
      statusMessage: 'Failed to create external database connection',
    });
  }
});
