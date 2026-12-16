import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { Client, Pool } from "pg";
import { HelpDesk } from "../lib/help.ts";

test("shared assistance across server instances, persistent feedback, role isolation and expiry", {
  skip: !process.env.TEST_DATABASE_URL && "Set TEST_DATABASE_URL for PostgreSQL integration",
}, async t => {
  const schema = "compilerx_help_" + randomUUID().replaceAll("-", "");
  const url = new URL(process.env.TEST_DATABASE_URL);
  const client = new Client({connectionString:url.toString()});
  await client.connect();
  await client.query("CREATE SCHEMA " + schema);
  url.searchParams.set("options", "-c search_path=" + schema);
  const first = new Pool({connectionString:url.toString()});
  const second = new Pool({connectionString:url.toString()});
  t.after(async ()=>{
    await Promise.all([first.end(),second.end()]);
    await client.query("DROP SCHEMA " + schema + " CASCADE");
    await client.end();
  });
  const ddl = await readFile(new URL("../db/schema.sql",import.meta.url),"utf8");
  // Simulate an existing production DB without the new tables.
  await first.query(ddl.split("CREATE TABLE IF NOT EXISTS help_rooms")[0]+"COMMIT;");
  const teacher = {id:randomUUID(),name:"Admin",role:"admin",language:null};
  const student = {id:randomUUID(),name:"A",role:"student",language:"python3"};
  const other = {...student,id:randomUUID(),name:"B"};
  await first.query("INSERT INTO users(id,name,role,password_hash) VALUES ($1,'Admin','admin','test')",[teacher.id]);
  for(const user of [student,other]) await first.query(
    "INSERT INTO users(id,name,email,password_hash,language) VALUES ($1,$2,$3,'test','python3')",
    [user.id,user.name,user.name.toLowerCase()+"@example.org"]);
  const a = new HelpDesk(first), b = new HelpDesk(second);
  const {id} = await a.handle(student,{action:"request"},0);
  const run=(desk,user,action,extra={},now=10)=>desk.handle(user,{id,action,...extra},now);
  const snapshot={language:"python3",script:"print(1)",output:"1",line:1};
  for(const action of ["queue","join","view","advise","leave","resolve"])
    await assert.rejects(run(a,student,action));
  for(const action of ["sync","cancel"]) await assert.rejects(run(b,other,action));
  await assert.rejects(run(b,student,"request"));
  assert.equal((await run(b,teacher,"queue")).tickets[0].id,id);
  await run(a,student,"sync",snapshot);
  assert.equal((await run(b,teacher,"join")).snapshot,undefined);
  await run(a,student,"sync",snapshot);
  assert.deepEqual((await run(b,teacher,"view")).snapshot,snapshot);
  const hint={line:1,text:"Try two",original:snapshot.script,language:"python3",replacement:"print(2)"};
  await run(b,teacher,"advise",hint);
  await run(b,teacher,"advise",{...hint,text:"Another hint"});
  await run(a,student,"sync",{...snapshot,script:"pass"});
  await assert.rejects(run(b,teacher,"advise",hint));
  await run(b,teacher,"leave");
  assert.equal((await run(b,teacher,"join")).snapshot,undefined);
  await run(b,teacher,"resolve");
  assert.equal((await run(b,teacher,"queue")).tickets.length,0);
  const {feedback} = await a.handle(student,{action:"feedback"});
  assert.equal(feedback.length,2);
  assert.deepEqual(new Set(feedback.map(f=>f.text)),new Set(["Try two","Another hint"]));
  assert.deepEqual((await b.handle(other,{action:"feedback"})).feedback,[]);
  await b.handle(other,{action:"dismiss",id:feedback[0].id});
  assert.equal((await a.handle(student,{action:"feedback"})).feedback.length,2);
  await a.handle(student,{action:"dismiss",id:feedback[0].id});
  assert.deepEqual((await b.handle(student,{action:"feedback"})).feedback,[feedback[1]]);
  const {id: next}=await a.handle(student,{action:"request"},100);
  await b.handle(teacher,{action:"join",id:next},110);
  await a.handle(student,{action:"sync",id:next,...snapshot},120);
  assert.equal((await a.handle(student,{action:"sync",id:next,...snapshot},13000)).joined,false);
  assert.equal((await b.handle(teacher,{action:"join",id:next},14000)).snapshot,undefined);
  assert.equal((await b.handle(teacher,{action:"queue"},34000)).tickets.length,0);
  assert.equal((await a.handle(student,{action:"feedback"})).feedback.length,1);
});
