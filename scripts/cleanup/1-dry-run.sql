-- Пробный прогон: ничего не меняет, только показывает, что будет удалено.
-- Владелец определяется строго: роль admin И профиль @m00nrisee. Если владелец не найден, owner_found = 0
-- и скрипты удаления ничего не удалят (сравнение с пустым значением ложно).
SELECT
  (SELECT COUNT(*) FROM (SELECT u.id FROM users u JOIN social_profiles p ON p.user_id = u.id WHERE u.role = 'admin' AND p.handle = 'm00nrisee' COLLATE NOCASE)) AS owner_found,
  (SELECT COUNT(*) FROM comments WHERE user_id <> (SELECT u.id FROM users u JOIN social_profiles p ON p.user_id = u.id WHERE u.role = 'admin' AND p.handle = 'm00nrisee' COLLATE NOCASE)) AS comments_others,
  (SELECT COUNT(*) FROM comments WHERE user_id = (SELECT u.id FROM users u JOIN social_profiles p ON p.user_id = u.id WHERE u.role = 'admin' AND p.handle = 'm00nrisee' COLLATE NOCASE) AND parent_id IN (SELECT id FROM comments WHERE user_id <> (SELECT u.id FROM users u JOIN social_profiles p ON p.user_id = u.id WHERE u.role = 'admin' AND p.handle = 'm00nrisee' COLLATE NOCASE))) AS owner_replies_in_others_threads,
  (SELECT COUNT(*) FROM comments WHERE user_id = (SELECT u.id FROM users u JOIN social_profiles p ON p.user_id = u.id WHERE u.role = 'admin' AND p.handle = 'm00nrisee' COLLATE NOCASE)) AS comments_owner_total,
  (SELECT COUNT(*) FROM chat_messages WHERE user_id <> (SELECT u.id FROM users u JOIN social_profiles p ON p.user_id = u.id WHERE u.role = 'admin' AND p.handle = 'm00nrisee' COLLATE NOCASE)) AS chat_others,
  (SELECT COUNT(*) FROM chat_messages WHERE user_id = (SELECT u.id FROM users u JOIN social_profiles p ON p.user_id = u.id WHERE u.role = 'admin' AND p.handle = 'm00nrisee' COLLATE NOCASE)) AS chat_owner,
  (SELECT COUNT(*) FROM posts WHERE user_id <> (SELECT u.id FROM users u JOIN social_profiles p ON p.user_id = u.id WHERE u.role = 'admin' AND p.handle = 'm00nrisee' COLLATE NOCASE)) AS posts_others,
  (SELECT COUNT(*) FROM posts WHERE user_id = (SELECT u.id FROM users u JOIN social_profiles p ON p.user_id = u.id WHERE u.role = 'admin' AND p.handle = 'm00nrisee' COLLATE NOCASE)) AS posts_owner,
  (SELECT COUNT(*) FROM comment_likes WHERE user_id <> (SELECT u.id FROM users u JOIN social_profiles p ON p.user_id = u.id WHERE u.role = 'admin' AND p.handle = 'm00nrisee' COLLATE NOCASE)) + (SELECT COUNT(*) FROM post_likes WHERE user_id <> (SELECT u.id FROM users u JOIN social_profiles p ON p.user_id = u.id WHERE u.role = 'admin' AND p.handle = 'm00nrisee' COLLATE NOCASE)) AS likes_others,
  (SELECT COUNT(*) FROM comment_reports) + (SELECT COUNT(*) FROM post_reports) + (SELECT COUNT(*) FROM social_reports) + (SELECT COUNT(*) FROM dm_reports) AS reports_all,
  (SELECT COUNT(*) FROM dm_threads) AS dm_threads_all,
  (SELECT COUNT(*) FROM dm_messages) AS dm_messages_all,
  (SELECT COUNT(*) FROM designs WHERE user_id <> (SELECT u.id FROM users u JOIN social_profiles p ON p.user_id = u.id WHERE u.role = 'admin' AND p.handle = 'm00nrisee' COLLATE NOCASE)) AS designs_others,
  (SELECT COUNT(*) FROM notifications WHERE actor_id <> (SELECT u.id FROM users u JOIN social_profiles p ON p.user_id = u.id WHERE u.role = 'admin' AND p.handle = 'm00nrisee' COLLATE NOCASE)) + (SELECT COUNT(*) FROM notices WHERE actor_id <> (SELECT u.id FROM users u JOIN social_profiles p ON p.user_id = u.id WHERE u.role = 'admin' AND p.handle = 'm00nrisee' COLLATE NOCASE)) AS notices_from_others;

-- Остальные аккаунты (удаляются только отдельным скриптом 3, если ты решишь, что все они тестовые)
SELECT u.id, u.login, p.handle, date(u.created_at, 'unixepoch') AS created,
  (SELECT COUNT(*) FROM entries e WHERE e.user_id = u.id) AS entries,
  (SELECT COUNT(*) FROM comments c WHERE c.user_id = u.id) AS comments
FROM users u LEFT JOIN social_profiles p ON p.user_id = u.id
WHERE u.id <> (SELECT u.id FROM users u JOIN social_profiles p ON p.user_id = u.id WHERE u.role = 'admin' AND p.handle = 'm00nrisee' COLLATE NOCASE)
ORDER BY u.id;
