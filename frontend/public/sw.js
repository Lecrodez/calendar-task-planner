self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.mode !== 'navigate' || request.url !== new URL('./', self.registration.scope).href) return;

  event.respondWith(fetch(request).catch(() => new Response(
    '<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Контур</title><body><main><h1>Нет подключения</h1><p>Подключись к сети и <a href="./">открой календарь снова</a>.</p></main></body></html>',
    { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } },
  )));
});
