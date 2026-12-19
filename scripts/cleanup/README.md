# Очистка тестовых данных перед открытием сайта

Удаляет то, что оставили тестовые аккаунты: комментарии и обсуждения, общий чат, новости/рецензии/статьи,
личные сообщения, жалобы, оформления в галерее, «нравится» и уведомления от них.
Владелец определяется строго: роль `admin` **и** профиль `@m00nrisee`. Если такого нет — скрипты ничего не удаляют.
Твои списки, история, коллекции и сами аккаунты на шаге 2 не трогаются.

Запускать из папки проекта на Mac. Удаление в production **необратимо** — только после резервной копии.

1. Резервная копия вне репозитория (SQL содержит личные данные — не публиковать и не отправлять в чат)
   и отметка времени для отката:

   ```bash
   mkdir -p "$HOME/nya-anime-backups" && chmod 700 "$HOME/nya-anime-backups"
   ```

   ```bash
   (umask 077; npx wrangler d1 export nya --remote --output "$HOME/nya-anime-backups/nya-before-cleanup-$(date +%Y%m%d-%H%M%S).sql")
   ```

   ```bash
   npx wrangler d1 time-travel info nya
   ```

   Сохрани показанный bookmark — по нему можно вернуть базу на момент до очистки.

2. Пробный прогон (через `--command`: с `--file` wrangler не показывает результаты запросов) — ничего не меняет, показывает количество и список остальных аккаунтов.
   Проверь, что `owner_found` = 1:

   ```bash
   npx wrangler d1 execute nya --remote --json --command="$(grep -v '^ *--' scripts/cleanup/1-dry-run.sql)"
   ```

3. Удаление тестового контента:

   ```bash
   npx wrangler d1 execute nya --remote --file scripts/cleanup/2-remove-test-content.sql
   ```

4. **Необязательно.** Удалить все остальные аккаунты целиком (со списками, профилями, подписками).
   Только если в списке из шага 2 нет настоящих людей:

   ```bash
   npx wrangler d1 execute nya --remote --file scripts/cleanup/3-remove-other-accounts.sql
   ```

5. **Необязательно.** Удалить и все свои комментарии (новости, списки и профиль остаются):

   ```bash
   npx wrangler d1 execute nya --remote --file scripts/cleanup/4-remove-owner-comments.sql
   ```

Откат (вернёт всю базу на момент bookmark из шага 1, включая изменения после него):

```bash
npx wrangler d1 time-travel restore nya --bookmark=ЗНАЧЕНИЕ_ИЗ_ШАГА_1
```
