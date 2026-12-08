# Love - виртуальный офис и митинги

Как подсистема устроена и работает сейчас. Описывает текущее поведение, планов работ здесь нет.

> Сверено с кодом: коммит 981725c7ee, 2026-09-23.

Карта фич -> файл (что появилось после этого документа: телеметрия звонков, надёжность записи/очереди, lazy-load офисных данных) - [office-meetings.md](features/office-meetings.md).

RSVP календаря - в [calendar-rsvp.md](calendar-rsvp.md).

## Содержание

1. [Карта кода](#1-карта-кода)
2. [Модель данных](#2-модель-данных)
3. [Безопасность](#3-безопасность)
4. [Жизненный цикл митинга](#4-жизненный-цикл-митинга)
5. [Подключение](#5-подключение)
6. [Присутствие в комнатах](#6-присутствие-в-комнатах)
7. [Invite / Knock](#7-invite--knock)
7a. [Запланированные и постоянные митинги](#7a-запланированные-и-постоянные-митинги)
8. [Гости](#8-гости)
9. [Запись и транскрипция](#9-запись-и-транскрипция)
10. [Исправленные дефекты](#10-исправленные-дефекты)
11. [Тесты](#11-тесты)
12. [QA-сценарии](#12-qa-сценарии)

---

## 1. Карта кода

Полная и актуальная таблица пакетов (включая то, что добавилось позже: `plugins/love-assets`, `packages/audio-dsp`, `services/ai-bot/pod-ai-bot`, `models/recorder`, `models/media`) - [office-meetings.md](features/office-meetings.md). Для навигации по разделам ниже нужны только: `plugins/love` (типы, `getFreeRoomPlace`, `parseRoomName`, дефолтные комнаты), `plugins/love-resources` (клиент: сторы, `meetings.ts`, `invites.ts`, `liveKitClient.ts`, `loveClient.ts`, Svelte-компоненты), `models/love` (модель классов, миграции), `server-plugins/love-resources` (триггеры `OnUserMeetingInvite`, `OnEventUpdate`, `RoomInfo`), `services/love` (HTTP-сервис: `/getToken`, `/webhook`, ссылки и пароли митингов, гости, записи, polling, биллинг), `services/ai-bot/love-agent` (транскрипция).

---

## 2. Модель данных

### 2.1 Room / Office

`plugins/love/src/types.ts`, домен `DOMAIN_LOVE`.

- `Room extends Doc`: `name`, `type` (Video/Audio/Reception), `floor`, `width`, `height`, `x`, `y`, `language`, `startWithTranscription`, `startWithRecording`, `startPrivate`, `description`.
- `Office extends Room`: `person: Ref<Person> | null`.

Комната - слот на этаже. Митинг в ней - отдельный документ. Дефолтная раскладка (`createDefaultRooms`): 12 офисов **2x1**, All hands 9x3, две Meeting Room 4x3, две Voice Room 4x3.

### 2.2 MeetingMinutes

`MeetingMinutes extends Space`, домен `DOMAIN_SPACE`. От `Space`: `name`, `description`, `private`, `archived`, `members`, `owners`. Своё: `status`, `roomId`, `descriptionRef`, `summary`, `meetingEnd`, `transcriptionState`, `recordingState`, `language`, `startWithRecording`, `startWithTranscription`, счётчики `transcription`/`messages`/`attachments`/`recordings`.

Привязка сессии к источнику (`plugins/love/src/types.ts:246`):

| Поле | Смысл |
|---|---|
| `eventId` | мастер-событие серии; `undefined` у ad-hoc митинга |
| `meeting` | `Ref<PermanentMeeting>` - аналог `eventId` для постоянных митингов |
| `occurrence` | `originalStartTime` вхождения, к которому пришпилена сессия, а не фактический старт: перенесённое вхождение остаётся сшитым с историей серии |

`MeetingStatus`:

| Значение | Имя | Смысл |
|---|---|---|
| 0 | `Active` | LiveKit-комната существует, идёт митинг |
| 1 | `Finished` | Терминальное. Фильтруется из клиентского стора `meetings` |
| 2 | `Pending` | Документ создан клиентом, LiveKit-комната ещё не стартовала |

Статуса `Scheduled` больше нет: сессия запланированного митинга не существует,
пока не открылось окно вхождения - её создаёт `resolveSession` (§7a).

До миграции `meeting-minutes-to-space` жил в `DOMAIN_MEETING_MINUTES` как `AttachedDoc` c `title`/`attachedTo`. Миграция переносит в `DOMAIN_SPACE` (`title -> name`, `attachedTo -> roomId`) и чинит `space` у `PendingRecording`, `ActivityMessage`, `Attachment`. Класс `LegacyMeetingMinutes` оставлен как якорь домена.

Класс `MeetingInfo` и `RoomAccess` (`Open`/`Knock`/`DND`) удалены. Активные митинги определяются через `ParticipantInfo`, knock переехал на флаг `room?` у `UserMeetingInvite`.

### 2.3 ParticipantInfo

Домен `DOMAIN_TRANSIENT`, замаплен на адаптер `InMemory` (`server/server-pipeline/src/pipeline.ts`, `[DOMAIN_TRANSIENT]: 'InMemory'`) - **живёт только в памяти транзактора**, TTL-миксина нет.

Поля: `person`, `name`, `meeting`, `room`, `x`, `y`, `sessionId`, `account`, `kind`.

**Инварианты:**

- Клиент **никогда** не создаёт, не меняет и не удаляет `ParticipantInfo`. Создание - webhook `participant_joined`, удаление - `participant_left`, место на сетке считает сервер (`getFreeRoomPlace` в `upsertParticipantFromLiveKit`).
- `sessionId` - **LiveKit participant sid**, собственность сервера. Именно по нему `upsertParticipantFromLiveKit` находит строку, а `removeParticipantFromLiveKit` её удаляет.
- Из этого следует: пока webhook нового подключения не пришёл, `myInfo` на клиенте всё ещё описывает **прошлый** митинг. Любое решение по нему (например "нас вынесло из комнаты" в `ControlExt.svelte`) обязано сверять `sessionId` с текущим `localParticipant.sid`.

### 2.4 UserMeetingInvite

Домен `DOMAIN_TRANSIENT` + миксин `TransientTTL { ttl: 30 }` (`models/love/src/index.ts`).

| Поле | Тип | Назначение |
|---|---|---|
| `kind` | `'invite-request' \| 'invite-response'` | request - в `PersonSpace(from)`; response - в `PersonSpace(to)`, создаётся триггером |
| `from` | `Ref<Person>` | Отправитель |
| `to` | `Ref<Person>` | Получатель. Для knock заполняется триггером (owner митинга) |
| `meeting?` | `Ref<MeetingMinutes>` | Митинг уже существует (A1, Б после accept) |
| `room?` | `Ref<Room>` | Только knock - комната, в которую стучимся |
| `status` | `'pending' \| 'accepted' \| 'declined'` | Синхронизируется request <-> response триггером |
| `acceptedSessionId?` | `string` | sessionId вкладки, нажавшей accept. Multi-tab guard |

### 2.5 Связь с календарём

- `MeetingEventLink extends Event` - миксин на `calendar.class.Event`
  (`plugins/love/src/types.ts:171`). Настройки митинга живут **на мастер-событии
  серии**, а не на сессии:

  | Поле | Смысл |
  |---|---|
  | `type` | `Video`/`Audio`; раньше бралось из `Room.type` |
  | `linkId` | shortId постоянной ссылки; отсутствует, пока ссылку не выдали |
  | `linkVersion` | бамп отзывает предыдущую ссылку: новый payload - новый shortId |
  | `meetingAccess` | политика доступа, см. §7a |
  | `private`, `language`, `startWithRecording`, `startWithTranscription` | параметры будущих сессий |
  | `reminderBefore` | за сколько до вхождения напоминать (мс); `0` выключает, отсутствие - 15 минут по умолчанию |
  | `permanentMeeting` | ссылка на `PermanentMeeting`, созданную вместе с серией: переименование одной переименовывает другую |

- `MeetingSchedule extends Schedule` (миксин): `room`. **`calendar.class.Schedule`
  - это booking-page** (`availability`, `meetingDuration`, `meetingInterval`), а не рекуррентность. Рекуррентность живёт в `ReccuringEvent { rules, exdate, rdate }` + `ReccuringInstance { recurringEventId, originalStartTime, virtual }`; инстансы разворачиваются на клиенте через `getAllEvents` и не персистятся. Поле `meetingId`, объявленное в модели (`models/love/src/index.ts:418`), пока не пишется никем - это место под встречу, созданную из booking-расписания (бэклог).
- Создание: `createMeeting` в `plugins/love-resources/src/utils.ts` (`DocCreateFunction`, фаза `post`) вешает миксин на мастер-событие. Сессия **не создаётся заранее** - её открывает `resolveSession`, когда наступает вхождение (§7a).
- Триггер `OnEventUpdate` (`server-plugins/love-resources/src/index.ts`) при сдвиге Event досыпает участников в живые сессии серии. Переопределение одного вхождения (`ReccuringInstance`) правит только свою сессию - она найдена по `occurrence === originalStartTime`; мастер правит все живые сессии сразу, их может быть две, когда затянувшийся митинг заходит на старт следующего.
- Отмена и удаление (там же, `finishLiveSessions`):
  - удаление мастера серии завершает все её живые сессии, удаление копии участником - ничего (мастер отличён по `access === 'owner'`);
  - отмена **одного вхождения** календарь делает не через `exdate`, а заменой вхождения копией с `isCancelled: true` (`deleteRecHandler`, `plugins/calendar-resources/src/index.ts:87`) - это приходит как `TxCreateDoc`, а не как правка серии; сессия этого вхождения (найдена по `eventId` + `occurrence`) завершается, остальные вхождения работают;
  - удаление `PermanentMeeting` завершает живые сессии по ссылке `meeting`, иначе комната остаётся занятой митингом, которого больше нет.
- Триггер - это модельный документ: функция в серверном плагине без `serverCore.class.Trigger` не вызывается вообще, а воркспейс не получает новые модельные документы сам. Поэтому у каждой новой триггер-функции должна быть регистрация (`models/server-love/src/index.ts`) и шаг миграции (`models/server-love/src/migration.ts`, операция `serverLoveOperation`).

### 2.6 PermanentMeeting

`PermanentMeeting extends Space` (`plugins/love/src/types.ts`) - **единственный документ любой встречи**, постоянной и разовой: `type`, `language`, `startWithRecording`, `startWithTranscription`, `linkId`, `linkVersion`, `meetingAccess`, `repeatEvery`, `reminderBefore`, `group`, `order`, `startDate`, `duration`, `room`. Открыт всегда, ждать вхождения не нужно. Сессии (`MeetingMinutes`) ссылаются на него через `meeting`, как на серию через `eventId`.

Списки раздела «Встречи» и вкладки «Группы» читают только этот класс, поэтому любая встреча обязана быть документом: разовая встреча больше не создаётся как голое событие календаря (`createOneOffMeeting` пишет `PermanentMeeting` с `calendar: false`, `startDate`, `duration` и `room`). `Event` создаётся только тогда, когда встреча заводится из планировщика: тогда документ получает серию, а миксин - обратную ссылку `permanentMeeting`. Миграция `event-meeting-to-permanent` (`models/love/src/migration.ts`) заводит документы для старых событий-встреч.

`startDate` / `duration` (мс) - начало и длина встречи без серии: у разовой встречи больше нет события, из которого читалось бы время, а `startDate` постоянной без серии читает колонка «Следующая встреча». `room` - комната, в которой идёт разовая встреча (у постоянной пусто: её сессии идут в служебной комнате workspace).

`repeatEvery` (мс) - как часто команда собирается собираться; задаётся в окне создания/настроек (§7a.7) и больше нигде. Сессии по нему **не открываются**: вход в комнату - единственный источник сессии.

`reminderBefore` (мс) - за сколько напоминать о вхождении; `0` - молчать, отсутствие - дефолт 15 минут (§7a.5). Значение дублируется на миксине серии: напоминание читает `MeetingEventLink`.

`group?: Ref<MeetingGroup>` и `order?: number` - положение в списке раздела «Группы». `MeetingGroup` (`name`, `order`) - обычный документ `core.class.Doc` в домене `DOMAIN_LOVE`, не `Space`: группа - это порядок строк, а не контейнер прав.

Серия встречи живёт отдельно и ищется по обратной ссылке `MeetingEventLink.permanentMeeting`; `MeetingSchedule.meetingId` объявлен, но не пишется.

---

## 3. Безопасность

`MeetingMinutes` - это `Space`, поэтому работает общий `spaceSecurity.ts`.

| Действие | Условие | Результат |
|---|---|---|
| Создать приватный space с `owners: [я]` | - | OK |
| Создать приватный space с `owners: [другой]` | - | `Only owners can create private spaces` |
| Создать приватный space с `owners: []` | - | отказ |
| Создать публичный space | - | OK (намеренно) |
| Сменить `private` | я не в `owners` | `Only owners can change space privacy` |
| Сменить `owners` (set/$push/$pull) | я не в `owners` | `Only owners can change space owners` |
| Сменить `members` приватного space | я не в `owners` | `Only owners can change members of private spaces` |
| `$pull: { members: я }` (self-leave) | я в `members`, не owner | OK |
| `$pull: { members: { $in: [я, X] } }` | я не в `owners` | `Only owners can change members of private spaces` |
| `$push: { members: я }` в `autoJoin` space | я не в `owners` | OK |
| Любые изменения space с `owners.size === 0` | - | OK (legacy) |

Системный аккаунт и `AccountRole.Owner` обходят проверки. Фильтрация `findAll` выполняется в PostgreSQL-адаптере по аккаунту сессии; `searchFulltext` получает явный список разрешённых space.

`ensurePerson` атомарен (`ON CONFLICT DO NOTHING` + откат orphan-person); Mongo как backend AccountDB не поддерживается. `OnEmployeeCreate` сериализует создание `PersonSpace` через `control.withScope`, поэтому дублей при параллельной регистрации нет.

`pods/server/src/rpc.ts` маппит `PlatformError` в HTTP-коды (`BadRequest -> 400`, `Unauthorized -> 401`, `Forbidden -> 403`, `NotFound -> 404`, прочее -> 500).

---

## 4. Жизненный цикл митинга

```
        client createMeetingDocument            LiveKit room_started
  (нет) --------------------------> Pending -----------------------> Active
                                                                       |
   resolveSession в окне вхождения                                     | room_finished
  (нет) --------------------------> Pending --(тот же путь)--> Active -+---> Finished
```

- `activateMeeting` (`services/love/src/workspaceClient.ts`) отказывается поднимать `Finished` обратно.
- `finishMeeting` - терминальный переход: `Finished` + `meetingEnd`; повторный finish (webhook `room_finished`, затем polling) сохраняет первый `meetingEnd`. Re-arm убран вместе со статусом `Scheduled`: сессия покрывает одну встречу, следующее вхождение серии открывает новую. Затем чистит все `ParticipantInfo` митинга и pending-инвайты.
- `checkUnfinishedMeetings` завершает `Active`/`Pending` митинги без LiveKit-комнаты старше `UNFINISHED_MEETING_GRACE_MS = 60s`.

### 4.1 Создание документа

`createMeetingDocument` в `plugins/love-resources/src/meetings.ts` - `client.apply()` c `notMatch(MeetingMinutes, { roomId, status: { $in: LIVE_MEETING_STATUSES } })`, затем `createDoc` со `status: Pending`. При провале `notMatch` или исключении - переиспользует найденный митинг. Ретрай через 250 мс.

---

## 5. Подключение

### 5.1 Точки входа

| Точка входа | Код | Что делает |
|---|---|---|
| Клик по комнате -> Connect/Start | `EditRoom.svelte`, `connect()` | Ищет митинг по `roomId` в сторе, иначе `createMeeting(room)` |
| Панель MeetingMinutes -> Join/Start | `EditMeetingMinutes.svelte` | `joinMeeting(object)` |
| `RoomPopup` | `RoomPopup.svelte` | `createMeeting(room, meeting)` |
| Клик по аватару в офисе | `PersonActionPopup.svelte` | `createMeeting(room)` -> invite |
| Принятый invite / knock | `invites.ts` | `joinOrCreateMeetingByInvite` |
| Гостевая ссылка | `GuestMeetingApp.svelte` -> `/guestJoin` | Отдельный путь |
| Reconnect после refresh | `meetings.ts`, `reconnectToCurrentMeeting` | По якорю в `sessionStorage` |

### 5.2 `connectToMeeting` (`meetings.ts`)

1. Отказ для `AccountRole.ReadOnlyGuest`.
2. Уже в этом митинге - выход; в другом - `leaveMeeting()`.
3. `currentMeeting = mm._id`, резолв `Room`.
4. `navigateToOfficeDoc(mm)`.
5. `loveClient.getRoomToken(mm)` -> POST `/getToken`.
6. `myConnectingSessionId.set(sessionId)`.
7. `liveKitClient.connect(wsURL, token, withVideo)`.
8. `navigateToMeetingMinutes(mm)`, сброс connecting-флага, `rememberActiveMeeting(mm._id)` в `sessionStorage`.

`ParticipantInfo` в этом потоке клиент не трогает: строку создаёт сервер по `participant_joined`.

### 5.3 `/getToken` (`services/love/src/main.ts`)

1. `decodeMeetingToken` - `meetingId` из body, workspace из платформенного токена.
2. Доступ: `private` митинг и аккаунт не в `members` -> 403. Исключение - системный аккаунт и `AccountRole.Owner`.
3. `listRooms([roomName])`, `roomName = ${workspaceUuid}_${meetingId}`. Нет комнаты -> `createRoom` с `departureTimeout: config.DepartureTimeoutSec` (по умолчанию 20с, `services/love/src/config.ts`), метаданными `{projectKey, workspaceId, meetingId}` и agent-dispatch.
4. `createToken`: `identity = person._id`, `metadata = {x, y}`, `ttl: 10m`.

`x`/`y` отправляются только если пользователь кликнул конкретную ячейку этажа (стор `selectedRoomPlace`); иначе поля отсутствуют и место выбирает сервер.

### 5.4 Reconnect после refresh

`sessionStorage['love.activeMeeting']` - якорь, который ставит `connectToMeeting` и снимает `leaveMeeting`. Он же даёт multi-tab guard: у каждой вкладки свой `sessionStorage`. `reconnectToCurrentMeeting` срабатывает только при наличии якоря, отсутствии активного/идущего коннекта и статусе митинга `Active`/`Pending`.

### 5.5 Выход и каскад

- `leaveMeeting` (`meetings.ts`) - только `liveKitClient.disconnect()`.
- `participant_left` -> `removeParticipantFromLiveKit`.
- Если ушедший - владелец офиса, сервер делает `RoomServiceClient.deleteRoom`, LiveKit отключает остальных, каждый получает свой `participant_left`.
- `room_finished` -> `finishMeeting`.

### 5.6 Reconciliation (`services/love/src/polling.ts`)

Каждые `intervalMs`:

- `listRooms` по проекту;
- на комнату: биллинг, `reconcileParticipantsWithDatabase` (удаляет PI, которых нет в LiveKit или чей `sessionId` мёртв), `reconcileParticipants` (диффит текущих LiveKit-участников с базой, не с in-memory снимком прошлого цикла - кэш переживает рестарт транзактора "помня" всех, а строк в базе уже нет - и досоздаёт PI для участника LiveKit, у которого нет строки);
- `checkUnfinishedMeetings` для накопленных workspace;
- раз в час `cleanupOrphanedParticipantInfos` / `cleanupOrphanedPendingRecordings`;
- LiveKit недоступен дольше `LIVEKIT_OUTAGE_MS = 5 минут` и подряд `LIVEKIT_OUTAGE_FAILURES = 5` неудачных опросов -> **один раз** `drainAllActiveMeetings()`, завершающий все Active/Pending митинги всех известных workspace.

Цикл планируется через `setTimeout` (не `setInterval`): три подряд пустых прохода (`ourRooms.length === 0`) переводят интервал на `IDLE_INTERVAL_MS = 60s`, а `wakeUp()` из webhook-хендлера сбрасывает back-off. Флаг `polling` не даёт `wakeUp` запустить второй цикл поверх идущего. Back-off процесс-локальный: webhook будит только ту реплику, которая его приняла.

`reconcileParticipantsWithDatabase` удаляет PI по отсутствию identity в LiveKit и по мёртвому `sessionId` - строка, чей `participant_left` потерян, пока человек уже перезашёл под новым sid, иначе остаётся призрачным местом.

---

## 6. Присутствие в комнатах

### 6.1 Поток

1. LiveKit -> `participant_joined` -> `/webhook` -> очередь `LoveQueue` (партиции по workspace) -> `WebhookProcessor.handleJoinLeave`.
2. `parseParticipantMetadata(participant.metadata)` -> `{x?, y?}`.
3. `upsertParticipantFromLiveKit` (`workspaceClient.ts`): ищет PI по `{person, meeting, sessionId}`; дубликаты удаляет; нашёл - `update`; не нашёл - `getFreeRoomPlace(...)` и `createDoc`.
4. Клиент: `statusQuery` на `love.class.ParticipantInfo` -> `filterParticipantInfo` (дедуп по `person`) -> `RoomPreview` рендерит сетку `room.height` x `room.width + extraRow`, в ячейке - первый PI с такими координатами.

### 6.2 Правила размещения (`getFreeRoomPlace`, `plugins/love/src/utils.ts`)

- Свой офис -> всегда `(0,0)`.
- `pref` принимается только если попадает в сетку комнаты и ячейка свободна.
- Иначе скан `y` в `[0, height)`, `x` в `[0, width)`; ячейка `(0,0)` офиса зарезервирована за владельцем.
- Комната заполнена -> overflow по **x** (`x >= width`). Расти по `y` нельзя: `RoomPreview` расширяет сетку дополнительными колонками, но не строками.

### 6.3 Что делает `RoomPreview`

- `prepareInfo` разводит участников с совпавшими координатами по свободным ячейкам, при переполнении - в overflow-колонки.
- `calcExtraRows` считает число дополнительных колонок; колонки под overflow рендерятся всегда, дополнительная пустая колонка для "встать сюда" - только под курсором.
- `(0,0)` офиса показывает аватар владельца, пока там нет `ParticipantInfo`.
- разведённые координаты пишутся обратно в БД, иначе каждый браузер рисует свою раскладку: писателем выступает **создатель митинга** (`meeting.createdBy` против `getCurrentAccount().socialIds`), запись идёт через `apply()` + `notMatch` по целевой ячейке, overflow-ячейки не пишутся.
- `busyPersons` - участники, чей митинг отсутствует в нашем сторе `meetings` (нет доступа): показываются с бейджем Busy без названия митинга.

---

## 7. Invite / Knock

### 7.1 Heartbeat и TTL

- `TransientTTL = 30s`. Любая CUD-операция по документу сбрасывает TTL на сервере (`foundations/server/packages/middleware/src/transient.ts`); по истечении middleware шлёт `TxRemoveDoc` + broadcast.
- **Heartbeat 15s** от sender: no-op `TxUpdateDoc invite-request`. Триггер проксирует update в invite-response, TTL обоих сбрасывается. Один пропущенный тик переживается.
- Закрыли вкладку -> heartbeat встал -> через 30s оба документа умирают.
- TTL - safety net. Основной cleanup делает клиент, наблюдая accept/decline.

### 7.2 Сценарий A1: зовём в существующий митинг

1. **caller** `$push` получателя в `meeting.members` (если owner или митинг не private), затем `createDoc invite-request { from, to, meeting, status: 'pending' }`.
2. **Триггер** -> `createDoc invite-response` в `PersonSpace(to)` + `CreateNotificationAction(InvitingYou)` (persistent common-уведомление, missed-call индикатор; создаёт его `services/notifications`, см. [features/notifications.md](features/notifications.md)).
3. **recipient** Accept -> `updateDoc invite-response { status: 'accepted', acceptedSessionId }`.
4. **Триггер** -> `removeDoc invite-response` + sync `invite-request`.
5. **caller** видит `accepted` -> `removeDoc invite-request`.
6. **recipient** во вкладке с совпавшим `acceptedSessionId` -> `connectToMeeting`.

### 7.3 Сценарий A2: митинга ещё нет

Шаги 1-4 те же, `meeting: undefined`.

5. **caller** сам `createDoc MeetingMinutes` в своём офисе (`members: [caller, recipient]`, `owners: [caller]`), подключается, `removeDoc invite-request`.
6. **recipient** ведёт live-query `MeetingMinutes { status, roomId: <офис caller>, members: {$all:[me, from]} }` и подключается, как только увидит.

**Tie-breaker:** митинг создаёт только caller. Гонки за `createDoc` нет.

### 7.4 Сценарий Б: knock в private митинг

1. **knocker**: `createDoc invite-request { from: me, to: me, room: roomId, status: 'pending' }`. Поле `to` здесь - заглушка.
2. **Триггер** (`room !== undefined`): найти `MeetingMinutes { roomId, status: {$in:[Active,Pending]}, private: true }` = M; на каждого `owner in M.owners` (fallback `M.members`) создать `invite-response` + нотификацию.
3. **Любой owner** Accept -> `updateDoc invite-response { status: 'accepted', acceptedSessionId }`.
4. **Триггер**: auth-check `actor in M.owners`; `$push knocker -> M.members`; удалить этот и все sibling-response; sync `invite-request { accepted, meeting: M._id }`.
5. **knocker** видит `accepted` + `meeting` -> `connectToMeeting(M)` -> `removeDoc invite-request`.
6. **Decline:** один owner - удаляется только его response; последний - sync `invite-request { declined }` -> toast -> `removeDoc`.

### 7.5 Инварианты

- **Cancel (sender)**: `removeDoc invite-request` -> триггер сносит все связанные response.
- **Accept**: триггер удаляет response сразу и синхронизирует request.
- **Только caller создаёт meeting** в A2.
- **`acceptedSessionId`** обязателен для multi-tab guard.
- **Persistent missed-call notification** не удаляется при cancel/expire/decline.
- **Multi-owner knock**: один request -> N response; после accept остальные снимаются.

### 7.6 Триггер `OnUserMeetingInvite`

`server-plugins/love-resources/src/index.ts`. Ветки:

- `TxCreateDoc invite-request` c `room` - knock, fanout по owner-ам;
- `TxCreateDoc invite-request` без `room` - одиночный invite-response;
- `TxRemoveDoc invite-request` - cancel, снести все response;
- `TxUpdateDoc invite-request` - heartbeat-proxy, no-op update по каждому response;
- `TxUpdateDoc invite-response { accepted | declined }` - см. сценарии выше.

Каждый снесённый триггером response (cancel, accept, decline) уходит на телефоны получателя как `call-cancel` (`queueCallCancels`), а нотификация несёт `call` для push входящего звонка - [features/notifications.md](features/notifications.md), п.5.

Триггер **не** создаёт `MeetingMinutes` и **не** пушит members при обычном invite - это делает клиент-caller.

### 7.7 Клиентская сторона

`plugins/love-resources/src/invites.ts`:

- universal heartbeat 15s для всех своих pending `invite-request`;
- `outgoingInvitesStore` - `kind === 'invite-request' && from === me`;
- `incomingInvitesStore` - `invite-response && to === me && room === undefined && pending`;
- `knockingInvitesStore` - `invite-response && to === me && room !== undefined && pending`;
- `checkAndJoinIfRecipientJoined` - watcher отправителя;
- `checkAndJoinIfRecipientAccepted` - watcher получателя.

UI: `OutgoingInvitePopup`, `IncomingInvitePopup`, `InviteButton` (лейблы `YouInvite` / `KnockingTo` / `KnockingLabel`), `KnockingList` (pending knock-и в виджете владельца), `AwaitingMeetingPopup` (A2, "Waiting for ..."), кнопка Knock в `EditRoom.svelte`.

---

## 7a. Запланированные и постоянные митинги

### 7a.1 Сессии нет, пока не наступило вхождение

Запланированный митинг - это мастер-событие календаря с миксином
`MeetingEventLink`. `MeetingMinutes` для него **не создаётся заранее**: сессию
открывает `WorkspaceClient.resolveSession`
(`services/love/src/workspaceClient.ts:724`) в момент, когда кто-то приходит по
ссылке или жмёт Join.

Окно вхождения (`plugins/love/src/utils.ts:287`):

| Константа | Значение | Смысл |
|---|---|---|
| `SCHEDULED_JOIN_LEAD_MS` | 15 мин | насколько раньше старта можно войти |
| `SCHEDULED_MEETING_WINDOW_MS` | 4 ч | насколько долго вхождение считается идущим |

`resolveOccurrence` возвращает `current` (окно открыто) и `next` (когда
вернуться). Горизонт поиска `next` считается от периода правила, а не фиксирован:
у годовой серии следующее вхождение дальше любого фиксированного окна, и плоские
90 дней хоронили живую ссылку.

Третьим аргументом `resolveOccurrence(master, now, overrides)` принимает исключения календаря
(`OccurrenceOverride`): отменённое вхождение - `ReccuringInstance` с `isCancelled: true` и `date` =
исходному времени - из набора убирается, перенесённое (`date` = новое время, `originalStartTime` =
старое) убирается из старого места и появляется в новом. Иначе ссылка открывала отменённую встречу
и перенесённую - по старому времени. Читает их `WorkspaceClient.occurrenceOverrides` системным клиентом
(они лежат в `PersonSpace` участников), выборка
`$or: [{ date: { $gte } }, { originalStartTime: { $gte } }]`.

Результаты `resolveSession` (`workspaceClient.ts:68`):

| Результат | Что значит |
|---|---|
| `{ meeting }` | сессия есть или только что открыта |
| `no-occurrence` + `nextOccurrence` | сейчас не время; когда вернуться |
| `not-started` + `occurrence` | окно открыто, но никто не начал, и этот вызывающий не вправе |
| `not-found` / `conflict` | нет такой встречи / сессию открывает кто-то другой прямо сейчас |

Постоянный митинг (`PermanentMeeting`, §2.6) вхождения не имеет: он открыт
всегда, `occurrence` у его сессий отсутствует.

### 7a.2 Служебный этаж

Запланированные и постоянные митинги не занимают обычную комнату. Их сессии идут в служебной комнате на служебном этаже с фиксированными id (`love.ids.ScheduledFloor`, `love.ids.ScheduledRoom`, `isServiceFloor` в `plugins/love/src/utils.ts`). Как этаж он в UI не показывается: стор `officeFloors` (`plugins/love-resources/src/stores.ts`) его исключает, а `currentFloor` подменяет его первым офисным этажом.

Навигатор офиса (`OfficeNavigator.svelte` в `Main.svelte`) держит выбор в URL - `/love/<сегмент>`: `meetings`, `groups` или id этажа (стор `officeSegment`, из него `officeView`; `Hall.svelte` рендерит центр). Старый сегмент `permanent` ведёт в `groups`, поэтому прежние ссылки и закладки открывают вкладку групп. Переход сбрасывает `fragment`, поэтому открытая по центру панель закрывается. Разделы - штатный `SpecialView`:

- «Этажи» - этаж с людьми, чтобы позвонить; таблица и список этажа - встречи, прошедшие в его комнатах. Кнопка «+» (Maintainer) - `EditFloorPopup.svelte`.
- «Встречи» - по миксину `love.mixin.MeetingEventLink`, три штатных вьюлета на выбор через переключатель представлений `SpecialView`: календарь (`love.viewlet.CalendarScheduledMeetings`), список (`love.viewlet.ListScheduledMeetings`) и таблица (`love.viewlet.TableScheduledMeetings`). Все три висят на миксине, поэтому в приложение календаря не попадают. Панель открывается через `Hierarchy.mixinOrClass`, `ObjectEditor` на миксине даёт шапку `EditScheduledMeeting.svelte` (название, «Редактировать», вход). Запрос фильтрует `recurringEventId: { $exists: false }` - мастера серий и одиночные события, без копий вхождений.
- «Группы» (`love.string.MeetingGroups`, сегмент `groups`) - штатные вьюлеты класса `PermanentMeeting`: список `love.viewlet.ListPermanentMeetings` (группировка по `group`, `members`, `private`, `createdBy`) и таблица `love.viewlet.TablePermanentMeetings` (следующее вхождение, участники, последняя сессия), порядок и перетаскивание - §7a.7. Над списком две кнопки: «Новая встреча» (`CreatePermanentMeetingPopup` → `PermanentMeetingForm`) и «Новая группа» (`MeetingGroupPopup`). Шапка панели - `EditPermanentMeeting.svelte` (название, галка «Постоянная встреча» → то же окно настроек, вход).

Настройки встречи - в панели свойств: у миксина `MeetingEventLink` и у `PermanentMeeting` свойства `meetingAccess` (редактор `MeetingAccessEditor.svelte` открывает `MeetingLinkPopup.svelte`: кто начинает, срок жизни, пароль, копирование гостевой ссылки, отзыв), запись, транскрипция; у миксина ещё приватность и язык. Прошедшие сессии - `ObjectEditorFooter` (`MeetingSessionsFooter.svelte` -> `MeetingMinutesSection.svelte`, таблица `TableMeetingMinutesEmbedded`, запрос по `meeting` или `eventId`), ниже описания и вложений.

Постоянный митинг создаётся кнопкой «Новая встреча» во вкладке «Группы» - одним окном на создание и настройку, §7a.7:

![Создание постоянного митинга](images/love-permanent-create.png)

### 7a.3 Ссылка на митинг

Ссылка - это **указатель, а не пропуск**: в неё ничего изменяемого не зашито,
права выдаёт сервис love по политике на момент входа.

- `buildMeetingLinkPayload` / `parseMeetingLinkPayload`
  (`plugins/love/src/utils.ts:455`) кладут в payload `eventId` (или `_id`
  постоянного митинга), workspace, `linkVersion` и `kind`.
- `GET /meetingLink` (`services/love/src/main.ts:404`) выдаёт shortId. Ссылку
  получает только участник: раздать её - это пригласить.
- Отзыв - бамп `linkVersion` на миксине: старый shortId продолжает
  резолвиться, но несёт устаревшую версию, и `checkMeetingLink` отдаёт `revoked`.

Политика и пароль правятся в `MeetingLinkPopup` - с карточки постоянного митинга
или из панели события (`EditMeetingData.svelte:106`):

![Настройки ссылки митинга](images/love-meeting-link.png)

Политика `MeetingAccess` (`plugins/love/src/types.ts:149`):

| Поле | Значения | Смысл |
|---|---|---|
| `start` | `members` \| `link` | кто вправе открыть сессию вне вхождения; `link` делает митинг постоянной комнатой |
| `afterTtl` | ms или `null` (бессрочно), по умолчанию 7 дней | сколько ссылка живёт после конца серии - отсчёт идёт **только** когда будущих вхождений не осталось |
| `past` | `none` \| `last` | что ссылка показывает, когда серия закончилась; `none` не отдаёт даже названия |
| `guestPassword` | hash+salt | пароль для гостей, пишет только сервис love |

### 7a.4 Пароль гостя

`POST /meetingPassword` (`main.ts:446`) ставит и снимает пароль; открытый текст
в документ не попадает, хеш наружу не отдаётся.
`hashGuestPassword`/`verifyGuestPassword` (`services/love/src/passwords.ts`) -
pbkdf2-sha256, 100 000 итераций, случайная соль на пароль, сравнение через
`timingSafeEqual`. Итераций на два порядка больше, чем у пароля аккаунта:
тот защищён блокировкой после 5 неудач, а этот хеш виден каждому участнику
пространства, и офлайновый перебор по нему дёшев.

Пустая строка паролем не считается (иначе войти можно было бы, прислав `''`),
снятие - явный `null`.

### 7a.5 Напоминания о вхождениях

Напоминание - клиентское: серверного планировщика для событий календаря нет, поэтому его
доставляет тот клиент, который открыт (`plugins/love-resources/src/meetingReminders.ts`).

| Что | Значение |
|---|---|
| Тик | 30 с |
| Окно развёртывания вхождений | 1 ч вперёд |
| Задержка по умолчанию | 15 мин (`DEFAULT_MEETING_REMINDER`) |
| Где хранится задержка | `MeetingEventLink.reminderBefore`, мс; `0` - молчать |
| Защита от повторов | `localStorage['love-meeting-reminders']`, ключ `eventId:date`, хранится 200 последних |

Требует разрешения браузерных `Notification` - оно спрашивается один раз при первом запуске
клиента. Таймер один на вкладку: после повторного входа в том же окне второй интервал
не создаётся, иначе напоминания приходили бы дважды. Запрос - один, по наличию миксина и
`date <= now + 1ч`; лишние события (старые серии и события вне окна) отсеивает `getAllEvents`
и проверка `dueAt`. `$or` в запросе не используется: адаптер БД воркспейса его не переводит
и падает с `operator does not exist: text = text[]`.

Включить/выключить напоминание можно в шапке встречи (`EditScheduledMeeting.svelte`,
чекбокс `love.string.RemindBefore`).

### 7a.6 Встреча из планировщика

Планировщик (`plugins/time-resources`, «Планировщик»/«Планировщик команды») открывает
тот же попап, что и календарь: `PlanningCalendar.svelte:312` → `calendar.component.CreateEvent`.
Любовское тело `MeetingData.svelte` (`DocCreateExtension` на `calendar.class.Event`)
добавляет в него «Создать встречу» и выбор комнаты, участники - штатные `EventParticipants` календаря.

`createMeeting` (`plugins/love-resources/src/utils.ts`, фаза `post`) делает две вещи:

1. вешает миксин `MeetingEventLink` на созданное событие/мастер;
2. пишет в событие `location` - ссылку на комнату.

Серии и `PermanentMeeting` эта форма больше не создаёт: помимо встречи из планировщика
есть второе, отдельное окно - «Новая встреча» в разделе «Группы» (§7a.7),
которое и создаёт пару «серия + постоянная». Так у каждого пути создания один результат
и одна точка правки.

Карточки в планировщике рисует `DayCalendar.svelte` → `EventElement.svelte`, а он рендерит
`EventCardExtensions` → `MeetingEventBadge.svelte` (кнопка входа прямо с карточки). Поэтому
встреча из планировщика видна и в календаре, и во вкладке «Встречи».

Во вкладке «Встречи» вхождения отсечены фильтром `recurringEventId: { $exists: false }`:
календарь зеркалит миксин на все копии с тем же `eventId`, и без фильтра каждое перенесённое
или отменённое вхождение висело бы в списке отдельной встречей. Фильтровать по
`originalStartTime` нельзя: его несёт и мастер серии (`makeRecurring`), и тогда из списка
исчезают все серии.

### 7a.7 Окно постоянной встречи, группы и права

Одно окно на создание и настройку - `PermanentMeetingForm.svelte` (id
`love.component.PermanentMeetingForm`): название, дата/время (`EventTimeEditor`), период
повторения (`RepeatEveryEditor`), участники (`AccountArrayEditor`), «напомнить за N минут»,
пароль для гостей, комната. Открывается тремя путями: кнопкой «Новая встреча» (новая встреча),
действием «Настройки» в строке списка и галкой «Постоянная встреча» в шапке карточки.

Сохранение идёт через `plugins/love-resources/src/permanentMeetingSchedule.ts`:

| Функция | Что пишет |
|---|---|
| `createPermanentMeetingWithSchedule` | серию (`ReccuringEvent` с правилом из `periodRules`, или `Event` без периода), миксин на мастер, `PermanentMeeting`, обратную ссылку `permanentMeeting`, пароль гостей |
| `createOneOffMeeting` | только `PermanentMeeting` (`calendar: false`, `startDate`, `duration`, `room`): серия не создаётся, встреча остаётся в списках раздела; серия появляется лишь если окно открыто из планировщика (`input.calendar`) |
| `updatePermanentMeetingWithSchedule` | саму встречу (название, участники, `reminderBefore`, `repeatEvery`), мастер серии (название, дата, `rules`) и миксин, пароль гостей |

Серия ищется по миксину: `{ '<mixin>.permanentMeeting': <id встречи> }`. Обратной связи
«встреча → серия» в документе нет намеренно: серий может быть больше одной (старые данные),
и поиск по ссылке находит все.

Права (`plugins/love-resources/src/permissions.ts`, чистые функции + серверный триггер):

| Кто | Видит «Настройки» | «Покинуть» | «Удалить» |
|---|---|---|---|
| Создатель (`createdBy`, иначе `owners[0]`) | да | нет | да |
| Участник | да | да | нет |
| Посторонний | нет | нет | нет |

Создателя нельзя убрать ни из `owners`, ни из `members`: `OnPermanentMeetingUpdate`
(`server-plugins/love-resources`) возвращает его обратно, иначе встречу некому было бы удалить.
Триггер правит и `owners`, и `members` - первая версия смотрела только на `members`.

Вкладка «Группы» показывает штатный сгруппированный список класса `PermanentMeeting`
(`love.viewlet.ListPermanentMeetings`) или таблицу (`love.viewlet.TablePermanentMeetings`).
Порядок строк задаёт `order` встречи, порядок секций - `order` группы; встречи без группы идут
последней секцией (`MeetingsWithoutGroup`). Перетаскивание - нативный HTML5 drag: шапка группы
меняет порядок групп, строка - переезжает в другую группу или меняет место внутри; результат
сохраняет `persistOrder` (`groups.ts`) пакетом `diffUpdate`. Группа создаётся кнопкой «Новая
группа» (`MeetingGroupPopup.svelte`: название + отметки встреч → `createMeetingGroup`),
переименовывается прямо в шапке (`renameMeetingGroup`).

В строке таблицы: название, следующее вхождение (`nextOccurrence` в `period.ts`: старт мастера +
период), участники, последняя сессия.

Правка серии из вкладки «Встречи» - действие `EditMeetingSettings` на миксине: открывает то же
окно настроек, если у серии есть `permanentMeeting`, и скрыто для обычного события
(`CanEditMeetingSettings`). Диалог выбора области правки (`UpdateRecInstancePopup`) для встреч
показывает только «Текущая» и «Все (будущие)»: проп `modes`, у события остаются все три варианта.

---

## 8. Гости

### 8.1 Приложение

- `GuestMeetingApp.svelte` - полноэкранное приложение. Query-параметры `meetingId`, `guestToken`; верификация через `/guestInfo`; стилизовано под LoginApp.
- `GuestJoinPopup.svelte` - запрос имени, если не удалось подключиться автоматически.
- `GuestControlBar`, `GuestParticipantView`, `GuestParticipantsListView` - упрощённый UI.

### 8.2 Ссылки: два формата

| Формат | Кто выдаёт | Что несёт |
|---|---|---|
| **Указатель** (текущий) | `GET /meetingLink` (§7a.3) | `eventId`/`_id` митинга, workspace, `linkVersion`, `kind` |
| **JWT** (старый) | `POST /guestToken` (`services/love/src/main.ts`) | подписанный токен с `meetingId`, время жизни не ограничено |

JWT-путь убрать нельзя: выданные ссылки живут неограниченно. Поэтому он проходит **те же** проверки, что и указатель - `checkMeetingLink` и пароль (`guests.ts`). Токен не несёт `linkVersion`, так что отзыв (бамп версии) отвергает его как устаревший. Выдача JWT-ссылки, как и указателя, доступна только участнику: раздать ссылку - это пригласить.

Резолв токена уводит гостя на **серию**, а не на одно вхождение, которое он называет (`resolveGuestSession` в `guests.ts`), - иначе ссылка умирала бы после первой встречи.

### 8.3 Эндпоинты (`services/love/src/guests.ts`)

`POST /guestInfo` - лобби, сессию не открывает:

| Ответ | Когда |
|---|---|
| `{passwordRequired: true, workspace, workspaceUrl, now}` | у ссылки есть пароль, и он ещё не проверен - о самой встрече не сообщается ничего |
| `{mode: 'before'\|'after', nextOccurrence, title, roomFound: false}` | сессии нет: либо встреча впереди, либо серия кончилась. При `past: 'none'` название не отдаётся |
| `{meetingId, meetingStatus, roomFound, …}` | сессия живая |
| 404 | такой встречи нет |

`POST /guestJoin` - вход. Тело: `{token, firstName, lastName, personToken?}`.

1. Ключ rate-limit - ссылка + IP; 10 промахов пароля закрывают её на 15 мин.
2. `resolveGuestLink`: `checkMeetingLink` (отзыв/истечение), затем пароль. Неверный пароль - 401, о встрече ничего не сообщается.
3. Открывать сессию вправе только `start: 'link'`; при `members` гость ждёт, пока митинг начнёт участник.
4. `firstName`/`lastName` обязательны: без них `400 { error: 'Please enter your first and last name' }`, персона не создаётся.
5. `personToken` необязателен. Если клиент его не прислал, сервер выводит `guest-link:<sha256(meetingId : имя)>` - повторный вход с тем же именем по той же ссылке даёт ту же персону. Разные люди с одинаковым именем на одной встрече при этом сливаются, а один гость в разных встречах получает разные персоны; штатный клиент всегда шлёт свой `personToken` из `localStorage` и на этот путь не попадает.
6. `ensurePersonByName` (`addGuestEmployee: true`) и выдача токена: ответ `{token, roomName, person}`.

---

## 9. Запись и транскрипция

Почему запись устроена именно так - [meeting-recording-quality.md](meeting-recording-quality.md).

- `TranscriptionState`: `NotStarted` / `Transcribing` / `Finished`. `RecordingState`: `NotStarted` / `Recording` / `Finished`.
- `PendingRecording` (домен `DOMAIN_LOVE_PENDING`, коллекция на `MeetingMinutes`): `egressId`, `format` (`video`/`audio`), `startedAt`, `roomName`, `name`, `size`, `status` (`active`/`cancelled`/`completed`).
- `/startRecord` создаёт `PendingRecording` **до** вызова egress и дописывает `egressId` после - строка служит защитой от второго запуска, общей для всех реплик сервиса. Если egress упал, резервация снимается; если за время старта запись успели отменить, `setPendingRecordingEgressId` вернёт `cancelled` и egress глушится сразу. Webhook `egress_started` только логирует; `egress_updated` обновляет размер; `egress_ended` сохраняет файл в storage, вешает на митинг и удаляет `PendingRecording`.
- Видео - room composite egress. Раскладка: при заданном `RECORDING_TEMPLATE_URL` - свой шаблон, который love раздаёт на `/egress-template/` (`services/love/src/template`: экран на полную высоту кадра, камеры в полосе справа или плиткой в углу), иначе встроенная `grid` (шаблон egress сам переключает её на speaker при демонстрации). При сбое шаблона запись переключается на встроенную раскладку - см. «Откат при сбое шаблона записи» ниже. Пресет из `RECORDING_PRESET` (`services/love/src/preset.ts`: `720p`, `1080p`, `1080p15fps`, по умолчанию `1080p` = H.264 High 12 Mbps; на sanity-стенде `720p` из-за 4 vCPU). Демонстрация экрана захватывается без ограничения разрешения, 15 fps, VP8 с `contentHint: 'detail'` и по умолчанию без simulcast; simulcast включается переменной `LOVE_SCREEN_SHARE_SIMULCAST=true` у front, без изменения кода (`plugins/love-resources/src/liveKitClient.ts`, `setScreenShareEnabled`; разбор и замеры - `memory/love_recording_quality.md`).
- Polling каждый цикл сверяет `listEgress({ active: true })` с `PendingRecording` и глушит egress, за которым не стоит ни одной строки: старт мог свалиться по таймауту уже после того, как LiveKit его принял. Проверить руками:

  ```js
  new EgressClient(url, key, secret).listEgress({ active: true })
  ```

- `/transcription` сам пишет `transcriptionState` на `MeetingMinutes` (`Transcribing` / `Finished`). Кнопки записи и транскрипции читают состояние из документов, а не из room metadata: флаг в metadata идёт через очередь и протухает, когда та деградирует.
- Если у митинга `startWithRecording`, запись стартует по событию очереди `QueueMeetingEvent.started`.
- Presenters: `MeetingMinutesRecordingStatePresenter`, `MeetingMinutesTranscriptionStatePresenter`, `PendingRecordingPresenter`.

### Откат при сбое шаблона записи

Egress ждёт сигнал `START_RECORDING` от страницы шаблона бесконечно. Страница, которая открылась, но не подключилась к комнате, выглядела бы как идущая запись до конца встречи, а файла бы не было. Поэтому любой сбой шаблона переводит запись на встроенную раскладку LiveKit, которая лежит внутри egress и от love не зависит. Каждое переключение пишет в лог `Recording template fallback` с причиной (`template-unreachable`, `page-load-failed`, `start-signal-timeout`).

| Мера | Как работает | Где в коде | Покрытие |
| --- | --- | --- | --- |
| Проверка шаблона перед стартом | Love за 2 с запрашивает страницу по `RECORDING_TEMPLATE_URL`. Нет ответа или ошибка - запись сразу стартует со встроенной раскладкой | `RecordingProcessor.templateReachable`, `startRecord`, `services/love/src/recordings.ts` | `recordings.test.ts`: страница не отвечает и отвечает ошибкой |
| Откат при ошибке загрузки страницы | Egress закончился с ошибкой, без файла, строка записи `active` (никто не останавливал), в запросе был `customBaseUrl` - love удаляет строку и сразу запускает запись со встроенной раскладкой | `templateStartFailed`, `recordings.ts`; ветка в `egressEnded`, `services/love/src/webhook.ts` | `webhook.test.ts`: перезапуск и случаи без перезапуска; `recordings.test.ts`: `templateStartFailed` |
| Сторож на 60 с | Через 60 с после старта через шаблон процесс, начавший запись, проверяет egress. Если он всё ещё `EGRESS_STARTING`, строка переводится в `cancelled`, egress останавливается, запись стартует со встроенной раскладкой. Таймер, а не polling: в прод-чарте `POLLING_ENABLED` не задан | `watchTemplateStart`, `recoverStuckStart`, `startWithBuiltInLayout`, `recordings.ts` | `recordings.test.ts`: замена застрявшей записи; не трогает уже пишущую и остановленную пользователем |
| Повторы подключения на странице | Паузы 1, 2, 4, 8, 15 с, новых попыток после 45 с нет | `main`, `services/love/src/template/page.ts` | Вживую против недоступного LiveKit: 6 попыток, последняя на 30-й секунде, сигнал старта не подан |
| Флаг записи при замене | `egress_ended` заменённого egress не сбрасывает `recordingState`, если у встречи есть другая `active` видеозапись | `anotherVideoRecordingRuns`, `webhook.ts` | `webhook.test.ts` |

Встроенная раскладка повторно не откатывается: её egress не проходит проверку `templateStartFailed` (нет `customBaseUrl`), поэтому перезапуски не зацикливаются. Если не работает и она, запись не получится, как и до шаблона.

---

## 10. Исправленные дефекты

Найдены и закрыты 2026-08-21. Все четыре - один симптом: участник не виден в комнате или участники схлопываются в одну ячейку.

| # | Проблема | Правка |
|---|---|---|
| D1 | `/getToken` подставлял `x = req.body.x ?? -1`. Клиент шлёт координаты только после клика по ячейке этажа, поэтому при входе по invite, knock, ссылке или reconnect участник попадал в `(-1,-1)` и не рендерился | `main.ts` шлёт `undefined` вместо сентинела; `getFreeRoomPlace` принимает `pref` только внутри сетки комнаты |
| D2 | `RoomPreview.prepareInfo` объявлял `posMap`, проверял `has`, но никогда не делал `add` - разрешение коллизий было мёртвым кодом, совпавшие координаты схлопывались в одну ячейку | `posMap.add(...)`; при переполнении конфликтующие уходят в overflow-колонки |
| D3 | `removeParticipantFromLiveKit` удалял все PI по `{person, meeting}`. После refresh новый PI создавался сразу, а `participant_left` старого sid прилетал через `departureTimeout: 3` и стирал свежий. Усугублялось тем, что клиент перезаписывал `sessionId` браузерным id, из-за чего lookup по sid не совпадал и плодил дубли | Удаление строго по `{person, meeting, sessionId}`; клиент больше не пишет `sessionId` |
| D17 | Офис - сетка 2x1. Третий участник получал `(0,1)`, а сетка рендерит только `y in [0,1)`. Overflow-колонки существовали, но `calcExtraRows` возвращал их только под курсором | `getFreeRoomPlace` переполняется по `x`; overflow-колонки рендерятся всегда |

Найдены и закрыты 2026-08-26 (FUSIO-1242).

| # | Проблема | Правка |
|---|---|---|
| D14 | Ветка `pref` в `getFreeRoomPlace` не знала правила "(0,0) офиса принадлежит владельцу": кликнув по этой ячейке чужого офиса, гость вставал на место владельца и прятал его аватар | `pref` отвергается, если целится в ячейку владельца офиса |
| D18 | Гард от двойного старта записи жил в `Set` внутри процесса, а `/startRecord` стоит за балансировщиком. Проверка и запись были разнесены двумя `await`, так что двойной клик проходил и на одной реплике | Резервация - `PendingRecording`, созданный **до** egress; `egressId` дописывается после |
| D19 | `updateMetadata` мержил флаги поверх процесс-локального кэша room metadata. Webhook мог положить в кэш снимок LiveKit старше последнего `updateRoomMetadata`, и следующий флип стирал чужой флаг (`transcription` терялся при старте записи) | Кэш убран, блоб читается через `listRooms` перед каждым мержем |
| D20 | `transcriptionState` писал только ai-bot. Без развёрнутого бота кнопка транскрипции никогда не переходила в "включено", и остановка была недостижима | `/transcription` пишет состояние сам; ai-bot дублирует идемпотентно |
| D21 | `wakeUp()` мог запустить второй `poll()` поверх идущего - два прохода по одним комнатам | Флаг `polling` в `runCycle` |
| D22 | Строка `ParticipantInfo` с мёртвым `sessionId` (потерянный `participant_left` при перезаходе) оставалась призрачным местом в комнате | Polling сносит PI, чей sid отсутствует среди живых участников LiveKit |
| D23 | Сессия, живущая только в cookie, не подхватывалась на странице логина: `chooseToken` был загейчен на `LastAccount` в localStorage. Форма показывала "Signed in as", а "Select workspace" уводил на форму регистрации | `restoreSession()` зеркалит cookie-сессию в `Token`/`LastAccount`; зовётся из `LoginApp` и `LoginForm`. Не love, но найдено этим же прогоном |
| D24 | Сессия, созданная в muted-состоянии, не несла `deviceId`, и первый unmute захватывал устройство браузера по умолчанию. Отдельно: `getMediaDevices` затирал сохранённый выбор фолбэком, когда устройство временно отключено | `useMedia` проставляет `deviceId` и для muted-сессии; сохранённый id перезаписывается только при реальном совпадении |

Найдены и закрыты 2026-08-28 (FUSIO-1242). D4-D10 - нумерация из `love-meetings-rework.md` (там же карточки с разбором), D25 - находка этого же прогона.

**D4, D5, D10 описывают механику статуса `Scheduled`, которого больше нет**
(§2.2): запланированная сессия теперь не существует до вхождения, поэтому
«оживить» её Connect'ом нечем. Строки оставлены как история.

| # | Проблема | Правка |
|---|---|---|
| D4 | `EditRoom.connect` брал любой митинг комнаты из неупорядоченного стора, включая `Scheduled` на следующую неделю. Нажавший Connect попадал в чужой запланированный митинг, `room_started` переводил его в `Active`, и к назначенному времени митинг уже "прошёл" | `pickRoomMeeting`: `Active` -> `Pending` -> `Scheduled` только внутри окна запуска (`isScheduledJoinable`) |
| D5 | `createMeetingDocument` считал `Scheduled` живым безусловно, поэтому ad-hoc Connect в комнате с митингом на следующую неделю не создавал новый документ, а "оживлял" запланированный | `notMatch` снова только `Active`/`Pending`; `Scheduled` переиспользуется явной проверкой окна перед `apply()` |
| D7 | Refresh страницы приходит в LiveKit обычным `participant_left`. Если это владелец офиса - `deleteRoom` выкидывал всех: хост нажал F5, митинг закончился у всех | Webhook только ставит `ownerLeftAt` в metadata комнаты LiveKit. Закрывает polling: штамп старше `OWNER_REJOIN_GRACE_SEC` (15 с) и владельца нет среди участников - `deleteRoom`; вернулся - штамп снимается. Сервис реплицируется, поэтому отложенный таймер в памяти процесса не годится: общие часы лежат в LiveKit |
| D10 | `/getToken` проверял `private` и членство, но не `status`. Для `Finished` выдавался токен, LiveKit-комната пересоздавалась, а клиент оказывался подключён к комнате, которой нет в сторе `meetings` | 409 на `Finished`; `joinOrCreateMeetingByInvite` не ретраит 409 |
| D25 | D18 закрыли только видео-путь. `startAudioRecording` (его зовёт `/transcription`) не проверял существующие записи и создавал `PendingRecording` **после** egress - два вызова давали два аудио-egress одной комнаты. В логах стенда два `Audio recording started` по одному митингу с разницей 529 мс | Резервация до egress и общий предикат `findRunningRecording` для обоих форматов; строка снимается, если egress упал |
| D26 | Polling чинил потерянный `participant_joined` только по своему in-memory кэшу: "есть сейчас, не было в прошлый опрос". После рестарта воркспейс-сессии `ParticipantInfo` (DOMAIN_TRANSIENT, в памяти) стирались, а кэш по-прежнему перечислял всех - места не восстанавливались никогда | Восстановление идёт от базы: у живого участника LiveKit нет строки - создаём. Идемпотентно и не зависит от того, какая реплика что видела |
| D27 | Видеозапись не стартовала на CI: LiveKit-egress не принимал room-composite с Chrome (`web_cpu_cost` по умолчанию 3-4 при 4 vCPU на раннере), запрос висел, и SDK обрывал его своим таймаутом в 10 с - `The operation was aborted due to timeout`. Аудио-egress (cost 1) при этом работал | `cpu_cost` в `tests/livekit-egress-test-config.yaml` снижен до 1; `EGRESS_REQUEST_TIMEOUT_SEC` (по умолчанию 30) задаёт `requestTimeout` для `EgressClient` |

Коллизии координат теперь ещё и закрепляются: `RoomPreview` у создателя митинга пишет разведённые места обратно через `apply()` + `notMatch` (§6.3), поэтому раскладка сходится к одной у всех клиентов. Сама первая аллокация в `upsertParticipantFromLiveKit` по-прежнему неатомарна (read-then-create).

Проверка: `plugins/love` 44 теста, `services/love` 214, `server-plugins/love-resources` 28, `plugins/love-resources` 27, `plugins/calendar` 32, `models/love` 9.

## 11. Тесты

### 11.1 Unit: `server-plugins/love-resources/src/__tests__/`

| Файл | Что проверяет |
|---|---|
| `userMeetingInvite.knock.test.ts` | Fanout по owner-ам, accept снимает siblings, decline всеми -> `declined`, auth-check |
| `userMeetingInvite.heartbeat.test.ts` | `TxUpdateDoc invite-request` -> touch invite-response; нет response - нет touch |
| `userMeetingInvite.concurrent.test.ts` | Cancel одного request не задевает другие in-flight response той же пары |
| `userMeetingInvite.privateInvite.test.ts` | Invite в приватный митинг |
| `onEventUpdate.test.ts` | Event <-> MeetingMinutes через `MeetingEventLink` (сдвиг даты, участники) |

Запуск: `cd server-plugins/love-resources && npx jest`.

### 11.2 Unit: `plugins/love/src/__tests__/`

| Файл | Что проверяет |
|---|---|
| `getFreeRoomPlace.test.ts` | Границы `pref`, резерв `(0,0)` офиса, overflow по `x` |
| `resolveOccurrence.test.ts` | Окно вхождения, exdate/rdate, горизонт поиска `next` для годовой и полугодовой серии, отмена и перенос вхождения (`OccurrenceOverride`) |
| `checkMeetingLink.test.ts` | Отзыв по `linkVersion`, `afterTtl` только при отсутствии будущих вхождений, постоянный митинг не истекает |
| `meetingLinkPayload.test.ts` | Round-trip payload, в том числе `kind: 'meeting'` |
| `meetingMasterQuery.test.ts` | Резолв мастера серии против переопределения вхождения |
| `serviceFloor.test.ts` | Распознавание фиксированных id служебного этажа и комнаты |

Запуск: `cd plugins/love && npx jest`.

### 11.3 Unit: `services/love/src/__tests__/`

| Файл | Что проверяет |
|---|---|
| `webhook.test.ts` | Обработка webhook-событий |
| `utils.test.ts` | `parseRoomName`, `getRoomName`, токены |
| `edge-cases.test.ts` | Митинг без `roomId`, быстрые join/leave, AI-участники без `sessionId` |
| `finishMeeting.test.ts` | Re-arm scheduled vs терминальный Finished |
| `checkUnfinishedMeetings.test.ts` | Grace-окно перед автозавершением |
| `guests.test.ts` | Отказы гостевого входа |
| `polling.test.ts` | Reconcile, outage-drain |
| `resolveSession.test.ts` | `WorkspaceClient.resolveSession`: окно, гонка создателей, `conflict` |
| `meetingLink.test.ts` | Выдача и резолв указателя, участие вызывающего |
| `guestPassword.test.ts` | Гейт пароля в лобби и на входе, rate-limit |
| `passwords.test.ts` | `hashGuestPassword`/`verifyGuestPassword` |
| `sessions.test.ts` | `claimSession`, `liveSessionsOf` |
| `workspaceClient.test.ts` | `upsertParticipantFromLiveKit`, гонка на размещении |
| `recordings.test.ts` | `startRecording`/`startAudioRecording`, резервация до egress |

Хелперы `test-helpers.ts`: `TEST_IDS`, `TEST_TIMESTAMPS`, `createMockContext()`, `createMockMeeting()`, `createMockParticipant()`, `createMockRoom()`, `TEST_SCENARIOS`. Моки: `RestClient`, `WorkspaceClient.create()`, `@hcengineering/server-token` - база и LiveKit не нужны.

`src/__tests__/setup.ts` подставляет env (`ACCOUNTS_URL`, `LIVEKIT_*`, `SECRET`), потому что `src/config.ts` бросает на отсутствующих переменных прямо при импорте. Любой тест, тянущий `utils`/`webhook`/`billing`, транзитивно грузит `config.ts`, поэтому setup подключён через `jest.config.js` -> `setupFiles`.

**`parseRoomName`:** имя LiveKit-комнаты - `${workspaceUuid}_${meetingMinutesId}`. Обе части машинные и `_` не содержат (UUID v4 и 24 hex-символа из `generateId`), поэтому единственный `_` - всегда разделитель. Не выдумывайте тесты с workspace/meetingId, содержащими `_`, unicode или произвольный текст: такие входы `getRoomName` не производит.

**Gotchas `webhook.test.ts`:** `handleJoinLeave` пропускает агентов по `participant.kind !== 0`, поэтому мокам нужен `kind: 0`. `processEvent` глотает ошибки `WorkspaceClient.create` и логирует через `ctx.error`, никогда не бросая - проверяйте вызов `ctx.error`, а не reject.

Запуск: `cd services/love && npx jest` (или `pnpm run test`, `pnpm run test --coverage`).

### 11.4 Integration: `api-tests/api/src/__tests__/`

| Файл | Что проверяет |
|---|---|
| `love-invite-flow.test.ts` | A2 end-to-end через WS+REST |
| `love-invite-flow.benchmark.test.ts` | 200 итераций x parallel=20 без потерянных tx |

```bash
cd api-tests/api && pnpm run api-test --testPathPattern=love-invite-flow

BENCH_INVITE_FLOW=1 BENCH_INVITE_ITERATIONS=200 BENCH_INVITE_PARALLEL=20 \
  pnpm run api-test --testPathPattern=love-invite-flow.benchmark
```

### 11.5 Sanity Playwright: `tests/sanity/tests/love/`

Все тесты собраны в последовательный suite `meetings.all.spec.ts`, который импортирует `registerXxxTests()` из соседних `*.tests.ts`. 65 тестов, 1 worker; один из них ручной (см. ниже).

| Файл | Покрытие |
|---|---|
| `meetings.tests.ts` | Навигация по этажу, office panel, room aside |
| `meetings.access.tests.ts` | Видимость этажа для non-owner ролей |
| `meetings.migration.tests.ts` | Миграция `DOMAIN_MEETING_MINUTES -> DOMAIN_SPACE` |
| `meetings.start.tests.ts` | Создание митинга, broadcast, owner-toggle privacy |
| `meetings.session.tests.ts` | Lifecycle, re-entry, room hop |
| `meetings.connect.tests.ts` | LiveKit-коннект, invite A1, join по ссылке |
| `meetings.client-create.tests.ts` | A2 - caller создаёт митинг после accept |
| `meetings.invite.tests.ts` | Reject, симметричные invite, self-invite filter |
| `meetings.invite-ui.tests.ts` | Лейблы и попапы A1/A2, Cancel/Decline |
| `meetings.scenarios.tests.ts` | Privacy + Busy badge, multi-invite, partial leave, knock-to-join |
| `meetings.knock-office.tests.ts` | Knock в персональный office |
| `meetings.privacy.tests.ts` | Non-owner не видит privacy toggle |
| `meetings.workspace-owner.tests.ts` | Workspace owner self-join в чужой private |
| `meetings.bidirectional-loop.tests.ts` | Forward + reverse call, каскадный disconnect |
| `meetings.guest.tests.ts` | Guest join по ссылке, видимость гостя хосту, два гостя, отказ после Finished |
| `meetings.devices.tests.ts` | Выбор микрофона: muted join, пропавшее устройство |
| `meetings.network.tests.ts` | Деградация линка до LiveKit: задержка, обрыв, полный offline |
| `meetings.presence.tests.ts` | Размещение на сетке этажа, разрешение коллизий координат |
| `meetings.refresh-reconnect.tests.ts` | Reconnect после refresh, explicit leave |
| `meetings.host-refresh.tests.ts` | F5 владельца офиса не выкидывает остальных (D7) |
| `meetings.finished-token.tests.ts` | `/getToken` отвергает `Finished` (D10), без браузера |
| `meetings.multitab.tests.ts` | Второй таб того же person эвиктит первый и закрывает его комнату (`/claimSession`) |
| `meetings.transactor-restart.tests.ts` | Присутствие переживает force-close воркспейс-сессии. **Только вручную**: `LOVE_MANUAL_TESTS=true` |
| `meetings.recording.tests.ts` | Старт/стоп записи и плашка, конкурентный `/startRecord` (D18), тумблер транскрипции (D20) |

#### Запуск

```bash
# 1. Docker-стек (Postgres, MinIO, Elastic) + пользователи и workspace
cd tests && ./prepare-pg.sh

# 2. Front/server на порту 8083 (docker-compose или the dev-server)

# 3. LiveKit (обязателен для join/leave тестов)
cd dev && ./run_livekit.sh     # порт 7880, webhook http://127.0.0.1:8098/webhook
                              # ключи devkey/devkey2, конфиг dev/livekit-dev-config.yaml
                              # для compose на Mac LiveKit поднимается локально;
                              # kind/Podman - через stand:dev:up, см. deployment/kubernetes/README.md
# k8s-стенды (k3d) ходят в общий LiveKit в platform-base, egress там же - отдельный процесс
# на хосте не нужен; tests/prepare-pg.sh сам определяет режим (LIVEKIT_MODE=auto|cluster|docker|local)

# 4. Тесты
cd tests/sanity
pnpm run playwright:install                          # установка браузера, первый раз
pnpm run uitest tests/love/meetings.all.spec.ts --reporter=list --retries=0 --workers=1
pnpm run uitest tests/love/meetings.all.spec.ts -g "knocker auto-joins" --reporter=list --retries=0
pnpm run debug tests/love/meetings.all.spec.ts       # headed

# Ручной тест: сносит сессию общего meetings-ws, поэтому в обычный прогон не входит
LOVE_MANUAL_TESTS=true pnpm run uitest tests/love/meetings.all.spec.ts -g "workspace session restart" --workers=1
```

`pnpm run uitest` оборачивает `playwright test` нужным env (`LOCAL_URL`, `DEV_URL`) и конфигом - всегда предпочтительнее голого `npx playwright`. `--reporter=list --retries=0` обязательны для dev-прогонов: html-репортер поднимает локальный сервер и блокирует терминал (выглядит как зависание), а ретраи по умолчанию тратят минуты на перезапуск настоящего падения.

Перед прогоном после изменений кода: `pnpm docker`, затем `cd tests && ./prepare-pg.sh` (пересоздавать стенд целиком, не рестартить один контейнер).

#### Окружение и соглашения

- Workspace `meetings-ws` (не `sanity-ws`); пользователи `user1` (John Appleseed) и `user2` (Kainin Dirak), пароль `1234`.
- Auth-setup выполняется автоматически в `.auth/storage.json`; удалите `.auth/` для повторной авторизации.
- Конфиг `tests/sanity/tests/playwright.config.ts`, `testIdAttribute: 'data-id'`, таймауты test=60s / expect=15s, Desktop Chrome 1440x900.
- Page objects в `tests/sanity/tests/model/love/`: `office-page.ts`, `meeting-minutes-page.ts`, `index.ts`. Наследуют `CommonPage`, локаторы - стрелочные функции.

Существующие `data-id`: `meeting-name-input`, `meeting-toggle-private`, `meeting-connect`, `meeting-leave`, `room-enter`, `room-{name}`, `busy-badge`, `recording-button`, `transcription-button`, `pending-recording`. `data-id` задаётся атрибутом напрямую. Нейминг: `meeting-*` для панели митинга, `room-*` для элементов комнаты.

---

### 11.6 Что покрыто и что нет

Матрица по разделам этого документа. "Unit" - jest, "E2E" - Playwright.

| Область | Unit | E2E | Оценка |
|---|---|---|---|
| §2 Модель, парсинг room name | `utils.test.ts`, `edge-cases.test.ts` | - | Достаточно |
| §3 Безопасность private-митинга | `guests.test.ts` (403/404) | `privacy`, `scenarios`, `workspace-owner` | Достаточно |
| §4 Жизненный цикл, автозавершение | `checkUnfinishedMeetings`, `finishMeeting` | `start`, `session`, `recurring` | Достаточно |
| §5 Подключение, reconnect | `webhook.test.ts`, `polling.test.ts` | `connect`, `refresh-reconnect`, `network` | Достаточно |
| §5.4 Деградация сети до LiveKit | - | `network` (задержка, обрыв, offline) | Базово |
| §6 Присутствие и сетка | `getFreeRoomPlace.test.ts` | `presence` | Базово |
| §7 Invite / Knock | 4 файла в `server-plugins/love-resources` | `invite`, `invite-ui`, `knock-office`, `client-create`, `bidirectional`, `scenarios` | Достаточно |
| §8 Гости | `guests.test.ts` | `guest` (4 сценария) | Базово |
| §9 Запись и транскрипция | `recordings.test.ts` | `recording` (3 сценария) | Базово |
| Выбор устройств | `plugins/media/src/__tests__` | `devices` | Базово |

**Пробелы, известные и осознанные:**

1. **Запись и транскрипция (§9)** - покрыты старт/стоп, `PendingRecording`, конкурентный `/startRecord` и тумблер транскрипции. Остаются непокрытыми: webhook-и `egress_*` (в `webhook.test.ts` их нет), сохранение файла в storage и его дальнейшая судьба, `startWithRecording` по событию очереди, отказ по исчерпанному лимиту диска (413).
2. **Переполнение офиса** - `getFreeRoomPlace` покрыт unit-тестом, но e2e на "владелец + два стучащихся в офис 2x1" нет: `presence` проверяет коллизии через синтетические `ParticipantInfo`, а не через реальный knock.
3. **Медиа-канал** - тесты `network` бьют только по сигнальному WebSocket. Потеря пакетов и деградация RTC-портов (7891/7892) не моделируются.
4. **CRUD этажей и комнат** - создание, удаление, переименование, смена `RoomType`, запрет удаления этажа с комнатами.
5. **Screen sharing** - не покрыт ни на одном уровне.
6. **Гости**: не покрыты private-митинг и отзыв ссылки через UI (есть только unit на 403), поведение гостя при обрыве связи.

---

## 12. QA-сценарии

Не покрытое автоматикой или требующее визуальной проверки.

**12.1 Навигация.** Office загружается, видны комнаты и персональные офисы. Свой office -> aside с Meeting minutes. Чужой -> без секретных полей. Свободная комната -> aside с кнопкой Connect.

**12.2 A1.** A подключается к Meeting Room 1, шлёт invite B. У A лейбл "You are inviting" + аватар B, у B - "Knocking" + аватар A. B открывает триггер -> "{A} is asking you to join" -> Join -> оба в митинге, триггеры исчезли. Cancel-путь: A жмёт Cancel -> у B пропадает incoming. Reject-путь: B жмёт Reject -> у A toast "{B} declined".

**12.3 A2.** Оба online, никто не в митинге. A кликает аватар B в его office cell -> PersonActionPopup -> "Invite to call". У B incoming -> Join -> мелькает "Waiting for {A}" -> A создаёт митинг в своём офисе -> оба auto-join.

**12.4 Knock.** A делает свой офис private. B видит Busy badge без названия митинга, в aside - кнопка Knock. B жмёт Knock -> у B "Knocking to {A}", у A в виджете KnockingList "{B} is knocking..." + Admit/Decline. Admit -> B подключается. Decline -> у B toast "Your knock was declined".

**12.5 Multi-owner knock.** Private митинг с двумя owner-ами. C стучится, запись видят оба. A принимает -> C подключается, у B запись исчезает.

**12.6 Multi-tab guard.** B залогинен в двух вкладках. A зовёт B. Join в вкладке 1 -> вкладка 2 видит `accepted`, но **не** подключается.

**12.7 Каскад по уходу владельца.** A в своём офисе, B присоединился. A жмёт Leave -> через ~3-5 с B автоматически отключается.

**12.8 Heartbeat / TTL.** A зовёт B, B видит триггер. A **жёстко закрывает вкладку** (Cmd+W, не Leave и не Cancel) -> через ~30 с триггер у B пропадает сам.

**12.9 Privacy + Busy badge.** A в private митинге, B видит Busy badge без названия. A жмёт "Open room" -> badge исчезает, название появляется.

**12.10 Размещение участников.** Зайти в чужой офис третьим человеком - все трое должны быть видны (третий в overflow-колонке). Зайти по гостевой ссылке и по invite - участник обязан появиться в комнате, а не "пропасть".

**12.11 Refresh.** Участник обновляет вкладку во время митинга - он остаётся в комнате и в списке участников, дублей `ParticipantInfo` нет.

**12.12 Миграция backup.** Развернуть workspace из старого backup-а (`MeetingMinutes` в `DOMAIN_MEETING_MINUTES`), дождаться миграции, проверить записи митингов, `ActivityMessage`/`Attachment` в правильном space, работающую транскрипцию.

**12.13 Guest join.** Хост создаёт shared link, гость открывает в incognito -> форма -> Join meeting -> виджет митинга без Abort handler в консоли.

**12.14 RPC-коды.** Без токена -> 401. Невалидный токен -> 401. Недоступный workspace/митинг -> 403. Несуществующий документ -> 404.

**12.15 `ensurePerson` под нагрузкой.** Скрипт регистрирует одного гостя N раз параллельно - должен получиться единственный Person, без orphan-ов.

**12.16 UI-шум.** В консоли браузера нет необработанных `pageerror`. Аватар в `InviteButton` центрирован по вертикали относительно текста.

## Связанные документы

- [`features/office-meetings.md`](features/office-meetings.md) - карта "фича -> файл", что появилось после этого документа (телеметрия звонков, надёжность записи/очереди, lazy-load офисных данных, локализация дефолтных комнат).
- [`memory/love-service-replication.md`](memory/love-service-replication.md) - почему `services/love` не может полагаться на process-local состояние.
- [`memory/love_invite_multitab.md`](memory/love_invite_multitab.md) - `senderSessionId`/ `acceptedSessionId` guard подробно.
- [`memory/love_one_person_two_meetings.md`](memory/love_one_person_two_meetings.md) - баг с зависшей комнатой при переходе между митингами, `/claimSession`.
- [`memory/love_recording_button_stuck.md`](memory/love_recording_button_stuck.md) - `/startRecord` -> 409 already-running, резервация записи через `TxApplyIf`.
- [`memory/love_workspace_switch_kills_meeting.md`](memory/love_workspace_switch_kills_meeting.md) - переключение воркспейса завершает звонок у всех.
- [`memory/love_agent_prebuffer.md`](memory/love_agent_prebuffer.md) - pre-buffer нарезки чанков в `love-agent`.
- [`memory/presence-fanout.md`](memory/presence-fanout.md) - рассылка presence на каждый workspace.
- [`memory/sanity_love_wall_time.md`](memory/sanity_love_wall_time.md) - где sanity-прогон love тратит время.
- [`memory/video-transcoding-storage.md`](memory/video-transcoding-storage.md) - что происходит с сохранённой записью встречи дальше.
- [`aibot.md`](aibot.md) - как `love-agent` встроен в общий AI-конвейер (STT -> aibot -> billing).
