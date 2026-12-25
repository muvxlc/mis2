export type DBType = 'mysql' | 'postgres';

export interface ValidatedExternalDbInput {
  type: DBType;
  host: string;
  port: number;
  username: string;
  database: string;
}

const CONTROL_OR_WS_RE = /[\s\x00-\x1f\x7f]/;

export function validateExternalDbInput(input: {
  type?: unknown;
  host?: unknown;
  port?: unknown;
  username?: unknown;
  database?: unknown;
}): ValidatedExternalDbInput {
  const rawType =
    typeof input.type === 'object' && input.type !== null && 'value' in input.type
      ? (input.type as { value: unknown }).value
      : (input.type ?? 'mysql');

  if (rawType !== 'mysql' && rawType !== 'postgres') {
    throw new Error('Invalid database type: must be mysql or postgres');
  }

  const host = typeof input.host === 'string' ? input.host.trim() : '';
  const username = typeof input.username === 'string' ? input.username.trim() : '';
  const database = typeof input.database === 'string' ? input.database.trim() : '';

  if (!host || host.length > 255 || CONTROL_OR_WS_RE.test(host)) {
    throw new Error('Invalid database host');
  }
  if (!username || username.length > 255) {
    throw new Error('Invalid database username');
  }
  if (!database || database.length > 255) {
    throw new Error('Invalid database name');
  }

  const defaultPort = rawType === 'postgres' ? 5432 : 3306;
  const port = input.port === undefined || input.port === '' ? defaultPort : Number(input.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('Invalid database port: must be an integer between 1 and 65535');
  }

  return {
    type: rawType,
    host,
    port,
    username,
    database,
  };
}
