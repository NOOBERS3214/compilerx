# CompilerX

Open [CompilerX on Vercel](https://compilerx-three.vercel.app/). While the local
server is running, the numeric loopback homepage redirects there. Use
`http://localhost:3000` to keep working with the local classroom database and runner.

Run the Next.js app, PostgreSQL and Docker on the computer hosting the classroom.
Students only need a browser. Use Node.js 24, PostgreSQL 14 or newer and Docker
with Linux containers. On Windows, start Docker Desktop in Linux container mode.

1. Create a database named `compilerx` and run [db/schema.sql](db/schema.sql)
   in that database using pgAdmin or `psql -d compilerx -f db/schema.sql`.
2. Copy `.env.example` to `.env.local`. Set `DATABASE_URL` to your PostgreSQL
   connection string. URL-encode special characters in the database password.
3. Run `npm ci`. For a fresh database with no teacher account, run `npm run admin`
   and enter the teacher password at the hidden prompts. Running it again resets
   the Admin password and revokes the teacher's sessions.
4. Run `npm run runner:build` once and after changes to the sandbox. Run
   `npm run test:docker` to exercise all twelve languages against the image.
5. Run `npm run build` and `npm start`. Open <http://localhost:3000>. For
   development use `npm run dev`. Use HTTPS when serving to other devices.

Sign in as **Admin** to open the student table. Search by name, email or signup
language. The table refreshes every 30 seconds. **Open editor** switches to
the playground. The people icon returns to the roster.

Students select **Sign up**, enter a name, email and password, and choose a
starting language. They can change language in the editor. The roster shows their
signup preference. Drafts, preferences and history stay in browser storage under
each account ID. Older anonymous drafts stay in their original local storage keys.
Sessions expire after 12 hours.

## Execution

The default `EXECUTION_PROVIDER=docker` needs access to the local Docker CLI
and daemon. The server sends each submission and stdin to a disposable container.
It uses a read-only root, temporary workspace, no external network, one CPU,
512 MiB RAM, 64 processes, a 25-second deadline and a 128 KiB output limit.
Each server process allows four active containers and one per account.

A hosted Next.js instance cannot use the laptop's loopback address for Docker
or PostgreSQL. To use the existing remote execution integration, explicitly set
`EXECUTION_PROVIDER=jdoodle`, `JDOODLE_CLIENT_ID` and `JDOODLE_CLIENT_SECRET`
on the server and supply a database reachable by that server.

Run `npm test` for the request and runner tests. Set `TEST_DATABASE_URL` to a
PostgreSQL test database to include the account integration test. It creates and
removes a temporary schema.

## Live assistance

Students select **Ask teacher** in the editor. On the Admin roster, choose
**Join session** to see the current file, cursor line and output. Select a
line to send a hint or a proposed replacement. Only the student can apply it.
**Leave** returns the request to the queue. **Resolve** ends it. Students
can cancel or stop sharing at any time.

Assistance uses authenticated HTTP polling and shared PostgreSQL storage, so
multiple Vercel instances can share the same classroom. The first assistance
request automatically creates the two additional tables on existing databases
(using the configured database user's CREATE privileges). For fresh databases,
run db/schema.sql as usual. Teacher feedback is stored separately from live
rooms and appears in a bottom-right popup even after the teacher leaves or
resolves a request. Each message stays until the student dismisses it using X.
The student checks for new feedback approximately every two seconds; dismissing
removes that message from the database. Feedback is visible only to its recipient.
The queue refreshes every two seconds. Lost teacher and student connections
expire after 12 and 20 seconds respectively. Sharing covers the current editor
(up to 100,000 characters) and the first 32,000 characters of output. It
excludes the separate stdin field and other windows. Output may echo input.

## Paste alerts

The student editor discloses that pasting most or all of a file alerts the teacher.
An alert requires **one paste** covering the entire resulting file (at least 8
non-whitespace characters), or at least 80% of it (at least 40 pasted
non-whitespace characters). Unchanged files, typing, input data, opening a
draft and applying teacher suggestions do not trigger alerts. Pasting is allowed.

The report contains the language and two counts, never the pasted text. The
server identifies the student from their session. Admin sees the student's
name, latest percentage, file, time and repeat count in the roster, editor or
live assistance dialog. Alerts refresh about every three seconds, even without
an active help request. X clears the pending alert. PostgreSQL holds one
pending row per student until dismissed or the account is deleted. Existing
installations create `paste_alerts` on first use with CREATE privileges, or
you can rerun `db/schema.sql`.

Treat an alert as a prompt to ask about the work. A student might be pasting
their own code. Browser reports can be interrupted or bypassed and cannot
establish authorship.
