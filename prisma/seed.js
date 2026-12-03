// Creates the FIRST admin account (only if no admin exists yet).
// Run with:  npm run seed     (reads ADMIN_USERNAME / ADMIN_PASSWORD from .env)
import 'dotenv/config';
import { prisma } from '../src/db.js';
import { createUserWithDefaults } from '../src/users.js';

const existing = await prisma.user.findFirst({ where: { role: 'ADMIN' } });

if (existing) {
  console.log(`An admin already exists ("${existing.username}"). Nothing to do.`);
} else {
  const username = (process.env.ADMIN_USERNAME || '').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || '';
  if (username.length < 3 || password.length < 8) {
    console.error('Set ADMIN_USERNAME (3+ chars) and ADMIN_PASSWORD (8+ chars) in .env first.');
    process.exit(1);
  }
  await createUserWithDefaults({ username, password, role: 'ADMIN' });
  console.log(`Admin "${username}" created. You can log in now.`);
}
await prisma.$disconnect();
