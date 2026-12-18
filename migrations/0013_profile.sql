-- PLATFORM-V4: своя аватарка, часовой пояс, видимость и вид списков в профиле.
-- Только новые таблицы и столбцы со значениями по умолчанию; существующие данные не меняются,
-- кроме переноса прежней настройки «Показывать мои списки» в новый столбец.

-- Часовой пояс пользователя (IANA). По умолчанию прежнее поведение — Ташкент.
ALTER TABLE users ADD COLUMN tz TEXT NOT NULL DEFAULT 'Asia/Tashkent';

-- Загруженная аватарка: уже уменьшенная в браузере картинка до 512×512, хранится в base64.
-- key меняется при каждой загрузке, поэтому картинку можно кэшировать навсегда.
CREATE TABLE avatars (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  key TEXT NOT NULL UNIQUE,
  mime TEXT NOT NULL CHECK (mime IN ('image/webp', 'image/jpeg', 'image/png')),
  data TEXT NOT NULL,
  size INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- Кто видит списки: все, только вошедшие, только взаимные подписки, никто.
ALTER TABLE social_profiles ADD COLUMN lists_audience TEXT NOT NULL DEFAULT 'all' CHECK (lists_audience IN ('all', 'auth', 'mutual', 'none'));
UPDATE social_profiles SET lists_audience = 'none' WHERE show_lists = 0;

-- Вид списков в профиле (JSON): скрытые статусы, сортировка, сетка или строки, блок «Любимое».
ALTER TABLE social_profiles ADD COLUMN list_prefs TEXT NOT NULL DEFAULT '{}';
