#!/bin/sh
# check.sh — проверка проекта. Запуск: sh check.sh
# Пустые файлы пропускаются: их ещё не заполнили.
fail=0

# 1. В JavaScript нет синтаксических ошибок
for f in match.js api.js app.js sw.js test.js; do
  if [ -s "$f" ]; then
    node --check "$f" || { echo "ОШИБКА: $f"; fail=1; }
  fi
done
if [ -s backend/Code.gs ]; then
  cp backend/Code.gs /tmp/os-code-check.js
  node --check /tmp/os-code-check.js || { echo "ОШИБКА: backend/Code.gs"; fail=1; }
fi

# 2. JSON-файлы читаются
for f in data/doors.sample.json i18n/ru.json i18n/kz.json manifest.json; do
  if [ -s "$f" ]; then
    node -e "JSON.parse(require('fs').readFileSync('$f', 'utf8'))" || { echo "ОШИБКА: $f"; fail=1; }
  fi
done

# 3. В ru.json и kz.json одинаковые ключи
if [ -s i18n/ru.json ] && [ -s i18n/kz.json ]; then
  node -e "
    const ru = Object.keys(require('./i18n/ru.json')).sort().join();
    const kz = Object.keys(require('./i18n/kz.json')).sort().join();
    if (ru !== kz) { console.log('ОШИБКА: ключи в ru.json и kz.json разные'); process.exit(1); }
  " || fail=1
fi

# 4. Логика считает без ошибок
if [ -s match.js ] && [ -s test.js ] && [ -s data/doors.sample.json ]; then
  node test.js > /dev/null || { echo "ОШИБКА: node test.js"; fail=1; }
fi

# 5. Договорённости между файлами разных людей не нарушены
node contracts.js || fail=1

if [ "$fail" -ne 0 ]; then
  echo "ПРОВЕРКА НЕ ПРОЙДЕНА: исправь ошибки выше"
  exit 1
fi
echo "OK: проверка пройдена"