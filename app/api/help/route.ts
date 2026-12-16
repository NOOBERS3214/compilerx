import { requireAccount } from "../../../lib/auth";
import { HelpDesk } from "../../../lib/help";
import { bodyOf, endpoint, json } from "../../../lib/http";

const help = new HelpDesk();

export function POST(request: Request) {
  return endpoint(request, async () => {
    const user = await requireAccount(request);
    const data = await bodyOf(request, 850000);
    return json(await help.handle(user, data));
  });
}
