import type { Account } from "./accounts";
import { Problem, type Json } from "./http";
import { isLanguage, type Language } from "./languages";

export type Snapshot = { language: Language; script: string; output: string; line: number };
export type Advice = { text: string; line: number; replacement?: string; original: string; language: Language };
export type Ticket = { id: string; name: string; since: number; joined: boolean };
type Room = Ticket & {
  student: string; expires: number; viewingUntil: number;
  snapshot?: Snapshot; advice?: Advice;
};

function invalid(): never { throw new Problem(400, "Invalid assistance request."); }
function field(value: unknown, max: number) {
  if (typeof value !== "string" || value.length > max) invalid();
  return value;
}
function line(value: unknown) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1) invalid();
  return value;
}
function leave(room: Room) {
  room.joined = false;
  delete room.snapshot;
  delete room.advice;
}

// One classroom server. Only keep a live copy while both participants are present.
export class HelpDesk {
  private rooms = new Map<string, Room>();

  sweep(now = Date.now()) {
    for (const room of this.rooms.values()) {
      if (room.expires <= now) this.rooms.delete(room.id);
      else if (room.joined && room.viewingUntil <= now) leave(room);
    }
  }

  handle(user: Account, data: Json, now = Date.now()) {
    this.sweep(now);
    const {action, id} = data;
    if (action === "queue" && user.role === "admin") {
      return {tickets: Array.from(this.rooms.values(), ({id,name,since,joined}) => ({id,name,since,joined}))};
    }
    if (action === "request" && user.role === "student") {
      if ([...this.rooms.values()].some(r => r.student === user.id))
        throw new Problem(409, "You already requested help in another tab. Close it and wait 20 seconds.");
      const key = crypto.randomUUID();
      this.rooms.set(key, {id:key, student:user.id, name:user.name, since:now,
        joined:false, expires:now+20000, viewingUntil:0});
      return {id:key};
    }
    const room = this.rooms.get(field(id, 64));
    if (!room || (user.role === "student" && room.student !== user.id))
      throw new Problem(404, "Assistance session ended.");
    if (user.role === "student") {
      if (action === "cancel") {
        this.rooms.delete(room.id);
        return {};
      }
      if (action !== "sync") invalid();
      if (room.joined && data.language !== undefined) {
        if (!isLanguage(data.language)) invalid();
        room.snapshot = {language:data.language, script:field(data.script,100000),
          output:field(data.output,32000), line:line(data.line)};
      }
      room.expires = now + 20000;
      return {joined:room.joined, advice:room.advice};
    }
    if (user.role !== "admin") invalid();
    if (action === "join") {
      for (const other of this.rooms.values()) if (other !== room) leave(other);
      room.joined = true;
    }
    if (!room.joined) throw new Problem(409, "Rejoin the session to continue.");
    if (action === "resolve") {
      this.rooms.delete(room.id);
      return {};
    }
    if (action === "leave") {
      leave(room);
      return {};
    }
    if (action === "advise") {
      const current = room.snapshot;
      if (!current) invalid();
      const target = line(data.line);
      const original = current.script.split("\n")[target-1];
      if (original === undefined || original !== data.original || current.language !== data.language)
        throw new Problem(409,"The student edited this line. Select it again.");
      const text = field(data.text,500).trim();
      const replacement = data.replacement === undefined ? undefined : field(data.replacement,2000);
      if (!text && replacement === undefined) invalid();
      room.advice = {text,line:target,original,replacement,language:current.language};
    } else if (action !== "join" && action !== "view") invalid();
    room.viewingUntil = now + 12000;
    return {snapshot:room.snapshot};
  }
}
