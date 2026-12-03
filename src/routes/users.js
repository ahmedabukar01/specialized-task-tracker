// Admin-only: list, create, delete users and reset their passwords.
// This is the ONLY way to create an account (there is no public sign-up).
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../db.js';
import { requireLogin, requireAdmin } from '../middleware/auth.js';
import { publicUser, usernameSchema, createUserWithDefaults } from '../users.js';
import { idOf } from '../util.js';

const r = Router();
r.use(requireLogin, requireAdmin); // every route in this file: logged in AND admin

const createBody = z.object({
  username: usernameSchema,
  password: z.string().min(8).max(100),
  role: z.enum(['USER', 'ADMIN']).default('USER'),
});
const passwordBody = z.object({ password: z.string().min(8).max(100) });

r.get('/', async (_req, res) => {
  res.json(await prisma.user.findMany({ select: publicUser, orderBy: { id: 'asc' } }));
});

r.post('/', async (req, res) => {
  const user = await createUserWithDefaults(createBody.parse(req.body));
  res.status(201).json(user);
});

// Admin sets a new password for someone (e.g. they forgot it).
r.patch('/:id/password', async (req, res) => {
  const { password } = passwordBody.parse(req.body);
  await prisma.user.update({
    where: { id: idOf(req) },
    data: { passwordHash: await bcrypt.hash(password, 10) },
  });
  res.status(204).end();
});

// Deleting a user also deletes all their tasks, categories and sessions.
r.delete('/:id', async (req, res) => {
  const id = idOf(req);
  if (id === req.user.id) return res.status(400).json({ error: "You can't delete your own account" });
  await prisma.user.delete({ where: { id } });
  res.status(204).end();
});

export default r;
