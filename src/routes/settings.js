// Personal settings. Right now just the daily target.
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { publicUser } from '../users.js';

const r = Router();
const body = z.object({ dailyTargetMin: z.number().int().min(10).max(960) }); // 10 min .. 16 hours

r.put('/', async (req, res) => {
  const { dailyTargetMin } = body.parse(req.body);
  res.json(await prisma.user.update({ where: { id: req.user.id }, data: { dailyTargetMin }, select: publicUser }));
});

export default r;
