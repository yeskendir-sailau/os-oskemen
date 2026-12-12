
// test.js — проверка логики без браузера: node test.js

const fs = require('fs');
const Match = require('./match.js');

const data = JSON.parse(
  fs.readFileSync('data/doors.sample.json', 'utf8')
);

const results = Match.scoreDirections(
  data,
  ['code', 'build', 'explain'],
  {}
);

console.log('Топ-3:', results.slice(0, 3).map(function (r) {
  return r.id + ' ' + r.score.toFixed(2);
}).join(', '));

console.log('Потому что:', results[0].because.join(', '));

const prefs = {
  grade: '10-11',
  lang: 'ru',
  format: 'alone'
};

const ladder = Match.buildLadder(
  data,
  'it',
  results[0].score,
  prefs,
  new Date('2026-12-13')
);

console.log(
  'Высота лестницы IT:',
  Match.ladderHeight(ladder),
  'из 5'
);

ladder.forEach(function (s) {
  console.log(
    'Ступень ' + s.step + ':',
    s.doors.map(function (d) {
      return d.id;
    }).join(', ') || (s.gap ? 'пробел' : 'пусто')
  );
});

const adapt = Match.adaptOnFeedback(
  {},
  data.directions[0],
  -1,
  1
);

const after = Match.scoreDirections(
  data,
  ['code', 'build', 'explain'],
  adapt
);

console.log('После «не моё» для IT:', after.slice(0, 3).map(function (r) {
  return r.id + ' ' + r.score.toFixed(2);
}).join(', '));
