-- Обсуждение отдельной серии: у корневого комментария может быть номер серии (NULL — общее обсуждение тайтла).
-- Ответы наследуют серию корня. Миграция только добавляет столбец и индекс: существующие данные не меняются.
ALTER TABLE comments ADD COLUMN episode INTEGER;
CREATE INDEX comments_anime_episode ON comments(anime_id, episode, parent_id, id);
