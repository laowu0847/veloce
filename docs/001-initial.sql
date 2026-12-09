BEGIN;
CREATE TABLE employees (
  id uuid PRIMARY KEY, display_name text NOT NULL, identity_subject text UNIQUE NOT NULL,
  role text NOT NULL CHECK (role IN ('operator','supervisor','admin')), disabled_at timestamptz
);
CREATE TABLE accounts (
  id uuid PRIMARY KEY, platform text NOT NULL, external_id text NOT NULL,
  handle text NOT NULL, alias text NOT NULL DEFAULT '', mode text NOT NULL CHECK (mode IN ('api','web')),
  capabilities jsonb NOT NULL DEFAULT '{}', credential_envelope bytea,
  UNIQUE(platform,external_id)
);
CREATE TABLE account_grants (
  employee_id uuid REFERENCES employees ON DELETE CASCADE, account_id uuid REFERENCES accounts ON DELETE CASCADE,
  PRIMARY KEY(employee_id,account_id)
);
CREATE TABLE conversations (
  id uuid PRIMARY KEY, account_id uuid NOT NULL REFERENCES accounts, external_id text NOT NULL,
  participant_id text NOT NULL, display_name text NOT NULL, owner_id uuid REFERENCES employees,
  state text NOT NULL CHECK (state IN ('new','active','done')), version bigint NOT NULL DEFAULT 1,
  activity_at timestamptz NOT NULL, reply_until timestamptz,
  UNIQUE(account_id,external_id)
);
CREATE TABLE messages (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, conversation_id uuid NOT NULL REFERENCES conversations ON DELETE CASCADE,
  external_id text, message_version integer NOT NULL DEFAULT 1,
  direction text NOT NULL CHECK (direction IN ('in','out')), message_type text NOT NULL,
  body text, sender_id uuid REFERENCES employees, sent_at timestamptz NOT NULL, status text,
  UNIQUE(conversation_id,external_id)
);
CREATE INDEX messages_history ON messages(conversation_id,id DESC);
CREATE TABLE translations (
  message_id bigint REFERENCES messages ON DELETE CASCADE, message_version integer, target_language text,
  body text, state text NOT NULL CHECK (state IN ('pending','ready','failed')),
  PRIMARY KEY(message_id,message_version,target_language)
);
CREATE TABLE read_positions (
  employee_id uuid REFERENCES employees ON DELETE CASCADE, conversation_id uuid REFERENCES conversations ON DELETE CASCADE,
  last_message_id bigint NOT NULL,
  PRIMARY KEY(employee_id,conversation_id)
);
CREATE TABLE drafts (
  employee_id uuid REFERENCES employees ON DELETE CASCADE, conversation_id uuid REFERENCES conversations ON DELETE CASCADE,
  body text NOT NULL, updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(employee_id,conversation_id)
);
CREATE TABLE webhook_events (
  account_id uuid REFERENCES accounts ON DELETE CASCADE, external_id text, payload jsonb NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(), processed_at timestamptz, PRIMARY KEY(account_id,external_id)
);
CREATE TABLE send_jobs (
  id uuid PRIMARY KEY, conversation_id uuid NOT NULL REFERENCES conversations ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES employees, request_id uuid NOT NULL, conversation_version bigint NOT NULL,
  body text NOT NULL, state text NOT NULL CHECK (state IN ('pending','accepted','delivered','failed','unknown')),
  external_id text, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(conversation_id,sender_id,request_id)
);
CREATE TABLE audit_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, conversation_id uuid NOT NULL REFERENCES conversations ON DELETE CASCADE,
  actor_id uuid REFERENCES employees, action text NOT NULL, prior_owner_id uuid REFERENCES employees,
  new_owner_id uuid REFERENCES employees, recorded_at timestamptz NOT NULL DEFAULT now()
);
COMMIT;

