-- Shared pause ownership and one resume request per pause.
ALTER TABLE watch_rooms ADD COLUMN pause_owner_id INTEGER REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE watch_rooms ADD COLUMN resume_request_by INTEGER REFERENCES users(id) ON DELETE SET NULL;
