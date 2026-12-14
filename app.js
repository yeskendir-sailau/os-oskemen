// app.js — экраны приложения школьника. Каждый экран — функция screenXxx(), которая рисует HTML.
const TEAM_EMAIL = 'eskendir.sailaukhanov@gmail.com'; // замените на почту команды (кнопка «Сообщить о проблеме»)

const state = {
  lang: Api.store('os_lang'),
  t: {},
  data: null,
  selected: [],
  grade: '10-11',
  format: 'alone',
  adapt: Api.store('os_adapt') || {}
};
const $app = document.getElementById('app');

// ---------- Помощники ----------
function t(key) { return state.t[key] || key; }
function name(obj) { return obj[state.lang] || obj.ru; }
function title(door) { return door['title_' + state.lang] || door.title_ru; }
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}
function doorById(id) { return state.data.doors.find(function (d) { return d.id === id; }); }
function dirById(id) { return state.data.directions.find(function (d) { return d.id === id; }); }
function verbById(id) { return state.data.verbs.find(function (v) { return v.id === id; }); }
function prefsNow() { return { grade: state.grade, lang: state.lang, format: state.format }; }

async function loadLang(lang) {
  state.lang = lang;
  Api.store('os_lang', lang);
  state.t = await (await fetch('i18n/' + lang + '.json')).json();
  document.documentElement.lang = lang === 'kz' ? 'kk' : 'ru';
}

function render(html) {
  const head = '<header><b>ӨС</b><span>' +
    '<button onclick="screenMy()">' + t('myRequests') + '</button>' +
    '<button onclick="switchLang()">' + (state.lang === 'kz' ? 'RU' : 'KZ') + '</button></span></header>';
  const demo = Api.DEMO ? '<p class="banner">' + t('demo') + '</p>' : '';
  $app.innerHTML = head + '<main>' + demo + html + '</main>';
  window.scrollTo(0, 0);
}

// ---------- Экран 0: язык ----------
function screenLang() {
  $app.innerHTML = '<main><h1>ӨС</h1><p class="muted">Тілді таңда / Выбери язык</p>' +
    '<div class="row"><button class="primary" onclick="chooseLang(\'kz\')">Қазақша</button>' +
    '<button class="primary" onclick="chooseLang(\'ru\')">Русский</button></div></main>';
}
async function chooseLang(lang) { await loadLang(lang); screenVerbs(); }
async function switchLang() { await loadLang(state.lang === 'kz' ? 'ru' : 'kz'); screenVerbs(); }

// ---------- Экран 1: три любимых дела ----------
function screenVerbs() {
  const cards = state.data.verbs.map(function (v) {
    const on = state.selected.indexOf(v.id) >= 0 ? ' on' : '';
    return '<button class="chip' + on + '" onclick="toggleVerb(\'' + v.id + '\')">' + esc(name(v)) + '</button>';
  }).join('');
  render('<h1>' + t('verbsTitle') + '</h1><div class="grid">' + cards + '</div>' +
    '<label>' + t('grade') + '</label><select id="grade" onchange="state.grade=this.value">' +
    '<option value="8-9">8–9</option><option value="10-11">10–11</option></select>' +
    '<label>' + t('format') + '</label><select id="format" onchange="state.format=this.value">' +
    '<option value="alone">' + t('alone') + '</option><option value="friend">' + t('friend') + '</option></select>' +
    '<div class="row"><button class="primary" onclick="screenResults()"' +
    (state.selected.length === 3 ? '' : ' disabled') + '>' + t('show') + '</button></div>' +
    '<p class="muted">' + state.selected.length + ' / 3</p>');
  document.getElementById('grade').value = state.grade;
  document.getElementById('format').value = state.format;
}
function toggleVerb(id) {
  const i = state.selected.indexOf(id);
  if (i >= 0) state.selected.splice(i, 1);
  else if (state.selected.length < 3) state.selected.push(id);
  screenVerbs();
}

// ---------- Экран 2: три направления и высота их лестниц ----------
function screenResults() {
  const top = Match.scoreDirections(state.data, state.selected, state.adapt).slice(0, 3);
  Api.event('', '', 'results_view');
  const cards = top.map(function (r) {
    const ladder = Match.buildLadder(state.data, r.id, r.score, prefsNow());
    const h = Match.ladderHeight(ladder);
    const because = r.because.map(function (v) { return name(verbById(v)); }).join(', ');
    return '<div class="card"><b>' + esc(name(r.dir)) + '</b>' +
      '<div class="muted">' + t('height') + ': ' + h + ' / 5</div>' +
      '<div class="bar"><i style="width:' + (h * 20) + '%"></i></div>' +
      '<div class="muted">' + t('because') + ': ' + esc(because) + '</div>' +
      '<div class="row"><button onclick="screenLadder(\'' + r.id + '\')">→</button></div></div>';
  }).join('');
  render('<h1>' + t('resultsTitle') + '</h1>' + cards +
    '<div class="row"><button onclick="screenVerbs()">' + t('back') + '</button></div>');
}

// ---------- Экран 3: лестница роста ----------
function screenLadder(dirId) {
  const r = Match.scoreDirections(state.data, state.selected, state.adapt)
    .find(function (x) { return x.id === dirId; });
  const ladder = Match.buildLadder(state.data, dirId, r.score, prefsNow());
  Api.event(dirId, '', 'ladder_open');
  const html = ladder.slice().reverse().map(function (s) {
    let body;
    if (s.doors.length) {
      body = s.doors.slice(0, 3).map(function (d) {
        return '<button class="card" style="width:100%;text-align:left" onclick="screenDoor(\'' + d.id + '\')">' +
          esc(title(d)) + '<div class="muted">' + esc(d.org) + ' · ' + esc(d.district) + '</div></button>';
      }).join('');
    } else {
      Api.event(dirId, s.step, 'gap_view'); // сигнал для карты пустых ступеней
      body = '<p class="gap"><b>' + t('gapTitle') + '.</b> ' +
        esc(s.gap ? (s.gap[state.lang] || s.gap.ru) : t('gapDefault')) + '</p>';
    }
    return '<div class="step' + (s.doors.length ? ' filled' : '') + '"><b>' + s.step + '. ' +
      t('steps')[s.step - 1] + '</b>' + body + '</div>';
  }).join('');
  render('<h1>' + esc(name(dirById(dirId))) + '</h1>' + html +
    '<div class="row"><button onclick="screenResults()">' + t('back') + '</button></div>');
}

// ---------- Экран 4: дверь ----------
function screenDoor(id) {
  const d = doorById(id);
  Api.event(d.direction, d.step, 'door_open');
  render('<h1>' + esc(title(d)) + '</h1><div class="card">' +
    '<div><b>' + esc(d.host) + '</b> · ' + esc(d.role) + '</div>' +
    '<div class="muted">' + esc(d.org) + ' · ' + esc(d.district) + '</div>' +
    '<p>' + esc(d['story_' + state.lang] || d.story_ru) + '</p>' +
    '<div class="muted">' + esc(d.format) + ' · ' + d.duration_min + ' мин · ' + d.grades.join(', ') + '</div></div>' +
    '<div class="row"><button onclick="feedback(\'' + id + '\', 1)">' + t('interesting') + '</button>' +
    '<button onclick="feedback(\'' + id + '\', -1)">' + t('notMine') + '</button></div>' +
    '<div class="row"><button class="primary" onclick="screenKnock(\'' + id + '\')">' + t('knock') + '</button>' +
    '<button onclick="screenLadder(\'' + d.direction + '\')">' + t('back') + '</button></div>');
}

// «Интересно» / «Не моё» меняют вес глаголов (подстройка, логика в match.js)
function feedback(id, sign) {
  const d = doorById(id);
  state.adapt = Match.adaptOnFeedback(state.adapt, dirById(d.direction), sign, 1);
  Api.store('os_adapt', state.adapt);
  if (sign > 0) screenKnock(id); else screenResults();
}

// ---------- Экран 5: «Тук-тук» ----------
function screenKnock(id) {
  const d = doorById(id);
  const slots = d.slots.length ? d.slots : [t('byAgreement')];
  const options = slots.map(function (s) { return '<option>' + esc(s) + '</option>'; }).join('');
  render('<h1>' + t('knock') + '</h1><p>' + esc(title(d)) + '</p>' +
    '<label>' + t('slot') + '</label><select id="slot">' + options + '</select>' +
    '<label>' + t('nick') + '</label><input id="nick" maxlength="20">' +
    '<label>' + t('grade') + '</label><select id="kgrade"><option value="8-9">8–9</option>' +
    '<option value="10-11">10–11</option></select>' +
    '<div class="row"><button class="primary" onclick="sendKnock(\'' + id + '\', this)">' + t('send') + '</button>' +
    '<button onclick="screenDoor(\'' + id + '\')">' + t('back') + '</button></div>');
  document.getElementById('kgrade').value = state.grade;
}
let sending = false; // защита от двойного нажатия
async function sendKnock(id, btn) {
  const input = document.getElementById('nick');
  const nick = input.value.trim();
  if (!nick) { // без ника заявку не отправить: подсвечиваем поле, чтобы было видно, что не так
    input.style.borderColor = '#c0392b';
    input.focus();
    return;
  }
  input.style.borderColor = '';
  if (sending) return;
  sending = true;
  if (btn) { btn.disabled = true; btn.textContent = t('sending'); }
  let res;
  try {
    res = await Api.createRequest({
      door_id: id,
      slot: document.getElementById('slot').value,
      nick: nick,
      grade: document.getElementById('kgrade').value,
      lang: state.lang
    });
  } catch (e) {
    res = { ok: false, error: String(e) };
  }
  sending = false;
  if (res.queued) return render('<p class="card">' + t('offlineQueued') + '</p>');
  if (!res.ok) {
    return render('<p class="card">Error: ' + esc(res.error) + '</p>' +
      '<div class="row"><button class="primary" onclick="screenKnock(\'' + id + '\')">' + t('back') + '</button></div>');
  }
  screenMy();
}

// ---------- Экран 6: мои заявки и их статусы ----------
async function screenMy() {
  const mine = Api.store('os_my') || [];
  if (!mine.length) return render('<h1>' + t('myRequests') + '</h1><p class="muted">' + t('noRequests') + '</p>');
  // Статусы всех заявок спрашиваем одновременно, а не по очереди
  const results = await Promise.all(mine.map(function (m) {
    return Api.getStatus(m.id, m.token).catch(function () { return { ok: false }; });
  }));
  const cards = mine.map(function (m, i) {
    return requestCard(m, doorById(m.door_id), results[i]);
  });
  render('<h1>' + t('myRequests') + '</h1>' + cards.join('') +
    '<div class="row"><button onclick="screenMy()">' + t('refresh') + '</button>' +
    '<button onclick="screenVerbs()">' + t('back') + '</button></div>');
}

function requestCard(m, d, s) {
  const doorTitle = d ? title(d) : m.door_id;
  if (!s.ok) return '<div class="card"><b>' + esc(doorTitle) + '</b><p class="muted">…</p></div>';
  let html = '<div class="card"><b>' + esc(doorTitle) + '</b><p>' + t('status_' + s.status) + '</p>';
  if (s.status === 'waiting_parent') {
    const base = location.href.replace(/[^/]*$/, '');
    const link = base + 'parent.html?id=' + m.id + '&t=' + m.parent_token;
    html += '<p class="muted">' + t('parentShare') + '</p><a class="btn primary" target="_blank" href="https://wa.me/?text=' +
      encodeURIComponent('ӨС: ' + doorTitle + ' — ' + link) + '">' + t('parentShareBtn') + '</a>';
  }
  if (s.status === 'accepted') {
    html += '<p>' + t('time') + ': <b>' + esc(s.slot) + '</b><br>' + t('address') + ': <b>' + esc(s.address) + '</b></p>' +
      '<p class="muted">' + t('code') + '</p><div class="code">' + esc(s.code) + '</div>';
  }
  if (s.status === 'declined' && d) {
    html += '<div class="row"><button onclick="screenLadder(\'' + d.direction + '\')">' + t('nextDoor') + '</button></div>';
  }
  if (s.status === 'visited' && d) {
    html += '<div class="row"><button onclick="moreLikeThis(\'' + d.id + '\')">' + t('interesting') + ' ×2</button></div>';
  }
  if (m.host_link) { // есть только у демо-двери: жюри может само сыграть хозяина
    html += '<p class="muted">' + t('hostLinkDemo') + ': <a href="' + m.host_link + '" target="_blank">host.html</a></p>';
  }
  html += '<p><a class="muted" href="mailto:' + TEAM_EMAIL + '?subject=OS%20' + m.id + '">' + t('report') + '</a></p>';
  return html + '</div>';
}

// После визита «хочу ещё» даёт двойной шаг подстройки
function moreLikeThis(id) {
  state.adapt = Match.adaptOnFeedback(state.adapt, dirById(doorById(id).direction), 1, 2);
  Api.store('os_adapt', state.adapt);
  screenVerbs();
}

// ---------- Запуск ----------
(async function init() {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
  state.data = await Api.getData();
  Api.flushQueue();
  if (!state.lang) return screenLang();
  await loadLang(state.lang);
  // QR-наклейка «Есік ашық» ведёт на index.html?door=ID — сразу открываем эту дверь
  const fromQr = new URLSearchParams(location.search).get('door');
  if (fromQr && doorById(fromQr)) return screenDoor(fromQr);
  screenVerbs();
})();