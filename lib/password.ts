import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

const prefix = "scrypt:32768:8:3";
const options = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };

function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, 32, options, (error, key) => {
      if (error) reject(error);
      else resolve(key);
    });
  });
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const key = await derive(password, salt);
  return [prefix, salt.toString("hex"), key.toString("hex")].join(":");
}

export async function checkPassword(password: string, stored?: string) {
  const match = /^scrypt:32768:8:3:([a-f0-9]{32}):([a-f0-9]{64})$/.exec(stored ?? "");
  // Do the same work when the login does not exist.
  const salt = match ? Buffer.from(match[1], "hex") : randomBytes(16);
  const key = await derive(password, salt);
  return !!match && timingSafeEqual(key, Buffer.from(match[2], "hex"));
}
