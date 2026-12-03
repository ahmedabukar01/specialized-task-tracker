import { z } from 'zod';

// Reads the :id part of a URL like /api/tasks/5 and makes sure it is a number.
export const idOf = (req) => z.coerce.number().int().positive().parse(req.params.id);
