import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { Prisma } from '@prisma/client';
import type { Role } from '@prisma/client';
import { config } from '../../config.js';
import { prisma } from '../../lib/prisma.js';
import { HttpError } from '../../lib/httpError.js';

export interface PublicUser {
  id: number;
  email: string;
  name: string;
  role: Role;
}

function toPublicUser(user: {
  id: number;
  email: string;
  name: string;
  role: Role;
}): PublicUser {
  return { id: user.id, email: user.email, name: user.name, role: user.role };
}

function signToken(user: { id: number; email: string; role: Role }): string {
  return jwt.sign(
    { id: user.id, email: user.email, role: user.role },
    config.JWT_SECRET,
    { expiresIn: '1d' },
  );
}

export async function register(input: {
  email: string;
  password: string;
  name: string;
}): Promise<{ token: string; user: PublicUser }> {
  const passwordHash = await bcrypt.hash(input.password, 10);
  try {
    const user = await prisma.user.create({
      data: { email: input.email, passwordHash, name: input.name },
    });
    return { token: signToken(user), user: toPublicUser(user) };
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === 'P2002'
    ) {
      throw new HttpError(409, 'DUPLICATE', 'Email is already registered');
    }
    throw err;
  }
}

export async function login(input: {
  email: string;
  password: string;
}): Promise<{ token: string; user: PublicUser }> {
  const user = await prisma.user.findUnique({ where: { email: input.email } });
  const invalid = new HttpError(
    401,
    'INVALID_CREDENTIALS',
    'Email or password is incorrect',
  );
  if (!user) throw invalid;
  const ok = await bcrypt.compare(input.password, user.passwordHash);
  if (!ok) throw invalid;
  return { token: signToken(user), user: toPublicUser(user) };
}

export async function getUser(userId: number): Promise<PublicUser> {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) {
    throw new HttpError(401, 'UNAUTHORIZED', 'User no longer exists');
  }
  return toPublicUser(user);
}
