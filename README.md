# CompilerX

Private, single-file code editor backed by the [JDoodle REST API](https://www.jdoodle.com/docs/api/rest). The browser uses Ace for editing. The server sends code to JDoodle for execution.

## Using the site

1. Sign in with the account that owns this site. A preconfigured connection appears automatically. If disconnected, select **Connect JDoodle** and enter the Client ID and Client Secret from your [Compiler API account](https://www.jdoodle.com/subscribe-api).
2. Select a language and edit the example. Put standard input in the Input panel before running the program.
3. Select **Run code** or press Ctrl+Enter (Command+Enter on Mac). Use the braces button in Output to view the JSON result.

The default Python program prints ten Fibonacci numbers. Enter `7` to get `[0, 1, 1, 2, 3, 5, 8]`. Programs receive all standard input in one request. The terminal does not accept live input during execution.

The browser saves editor drafts, preferences, and up to 20 recent runs locally. Avoid putting secrets into code or program input. The current JDoodle connection can be removed from the top bar.

## Server contract

These routes use the signed-in user's identity supplied by the private site host. Write requests use JSON and the `X-CompilerX: 1` header.

| Route | Purpose |
| --- | --- |
| `GET /api/connection` | Check whether the current user has saved credentials. |
| `POST /api/connection` | Check `clientId` and `clientSecret` using JDoodle's credit usage endpoint before storing them. |
| `DELETE /api/connection` | Remove the current user's connection. |
| `POST /api/execute` | Send `language`, `script`, and optional `stdin` to JDoodle. The server supplies the credentials and pinned version. |

The application limits code to 128 KiB and standard input to 64 KiB. It returns output, status, CPU time, memory, and diagnostics when available. A response with status 200 can still contain compiler diagnostics. The server stops waiting after 30 seconds. Cancelling in the browser cannot guarantee cancellation on JDoodle.

## Deployment and tests

- The worker needs a D1 binding named `DB` with the migration in `drizzle/`, a trusted authenticated user ID from the site host, and a secret named `CONNECTION_KEY`. Supply a randomly generated 32-byte value encoded as 64 hexadecimal characters. The key stays outside source control. Rotating it requires reconnecting existing credentials.
- Stored credentials use AES-GCM with a random IV and the signed-in user ID as authenticated data. Preconfigured connections use an HMAC of the intended account email until the first authenticated request. At that point the server re-encrypts the record for the stable user ID and removes the pending association in one database update. Keep the host's private access boundary in place. A self-hosted port must strip untrusted identity headers and implement authentication.
- Run `npm ci` with Node.js 22.13 or later. Run `npm test` for isolated request, credential, and error handling tests against an in-memory SQLite database and simulated upstream responses. No JDoodle credentials or credits are needed for these tests.
- Run `npm run build` for the deployment bundle. The hosted build applies migrations before publishing. For local testing, build once, configure a separate development secret and apply the migration to the local database before running `npm run dev`.

```sh
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0000_soft_zzzax.sql
```


## Public access

The editor and execution endpoint require no sign-in. Runs use the configured JDoodle account and consume its API credits. Connection changes are disabled in the public interface.
