import { connectionStatus } from "../../../lib/jdoodle";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function GET() {
  return connectionStatus();
}
