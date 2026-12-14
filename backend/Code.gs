// Code.gs — сервер «ӨС» на Google Apps Script. Данные лежат в Google Таблице (листы doors, requests, events).
// Свойства скрипта (Настройки проекта → Свойства скрипта): TG_TOKEN — токен бота, SITE_URL — адрес сайта со слешем в конце.

const SHEETS = {
  doors: ['id', 'direction', 'step', 'title_ru', 'title_kz', 'host', 'role', 'org', 'address', 'district', 'format',
    'duration_min', 'grades', 'langs', 'group', 'slots', 'verified', 'status', 'story_ru', 'story_kz',
    'host_key', 'tg_chat_id', 'email'],
  requests: ['id', 'created', 'door_id', 'slot', 'nick', 'grade', 'lang', 'token', 'parent_required',
    'parent_token', 'host_status', 'code', 'visit_at', 'reinvite'],
  events: ['date', 'direction', 'step', 'type']
};
// Эти поля двери никогда не уходят в приложение школьника
const PRIVATE = ['address', 'host_key', 'tg_chat_id', 'email'];

// ---------- Запустить один раз вручную: создаёт листы и триггеры ----------
function setup() {
  const ss = SpreadsheetApp.getActive();
  Object.keys(SHEETS).forEach(function (name) {
    let sh = ss.getSheetByName(name);
    if (!sh) sh = ss.insertSheet(name);
    sh.getRange('A:Z').setNumberFormat('@'); // всё как текст, чтобы даты не превращались в числа
    sh.getRange(1, 1, 1, SHEETS[name].length).setValues([SHEETS[name]]);
  });
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('linkHosts').timeBased().everyMinutes(1).create();
  ScriptApp.newTrigger('cleanupOld').timeBased().everyDays(1).create();
}

// ---------- Вход: приложение шлёт POST с JSON ----------
function doGet(e) { return out(handle(e.parameter || {})); }
function doPost(e) {
  let p = {};
  try { p = JSON.parse(e.postData.contents || '{}'); } catch (err) { /* пустой запрос */ }
  return out(handle(p));
}
function out(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
// Версия сервера: открой адрес_сервера?action=ping, чтобы проверить, что развёрнута новая версия
const VERSION = '2026-12-14 без тайм-аута';
// Очередь (блокировка) нужна только действиям, которые меняют заявки.
// События (event) просто дописывают строку — им очередь не нужна, иначе они тормозят заявки.
const WRITE_ACTIONS = ['request', 'parent_confirm', 'host_reply', 'visit_confirm', 'reinvite'];
// Уведомления хозяину отправляем уже после выхода из очереди, чтобы Telegram не задерживал других
let AFTER = [];
function handle(p) {
  AFTER = [];
  let result;
  try {
    if (WRITE_ACTIONS.indexOf(p.action) === -1) {
      result = route(p); // чтение и события — без очереди
    } else {
      const lock = LockService.getScriptLock();
      // Ждём очередь до 10 секунд. Не дождались — всё равно выполняем, а не показываем ошибку
      const got = lock.tryLock(10000);
      try { result = route(p); } finally { if (got) lock.releaseLock(); }
    }
  } catch (err) {
    return { ok: false, error: String(err) };
  }
  AFTER.forEach(function (fn) {
    try { fn(); } catch (err) { console.log('Уведомление не отправлено: ' + err); }
  });
  return result;
}

function route(p) {
  switch (p.action) {
    case 'doors': return actionDoors();
    case 'request': return actionRequest(p);
    case 'status': return actionStatus(p);
    case 'parent_view': return actionParentView(p);
    case 'parent_confirm': return actionParentConfirm(p);
    case 'host_view': return actionHostView(p);
    case 'host_reply': return actionHostReply(p);
    case 'visit_confirm': return actionVisitConfirm(p);
    case 'reinvite': return actionReinvite(p);
    case 'event':
      append('events', { date: today(), direction: p.direction, step: p.step, type: p.type });
      return { ok: true };
    case 'empty_steps': return actionEmptySteps();
    case 'ping': return { ok: true, version: VERSION };
    default: return { ok: false, error: 'unknown_action' };
  }
}

// ---------- Работа с таблицей ----------
function sheet(name) { return SpreadsheetApp.getActive().getSheetByName(name); }
function cell(v) {
  return v instanceof Date ? Utilities.formatDate(v, 'Asia/Almaty', 'yyyy-MM-dd HH:mm').replace(' 00:00', '') : v;
}
function readAll(name) {
  const values = sheet(name).getDataRange().getValues();
  const head = values.shift();
  return values.map(function (row, i) {
    const o = { _row: i + 2 };
    head.forEach(function (h, j) { o[h] = cell(row[j]); });
    return o;
  });
}
function find(name, key, value) {
  return readAll(name).filter(function (r) { return String(r[key]) === String(value); })[0] || null;
}
function append(name, obj) {
  sheet(name).appendRow(SHEETS[name].map(function (h) { return obj[h] === undefined ? '' : String(obj[h]); }));
}
function patch(name, rowNum, obj) {
  Object.keys(obj).forEach(function (k) {
    const col = SHEETS[name].indexOf(k) + 1;
    if (col > 0) sheet(name).getRange(rowNum, col).setValue(String(obj[k]));
  });
}
function rid(n) { return Utilities.getUuid().replace(/-/g, '').slice(0, n); }
function now() { return Utilities.formatDate(new Date(), 'Asia/Almaty', 'yyyy-MM-dd HH:mm'); }
function today() { return Utilities.formatDate(new Date(), 'Asia/Almaty', 'yyyy-MM-dd'); }
function list(v, sep) { return String(v || '').split(sep).map(function (s) { return s.trim(); }).filter(String); }

// ---------- Двери ----------
function publicDoor(d, stats) {
  const o = {};
  SHEETS.doors.forEach(function (h) { if (PRIVATE.indexOf(h) < 0) o[h] = d[h]; });
  o.step = Number(d.step);
  o.duration_min = Number(d.duration_min) || 0;
  o.grades = list(d.grades, ',');
  o.langs = list(d.langs, ',');
  o.slots = list(d.slots, ';');
  o.group = ['да', 'true', '1'].indexOf(String(d.group).toLowerCase()) >= 0;
  o.stats = stats[d.id] || { requests: 0, accepted: 0 };
  return o;
}
function actionDoors() {
  // Ответ хранится в кеше 60 секунд: открытие приложения не читает таблицу каждый раз
  const cache = CacheService.getScriptCache();
  const hit = cache.get('doors');
  if (hit) return JSON.parse(hit);
  const stats = {};
  readAll('requests').forEach(function (r) {
    const s = stats[r.door_id] = stats[r.door_id] || { requests: 0, accepted: 0 };
    s.requests++;
    if (r.host_status === 'accepted' || r.host_status === 'visited') s.accepted++;
  });
  const doors = readAll('doors')
    .filter(function (d) { return d.id && d.status !== 'paused'; })
    .map(function (d) { return publicDoor(d, stats); });
  const result = { ok: true, doors: doors };
  try { cache.put('doors', JSON.stringify(result), 60); } catch (e) {}
  return result;
}

// ---------- Заявка школьника ----------
function actionRequest(p) {
  const door = find('doors', 'id', p.door_id);
  if (!door) return { ok: false, error: 'no_door' };
  const nick = String(p.nick || '').trim().slice(0, 20);
  if (!nick) return { ok: false, error: 'no_nick' };
  const grade = p.grade === '8-9' ? '8-9' : '10-11';
  const parentRequired = grade === '8-9'; // 8–9 класс: сначала подтверждает родитель
  const r = {
    id: rid(8), created: now(), door_id: door.id, slot: String(p.slot || '').slice(0, 40), nick: nick,
    grade: grade, lang: p.lang === 'kz' ? 'kz' : 'ru', token: rid(16),
    parent_required: parentRequired ? 'да' : 'нет', parent_token: rid(16),
    host_status: parentRequired ? 'waiting_parent' : 'pending', code: '', visit_at: '', reinvite: ''
  };
  append('requests', r);
  if (!parentRequired) AFTER.push(function () { notifyHost(door, r); });
  // Только для демо-двери отдаём ссылку хозяина, чтобы жюри прошло сценарий до конца
  const hostLink = door.id === 'demo' ? 'host.html?id=' + r.id + '&k=' + door.host_key : '';
  return { ok: true, id: r.id, token: r.token, parent_token: r.parent_token, parent_required: parentRequired,
    host_link: hostLink };
}

function actionStatus(p) {
  const r = find('requests', 'id', p.id);
  if (!r || String(r.token) !== String(p.token)) return { ok: false, error: 'not_found' };
  const open = r.host_status === 'accepted' || r.host_status === 'visited';
  const door = open ? find('doors', 'id', r.door_id) : null;
  return { ok: true, status: r.host_status, slot: r.slot, address: door ? door.address : '',
    code: r.host_status === 'accepted' ? String(r.code) : '' };
}

// ---------- Родитель ----------
function actionParentView(p) {
  const r = find('requests', 'id', p.id);
  if (!r || String(r.parent_token) !== String(p.t)) return { ok: false };
  return { ok: true, door_id: r.door_id, slot: r.slot, nick: r.nick, status: r.host_status };
}
function actionParentConfirm(p) {
  const r = find('requests', 'id', p.id);
  if (!r || String(r.parent_token) !== String(p.t)) return { ok: false };
  if (r.host_status === 'waiting_parent') {
    patch('requests', r._row, { host_status: 'pending' });
    const door = find('doors', 'id', r.door_id);
    AFTER.push(function () { notifyHost(door, r); });
  }
  return { ok: true };
}

// ---------- Хозяин двери ----------
function hostCheck(p) {
  const r = find('requests', 'id', p.id);
  if (!r) return null;
  const door = find('doors', 'id', r.door_id);
  if (!door || String(door.host_key) !== String(p.k)) return null;
  return { r: r, door: door };
}
function actionHostView(p) {
  const x = hostCheck(p);
  if (!x) return { ok: false };
  return { ok: true, request: { nick: x.r.nick, grade: x.r.grade, lang: x.r.lang, slot: x.r.slot,
    status: x.r.host_status, door_id: x.r.door_id, door_title: x.door.title_ru } };
}
function actionHostReply(p) {
  const x = hostCheck(p);
  if (!x) return { ok: false };
  if (x.r.host_status !== 'pending') return { ok: false, error: 'wrong_status' };
  if (p.decision === 'decline') {
    patch('requests', x.r._row, { host_status: 'declined' });
  } else {
    const upd = { host_status: 'accepted', code: String(Math.floor(1000 + Math.random() * 9000)) };
    if (p.decision === 'time' && p.new_time) upd.slot = String(p.new_time).slice(0, 40);
    patch('requests', x.r._row, upd);
  }
  return { ok: true };
}
function actionVisitConfirm(p) {
  const x = hostCheck(p);
  if (!x) return { ok: false };
  if (x.r.host_status !== 'accepted') return { ok: false, error: 'wrong_status' };
  if (String(p.code).trim() !== String(x.r.code)) return { ok: false, error: 'wrong_code' };
  patch('requests', x.r._row, { host_status: 'visited', visit_at: now() });
  return { ok: true };
}
function actionReinvite(p) {
  const x = hostCheck(p);
  if (!x) return { ok: false };
  patch('requests', x.r._row, { reinvite: 'да' });
  return { ok: true };
}

// ---------- Карта пустых ступеней: где есть спрос, но нет дверей ----------
function actionEmptySteps() {
  const supply = {};
  readAll('doors').filter(function (d) { return d.status !== 'paused'; }).forEach(function (d) {
    const key = d.direction + ':' + d.step;
    supply[key] = (supply[key] || 0) + 1;
  });
  const demand = {};
  readAll('events').filter(function (e) { return e.type === 'gap_view'; }).forEach(function (e) {
    const key = e.direction + ':' + e.step;
    demand[key] = (demand[key] || 0) + 1;
  });
  const result = Object.keys(demand)
    .filter(function (key) { return !supply[key]; })
    .map(function (key) { return { direction: key.split(':')[0], step: Number(key.split(':')[1]), demand: demand[key] }; })
    .sort(function (a, b) { return b.demand - a.demand; });
  return { ok: true, empty_steps: result };
}

// ---------- Уведомления хозяину ----------
function notifyHost(door, r) {
  if (!door) return;
  const props = PropertiesService.getScriptProperties();
  const link = (props.getProperty('SITE_URL') || '') + 'host.html?id=' + r.id + '&k=' + door.host_key;
  const text = 'ӨС: новая заявка на «' + door.title_ru + '»\nНик: ' + r.nick + ', класс ' + r.grade +
    '\nВремя: ' + r.slot;
  const token = props.getProperty('TG_TOKEN');
  if (token && door.tg_chat_id) {
    UrlFetchApp.fetch('https://api.telegram.org/bot' + token + '/sendMessage', {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      payload: JSON.stringify({ chat_id: String(door.tg_chat_id), text: text,
        reply_markup: { inline_keyboard: [[{ text: 'Открыть заявку', url: link }]] } })
    });
  } else if (door.email) {
    MailApp.sendEmail(String(door.email), 'ӨС: новая заявка', text + '\n\nОткрыть: ' + link);
  }
}

// ---------- Раз в минуту: привязываем хозяев, нажавших Start в боте ----------
// Хозяин открывает ссылку t.me/ИМЯ_БОТА?start=КЛЮЧ — бот получает «/start КЛЮЧ»
function linkHosts() {
  const props = PropertiesService.getScriptProperties();
  const token = props.getProperty('TG_TOKEN');
  if (!token) return;
  const offset = Number(props.getProperty('TG_OFFSET') || 0);
  const res = JSON.parse(UrlFetchApp.fetch('https://api.telegram.org/bot' + token + '/getUpdates?offset=' + offset,
    { muteHttpExceptions: true }).getContentText());
  if (!res.ok) return;
  res.result.forEach(function (u) {
    props.setProperty('TG_OFFSET', String(u.update_id + 1));
    const m = u.message;
    if (!m || !m.text) return;
    const parts = m.text.split(' ');
    if (parts[0] !== '/start' || !parts[1]) return;
    const doors = readAll('doors').filter(function (d) { return String(d.host_key) === parts[1]; });
    doors.forEach(function (d) { patch('doors', d._row, { tg_chat_id: String(m.chat.id) }); });
    const reply = doors.length
      ? 'Готово! Заявки на «' + doors[0].title_ru + '» будут приходить сюда.'
      : 'Ключ не найден. Попросите команду ӨС прислать ссылку ещё раз.';
    UrlFetchApp.fetch('https://api.telegram.org/bot' + token + '/sendMessage', {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      payload: JSON.stringify({ chat_id: m.chat.id, text: reply })
    });
  });
}

// ---------- Раз в день: удаляем заявки старше 30 дней ----------
function cleanupOld() {
  const sh = sheet('requests');
  const limit = Date.now() - 30 * 86400000;
  readAll('requests').reverse().forEach(function (r) {
    const t = Date.parse(String(r.visit_at || r.created).replace(' ', 'T'));
    if (t && t < limit) sh.deleteRow(r._row);
  });
}