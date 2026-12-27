-- UPSC MCQ Repository Database Schema (PostgreSQL)
CREATE TABLE IF NOT EXISTS upsc_questions (
  id TEXT PRIMARY KEY,
  source_key TEXT NOT NULL,
  question TEXT NOT NULL,
  options JSONB NOT NULL,
  answer TEXT NOT NULL,
  answer_index INTEGER,
  answer_letter TEXT,
  explanation TEXT,
  subject_slug TEXT NOT NULL,
  subject_name TEXT NOT NULL,
  raw_subject TEXT,
  topic_slug TEXT NOT NULL,
  topic_name TEXT NOT NULL,
  raw_topic TEXT,
  section TEXT NOT NULL,
  is_pyq BOOLEAN NOT NULL DEFAULT FALSE,
  exam_year INTEGER,
  paper TEXT,
  date_slug TEXT,
  question_format TEXT NOT NULL,
  has_explanation BOOLEAN NOT NULL DEFAULT FALSE,
  has_image BOOLEAN NOT NULL DEFAULT FALSE,
  image_url TEXT,
  meta_tags JSONB NOT NULL DEFAULT '[]'::jsonb,
  source_url TEXT NOT NULL,
  canonical_url TEXT,
  page_title TEXT,
  page_description TEXT,
  lastmod TIMESTAMPTZ,
  file_path TEXT,
  question_index INTEGER,
  alternate_urls JSONB NOT NULL DEFAULT '[]'::jsonb,
  word_count INTEGER NOT NULL DEFAULT 0,
  crawled_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_upsc_q_subject ON upsc_questions (subject_slug);
CREATE INDEX IF NOT EXISTS idx_upsc_q_topic ON upsc_questions (topic_slug);
CREATE INDEX IF NOT EXISTS idx_upsc_q_year ON upsc_questions (exam_year);
CREATE INDEX IF NOT EXISTS idx_upsc_q_format ON upsc_questions (question_format);
CREATE INDEX IF NOT EXISTS idx_upsc_q_pyq ON upsc_questions (is_pyq);
CREATE INDEX IF NOT EXISTS idx_upsc_q_tags ON upsc_questions USING GIN (meta_tags);
