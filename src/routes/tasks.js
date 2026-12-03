// A user's tasks.
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { idOf } from '../util.js';

const r = Router();
const createBody = z.object({ title: z.string().trim().min(1).max(200), categoryId: z.number().int() });
const updateBody = createBody.partial().extend({ done: z.boolean().optional() });

// List tasks, each with the total seconds ever focused on it.
r.get('/', async (req, res) => {
  const userId = req.user.id;
  const [tasks, sums] = await Promise.all([
    prisma.task.findMany({ where: { userId }, orderBy: [{ done: 'asc' }, { createdAt: 'desc' }] }),
    prisma.session.groupBy({ by: ['taskId'], where: { userId }, _sum: { seconds: true } }),
  ]);
  const totals = new Map(sums.map((s) => [s.taskId, s._sum.seconds ?? 0]));
  res.json(tasks.map((t) => ({ ...t, totalSeconds: totals.get(t.id) ?? 0 })));
});

r.post('/', async (req, res) => {
  const userId = req.user.id;
  const data = createBody.parse(req.body);
  await prisma.category.findFirstOrThrow({ where: { id: data.categoryId, userId } }); // must be your category
  res.status(201).json(await prisma.task.create({ data: { ...data, userId } }));
});

r.patch('/:id', async (req, res) => {
  const id = idOf(req);
  const userId = req.user.id;
  const data = updateBody.parse(req.body);
  await prisma.task.findFirstOrThrow({ where: { id, userId } });
  if (data.categoryId) await prisma.category.findFirstOrThrow({ where: { id: data.categoryId, userId } });

  // If the title changes, update the copy stored on past sessions too.
  // (Moving a task to another category does NOT rewrite history: old sessions stay where they were.)
  const steps = [prisma.task.update({ where: { id }, data })];
  if (data.title) steps.push(prisma.session.updateMany({ where: { taskId: id, userId }, data: { taskTitle: data.title } }));
  const [updated] = await prisma.$transaction(steps);
  res.json(updated);
});

r.delete('/:id', async (req, res) => {
  const id = idOf(req);
  await prisma.task.findFirstOrThrow({ where: { id, userId: req.user.id } });
  await prisma.task.delete({ where: { id } }); // its sessions stay (taskId becomes null)
  res.status(204).end();
});

export default r;
