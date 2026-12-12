
// match.js — собственная логика «ӨС»: подбор направления, лестница,
// ранжирование дверей, подстройка.
// Работает и в браузере (window.Match), и в Node (для тестов: node test.js).

(function (root) {
  const STEPS = 5;

  // 1. Подбор направления.
  // selected — массив id глаголов (3 штуки), adapt — поправки {глагол: число}
  // после «интересно / не моё».
  // s_d = сумма(v_i * w_di) / максимум по всем направлениям.

  function scoreDirections(data, selected, adapt) {
    adapt = adapt || {};

    const raw = data.directions.map(function (dir) {
      let sum = 0;
      const parts = [];

      Object.keys(dir.weights).forEach(function (verb) {
        const v = Math.max(
          0,
          (selected.indexOf(verb) >= 0 ? 1 : 0) + (adapt[verb] || 0)
        );

        const part = v * dir.weights[verb];

        if (part > 0) parts.push({ verb: verb, part: part });

        sum += part;
      });

      parts.sort(function (a, b) {
        return b.part - a.part;
      });

      return {
        dir: dir,
        raw: sum,
        because: parts.slice(0, 2).map(function (p) {
          return p.verb;
        })
      };
    });

    const max = Math.max.apply(
      null,
      raw.map(function (r) {
        return r.raw;
      })
    ) || 1;

    return raw
      .map(function (r) {
        return {
          id: r.dir.id,
          dir: r.dir,
          score: r.raw / max,
          because: r.because
        };
      })
      .sort(function (a, b) {
        return b.score - a.score;
      });
  }

  function daysBetween(a, b) {
    return (b - a) / 86400000;
  }

  // 2. Оценка одной двери: score = s_d * E * A * F * R * M

  function doorScore(door, sd, prefs, now) {
    now = now || new Date();

    // E — подходит ли по классу и языку
    const E = (
      door.grades.indexOf(prefs.grade) >= 0 &&
      door.langs.indexOf(prefs.lang) >= 0
    ) ? 1 : 0;

    if (door.status !== 'open') return 0;

    // A — есть ли свободный слот в ближайшие 14 дней
    // (0.5 = «по договорённости»)
    let A = 0.5;

    const future = (door.slots || []).filter(function (s) {
      const d = daysBetween(now, new Date(s.replace(' ', 'T')));
      return d >= 0 && d <= 14;
    });

    if (future.length > 0) A = 1;

    // F — свежесть проверки: 1 до 30 дней,
    // линейно до 0.5 к 90 дням
    const age = daysBetween(new Date(door.verified), now);
    const F = age <= 30
      ? 1
      : (age >= 90 ? 0.5 : 1 - 0.5 * (age - 30) / 60);

    // R — надёжность хозяина со сглаживанием
    const st = door.stats || { requests: 0, accepted: 0 };
    const R = (st.accepted + 1) / (st.requests + 2);

    // M — формат «с другом» подходит групповым дверям
    const M = (prefs.format === 'friend' && door.group) ? 1.2 : 1;

    return sd * E * A * F * R * M;
  }

  // 3. Лестница направления: 5 ступеней, на каждой —
  // двери по убыванию оценки или честный пробел.

  function buildLadder(data, dirId, sd, prefs, now) {
    // s_d одинаков для всех дверей направления:
    // он не меняет порядок, но не должен обнулять двери

    sd = sd > 0 ? sd : 0.01;

    const steps = [];

    for (let k = 1; k <= STEPS; k++) {
      const doors = data.doors
        .filter(function (d) {
          return d.direction === dirId && d.step === k;
        })
        .map(function (d) {
          return {
            door: d,
            score: doorScore(d, sd, prefs, now)
          };
        })
        .filter(function (x) {
          return x.score > 0;
        })
        .sort(function (a, b) {
          return b.score - a.score;
        })
        .map(function (x) {
          return x.door;
        });

      const gap = data.gaps.filter(function (g) {
        return g.direction === dirId && g.step === k;
      })[0] || null;

      steps.push({
        step: k,
        doors: doors,
        gap: doors.length ? null : gap
      });
    }

    return steps;
  }

  // Высота лестницы: сколько ступеней из 5
  // имеют хотя бы одну открытую дверь

  function ladderHeight(ladder) {
    return ladder.filter(function (s) {
      return s.doors.length > 0;
    }).length;
  }

  // 4. Подстройка: «интересно» = +1, «не моё» = -1;
  // mult = 2 после визита («хочу ещё»).

  function adaptOnFeedback(adapt, dir, sign, mult) {
    const next = Object.assign({}, adapt);

    Object.keys(dir.weights).forEach(function (verb) {
      next[verb] = (next[verb] || 0) +
        sign * 0.3 * (mult || 1) * dir.weights[verb];
    });

    return next;
  }

  const api = {
    STEPS: STEPS,
    scoreDirections: scoreDirections,
    doorScore: doorScore,
    buildLadder: buildLadder,
    ladderHeight: ladderHeight,
    adaptOnFeedback: adaptOnFeedback
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.Match = api;
  }
})(this);
