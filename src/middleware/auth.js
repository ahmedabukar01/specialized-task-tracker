// "Middleware" = a function that runs BEFORE a route and can stop the request.
import jwt from 'jsonwebtoken';
import { prisma } from '../db.js';
import { JWT_SECRET } from '../config.js';
import { publicUser } from '../users.js';

// Use on any route that needs a logged-in user. Puts the user in req.user.
export async function requireLogin(req, res, next) {
  const token = req.cookies.token;
  if (!token) return res.status(401).json({ error: 'Please log in' });

  let payload;
  try {
    payload = jwt.verify(token, JWT_SECRET); // checks the signature and expiry
  } catch {
    return res.status(401).json({ error: 'Session expired, please log in again' });
  }

  // Look the user up every time, so a deleted user is locked out immediately.
  const user = await prisma.user.findUnique({ where: { id: payload.id }, select: publicUser });
  if (!user) return res.status(401).json({ error: 'Account no longer exists' });

  req.user = user;
  next();
}

// Use AFTER requireLogin on routes only admins may touch.
export function requireAdmin(req, res, next) {
  if (req.user.role !== 'ADMIN') return res.status(403).json({ error: 'Admins only' });
  next();
}
