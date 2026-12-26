# CRM / Контакты (Contact, Lead)

> Сверено с кодом: коммит 39ae47eb6f, 2026-09-23.

Базовая подсистема платформы: люди (Person), организации (Organization), сотрудники (Employee), каналы связи (Channel) и подтверждённые соц-идентичности (SocialIdentity), на которых строится вход в систему, упоминания, назначения и уведомления. Модуль `lead` (воронка продаж) - надстройка поверх Contact/Task, ведёт Customer (миксин на контакте) через стадии Funnel до Won/Lost.

## Где код

| Пакет | Путь | Роль |
| --- | --- | --- |
| @hcengineering/contact/model | plugins/contact/src/model.ts, models/all/src/contact.ts | классы Contact и регистрация модели |
| `@hcengineering/contact/server-model` | plugins/contact/src/server-model.ts | регистрация серверных триггеров/презентеров contact в билд-модели |
| plugins/contact | plugins/contact/src | типы, утилиты (ensureEmployee, поиск, аватары), клиентский кэш персон |
| plugins/contact-resources | plugins/contact-resources/src | Svelte-компоненты, фильтры, resolvers, сторы (employeeByIdStore и т.п.) |
| plugins/contact | plugins/contact/lang | переводы UI contact (12 языков) |
| `@hcengineering/contact/server` | plugins/contact/src/server.ts | id триггеров/функций (декларации) |
| server-plugins/contact-resources | server-plugins/contact-resources/src | реализация триггеров (OnEmployeeCreate, OnPersonCreate, OnContactDelete...), серверные утилиты (`utils.ts`) и миграции |
| @hcengineering/lead/model | plugins/lead/src/model.ts | модель Funnel/Lead/Customer, стадии воронки |
| `@hcengineering/lead/server-model` | plugins/lead/src/server-model.ts | регистрация серверных презентеров lead |
| plugins/lead | plugins/lead/src | типы Funnel/Lead/Customer |
| plugins/lead-resources | plugins/lead-resources/src | UI воронки (Kanban/List/Table, создание лида) |
| plugins/lead | plugins/lead/lang | переводы UI lead (12 языков) |
| `@hcengineering/lead/server` | plugins/lead/src/server.ts | id серверных presenter-функций |
| server-plugins/lead-resources | server-plugins/lead-resources/src | реализация presenter-функций (URL/идентификатор лида) |

## Модель данных

| Класс | Смысл | Файл |
| --- | --- | --- |
| `TContact` | база: `name` (FullText), скрытые `avatarType`/`avatar`/`avatarProps`, коллекции `channels`/`attachments`/`comments`, `city` (FullText) | `plugins/contact/src/model.ts` |
| `TChannel` (AttachedDoc) | канал связи: `provider`, `value` (FullText), `items`, `lastMessage` | `plugins/contact/src/model.ts` |
| `TSocialIdentity` (AttachedDoc к Person) | подтверждённая идентичность: `key`/`type`/`value`(FullText)/`verifiedOn`/`isDeleted`; `_id` совпадает с `PersonId` | `plugins/contact/src/model.ts` |
| `Person` (наследует `Contact`) | `personUuid` (связь с глобальным аккаунтом), `birthday`, `socialIds`, `profile` (карточка UserProfile) | `plugins/contact/src/model.ts` |
| `TMember` (AttachedDoc) | привязка произвольного `Contact` к организации | `plugins/contact/src/model.ts` |
| `Organization` (наследует `Contact`) | `description` (Markup), `members` | `plugins/contact/src/model.ts` |
| `TStatus` (AttachedDoc к Employee) | статус сотрудника: `name`, `dueDate` | `plugins/contact/src/model.ts` |
| `TEmployee` (миксин на Person) | `active`, `role: USER \| GUEST`, `statuses`, `position`, `timezone` | `plugins/contact/src/model.ts` |
| `TPersonSpace` | личное пространство: `person` + `account` (AccountUuid) | `plugins/contact/src/model.ts` |
| `TTranslation` (Preference на Employee) | настройки автоперевода: `enabled`, `translateTo`, `dontTranslate` | `plugins/contact/src/model.ts` |
| `TRecentlyUsedPersonsPreference` | недавно использованные назначаемые (`assignees`) | `plugins/contact/src/model.ts` |
| `TFunnel extends TProject` | воронка: `fullDescription` (FullText) | `plugins/lead/src/model/types.ts` |
| `TLead extends TTask` | `attachedTo: Ref<Customer>` (ReadOnly), `startDate`, `title` (FullText), `assignee`, `status`, `space: Ref<Funnel>` | `plugins/lead/src/model/types.ts` |
| `TCustomer` (миксин на Contact) | `leads`, `customerDescription`, `website`, `industry`, `labels` | `plugins/lead/src/model/types.ts` |

Каналы связи (провайдеры): Phone, LinkedIn, Twitter, GitHub, Facebook, Homepage, Whatsapp, Profile, Viber - `models/all/src/contact.ts`. Провайдеры соц-идентичностей (используются для входа): Email, Huly, Phone, Google, GitHub, Telegram - `models/all/src/contact.ts`.

## Как работает

1. **Вход в систему -> Person/Employee/PersonSpace.** Клиент логинится -> вызывается `ensureEmployee`/`ensureEmployeeForPerson`, `plugins/contact/src/utils.ts` (реализация): по `personUuid` или подтверждённой `SocialIdentity` находится либо атомарно создаётся `Person` (через `TxApplyIf`, чтобы конкурентные логины не создали дубликат), подтягиваются/создаются `SocialIdentity`-записи, затем ставится миксин `Employee`. Присвоение миксина (`TxMixin(Employee, active=true)`) триггерит `OnEmployeeCreate`, `server-plugins/contact-resources/src/index.ts`, который под `control.withScope` создаёт личный `PersonSpace` (`createPersonSpace`, если его ещё нет) и добавляет аккаунт в пространства с `autoJoin: true` (для GUEST - в read-only guest пространства).
2. **Создание Person -> карточка UserProfile.** `TxCreateDoc(Person)` триггерит `OnPersonCreate`, `server-plugins/contact-resources/src/index.ts`: создаётся `card.class.UserProfile` и `Person.profile` проставляется на неё.
3. **Удаление контакта.** `TxRemoveDoc(Contact)` -> `OnContactDelete`, `server-plugins/contact-resources/src/index.ts`, удаляет связанные `Member`-записи в организациях.
4. **Обновление канала -> подписка на уведомления.** `TxUpdateDoc(Channel, $inc.items)` -> `OnChannelUpdate`, `server-plugins/contact-resources/src/index.ts`, создаёт `Collaborator` для отправившего аккаунта.
5. **Мерж дублирующихся персон.** Действие `contact.action.MergePersons`, `models/all/src/contact.ts`, открывает `plugins/contact-resources/src/components/MergePersons.svelte`; `merge()` переносит выбранные поля/каналы/соц-идентичности/миксины на `targetPerson`, `updateAllRefs` переписывает ссылки на исходную персону во всех классах, `accountClient.mergeSpecifiedPersons` мержит персоны на уровне глобального account-сервиса, после чего `sourcePerson` удаляется.
6. **Lead в воронке.** Создание `Lead` (`CreateLead`) привязывает его к `Customer`-миксину на контакте и к `Funnel` (`space`); статус берётся из `defaultLeadStatuses`, `plugins/lead/src/model/spaceType.ts` (Backlog -> Incoming -> Negotiation -> OfferPreparing -> MakeADecision -> ContractConclusion -> Won/Lost). Табличное/канбан/списочное представления - `plugins/lead/src/model.ts` (см. ниже).

## Фичи

### Contact

- **Навигация и создание контактов (Сотрудники/Гости/Люди/Компании).** Приложение «Контакты» делит навигатор на спецразделы: Сотрудники (`role != GUEST`), Гости (`role = GUEST`), Люди (`Person` без миксина `Employee`, видимость - `PersonsSpecialVisibleIf`), Компании (видимость - `CompaniesSpecialVisibleIf`); создание гостя/персоны/компании - отдельные диалоги (создание сотрудника и его seat-лимиты - см. ниже). - `contact.app.Contacts`, `models/all/src/contact.ts`; `CreateGuest.svelte`/`CreatePerson.svelte`/`CreateOrganization.svelte`, `plugins/contact-resources/src/components/`.
- **Race-safe создание Person/Employee при логине.** `ensureEmployeeForPerson` параллелит поиск персоны/соц-идентичностей в один round-trip и использует `TxApplyIf`, чтобы конкурентные вызовы не создавали дубликаты Person/SocialIdentity/Employee. - `ensureEmployeeForPerson`, `plugins/contact/src/utils.ts`.
- **Клиентский кэш персон.** Синхронные геттеры персон/соц-идентичностей по `PersonId`/`Ref<Person>` с подгрузкой в фоне. - `ContactCache`, `plugins/contact/src/cache.ts`; обёртки `plugins/contact/src/utils.ts`.
- **Мерж дублирующихся персон.** См. сценарий 5. - `MergePersons.svelte`, `plugins/contact-resources/src/components/MergePersons.svelte`.
- **Фильтры по каналам связи.** "Есть в", "Нет в", "Есть сообщения", "Есть новые сообщения" - фильтрация контактов по факту/новизне переписки в канале. - `filterChannelHasMessagesResult`, `filterChannelHasNewMessagesResult`, `plugins/contact-resources/src/utils.ts` (регистрация - `models/all/src/contact.ts`).
- **Личное пространство (PersonSpace).** Создаётся автоматически при первой активации `Employee`. - `createPersonSpace`, `server-plugins/contact-resources/src/index.ts`.
- **Автоперевод сообщений.** Настройка per-employee: включение, целевой язык, список исключённых языков. - `TTranslation`, `plugins/contact/src/model.ts`; UI-стор `plugins/contact-resources/src/translation.ts`.
- **Автосинхронизация таймзоны браузера.** При смене таймзоны устройства обновляет `Employee.timezone`; пишет только если сменилась таймзона именно этого устройства (иначе несколько сессий в разных зонах бесконечно перетирали друг друга, FUSIO-1344). - `syncMyEmployeeTimezone`, `plugins/contact-resources/src/timezone.ts`.
- **Скрытие отдельных каналов по региону.** Флагом `hide-ru-banned-channels` из UI-списка провайдеров убираются LinkedIn/Twitter/Facebook/Viber/Whatsapp. - `BANNED_CHANNEL_PROVIDERS`, `plugins/contact-resources/src/utils.ts`.
- **Правка чужих сотрудников.** User ниже Maintainer не может менять Person другого сотрудника, вешать миксин Employee на чужую персону и создавать/менять/переносить Channel, чей родитель - чужой сотрудник (родитель берётся из сохранённого канала, не из tx). Свой Person, не-сотрудники, Maintainer и Owner без ограничений; UI показывает такие поля только для чтения по тому же правилу. - `processUserTx`, `isForbiddenUserContactTx`, `foundations/server/packages/middleware/src/guestPermissions.ts`; `canEditPersonContactDetails`, `plugins/contact-resources/src/utils.ts`.
- **Seat-лимиты при создании Employee.** Форма создания сотрудника проверяет `planLimits.usersLimit` из billing и блокирует создание при исчерпании мест. - `plugins/contact-resources/src/components/CreateEmployee.svelte`.

### Lead

- **Приложение «Сделки» (бета) с персональным разделом «Мои сделки».** Lead - отдельное приложение воркбенча (в названии - пометка «бета»); спецразделы навигации: «Мои сделки» (личный фильтр assigned/created/subscribed у текущего пользователя), «Заказчики» (Customer), «Воронки» (Funnel). - `lead.app.Lead`, `plugins/lead/src/model.ts`.
- **Воронка с 8 стадиями по умолчанию.** Backlog, Incoming, Negotiation, Offer preparing, Make a decision, Contract conclusion, Won, Lost. - `defaultLeadStatuses`, `plugins/lead/src/model/spaceType.ts`.
- **Lead как задача, привязанная к Customer.** `TLead extends TTask`, `attachedTo: Ref<Customer>` read-only после создания. - `plugins/lead/src/model/types.ts`.
- **Customer - миксин на любом Contact.** Любую персону/организацию можно пометить `Customer` (website/industry/labels/leads). - `plugins/lead/src/model/types.ts`.
- **Представления воронки.** Table/List/Kanban/Dashboard для Lead, Table для Funnel/Customer. - `lead.viewlet.TableFunnel` (`plugins/lead/src/model.ts`), `TableCustomer`, `TableLead`, `ListLead`, `KanbanLead`, `DashboardLead`.
- **Запрет создания новой воронки.** Право `ForbidCreateFunnel` на `Funnel`. - `plugins/lead/src/model/permissions.ts`.

### Прочее

- Fulltext-поиск в фильтрах контакта/атрибутов (`fullTextSummary: true`). - `models/all/src/contact.ts`.
- Presenter соц-идентичности. - `SocialIdentityPresenter.svelte`.
- Скрытие запрещённых каналов связи по региону (`hide-ru-banned-channels`, FUSIO-927) - см. выше.
- Race-safe `ensureEmployeeForPerson` + автосинхронизация таймзоны - PR "Parallelize login handshake queries" (#462) и "Stability fixes" (#444), FUSIO-1344.

## Пользовательская документация

| Фича | ru | en | Статус | Сверено | Расхождение |
| --- | --- | --- | --- | --- | --- |
| Навигация и создание контактов (Сотрудники/Гости/Люди/Компании) | people-contacts/managing-contacts | people-contacts/managing-contacts | ok | 0.8.60 | исправлено: удаление контакта сотрудника (только «Исключить», не удаление), apstream LocalVideo/iframe в en убраны, неподтверждённый раздел про кастомные поля закомментирован как в ru |
| Race-safe создание Person/Employee при логине | - | - | internal | - | |
| Клиентский кэш персон | - | - | internal | - | |
| Мерж дублирующихся персон | people-contacts/employees | people-contacts/employees | ok | 0.8.60 | исправлено: en - удалён раздел GitHub collaborators (github выключен на проде), «person» заменён на «guest» (contact.persons выключен) |
| Фильтры по каналам связи | - | - | off | - | не документируем |
| Личное пространство (PersonSpace) | - | - | internal | - | |
| Автоперевод сообщений | - | - | off | - | не документируем |
| Автосинхронизация таймзоны браузера | - | - | internal | - | |
| Скрытие отдельных каналов по региону | - | - | off | - | не документируем |
| Правка чужих сотрудников | - | - | off | - | не документируем |
| Seat-лимиты при создании Employee | - | - | off | - | не документируем |
| Приложение «Сделки» (бета) с персональным разделом «Мои сделки» | additional-modules/leads | additional-modules/leads | off | - | выключено в продукте |
| Воронка с 8 стадиями по умолчанию | additional-modules/leads | additional-modules/leads | off | - | выключено в продукте |
| Lead как задача, привязанная к Customer | additional-modules/leads | additional-modules/leads | off | - | выключено в продукте |
| Customer - миксин на любом Contact | additional-modules/leads | additional-modules/leads | off | - | выключено в продукте |
| Представления воронки | additional-modules/leads | additional-modules/leads | off | - | выключено в продукте |
| Запрет создания новой воронки | - | - | off | - | не документируем |

## Куда смотреть, если нужно...

- добавить канал связи (мессенджер и т.п.) -> `contact.channelProvider.*`, `models/all/src/contact.ts` + переводы в `plugins/contact/lang`
- добавить провайдера входа по соц-идентичности -> `contact.socialIdentityProvider.*`, `models/all/src/contact.ts`
- изменить логику создания Person/Employee при логине -> `ensureEmployeeForPerson`, `plugins/contact/src/utils.ts`
- изменить, что происходит при активации сотрудника (автовступление в пространства, PersonSpace) -> `OnEmployeeCreate`, `server-plugins/contact-resources/src/index.ts`
- изменить логику мержа персон -> `MergePersons.svelte`, `plugins/contact-resources/src/components/MergePersons.svelte`
- скрыть/показать канал связи по региону -> `BANNED_CHANNEL_PROVIDERS`, `plugins/contact-resources/src/utils.ts`
- добавить/изменить стадию воронки Lead -> `defaultLeadStatuses`, `plugins/lead/src/model/spaceType.ts`
- изменить колонки таблицы/канбана лидов -> viewlet'ы в `plugins/lead/src/model.ts`
- изменить право доступа к разделу Lead -> `plugins/lead/src/model/permissions.ts`
- изменить формат отображения имени (Фамилия Имя / Имя Фамилия) -> `formatName`, `plugins/contact/src/utils.ts`, метаданные `contact.metadata.LastNameFirst`
- изменить seat-лимиты при создании сотрудника -> `plugins/contact-resources/src/components/CreateEmployee.svelte`

## Настройки и конфигурация

- `DISABLED_FEATURES=lead` - отключает приложение Lead целиком (`docs/disableFeatures.md`).
- `DISABLED_FEATURES=auto-translate` - отключает настройку автоперевода (`setting.class.SettingsCategory` с `feature: 'auto-translate'`, `models/all/src/contact.ts`).
- `DISABLED_FEATURES=hide-ru-banned-channels` - скрывает часть провайдеров каналов в UI (`plugins/contact-resources/src/utils.ts`).
- Seat-лимиты воркспейса (`planLimits.usersLimit`) ограничивают создание Employee - источник лимитов описан в `docs/memory/billing-limits-enforcement.md`.

## Тесты

- Unit: `foundations/server/packages/middleware/src/tests/guestPermissions.test.ts`, `plugins/contact/src/__tests__/cache.test.ts`, `plugins/contact/src/__tests__/ensureEmployee.test.ts`, `plugins/contact-resources/src/__tests__/timezone.test.ts`.
- api-tests (регрессия Postgres-сортировки по `$lookup.channels.lastMessage`): `api-tests/api/src/__tests__/contact-channels-sort.test.ts`.
- Sanity (Playwright): `tests/sanity/tests/contacts.spec.ts`, `tests/sanity/tests/contact.duplicate.spec.ts`; page-объекты - `tests/sanity/tests/model/contacts/*`, `tests/sanity/tests/model/leads/leads-page.ts`.

## Связанные документы

- [../memory/postgres-reverse-lookup-sort.md](../memory/postgres-reverse-lookup-sort.md) - баг сортировки по reverse lookup в Postgres, обнаружен на таблице Contacts/Employee, регрессия покрыта `contact-channels-sort.test.ts`.
- [../memory/billing-limits-enforcement.md](../memory/billing-limits-enforcement.md) - enforcement seat/plan-лимитов, от которых зависит создание Employee.
- [../billing-subscription-status-transitions.md](../billing-subscription-status-transitions.md) - источник лимитов подписки.
- [../disableFeatures.md](../disableFeatures.md) - полный список `DISABLED_FEATURES`, включая `lead`/`auto-translate`/`hide-ru-banned-channels`.
