-- StreamNova shared backend: initial D1 schema
-- Apply with: npx wrangler d1 migrations apply streamnova-db --remote

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS channels (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'TV',
  logo_url TEXT NOT NULL DEFAULT '',
  country_code TEXT NOT NULL DEFAULT 'UG',
  is_published INTEGER NOT NULL DEFAULT 0 CHECK (is_published IN (0, 1)),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_channels_published_order
  ON channels(is_published, sort_order, name);

CREATE TABLE IF NOT EXISTS competitions (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  sport TEXT NOT NULL DEFAULT 'Football',
  country_code TEXT NOT NULL DEFAULT '',
  logo_url TEXT NOT NULL DEFAULT '',
  data_provider TEXT NOT NULL DEFAULT '',
  provider_competition_id TEXT NOT NULL DEFAULT '',
  is_published INTEGER NOT NULL DEFAULT 1 CHECK (is_published IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS fixtures (
  id TEXT PRIMARY KEY,
  competition_id TEXT REFERENCES competitions(id) ON DELETE SET NULL,
  provider TEXT NOT NULL,
  provider_event_id TEXT NOT NULL,
  home_team TEXT NOT NULL,
  away_team TEXT NOT NULL,
  home_badge_url TEXT NOT NULL DEFAULT '',
  away_badge_url TEXT NOT NULL DEFAULT '',
  starts_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'scheduled',
  home_score INTEGER,
  away_score INTEGER,
  venue TEXT NOT NULL DEFAULT '',
  is_published INTEGER NOT NULL DEFAULT 1 CHECK (is_published IN (0, 1)),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE(provider, provider_event_id)
);

CREATE INDEX IF NOT EXISTS idx_fixtures_schedule
  ON fixtures(is_published, starts_at);

CREATE TABLE IF NOT EXISTS playback_sources (
  id TEXT PRIMARY KEY,
  channel_id TEXT REFERENCES channels(id) ON DELETE CASCADE,
  fixture_id TEXT REFERENCES fixtures(id) ON DELETE CASCADE,
  provider_key TEXT NOT NULL,
  provider_asset_id TEXT NOT NULL,
  territory_code TEXT NOT NULL DEFAULT 'UG',
  rights_valid_until TEXT,
  is_active INTEGER NOT NULL DEFAULT 0 CHECK (is_active IN (0, 1)),
  requires_entitlement INTEGER NOT NULL DEFAULT 1 CHECK (requires_entitlement IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CHECK ((channel_id IS NOT NULL AND fixture_id IS NULL) OR
         (channel_id IS NULL AND fixture_id IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS idx_playback_channel_active
  ON playback_sources(channel_id, is_active);
CREATE INDEX IF NOT EXISTS idx_playback_fixture_active
  ON playback_sources(fixture_id, is_active);

CREATE TABLE IF NOT EXISTS app_users (
  id TEXT PRIMARY KEY,
  auth_subject TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS favourites (
  user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  item_type TEXT NOT NULL CHECK (item_type IN ('channel', 'fixture', 'team')),
  item_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY(user_id, item_type, item_id)
);
