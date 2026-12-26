# Планировщик / Календарь

> Сверено с кодом: коммит 39ae47eb6f, 2026-09-23.

Планировщик (Time) - личные и проектные задачи (ToDo) с временными слотами (WorkSlot) в календаре; Team Planner - командный вид занятости коллег; Календарь (Calendar) - события, повторяемость RFC5545, бронируемые расписания, синхронизация с Google/CalDAV; Pulse - realtime-присутствие (кто смотрит документ, набор текста, кросс-воркспейс непрочитанное). Сущности: `ToDo`, `WorkSlot`, `Calendar`/`Event`, `BusySlot`.

## Где код

| Пакет | Путь | Роль |
| --- | --- | --- |
| @hcengineering/time/model | `plugins/time/src/model.ts` | Модель ToDo/WorkSlot/ProjectToDo, действия, миграции |
| time | `plugins/time`, `plugins/time/src/assets.ts`, `plugins/time/src/lang.ts`, `plugins/time/lang/*.json` | Типы, ресурсы (ids/strings) плагина Планировщик; ресурсы и переводы |
| time-resources | `plugins/time-resources` | UI планировщика, Team Planner, drag/drop |
| `@hcengineering/time/server` | `plugins/time/src/server.ts` | Типы серверного плагина (триггеры, ToDoFactory) |
| server-time-resources | `server-plugins/time-resources` | Серверные триггеры ToDo/WorkSlot/Issue |
| `@hcengineering/time/server-model` | `plugins/time/src/server-model.ts` | Регистрация серверных триггеров time в модели, `SearchPresenter` ToDo (основной текст - `description`) |
| calendar/model | `plugins/calendar/src/model.ts` | Модель Calendar/Event/BusySlot/Schedule, миграции |
| `@hcengineering/calendar/server-model` | `plugins/calendar/src/server-model.ts` | Серверные триггеры calendar, `SearchPresenter` Event (основной текст - `description`) |
| calendar | `plugins/calendar`, `plugins/calendar/src/assets.ts`, `plugins/calendar/src/lang.ts`, `plugins/calendar/lang/*.json` | Типы плагина, recurrence/busy-утилиты; ресурсы и переводы |
| calendar-resources | `plugins/calendar-resources` | UI календаря (DayCalendar, Schedule, CalDAV) |
| server-calendar-resources | `server-plugins/calendar-resources` | Триггеры Event, синк BusySlot, очередь Google |
| calendar (сервис) | `services/calendar/pod-calendar` | Синк с Google Calendar (IncomingSyncManager) |
| calendar-mailer | `services/calendar/pod-calendar-mailer` | Email-уведомления календаря |
| pulse | `plugins/pulse`, `plugins/pulse/src/model.ts` | Типы и модель DocumentPresence/TypingIndicator/WorkspacesNotification |
| presence-resources | `plugins/presence-resources` | UI-потребитель presence/typing |

## Модель данных

| Класс/тип | Смысл | Файл |
| --- | --- | --- |
| `TToDo` | Личная/проектная задача, домен `DOMAIN_TIME` (`'time'`) | `plugins/time/src/model.ts` |
| `TProjectToDo` | ToDo проекта, `attachedSpace` обязателен (спейс `task.class.Project`) | `plugins/time/src/model.ts` |
| `TWorkSlot` | Слот ToDo как календарное событие (`extends TEvent`, `attachedTo: Ref<ToDo>`) | `plugins/time/src/model.ts` |
| `TTodoAutomationHelper` | `onDoneTester: Resource<TodoDoneTester>` - реализацию регистрирует только `@hcengineering/github/server-model` (`services/github/github/src/server-model.ts`), вызовов в коде нет | `plugins/time/src/model.ts` |
| `ToDoPriority` | `High/Medium/Low/NoPriority/Urgent` | `plugins/time/src/index.ts` |
| `ToDo.reassignedTo` | `Ref<Person> \| null`, hidden - носитель tx при переназначении (FUSIO-38) | `plugins/time/src/model.ts` |
| `TCalendar` / `TExternalCalendar` | Календарь пользователя / внешний (Google/CalDAV), домен `DOMAIN_CALENDAR` (`'calendar'`) | `plugins/calendar/src/model.ts` |
| `TEvent` | Событие, домен `DOMAIN_EVENT` (`'event'`); `eventId` - ключ участник-копий | `plugins/calendar/src/model.ts` |
| `TReccuringEvent` / `TReccuringInstance` | Мастер серии (RFC5545 `rules`) / материализованное вхождение-оверрайд | `plugins/calendar/src/model.ts` |
| `TBusySlot` | Free/busy без содержимого, домен `DOMAIN_BUSY` (`'busy'`), индекс `{person, dueDate}` | `plugins/calendar/src/model.ts`, индекс |
| `TSchedule` | Бронируемое расписание (`meetingDuration`, `availability`, `timeZone`) | `plugins/calendar/src/model.ts` |
| `AccessLevel` | `FreeBusyReader/Reader/Writer/Owner` | `plugins/calendar/src/index.ts` |
| `Visibility` | `'public' \| 'freeBusy' \| 'private'` | `plugins/calendar/src/index.ts` |
| `DocumentPresence` | Кто смотрит документ, TTL 10с | `plugins/pulse/src/model.ts` |
| `TypingIndicator` | Индикатор набора, TTL 3с | `plugins/pulse/src/model.ts` |
| `WorkspacesNotification` | Непрочитанное по аккаунту среди воркспейсов, TTL 300с | `plugins/pulse/src/model.ts` |

## Как работает

1. **Создание личного ToDo.** Действие `time.action.CreateToDo`/`CreateToDoGlobal` открывает попап `CreateToDoPopup` -> `TToDo` пишется в `PersonSpace` владельца (без `attachedSpace`) -> `plugins/time/src/model.ts`.
2. **ToDo из Issue.** Назначение ассайни или перевод Issue в Active/ToDo создаёт `TProjectToDo` в спейсе проекта: `createIssueHandler`/`getCreateToDoTx` -> `server-plugins/time-resources/src/index.ts`. Обратной связи ToDo -> статус Issue больше нет (FUSIO-38, снято: `IssueToDoDone`, `OnToDoRemove`, ветка Won/Lost) - см. `docs/memory/planner-todo-issue-decoupling.md`.
3. **Переназначение Issue.** `changeIssueAssigneeHandler` (`server-plugins/time-resources/src/index.ts`) не закрывает ToDo старого исполнителя: ставит `reassignedTo = newAssignee`, режет будущие WorkSlot'ы через `trimWorkSlots` по текущему времени; новый ToDo не создаётся, если у нового исполнителя уже есть открытый.
4. **Закрытие задачи (Won/Lost).** Диалог `time.function.SuggestCloseToDos` (`plugins/time-resources/src/index.ts`, вызывается из `StatusEditor.svelte` и `StatusSelector.svelte` через `getResource`) предлагает закрыть свои открытые ToDo тому, кто закрыл задачу; drag в канбане и workflow-переходы идут мимо диалога - статус Issue ToDo не гасит.
5. **WorkSlot <-> TimeSpendReport.** `OnWorkSlotCreate/Update/Remove` (`server-plugins/time-resources/src/index.ts`) создают/пересчитывают/удаляют `TimeSpendReport` 1:1 через новое поле `TimeSpendReport.workslot` (`plugins/tracker/src/model/types.ts`); удаление ToDo каскадом сносит WorkSlot'ы (коллекция `workslots`), те - отчёты. Split "потрачено/запланировано" на чтении: `splitEventsDuration` (`plugins/time-resources/src/utils.ts`) по слотам, `splitReportedTime` (`plugins/tracker/src/index.ts`) по отчётам.
6. **Создание события календаря.** `onEventCreate` создаёт participant-copies события в `PersonSpace` каждого участника по общему `eventId`, ставит в очередь Google-синка `putEventToQueue`, синхронно синкает `BusySlot` (`syncBusySlot` -> `slotTxes`/`masterSlotTxes`, по одному слоту на участника, только у owner-копии); `onEventMixin` тем же путём реплицирует изменения mixin'ов на participant-copies - `server-plugins/calendar-resources/src/index.ts`.
7. **Синхронизация с Google Calendar.** `IncomingSyncManager` (`services/calendar/pod-calendar/src/sync.ts`) тянет внешние события, пишет их в персональный спейс через `getPersonSpace`/`resolvePersonSpace`, исходящие изменения уходят через очередь `putEventToQueue`.
8. **Pulse: набор текста.** ai-bot пишет `TypingIndicator` каждые `TYPING_REFRESH_MS=2000` мс (TTL 3с) - `services/ai-bot/pod-ai-bot/src/workspace/workspaceClient.ts`; `TransientMiddleware` истекает документ раз в секунду, если писать перестали (`foundations/server/packages/middleware/src/transient.ts`).
9. **Pulse: кросс-воркспейс непрочитанное.** account-service генерирует `WorkspacesNotification` из `accountWorkspaceBadgeStatus` (`server/account-service/src/presence.ts`), шлёт по online-TX-шине; `server-plugins/notification-resources/src/middleware.ts` подменяет `objectSpace` на реальный `PersonSpace` получателя; клиент читает через `workspacesNotificationStore` (`plugins/workbench-resources/src/workbench.ts`).

## Фичи

### Планировщик
- **CRUD ToDo.** `CreateToDo`/`CreateToDoGlobal`/`EditToDo`/`DeleteToDo` (Meta+Backspace) + навигация `GotoTimePlaning`/`GotoTimeTeamPlaning`. - `plugins/time/src/model.ts`.
- **ToDo к чужим сущностям.** Mixin `time.mixin.ItemPresenter` на `tracker.Issue`/`document.Document`/ `lead.Lead`/`recruit.Applicant`. - `plugins/time/src/model.ts`.
- **Приложение "Планировщик".** `time.app.Me` -> `Me.svelte` -> `PlanView.svelte`, три панели (навигатор/план/календарь). - `plugins/time/src/model.ts`.
- **Drag/drop ToDo.** Store `dragging` + `ToDoDraggable.svelte`, режимы `ToDosMode`. - `plugins/time-resources/src/dragging.ts`, `plugins/time-resources/src/index.ts`.
- **Переназначение/закрытие ToDo при работе с Issue (FUSIO-38).** См. "Как работает" п.3-5. - `server-plugins/time-resources/src/index.ts`, `docs/memory/planner-todo-issue-decoupling.md`.
- **Миграция слотов.** `moveWorkSlotsToTargetSpace` переносит WorkSlot из общего Calendar-спейса в спейс ToDo пачками по 500. - `server-plugins/time-resources/src/migration.ts`.

### Team Planner (FUSIO-1308)
- **Группировка занятости по людям.** `groupTeamData` строит `EventPersonMapping` (слоты + события + busy) с `calcOverlap`; `createDayGroups`/`groupsForDay` - кэш на день. - `plugins/time-resources/src/components/team/utils.ts`.
- **Режимы вида.** `PlannerViewSwitch` переключает `PlannerCalendarMode = 'personal'|'team-calendar'|'team'`; `TeamContent.svelte` - строгие фильтры по проекту+человеку. - `plugins/time-resources/src/index.ts`, `plugins/time-resources/src/components/PlannerViewSwitch.svelte`.
- **Годовая сетка занятости.** `YearCalendar.svelte` (год x люди на BusySlot), `DayCell.svelte` (рабочий день 8-20), `BusyElement.svelte`. - `plugins/time-resources/src/components/team/calendar/`.
- **PersonDayWidget.** Виджет воркбенча - день конкретного человека из ячейки командного календаря. - `plugins/time/src/model.ts`, `plugins/time-resources/src/components/team/PersonDayWidget.svelte`.
- **Демо-данные.** CLI `generate-planner-data` (dev/tool) заполняет воркспейс проектами/issues/ToDo/ слотами/событиями по тем же правилам размещения слотов. - `dev/tool/src/plannerData.ts`, `docs/memory/planner-demo-data-tool.md`.

### Календарь
- **Recurrence RFC5545.** `generateRecurringValues` (DAILY/WEEKLY/MONTHLY/YEARLY) + `getAllEvents` собирают базовые/развёрнутые/переопределённые события в окно. `ReccurancePopup` позволяет выбирать дни недели, дни или порядковые дни месяца и месяцы года. Проверка не допускает пустые обязательные селекторы, некорректный интервал или окончание до начала. - `plugins/calendar/src/utils.ts`.
- **Поля времени события.** `EventScheduleFields` используется созданием и редактированием события и формой встречи; дата, часовой пояс и повтор выбираются общими элементами. Ручная форма мастера и редактор расписания встречи используют одинаковые поля и встроенный повтор. - `plugins/calendar-resources/src/components/EventScheduleFields.svelte`.

- **Правка вхождения серии.** `updateReccuringInstance` предлагает изменить это событие, следующие события или всю серию. - `plugins/calendar-resources/src/utils.ts`, `plugins/calendar-resources/src/components/EditEvent.svelte`.
- **Удаление вхождения серии.** `calendar.action.DeleteRecEvent` (здесь выбор области остался). - `plugins/calendar/src/model.ts`.
- **Бронируемое расписание.** `TSchedule` + публичная ссылка `PublicScheduleURL`, `ScheduleEditor.svelte`/ `ScheduleNavSection.svelte`. - `plugins/calendar/src/model.ts`, `plugins/calendar/src/index.ts`.
- **Google Calendar.** `calendarIntegrationKind = 'google-calendar'`, `services/calendar/pod-calendar` (`IncomingSyncManager`). - `plugins/calendar/src/index.ts`, `services/calendar/pod-calendar/src/sync.ts`.
- **CalDAV.** `caldavIntegrationKind = 'caldav'`, `CalDavAccess.svelte` (сервер/аккаунт/пароль). - `plugins/calendar/src/index.ts`, `plugins/calendar-resources/src/components/CalDavAccess.svelte`.
- **Настройки.** Виджет `calendar.ids.CalendarWidget` (`plugins/calendar/src/model.ts`), категория `calendar.ids.Settings`.
- **HULY -> Default.** Миграция `fillCalendarUserAndAccess` переименовывает личный календарь (FUSIO-112). - `server-plugins/calendar-resources/src/migration.ts`.

### Busy-модель (FUSIO-1308)
- **BusySlot.** Free/busy без содержимого (`title` только для public), домен `DOMAIN_BUSY`. - `plugins/calendar/src/model.ts`.
- **busySlotData / getBusyIntervals.** Единая форма записи слота (сервер-триггер и миграция общие) + развёртка в интервалы с мержем перекрытий по человеку. - `plugins/calendar/src/utils.ts`.
- **Server-триггер синка.** `syncBusySlot`/`slotTxes`/`masterSlotTxes`, `masterOverrides` для переопределённых вхождений серии. - `server-plugins/calendar-resources/src/index.ts`.
- **Миграция бэкфила.** `fillBusySlots`. - `server-plugins/calendar-resources/src/migration.ts`.
- **DayCalendar.** Календарь на день с read-only busy-подложкой коллег (тонкие полосы на пересечениях). - `plugins/calendar-resources/src/components/DayCalendar.svelte`.
- **layout.ts.** `LaidOutSpan`/`layoutColumns` - раскладка перекрывающихся событий по колонкам. - `plugins/calendar-resources/src/layout.ts`.

### Pulse (`@hcengineering/pulse`)
- **DocumentPresence.** Кто сейчас смотрит документ (TTL 10с), потребитель - `presence-resources/src/presence.ts`.
- **TypingIndicator.** Индикатор набора (TTL 3с); пишет ai-bot. - `services/ai-bot/pod-ai-bot/src/workspace/workspaceClient.ts`.
- **WorkspacesNotification.** Кросс-воркспейс unread по аккаунту (TTL 300с), генерирует account-service, доставка по online-TX-шине, store `workspacesNotificationStore`. - `server/account-service/src/presence.ts`, `plugins/workbench-resources/src/workbench.ts`.
- **Исключение из activity.** `services/activity/src/worker.ts` пропускает pulse-классы при генерации activity-сообщений.

## Пользовательская документация

| Фича | ru | en | Статус | Сверено | Расхождение |
| --- | --- | --- | --- | --- | --- |
| CRUD ToDo | task-tracking/creating-action-items | task-tracking/creating-action-items | ok | 0.8.60 | |
| ToDo к чужим сущностям | task-tracking/creating-action-items, knowledge-management/documents-action-items | task-tracking/creating-action-items, knowledge-management/documents-action-items | partial | 0.8.60 | описано только назначение активности из документа; из описания задачи (Issue)/лида/кандидата (`time.mixin.ItemPresenter`) не показано |
| Приложение "Планировщик" | task-tracking/creating-action-items | task-tracking/creating-action-items | partial | 0.8.60 | не описаны три панели приложения (навигатор/план/календарь) и переключение режимов вида |
| Drag/drop ToDo | task-tracking/scheduling-action-items | task-tracking/scheduling-action-items | ok | 0.8.60 | |
| Переназначение/закрытие ToDo при работе с Issue (FUSIO-38) | task-tracking/scheduling-action-items | task-tracking/scheduling-action-items | partial | 0.8.60 | не описаны переназначение исполнителя (ToDo старого исполнителя остаётся открытым, будущие слоты удаляются, уведомление) и предложение закрыть действия при закрытии задачи |
| Миграция слотов | - | - | internal | - | |
| Группировка занятости по людям | team-resources/team-planner | team-resources/team-planner | ok | 0.8.60 | |
| Режимы вида | team-resources/team-planner | team-resources/team-planner | ok | 0.8.60 | |
| Годовая сетка занятости | - | - | plan | - | |
| PersonDayWidget | - | - | plan | - | |
| Демо-данные | - | - | internal | - | |
| Recurrence RFC5545 | team-resources/create-event | - | stale | 0.8.60 | не раскрыты варианты повторения (DAILY/WEEKLY/MONTHLY/YEARLY), только общая строка «Повтор события», без селекторов дней и месяцев и проверки корректности правила |
| Удаление вхождения серии | - | - | plan | - | |
| Бронируемое расписание | - | - | plan | - | |
| Google Calendar | integrations/google-calendar | integrations/google-calendar | off | - | выключено в продукте |
| CalDAV | - | - | off | - | выключено в продукте |
| Настройки | integrations/google-calendar | integrations/google-calendar | off | - | выключено в продукте |
| HULY -> Default | - | - | internal | - | |
| BusySlot | team-resources/team-planner | team-resources/team-planner | ok | 0.8.60 | |
| busySlotData / getBusyIntervals | - | - | internal | - | |
| Server-триггер синка | - | - | internal | - | |
| Миграция бэкфила | - | - | internal | - | |
| DayCalendar | team-resources/team-planner | team-resources/team-planner | partial | 0.8.60 | не описана read-only подложка занятости коллег (тонкие полосы на пересечениях) в дневном календаре |
| layout.ts | - | - | internal | - | |
| DocumentPresence | knowledge-management/collaborative-editing | knowledge-management/collaborative-editing | partial | 0.8.60 | страница не разделяет presence (кто сейчас смотрит документ, TTL 10с) и awareness-курсоры совместного редактирования - описан только клик по иконке участника для перехода к курсору |
| TypingIndicator | - | - | internal | - | |
| WorkspacesNotification | - | - | internal | - | |
| Исключение из activity | - | - | internal | - | |

## Куда смотреть, если нужно...

- Добавить поле в ToDo -> `plugins/time/src/model.ts` (класс `TToDo`) + `plugins/time/src/index.ts` (интерфейс `ToDo`).
- Изменить, где живёт слот проектного ToDo -> `getWorkSlotSpace`, `plugins/time-resources/src/utils.ts`.
- Поменять логику переназначения/закрытия ToDo при смене Issue -> `server-plugins/time-resources/src/index.ts` (`changeIssueAssigneeHandler`, `changeIssueStatusHandler`, `trimWorkSlots`).
- Поправить пересчёт TimeSpendReport по слоту -> `server-plugins/time-resources/src/index.ts` (`OnWorkSlotCreate/Update/Remove`).
- Изменить разбивку "потрачено/запланировано" -> `plugins/time-resources/src/utils.ts` (`splitEventsDuration`) и `plugins/tracker/src/index.ts` (`splitReportedTime`).
- Добавить режим Team Planner -> `PlannerCalendarMode`, `plugins/time-resources/src/index.ts`, `TeamContent.svelte`.
- Изменить правило повторяемости событий -> `plugins/calendar/src/utils.ts` (`generateRecurringValues`, `getAllEvents`); в быстрой ветке `generateMonthlyValues`/`generateYearlyValues` `byMonthDay` по умолчанию берётся из локального `getDate()`, а сама дата собирается через `Date.UTC` с UTC-геттерами - в не-UTC поясе может разойтись на день.
- Изменить синк BusySlot -> `server-plugins/calendar-resources/src/index.ts` (`syncBusySlot`, `slotTxes`) + миграция `fillBusySlots` (`server-plugins/calendar-resources/src/migration.ts`).
- Добавить интеграцию внешнего календаря -> `plugins/calendar/src/index.ts` (`IntegrationKind`), `services/calendar/pod-calendar/src/sync.ts` (`IncomingSyncManager`).
- Изменить TTL/поведение presence -> `plugins/pulse/src/model.ts` (`core.mixin.TransientTTL`).
- Найти, кто читает WorkspacesNotification -> `plugins/workbench-resources/src/workbench.ts` (`workspacesNotificationStore`), `server-plugins/notification-resources/src/middleware.ts`.

## Настройки и конфигурация

- `calendar.metadata.CalDavServerURL` - адрес CalDAV-сервера по умолчанию (`plugins/calendar/src/index.ts`).
- `calendar.metadata.PublicScheduleURL` - базовый URL публичных ссылок расписания (`plugins/calendar/src/index.ts`).
- Категория настроек `calendar.ids.Settings` (группа `settings-account`) - подключение/отключение Google/CalDAV, дефолтный календарь.
- `TransientTTL` пакета pulse (10с / 3с / 300с) задаётся в модели, не через env.

## Тесты

- Unit (jest): `plugins/calendar/src/__tests__/busy-slot-data.test.ts`, `busy.test.ts`; `plugins/calendar-resources/src/__tests__/layout.test.ts`; `plugins/time-resources/src/__tests__/queries.test.ts`, `splitEventsDuration.test.ts`; `plugins/time-resources/src/components/team/__tests__/dayGroups.test.ts`, `utils.test.ts`.
- Sanity (Playwright): `tests/sanity/tests/planning/team-planner.spec.ts`, `todos.spec.ts`, `plan.spec.ts`; `tests/sanity/tests/calendar/calendar-recurring.spec.ts`, `calendar-participants.spec.ts`, `calendar.spec.ts`.
- api-tests (API): `api-tests/api/src/__tests__/calendar-busy.test.ts`, `planner-spaces.test.ts`, `planner.fixtures.ts`.

## Связанные документы

- [../pulse.md](../pulse.md) - архитектурное решение Pulse (transient docs вместо отдельного WS-сервиса).
- [../new-pulse.md](../new-pulse.md) - исходный план миграции с `foundations/hulypulse`.
- [../time-tracking.md](../time-tracking.md) - оценка/учёт времени на Issue (TimeSpendReport, remainingTime).
- [../memory/planner-todo-issue-decoupling.md](../memory/planner-todo-issue-decoupling.md) - FUSIO-38, развязка ToDo/Issue, переназначение, split потрачено/запланировано.
- [../memory/team-planner-filters.md](../memory/team-planner-filters.md) - ClassFilters на `time.class.ToDo`.
- [../memory/calendar-busy-slot-api-tests.md](../memory/calendar-busy-slot-api-tests.md) - API-тесты BusySlot.
- [../memory/planner-spaces-api-tests.md](../memory/planner-spaces-api-tests.md) - тесты владения спейсами слотов.
- [../memory/planner-demo-data-tool.md](../memory/planner-demo-data-tool.md) - CLI `generate-planner-data`.
- [../memory/presence-fanout.md](../memory/presence-fanout.md) - Presence: логин и кросс-воркспейс непрочитанное
