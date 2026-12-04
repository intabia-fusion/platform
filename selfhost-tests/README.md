# Локальный self-host

Нужны Docker с Compose, Node.js 24, pnpm и OpenSSL. При первом запуске установите зависимости из корня репозитория.

```bash
pnpm install --frozen-lockfile
```

## Образы

`prepare.sh` запускает `pnpm docker` и собирает все образы с тестовым namespace, поэтому отдельный шаг не нужен. `pnpm docker:selfhost` собирает все образы репозитория в namespace `foundation-selfhost` тем же списком целей, что и `pnpm docker`, и запускает Compose с этим namespace; скачиваются только сторонние образы, `intabiafusion/elastic-plugins:8.19.1-slim` остаётся фиксированным. Обе команды используют один оверлей `selfhost-tests/docker-compose.self-host.yaml`, поэтому тестовый стенд проверяет то же окружение, что и установка.

Для `pnpm docker:selfhost` обязательны `LICENSE_PUBLIC_KEY` и `ADMIN_EMAILS`: без адреса в панель не войти, и Compose откажется запускаться. `PLATFORM_ADMIN_EMAILS` в этот оверлей больше не домешивается.

Community запускается с лимитом 10 мест для редактирования. Их получают активные аккаунты, созданные раньше других; остальные могут только читать. Создание аккаунтов не ограничено этим лимитом.

```bash
./selfhost-tests/prepare.sh
```

Для Corporate передайте нужное число мест для редактирования. Правила распределения мест и создания аккаунтов те же.

```bash
./selfhost-tests/prepare.sh 20
```

По умолчанию обычный вход по OTP выключен. Чтобы включить его, задайте `USE_OTP=true` перед командой. Вход администратора по OTP доступен независимо от этого флага. Коды входа и действий администратора доступны в Mailpit.

- Платформа: http://localhost:8083
- Mailpit: http://localhost:8025
- Администратор: `admin@selfhost`, пароль `1234`
- Администратор биллинга: `billing@selfhost.test`, пароль `billing-password`
- Владелец пространства: `owner@selfhost.test`, пароль `1234`
- Рабочее пространство: `selfhost-ws`

Стенд использует общий Compose-проект `sanity` и порты 5433 (PostgreSQL), 19093 (Kafka), 8083 (платформа) и 8025 (Mailpit). Обычный запуск заменяет контейнеры и удаляет тома проекта вместе со всеми данными.

Self-host хранит данные в томах `sanity_selfhost-*`. При каждом обычном запуске скрипт создаёт одну обычную учётную запись владельца `owner@selfhost.test` и пространство `selfhost-ws` в чистой базе. Редакцию, лимит и OTP можно менять при повторном запуске.

```bash
./selfhost-tests/prepare.sh --down
```

Команда останавливает контейнеры проекта `sanity`. Тома и данные сохраняются до следующего обычного запуска.

## Тесты self-host

Подготовьте стенд через `prepare.sh`, затем установите Chromium и запустите Playwright.

```bash
pnpm --dir selfhost-tests exec playwright install chromium
pnpm --dir selfhost-tests test
```

Сценарий ожидает один аккаунт на старте (`owner@selfhost.test`). Администраторы входят без учётных записей и доступа в пространство. Во время прогона он добавляет тестовые аккаунты в базу активного стенда.

Значения Playwright по умолчанию подходят для Community с выключенным OTP. Для Corporate задайте `SELFHOST_EDITION=Corporate` и укажите число мест в `SELFHOST_MAX_USERS`. Для стенда с OTP задайте `SELFHOST_USE_OTP=true`. Адреса и учётные данные можно передать через `SELFHOST_BASE_URL`, `SELFHOST_MAILPIT_URL`, `SELFHOST_ADMIN_EMAIL`, `SELFHOST_ADMIN_PASSWORD`, `SELFHOST_BILLING_EMAIL`, `SELFHOST_BILLING_PASSWORD`, `SELFHOST_OWNER_EMAIL` и `SELFHOST_OWNER_PASSWORD`. Подготовка стенда задаёт эти значения явно. В production Compose списки `ADMIN_EMAILS` и `BILLING_EMAILS` задают роли, а необязательные `ADMIN_PASSWORD` и `BILLING_PASSWORD` включают вход по паролю. При незаданном пароле доступен вход по OTP.
