-- НЕОБЯЗАТЕЛЬНО. Удаляет ВСЕ аккаунты, кроме владельца (@m00nrisee, роль admin), вместе с их списками,
-- профилями, подписками, коллекциями, сессиями и всем остальным (каскадное удаление).
-- Запускай только если в списке из 1-dry-run.sql нет настоящих людей. Сначала резервная копия.
-- Если владелец не найден, условие ложно и ничего не удаляется.
DELETE FROM users WHERE id <> (SELECT u.id FROM users u JOIN social_profiles p ON p.user_id = u.id WHERE u.role = 'admin' AND p.handle = 'm00nrisee' COLLATE NOCASE);
