import { requireAccount } from "../../../lib/auth";
import { connectionStatus } from "../../../lib/execution";
import { endpoint } from "../../../lib/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function GET(request: Request) {
  return endpoint(request, async () => {
    await requireAccount(request);
    return connectionStatus();
  });
}
