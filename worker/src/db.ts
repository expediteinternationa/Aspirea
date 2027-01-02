import { PrismaClient } from '../../src/generated/prisma/client';
import { PrismaD1 } from '@prisma/adapter-d1';
import type { Env } from './types';

/** Creates a request-scoped Prisma client bound to Cloudflare D1 via PrismaD1. */
export function getPrisma(env: Env): PrismaClient {
  const adapter = new PrismaD1(env.DB);
  return new PrismaClient({ adapter });
}
