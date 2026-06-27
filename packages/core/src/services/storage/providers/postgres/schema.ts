/**
 * PostgreSQL schema for hosted multi-tenant deployment.
 */
export const POSTGRES_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS tenant_sessions (
  id BIGSERIAL PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL DEFAULT 'default',
  workspace_id VARCHAR(128) NOT NULL DEFAULT 'default',
  name VARCHAR(255) NOT NULL,
  mode VARCHAR(64) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  message_count INT NOT NULL DEFAULT 0,
  UNIQUE (tenant_id, workspace_id, name)
);

-- Optional user-chosen display title (name stays the stable key). Idempotent for existing deployments.
ALTER TABLE tenant_sessions ADD COLUMN IF NOT EXISTS title VARCHAR(255);
ALTER TABLE tenant_sessions ADD COLUMN IF NOT EXISTS pinned BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE tenant_sessions ADD COLUMN IF NOT EXISTS archived BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE tenant_sessions ADD COLUMN IF NOT EXISTS branches_json TEXT;

CREATE TABLE IF NOT EXISTS tenant_messages (
  id BIGSERIAL PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL DEFAULT 'default',
  session_id BIGINT NOT NULL REFERENCES tenant_sessions(id) ON DELETE CASCADE,
  seq INT NOT NULL,
  type VARCHAR(64) NOT NULL,
  content_json TEXT NOT NULL,
  name VARCHAR(255),
  tool_calls_json TEXT,
  tool_call_id VARCHAR(255),
  additional_kwargs_json TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS tenant_schedules (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL DEFAULT 'default',
  workspace_id VARCHAR(128) NOT NULL DEFAULT 'default',
  name VARCHAR(255) NOT NULL,
  description TEXT,
  prompt TEXT NOT NULL,
  frequency VARCHAR(64) NOT NULL,
  cron VARCHAR(64) NOT NULL DEFAULT '',
  agent_mode VARCHAR(64) NOT NULL DEFAULT 'cowork',
  enabled BOOLEAN NOT NULL DEFAULT true,
  cowork_project_id VARCHAR(64),
  work_dir TEXT,
  permission_mode VARCHAR(16),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ,
  last_run_at TIMESTAMPTZ,
  last_run_status VARCHAR(64),
  last_run_summary TEXT,
  last_run_duration_ms INT
);

CREATE TABLE IF NOT EXISTS tenant_schedule_runs (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL DEFAULT 'default',
  schedule_id VARCHAR(64) NOT NULL REFERENCES tenant_schedules(id) ON DELETE CASCADE,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at TIMESTAMPTZ,
  status VARCHAR(64) NOT NULL,
  prompt TEXT NOT NULL,
  output TEXT,
  error TEXT,
  duration_ms INT,
  session_name VARCHAR(255)
);

CREATE TABLE IF NOT EXISTS tenant_cowork_projects (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL DEFAULT 'default',
  workspace_id VARCHAR(128) NOT NULL DEFAULT 'default',
  name VARCHAR(255) NOT NULL,
  description TEXT,
  instructions TEXT,
  work_dir TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS tenant_datahub_templates (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL DEFAULT 'default',
  workspace_id VARCHAR(128) NOT NULL DEFAULT 'default',
  name VARCHAR(255) NOT NULL,
  description TEXT,
  source_url TEXT NOT NULL,
  templates_json TEXT NOT NULL,
  schema_json TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS tenant_datahub_datasets (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL DEFAULT 'default',
  workspace_id VARCHAR(128) NOT NULL DEFAULT 'default',
  name VARCHAR(255) NOT NULL,
  description TEXT,
  template_id VARCHAR(64),
  source_url TEXT,
  schema_json TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS tenant_datahub_runs (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL DEFAULT 'default',
  dataset_id VARCHAR(64) NOT NULL REFERENCES tenant_datahub_datasets(id) ON DELETE CASCADE,
  template_id VARCHAR(64),
  status VARCHAR(64) NOT NULL,
  row_count INT NOT NULL DEFAULT 0,
  duration_ms INT,
  summary TEXT,
  error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS tenant_datahub_items (
  id VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL DEFAULT 'default',
  dataset_id VARCHAR(64) NOT NULL REFERENCES tenant_datahub_datasets(id) ON DELETE CASCADE,
  run_id VARCHAR(64) NOT NULL REFERENCES tenant_datahub_runs(id) ON DELETE CASCADE,
  data_json TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS tenant_checkpoints (
  id BIGSERIAL PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL DEFAULT 'default',
  workspace_id VARCHAR(128) NOT NULL DEFAULT 'default',
  thread_id VARCHAR(255) NOT NULL,
  checkpoint_id VARCHAR(255) NOT NULL,
  parent_id VARCHAR(255),
  checkpoint_json TEXT NOT NULL,
  metadata_json TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, workspace_id, thread_id, checkpoint_id)
);
`;
