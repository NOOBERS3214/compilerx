import { Pool } from "pg";
import { Problem } from "./http";

const shared = globalThis as typeof globalThis & { compilerxPool?: Pool };

export function database(): Pool {
  if (!process.env.DATABASE_URL) {
    throw new Problem(503, "The school database has not been configured.");
  }
  if (!shared.compilerxPool) {
    shared.compilerxPool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 8,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000,
      statement_timeout: 8000,
    });
    shared.compilerxPool.on("error", () => console.error("Database connection lost."));
  }
  return shared.compilerxPool;
}
