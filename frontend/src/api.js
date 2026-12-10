const messages = {
  'invalid email or password': 'Неверная почта или пароль.',
  'email already in use': 'Аккаунт с такой почтой уже есть.',
  'valid email and username are required': 'Проверь почту и имя.',
  'title is required': 'У задачи должно быть название.',
  'title is too long': 'Сократи название задачи.',
  'description is too long': 'Сократи описание задачи.',
  'category not found': 'Эта категория недоступна.',
  'category color must match #rrggbb': 'Укажи цвет в формате #RRGGBB.',
  'task not found': 'Задача больше не доступна.',
  'start_at and end_at are required': 'Укажи начало и конец задачи.',
  'end_at must be after start_at': 'Конец должен быть позже начала.',
};

export async function request(path, { method = 'GET', body, token, signal } = {}) {
  const headers = new Headers({ Accept: 'application/json' });
  if (token) headers.set('Authorization', 'Bearer ' + token);
  if (body !== undefined) headers.set('Content-Type', 'application/json');

  let response;
  try {
    response = await fetch('/api' + path, {
      method, headers, signal, credentials: 'same-origin', body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new Error('Не удалось связаться с сервером. Проверь, запущен ли Go.', { cause: error });
  }

  if (!response.ok) {
    const detail = (await response.text()).trim().toLowerCase();
    const passwordRule = /^password must be at least (\d+) characters and at most 1024 bytes$/.exec(detail);
    const message = (passwordRule && ('Проверь длину пароля: минимум ' + passwordRule[1] + ' символов, максимум 1024 байта.')) ||
      messages[detail] || (response.status >= 500
      ? 'Сервер недоступен. Проверь, запущен ли Go, и попробуй ещё раз.'
      : 'Не удалось выполнить запрос. Проверь данные и попробуй ещё раз.');
    throw Object.assign(new Error(message), { status: response.status });
  }
  return response.status === 204 ? null : await response.json();
}
