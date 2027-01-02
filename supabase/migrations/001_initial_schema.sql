CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE TABLE IF NOT EXISTS projects (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  edit_style TEXT NOT NULL DEFAULT 'auto_pro',
  canvas_width INT NOT NULL DEFAULT 1080,
  canvas_height INT NOT NULL DEFAULT 1920,
  fps INT NOT NULL DEFAULT 60,
  latest_version INT NOT NULL DEFAULT 1,
  latest_mp4_url TEXT,
  latest_am_xml_url TEXT,
  latest_capcut_zip_url TEXT,
  latest_ae_jsx_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS media_assets (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  asset_key TEXT NOT NULL,
  asset_type TEXT NOT NULL,
  storage_url TEXT NOT NULL,
  filename TEXT NOT NULL,
  duration_ms INT,
  width INT,
  height INT,
  fps REAL,
  subject_bbox_json JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ir_versions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  version_number INT NOT NULL,
  parent_version_number INT,
  user_prompt TEXT,
  beats_json JSONB NOT NULL,
  blueprint_json JSONB NOT NULL,
  qa_score INT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(project_id, version_number)
);

CREATE TABLE IF NOT EXISTS render_jobs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  ir_version_number INT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued',
  time_budget_sec INT NOT NULL DEFAULT 1200,
  current_stage TEXT NOT NULL DEFAULT 'STAGE_1_ANALYZE',
  progress_pct INT NOT NULL DEFAULT 0,
  runner_type TEXT NOT NULL DEFAULT 'github_actions',
  error_message TEXT,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS job_checkpoints (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  job_id UUID NOT NULL REFERENCES render_jobs(id) ON DELETE CASCADE,
  stage TEXT NOT NULL,
  qa_pass_number INT NOT NULL DEFAULT 0,
  completed_stages JSONB NOT NULL DEFAULT '[]'::jsonb,
  artifact_urls JSONB NOT NULL DEFAULT '{}'::jsonb,
  budget_consumed_sec INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_jobs_project_status ON render_jobs(project_id, status);
CREATE INDEX IF NOT EXISTS idx_checkpoints_job_created ON job_checkpoints(job_id, created_at DESC);
