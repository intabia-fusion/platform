# HR, подбор персонала (Recruit) и обучение (Training)

> Сверено с кодом: коммит 39ae47eb6f, 2026-09-23.

Три независимых приложения на общей платформе: HR - оргструктура компании (отделы, сотрудники) и заявки на отпуск/больничный/удалёнку; Recruit - воронка найма (вакансия -> кандидат -> отклик -> собеседование); Training - корпоративное обучение с тестами (курс -> назначение -> попытка). Сущности: `Department`/`Staff`/`Request` (HR), `Vacancy`/`Candidate`/`Applicant`/`Review` (Recruit), `Training`/`TrainingRequest`/`TrainingAttempt` (Training). HR и Training наследованы от hcengineering (Anticrm/Hardcore Engineering) практически без изменений; в Recruit поверх наследованной базы есть содержательные правки Intabia Fusion (иерархия типов задач, `plugins/recruit/src/model.ts`).

## Где код

| Пакет | Путь | Роль |
| --- | --- | --- |
| `@hcengineering/hr/model` | `plugins/hr/src/model.ts` | Модель HR: `Department`, `Staff`, `Request`, `RequestType`, `PublicHoliday` |
| `@hcengineering/hr/server-model` | `plugins/hr/src/server-model.ts` | Регистрация серверных триггеров/presenter'ов HR в модель (`Trigger`-документы) |
| `@hcengineering/hr` | `plugins/hr` | Типы, id действий/уведомлений, константы `RequestType` (без UI) |
| `@hcengineering/hr-resources` | `plugins/hr-resources` | Svelte UI: `Schedule`, `Structure`, формы Department/Request |
| `@hcengineering/hr` | `plugins/hr` | Иконки, переводы HR |
| `@hcengineering/hr/server` | `plugins/hr/src/server.ts` | Объявление серверного плагина HR (заглушки `Resource`) |
| `@hcengineering/server-hr-resources` | `server-plugins/hr-resources` | Реализация триггеров `OnDepartmentStaff`/`OnDepartmentRemove`/`OnEmployee`/`OnEmployeeDeactivate` |
| `@hcengineering/recruit/model` | `plugins/recruit/src/model.ts` | Модель воронки найма: `Vacancy`, `Candidate`, `Applicant`, `Review`, `Opinion`, статусы |
| `@hcengineering/recruit/server-model` | `plugins/recruit/src/server-model.ts` | URL/Identifier/SearchPresenter, `LinkIdProvider`, триггер `OnRecruitUpdate` |
| `@hcengineering/recruit` | `plugins/recruit` | Типы, id действий, email-шаблоны, permission `ForbidCreateVacancy` |
| `@hcengineering/recruit-resources` | `plugins/recruit-resources` | Svelte UI: Vacancies/Talents/Applications/Reviews, `actionImpl.ts`, фильтры |
| `@hcengineering/recruit` | `plugins/recruit` | Иконки, переводы Recruit |
| `@hcengineering/recruit/server` | `plugins/recruit/src/server.ts` | Объявление серверного плагина recruit (заглушки) |
| `@hcengineering/server-recruit-resources` | `server-plugins/recruit-resources` | Реализация `OnRecruitUpdate` и URL/Identifier-presenter'ов (формат `APP-{n}`/`VCN-{n}`) |
| `@hcengineering/training/model` | `plugins/training/src/model.ts` | Модель `Training`, `TrainingRequest`, `TrainingAttempt`, роли QARA/Manager/QualifiedUser |
| `@hcengineering/training/server-model` | `plugins/training/src/server-model.ts` | Wiring серверных функций Training в модель |
| `@hcengineering/training` | `plugins/training` | Типы (`TrainingAttemptState`), id, генерация кода `TR-{n}` |
| `@hcengineering/training-resources` | `plugins/training-resources` | Svelte UI (60+ компонентов), actions, routing, функции доступа (`can*`) |
| `@hcengineering/training` | `plugins/training` | Иконки, переводы Training |
| `@hcengineering/training/server` | `plugins/training/src/server.ts` | Объявление серверного плагина (заглушки) |
| `@hcengineering/server-training-resources` | `server-plugins/training-resources` | Реализация `TrainingRequestNotificationTypeMatch`, Url/TitlePresenter |
| `@hcengineering/questions(-resources/-assets)` | `plugins/questions/src/model.ts`, `plugins/questions*` | Отдельная модель вопросов/ответов (`Question`, `Answer`, `Assessment`); используется только Training |

## Модель данных

### HR (домен `DOMAIN_HR = 'hr'`, `plugins/hr/src/model.ts`)

| Класс | Смысл | Файл |
| --- | --- | --- |
| `TDepartment` | Иерархия отделов: `parent`, `name`, `description`, `teamLead`, `members[]`, `subscribers[]`, `managers[]`, каналы/вложения/комментарии | `plugins/hr/src/model.ts` |
| `TStaff` | Mixin на `contact.mixin.Employee`, добавляет `department: Ref<Department>` | `plugins/hr/src/model.ts` |
| `TRequest` | Заявка (AttachedDoc к Staff): `department`, `type: Ref<RequestType>`, `description`, `tzDate`/`tzDueDate` (тип `TzDate`: год/месяц/день/offset) | `plugins/hr/src/model.ts` |
| `TRequestType` | Встроенные типы (домен `DOMAIN_MODEL`): Vacation(-1), Sick(-1), PTO(-1), PTO2(-0.5), Overtime(+1), Overtime2(+0.5), Remote(0) | `plugins/hr/src/model.ts` |
| `TPublicHoliday` | Праздник: `title`, `description`, `date` (TzDate), `department` | `plugins/hr/src/model.ts` |

Числовое `value` типа заявки - множитель для расчёта дней отпуска/остатка, а не готовый баланс (см. "Как работает").

### Recruit (типовая воронка построена поверх `task`/`contact`)

| Класс | Смысл | Файл |
| --- | --- | --- |
| `TVacancy extends TProject` | Вакансия = проект трекера: `fullDescription` (коллаборативный документ, FullText), `attachments`, `dueTo`, `location`, `company: Ref<Organization>`, `comments`, `number`, `polls` | `plugins/recruit/src/model/types.ts` |
| `TCandidate` | Mixin на `contact.class.Person`: `title`, `applications`, `onsite`/`remote`, `source`, `skills` (Collection TagReference), `reviews`, `vacancyMatch`, `polls` | `plugins/recruit/src/model/types.ts` |
| `TVacancyList` | Mixin на `contact.class.Organization`, поле `vacancies` | `plugins/recruit/src/model/types.ts` |
| `TApplicant extends TTask` | Отклик: `attachedTo` = Candidate (readonly), `space` = Vacancy, `startDate`, `assignee` (рекрутер), `status` (собственный атрибут `recruit.attribute.State`), `polls`. Серверный заголовок (`ApplicationTitlePresenter`, plugins/recruit/src/server-model.ts) - имя кандидата, как клиентский `AppTitleProvider`: им подписан чат отклика в навигаторе и уведомления; переименование кандидата превью отклика не обновляет | `plugins/recruit/src/model/types.ts` |
| `TReview extends calendar.class.Event` | Собеседование: `number`, `verdict`, `application: Ref<Applicant>`, `company`, `opinions`. Серверные заголовок (`title`, а не кандидат, как у события) и идентификатор (`RVE-<number>`) - `ReviewTitlePresenter`/`ReviewIdentifierPresenter`, как клиентские провайдеры | `plugins/recruit/src/model/types.ts` |
| `TOpinion` | AttachedDoc к Review: `number`, `description` (markup), `value`, `attachments`, `comments` | `plugins/recruit/src/model/types.ts` |
| `TApplicantTaskType` | Конкретный класс корневого task type Applicant (механизм "task type как класс") | `plugins/recruit/src/model/types.ts` |

Статусы воронки `defaultApplicantStatuses`: Backlog -> HR Interview -> Technical Interview -> Test task -> Offer -> Won/Lost (Offer - статус, не отдельная модель) - `plugins/recruit/src/model/spaceType.ts`.

### Training (домен `DOMAIN_TRAINING = 'training'`, `plugins/training/src/model-types.ts`)

| Класс | Смысл | Файл |
| --- | --- | --- |
| `TTraining` | Курс: `code` (`TR-{n}`), `revision`, `author`/`owner`, `state`, `passingScore` (Percentage, default 100), `releasedOn`/`releasedBy`, `questions` (Collection `questions.class.Question`), `requests` | `plugins/training/src/model-types.ts` |
| `TTrainingRequest` | Назначение (AttachedDoc к Training): `owner`, `trainees: Ref<Employee>[]`, `dueDate`, `maxAttempts`, `attempts`, `canceledOn`/`canceledBy` | `plugins/training/src/model-types.ts` |
| `TTrainingAttempt` | Попытка: `seqNumber`, `state` (`draft`/`failed`/`passed`, `plugins/training/src/types.ts`), `answers` (Collection `questions.class.Answer`), `score`, `assessmentsTotal`/`assessmentsPassed` | `plugins/training/src/model-types.ts` |
| `Question`/`Answer`/`Assessment` (пакет `plugins/questions`) | Генерик-база вопросов/ответов (домен `questions`), 3 вида: SingleChoice/MultipleChoice/Ordering, каждый - обычный и "оцениваемый" (Assessment) вариант | `plugins/questions/src/model.ts` |

Training не связан с задачами трекера: импорт `@hcengineering/tracker/model` используется только чтобы скрыть действие "создать связанный issue" через `view.mixin.IgnoreActions` (`plugins/training/src/model.ts`), а не для связывания.

## Как работает

1. **Приём в отдел (HR).** Person получает mixin `contact.mixin.Employee` -> триггер `OnEmployee` (`server-plugins/hr-resources/src/index.ts`) автоматически навешивает `hr.mixin.Staff` с `department = hr.ids.Head` (корневой отдел "Organization", создаётся миграцией `create-defaults-v2`, `server-plugins/hr-resources/src/migration.ts`), если сотрудник активен и не GUEST.
2. **Перевод сотрудника между отделами.** Изменение `Staff.department` -> `TxMixin` ловит триггер `OnDepartmentStaff` (`server-plugins/hr-resources/src/index.ts`), который поднимается по цепочке `parent` (`buildHierarchy`) и добавляет/убирает сотрудника в `members[]` каждого отдела-предка - членство денормализовано по всей ветке дерева, не только в прямом отделе.
3. **Заявка на отпуск.** `CreateRequest.svelte` создаёт `TRequest` с `type` и датами, проверяя только пересечение с уже поданными заявками (`getRequests`); расчёт дней форма не делает. Итоговое число дней и остаток считают `getRequestDays`/`getTotal` (`plugins/hr-resources/src/utils.ts`) в компонентах графика (`MonthTableView.svelte`/`YearView.svelte`): умножают число дней на `RequestType.value`; для отрицательных типов (отпуск/больничный) считаются только будние дни (с учётом `PublicHoliday`), для положительных (Overtime) - все дни. Уведомления по заявкам в модели закомментированы (`plugins/hr/src/model.ts`, все четыре блока `// TODO: FIXME LATER`) - реально не отправляются.
4. **Отклик на вакансию (Recruit).** Кандидат = `contact.class.Person` + mixin `Candidate`. Экшен `CreateApplication`/`CreateGlobalApplication` (`plugins/recruit/src/model.ts`) создаёт `Applicant` (task) в `space` = Vacancy со статусом Backlog из `defaultApplicantStatuses`. Смена статуса внутри вакансии - `SelectStatus`; перенос отклика в другую вакансию делает `MoveApplicant` (`plugins/recruit/src/model.ts`), который меняет `space` и выбирает стартовый статус в новой вакансии - отдельного workflow-движка нет.
5. **Собеседование.** `CreateReview` на карточке кандидата (`plugins/recruit/src/model/review.ts`) создаёт `Review extends calendar.class.Event` - собеседование одновременно попадает в календарь и в таблицу Reviews; участники позже добавляют `Opinion` через `CreateOpinion` (`plugins/recruit/src/model/review.ts`).
6. **Назначение обучения (Training).** `TrainingRequestCreator.svelte` создаёт `TrainingRequest` с `trainees[]`/`dueDate`/`maxAttempts`; сотрудник проходит `TrainingAttempt` (answers -> `questions` плагин, состояние `draft`->`passed`/`failed` по `passingScore`). Уведомление "SentYouATrainingRequest" (`plugins/training/src/index.ts`) реализовано через `MessageNotificationType` `training.notification.TrainingRequest` (`plugins/training/src/model.ts`), в отличие от HR - работает.

## Фичи

### HR
- **Оргструктура.** Дерево отделов с руководителем и списком участников на каждом уровне; создание отдела - действие `CreateDepartment`, быстрый перевод сотрудника в другой отдел прямо из списка - действие-`ValueSelector` `Department` на `Staff`. - `TDepartment`, `plugins/hr/src/model.ts`.
- **Автозачисление в отдел.** Новый Employee автоматически получает Staff-mixin и попадает в корневой отдел. - `OnEmployee`, `server-plugins/hr-resources/src/index.ts`.
- **Каскадное удаление отдела.** `ArchiveDepartment` разрешён только если `members.length == 0` и это не корневой Head-отдел; `OnDepartmentRemove` каскадно удаляет дочерние отделы (на один уровень) и снимает Staff-mixin с бывших членов. - `plugins/hr/src/model.ts`, `server-plugins/hr-resources/src/index.ts`.
- **График отпусков.** `Schedule.svelte` показывает заявки сотрудников по месяцам/году через дочерний `ScheduleView.svelte`, учитывает `PublicHoliday`. - `plugins/hr-resources/src/components/schedule/`.
- **Типы заявок с весом.** 7 предустановленных типов с числовым `value` для расчёта остатка дней; значение непосредственно не редактируется через UI, только смена типа внутри своей "полярности". - `plugins/hr-resources/src/components/EditRequestType.svelte`.

### Recruit
- **Вакансия на движке проектов.** Vacancy = `task.class.Project`, воронка настраивается через `ProjectTypeDescriptor VacancyType` + `TaskTypeDescriptor Application`. - `plugins/recruit/src/model/spaceType.ts`.
- **Кандидат как mixin контакта.** Одна и та же персона может быть кандидатом на несколько вакансий (`applications` = коллекция Applicant). - `TCandidate`, `plugins/recruit/src/model/types.ts`.
- **Запрет создания вакансий по permission.** `ForbidCreateVacancy` - настраиваемое в ролях ограничение на `TxCreateDoc` для Vacancy. - `plugins/recruit/src/model/permissions.ts`.
- **Собственная нумерация.** Identifier отклика (`APP-{n}`) пишется в персистентное поле миграцией (`server-plugins/recruit-resources/src/migration.ts`, вместе с sequences); идентификатор вакансии (`VCN-{n}`) в БД не хранится, а вычисляется на лету presenter'ом (`getSequenceId`, `server-plugins/recruit-resources/src/index.ts`).
- **Таксономия навыков.** Категории тегов кандидата подгружаются из `@anticrm/skillset` при инициализации воркспейса. - `server-plugins/recruit-resources/src/migration.ts`.
- **Письмо кандидату.** Экшен `WriteEmail` открывает Gmail-композер, виден только если у Applicant есть email-канал (`ApplicantHasEmail`). - `plugins/recruit/src/model.ts`.
- **Навигатор: Компании, Соискатели, Навыки.** Разделы приложения Recruit `organizations` (список компаний-клиентов вакансий, viewlet `TableVacancyList` на `VacancyList`), `talents` (список кандидатов, viewlet `TableCandidate`) и `skills` (управление тегами навыков, `SkillsView`); создание кандидата - диалог `CreateCandidate`, назначение рекрутера на отклик - действие `AssignRecruiter` (`ValueSelector` по `assignee`). - `plugins/recruit/src/model.ts` (`navigatorModel.specials` ~140-250, `AssignRecruiter` ~1236-1255).
- **Короткие ссылки.** `LinkIdProvider` (deep-link, человекочитаемый URL) для Vacancy/Applicant/Opinion/Review; `SearchPresenter` (full-text поиск) только для Vacancy/Applicant; основной текст Vacancy в индексе - `fullDescription` (`contentField`), у Applicant основного текста нет, весь текст в `fulltextExtra`. - `plugins/recruit/src/server-model.ts`.

### Training
- **Приложение "Тренинги".** Отдельное workbench-приложение; разделы навигатора: Все тренинги, Мои тренинги, Входящие запросы, Отправленные запросы, Результаты (подчинённых), Мои результаты - положение и видимость зависят от роли (trainee/trainer); отдельная категория настроек воркспейса "Тренинги" (`AccountRole.Maintainer`). - `training.app.Training`, `plugins/training/src/model.ts` (`defineApplication`, `defineSettings`).
- **Управление тренингом и запросом на прохождение.** Контекстные действия на тренинге: изменить владельца, опубликовать (Release), дублировать, создать новую версию (Draft), назначить запрос на прохождение, удалить; на запросе (TrainingRequest) - изменить владельца, отменить запрос. - `plugins/training/src/model.ts` (`defineTraining` ~257-346, `defineTrainingRequest` ~548-576).
- **Версионируемый курс.** `revision`/`state`/`releasedOn` - курс можно редактировать в черновике и выпускать новую редакцию. - `plugins/training/src/model-types.ts`.
- **Тест с проходным баллом.** Вопросы - отдельная сущность (`questions.class.Question`), попытка считает `assessmentsPassed`/`assessmentsTotal` и сравнивает со `passingScore`. - `plugins/training/src/model-types.ts`, `plugins/questions/src/model.ts`.
- **Ролевая модель QARA/Manager/QualifiedUser.** 8 отдельных permission на "чужие" курсы/заявки (не свои же). - `plugins/training/src/model-roles.ts`.
- **Ограниченный доступ для прохождения теста.** Создание `Answer` разрешено с `AccountRole.Guest` через `core.mixin.TxAccessLevel` - сотруднику не нужна повышенная роль, чтобы пройти тест. - `plugins/questions/src/model.ts`.
- **Связь с Controlled Documents (QMS).** UI Training показывает привязанный контролируемый документ (`TrainingPanelOverview.svelte`), но это только презентационная связь - поля в схеме нет.

## Пользовательская документация

| Фича | ru | en | Статус | Сверено | Расхождение |
| --- | --- | --- | --- | --- | --- |
| Оргструктура | team-resources/human-resources | team-resources/human-resources | off | - | выключено на проде: hr |
| Автозачисление в отдел | - | - | internal | - | |
| Каскадное удаление отдела | - | - | internal | - | |
| График отпусков | team-resources/human-resources | team-resources/human-resources | off | - | выключено на проде: hr |
| Типы заявок с весом | team-resources/human-resources | team-resources/human-resources | off | - | выключено на проде: hr |
| Вакансия на движке проектов | additional-modules/recruiting | additional-modules/recruiting | off | - | выключено на проде: recruit |
| Кандидат как mixin контакта | additional-modules/recruiting | additional-modules/recruiting | off | - | выключено на проде: recruit |
| Запрет создания вакансий по permission | - | - | off | - | не документируем |
| Собственная нумерация | additional-modules/recruiting | additional-modules/recruiting | off | - | выключено на проде: recruit |
| Таксономия навыков | additional-modules/recruiting | additional-modules/recruiting | off | - | выключено на проде: recruit |
| Письмо кандидату | - | - | off | - | не документируем |
| Навигатор: Компании, Соискатели, Навыки | additional-modules/recruiting | additional-modules/recruiting | off | - | выключено на проде: recruit |
| Короткие ссылки | - | - | internal | - | |
| Приложение "Тренинги" | additional-modules/trainings | additional-modules/trainings | off | - | выключено на проде: training |
| Управление тренингом и запросом на прохождение | additional-modules/trainings | additional-modules/trainings | off | - | выключено на проде: training |
| Версионируемый курс | additional-modules/trainings | additional-modules/trainings | off | - | выключено на проде: training |
| Тест с проходным баллом | additional-modules/trainings | additional-modules/trainings | off | - | выключено на проде: training |
| Ролевая модель QARA/Manager/QualifiedUser | - | advanced-settings/roles | off | - | выключено на проде: training |
| Ограниченный доступ для прохождения теста | - | - | internal | - | |
| Связь с Controlled Documents (QMS) | additional-modules/trainings | additional-modules/trainings | off | - | выключено на проде: training |

## Куда смотреть, если нужно...

- Добавить новый тип отпуска/заявки - `plugins/hr/src/model.ts` (RequestType docs) + переводы `plugins/hr`.
- Изменить логику расчёта дней/остатка отпуска - `plugins/hr-resources/src/utils.ts` (`getRequestDays`, `getTotal`).
- Изменить поведение при увольнении/деактивации - `OnEmployeeDeactivate`, `server-plugins/hr-resources/src/index.ts`.
- Добавить/поменять статус воронки найма - `plugins/recruit/src/model/spaceType.ts` (`defaultApplicantStatuses`).
- Добавить действие над кандидатом/вакансией - `plugins/recruit/src/model.ts` (блок actions, ~1023-1580) + `plugins/recruit-resources/src/actionImpl.ts`.
- Изменить вопросы/варианты ответа в тестах - `plugins/questions/src/model.ts` (не в training, общий пакет).
- Поменять права ролей Training (QARA/Manager/QualifiedUser) - `plugins/training/src/model-roles.ts`.
- Добавить presenter/уведомление для TrainingRequest - `server-plugins/training-resources/src/functions`.
- Полностью отключить модуль на self-hosted инсталляции - env `DISABLED_FEATURES` (см. ниже).

## Настройки и конфигурация

`DISABLED_FEATURES` - env-переменная front-сервиса (`pods/front/src/__start.ts`), список через запятую. Поддерживает `hr`, `recruit` и `training` (полностью прячут приложение из workbench: плагин с этим id убирается из UI-модели) - `docs/disableFeatures.md`.

## Тесты

- Sanity Recruit: `tests/sanity/tests/recruiting/{vacancies,talents,applications,reviews,skills, companies,interview}.spec.ts`, page objects в `tests/sanity/tests/model/recruiting/`.
- Sanity Training: отдельных тестов не найдено.
- Unit (`__tests__`, только переводы i18n): `plugins/hr/src/__tests__/lang.test.ts`, `plugins/recruit/src/__tests__/lang.test.ts`, `plugins/training/src/__tests__/lang.test.ts`.
- `qms-tests/sanity-ws-qms/` содержит бэкап-снэпшоты с данными hr/training (для интеграционных тестов backup/restore), отдельных spec-файлов по HR/Training там нет.

## Связанные документы

- [../architecture.md](../architecture.md) - как плагин/модель/server-plugin связаны на уровне платформы.
- [../disableFeatures.md](../disableFeatures.md) - полный список `DISABLED_FEATURES`.
- [../workflow.md](../workflow.md) - отдельный движок переходов статусов задач (Recruit его не использует, статусы воронки - обычные task-статусы).
