// Login, logout, "who am I", and change my own password.
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { prisma } from '../db.js';
import { JWT_SECRET, COOKIE_SECURE } from '../config.js';
import { requireLogin } from '../middleware/auth.js';
import { isBlocked, recordFailure, clearFailures } from '../middleware/loginLimit.js';

const r = Router();

// Compared against when the username doesn't exist, so "no such user" and
// "wrong password" take the same time and look the same to an attacker.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);

const loginBody = z.object({
  username: z.string().trim().toLowerCase().min(1),
  password: z.string().min(1),
});
const passwordBody = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8).max(100),
});

r.post('/login', async (req, res) => {
  if (isBlocked(req.ip)) {
    return res.status(429).json({ error: 'Too many failed attempts. Try again in 15 minutes.' });
  }
  const { username, password } = loginBody.parse(req.body);

  const user = await prisma.user.findUnique({ where: { username } });
  const passwordOk = await bcrypt.compare(password, user ? user.passwordHash : DUMMY_HASH);
  if (!user || !passwordOk) {
    recordFailure(req.ip);
    return res.status(401).json({ error: 'Wrong username or password' });
  }
  clearFailures(req.ip);

  // The cookie holds a signed token with just the user id. JavaScript in the page can't read it (httpOnly).
  const token = jwt.sign({ id: user.id }, JWT_SECRET, { expiresIn: '7d' });
  res.cookie('token', token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: COOKIE_SECURE,
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });

  const { passwordHash, ...safeUser } = user; // remove the hash before replying
  res.json(safeUser);
});

r.post('/logout', (_req, res) => {
  res.clearCookie('token');
  res.status(204).end();
});

r.get('/me', requireLogin, (req, res) => res.json(req.user));

r.post('/password', requireLogin, async (req, res) => {
  const { currentPassword, newPassword } = passwordBody.parse(req.body);
  const user = await prisma.user.findUnique({ where: { id: req.user.id } });
  if (!(await bcrypt.compare(currentPassword, user.passwordHash))) {
    return res.status(400).json({ error: 'Current password is wrong' });
  }
  await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash: await bcrypt.hash(newPassword, 10) },
  });
  res.status(204).end();
});

export default r;
