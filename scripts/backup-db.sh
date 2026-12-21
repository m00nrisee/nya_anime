#!/usr/bin/env bash
# Резервная копия базы Nya Anime с production на этот компьютер.
# Запуск из папки проекта: bash scripts/backup-db.sh  [папка, по умолчанию ~/nya-anime-backups]
# Копия — обычный SQL-файл. В репозиторий его не класть: там личные данные пользователей.
set -euo pipefail
umask 077
dir="${1:-$HOME/nya-anime-backups}"
mkdir -p "$dir"
chmod 700 "$dir"
file="$dir/nya-$(date +%Y-%m-%d_%H-%M).sql"
npx wrangler d1 export nya --remote --output "$file"
chmod 600 "$file"
gzip -9 "$file"
echo "Готово: $file.gz ($(du -h "$file.gz" | cut -f1))"
# Хранить последние 12 копий, старые удалять
ls -1t "$dir"/nya-*.sql.gz 2>/dev/null | tail -n +13 | while IFS= read -r old; do rm -f "$old"; done
