
// sw.js — сервис-воркер: сохраняет файлы приложения на телефоне,
// чтобы оно открывалось без интернета.

// Меняйте номер (os-v2, os-v3…), когда обновляете файлы
const CACHE = 'os-v1';

const FILES = [
  './',
  'index.html',
  'host.html',
  'parent.html',
  'style.css',
  'app.js',
  'match.js',
  'api.js',
  'manifest.json',
  'icon.svg',
  'i18n/ru.json',
  'i18n/kz.json',
  'data/doors.sample.json'
];

// Установка: кладём все файлы в кеш
self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) {
      return c.addAll(FILES);
    })
  );

  self.skipWaiting();
});

// Активация: удаляем старые версии кеша
self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(
        keys.filter(function (k) {
          return k !== CACHE;
        }).map(function (k) {
          return caches.delete(k);
        })
      );
    })
  );

  self.clients.claim();
});

// Запросы: сначала отдаём из кеша
// (быстро даже на медленном интернете),
// параллельно обновляем кеш.
// Запросы к серверу (другой адрес — Apps Script) не трогаем.

self.addEventListener('fetch', function (e) {
  const url = new URL(e.request.url);

  if (
    e.request.method !== 'GET' ||
    url.origin !== location.origin
  ) return;

  e.respondWith(
    caches.match(e.request, { ignoreSearch: true })
      .then(function (cached) {
        const network = fetch(e.request)
          .then(function (res) {
            const copy = res.clone();

            caches.open(CACHE).then(function (c) {
              c.put(e.request, copy);
            });

            return res;
          })
          .catch(function () {
            return cached;
          });

        return cached || network;
      })
  );
});
