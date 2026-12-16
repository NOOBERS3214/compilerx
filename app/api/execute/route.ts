import { requireAccount } from "../../../lib/auth";
import { submit } from "../../../lib/execution";
import { endpoint } from "../../../lib/http";

export const runtime = "nodejs";
export const maxDuration = 40;

export function POST(request: Request) {
  return endpoint(request, async () => {
    const account = await requireAccount(request);
    return submit(request, account.id);
  });
}
