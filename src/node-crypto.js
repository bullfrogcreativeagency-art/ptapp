import { scrypt, randomBytes, randomInt, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify(scrypt);
const OPTS = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789'; // no look-alikes

const hash = async (pw) => {
  const salt = randomBytes(16);
  return `${salt.toString('base64')}.${(await derive(pw, salt, 32, OPTS)).toString('base64')}`;
};
let decoy; // made on first use, because Workers allow no random numbers while loading

export const nodeCrypto = {
  hash,
  // An unknown email still does the same work, so response time does not reveal who has a login.
  async verify(pw, stored) {
    const [salt, key] = (stored ?? (decoy ??= await hash(randomBytes(16).toString('hex')))).split('.').map((s) => Buffer.from(s, 'base64'));
    return timingSafeEqual(await derive(pw, salt, 32, OPTS), key) && !!stored;
  },
  token: () => randomBytes(32).toString('base64url'),
  digest: async (t) => createHash('sha256').update(t).digest('hex'),
  password: () => Array.from({ length: 12 }, (_, i) => (i && i % 4 === 0 ? '-' : '') + LETTERS[randomInt(LETTERS.length)]).join(''),
  id: () => randomBytes(8).toString('hex'),
};
