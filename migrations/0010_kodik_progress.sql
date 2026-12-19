-- Separate provenance for the optional local Kodik preview; legacy history unchanged.
ALTER TABLE watch_log ADD COLUMN kodik_kind TEXT;
ALTER TABLE watch_log ADD COLUMN kodik_seconds REAL;
