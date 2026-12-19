-- Особый значок создателя Nya. Выдаётся только этой миграцией (API его не меняет и не выдаёт).
ALTER TABLE social_profiles ADD COLUMN badge TEXT;
UPDATE social_profiles SET badge = 'owner'
  WHERE handle = 'm00nrisee' COLLATE NOCASE
    AND user_id IN (SELECT id FROM users WHERE role = 'admin');
