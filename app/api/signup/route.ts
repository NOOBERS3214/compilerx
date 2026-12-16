import { authenticate } from "../../../lib/auth";
import { endpoint } from "../../../lib/http";

export function POST(request: Request) {
  return endpoint(request, () => authenticate(request, true));
}
