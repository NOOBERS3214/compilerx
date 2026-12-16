import test from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { Client } from "pg";
import { database } from "../lib/db.ts";
import { measurePaste, pastePercent } from "../lib/paste.ts";
import { GET, POST, DELETE } from "../app/api/paste-alerts/route.ts";

test("a single paste can fill a blank file or replace all or most of a selection", () => {
  const starter = "# Starter\nprint('Hello')\n";
  assert.deepEqual(measurePaste("", "", "print(1)"), {pasted:8,total:8});
  assert.deepEqual(measurePaste(starter,starter.trim(),"print(2)\r\n  "), {pasted:8,total:8});
  assert.deepEqual(measurePaste("1234567890old","old","1234567890" + "x".repeat(40)),
    {pasted:40,total:50});
  assert.equal(pastePercent(40,50),80);
  assert.equal(pastePercent(99,100),99);
  assert.equal(pastePercent(40,51),null);
  assert.equal(pastePercent(39,40),null);
  assert.equal(measurePaste("","","  \t\n"),null);
  assert.equal(measurePaste("","","foo"),null);
  assert.equal(measurePaste(starter,"",starter+"print(1)"),null);
  assert.equal(measurePaste(starter,starter,starter),null);
});

function call(handler, cookie, data) {
  return handler(new Request("https://classroom.example/api/paste-alerts", {
    method: handler === GET ? "GET" : handler === POST ? "POST" : "DELETE",
    headers: {cookie, "Content-Type":"application/json", "X-CompilerX":"1"},
    body: data && JSON.stringify(data),
  }));
}

test("paste alerts require authentication", async () => {
  for (const handler of [GET, POST, DELETE]) {
    assert.equal((await call(handler, "")).status,401);
  }
});

test("paste alerts are independent of help, scoped to the session and dismissible only by Admin", {
  skip: !process.env.TEST_DATABASE_URL && "Set TEST_DATABASE_URL for PostgreSQL integration",
}, async t => {
  const schema = "compilerx_paste_" + randomUUID().replaceAll("-", "");
  const url = new URL(process.env.TEST_DATABASE_URL);
  const client = new Client({connectionString:url.toString()});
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
  // Exercise the upgrade from the schema used before alerts shipped.
  await pool.query(ddl.split("CREATE TABLE IF NOT EXISTS paste_alerts")[0] + "COMMIT;");
  async function session(name) {
    const id = randomUUID();
    const token = randomBytes(32).toString("hex");
    if (name === "Admin") {
      await pool.query("INSERT INTO users (id,name,role,password_hash) VALUES ($1,'Admin','admin','test')",[id]);
    } else {
      await pool.query("INSERT INTO users (id,name,email,language,password_hash) VALUES ($1,$2,$3,'python3','test')",
        [id,name,name.toLowerCase()+"@example.org"]);
    }
    await pool.query("INSERT INTO sessions (token_hash,user_id,expires_at) VALUES ($1,$2,now()+interval '1 hour')",
      [createHash("sha256").update(token).digest("hex"),id]);
    return "compilerx_session="+token;
  }
  const student = await session("Ava"), other = await session("Kai"), admin = await session("Admin");
  const report = {language:"python3",pasted:40,total:50};
  const inbox = async () => {
    const response = await call(GET,admin);
    assert.equal(response.status,200);
    assert.match(response.headers.get("cache-control"),/no-store/);
    return (await response.json()).alerts;
  };
  assert.equal((await call(GET,student)).status,403);
  assert.equal((await call(POST,admin,report)).status,403);
  for (const change of [{language:"constructor"}, {pasted:51}, {total:51}, {total:"50"}, {pasted:41.5},
    {pasted:0,total:0}, {studentId:randomUUID()}, {script:"sensitive"}, {name:"Other"}]) {
    assert.equal((await call(POST,student,{...report,...change})).status,400);
  }
  assert.equal((await call(POST,student,{...report,script:"x".repeat(600)})).status,413);
  assert.deepEqual(await inbox(),[]);
  assert.equal((await call(POST,student,report)).status,200);
  const [first] = await inbox();
  assert.deepEqual(Object.keys(first).sort(),["id","language","name","occurrences","percent","receivedAt"]);
  assert.equal(first.name,"Ava");
  assert.equal(first.percent,80);
  assert.equal(first.occurrences,1);
  assert.equal((await call(DELETE,student,{id:first.id})).status,403);
  await call(POST,student,{language:"java",pasted:100,total:100});
  await call(POST,other,report);
  await call(DELETE,admin,{id:first.id}); // stale alert, preserve the newer one
  const messages = await inbox();
  assert.equal(messages.length,2);
  const latest = messages.find(item=>item.name === "Ava");
  assert.equal(latest.language,"java");
  assert.equal(latest.percent,100);
  assert.equal(latest.occurrences,2);
  assert.equal((await call(DELETE,admin,{id:"bad"})).status,400);
  assert.equal((await call(DELETE,admin,{id:latest.id})).status,200);
  assert.deepEqual((await inbox()).map(item=>item.name),["Kai"]);
  await pool.query("DELETE FROM users WHERE name='Kai'");
  assert.deepEqual(await inbox(),[]);
});
