-- ============================================================================
-- MALAMAL 365 — PostgreSQL 16 Relational Database Schema
-- Virtual-Coin Multi-Platform Entertainment Ecosystem (Non-Cash Credits Only)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TYPE admin_role_enum AS ENUM (
  'player',
  'moderator',
  'finance_admin',
  'tournament_admin',
  'super_admin'
);

CREATE TYPE user_status_enum AS ENUM ('active', 'suspended', 'banned');

CREATE TYPE coin_tx_type_enum AS ENUM (
  'welcome_bonus',
  'daily_reward',
  'game_entry',
  'game_win',
  'tournament_entry',
  'tournament_win',
  'admin_credit',
  'admin_debit',
  'refund'
);

CREATE TYPE coin_bucket_enum AS ENUM ('main', 'bonus', 'promo');

CREATE TYPE match_status_enum AS ENUM ('waiting', 'active', 'completed', 'cancelled');

CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  external_uid VARCHAR(128) NOT NULL UNIQUE,
  email VARCHAR(254) NOT NULL UNIQUE,
  display_name VARCHAR(64) NOT NULL,
  role admin_role_enum NOT NULL DEFAULT 'player',
  status user_status_enum NOT NULL DEFAULT 'active',
  rank_points INTEGER NOT NULL DEFAULT 100 CHECK (rank_points >= 0),
  wins INTEGER NOT NULL DEFAULT 0 CHECK (wins >= 0),
  games_played INTEGER NOT NULL DEFAULT 0 CHECK (games_played >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE admin_roles (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  role admin_role_enum NOT NULL CHECK (role <> 'player'),
  granted_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE virtual_wallets (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  coin_balance INTEGER NOT NULL DEFAULT 1000 CHECK (coin_balance >= 0),
  bonus_coins INTEGER NOT NULL DEFAULT 250 CHECK (bonus_coins >= 0),
  promo_coins INTEGER NOT NULL DEFAULT 100 CHECK (promo_coins >= 0),
  total_earned INTEGER NOT NULL DEFAULT 0 CHECK (total_earned >= 0),
  last_daily_reward_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE coin_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tx_type coin_tx_type_enum NOT NULL,
  bucket coin_bucket_enum NOT NULL DEFAULT 'main',
  amount INTEGER NOT NULL,
  balance_after INTEGER NOT NULL CHECK (balance_after >= 0),
  game_id VARCHAR(64) NOT NULL,
  reference_id VARCHAR(128) NOT NULL,
  note VARCHAR(240) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_coin_tx_user_created ON coin_transactions(user_id, created_at DESC);

CREATE TABLE game_configs (
  id VARCHAR(64) PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  category VARCHAR(40) NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  entry_fee INTEGER NOT NULL DEFAULT 50 CHECK (entry_fee >= 0),
  reward_multiplier NUMERIC(6,2) NOT NULL DEFAULT 1.80 CHECK (reward_multiplier >= 0),
  min_players INTEGER NOT NULL DEFAULT 1,
  max_players INTEGER NOT NULL DEFAULT 4,
  description VARCHAR(300) NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE game_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id VARCHAR(64) NOT NULL REFERENCES game_configs(id),
  mode VARCHAR(24) NOT NULL CHECK (mode IN ('multiplayer', 'practice', 'tournament')),
  room_code VARCHAR(16) NOT NULL,
  host_user_id UUID NOT NULL REFERENCES users(id),
  status match_status_enum NOT NULL DEFAULT 'waiting',
  winner_user_id UUID REFERENCES users(id),
  entry_fee INTEGER NOT NULL DEFAULT 0 CHECK (entry_fee >= 0),
  pot_coins INTEGER NOT NULL DEFAULT 0 CHECK (pot_coins >= 0),
  server_seed_hash VARCHAR(64),
  state_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE match_participants (
  session_id UUID NOT NULL REFERENCES game_sessions(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  seat SMALLINT NOT NULL,
  score INTEGER NOT NULL DEFAULT 0,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (session_id, user_id)
);

CREATE TABLE tournaments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title VARCHAR(120) NOT NULL,
  game_id VARCHAR(64) NOT NULL REFERENCES game_configs(id),
  entry_fee INTEGER NOT NULL CHECK (entry_fee >= 0),
  prize_pool INTEGER NOT NULL CHECK (prize_pool >= 0),
  max_participants INTEGER NOT NULL CHECK (max_participants >= 2),
  participant_count INTEGER NOT NULL DEFAULT 0,
  status VARCHAR(24) NOT NULL CHECK (status IN ('open', 'active', 'completed', 'cancelled')),
  starts_at TIMESTAMPTZ NOT NULL,
  winner_user_id UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE tournament_entries (
  tournament_id UUID NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (tournament_id, user_id)
);

CREATE TABLE fantasy_teams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  match_key VARCHAR(64) NOT NULL,
  player_ids JSONB NOT NULL,
  captain_id VARCHAR(32) NOT NULL,
  vice_captain_id VARCHAR(32) NOT NULL,
  total_points INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  target_uid VARCHAR(128) NOT NULL,
  title VARCHAR(100) NOT NULL,
  message VARCHAR(400) NOT NULL,
  category VARCHAR(24) NOT NULL CHECK (category IN ('system', 'reward', 'tournament', 'security')),
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE security_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_uid VARCHAR(128) NOT NULL,
  event_type VARCHAR(80) NOT NULL,
  severity VARCHAR(16) NOT NULL CHECK (severity IN ('info', 'warning', 'critical')),
  details VARCHAR(400) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_security_logs_created ON security_logs(created_at DESC);
