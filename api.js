
// api.js — связь с сервером (Google Apps Script) и офлайн-очередь.
// Если API_URL пустой, включается ДЕМО-РЕЖИМ:
// всё хранится в localStorage этого браузера,
// а страница хозяина (host.html?id=...&k=demo-key)
// открывается в том же браузере.

(function (root) {
  // После развёртывания Apps Script вставьте сюда URL веб-приложения
  // (заканчивается на /exec)

  const API_URL = 'https://script.google.com/macros/s/AKfycbx074sUTmEw3A4vrfpbiUMt9s8pB8nSoaXNaBkRBG0CL8MoQh22SCy40iQ5-s_ERfi0LQ/exec';
  const DEMO = !API_URL;
  const DEMO_HOST_KEY = 'demo-key';

  function store(key, value) {
    try {
      if (value === undefined) {
        return JSON.parse(localStorage.getItem(key) || 'null');
      }

      localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {
      return null;
    }
  }

  // Запрос к Apps Script. text/plain — чтобы браузер
  // не делал предварительный CORS-запрос.

  async function call(payload) {
    if (DEMO) return demo(payload);

    const res = await fetch(API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8'
      },
      body: JSON.stringify(payload)
    });

    return res.json();
  }

  // Двери: базовые данные из data/doors.sample.json
  // (кешируются сервис-воркером),
  // живые двери — с сервера, если он есть.

  async function getData() {
    const base = await (
      await fetch('data/doors.sample.json')
    ).json();

    if (!DEMO) {
      // Сначала показываем сохранённые двери, чтобы приложение открывалось сразу
      const cached = store('os_doors_cache');
      if (cached && cached.length) base.doors = cached;

      // Свежие двери грузим в фоне и подставляем, когда они придут
      const fresh = call({ action: 'doors' }).then(function (live) {
        if (live.ok && live.doors.length) {
          base.doors = live.doors;
          store('os_doors_cache', live.doors);
        }
      }).catch(function () {});

      // Самый первый запуск: ждём сервер, но не дольше 3 секунд
      if (!cached || !cached.length) {
        await Promise.race([fresh, new Promise(function (done) { setTimeout(done, 3000); })]);
      }
    }

    return base;
  }

  // Офлайн-очередь: если сети нет,
  // запрос сохраняется и уходит позже.

  async function callOrQueue(payload) {
    try {
      return await call(payload);
    } catch (e) {
      const q = store('os_queue') || [];

      q.push(payload);
      store('os_queue', q);

      return { ok: false, queued: true };
    }
  }

  // Сохраняем свою заявку на телефоне:
  // номер и токен нужны, чтобы потом узнать ответ хозяина.

  function saveMine(payload, res) {
    if (!res || !res.ok || payload.action !== 'request') return;

    const mine = store('os_my') || [];

    mine.unshift({
      id: res.id,
      token: res.token,
      door_id: payload.door_id,
      parent_token: res.parent_token,
      parent_required: res.parent_required,
      host_link: res.host_link || ''
    });

    store('os_my', mine);
  }

  async function flushQueue() {
    const q = store('os_queue') || [];

    if (!q.length) return;

    const rest = [];

    for (const p of q) {
      try {
        saveMine(p, await call(p));
      } catch (e) {
        rest.push(p);
      }
    }

    store('os_queue', rest);
  }

  root.addEventListener &&
    root.addEventListener('online', flushQueue);

  // ---------- ДЕМО-РЕЖИМ ----------
  // Та же логика, что в backend/Code.gs, но в localStorage.

  function rnd(n) {
    return Math.random().toString(36).slice(2, 2 + n);
  }

  function code4() {
    return String(Math.floor(1000 + Math.random() * 9000));
  }

  async function demo(p) {
    const reqs = store('os_mock_requests') || {};
    const r = reqs[p.id];

    switch (p.action) {
      case 'request': {
        const id = rnd(8);
        const parentRequired = p.grade === '8-9';

        reqs[id] = {
          id: id,
          door_id: p.door_id,
          slot: p.slot,
          nick: p.nick,
          grade: p.grade,
          lang: p.lang,
          token: rnd(12),
          parent_token: rnd(12),
          parent_required: parentRequired,
          host_status: parentRequired
            ? 'waiting_parent'
            : 'pending',
          code: '',
          reinvite: false,
          created: new Date().toISOString()
        };

        store('os_mock_requests', reqs);

        return {
          ok: true,
          id: id,
          token: reqs[id].token,
          parent_token: reqs[id].parent_token,
          parent_required: parentRequired,
          host_link: p.door_id === 'demo'
            ? 'host.html?id=' + id + '&k=' + DEMO_HOST_KEY
            : ''
        };
      }

      case 'status':
        if (!r || r.token !== p.token) {
          return { ok: false, error: 'not_found' };
        }

        return {
          ok: true,
          status: r.host_status,
          slot: r.slot,
          address: ['accepted', 'visited'].indexOf(r.host_status) >= 0
            ? 'Демо-адрес: ул. Примерная, 1'
            : '',
          code: r.host_status === 'accepted'
            ? r.code
            : ''
        };

      case 'parent_view':
        if (!r || r.parent_token !== p.t) {
          return { ok: false };
        }

        return {
          ok: true,
          door_id: r.door_id,
          slot: r.slot,
          nick: r.nick,
          status: r.host_status
        };

      case 'parent_confirm':
        if (!r || r.parent_token !== p.t) {
          return { ok: false };
        }

        r.host_status = 'pending';

        store('os_mock_requests', reqs);

        return { ok: true };

      case 'host_view':
        if (!r || p.k !== DEMO_HOST_KEY) {
          return { ok: false };
        }

        return {
          ok: true,
          request: {
            nick: r.nick,
            grade: r.grade,
            lang: r.lang,
            slot: r.slot,
            status: r.host_status,
            door_id: r.door_id
          }
        };

      case 'host_reply':
        if (!r || p.k !== DEMO_HOST_KEY) {
          return { ok: false };
        }

        if (p.decision === 'decline') {
          r.host_status = 'declined';
        } else {
          r.host_status = 'accepted';
          r.code = code4();

          if (p.new_time) r.slot = p.new_time;
        }

        store('os_mock_requests', reqs);

        return { ok: true };

      case 'visit_confirm':
        if (!r || p.k !== DEMO_HOST_KEY) {
          return { ok: false };
        }

        if (String(p.code) !== r.code) {
          return { ok: false, error: 'wrong_code' };
        }

        r.host_status = 'visited';

        store('os_mock_requests', reqs);

        return { ok: true };

      case 'reinvite':
        if (!r || p.k !== DEMO_HOST_KEY) {
          return { ok: false };
        }

        r.reinvite = true;

        store('os_mock_requests', reqs);

        return { ok: true };

      case 'event':
        return { ok: true };

      default:
        return { ok: false, error: 'unknown_action' };
    }
  }

  root.Api = {
    DEMO: DEMO,
    store: store,
    getData: getData,
    flushQueue: flushQueue,

    createRequest: async function (d) {
      const payload = Object.assign({ action: 'request' }, d);

      const res = await callOrQueue(payload);

      saveMine(payload, res);

      return res;
    },

    getStatus: function (id, token) {
      return call({
        action: 'status',
        id: id,
        token: token
      });
    },

    parentView: function (id, t) {
      return call({
        action: 'parent_view',
        id: id,
        t: t
      });
    },

    parentConfirm: function (id, t) {
      return call({
        action: 'parent_confirm',
        id: id,
        t: t
      });
    },

    hostView: function (id, k) {
      return call({
        action: 'host_view',
        id: id,
        k: k
      });
    },

    hostReply: function (id, k, decision, newTime) {
      return call({
        action: 'host_reply',
        id: id,
        k: k,
        decision: decision,
        new_time: newTime || ''
      });
    },

    visitConfirm: function (id, k, code) {
      return call({
        action: 'visit_confirm',
        id: id,
        k: k,
        code: code
      });
    },

    reinvite: function (id, k) {
      return call({
        action: 'reinvite',
        id: id,
        k: k
      });
    },

    // Анонимное событие: только направление,
    // ступень и тип — без идентификаторов.

    event: function (direction, step, type) {
      return callOrQueue({
        action: 'event',
        direction: direction,
        step: step || '',
        type: type
      });
    }
  };
})(this);
