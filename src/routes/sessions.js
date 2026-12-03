// Save or remove a finished focus session. (Reading them is done by reports.js.)
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { idOf } from '../util.js';

const r = Router();
const createBody = z.object({
  taskId: z.number().int(),
  seconds: z.number().int().min(10).max(86400), // ignore anything under 10 seconds
  startedAt: z.coerce.date(),
});

r.post('/', async (req, res) => {
  const userId = req.user.id;
  const { taskId, seconds, startedAt } = createBody.parse(req.body);
  const task = await prisma.task.findFirstOrThrow({
    where: { id: taskId, userId },
    include: { category: true },
  });
  // Copy the task title and category name/color onto the session (see schema.prisma for why).
  const session = await prisma.session.create({
    data: {
      userId,
      seconds,
      startedAt,
      taskId: task.id,
      taskTitle: task.title,
      categoryId: task.categoryId,
      categoryName: task.category.name,
      categoryColor: task.category.color,
    },
  });
  res.status(201).json(session);
});

r.delete('/:id', async (req, res) => {
  const id = idOf(req);
  await prisma.session.findFirstOrThrow({ where: { id, userId: req.user.id } });
  await prisma.session.delete({ where: { id } });
  res.status(204).end();
});

export default r;
