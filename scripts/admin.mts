import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { database } from "../lib/db";
import { hashPassword } from "../lib/password";

const silent = new Writable({ write(_chunk, _encoding, done) { done(); } });
const prompt = createInterface({ input: process.stdin, output: silent, terminal: true });
async function secret(label: string) {
  process.stdout.write(label);
  const value = await prompt.question("");
  process.stdout.write("\n");
  return value;
}

try {
  const password = await secret("New Admin password (hidden): ");
  if (password.length < 8 || password.length > 128) {
    throw new Error("Use a password between 8 and 128 characters long.");
  }
  if (password !== await secret("Confirm password: ")) throw new Error("Passwords differ.");
  const pool = database();
  try {
    await pool.query(
      `WITH changed AS (
         INSERT INTO users (name, role, password_hash) VALUES ('Admin', 'admin', $1)
         ON CONFLICT (role) WHERE role = 'admin'
         DO UPDATE SET password_hash = EXCLUDED.password_hash
         RETURNING id
       )
       DELETE FROM sessions WHERE user_id IN (SELECT id FROM changed)`,
      [await hashPassword(password)]);
    console.log("Admin can sign in. Previous Admin sessions have been revoked.");
  } finally {
    await pool.end();
  }
} finally {
  prompt.close();
}
