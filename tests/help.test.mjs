import test from "node:test";
import assert from "node:assert/strict";
import {HelpDesk} from "../lib/help.ts";

const teacher = {role:"admin",id:"teacher"};
const student = {role:"student",name:"A",id:"a"};
const other = {...student,id:"b"};
const snapshot = {language:"python3",script:"print(1)",output:"1",line:1};
function setup(){
  const desk = new HelpDesk();
  const {id} = desk.handle(student,{action:"request"},0);
  return (user,action,extra={},now=10)=>desk.handle(user,{id,action,...extra},now);
}
test("only the teacher can join and only the owner can publish or cancel",()=>{
  const run = setup();
  for (const action of ["queue","join","view","advise","leave","resolve"]) {
    assert.throws(()=>run(student,action));
  }
  for (const action of ["sync","cancel"]) assert.throws(()=>run(other,action));
  assert.throws(()=>run(student,"request"));
  run(student,"sync",snapshot);
  assert.equal(run(teacher,"join").snapshot,undefined);
  run(student,"sync",snapshot);
  assert.deepEqual(run(teacher,"view").snapshot,snapshot);
  assert.equal(run(teacher,"queue").tickets[0].snapshot,undefined);
  run(student,"cancel");
  assert.throws(()=>run(teacher,"view"));
});
test("a suggestion cannot overwrite work, and stale suggestions are rejected",()=>{
  const run = setup();
  run(teacher,"join"); run(student,"sync",snapshot);
  const hint={line:1,text:"Try two",original:snapshot.script,language:"python3",replacement:"print(2)"};
  run(teacher,"advise",hint);
  assert.deepEqual(run(student,"sync",snapshot).advice,hint);
  assert.equal(run(teacher,"view").snapshot.script,snapshot.script);
  run(student,"sync",{...snapshot,script:"pass"});
  assert.throws(()=>run(teacher,"advise",hint));
  run(teacher,"leave");
  assert.equal(run(teacher,"join").snapshot,undefined);
  run(teacher,"resolve");
  assert.equal(run(teacher,"queue").tickets.length,0);
});
test("lost connections expire and discard the snapshot",()=>{
  const run=setup();
  run(teacher,"join"); run(student,"sync",snapshot);
  assert.equal(run(student,"sync",snapshot,13000).joined,false);
  assert.equal(run(teacher,"join",{},14000).snapshot,undefined);
  assert.equal(run(teacher,"queue",{},34000).tickets.length,0);
});
