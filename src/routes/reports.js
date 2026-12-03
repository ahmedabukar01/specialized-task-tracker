// The report: everything you focused on between two dates (inclusive).
//   GET /api/reports?from=2026-11-01&to=2026-11-08&offset=-180
// The page uses it for "Today", "Last 7 days" AND the Report tab, just with different dates.
//
// "offset" is the browser's time zone (Date#getTimezoneOffset): Mogadishu = -180.
// We need it so "today" starts at YOUR midnight, not the server's.
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';

const r = Router();
const DAY = 86_400_000; // milliseconds in a day
const dateText = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const query = z.object({
  from: dateText,
  to: dateText,
  offset: z.coerce.number().int().min(-840).max(840).default(0),
});

// "2026-11-08" -> the exact moment that day begins in the user's time zone.
function startOfLocalDay(text, offsetMin) {
  const [y, m, d] = text.split('-').map(Number);
  return Date.UTC(y, m - 1, d) + offsetMin * 60_000;
}

// Adds `seconds` to a named bucket, creating the bucket the first time.
function addTo(map, key, seconds, extra) {
  const entry = map.get(key) ?? { ...extra, seconds: 0 };
  entry.seconds += seconds;
  map.set(key, entry);
}

r.get('/', async (req, res) => {
  const { from, to, offset } = query.parse(req.query);

  // The range runs from the start of `from` until the END of `to`.
  const start = startOfLocalDay(from, offset);
  const end = startOfLocalDay(to, offset) + DAY;
  const days = Math.round((end - start) / DAY);
  if (days < 1 || days > 366) {
    return res.status(400).json({ error: 'Pick a range between 1 and 366 days' });
  }

  const sessions = await prisma.session.findMany({
    where: { userId: req.user.id, startedAt: { gte: new Date(start), lt: new Date(end) } },
    orderBy: { startedAt: 'desc' },
  });

  // One row per day, even days with zero focus, so charts have no gaps.
  const byDay = Array.from({ length: days }, (_, i) => ({
    day: new Date(start + i * DAY - offset * 60_000).toISOString().slice(0, 10),
    seconds: 0,
  }));
  const byCategory = new Map();
  const byTask = new Map();
  let totalSeconds = 0;

  for (const s of sessions) {
    totalSeconds += s.seconds;
    byDay[Math.floor((s.startedAt.getTime() - start) / DAY)].seconds += s.seconds;
    addTo(byCategory, s.categoryName, s.seconds, { name: s.categoryName, color: s.categoryColor });
    addTo(byTask, `${s.taskTitle}|${s.categoryName}`, s.seconds, {
      title: s.taskTitle,
      categoryName: s.categoryName,
      categoryColor: s.categoryColor,
    });
  }

  const biggestFirst = (a, b) => b.seconds - a.seconds;
  res.json({
    from,
    to,
    days,
    totalSeconds,
    sessionCount: sessions.length,
    dailyTargetMin: req.user.dailyTargetMin,
    daysTargetMet: byDay.filter((d) => d.seconds >= req.user.dailyTargetMin * 60).length,
    byDay,
    byCategory: [...byCategory.values()].sort(biggestFirst),
    byTask: [...byTask.values()].sort(biggestFirst).slice(0, 20),
    sessions: sessions.slice(0, 1000).map((s) => ({
      id: s.id,
      startedAt: s.startedAt,
      seconds: s.seconds,
      taskTitle: s.taskTitle,
      categoryName: s.categoryName,
      categoryColor: s.categoryColor,
    })),
  });
});

export default r;
