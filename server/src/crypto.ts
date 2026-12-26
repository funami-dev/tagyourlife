import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

// OWASP-recommended scrypt parameters; 16 MB keeps parallel logins within a Worker's memory.
const N = 2 ** 14;
const R = 8;
const P = 5;

const derive = (password: string, salt: Buffer) =>
  new Promise<Buffer>((resolve, reject) =>
    scrypt(password.normalize('NFKC'), salt, 32, { N, r: R, p: P }, (err, key) => (err ? reject(err) : resolve(key))),
  );

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt);
  return `scrypt$${N}$${R}$${P}$${salt.toString('base64')}$${key.toString('base64')}`;
}

/** Without a stored hash it does the same work and fails, so timing does not reveal unknown emails. */
export async function verifyPassword(password: string, stored: string | undefined): Promise<boolean> {
  const [, , , , salt, key] = stored?.split('$') ?? [];
  const actual = await derive(password, salt ? Buffer.from(salt, 'base64') : Buffer.alloc(16));
  return key !== undefined && timingSafeEqual(actual, Buffer.from(key, 'base64'));
}

export const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');
export const newToken = () => randomBytes(32).toString('base64url');

/** Ten characters (50 bits), without ones that are easily confused when read out. */
export function newResetCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return [...randomBytes(10)].map((b) => alphabet[b % 32]).join('');
}
