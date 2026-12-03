// One shared database connection used by every file.
import { PrismaClient } from '@prisma/client';
export const prisma = new PrismaClient();
