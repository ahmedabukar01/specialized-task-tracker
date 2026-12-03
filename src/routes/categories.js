// A user's categories. Every query includes "userId: req.user.id" so people only ever see their own.
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { idOf } from '../util.js';

const r = Router();
const body = z.object({
  name: z.string().trim().min(1).max(40),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
});

r.get('/', async (req, res) => {
  res.json(await prisma.category.findMany({ where: { userId: req.user.id }, orderBy: { id: 'asc' } }));
});

r.post('/', async (req, res) => {
  const data = body.parse(req.body);
  res.status(201).json(await prisma.category.create({ data: { ...data, userId: req.user.id } }));
});

// Rename / recolor. Old sessions keep a copy of the name, so we update those copies too.
r.patch('/:id', async (req, res) => {
  const id = idOf(req);
  const userId = req.user.id;
  const data = body.partial().parse(req.body);
  await prisma.category.findFirstOrThrow({ where: { id, userId } }); // 404 if it isn't yours

  const steps = [prisma.category.update({ where: { id }, data })];
  if (data.name || data.color) {
    steps.push(prisma.session.updateMany({
      where: { categoryId: id, userId },
      data: { categoryName: data.name, categoryColor: data.color }, // undefined fields are ignored
    }));
  }
  const [updated] = await prisma.$transaction(steps);
  res.json(updated);
});

// Delete is always allowed: its tasks are deleted too, but logged sessions stay in your reports.
r.delete('/:id', async (req, res) => {
  const id = idOf(req);
  await prisma.category.findFirstOrThrow({ where: { id, userId: req.user.id } });
  await prisma.category.delete({ where: { id } });
  res.status(204).end();
});

export default r;
