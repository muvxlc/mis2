import { eq } from 'drizzle-orm';
import { db } from '../../../utils/db';
import { externalDatabases } from '../../../database/schema';
import { requireRole } from '../../../utils/auth';
import { encryptSecret } from '../../../utils/crypto';
import { closeExternalPool, validateExternalDbInput, type DBType } from '../../../utils/externalDb';

export default defineEventHandler(async (event) => {
  await requireRole(event, ['superadmin', 'admin']);

  const id = Number(getRouterParam(event, 'id'));
  const body = await readBody(event);

  if (!Number.isInteger(id) || id <= 0) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Invalid ID',
    });
  }

  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  if (!name || name.length > 255) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Valid connection name is required',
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

  const [existing] = await db
    .select()
    .from(externalDatabases)
    .where(eq(externalDatabases.id, id))
    .limit(1);

  if (!existing) {
    throw createError({
      statusCode: 404,
      statusMessage: 'Connection not found',
    });
  }

  try {
    await closeExternalPool(id, existing.type as DBType);

    const updateData: Record<string, unknown> = {
      name,
      type: validated.type,
      host: validated.host,
      port: validated.port,
      username: validated.username,
      database: validated.database,
    };

    if (body?.isActive !== undefined) {
      updateData.isActive = body.isActive ? 1 : 0;
    }

    if (typeof body?.password === 'string' && body.password && body.password !== '••••••••') {
      updateData.password = encryptSecret(body.password);
    }

    await db.update(externalDatabases).set(updateData).where(eq(externalDatabases.id, id));

    return { success: true };
  } catch (e: unknown) {
    console.error('[External DB] Update error:', e);
    throw createError({
      statusCode: 500,
      statusMessage: 'Failed to update external database connection',
    });
  }
});
