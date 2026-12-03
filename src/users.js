// Everything about creating users lives here, so the seed script and the admin route share it.
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from './db.js';

// Which user fields are safe to send to the browser (note: NO passwordHash).
export const publicUser = {
  id: true,
  username: true,
  role: true,
  dailyTargetMin: true,
  createdAt: true,
};

// Rules for a username. Edit here if you want different rules.
export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3)
  .max(32)
  .regex(/^[a-z0-9._-]+$/, 'Use letters, numbers, dot, dash or underscore');

// Every new user starts with these categories. Change the list if you like.
const DEFAULT_CATEGORIES = [
  { name: 'DevOps', color: '#2457ff' },
  { name: 'Cybersecurity', color: '#d9480f' },
  { name: 'Learning', color: '#0b8f6a' },
];

export async function createUserWithDefaults({ username, password, role = 'USER' }) {
  const passwordHash = await bcrypt.hash(password, 10); // 10 = how slow/strong the hashing is
  return prisma.user.create({
    data: { username, passwordHash, role, categories: { create: DEFAULT_CATEGORIES } },
    select: publicUser,
  });
}
