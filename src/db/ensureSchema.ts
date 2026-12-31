import { isDatabaseConfigured, pool } from './index.js';

let schemaReadyPromise: Promise<void> | null = null;

/**
 * Non-destructive, idempotent schema initializer.
 * Guarantees that app updates NEVER drop tables or overwrite existing user data:
 * - First checks if all required tables and latest columns already exist (read-only).
 * - If anything is missing (e.g. fresh Postgres DB on Vercel or an additive app update),
 *   applies strictly additive CREATE TABLE IF NOT EXISTS / ALTER TABLE ADD COLUMN IF NOT EXISTS.
 */
const ADDITIVE_SCHEMA_STATEMENTS: string[] = [
  `CREATE TABLE IF NOT EXISTS users (
    id serial PRIMARY KEY,
    uid text NOT NULL UNIQUE,
    name text NOT NULL,
    email text NOT NULL,
    avatar_url text,
    created_at timestamp DEFAULT now() NOT NULL,
    updated_at timestamp DEFAULT now() NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS family_trees (
    id serial PRIMARY KEY,
    owner_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name text NOT NULL,
    description text DEFAULT '' NOT NULL,
    visibility text DEFAULT 'private' NOT NULL,
    share_token text UNIQUE,
    share_expires_at timestamp,
    archived_at timestamp,
    created_at timestamp DEFAULT now() NOT NULL,
    updated_at timestamp DEFAULT now() NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_family_trees_owner ON family_trees(owner_id)`,
  `CREATE TABLE IF NOT EXISTS family_tree_members (
    id serial PRIMARY KEY,
    family_tree_id integer NOT NULL REFERENCES family_trees(id) ON DELETE CASCADE,
    user_id integer REFERENCES users(id) ON DELETE SET NULL,
    invited_email text,
    role text DEFAULT 'viewer' NOT NULL,
    status text DEFAULT 'active' NOT NULL,
    invite_token text UNIQUE,
    created_at timestamp DEFAULT now() NOT NULL,
    joined_at timestamp
  )`,
  `CREATE INDEX IF NOT EXISTS idx_tree_members_tree ON family_tree_members(family_tree_id)`,
  `CREATE INDEX IF NOT EXISTS idx_tree_members_user ON family_tree_members(user_id)`,
  `CREATE TABLE IF NOT EXISTS family_members (
    id serial PRIMARY KEY,
    family_tree_id integer NOT NULL REFERENCES family_trees(id) ON DELETE CASCADE,
    full_name text NOT NULL,
    nickname text DEFAULT '' NOT NULL,
    gender text DEFAULT '' NOT NULL,
    birth_date text DEFAULT '' NOT NULL,
    birth_date_is_estimated boolean DEFAULT false NOT NULL,
    death_date text DEFAULT '' NOT NULL,
    death_date_is_estimated boolean DEFAULT false NOT NULL,
    is_living boolean DEFAULT true NOT NULL,
    birth_place text DEFAULT '' NOT NULL,
    residence text DEFAULT '' NOT NULL,
    occupation text DEFAULT '' NOT NULL,
    education text DEFAULT '' NOT NULL,
    biography text DEFAULT '' NOT NULL,
    profile_photo_url text DEFAULT '' NOT NULL,
    privacy_level text DEFAULT 'family' NOT NULL,
    data_status text DEFAULT 'confirmed' NOT NULL,
    branch_name text DEFAULT '' NOT NULL,
    notes text DEFAULT '' NOT NULL,
    created_by integer REFERENCES users(id) ON DELETE SET NULL,
    archived_at timestamp,
    created_at timestamp DEFAULT now() NOT NULL,
    updated_at timestamp DEFAULT now() NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_family_members_tree ON family_members(family_tree_id)`,
  `CREATE INDEX IF NOT EXISTS idx_family_members_name ON family_members(full_name)`,
  `CREATE TABLE IF NOT EXISTS family_relationships (
    id serial PRIMARY KEY,
    family_tree_id integer NOT NULL REFERENCES family_trees(id) ON DELETE CASCADE,
    from_member_id integer NOT NULL REFERENCES family_members(id) ON DELETE CASCADE,
    to_member_id integer NOT NULL REFERENCES family_members(id) ON DELETE CASCADE,
    relationship_type text NOT NULL,
    subtype text DEFAULT 'biological' NOT NULL,
    start_date text DEFAULT '' NOT NULL,
    end_date text DEFAULT '' NOT NULL,
    verification_source text DEFAULT '' NOT NULL,
    notes text DEFAULT '' NOT NULL,
    created_by integer REFERENCES users(id) ON DELETE SET NULL,
    created_at timestamp DEFAULT now() NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_rel_tree ON family_relationships(family_tree_id)`,
  `CREATE INDEX IF NOT EXISTS idx_rel_from ON family_relationships(from_member_id)`,
  `CREATE INDEX IF NOT EXISTS idx_rel_to ON family_relationships(to_member_id)`,
  `CREATE TABLE IF NOT EXISTS family_stories (
    id serial PRIMARY KEY,
    family_tree_id integer NOT NULL REFERENCES family_trees(id) ON DELETE CASCADE,
    member_id integer REFERENCES family_members(id) ON DELETE SET NULL,
    title text NOT NULL,
    content text DEFAULT '' NOT NULL,
    event_date text DEFAULT '' NOT NULL,
    media_url text DEFAULT '' NOT NULL,
    media_caption text DEFAULT '' NOT NULL,
    media_type text DEFAULT 'story' NOT NULL,
    privacy_level text DEFAULT 'family' NOT NULL,
    is_highlighted boolean DEFAULT false NOT NULL,
    created_by integer REFERENCES users(id) ON DELETE SET NULL,
    created_at timestamp DEFAULT now() NOT NULL
  )`,
  `ALTER TABLE family_stories ADD COLUMN IF NOT EXISTS is_highlighted boolean DEFAULT false NOT NULL`,
  `CREATE INDEX IF NOT EXISTS idx_stories_tree ON family_stories(family_tree_id)`,
  `CREATE TABLE IF NOT EXISTS arisan_groups (
    id serial PRIMARY KEY,
    family_tree_id integer REFERENCES family_trees(id) ON DELETE SET NULL,
    owner_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name text NOT NULL,
    description text DEFAULT '' NOT NULL,
    contribution_amount integer NOT NULL,
    currency text DEFAULT 'IDR' NOT NULL,
    frequency text DEFAULT 'monthly' NOT NULL,
    due_day integer DEFAULT 10 NOT NULL,
    penalty_enabled boolean DEFAULT false NOT NULL,
    penalty_amount integer DEFAULT 0 NOT NULL,
    draw_method text DEFAULT 'lottery' NOT NULL,
    rules text DEFAULT '' NOT NULL,
    status text DEFAULT 'active' NOT NULL,
    created_at timestamp DEFAULT now() NOT NULL,
    updated_at timestamp DEFAULT now() NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_arisan_owner ON arisan_groups(owner_id)`,
  `CREATE INDEX IF NOT EXISTS idx_arisan_tree ON arisan_groups(family_tree_id)`,
  `CREATE TABLE IF NOT EXISTS arisan_members (
    id serial PRIMARY KEY,
    group_id integer NOT NULL REFERENCES arisan_groups(id) ON DELETE CASCADE,
    family_member_id integer REFERENCES family_members(id) ON DELETE SET NULL,
    user_id integer REFERENCES users(id) ON DELETE SET NULL,
    display_name text NOT NULL,
    contact_note text DEFAULT '' NOT NULL,
    role text DEFAULT 'anggota' NOT NULL,
    sequence_number integer DEFAULT 1 NOT NULL,
    status text DEFAULT 'active' NOT NULL,
    joined_at timestamp DEFAULT now() NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_arisan_members_group ON arisan_members(group_id)`,
  `CREATE TABLE IF NOT EXISTS arisan_periods (
    id serial PRIMARY KEY,
    group_id integer NOT NULL REFERENCES arisan_groups(id) ON DELETE CASCADE,
    period_number integer NOT NULL,
    title text NOT NULL,
    due_date text NOT NULL,
    meeting_date text DEFAULT '' NOT NULL,
    contribution_amount integer NOT NULL,
    status text DEFAULT 'open' NOT NULL,
    winner_member_id integer REFERENCES arisan_members(id) ON DELETE SET NULL,
    payout_amount integer DEFAULT 0 NOT NULL,
    draw_method_used text DEFAULT '' NOT NULL,
    draw_executed_by text DEFAULT '' NOT NULL,
    draw_executed_at timestamp,
    draw_notes text DEFAULT '' NOT NULL,
    created_at timestamp DEFAULT now() NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_arisan_periods_group ON arisan_periods(group_id)`,
  `CREATE TABLE IF NOT EXISTS arisan_payments (
    id serial PRIMARY KEY,
    group_id integer NOT NULL REFERENCES arisan_groups(id) ON DELETE CASCADE,
    period_id integer NOT NULL REFERENCES arisan_periods(id) ON DELETE CASCADE,
    arisan_member_id integer NOT NULL REFERENCES arisan_members(id) ON DELETE CASCADE,
    amount integer NOT NULL,
    penalty_paid integer DEFAULT 0 NOT NULL,
    paid_at text NOT NULL,
    method text DEFAULT 'transfer' NOT NULL,
    status text DEFAULT 'paid' NOT NULL,
    is_overpayment boolean DEFAULT false NOT NULL,
    proof_url text DEFAULT '' NOT NULL,
    notes text DEFAULT '' NOT NULL,
    verified_by text DEFAULT '' NOT NULL,
    is_reversed boolean DEFAULT false NOT NULL,
    reversal_reason text DEFAULT '' NOT NULL,
    created_at timestamp DEFAULT now() NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_arisan_payments_group ON arisan_payments(group_id)`,
  `CREATE INDEX IF NOT EXISTS idx_arisan_payments_period ON arisan_payments(period_id)`,
  `CREATE TABLE IF NOT EXISTS arisan_cash_transactions (
    id serial PRIMARY KEY,
    group_id integer NOT NULL REFERENCES arisan_groups(id) ON DELETE CASCADE,
    type text NOT NULL,
    category text NOT NULL,
    amount integer NOT NULL,
    signed_delta integer NOT NULL,
    transaction_date text NOT NULL,
    description text DEFAULT '' NOT NULL,
    reference_payment_id integer REFERENCES arisan_payments(id) ON DELETE SET NULL,
    recorded_by text DEFAULT '' NOT NULL,
    created_at timestamp DEFAULT now() NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_arisan_cash_group ON arisan_cash_transactions(group_id)`,
  `CREATE TABLE IF NOT EXISTS audit_logs (
    id serial PRIMARY KEY,
    family_tree_id integer REFERENCES family_trees(id) ON DELETE CASCADE,
    arisan_group_id integer REFERENCES arisan_groups(id) ON DELETE CASCADE,
    actor_user_id integer REFERENCES users(id) ON DELETE SET NULL,
    actor_name text NOT NULL,
    action text NOT NULL,
    entity_type text NOT NULL,
    entity_id text DEFAULT '' NOT NULL,
    summary text NOT NULL,
    created_at timestamp DEFAULT now() NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_audit_tree ON audit_logs(family_tree_id)`,
  `CREATE INDEX IF NOT EXISTS idx_audit_arisan ON audit_logs(arisan_group_id)`,
];

async function runSchemaCheckAndAdditiveInit(): Promise<void> {
  if (!isDatabaseConfigured()) {
    return;
  }

  // Fast read-only check: if all 12 tables and the latest additive column exist, skip DDL.
  const checkRes = await pool.query<{ table_count: number; has_highlight: boolean }>(`
    SELECT
      (SELECT COUNT(*)::int FROM information_schema.tables
       WHERE table_schema = 'public'
         AND table_name IN (
           'users', 'family_trees', 'family_tree_members', 'family_members',
           'family_relationships', 'family_stories', 'arisan_groups',
           'arisan_members', 'arisan_periods', 'arisan_payments',
           'arisan_cash_transactions', 'audit_logs'
         )) AS table_count,
      EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'family_stories'
          AND column_name = 'is_highlighted'
      ) AS has_highlight
  `);

  const row = checkRes.rows[0];
  if (row && row.table_count === 12 && row.has_highlight) {
    return;
  }

  for (const stmt of ADDITIVE_SCHEMA_STATEMENTS) {
    await pool.query(stmt);
  }
}

export function ensureSchemaReady(): Promise<void> {
  if (!schemaReadyPromise) {
    schemaReadyPromise = runSchemaCheckAndAdditiveInit().catch((err) => {
      // Reset promise so a transient cold-start error retries on next request
      schemaReadyPromise = null;
      console.error('[DB] Non-destructive schema check error:', err);
      throw err;
    });
  }
  return schemaReadyPromise;
}
