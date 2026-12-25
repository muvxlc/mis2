import bcrypt from 'bcryptjs';
import { eq } from 'drizzle-orm';
import { db } from '../utils/db';
import { roles, users, agencies } from '../database/schema';

async function seed() {
  console.log('Seeding roles...');
  const roleNames = ['superadmin', 'admin', 'user'];
  for (const name of roleNames) {
    await db
      .insert(roles)
      .values({ name, description: `${name} role` })
      .onDuplicateKeyUpdate({ set: { name } });
  }

  console.log('Seeding default agency...');
  await db
    .insert(agencies)
    .values({
      name: 'Default Agency',
      description: 'Default organization',
    })
    .onDuplicateKeyUpdate({ set: { name: 'Default Agency' } });

  const adminUsername = process.env.ADMIN_USERNAME?.trim() || 'admin';
  const adminPassword = process.env.ADMIN_PASSWORD;
  const adminFullName = process.env.ADMIN_FULL_NAME?.trim() || 'Super Admin';
  const adminEmail = process.env.ADMIN_EMAIL?.trim() || 'admin@bangkhan.com';

  const [existingAdmin] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.username, adminUsername))
    .limit(1);

  if (existingAdmin) {
    console.log('Admin user already exists; skipping password reset.');
    process.exit(0);
  }

  const [superadminRole] = await db
    .select()
    .from(roles)
    .where(eq(roles.name, 'superadmin'))
    .limit(1);

  const [defaultAgency] = await db
    .select()
    .from(agencies)
    .where(eq(agencies.name, 'Default Agency'))
    .limit(1);

  if (!superadminRole || !defaultAgency) {
    throw new Error('Failed to load superadmin role or default agency');
  }

  if (!adminPassword) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('ADMIN_PASSWORD is required to seed initial admin in production');
    }
    console.log('ADMIN_PASSWORD is not set; skipping initial admin creation. Set ADMIN_PASSWORD to create one.');
    process.exit(0);
  }

  if (process.env.NODE_ENV === 'production' && adminPassword.length < 12) {
    throw new Error('ADMIN_PASSWORD must be at least 12 characters in production');
  }

  const hashedPassword = await bcrypt.hash(adminPassword, 12);
  await db.insert(users).values({
    username: adminUsername,
    passwordHash: hashedPassword,
    fullName: adminFullName,
    email: adminEmail,
    roleId: superadminRole.id,
    agencyId: defaultAgency.id,
    isActive: 1,
  });

  console.log('Initial admin user created.');
  process.exit(0);
}

seed().catch((err) => {
  console.error('Seeding failed:', err);
  process.exit(1);
});
