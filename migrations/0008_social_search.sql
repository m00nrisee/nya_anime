-- Поиск профилей без учёта регистра для любых алфавитов: SQLite lower() меняет только ASCII,
-- поэтому строку для поиска нормализует Worker (JS toLowerCase) при каждом сохранении профиля.
-- Для уже существующих строк заполняем ASCII-вариантом; при следующем сохранении профиля он обновится.
ALTER TABLE social_profiles ADD COLUMN search_name TEXT;
UPDATE social_profiles SET search_name = lower(handle) || char(10) || lower(display_name) WHERE search_name IS NULL;
