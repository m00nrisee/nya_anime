-- Playback interruptions have independent ownership from manual pauses.
ALTER TABLE watch_rooms ADD COLUMN wait_from INTEGER;
ALTER TABLE watch_room_members ADD COLUMN waiting_for INTEGER;
