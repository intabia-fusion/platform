# Виртуальный офис и встречи

> Сверено с кодом: коммит 39ae47eb6f, 2026-09-23.

Виртуальный офис - этаж с комнатами (video/audio/reception), в которых люди видят друг друга как аватары на сетке и подключаются к звонку поверх self-hosted LiveKit. Сущности: `Room`/`Office` (слот на этаже), `MeetingMinutes` (сам звонок, это `Space` со своей security-моделью), `UserMeetingInvite` (invite/knock), `ParticipantInfo` (эфемерное присутствие в комнате), `PendingRecording` (запись через LiveKit Egress).

Подробное и уже сверенное с кодом описание модели, протоколов, security и дефектов - `../love.md`. Этот документ - карта "фича -> файл", не дублирует `love.md`, а указывает на его разделы и добавляет то, что появилось после его последнего обновления (2026-08-28..2026-09-23: телеметрия звонков, стабильность recording/webhook-очереди, lazy-load офисных данных, локализация дефолтных комнат).

## Где код

| Пакет | Путь | Роль |
| --- | --- | --- |
| `models/love` | `models/love/src` | Классы `Room`/`MeetingMinutes`/`UserMeetingInvite`/..., домены, миграции (`migration.ts`) |
| `plugins/love` | `plugins/love/src` | Типы (`types.ts`), утилиты сетки/времени (`utils.ts`), OpenTelemetry-трейсинг звонка (`tracing.ts`) |
| `plugins/love-resources` | `plugins/love-resources/src` | Клиент: сторы, `meetings.ts`, `invites.ts`, `liveKitClient.ts`, `loveClient.ts`, Svelte-UI |
| `plugins/love-assets` | `plugins/love-assets/lang` | Локализация (12 языков) |
| `server-plugins/love-resources` | `server-plugins/love-resources/src` | Серверные триггеры: `OnUserMeetingInvite`, `OnEventUpdate` |
| `services/love` | `services/love/src` | HTTP-сервис: `/getToken`, `/webhook`, гости, записи, polling, биллинг, лимиты |
| `models/recorder`, `plugins/recorder`, `plugins/recorder-resources`, `plugins/recorder-assets` | - | Экранный рекордер воркспейса (MediaRecorder API, аплоад в Drive) - **не** запись встречи |
| `models/media`, `plugins/media`, `plugins/media-resources`, `plugins/media-assets` | - | Выбор микрофона/камеры, `toggleMicState`/`toggleCamState`, `WorkbenchExtension` |
| `packages/audio-dsp` | `packages/audio-dsp/src` | FFT/STFT-стек и spectral-gating шумоподавление, используются love-agent |
| `services/ai-bot/love-agent` | `services/ai-bot/love-agent/src` | Серверный LiveKit-агент: realtime STT (VAD, транскрибация) |
| `services/ai-bot/pod-ai-bot` | `services/ai-bot/pod-ai-bot/src` | Pluggable STT-провайдеры, REST `/summarize` (AI-саммари встречи) |

## Модель данных

Полная схема - `../love.md#2-модель-данных`. Классы (`plugins/love/src/types.ts`):

| Класс/enum | Смысл | Файл |
| --- | --- | --- |
| `Room extends Doc` | Слот на этаже: `type` (Video/Audio/Reception), координаты, `startWithTranscription/Recording` | `plugins/love/src/types.ts` |
| `Office extends Room` | Комната с `person: Ref<Person>` - персональный офис | `plugins/love/src/types.ts` |
| `ParticipantInfo extends Doc` | Присутствие в комнате, домен `DOMAIN_TRANSIENT`, только в памяти транзактора | `plugins/love/src/types.ts` |
| `MeetingEventLink extends Event` | Связь календарного Event с комнатой/встречей | `plugins/love/src/types.ts` |
| `MeetingSchedule extends Schedule` | Миксин на booking-page календаря | `plugins/love/src/types.ts` |
| `DevicesPreference extends Preference` | Настройки устройств (микрофон, noise cancellation, blur, камера) | `plugins/love/src/types.ts` |
| `MeetingStatus` (enum) | `Active`/`Finished`/`Pending`/`Scheduled` | `plugins/love/src/types.ts` |
| `MeetingMinutes extends Space` | Сам звонок: security-модель Space + `roomId`, `summary` (основной текст в поиске, `contentField` в `models/server-love`), `traceId`, счётчики | `plugins/love/src/types.ts` |
| `PendingRecording extends AttachedDoc` | Запись через LiveKit Egress, `egressId`/`format`/`status` | `plugins/love/src/types.ts` |
| `UserMeetingInvite extends Doc` | Invite/knock, домен `DOMAIN_TRANSIENT` + `TransientTTL(30s)` | `plugins/love/src/types.ts` |

## Как работает

Детальные протоколы (подключение, invite/knock, гости, запись) - `../love.md`, разделы 4-9. Здесь - сквозные цепочки для типовых сценариев.

1. **Подключение к митингу.** Клик по комнате -> `connectToMeeting()` в `plugins/love-resources/src/meetings.ts` -> `loveClient.getRoomToken()` (POST `/getToken`, `services/love/src/main.ts`, `decodeMeetingToken`) -> проверка `private`/`status` -> `listRooms`/`createRoom` в LiveKit -> `liveKitClient.connect()`. Строку `ParticipantInfo` создаёт не клиент, а сервер по вебхуку.
2. **Присутствие через webhook.** LiveKit `participant_joined` -> `/webhook` -> `LoveQueue` (партиции по workspace) -> `WebhookProcessor.handleJoinLeave` -> `upsertParticipantFromLiveKit` (`services/love/src/workspaceClient.ts`, ищет по `{person, meeting, sessionId}`, место считает `getFreeRoomPlace`, `plugins/love/src/utils.ts`).
3. **Invite (сценарий A1).** `sendInvites()` (`plugins/love-resources/src/invites.ts`) создаёт `invite-request` -> триггер `OnUserMeetingInvite` (`server-plugins/love-resources/src/index.ts`) создаёт `invite-response` у получателя -> accept -> `responseToInviteRequest()` (`invites.ts`) -> `connectToMeeting()`.
4. **Knock в приватную комнату.** `sendKnockRequest()` (`invites.ts`) -> триггер разворачивает на всех `owners` активного приватного `MeetingMinutes` -> accept любым owner -> `$push` в `members` -> knocker подключается.
5. **Автозавершение и reconciliation.** `services/love/src/polling.ts` каждый цикл: `closeRoomIfOwnerGone()` (по штампу `ownerLeftAt` в LiveKit-metadata), `closeRoomIfAgentsOnly()` (штамп `humansLeftAt`), `stopOrphanEgresses()`. `activateMeeting`/`finishMeeting` - `services/love/src/workspaceClient.ts`.
6. **Запись встречи.** `/startRecord` -> `RecordingProcessor.startRecording` (`services/love/src/recordings.ts`) резервирует `PendingRecording` через `createPendingRecording()` (`workspaceClient.ts`, `TxApplyIf`-транзакция, см. ниже) **до** вызова Egress; webhook `egress_ended` (`services/love/src/webhook.ts`) сохраняет файл (`saveFile`, `webhook.ts`) как `attachment.class.Attachment` на встрече - видео с `video/*` дальше подхватывает конвейер транскодирования (см. `../memory/video-transcoding-storage.md`).
7. **Участники и организаторы встречи.** `members`/`owners` у `MeetingMinutes` правит `MeetingAccessAttributeEditor` (`plugins/love-resources/src/components`): менять может owner встречи или владелец воркспейса, последнего owner и owners в members снять нельзя, новый owner сразу попадает в `members`. Удаление из `members` приватной встречи сначала сохраняется, затем клиент вызывает `/kickParticipant` (`loveClient.kickParticipant`) -> `kickParticipant` (`services/love/src/sessions.ts`) выкидывает человека из LiveKit-комнаты; owner или текущего member сервер не выкидывает (409).
8. **Закрытие встречи (`private`).** Поле в правой панели - `MeetingPrivateEditor`, кнопка "Закрыть комнату" и действие `ToggleRoomPrivacy` идут через `setMeetingPrivate()` (`plugins/love-resources/src/meetingPrivacy.ts`). Менять могут owner встречи и владелец воркспейса, остальным поле неактивно. Не-участнику перед закрытием показывается подтверждение, OK добавляет его в `members` тем же `update`. Не-участник закрытой встречи (на практике владелец воркспейса) видит в `EditMeetingMinutes` экран "Присоединиться" вместо описания, резюме, вложений и Activity: читать содержимое закрытого space могут только `members`. Раньше владелец видел эти поля (все, кроме Activity) и без членства.

## Фичи

Ниже - подтверждённые в коде группы и то, что не входило в `love.md`.

### Митинги, гости, invite/knock, присутствие, транскрипция, запись
Полностью описаны и проверены в `../love.md`, разделы 4-9 (жизненный цикл, подключение, присутствие, invite/knock, гости, запись/транскрипция) и §10 (исправленные дефекты D1-D27). Не дублируется здесь.

- **Транскрипция встречи в реальном времени.** Включается per-room (`Room.startWithTranscription`, настройка в карточке комнаты) или вручную во время звонка - кнопка-перо `TranscriptionButton.svelte` в `ControlBar.svelte`; итоговый текст виден в `TranscriptionTab.svelte` виджета встречи и как `MeetingMinutesTranscriptionPresenter`/`MeetingMinutesTranscriptionStatePresenter` (`MeetingMinutes.transcription`/`transcriptionState`, саммари - `MeetingMinutes.summary`). Realtime VAD и нарезка чанков - `services/ai-bot/love-agent/src/stream/` (`stt.ts`, `audio-analysis.ts`); pluggable STT-провайдеры и REST `/summarize` - `services/ai-bot/pod-ai-bot/src/transcription/` (`createTranscriptionProvider`, `providers/{deepgram,openai,server}.ts`). Протокол подключения и security - `../love.md`, разделы 4-9.
- **Запись встречи по умолчанию и её отключение.** Настройка комнаты переключает `Room.startWithRecording`; по умолчанию запись выключена (`false`), значение при создании комнаты берётся из настройки офиса воркспейса `OfficeSettings.defaultStartWithRecording` (тоже по умолчанию `false`), бэкфил старых комнат - `models/love/src/migration.ts`. Во время звонка кнопка `RecordingButton.svelte` в нижней панели звонка (красная, когда запись идёт) включает/выключает запись для конкретной встречи независимо от настройки комнаты; состояние и ссылки на готовые записи - `MeetingMinutesRecordingStatePresenter.svelte`/`PendingRecordingPresenter.svelte`. - `plugins/love-resources/src/components/{EditRoom.svelte,meeting/controls/RecordingButton.svelte,MeetingMinutesRecordingStatePresenter.svelte,PendingRecordingPresenter.svelte,AddRoomPopup.svelte}`, `models/love/src/migration.ts`.
- **Кто может создать комнату.** Кнопка «Добавить комнату» в шапке этажа доступна роли `User` (`Floor.svelte`, `hasAccountRole(me, AccountRole.User)`, попап `AddRoomPopup`); раскладка этажа («Редактировать офис») - только `Maintainer`. Гостевая ссылка доступна роли `User`. Настройки комнаты находятся в правой панели карточки; доступ к настройкам записи и транскрипции зависит от роли и включённого AI (`EditRoom.svelte`, `canOpenRoomSettings`).
- **Меню добавления комнаты.** Предлагает комнаты и офисы, без создания этажа. - `plugins/love-resources/src/components/AddRoomPopup.svelte`.
- **Ошибки гостевого входа.** Ошибки камеры отображаются отдельно от ошибок входа и пароля. Гостевая форма показывает предпросмотр камеры рядом с полями, а на узком экране - над ними; предпросмотр включается отдельно. Пароль, если требуется, находится перед кнопкой входа. Согласие на обработку данных и принятие трёх документов объединены в один флажок; разрешение записи и транскрибации остаётся отдельным. - `plugins/love-resources/src/components/guest/GuestJoinPopup.svelte`, `plugins/login-resources/src/components/ConsentCheckboxes.svelte`.
- **Создание встречи из Планировщика и гостевой join по ссылке.** `createMeeting()` (`plugins/love-resources/src/utils.ts`) на создании календарного `Event` вешает миксин `MeetingEventLink` (`type`, `linkVersion`, `meetingAccess`, `private`, `language`, `startWithRecording`, `startWithTranscription`, `reminderBefore`, `permanentMeeting`) **только на мастер серии** (`meetingMasterQuery`) и пишет гостевую ссылку в `event.location` (`getEventMeetingLink`, `login.function.GetInviteLink`). Планировщик (`plugins/time-resources`) открывает тот же попап `calendar.component.CreateEvent`, поэтому блок «Создать встречу» доступен и там; создаётся `PermanentMeeting` со ссылкой `MeetingEventLink.permanentMeeting`, а расписание остаётся у события. Карточка встречи в календаре и планировщике несёт бейдж входа (`MeetingEventBadge` через `calendar.extensions.EventCardExtensions`), напоминания доставляет открытый клиент (`meetingReminders.ts`, `reminderBefore`, по умолчанию 15 мин). Сессию (`MeetingMinutes`) на создании никто не создаёт: её открывает `resolveSession` сервиса love. Участник может начать встречу раньше, с привязкой к ближайшему вхождению с учётом переносов и отмен. Гость события может открыть сессию только в окне вхождения (`[старт − 15 мин, старт + 4 ч)`) и согласно настройке доступа. Статуса `Scheduled` в модели нет: `finishMeeting` терминален, новая сессия следующего вхождения создаётся заново. Удаление мастера серии и отмена одного вхождения завершают живые сессии (`OnEventUpdate`, `finishLiveSessions`); отмена приходит как копия с `isCancelled`, а не как `exdate`. Переход по ссылке - `GuestMeetingApp.svelte` (`/guestInfo`, `/guestJoin`, `services/love/src/guests.ts`): лобби показывает `passwordRequired`/`mode` (`before`, `live`, `after`), а открывать сессию в допустимое время вправе только `meetingAccess.start === 'link'`; при `members` гость ждёт, пока митинг начнёт участник. Для постоянной встречи с повторяющимся расписанием `link` сохраняет возможность гостевого старта вне окна. Отзыв ссылки - бамп `linkVersion`, истечение - `afterTtl`. Подробно - `../love.md`, §2.5, §7a и §8.

- **Представления «Встреч».** Таблица показывает доступные встречи участника. Календарь использует `MeetingEventLink` и исключает копии вхождений. В годовом виде отмечены дни со встречами; в месячном пустые дни подписаны, а кнопка создания выбирает дату ячейки. Штатный `ViewletSelector` переключает таблицу и календарь; по умолчанию открывается таблица. Переключатель показывает архивные встречи в обоих видах; по умолчанию они скрыты. В навигаторе список предстоящих встреч сворачивается шевроном и не включает архивные встречи. В календарном представлении скрыты события архивных встреч, если архив не включён. Старые адреса `groups` и `permanent` ведут во «Встречи». - `plugins/love-resources/src/components/{MeetingsView.svelte,MeetingViewSelector.svelte,UpcomingMeetingsNav.svelte,OfficeNavigator.svelte}`, `plugins/love-resources/src/officeView.ts`, `models/love/src/index.ts`.
- **Сохранённые представления.** Навигатор офиса показывает личные и доступные общие представления встреч и протоколов этажей через штатный `SavedView`. - `plugins/love-resources/src/components/OfficeNavigator.svelte`.
- **Настройки таблицы встреч.** Группировка скрыта; сортировка и переключатель архива доступны. - `models/love/src/index.ts`, `plugins/view-resources/src/components/ViewOptions.svelte`.
- **Расписание встречи.** На втором шаге мастера по умолчанию выбран режим "Без расписания": поля времени и напоминание скрыты. Режим "Быстрая встреча" выбирает "Сейчас" и предлагает готовые слоты. Ручной режим мастера и попап редактирования используют общие строки "Весь день", "Начало", "Окончание" и "Часовой пояс", встроенный повтор и компактное напоминание. Некорректное правило повтора блокирует создание и автосохранение расписания. В попапе переключатель "Расписание" включает расписание, изменения сохраняются автоматически; быстрых слотов в попапе нет. При создании из календаря автоматически выбран ручной режим с датой ячейки. Шаги мастера доступны нажатием, введённые данные сохраняются при переходах. - `plugins/love-resources/src/components/{PermanentMeetingForm.svelte,PermanentMeetingScheduleFields.svelte}`.
- **Адреса комнат и встреч.** Навигатор и ссылки на комнату или встречу открывают `/love/rooms/<id>` или `/love/meetings/<id>` без кнопки закрытия. Протокол поверх карточки открывается панелью; старые hash-ссылки сохраняют прежнее поведение. Техническая комната запланированной встречи скрыта в навигации, свойствах и звонке; вкладка звонка показывает имя встречи. Реальные комнаты доступны. - `plugins/love-resources/src/{officeView.ts,components/Hall.svelte,components/RoomMeetingsFooter.svelte,components/MeetingMinutesBreadcrumb.svelte,components/MeetingMinutesDocEditor.svelte}`, `models/love/src/index.ts`.
- **Служебная комната встреч.** Комната Scheduled не показывается в поиске чата и результатах фильтров, включая фильтры из адреса. Прямой переход к ней и Knock запрещены. Заголовки звонка показывают название конкретной встречи; пустое название или пробелы заменяются переводом «Встреча». Общий заголовок комнаты не зависит от текущего звонка.
- **Виды протоколов.** Контекстное меню завершённого протокола не предлагает гостевую ссылку. Фильтр архива включает архивные протоколы в выборку; фильтр комнат исключает технические Reception и Scheduled. Настройка цветов доступна в списке протоколов; таблицы её не показывают. - `models/love/src/index.ts`, `plugins/view-resources/src/components/filter/`.
- **Персональный офис.** Панорама этажа и навигатор открывают карточку человека с чатом по `/love/people/<office-id>`; при занятом приватном офисе доступны Knock и отмена запроса. Действия на аватарах остаются в меню участника. - `plugins/love-resources/src/components/{RoomPreview.svelte,PeopleNav.svelte,PersonOffice.svelte,RoomKnock.svelte}`.

- **Карточка человека.** В разделе «Личные встречи» открывается чат сотрудника с подписанными действиями вызова, истории и профиля; на узком экране остаются иконки. Прошедшие встречи офиса показываются справа. - `plugins/love-resources/src/components/{PeopleNav.svelte,OfficeNavigator.svelte,PersonOffice.svelte}`.

### Телеметрия звонков (FUSIO-261, после `love.md`)
- **Trace ID звонка.** `MeetingMinutes.traceId` генерируется при первом `getRoomToken()` и персистится на документе; все последующие HTTP-запросы клиента (`/getToken`, `/startRecord`, `/finishMeeting`, `/liveSessions`, `/language`, `/guestToken`, `/kickParticipant`) несут заголовок `traceparent` (W3C trace context) и `x-participant-id`. - `newCallTraceId()`, `callTraceParent()`, `plugins/love/src/tracing.ts`; `LoveClient.buildHeaders()`, `plugins/love-resources/src/loveClient.ts`.
- **Проброс trace в очередь.** `services/love/src/main.ts` читает `traceId` встречи и прокидывает `traceparent` в `ctx.with(...)` при обработке webhook-сообщения очереди, плюс атрибуты `meeting.id`/`participant.id` на HTTP-спан через middleware.
- **Аналитика сервиса.** `configureAnalytics('love', ...)` и `@hcengineering/measurements-otlp` подключены в `services/love/src/index.ts`.
- **Единый документ встречи.** Кнопка создателя показывает «Начать встречу» до запуска сессии и «Присоединиться к встрече» после запуска. Настройки отображаются в стандартной панели свойств; совместное описание находится в центре карточки. При обновлении прежнее текстовое описание переносится в совместный документ, если его ещё нет. Расписание открывается кнопкой рядом со ссылкой или из контекстного меню списка встреч; в меню карточки пункт настроек отсутствует. Изменения сохраняются автоматически. `PermanentMeeting` хранит участников, доступ и историю; расписание необязательно и хранится в связанном `Event`. Создание и редактирование расписания используют `PermanentMeetingForm` и общие с календарём поля времени `EventScheduleFields`; календарная сетка передаёт дату через `CreatePermanentMeetingPopup`. - `plugins/love-resources/src/{permanentMeetingSchedule.ts,components/PermanentMeetingForm.svelte}`, `models/love/src/migration.ts`.

### Надёжность записи и очереди (#444)
- **Атомарная резервация записи.** `createPendingRecording()` резервирует запись и проверяет "уже идёт запись" одной транзакцией `TxApplyIf` с `notMatch` по слоту `meeting+format`; протухшую резервацию без `egressId` отличает `reservedAfter`. Работает при нескольких репликах `services/love`. - `services/love/src/workspaceClient.ts` (`createPendingRecording`).
- **`updateMetadata` не бросает исключений.** До 3 попыток с задержкой, недоступная комната не блокирует топик очереди. - `services/love/src/utils.ts` (`updateMetadata`, `UPDATE_METADATA_ATTEMPTS`).
- **`finishMeeting` идемпотентен.** Повторный finish (webhook `room_finished` + polling) не перезаписывает `meetingEnd` и не сметает knock-инвайты следующей встречи в той же комнате (сравнение `endedAt`). - `services/love/src/workspaceClient.ts` (`cleanupInvitesForMeeting`).
- **Авто-старт записи по `QueueMeetingEvent.started` обёрнут в try/catch**, ошибка не вызывает повторную доставку сообщения очереди. - `services/love/src/main.ts`.

### Качество записи и демонстрации экрана
- **Пресет записи.** `RECORDING_PRESET` (`720p` / `1080p` / `1080p15fps`), по умолчанию `1080p`: в композите шаренный экран занимает только основную область кадра, при 720p текст интерфейса на 100% масштабе браузера нечитаем. Sanity-стенд держит `720p` (`tests/docker-compose.yaml`). - `getRecordingPreset`, `DefaultRecordingPreset`, `services/love/src/preset.ts`; `services/love/src/config.ts`.
- **Захват и кодек демонстрации экрана.** Захват без ограничения разрешения (`ScreenSharePresets.original`), 15 fps, VP8 с `contentHint: 'detail'` отдельно от камерного VP9, по умолчанию без simulcast (включается `LOVE_SCREEN_SHARE_SIMULCAST=true` у front -> `love.metadata.ScreenShareSimulcast`): для SVC-кодеков livekit-client подменяет hint на `motion`, дефолтный `ideal 1920x1080` заставляет Chrome box-фильтром ужимать Retina-экран до кодека, а половинный слой simulcast egress получает всякий раз, когда публикатор ставит верхний на паузу. - `screenShareCaptureOptions`, `screenSharePublishOptions`, `plugins/love-resources/src/liveKitClient.ts`.
- **Свой шаблон записи.** При заданном `RECORDING_TEMPLATE_URL` egress открывает страницу, которую раздаёт сам love на `/egress-template/`: без демонстрации - сетка камер, с демонстрацией - экран на полную высоту кадра, камеры в полосе справа (16:10) или одна плитка активного говорящего в углу (16:9). Камеры запрашиваются в слое по высоте плитки, скрытые видео SFU не отправляет. Если шаблон не сработал, запись идёт встроенной раскладкой: love проверяет страницу перед стартом, перезапускает запись по `egress_ended` с ошибкой шаблона и, если через 60 с egress так и не начал писать, заменяет его (`startWithBuiltInLayout`, `recoverStuckStart`, `templateStartFailed`; в логах `Recording template fallback`). Пустой URL - встроенная раскладка `grid`; адрес без `/` в конце дополняется (`normalizeTemplateUrl`). Страница собирается esbuild'ом под браузер в `bundle/template` (скрипт `bundle:template`) и копируется в образ. - `computeLayout`, `services/love/src/template/layout.ts`; страница `services/love/src/template/page.ts`, `services/love/template/index.html`; маршрут в `services/love/src/main.ts`; `customBaseUrl` в `RecordingProcessor.startRecord`, `services/love/src/recordings.ts`.
- **Плеер начинает с оригинала.** Запись открывается в `orig`, а не в 720p: hls.js иначе сеет стартовую оценку полосы битрейтом первого варианта с потолком 5 Mbps. - `HLS_START_BANDWIDTH`, `packages/hls/src/components/HlsVideo.svelte`.

### Lazy-load офисных данных (#464)
- **Разделение стартовых и по-требованию запросов.** `officeLoaded` (комнаты, `ParticipantInfo`, все встречи) грузится сразу при подключении клиента; этажи (`Floor`), `DevicesPreference`, `PendingRecording` и кэш person-ов офисов грузятся только при заходе на страницу офиса/настроек устройств/митинга через `ensureOfficeDetailsLoaded()`. - `plugins/love-resources/src/stores.ts`; вызовы из `Floor.svelte`, `Hall.svelte`, `LoveWidget.svelte`, `Settings.svelte`, `RecordingButton.svelte`, `CamSettingPopup.svelte`, `MicSettingPopup.svelte`, `speakingWhileMuted.ts`, `meetings.ts`.
- **Аналогично для участников воркспейса.** `ensureWorkspaceMembersLoaded()` - ленивая загрузка списка аккаунтов для инвайт-попапа. - `plugins/love-resources/src/stores.ts`, `InviteEmployeeButton.svelte`.

### Локализация дефолтных комнат (FUSIO-462)
- **Имена дефолтных комнат переведены.** `createDefaultRooms()` асинхронно переводит `AllHands`/`MeetingRoomNum`/`VoiceRoomNum` через `translate()` на языке воркспейса (передаётся в миграцию как `context.language`). - `plugins/love/src/utils.ts`, `models/love/src/migration.ts` (`createRooms`).

### Уведомление о knock (FUSIO-637)
- **Отдельные заголовок/текст для knock vs invite.** Knock в приватную комнату шлёт `JoinRequestTitle`/`JoinRequestBody` ("{name} wants to join the meeting"), invite - `MeetingRequest`/`IsKnocking`. - `server-plugins/love-resources/src/index.ts` (`createInviteNotificationTxs`), `plugins/love/src/plugin.ts`.

### Входящий звонок на телефон (FUSIO-1478, серверная часть)
- **Invite и knock звонят на телефон.** Уведомление `InviteNotification` несёт `call` (`inviteId` = invite-response, звонящий, `expiresAt` = +45 с); pod-notification шлёт VoIP push на `apns-voip://` и data-only на FCM/RuStore, без удержания на время активности в вебе. Конец звонка (cancel, accept, decline) триггер публикует как `call-cancel`. Контракт - [notifications.md](notifications.md), п.5, и README pod-notification. - `server-plugins/love-resources/src/index.ts` (`createInviteNotificationTxs`, `queueCallCancels`).
- **TTL invite не менялся.** `TransientTTL` 30 с, а invite живёт, пока звонящий шлёт heartbeat раз в 15 с (`renewOutgoingInvites`, `plugins/love-resources/src/invites.ts`), так что телефону после холодного старта хватает времени. Мобильный клиент в роли звонящего обязан слать тот же heartbeat.

### Recorder и Media (независимые от митинга)
- **Экранный рекордер воркспейса.** Записывает экран через `MediaRecorder`, чанкует и заливает в Drive; не связан с LiveKit Egress встречи. - `class Recorder`, `plugins/recorder-resources/src/recorder.ts`; `models/recorder/src/plugin.ts` (merge `WorkbenchExtension`).
- **Выбор микрофона/камеры.** `toggleCamState`/`toggleMicState`, `WorkbenchExtension` для попапа устройств. - `plugins/media-resources/src/utils.ts`.

Запись проверяет persisted disk-лимит через `BillingClient.getWorkspaceLimitStates` перед ручным и автоматическим стартом.
Транскрипция дополнительно проверяет tokens/transcript до изменения metadata при новом старте.
Исчерпание не останавливает текущую запись или транскрипцию. Повторные запросы и внутреннее восстановление записи продолжают разрешенную сессию.
Payment приходит через события; без `BILLING_URL` все проверки используют только события.
Ошибка billing запрещает новый старт.

## Пользовательская документация

| Фича | ru | en | Статус | Сверено | Расхождение |
| --- | --- | --- | --- | --- | --- |
| Транскрипция встречи в реальном времени | communication/live-transcription | communication/live-transcription | stale | 0.8.60 | скрины hulia-live-transcription*.png - апстримный Huly UI (Hulia, английский интерфейс); en liveTranscriptionViewAll - тоже апстримный, в ru на этом месте уже снят new-transcription.png |
| Запись встречи по умолчанию и её отключение | communication/live-transcription | communication/live-transcription | stale | 0.8.60 | см. выше - те же устаревшие скрины используются и для записи |
| Меню добавления комнаты | communication/virtual-office | communication/virtual-office | stale | - | Меню предлагает комнаты и офисы без создания этажа. |
| Ошибки гостевого входа | communication/invite-link | - | stale | - | Гостевая форма изменена: предпросмотр включается отдельно, согласия объединены. |
| Настройки таблицы встреч | - | - | plan | - | |
| Сохранённые представления встреч и протоколов | - | - | plan | - | |
| Создание встречи из Планировщика и гостевой join по ссылке | communication/invite-link | - | stale | 0.8.63 | Не описаны обязательное название, выделяемая гостевая ссылка и кнопка «Закрыть» на последнем экране, радиокнопки быстрого и ручного выбора времени на втором шаге, настройки пароля, местное время начала и представления «Таблица / Календарь». |
| Встречи и карточка человека | - | - | plan | - | Редактирование встречи в карточке, настройки комнаты в правой панели, расписание, таблица, календарь и карточка человека с чатом и прошлыми встречами. |
| Trace ID звонка | - | - | internal | - | |
| Проброс trace в очередь | - | - | internal | - | |
| Аналитика сервиса | - | - | internal | - | |
| Атомарная резервация записи | - | - | internal | - | |
| `updateMetadata` не бросает исключений | - | - | internal | - | |
| `finishMeeting` идемпотентен | - | - | internal | - | |
| Авто-старт записи по `QueueMeetingEvent.started` обёрнут в try/catch | - | - | internal | - | |
| Пресет записи | - | - | internal | - | |
| Захват и кодек демонстрации экрана | - | - | internal | - | |
| Свой шаблон записи | - | - | internal | - | |
| Плеер начинает с оригинала | - | - | internal | - | |
| Разделение стартовых и по-требованию запросов | - | - | internal | - | |
| Аналогично для участников воркспейса | - | - | internal | - | |
| Имена дефолтных комнат переведены | - | - | plan | - | |
| Отдельные заголовок/текст для knock vs invite | - | - | plan | - | |
| Invite и knock звонят на телефон | - | - | plan | - | |
| TTL invite не менялся | - | - | internal | - | |
| Экранный рекордер воркспейса | - | - | plan | - | |
| Выбор микрофона/камеры | communication/virtual-office | communication/virtual-office | stale | 0.8.60 | (стр. не использует скриншоты; апстримные видео/iframe и ошибки про запись на Диск/право редактирования офиса/подпись кнопки исправлены); переключатели настроек приведены к маленькому размеру UI-кита |

## Куда смотреть, если нужно...

- Изменить правила размещения на сетке этажа -> `getFreeRoomPlace()`, `plugins/love/src/utils.ts` (см. также `../love.md#62-правила-размещения`).
- Изменить окно входа в scheduled-встречу -> `SCHEDULED_JOIN_LEAD_MS`/ `SCHEDULED_MEETING_WINDOW_MS`, `isScheduledJoinable()`, `plugins/love/src/utils.ts`.
- Добавить новый REST-эндпоинт сервиса love -> `services/love/src/main.ts` (роуты)
  + при необходимости `decodeMeetingToken`, `services/love/src/utils.ts`. Не забыть headers через `LoveClient.buildHeaders()` для трейсинга, если эндпоинт дергает клиент.
- Поменять текст/логику invite или knock -> `plugins/love-resources/src/invites.ts` (клиент) + `server-plugins/love-resources/src/index.ts` (триггер `OnUserMeetingInvite`).
- Изменить поведение записи/квоты записи -> `services/love/src/recordings.ts` (`RecordingProcessor`), `services/love/src/workspaceClient.ts` (`createPendingRecording`, транзакционная резервация).
- Изменить разрешение/битрейт записи или кодек демонстрации экрана -> `services/love/src/preset.ts`, `plugins/love-resources/src/liveKitClient.ts` (`setScreenShareEnabled`).
- Изменить раскладку записи (где экран, где камеры) -> `services/love/src/template/layout.ts` (`computeLayout`, покрыт `templateLayout.test.ts`), отрисовка и сигнал старта egress - `services/love/src/template/page.ts`.
- Изменить STT-провайдер или его настройки -> `services/ai-bot/pod-ai-bot/src/transcription/` (`createTranscriptionProvider`, `providers/{deepgram,openai,server}.ts`).
- Изменить realtime VAD/STT в комнате -> `services/ai-bot/love-agent/src/stream/` (`stt.ts`, `audio-analysis.ts`).
- Изменить дефолтные комнаты/этаж при создании воркспейса -> `createDefaultRooms()`, `plugins/love/src/utils.ts` + `models/love/src/migration.ts` (`createRooms`).
- Изменить биллинг/лимиты митингов -> `services/love/src/billing.ts`, `services/love/src/limits.ts`.
- Добавить поле в `MeetingMinutes`/`Room`/`UserMeetingInvite` -> `plugins/love/src/types.ts`
  + модель в `models/love/src` + миграция при необходимости.
- Добавить/поменять i18n-строку -> `plugins/love-assets/lang/*.json` (12 языков, включая `en.json`/`ru.json`).
- Поправить lazy-loading офисных данных -> `plugins/love-resources/src/stores.ts` (`ensureOfficeDetailsLoaded`, `ensureWorkspaceMembersLoaded`).

## Настройки и конфигурация

- `services/love/src/config.ts` - обязательные env (`ACCOUNTS_URL`, `LIVEKIT_*`, `SECRET` и др.); падает при импорте, если чего-то нет.
- `EGRESS_REQUEST_TIMEOUT_SEC` - таймаут запроса к LiveKit `EgressClient` (по умолчанию 30s).
- Krisp noise-cancellation (платный LiveKit add-on) удалена вместе с зависимостью `@livekit/krisp-noise-filter`; шумоподавление микрофона - только WebRTC `noiseSuppression` по `DevicesPreference.noiseCancellation` (`liveKitClient.ts`).
- `DevicesPreference` (`micEnabled`, `noiseCancellation`, `blurRadius`, `camEnabled`, `speakingWhileMutedAlert`) - персональные настройки устройств, `plugins/love/src/types.ts`.
- `Room.startWithTranscription`/`startWithRecording`/`startPrivate` - настройки на комнату.

## Тесты

- Unit: `plugins/love/src/__tests__/getFreeRoomPlace.test.ts`, `plugins/love-resources/src/__tests__/` (`stores.lazy.test.ts`, `loveClient.record.test.ts`, `meetings.*.test.ts`), `server-plugins/love-resources/src/__tests__/` (invite/knock/heartbeat/events), `services/love/src/__tests__/` (webhook, polling, recordings, finishMeeting, workspaceClient, utils, guests, edge-cases).
- Integration: `api-tests/api/src/__tests__/love-invite-flow.test.ts` (+ `.benchmark.test.ts`).
- Sanity Playwright: `tests/sanity/tests/love/meetings.all.spec.ts` (агрегирует ~65 тестов из соседних `meetings.*.tests.ts`), page objects в `tests/sanity/tests/model/love/`.
- Полный перечень файлов, команды запуска, окружение (`meetings-ws`, LiveKit локально) - `../love.md#11-тесты`.

## Связанные документы

- [`../meeting-recording-quality.md`](../meeting-recording-quality.md) - качество записи: что сделано и зачем, цена решений, сравнение с Zoom и Meet.
- [`../love.md`](../love.md) - основной документ: модель данных, security, протоколы подключения/присутствия/invite-knock/гостей/записи, исправленные дефекты, тесты, QA-сценарии.
- [`../memory/love-service-replication.md`](../memory/love-service-replication.md) - почему `services/love` не может полагаться на process-local состояние.
- [`../memory/presence-fanout.md`](../memory/presence-fanout.md) - рассылка presence на каждый workspace.
- [`../memory/love_invite_multitab.md`](../memory/love_invite_multitab.md) - `senderSessionId`/`acceptedSessionId` guard подробно.
- [`../memory/love_one_person_two_meetings.md`](../memory/love_one_person_two_meetings.md) - баг с зависшей комнатой при переходе между митингами.
- [`../memory/love_recording_button_stuck.md`](../memory/love_recording_button_stuck.md) - `/startRecord` -> 409 already-running.
- [`../memory/love_workspace_switch_kills_meeting.md`](../memory/love_workspace_switch_kills_meeting.md) - переключение воркспейса завершает звонок у всех.
- [`../memory/love_agent_prebuffer.md`](../memory/love_agent_prebuffer.md) - pre-buffer нарезки чанков в `love-agent`.
- [`../memory/sanity_love_wall_time.md`](../memory/sanity_love_wall_time.md) - где sanity-прогон love тратит время.
- [`../memory/video-transcoding-storage.md`](../memory/video-transcoding-storage.md) - что происходит с сохранённой записью встречи дальше (HLS, storage accounting).
- [`../aibot.md`](../aibot.md) - как `love-agent` встроен в общий AI-конвейер (STT -> aibot -> billing).
