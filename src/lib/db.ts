import "server-only";
import { databaseUrl, onVercel } from "./config";

/**
 * One tiny database interface for two engines:
 *  - Production: real Postgres (Neon, Supabase, Render...) via DATABASE_URL.
 *  - Local dev:  PGlite, a full Postgres compiled to WebAssembly, stored in ./.data.
 * Same SQL runs on both, so what works on your laptop works in production.
 */
type Rows<T> = { rows: T[] };
type Engine = {
  kind: "postgres" | "pglite";
  query<T>(text: string, params?: unknown[]): Promise<Rows<T>>;
};

declare global {
  var __overlapDb: Promise<Engine> | undefined;
}

const SCHEMA = /* sql */ `
create table if not exists people (
  id text primary key,
  first_name text not null,
  phone text not null unique,
  neighborhood text,
  interests jsonb not null default '[]',
  availability jsonb not null default '[]',
  formats jsonb not null default '[]',
  about text,
  status text not null default 'active',
  sms_consent_at timestamptz,
  consent_text text,
  source text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists events (
  id text primary key,
  title text not null,
  description text,
  tags jsonb not null default '[]',
  starts_at timestamptz not null,
  ends_at timestamptz,
  venue_name text,
  address text,
  neighborhood text,
  meet_point text,
  capacity int,
  newcomer_spots int,
  who_its_for text,
  cost text,
  host_name text not null,
  host_phone text,
  host_email text,
  status text not null default 'pending',
  source text,
  created_at timestamptz not null default now()
);

create table if not exists invites (
  id text primary key,
  event_id text not null references events(id) on delete cascade,
  person_id text not null references people(id) on delete cascade,
  token text not null unique,
  reason text not null,
  admin_note text,
  fit text,
  pair_hint text,
  pair_person_id text,
  status text not null default 'suggested',
  walk_in_together boolean not null default false,
  buddy_invite_id text,
  attendance text,
  feedback text,
  wants_again boolean,
  decline_reason text,
  sent_at timestamptz,
  responded_at timestamptz,
  reminder_sent_at timestamptz,
  followup_sent_at timestamptz,
  paired_at timestamptz,
  created_at timestamptz not null default now(),
  unique (event_id, person_id)
);

create table if not exists messages (
  id text primary key,
  person_id text references people(id) on delete set null,
  phone text not null,
  direction text not null,
  body text not null,
  kind text,
  invite_id text,
  provider_sid text,
  status text,
  error text,
  needs_reply boolean not null default false,
  ai_intent text,
  ai_summary text,
  ai_suggested_reply text,
  created_at timestamptz not null default now()
);

alter table people add column if not exists city text;
alter table events add column if not exists city text;
alter table events add column if not exists timezone text;

create index if not exists invites_person_idx on invites (person_id, status);
create index if not exists invites_event_idx on invites (event_id, status);
create index if not exists messages_person_idx on messages (person_id, created_at);
create index if not exists messages_reply_idx on messages (needs_reply) where needs_reply;
`;

async function createEngine(): Promise<Engine> {
  const url = databaseUrl();

  if (url) {
    const { Pool } = await import("pg");
    const local = /localhost|127\.0\.0\.1/.test(url);
    const pool = new Pool({
      connectionString: url,
      max: 3,
      ssl: local ? undefined : { rejectUnauthorized: false },
    });
    // Run the schema on one connection, under a lock, so two cold starts can't race.
    const client = await pool.connect();
    try {
      await client.query("select pg_advisory_lock(727001)");
      await client.query(SCHEMA);
    } finally {
      await client.query("select pg_advisory_unlock(727001)").catch(() => {});
      client.release();
    }
    return {
      kind: "postgres",
      query: async <T,>(text: string, params: unknown[] = []) =>
        (await pool.query(text, params)) as unknown as Rows<T>,
    };
  }

  if (onVercel) {
    throw new Error(
      "DATABASE_URL is not set. Add a Postgres database in Vercel (Storage → Create → Neon) and redeploy."
    );
  }

  const { PGlite } = await import("@electric-sql/pglite");
  const { mkdirSync } = await import("node:fs");
  const dir = process.env.PGLITE_DIR || ".data/pglite";
  mkdirSync(dir, { recursive: true });
  const lite = await PGlite.create(dir);
  await lite.exec(SCHEMA);
  return {
    kind: "pglite",
    query: async <T,>(text: string, params: unknown[] = []) =>
      (await lite.query<T>(text, params)) as Rows<T>,
  };
}

export function getDb(): Promise<Engine> {
  if (!globalThis.__overlapDb) {
    globalThis.__overlapDb = createEngine().catch((err) => {
      globalThis.__overlapDb = undefined;
      throw err;
    });
  }
  return globalThis.__overlapDb;
}

/** Run a query and get all rows. Always use $1, $2... placeholders for values. */
export async function sql<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
  const db = await getDb();
  return (await db.query<T>(text, params)).rows;
}

/** Run a query and get the first row, or null. */
export async function one<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T | null> {
  const rows = await sql<T>(text, params);
  return rows[0] ?? null;
}

export async function dbKind(): Promise<"postgres" | "pglite" | "error"> {
  try {
    return (await getDb()).kind;
  } catch {
    return "error";
  }
}
