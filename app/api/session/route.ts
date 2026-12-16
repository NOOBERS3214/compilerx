import { authenticate, currentAccount, logout } from "../../../lib/auth";
import { endpoint, json } from "../../../lib/http";

export function GET(request: Request) {
  return endpoint(request, async () => json({ account: await currentAccount(request) }));
}

export function POST(request: Request) {
  return endpoint(request, () => authenticate(request, false));
}

export function DELETE(request: Request) {
  return endpoint(request, () => logout(request));
}
