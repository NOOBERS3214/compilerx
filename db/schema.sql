BEGIN;

CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 100),
  email text UNIQUE,
  password_hash text NOT NULL,
  role text NOT NULL DEFAULT 'student',
  language text,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_login_at timestamptz,
  CHECK (
    (role = 'admin' AND name = 'Admin' AND email IS NULL AND language IS NULL)
    OR
    (role = 'student' AND email IS NOT NULL AND email = lower(btrim(email))
     AND length(email) BETWEEN 3 AND 254 AND language IS NOT NULL
     AND language IN ('python3','nodejs','typescript','java','c','cpp17',
                      'csharp','pascal','go','rust','php','ruby'))
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS one_admin ON users (role) WHERE role = 'admin';

CREATE TABLE IF NOT EXISTS sessions (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);

CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions (expires_at);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions (user_id);

CREATE TABLE IF NOT EXISTS help_rooms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL,
  since bigint NOT NULL,
  expires bigint NOT NULL,
  viewing_until bigint NOT NULL DEFAULT 0,
  joined boolean NOT NULL DEFAULT false,
  snapshot jsonb
);
CREATE TABLE IF NOT EXISTS help_feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  advice jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS help_feedback_student ON help_feedback (student_id, created_at, id);

CREATE TABLE IF NOT EXISTS paste_alerts (
  student_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  language text NOT NULL,
  percent smallint NOT NULL CHECK (percent BETWEEN 80 AND 100),
  occurrences integer NOT NULL DEFAULT 1,
  received_at timestamptz NOT NULL DEFAULT now()
);

COMMIT;
