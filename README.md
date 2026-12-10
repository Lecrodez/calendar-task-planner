# 4box — планировщик задач

4box объединяет список входящих задач, матрицу приоритетов и календарь. Сервер написан на Go, интерфейс — на React, данные хранятся в PostgreSQL.

Команды ниже рассчитаны на PowerShell. Если раздел не говорит иначе, запускай их из корня репозитория.

## Быстрый запуск через Docker

Понадобятся Docker с Compose и Git. Создай файл `.env` в корне проекта.

```dotenv
POSTGRES_PASSWORD=replace_with_your_password
JWT_SECRET=replace_with_base64_key
ACCESS_TOKEN_TTL=15m
REFRESH_TOKEN_TTL=168h
```

Выбери свой пароль PostgreSQL. Для примера конфигурации подойдёт случайный пароль из букв и цифр, поскольку Compose подставляет его в URL подключения. Чтобы получить ключ JWT, выполни команды ниже и скопируй результат в `JWT_SECRET`.

```powershell
$key = New-Object byte[] 32
$rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
$rng.GetBytes($key)
$rng.Dispose()
[Convert]::ToBase64String($key)
```

Примени миграции и дождись успешного завершения Goose. Затем собери и запусти приложение.

```powershell
docker compose run --rm migrate -dir /migrations up
$env:BUILD_VERSION = git rev-parse --short HEAD
docker compose up -d --build api frontend
```

Открой [4box на localhost:5173](http://localhost:5173) и создай аккаунт. API доступен на порту `8080`.

```powershell
curl.exe http://localhost:8080/health
curl.exe http://localhost:8080/version
docker compose ps
docker compose logs -f api
```

`/health` возвращает `ok`, а `/version` — версию, записанную при сборке API. Dockerfile сам вызывает `go build -ldflags` и передаёт туда `BUILD_VERSION`. Если переменная пустая, версия будет `dev`.

После изменения кода обнови хеш и повтори `docker compose up -d --build api frontend`. После добавления миграции сначала снова запусти Goose. Для остановки контейнеров используй `docker compose stop`. Данные PostgreSQL сохраняются в томе `postgres_data`.

## Локальная разработка

Понадобятся Go из [go.mod](go.mod), Node.js 22, PostgreSQL и Goose. Создай базу в локальном PostgreSQL и укажи её адрес в `DATABASE_URL`. Сервис PostgreSQL из Compose доступен внутри Docker-сети. Для команд этого раздела используй PostgreSQL, доступный с хоста.

```powershell
$env:DATABASE_URL = 'postgresql://planner:your_password@localhost:5432/calendar_task_planner?sslmode=disable'
goose -env none -dir migrations postgres $env:DATABASE_URL up
```

Сервер прочитает `JWT_SECRET` и настройки TTL из корневого `.env`. Запусти его с хешем текущего коммита через `-ldflags`.

```powershell
$revision = git rev-parse --short HEAD
go run -ldflags "-X main.version=$revision" ./cmd
```

Для обычного запуска с версией `dev` достаточно `go run ./cmd`. Адрес API по умолчанию — `localhost:8080`. Его можно изменить через `HTTP_ADDR`.

Во втором терминале запусти фронтенд.

```powershell
cd frontend
npm ci
npm run dev
```

Открой [4box на 127.0.0.1:5173](http://127.0.0.1:5173). Vite передаёт запросы `/api` на `http://localhost:8080`. Для другого адреса API задай `PLANNER_API_TARGET` перед запуском Vite.

## Проверки

```powershell
go test ./...
go vet ./...
```

Для интеграционных тестов задай `TEST_DATABASE_URL` с адресом отдельной тестовой базы PostgreSQL. Тесты сами применяют миграции во временных схемах. Без этой переменной проверки, которым нужен PostgreSQL, пропускаются.

```powershell
cd frontend
npm run lint
npm run build
```
