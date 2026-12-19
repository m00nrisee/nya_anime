-- Удаляет тестовые сообщения, комментарии и обсуждения всех, кроме владельца (@m00nrisee, роль admin).
-- Аккаунты, списки аниме, коллекции и история НЕ трогаются. Сначала сделай резервную копию (см. README.md).
-- Если владелец не найден, условия «<> (владелец)» ложны и ничего не удаляется.

-- Общий чат
DELETE FROM chat_messages WHERE user_id <> (SELECT u.id FROM users u JOIN social_profiles p ON p.user_id = u.id WHERE u.role = 'admin' AND p.handle = 'm00nrisee' COLLATE NOCASE);
UPDATE chat_messages SET reply_id = NULL WHERE reply_id IS NOT NULL AND reply_id NOT IN (SELECT id FROM chat_messages);

-- Жалобы и очередь модерации тестового периода
DELETE FROM comment_reports WHERE (SELECT u.id FROM users u JOIN social_profiles p ON p.user_id = u.id WHERE u.role = 'admin' AND p.handle = 'm00nrisee' COLLATE NOCASE) IS NOT NULL;
DELETE FROM post_reports WHERE (SELECT u.id FROM users u JOIN social_profiles p ON p.user_id = u.id WHERE u.role = 'admin' AND p.handle = 'm00nrisee' COLLATE NOCASE) IS NOT NULL;
DELETE FROM social_reports WHERE (SELECT u.id FROM users u JOIN social_profiles p ON p.user_id = u.id WHERE u.role = 'admin' AND p.handle = 'm00nrisee' COLLATE NOCASE) IS NOT NULL;
DELETE FROM dm_reports WHERE (SELECT u.id FROM users u JOIN social_profiles p ON p.user_id = u.id WHERE u.role = 'admin' AND p.handle = 'm00nrisee' COLLATE NOCASE) IS NOT NULL;

-- Отметки «нравится» от других
DELETE FROM comment_likes WHERE user_id <> (SELECT u.id FROM users u JOIN social_profiles p ON p.user_id = u.id WHERE u.role = 'admin' AND p.handle = 'm00nrisee' COLLATE NOCASE);
DELETE FROM post_likes WHERE user_id <> (SELECT u.id FROM users u JOIN social_profiles p ON p.user_id = u.id WHERE u.role = 'admin' AND p.handle = 'm00nrisee' COLLATE NOCASE);

-- Уведомления, созданные действиями других
DELETE FROM notifications WHERE actor_id <> (SELECT u.id FROM users u JOIN social_profiles p ON p.user_id = u.id WHERE u.role = 'admin' AND p.handle = 'm00nrisee' COLLATE NOCASE);
DELETE FROM notices WHERE actor_id <> (SELECT u.id FROM users u JOIN social_profiles p ON p.user_id = u.id WHERE u.role = 'admin' AND p.handle = 'm00nrisee' COLLATE NOCASE);

-- Комментарии и обсуждения других. Ответы владельца внутри чужих веток уходят вместе с веткой.
DELETE FROM notifications WHERE comment_id IN (SELECT id FROM comments WHERE user_id <> (SELECT u.id FROM users u JOIN social_profiles p ON p.user_id = u.id WHERE u.role = 'admin' AND p.handle = 'm00nrisee' COLLATE NOCASE) OR parent_id IN (SELECT id FROM comments WHERE user_id <> (SELECT u.id FROM users u JOIN social_profiles p ON p.user_id = u.id WHERE u.role = 'admin' AND p.handle = 'm00nrisee' COLLATE NOCASE)));
DELETE FROM notices WHERE comment_id IN (SELECT id FROM comments WHERE user_id <> (SELECT u.id FROM users u JOIN social_profiles p ON p.user_id = u.id WHERE u.role = 'admin' AND p.handle = 'm00nrisee' COLLATE NOCASE) OR parent_id IN (SELECT id FROM comments WHERE user_id <> (SELECT u.id FROM users u JOIN social_profiles p ON p.user_id = u.id WHERE u.role = 'admin' AND p.handle = 'm00nrisee' COLLATE NOCASE)));
DELETE FROM comment_likes WHERE comment_id IN (SELECT id FROM comments WHERE user_id <> (SELECT u.id FROM users u JOIN social_profiles p ON p.user_id = u.id WHERE u.role = 'admin' AND p.handle = 'm00nrisee' COLLATE NOCASE) OR parent_id IN (SELECT id FROM comments WHERE user_id <> (SELECT u.id FROM users u JOIN social_profiles p ON p.user_id = u.id WHERE u.role = 'admin' AND p.handle = 'm00nrisee' COLLATE NOCASE)));
DELETE FROM comments WHERE parent_id IN (SELECT id FROM comments WHERE user_id <> (SELECT u.id FROM users u JOIN social_profiles p ON p.user_id = u.id WHERE u.role = 'admin' AND p.handle = 'm00nrisee' COLLATE NOCASE));
DELETE FROM comments WHERE user_id <> (SELECT u.id FROM users u JOIN social_profiles p ON p.user_id = u.id WHERE u.role = 'admin' AND p.handle = 'm00nrisee' COLLATE NOCASE);
UPDATE comments SET reply_cid = NULL WHERE reply_cid IS NOT NULL AND reply_cid NOT IN (SELECT id FROM comments);

-- Новости, рецензии и статьи других
DELETE FROM notices WHERE post_id IN (SELECT id FROM posts WHERE user_id <> (SELECT u.id FROM users u JOIN social_profiles p ON p.user_id = u.id WHERE u.role = 'admin' AND p.handle = 'm00nrisee' COLLATE NOCASE));
DELETE FROM post_likes WHERE post_id IN (SELECT id FROM posts WHERE user_id <> (SELECT u.id FROM users u JOIN social_profiles p ON p.user_id = u.id WHERE u.role = 'admin' AND p.handle = 'm00nrisee' COLLATE NOCASE));
DELETE FROM posts WHERE user_id <> (SELECT u.id FROM users u JOIN social_profiles p ON p.user_id = u.id WHERE u.role = 'admin' AND p.handle = 'm00nrisee' COLLATE NOCASE);

-- Личные сообщения: у владельца переписка возможна только с другими (тестовыми) аккаунтами
DELETE FROM dm_messages WHERE (SELECT u.id FROM users u JOIN social_profiles p ON p.user_id = u.id WHERE u.role = 'admin' AND p.handle = 'm00nrisee' COLLATE NOCASE) IS NOT NULL;
DELETE FROM dm_threads WHERE (SELECT u.id FROM users u JOIN social_profiles p ON p.user_id = u.id WHERE u.role = 'admin' AND p.handle = 'm00nrisee' COLLATE NOCASE) IS NOT NULL;

-- Оформления других в общей галерее
DELETE FROM designs WHERE user_id <> (SELECT u.id FROM users u JOIN social_profiles p ON p.user_id = u.id WHERE u.role = 'admin' AND p.handle = 'm00nrisee' COLLATE NOCASE);

-- Пересчёт счётчиков у оставшихся записей владельца
UPDATE comments SET likes = (SELECT COUNT(*) FROM comment_likes l WHERE l.comment_id = comments.id),
  replies = (SELECT COUNT(*) FROM comments ch WHERE ch.parent_id = comments.id AND ch.state = 'visible');
UPDATE posts SET likes = (SELECT COUNT(*) FROM post_likes l WHERE l.post_id = posts.id);
