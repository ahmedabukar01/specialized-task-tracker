// Starting point of the backend: sets everything up and starts listening.
import express from 'express';
import cookieParser from 'cookie-parser';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ZodError } from 'zod';
import { PORT } from './config.js';
import { prisma } from './db.js';
import { requireLogin } from './middleware/auth.js';
import auth from './routes/auth.js';
import users from './routes/users.js';
import categories from './routes/categories.js';
import tasks from './routes/tasks.js';
import sessions from './routes/sessions.js';
import reports from './routes/reports.js';
import settings from './routes/settings.js';

const app = express();
const publicDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');

app.use(express.json()); // lets us read JSON sent by the browser
app.use(cookieParser()); // lets us read the login cookie

app.get('/health', (_req, res) => res.json({ ok: true }));

// Public: login / logout (some routes inside also check login themselves)
app.use('/api/auth', auth);

// Everything below needs a logged-in user (requireLogin runs first).
app.use('/api/users', users); // admin-only, checked inside the file
app.use('/api/categories', requireLogin, categories);
app.use('/api/tasks', requireLogin, tasks);
app.use('/api/sessions', requireLogin, sessions);
app.use('/api/reports', requireLogin, reports);
app.use('/api/settings', requireLogin, settings);

app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));
app.use(express.static(publicDir)); // serves the website in /public

// Any error thrown above lands here and becomes a friendly JSON message.
app.use((err, _req, res, _next) => {
  if (err instanceof ZodError) {
    const first = err.issues[0];
    return res.status(400).json({ error: `${first.path.join('.') || 'Input'}: ${first.message}` });
  }
  if (err.code === 'P2002') return res.status(409).json({ error: 'That name already exists' });
  if (err.code === 'P2025') return res.status(404).json({ error: 'Not found' });
  if (err.code === 'P2003') return res.status(409).json({ error: 'Item is still in use or not found' });
  console.error(err);
  res.status(500).json({ error: 'Server error' });
});

const server = app.listen(PORT, () => console.log(`Focus Tracker running at http://localhost:${PORT}`));
process.on('SIGINT', async () => {
  server.close();
  await prisma.$disconnect();
  process.exit(0);
});
