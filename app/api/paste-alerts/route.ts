import { requireAccount } from "../../../lib/auth";
import { database } from "../../../lib/db";
import { bodyOf, endpoint, json, Problem } from "../../../lib/http";
import { isLanguage } from "../../../lib/languages";
import { pastePercent, type PasteAlert } from "../../../lib/paste";

// Existing classrooms may already have users, sessions and live assistance.
// Initialize independently so a migration failure cannot break those features.
let ready: Promise<unknown> | undefined;
async function alertsDatabase() {
  const pool = database();
  ready ??= pool.query(`
    DO $setup$
    BEGIN
      IF to_regclass('paste_alerts') IS NULL THEN
        PERFORM pg_advisory_xact_lock(130753, 3);
        CREATE TABLE IF NOT EXISTS paste_alerts (
          student_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
          id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
          language text NOT NULL,
          percent smallint NOT NULL CHECK (percent BETWEEN 80 AND 100),
          occurrences integer NOT NULL DEFAULT 1,
          received_at timestamptz NOT NULL DEFAULT now()
        );
      END IF;
    END
    $setup$;
  `).catch(error => {
    ready = undefined;
    throw error;
  });
  await ready;
  return pool;
}

async function teacher(request: Request) {
  const account = await requireAccount(request);
  if (account.role !== "admin") throw new Problem(403, "Teacher access required.");
}

export function GET(request: Request) {
  return endpoint(request, async () => {
    await teacher(request);
    const db = await alertsDatabase();
    const result = await db.query<PasteAlert>(
      `SELECT a.id, u.name, a.language, a.percent, a.occurrences, a.received_at AS "receivedAt"
         FROM paste_alerts a JOIN users u ON u.id = a.student_id
        WHERE u.role = 'student'
        ORDER BY a.received_at DESC, a.id LIMIT 100`);
    return json({alerts:result.rows});
  });
}

export function POST(request: Request) {
  return endpoint(request, async () => {
    const account = await requireAccount(request);
    if (account.role !== "student") throw new Problem(403, "Student access required.");
    const data = await bodyOf(request, 512);
    const percent = pastePercent(data.pasted, data.total);
    if (percent === null || !isLanguage(data.language) ||
        Object.keys(data).some(key=>!["language","pasted","total"].includes(key))) {
      throw new Problem(400, "Invalid paste report.");
    }
    const db = await alertsDatabase();
    // One pending alert per student. A new ID keeps a delayed dismissal of
    // an earlier paste from clearing newer activity on another instance.
    await db.query(
      `INSERT INTO paste_alerts (student_id, language, percent) VALUES ($1, $2, $3)
       ON CONFLICT (student_id) DO UPDATE
         SET id = EXCLUDED.id, language = EXCLUDED.language, percent = EXCLUDED.percent,
             occurrences = paste_alerts.occurrences + 1, received_at = now()`,
      [account.id, data.language, percent]);
    return json({ok:true});
  });
}

export function DELETE(request: Request) {
  return endpoint(request, async () => {
    await teacher(request);
    const {id} = await bodyOf(request, 128);
    if (typeof id !== "string" ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
      throw new Problem(400, "Invalid alert ID.");
    }
    const db = await alertsDatabase();
    await db.query("DELETE FROM paste_alerts WHERE id = $1", [id]);
    return json({ok:true});
  });
}
