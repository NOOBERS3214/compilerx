import { createHash, randomBytes } from "node:crypto";
import type { Account } from "./accounts";
import { database } from "./db";
import { bodyOf, json, Problem } from "./http";
import { isLanguage } from "./languages";
import { checkPassword, hashPassword } from "./password";

const cookieName = "compilerx_session";
const lifetime = 12 * 60 * 60;
const digest = (value: string) => createHash("sha256").update(value).digest("hex");

function sessionKey(request: Request) {
  const cookie = request.headers.get("cookie")?.split(";")
    .map(item => item.trim()).find(item => item.startsWith(cookieName + "="));
  const token = cookie?.slice(cookieName.length + 1);
  return token && /^[a-f0-9]{64}$/.test(token) ? digest(token) : null;
}

function sessionResponse(request: Request, account: Account | null, token = "") {
  const response = json({ account });
  const secure = new URL(request.url).protocol === "https:" ||
    request.headers.get("x-forwarded-proto") === "https";
  const attrs = ["Path=/", "HttpOnly", "SameSite=Lax", "Max-Age=" + (token ? lifetime : 0)];
  if (secure) attrs.push("Secure");
  response.headers.set("Set-Cookie", cookieName + "=" + token + "; " + attrs.join("; "));
  return response;
}

export async function currentAccount(request: Request): Promise<Account | null> {
  const key = sessionKey(request);
  if (!key) return null;
  const result = await database().query<Account>(
    `SELECT u.id, u.name, u.role, u.language
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = $1 AND s.expires_at > now()`, [key]);
  return result.rows[0] ?? null;
}

export async function requireAccount(request: Request) {
  const account = await currentAccount(request);
  if (!account) throw new Problem(401, "Sign in to continue.");
  return account;
}

// Bound password work on this single-host installation, including unknown accounts.
const attempts = new Map<string, number>();
let resetAt = 0;
function limitAttempts(login: string) {
  if (Date.now() >= resetAt) {
    attempts.clear();
    resetAt = Date.now() + 60000;
  }
  const count = attempts.get(login) ?? 0;
  if (count >= 10 || attempts.size >= 300) {
    throw new Problem(429, "Too many attempts. Try again in a minute.");
  }
  attempts.set(login, count + 1);
}

export async function authenticate(request: Request, signup: boolean) {
  const data = await bodyOf(request, 4096);
  const identifier = signup ? data.email : data.login;
  const login = typeof identifier === "string" ? identifier.trim().toLowerCase() : "";
  const password = data.password;
  if (!login || login.length > 254 || login.includes("\0") ||
      typeof password !== "string" || !password || password.length > 128) {
    throw new Problem(400, "Enter your login and password.");
  }
  limitAttempts(login);
  const pool = database();
  let userQuery: string;
  let params: string[];

  if (signup) {
    const name = typeof data.name === "string" ? data.name.trim().replace(/\s+/g, " ") : "";
    if (!name || name.length > 100 || /[\x00-\x1f]/.test(name)) {
      throw new Problem(400, "Enter your full name.");
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(login)) {
      throw new Problem(400, "Enter a valid email address.");
    }
    if (password.length < 8) throw new Problem(400, "Use at least 8 characters for your password.");
    if (!isLanguage(data.language)) throw new Problem(400, "Choose a programming language.");
    userQuery = `INSERT INTO users (name, email, password_hash, language, last_login_at)
                 VALUES ($3, $4, $5, $6, now()) ON CONFLICT (email) DO NOTHING`;
    params = [name, login, await hashPassword(password), data.language];
  } else {
    const result = await pool.query<{ id: string; password_hash: string }>(
      `SELECT id, password_hash FROM users
        WHERE (role = 'student' AND email = $1) OR (role = 'admin' AND $1 = 'admin')`, [login]);
    const user = result.rows[0];
    const valid = await checkPassword(password, user?.password_hash);
    if (!user || !valid) throw new Problem(401, "Incorrect email, username or password.");
    userQuery = "UPDATE users SET last_login_at = now() WHERE id = $3 AND password_hash = $4";
    params = [user.id, user.password_hash];
  }

  const token = randomBytes(32).toString("hex");
  // Create the session and update the account atomically, even on concurrent signups.
  const result = await pool.query<Account>(
    `WITH account AS (${userQuery} RETURNING id, name, role, language),
          issued AS (
            INSERT INTO sessions (token_hash, user_id, expires_at)
            SELECT $1, id, now() + $2 * interval '1 second' FROM account RETURNING user_id
          )
     SELECT account.* FROM account JOIN issued ON issued.user_id = account.id`,
    [digest(token), lifetime, ...params]);
  if (!result.rows[0]) {
    if (signup) throw new Problem(409, "An account with this email already exists. Sign in instead.");
    throw new Problem(401, "Sign in again.");
  }
  const previous = sessionKey(request);
  await pool.query("DELETE FROM sessions WHERE expires_at <= now() OR token_hash = $1", [previous])
    .catch(() => console.error("Session cleanup failed."));
  return sessionResponse(request, result.rows[0], token);
}

export async function logout(request: Request) {
  const key = sessionKey(request);
  if (key) await database().query("DELETE FROM sessions WHERE token_hash = $1", [key]);
  return sessionResponse(request, null);
}
