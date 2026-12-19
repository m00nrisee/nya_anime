-- Удаляет ВСЕ комментарии владельца (@m00nrisee, роль admin) вместе с их лайками, жалобами и уведомлениями.
-- Новости, рецензии, статьи, списки и профиль не трогаются. Сначала резервная копия или точка отката.
-- Если владелец не найден, условие ложно и ничего не удаляется.
DELETE FROM notifications WHERE comment_id IN (SELECT id FROM comments WHERE user_id = (SELECT u.id FROM users u JOIN social_profiles p ON p.user_id = u.id WHERE u.role = 'admin' AND p.handle = 'm00nrisee' COLLATE NOCASE));
DELETE FROM notices WHERE comment_id IN (SELECT id FROM comments WHERE user_id = (SELECT u.id FROM users u JOIN social_profiles p ON p.user_id = u.id WHERE u.role = 'admin' AND p.handle = 'm00nrisee' COLLATE NOCASE));
DELETE FROM comment_likes WHERE comment_id IN (SELECT id FROM comments WHERE user_id = (SELECT u.id FROM users u JOIN social_profiles p ON p.user_id = u.id WHERE u.role = 'admin' AND p.handle = 'm00nrisee' COLLATE NOCASE));
DELETE FROM comment_reports WHERE comment_id IN (SELECT id FROM comments WHERE user_id = (SELECT u.id FROM users u JOIN social_profiles p ON p.user_id = u.id WHERE u.role = 'admin' AND p.handle = 'm00nrisee' COLLATE NOCASE));
DELETE FROM comments WHERE parent_id IN (SELECT id FROM comments WHERE user_id = (SELECT u.id FROM users u JOIN social_profiles p ON p.user_id = u.id WHERE u.role = 'admin' AND p.handle = 'm00nrisee' COLLATE NOCASE));
DELETE FROM comments WHERE user_id = (SELECT u.id FROM users u JOIN social_profiles p ON p.user_id = u.id WHERE u.role = 'admin' AND p.handle = 'm00nrisee' COLLATE NOCASE);
UPDATE comments SET reply_cid = NULL WHERE reply_cid IS NOT NULL AND reply_cid NOT IN (SELECT id FROM comments);
