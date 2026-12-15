import { execute } from "../../../lib/jdoodle";

export const runtime = "nodejs";
export const maxDuration = 40;

export async function POST(request: Request) {
  return execute(request);
}
