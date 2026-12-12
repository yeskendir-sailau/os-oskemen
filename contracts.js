// contracts.js — проверяет договорённости между файлами разных людей.
// Если кто-то переименует функцию, ключ текста или действие сервера, проверка покажет, где сломалось.
const fs = require('fs');
let fail = false;

function read(f) { return fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : ''; }
function names(text, re) {
  const found = new Set();
  let m;
  while ((m = re.exec(text))) found.add(m[1]);
  return Array.from(found);
}
function need(used, have, file, prefix) {
  used.forEach(function (name) {
    if (have.indexOf(name) < 0) {
      console.log('ОШИБКА: ' + file + ' использует ' + prefix + name + ', но такого больше нет');
      fail = true;
    }
  });
}

const app = read('app.js'), host = read('host.html'), parent = read('parent.html');
const match = read('match.js'), api = read('api.js'), ru = read('i18n/ru.json'), gs = read('backend/Code.gs');

// 1. Функции логики: match.js (Ислам) → app.js (Алияр)
if (match && app) need(names(app, /Match\.(\w+)/g), Object.keys(require('./match.js')), 'app.js', 'Match.');

// 2. Функции связи: api.js (Ислам) → app.js (Алияр), host.html и parent.html (Искандер)
if (api) {
  const have = names(api.slice(api.indexOf('root.Api = {')), /(\w+)\s*:/g);
  if (app) need(names(app, /Api\.(\w+)/g), have, 'app.js', 'Api.');
  if (host) need(names(host, /Api\.(\w+)/g), have, 'host.html', 'Api.');
  if (parent) need(names(parent, /Api\.(\w+)/g), have, 'parent.html', 'Api.');
}

// 3. Ключи текстов: i18n/ru.json → app.js (оба у Алияра, но ключ легко потерять)
if (ru && app) need(names(app, /\bt\('(\w+)'\)/g), Object.keys(JSON.parse(ru)), 'app.js', 'текст ');

// 4. Действия сервера: api.js (Ислам) → backend/Code.gs (Искандер)
if (api && gs) need(names(api, /action: '(\w+)'/g), names(gs, /case '(\w+)'/g), 'api.js', 'действие ');

if (fail) process.exit(1);