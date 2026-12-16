import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID, createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { Client } from "pg";
import { POST as signup } from "../app/api/signup/route.ts";
import { GET as session, POST as login, DELETE as logout } from "../app/api/session/route.ts";
import { GET as students } from "../app/api/students/route.ts";
import { POST as execute } from "../app/api/execute/route.ts";
import { GET as connection } from "../app/api/connection/route.ts";
import { hashPassword, checkPassword } from "../lib/password.ts";
import { database } from "../lib/db.ts";
import { languages } from "../lib/languages.ts";

function request(method, data, cookie = "") {
  return new Request("https://classroom.example/api", {
    method,
    headers: { "Content-Type": "application/json", "X-CompilerX": "1", cookie },
    body: data ? JSON.stringify(data) : undefined,
  });
}

function sessionCookie(response) {
  const cookie = response.headers.get("set-cookie");
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Lax/);
  assert.match(cookie, /Secure/);
  return cookie.split(";")[0];
}

test("anonymous users cannot read the roster, inspect the runner or submit code", async () => {
  assert.equal((await students(request("GET"))).status, 401);
  assert.equal((await connection(request("GET"))).status, 401);
  assert.equal((await execute(request("POST", {}))).status, 401);
  assert.equal((await signup(new Request("https://classroom.example", {method:"POST"}))).status, 403);
});

test("password hashes are salted and malformed or unknown hashes fail closed", async () => {
  const password = randomUUID();
  const stored = await hashPassword(password);
  assert.notEqual(stored, await hashPassword(password));
  assert.ok(await checkPassword(password, stored));
  assert.equal(await checkPassword("wrong", stored), false);
  assert.equal(await checkPassword(password, "invalid"), false);
  assert.equal(await checkPassword(password, undefined), false);
});

test("PostgreSQL signup, role checks, roster, expiry and logout", {
  skip: process.env.TEST_DATABASE_URL ? false : "Set TEST_DATABASE_URL for the database integration test",
}, async t => {
  const schema = "compilerx_test_" + randomUUID().replaceAll("-", "");
  const url = new URL(process.env.TEST_DATABASE_URL);
  const client = new Client({connectionString: url.toString()});
  await client.connect();
  await client.query("CREATE SCHEMA " + schema);
  url.searchParams.set("options", "-c search_path=" + schema);
  process.env.DATABASE_URL = url.toString();
  const pool = database();
  t.after(async () => {
    await pool.end();
    await client.query("DROP SCHEMA " + schema + " CASCADE");
    await client.end();
  });
  const ddl = await readFile(new URL("../db/schema.sql", import.meta.url), "utf8");
  await pool.query(ddl);
  await pool.query(ddl);
  const password = randomUUID();
  const input = {name: "  Kay   Brown  ", email: "Kay@Example.org", password, language: "pascal", role: "admin"};
  for (const invalid of [{name:" "}, {email:"admin"}, {password:"short"}, {language:"constructor"}]) {
    assert.equal((await signup(request("POST", {...input, ...invalid}))).status, 400);
  }
  const responses = await Promise.all([input.email, input.email.toLowerCase()].map(email =>
    signup(request("POST", {...input, email}))));
  assert.deepEqual(responses.map(r => r.status).sort(), [200,409]);
  const registered = responses.find(r => r.ok);
  const cookie = sessionCookie(registered);
  const {account} = await registered.json();
  assert.equal(account.role, "student");
  assert.equal(account.language, "pascal");
  assert.equal(account.name, "Kay Brown");
  assert.equal((await students(request("GET", undefined, cookie))).status, 403);
  assert.equal((await execute(request("POST", {language:"unknown"}, cookie))).status, 400);
  const record = (await pool.query("SELECT password_hash, token_hash FROM users JOIN sessions ON users.id = sessions.user_id")).rows[0];
  assert.notEqual(record.password_hash, password);
  assert.equal(record.token_hash, createHash("sha256").update(cookie.split("=")[1]).digest("hex"));

  const adminPassword = randomUUID();
  await pool.query("INSERT INTO users (name,role,password_hash) VALUES ('Admin','admin',$1)", [await hashPassword(adminPassword)]);
  const denied = await login(request("POST", {login:"Admin", password}));
  assert.equal(denied.status, 401);
  const teacher = await login(request("POST", {login:"Admin", password:adminPassword}));
  const teacherCookie = sessionCookie(teacher);
  assert.equal((await teacher.json()).account.role, "admin");
  const roster = await students(request("GET", undefined, teacherCookie));
  assert.match(roster.headers.get("cache-control"), /no-store/);
  const data = await roster.json();
  assert.deepEqual(data.students.map(s => [s.name,s.email,s.language]), [["Kay Brown","kay@example.org","pascal"]]);
  assert.doesNotMatch(JSON.stringify(data), /password|token/i);

  await logout(request("DELETE", undefined, teacherCookie));
  assert.equal((await students(request("GET", undefined, teacherCookie))).status, 401);
  await pool.query("UPDATE sessions SET expires_at = now() - interval '1 minute'");
  assert.equal((await (await session(request("GET", undefined, cookie))).json()).account, null);
  const again = await login(request("POST", {login:"KAY@example.org", password}));
  assert.deepEqual((await again.json()).account, account);
  for (const language of Object.keys(languages)) {
    await pool.query("UPDATE users SET language = $1 WHERE id = $2", [language, account.id]);
  }
  await assert.rejects(pool.query("UPDATE users SET language = 'unknown' WHERE id = $1", [account.id]), {code:"23514"});
});
