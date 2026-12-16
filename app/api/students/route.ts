import { requireAccount } from "../../../lib/auth";
import { database } from "../../../lib/db";
import { endpoint, json, Problem } from "../../../lib/http";

export function GET(request: Request) {
  return endpoint(request, async () => {
    const account = await requireAccount(request);
    if (account.role !== "admin") throw new Problem(403, "Teacher access required.");
    const students = await database().query(
      `SELECT id, name, email, language, created_at AS "createdAt", last_login_at AS "lastLoginAt"
         FROM users WHERE role = 'student' ORDER BY lower(name), email`);
    return json({ students: students.rows });
  });
}
