import type { Account } from "./accounts";
import type { Pool, PoolClient } from "pg";
import { database } from "./db";
import { Problem, type Json } from "./http";
import { isLanguage, type Language } from "./languages";

export type Snapshot = { language: Language; script: string; output: string; line: number };
export type Advice = { text: string; line: number; replacement?: string; original: string; language: Language };
export type Feedback = Advice & { id: string };
export type Ticket = { id: string; name: string; since: number; joined: boolean };
type Room = { id: string; student_id: string; joined: boolean; snapshot: Snapshot | null };

function invalid(): never { throw new Problem(400, "Invalid assistance request."); }
function field(value: unknown, max: number) {
  if (typeof value !== "string" || value.length > max || value.includes("\0")) invalid();
  return value;
}
function line(value: unknown) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1) invalid();
  return value;
}
function uuid(value: unknown) {
  if (typeof value !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) invalid();
  return value;
}

// Upgrade existing installations without requiring a separate manual migration.
// The same additive schema is included in db/schema.sql for fresh installations.
const setupSql = `
CREATE TABLE IF NOT EXISTS help_rooms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL,
  since bigint NOT NULL,
  expires bigint NOT NULL,
  viewing_until bigint NOT NULL DEFAULT 0,
  joined boolean NOT NULL DEFAULT false,
  snapshot jsonb
);
CREATE TABLE IF NOT EXISTS help_feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  advice jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS help_feedback_student ON help_feedback (student_id, created_at, id);
`;
const initialized = new WeakMap<Pool, Promise<void>>();
function initialize(pool: Pool): Promise<void> {
  const existing = initialized.get(pool);
  if (existing) return existing;
  const pending = (async () => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock(130753, 1)");
      const {rows} = await client.query("SELECT to_regclass('help_rooms') AS rooms, to_regclass('help_feedback') AS feedback");
      if (!rows[0].rooms || !rows[0].feedback) await client.query(setupSql);
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    } finally { client.release(); }
  })();
  initialized.set(pool, pending);
  void pending.catch(() => initialized.delete(pool));
  return pending;
}

async function sweep(client: PoolClient, now: number) {
  await client.query("DELETE FROM help_rooms WHERE expires <= $1", [now]);
  await client.query("UPDATE help_rooms SET joined=false, snapshot=NULL, viewing_until=0 WHERE joined AND viewing_until <= $1", [now]);
}

// The database is the shared source of truth across Vercel instances. A short
// transaction serializes room lifecycle changes, including joining and resolving.
export class HelpDesk {
  constructor(private pool?: Pool) {}

  async handle(user: Account, data: Json, testNow?: number) {
    const pool = this.pool ?? database();
    await initialize(pool);
    const {action, id} = data;
    // Feedback is independent of a room. Only its recipient can see or dismiss it.
    if (action === "feedback" && user.role === "student") {
      return {feedback: (await pool.query<{id:string; advice:Advice}>(
        "SELECT id, advice FROM help_feedback WHERE student_id=$1 ORDER BY created_at,id LIMIT 20", [user.id]
      )).rows.map(({id,advice}) => ({...advice,id}))};
    }
    if (action === "dismiss" && user.role === "student") {
      await pool.query("DELETE FROM help_feedback WHERE id=$1 AND student_id=$2", [uuid(id),user.id]);
      return {};
    }
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock(130753, 2)");
      const now = testNow ?? Date.now();
      await sweep(client, now);
      const result = await this.roomAction(client, user, data, now);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    } finally { client.release(); }
  }

  private async roomAction(client: PoolClient, user: Account, data: Json, now: number) {
    const {action,id} = data;
    if (action === "queue" && user.role === "admin") {
      const {rows} = await client.query<{id:string;name:string;since:string;joined:boolean}>(
        "SELECT id,name,since,joined FROM help_rooms ORDER BY since,id");
      return {tickets: rows.map(ticket => ({...ticket,since:Number(ticket.since)}))};
    }
    if (action === "request" && user.role === "student") {
      const {rows} = await client.query<{id:string}>(
        "INSERT INTO help_rooms (student_id,name,since,expires) VALUES ($1,$2,$3,$4) ON CONFLICT (student_id) DO NOTHING RETURNING id",
        [user.id,user.name,now,now+20000]);
      if (!rows[0]) throw new Problem(409, "You already requested help in another tab. Close it and wait 20 seconds.");
      return {id:rows[0].id};
    }
    const {rows} = await client.query<Room>("SELECT id,student_id,joined,snapshot FROM help_rooms WHERE id=$1", [uuid(id)]);
    const room = rows[0];
    if (!room || (user.role === "student" && room.student_id !== user.id))
      throw new Problem(404, "Assistance session ended.");
    if (user.role === "student") {
      if (action === "cancel") {
        await client.query("DELETE FROM help_rooms WHERE id=$1", [room.id]);
        return {};
      }
      if (action !== "sync") invalid();
      let snapshot = room.snapshot;
      if (room.joined && data.language !== undefined) {
        if (!isLanguage(data.language)) invalid();
        snapshot = {language:data.language,script:field(data.script,100000),
          output:field(data.output,32000),line:line(data.line)};
      }
      await client.query("UPDATE help_rooms SET expires=$2,snapshot=$3 WHERE id=$1",
        [room.id,now+20000,room.joined ? snapshot : null]);
      return {joined:room.joined};
    }
    if (user.role !== "admin") invalid();
    if (action === "join") {
      await client.query("UPDATE help_rooms SET joined=false,snapshot=NULL,viewing_until=0 WHERE joined AND id<>$1", [room.id]);
      await client.query("UPDATE help_rooms SET joined=true,viewing_until=$2 WHERE id=$1", [room.id,now+12000]);
      return {snapshot:room.snapshot ?? undefined};
    }
    if (!room.joined) throw new Problem(409, "Rejoin the session to continue.");
    if (action === "resolve") {
      await client.query("DELETE FROM help_rooms WHERE id=$1", [room.id]);
      return {};
    }
    if (action === "leave") {
      await client.query("UPDATE help_rooms SET joined=false,snapshot=NULL,viewing_until=0 WHERE id=$1", [room.id]);
      return {};
    }
    if (action === "advise") {
      const current = room.snapshot;
      if (!current) invalid();
      const target = line(data.line);
      const original = current.script.split("\n")[target-1];
      if (original === undefined || original !== data.original || current.language !== data.language)
        throw new Problem(409, "The student edited this line. Select it again.");
      const text = field(data.text,500).trim();
      const replacement = data.replacement === undefined ? undefined : field(data.replacement,2000);
      if (!text && replacement === undefined) invalid();
      const advice: Advice = {text,line:target,original,replacement,language:current.language};
      await client.query("INSERT INTO help_feedback (student_id,advice) VALUES ($1,$2)", [room.student_id,advice]);
    } else if (action !== "view") invalid();
    await client.query("UPDATE help_rooms SET viewing_until=$2 WHERE id=$1", [room.id,now+12000]);
    return {snapshot:room.snapshot ?? undefined};
  }
}
