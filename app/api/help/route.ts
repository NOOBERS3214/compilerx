import { requireAccount } from "../../../lib/auth";
import { HelpDesk } from "../../../lib/help";
import { bodyOf, endpoint, json } from "../../../lib/http";

const shared = globalThis as typeof globalThis & { compilerxHelp?: HelpDesk };
if (!shared.compilerxHelp) {
  const desk = shared.compilerxHelp = new HelpDesk();
  setInterval(() => desk.sweep(), 5000).unref();
}
const help = shared.compilerxHelp;

export function POST(request: Request) {
  return endpoint(request, async () => {
    const user = await requireAccount(request);
    const data = await bodyOf(request, 850000);
    return json(help.handle(user, data));
  });
}
