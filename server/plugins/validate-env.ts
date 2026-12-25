export default defineNitroPlugin(() => {
  if (process.env.NODE_ENV !== 'production') {
    return;
  }

  const jwtSecret = process.env.JWT_SECRET;
  if (!jwtSecret || jwtSecret.length < 32) {
    throw new Error('Production misconfiguration: JWT_SECRET must be set and at least 32 characters long');
  }

  const encryptionKey = process.env.EXTERNAL_DB_ENCRYPTION_KEY;
  if (encryptionKey && encryptionKey.length < 32) {
    throw new Error('Production misconfiguration: EXTERNAL_DB_ENCRYPTION_KEY must be at least 32 characters long');
  }
});
