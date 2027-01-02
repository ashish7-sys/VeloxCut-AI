-- VeloxCut AI v2 Migration: Native 1080p60 MP4, Backblaze B2 Private S3, 48h Raw Cleanup & Agency QA Logs
-- Keeps 001_initial_schema.sql intact for backward compatibility.

ALTER TABLE projects
  ADD COLUMN IF NOT EXISTS aspect_ratio TEXT NOT NULL DEFAULT '9:16',
  ADD COLUMN IF NOT EXISTS combo_preset TEXT,
  ADD COLUMN IF NOT EXISTS lut_preset_id TEXT,
  ADD COLUMN IF NOT EXISTS final_mp4_s3_key TEXT,
  ADD COLUMN IF NOT EXISTS proxy_480p_s3_key TEXT,
  ADD COLUMN IF NOT EXISTS raw_cleanup_after TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS firebase_uid TEXT;

ALTER TABLE media_assets
  ADD COLUMN IF NOT EXISTS s3_key TEXT,
  ADD COLUMN IF NOT EXISTS size_bytes BIGINT,
  ADD COLUMN IF NOT EXISTS is_reference BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS agency_qa_passes (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  job_id UUID NOT NULL REFERENCES render_jobs(id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  pass_number INT NOT NULL,
  checkpoint TEXT NOT NULL CHECK (checkpoint IN ('pre_render', 'mid_render_proxy_480p', 'post_render_vision')),
  agent_role TEXT NOT NULL CHECK (agent_role IN ('leader_1_creative', 'leader_2_technical', 'reviewer_1_strict', 'reviewer_2_strict')),
  model_used TEXT,
  verdict TEXT NOT NULL CHECK (verdict IN ('plan', 'ticket', 'approved')),
  score INT CHECK (score BETWEEN 0 AND 100),
  summary TEXT NOT NULL,
  fix_tickets JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS b2_cleanup_audit (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  scanned_count INT NOT NULL DEFAULT 0,
  deleted_count INT NOT NULL DEFAULT 0,
  retention_hours INT NOT NULL DEFAULT 48,
  executed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_agency_qa_job ON agency_qa_passes(job_id, pass_number);
CREATE INDEX IF NOT EXISTS idx_projects_cleanup ON projects(raw_cleanup_after) WHERE raw_cleanup_after IS NOT NULL;
