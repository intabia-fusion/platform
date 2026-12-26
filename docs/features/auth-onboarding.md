# Аутентификация, авторизация и онбординг

> Сверено с кодом: коммит 57107447b8.

Подсистема отвечает за вход и регистрацию пользователя, управление токенами и ролями, создание/апгрейд воркспейсов, гостевой и публичный доступ, а также за удаление аккаунтов и воркспейсов (self-service и админское). Сущности: `Account`, `Person`, `SocialId`, `Workspace`/`WorkspaceStatus`, `Member`, `Token`, `PublicLink`. БД аккаунтов - Postgres/CockroachDB через `server/account/src/collections/postgres`.

## Где код

| Пакет | Путь | Роль |
| --- | --- | --- |
| account | `server/account/src` | ядро auth: операции логина/регистрации/инвайтов/удаления, роли, admin-операции |
| account-service | `server/account-service/src` | HTTP/RPC-сервис поверх `account` (роутинг методов, строки писем, presence) |
| pod-account | `pods/account/src` | исполняемый под, поднимает account-service |
| workspace-service | `server/workspace-service/src` | пайплайн создания/апгрейда/архивации/удаления воркспейса (воркер) |
| pod-workspace | `pods/workspace/src` | исполняемый под, поднимает workspace-service |
| auth-providers | `pods/authProviders/src` | OAuth-провайдеры (Google, GitHub, generic OpenID) поверх koa-passport |
| server-token | `foundations/core/packages/token/src` | подпись/верификация JWT-подобного токена, лицензия self-host |
| login | `plugins/login/src`, `plugins/login/src/assets.ts`, `plugins/login/src/lang.ts`, `plugins/login/lang/*.json` | клиентский плагин: metadata, строки, `GET /providers`; ресурсы и переводы |
| login-resources | `plugins/login-resources/src` | UI логина/регистрации/восстановления/создания и удаления воркспейса |
| onboard | `plugins/onboard/src`, `plugins/onboard/src/assets.ts`, `plugins/onboard/src/lang.ts`, `plugins/onboard/lang/*.json` | клиентский плагин мастера первого запуска; ресурсы и переводы |
| onboard-resources | `plugins/onboard-resources/src` | UI мастера онбординга (шаги Workspace/User/Finish) |
| admin | `plugins/admin/src` | клиентский плагин админ-панели |
| admin-resources | `plugins/admin-resources/src` | UI админки: вкладки General/Workspaces/Accounts/Payments/Statistics/Storage/Audit/AI |
| guest | `plugins/guest/src`, `plugins/guest/src/model.ts`, `plugins/guest/src/server.ts` | API и модель публичных ссылок, идентификатор серверного триггера |
| guest-resources | `plugins/guest-resources/src` | UI публичных ссылок, гостевой вход |
| server-guest-resources | `server-plugins/guest-resources/src` | серверная модель, миграция и реализация триггера `OnPublicLinkCreate` |
| @hcengineering/model/core | `foundations/core/packages/model/src/core` | модель permission-классов (`definePermissions`) |
| sign | `plugins/sign` | подпись PDF; связь с auth только через JWT |
| pod-sign | `services/sign/pod-sign/src` | сервис подписи документов, резолвит аккаунт по токену через account-client |

## Модель данных

| Класс/интерфейс | Смысл | Файл |
| --- | --- | --- |
| `Account` | учётная запись (hash/salt пароля, blockedOn, failedLoginAttempts) | `server/account/src/types.ts` |
| `Person` | профиль человека (firstName/lastName/phoneHint) | `server/account/src/types.ts` |
| `SocialId` | идентификатор входа (email, oauth-провайдер) | `server/account/src/types.ts` |
| `Workspace` / `WorkspaceStatus` | воркспейс и его жизненный цикл (mode, deleteOn, backup-lease, needsReindex) | `server/account/src/types.ts` |
| `Member` | роль участника воркспейса | `server/account/src/types.ts` |
| `AdminAction` | запись аудита админ-действий | `server/account/src/types.ts` |
| `WorkspaceInvite` | инвайт/access-link | `server/account/src/types.ts` |
| `WorkspacePermission` | точечное разрешение вне ролей | `server/account/src/types.ts` |
| `LoginInfo` / `WorkspaceLoginInfo` | ответ логина клиенту (включая `deleteOn`) | `server/account/src/types.ts` |
| `Token` / `PermissionsGrant` | payload подписанного токена | `foundations/core/packages/token/src/token.ts` |
| `AccountRole` (enum) + `roleOrder` | 7 ролей и их "сила" | `foundations/core/packages/core/src/classes.ts` |
| `Permission` | базовый класс permission (role/scope/txMatch) | `foundations/core/packages/core/src/classes.ts` |
| `PublicLink` | публичная гостевая ссылка с restrictions | `plugins/guest/src/model.ts` |
| `License` / `LicenseEdition` | self-host лицензия (dev/community/licensed) | `foundations/core/packages/token/src/license.ts` |

## Как работает

**1. Логин паролем.**
1. Клиент шлёт email+пароль -> `login()` - `server/account/src/operations.ts`.
2. `verifyPassword()` сверяет scrypt-хеш, при неудаче - `recordFailedLoginAttempt()` (`server/account/src/utils.ts`); после `MAX_FAILED_LOGIN_ATTEMPTS` (default 5) аккаунт блокируется - `isAccountPasswordLocked()` (`utils.ts`).
3. `ensureNotBlocked()` (`utils.ts`) проверяет `Account.blockedOn` (админ-блокировка) - гейт стоит и здесь, и в `validateOtp`, `loginOrSignUpWithProvider`, `selectWorkspace`.
4. Генерируется токен - `generateToken()` (`token.ts`), клиент получает `{account, token, name, socialId}`. У подтверждённого аккаунта ответ также содержит незавершённый `onboarding`. После восстановления пароля пользователь возвращается на сохранённый шаг регистрации.

**2. Вход по коду (OTP) и регистрация без пароля.**
1. `EmailFirstForm.svelte` запрашивает оба согласия до передачи email в `requestEmailOtp()`. Состояние флажков сохраняется в localStorage браузера; при следующем открытии оба отмеченных согласия отображаются компактно. Состояние кода и ограничений хранится в `email_otp` по нормализованному email без создания пользовательских сущностей.
   Ссылка "Войти с паролем" на странице регистрации открывает `/login/login-password`.
2. `confirmEmailOtp()` получает код и согласия, после успешной проверки атомарно создаёт `Person`, `SocialId`, `Account`, записывает время согласия и сохраняет незавершённый сценарий в `Account.onboarding`. Для старых клиентов запрос кода без согласий поддерживается; создание аккаунта требует согласия при подтверждении. `validateOtp()` предназначен для входа существующего аккаунта.
3. `RegistrationOnboarding.svelte` сначала запрашивает название пространства, предложенное по части email до `@`. `createWorkspace(..., true)` атомарно сохраняет название, регион, владельца и UUID, затем форма запрашивает имя и фамилию, пока пространство разворачивается. По приглашению пользователь подтверждает вступление на экране с названием пространства и именем пригласившего; форма запрашивает только отсутствующие поля имени. Проверка приглашения, сохранение недостающих полей и вступление выполняются транзакционно. После завершения открывается пространство.

**3. OAuth (Google, GitHub, OpenID, VK ID, Яндекс ID).**
1. `pods/authProviders/src/index.ts` отдаёт список провайдеров на `GET /providers`. Существующие пользователи входят без повторного согласия.
2. Google, GitHub и OpenID используют `koa-passport`. VK ID и Яндекс ID обменивают код по OAuth напрямую в `pods/authProviders/src/oauth.ts`. Все провайдеры используют маршруты `/auth/<provider>` и `/auth/<provider>/callback`. Очередная попытка VK ID или Яндекс ID получает одноразовый `state` и PKCE.
3. Callback проверяет state сессии и определяет, существует ли аккаунт. Новым пользователям показывает согласие до создания аккаунта. Незавершённая регистрация продолжается на шаге onboarding.
4. При регистрации по приглашению аккаунт создаётся с каноническим ID приглашения и шагом `name`. Пользователь заполняет недостающие поля имени и подтверждает вступление через `completeOnboardingInvite()`.

5. VK ID и Яндекс ID сопоставляются по отдельным типам внешнего идентификатора. Для привязки при совпадении email и для именного приглашения платформа подтверждает адрес своим кодом из письма, если адрес ещё не подтверждён у входящего пользователя. Ранее подтверждённый адрес позволяет войти в существующий аккаунт после проверки кода. Неподтверждённая запись в чужом аккаунте ведёт к отдельной регистрации с согласиями по правилам входа по коду. Повторный вход по привязанному внешнему ID не использует адрес из профиля провайдера. Запись об аккаунте и привязка VK ID или Яндекс ID при регистрации сохраняются одной транзакцией.
6. VK ID появляется в списке при настроенном `VK_CLIENT_ID`. Яндекс ID требует `YANDEX_CLIENT_ID` и `YANDEX_CLIENT_SECRET`. Переменные передаются только в `account`. В Compose их подставляет окружение деплоя. В Kubernetes используйте `services.account.extraEnv` и ссылку `valueFrom.secretKeyRef` для секрета Яндекса. Храните значение ключа в хранилище секретов стенда.
7. В блоке «Войти с помощью» компонент `plugins/login-resources/src/components/Providers.svelte` показывает фирменные компактные кнопки VK ID и Яндекс ID. VK ID использует синюю монограмму на белой кнопке с обводкой, Яндекс ID — кнопку-иконку из гайда Яндекса.
8. В кабинетах провайдеров зарегистрируйте `<ACCOUNTS_URL>/auth/vk/callback` и `<ACCOUNTS_URL>/auth/yandex/callback`. `ACCOUNTS_URL` — внешний адрес API аккаунтов, доступный браузеру. После обновления переменных перезапустите `account` и проверьте `GET /providers`. Если фронтенд и API размещены на разных сайтах, внешний `ACCOUNTS_URL` должен использовать HTTPS. Сервер принимает подтверждение email только с адреса фронтенда, выбранного для этой попытки входа.
9. Если вход начат со ссылки на задачу или другую страницу пространства, после проверки доступа платформа открывает исходный маршрут. Если после входа автоматически открыть пространство не удалось, платформа показывает список пространств. При потере авторизации пользователь возвращается на форму входа.

**4. Создание воркспейса и вход по инвайту.**
1. `createWorkspace()` (`operations.ts`) создаёт запись `Workspace`/`WorkspaceStatus` в режиме создания. При повторе операции во время регистрации `selectWorkspace()` проверяет текущее членство и возвращает актуальную роль.
2. Воркер `workspace-service` (`server/workspace-service/src/service.ts`) опрашивает `getPendingWorkspace(region, version, operation)` и выполняет `createWorkspace()`/`upgradeWorkspace()` - `server/workspace-service/src/ws-operations.ts`. Режим `WS_OPERATION` (`create`/`upgrade`/`all`/`all+backup`) задаётся env, читается в `server/workspace-service/src/index.ts`.
   Запросы переиндексации от миграций хранятся в `_migrations` воркспейса (`server/tool/src/reindex.ts`) и уходят в очередь только после `upgrade-done`, когда версия уже повышена (`sendPendingReindex`); так они переживают и падение пода посреди апгрейда.
   Если фуллтекст всё же пропустил переиндексацию из-за несовпадения версии (ручной reindex неактивного воркспейса), он ставит `workspace_status.needs_reindex` через сервисный RPC `setNeedsReindex`; после апгрейда снимает флаг атомарным `takeNeedsReindex` (`serviceOperations.ts`, `postgres.ts`) и запускает полную переиндексацию.
3. При включённом OTP страница приглашения предлагает ввод email и ссылку для входа паролем. `checkJoin()` повышает роль по именному приглашению только при наличии подтверждённого email получателя.
   Операции приглашения - `join()`/`joinByInvite()`/`checkJoin()`/`checkAutoJoin()`/`signUpJoin()` (`operations.ts`).
4. Если аккаунт создан без инвайта - `sendCrmNotificationIfNotInvited()` (`operations.ts`).

**5. Удаление воркспейса и аккаунта (отложенное, FUSIO-1339).**
1. Владелец или админ инициирует `deleteWorkspace()`/`deleteAccount()` (`operations.ts`) с OTP-подтверждением (`sendOperationOtp`, `utils.ts`); гвард "единственный owner" - `findOrphanedWorkspaces()` (`server/account/src/deletion.ts`).
2. Ставится `deleteOn` (`DELETION_GRACE_DAYS`, default 21); первые `DELETION_READONLY_DAYS` (default 7) воркспейс доступен только на чтение (`extra.readonly` в токене).
3. Периодический sweep - `sweepScheduledDeletions()` (`deletion.ts`) переводит просроченные записи в `pending-deletion`; `workspace-service` физически удаляет БД, `purgeAccount()` (`deletion.ts`) обезличивает `person`/`social_id` и хард-удаляет `account`.
4. Отмена - `cancelAccountDeletion()` (`operations.ts`) или `performWorkspaceOperation('cancel-delete', ...)` (`server/account/src/serviceOperations.ts`). Подробности семантики purge, гвардов и найденных ловушек - `docs/memory/deferred-deletion.md`.

**6. Admin-операции и admin-сессия.**

В списке аккаунтов отдельные серверные фильтры показывают Person без Account и Account с незавершённым onboarding. Экспорт использует тот же фильтр.

1. Отдельная форма `/admin` вызывает `login` с паролем или `requestEmailOtp` и `confirmEmailOtp` с кодом. Для email из `ADMIN_EMAILS` или `BILLING_EMAILS` без обычного аккаунта используется вход роли. Подтверждение OTP существующего аккаунта открывает админскую сессию без повторного кода.
2. Существующий legacy-вход через обычный аккаунт под email из `ADMIN_EMAILS`/`BILLING_EMAILS` кладёт в токен `extra.admin`/`extra.billingAdmin` - `isAdminEmail()` (`server/account/src/admin.ts`).
3. Разрушительные и приватные операции идут через единый гейт `requireAdminOp()` (`server/account/src/adminOp.ts`): human-логин (`isHumanAdminLogin`, `adminOp.ts`) + свежая `extra.mfaAt`-сессия (`hasAdminSession()`, `token.ts`, TTL `ADMIN_SESSION_TTL_SEC`) + rate-limited OTP (`verifyAdminOtpLimited()`, `adminOp.ts`).
4. Действие пишется в аудит - `logAdminAction()`/`listAdminActions()` (`serviceOperations.ts`).
5. Вход в админку не зависит от статуса обычного аккаунта с тем же email, если такой аккаунт существует.
6. Пакетное создание аккаунтов - диалог `CreateAccountDialog.svelte` (`plugins/admin-resources`): ввод по одному и импорт CSV (`accountCsv.ts`), вызов `adminCreateAccount()` с OTP.
7. Форма `/admin` собрана из `LoginAppBase` и `Form` пакета `login-resources`: вход по паролю и вход по коду - два варианта в одном окне, вторая фактор-форма (`AdminSessionGate.svelte`) в том же окне.

## Фичи

### Логин и регистрация
- **Пароль с блокировкой после N попыток.** `login()`, `recordFailedLoginAttempt`/`isAccountPasswordLocked` - `server/account/src/operations.ts`, `server/account/src/utils.ts`.
- **Email OTP логин/регистрация.** `requestEmailOtp`/`confirmEmailOtp`/`validateOtp` - `server/account/src/operations.ts`; формы - `EmailFirstForm.svelte`, `OtpForm.svelte`, `RegistrationOnboarding.svelte` и `RegistrationDetails.svelte`. `LoginApp.svelte` восстанавливает сессию на страницах входа и регистрации и открывает незавершённый `Account.onboarding`. Шаг создания пространства показывает контекст продолжения; сохранённое название возвращает к шагу имени.
- **Журнал обращений к аккаунту.** Вход по паролю, OAuth, запрос и подтверждение OTP, вход по ссылке и API-ключу, сброс/смена пароля и удаление аккаунта пишут строку в `account_access` (`accountUuid`, IP, User-Agent, операция, время) - `recordAccountAccess` (`server/account/src/utils.ts`), таблица и миграция v67 в `server/account/src/collections/postgres/migrations.ts`. Неудачные попытки входа по паролю и подтверждения OTP для существующего аккаунта отмечаются суффиксом `.failed`. Миграция v68 сохраняет источник запроса OTP в `email_otp`, чтобы записать его после создания аккаунта. IP берётся из того же доверенного хопа `x-forwarded-for`, что и ключ rate limit (`clientAddress`/`trustedClientAddress`, `server/account-service/src/rateLimit.ts`); запись не влияет на вход при ошибке. На аккаунт хранятся последние 20 событий. RPC `getAccessHistory` отдаёт последние 10 строк (IP, User-Agent, операция, время) и запрещён для токенов API-ключей, гостевых и системных токенов, а также токенов с grant; клиент - `getAccessHistory()` в `account-client`. В админке `AccountDetails.svelte` показывает те же 10 событий выбранного аккаунта через `getAccountAccessHistory` и сообщает об ошибке загрузки. Это история входов, активных сессий платформа не хранит.
- **Аналитика регистрации.** `SignupForm.svelte` задает событие `signup.submitAttempt`; `Form.svelte` различает отправку и блокировку по согласиям или валидации, включая Enter. `YandexMetrikaProvider` (`packages/analytics-providers/src/yandexMetrika.ts`) отправляет цели `signup_click`, `signup_click_blocked`, `signup_submit`, `workspace_created` на страницах входа, регистрации и создания пространства. SDK не загружается при fragment или неизвестных query-параметрах текущего URL либо referrer: разрешены только `utm_source`, `utm_medium`, `utm_campaign`, `utm_term`, `utm_content`, `utm_id`, `yclid`, `gclid`. Явные просмотры и referrer передаются без query и fragment; параметры целей ограничены известными именами и значениями. Страницы со ссылками входа, восстановления, подтверждения и приглашения не отслеживаются, пока в URL остаются их секретные параметры. При уходе счетчик останавливается через `destruct`, очередь незагруженного SDK очищается. `AnalyticsCollectorProvider` отправляет события через `/collect` после появления токена; collector передает их в OTLP через `reportOTEL`. `OtpForm.svelte` отправляет `signup.viaOtp` только при создании аккаунта. Контракт целей: [FUSIO-1607](https://platform.intabia.ru/workbench/platform/tracker/FUSIO-1607).
  Новый `EmailFirstForm.svelte` не задаёт `signup.submitAttempt`: до OTP клиент не знает, является ли пользователь новым.
- **Пределы длины полей регистрации.** Имя, фамилия и email - 254 символа (для email это предел адреса по RFC 5321, имена уравнены с ним), константы в `foundations/core/packages/account-client/src/limits.ts`. `maxlength` у `Field` (`plugins/login-resources/src/types.ts`) не даёт набрать и вставить больше, а значение длиннее лимита (пришло из пропа или `AuthEmail`) `Form.svelte` показывает статусом `FieldTooLong` и не отправляет - молчаливой обрезки нет. `signUp`/`requestEmailOtp`/`signUpJoin` и `changeUsername` отклоняют такое значение с `BadRequest` (`checkFieldLength` в `server/account/src/utils.ts`), иначе лимит обходится сменой имени в профиле или инвайтом; лимит стоит на трёх полях `SignupForm` и на email в формах логина и восстановления (`LoginPasswordForm`/`LoginOtpForm`/`PasswordRequest`).
- **Согласие на обработку ПДн и правила.** `ConsentCheckboxes.svelte` показывает оба флажка до запроса кода при входе и регистрации, включая вход по приглашению. Состояние хранится отдельно для каждого флажка в localStorage и не заменяет серверную запись. Сервер сохраняет время в `Account.consentAcceptedOn` при создании аккаунта после подтверждения OTP.
- **Регистрация паролем (deprecated, только dev без mail-сервиса).** `signUp()`, флаг `hasSignUp` в `getMethods()` - `operations.ts`.
- **Создание и сброс пароля.** В настройках «Пароль» доступны создание для аккаунта без пароля и сброс для аккаунта с паролем. Подтверждение отправки письма, ввод кода и задание пароля проходят в одном диалоге. На шаге ввода кода видны адрес получателя, шесть ячеек во всю ширину и таймер повторной отправки. После создания пароля диалог закрывается, а в карточке появляется кнопка сброса. После сброса в настройках видно подтверждение обновления пароля, а предупреждение об истечении срока действия исчезает. Клиент не повторяет проверку кода и сохранение автоматически. Если ответ на сохранение потерян, форма предлагает проверить новый пароль при входе или запросить другой код. Восстановление с экрана входа и обновление просроченного пароля используют ту же форму с кодом (`PasswordOtp.svelte`). На экранах восстановления и обновления просроченного пароля шесть ячеек кода занимают всю ширину строки, как при входе. Кнопка «Сохранить» на этих экранах занимает всю ширину формы и доступна, когда оба пароля совпадают и прошли проверку. При восстановлении рядом с адресом получателя есть кнопка «Изменить email». Можно вернуться к вводу последнего кода. Ограничение повторной отправки сохраняется для каждого адреса. Метод `requestPasswordOtp` отправляет письмо о пароле. В настройках и при истёкшем пароле клиент передаёт показанный адрес отдельно от адреса анонимного восстановления; при изменении подтверждённого адреса сервер отклоняет запрос, а форма загружает актуальный адрес. Счётчик неверных кодов хранится для адреса отдельно от выданного кода. `verifyPasswordOtp` погашает код и выдаёт одноразовое подтверждение в одной транзакции. Postgres погашает подтверждение, обновляет пароль и сбрасывает блокировки входа в одной транзакции. Если автоматический вход после сохранения недоступен, пользователь видит подтверждение и может войти вручную. Клиент получает правила из `getPasswordPolicy`, сервер проверяет их при сохранении.
- **OAuth Google/GitHub/OpenID Connect.** `pods/authProviders/src/{google,github,openid}.ts`.
- **Вход через VK ID и Яндекс ID.** `pods/authProviders/src/oauth.ts`, общий список в `Providers.svelte`, подтверждение email в `Auth.svelte`.
- **Инвайты и access-ссылки.** `createInvite`/`sendInvite`/`resendInvite`/`createInviteLink`/`createAccessLink` (экспирация, лимит использований, роль) - `operations.ts`. Новый аккаунт может использовать ранее выданную ссылку при заполненном тарифе; индивидуальное приглашение привязано к email получателя. Письмо-приглашение называет отправителя: `getInviteSender()` (имя - из account-БД `person` в порядке `branding.lastNameFirst`, контакт - первый подтверждённый `EMAIL` social id, роль - `getWorkspaceRole`); клиент имя не передаёт. Из имени вычищаются control/format-символы (включая bidi и zero-width) и разделители строк -> блок в `Invite*`/`ResendInvite*` (`getInviteEmail()`, `utils.ts`); Owner/Maintainer подписываются как "Администратор пространства", остальные - "Участник пространства" (`InviteSenderRole*`), новые роли попадают в "участника". Имя в HTML экранируется, в plain-text - нет.
  Новые приглашения хранят автора: `getInviteInfo` возвращает его имя вместе с пространством. Контекст показывается на всех шагах входа и подключения. У старых приглашений без автора показывается только пространство. Недействительная ссылка не открывает формы входа.
- **Привязка social identity.** `addEmailSocialId`/`addHulyAssistantSocialId`/`refreshHulyAssistantToken`/`releaseSocialId` - `operations.ts`.

### Сессии и токены
- **Подписанный JSON-токен без refresh-механики.** `generateToken`/`decodeToken` - `foundations/core/packages/token/src/token.ts`; `exp` при обычном логине не проставляется.
- **LRU-кэш верифицированных токенов** (Map, max 4096) с повторной проверкой nbf/exp - `verifiedTokens` в `token.ts`.
- **Exchange legacy гостевого токена.** `exchangeGuestToken()` - `operations.ts`.
- **Admin-сессия со штампом аутентификации.** `extra.mfaAt`, `hasAdminSession()`, `ADMIN_SESSION_TTL_SEC` (default 43200с) - `token.ts`.

### Авторизация
- **7 ролей и их "сила".** `AccountRole`, `roleOrder`, `getRolePower()` - `foundations/core/packages/core/src/classes.ts`, `server/account/src/utils.ts`.
- **Permission-модель класс/атрибут.** `definePermissions()` - `foundations/core/packages/model/src/core/permissions.ts`.
- **Роли участника и назначаемые роли.** `Member`, `assignableRoles` (`Guest/User/Maintainer/Owner`), `updateWorkspaceRole` - `utils.ts`. Настройки воркспейса «Участники» (`plugins/setting-resources/src/components/Members.svelte`) получают участников через `getWorkspaceMemberDetails`: видны также участники без активного `Employee`, имя и подтверждённый email, поиск работает по имени, email и идентификатору. Существующие роли `DocGuest` и `Admin` отображаются, но заново не назначаются. Можно назначить другого владельца.
- **Временный грант в токене.** `PermissionsGrant` (обязательные nbf/exp) - `token.ts`.
- **Точечные workspace-права.** `batchAssignWorkspacePermission`/`batchRevokeWorkspacePermission`/`hasWorkspacePermission`/`getWorkspacePermissions` - `operations.ts`.
- **Password aging на воркспейс.** `updatePasswordAgingRule`/`checkPasswordAging` - `utils.ts`.
- **Админ-операции и имперсонация.** `admin*` в `serviceOperations.ts` (роли, maintenance, force-close, reindex, subscriptions, `adminImpersonate`).

### 2FA / гостевой доступ
- **Admin-OTP.** `requestAdminOtp`/`verifyAdminOtpLimited` (TTL 300с, лимит 5 неудач/300с) - `adminOp.ts`, `utils.ts`.
- **OTP-подтверждение для деструктивных операций.** `deleteWorkspace`/`leaveWorkspace` принимают `otpCode` - `operations.ts`.
- **Read-only гость на воркспейс.** `loginAsGuest`/`updateAllowReadOnlyGuests` - `operations.ts`, `utils.ts`.
- **Переключатель гостевой регистрации.** `updateAllowGuestSignUp` - `utils.ts`.
- **Публичные ссылки.** `PublicLink{restrictions{readonly, disableComments, disableNavigation, disableActions}}`, триггер `OnPublicLinkCreate` - `plugins/guest/src/model.ts`, `plugins/guest/src/server.ts`, `server-plugins/guest-resources/src`.

### Удаление аккаунта/воркспейса (FUSIO-1339)
- **Отложенное удаление с readonly-окном и sweep.** `deleteWorkspace`/`deleteAccount`/`sweepScheduledDeletions`/`purgeAccount` - `server/account/src/deletion.ts`, `operations.ts`.
- **Гвард "единственный owner".** `findOrphanedWorkspaces`, публичный RPC `canDeleteAccount` - `deletion.ts`, `operations.ts`.
- **Отмена удаления.** `cancelAccountDeletion`, `performWorkspaceOperation('cancel-delete'|'unarchive')` - `operations.ts`, `serviceOperations.ts`.
- **Немедленное удаление и блокировка админом.** `delete-now` (`WorkspaceUserOperation`), `adminSetAccountBlocked` - `serviceOperations.ts`; UI - `plugins/admin-resources/src/components/tabs/{Accounts,Workspaces}Tab.svelte`.
- **Аренда бэкапа перед удалением.** `updateBackupLease`/`workspace_status.backup_lease_until` - см. `docs/memory/deferred-deletion.md`. Детальная механика, миграции v43-v47, найденные баги - `docs/memory/deferred-deletion.md`, `docs/memory/account_db_migrations.md`.

### Администрирование и self-host
- **Создание аккаунта администратором.** `adminCreateAccount` проверяет админскую сессию, OTP и политику пароля, подтверждает email и записывает действие в аудит. Диалог `CreateAccountDialog.svelte` открывается на вкладке `AccountsTab.svelte`. При `DISABLE_SIGNUP=true` неизвестные email не получают OTP и не создают запись кода. `USE_OTP=false` отключает публичный вход по коду; админские OTP остаются включены.
- **Пакетное создание аккаунтов.** До 100 аккаунтов создаются за одно OTP. Заполненный блок можно отправить сразу или добавить в таблицу вместе с CSV. CSV содержит `email,password,firstName,lastName`. Существующие аккаунты пропускаются без изменения пароля.
- **Очистка хранилища.** Глобальная вкладка `StorageTab.svelte` показывает только объекты, не используемые ни в одном пространстве, и разбивку по MIME. Расчет и удаление идут через account RPC `adminGetStorageCleanup`/`adminRequestStorageCleanup`; удаление требует admin-OTP. При открытии вкладка получает последнее задание, затем опрашивает его по `jobId` до завершения: новый расчет другого администратора не заменяет текущее задание. Прямых вызовов S3 или datalake из браузера нет.
- **Вход в админку.** Администраторы из `ADMIN_EMAILS` и `BILLING_EMAILS` входят по паролю своей роли или email OTP без обычного аккаунта. `USE_OTP` влияет только на обычный вход. Админская сессия не даёт доступ в пространства.
- **Единый admin-гейт.** `requireAdminOp`/`isHumanAdminLogin` - `server/account/src/adminOp.ts`.
- **Self-host лицензия.** `LicenseEdition` (dev/community/licensed), `COMMUNITY_MAX_USERS = 10`, RSA-подпись - `foundations/core/packages/token/src/license.ts`. Вкладка аккаунтов self-host показывает число активных аккаунтов и лимит. `PostgresAccountDB` ранжирует активные аккаунты по событию `ACCOUNT_CREATED`, а при его отсутствии - по времени создания социальной идентичности. При одинаковом времени порядок определяется UUID. Аккаунты сверх лимита получают доступ только для чтения: Account возвращает `readonly` в `getLoginWithWorkspaceInfo`, транзактор помечает сессию read-only в `addSession`. Создание и активация аккаунтов лимитом не блокируются.
  В Community и Corporate карточка аккаунта показывает число пространств без поля для изменения лимита.
- **Истечение Corporate-лицензии.** Account запрещает создание и удаление аккаунтов. Существующие аккаунты сохраняют статус, вход и сессии. Изменение лимита учитывается при следующем подключении к транзактору.
  Для создания через CLI используйте лицензированную сборку и тот же `LICENSE_KEY`, что у Account.
- **Бесплатные лимиты self-host.** `parseFreePlanLimits`/`getFreePlanLimits` - `server/account/src/freeLimits.ts`.
- **Мультирегиональность через env-конфиг.** `loadRegionConfig`/`resolveEndpoints`/`getRegionsFromConfig` - `server/account/src/region-config.ts`. См. `docs/region_config.md`.
- **Presence-трекинг.** `server/account-service/src/presence.ts`.

## Пользовательская документация

| Фича | ru | en | Статус | Сверено | Расхождение |
| --- | --- | --- | --- | --- | --- |
| Пароль с блокировкой после N попыток | - | - | plan | - | отложено |
| Email OTP логин/регистрация | getting-started/workspace-setup | getting-started/workspace-setup | partial | - | описаны регистрация по email и возобновление регистрации; вход не описан |
| Журнал обращений к аккаунту | - | - | plan | - | |
| Аналитика регистрации | - | - | internal | - | |
| Согласие на обработку ПДн и правила | - | - | plan | - | отложено |
| Регистрация паролем (deprecated, только dev без mail-сервиса) | - | - | internal | - | |
| Создание и сброс пароля | - | - | plan | - | отложено |
| OAuth Google/GitHub/OpenID Connect | - | - | plan | - | отложено |
| Вход через VK ID и Яндекс ID | - | - | plan | - | |
| Инвайты и access-ссылки | getting-started/workspace-setup | getting-started/workspace-setup | stale | 0.8.60 | устарел скрин settings-modules.png; не описаны отправитель письма, регистрация по ссылке, OAuth, вход паролем при включённом OTP, согласия до запроса кода и удаление масок email |
| Привязка social identity | people-contacts/managing-account | - | no-en | 0.8.60 | исправлено: текст про удаление аккаунта (отложенное удаление + отмена входом) и про возврат в пространство (по новому приглашению, не только от владельца) |
| Подписанный JSON-токен без refresh-механики | - | - | internal | - | |
| LRU-кэш верифицированных токенов | - | - | internal | - | |
| Exchange legacy гостевого токена | - | - | internal | - | |
| Admin-сессия со штампом аутентификации | - | - | internal | - | |
| 7 ролей и их "сила" | - | - | plan | - | отложено |
| Permission-модель класс/атрибут | - | - | internal | - | |
| Роли участника и назначаемые роли | advanced-settings/roles | advanced-settings/roles | stale | 0.8.60 | список показывает email и участников без активного Employee, а также существующие роли DocGuest и Admin |
| Временный грант в токене | - | - | internal | - | |
| Точечные workspace-права | - | - | plan | - | отложено |
| Password aging на воркспейс | - | - | plan | - | отложено |
| Создание аккаунта администратором | - | - | plan | - | |
| Админ-операции и имперсонация | - | - | internal | - | |
| Admin-OTP | - | - | internal | - | |
| OTP-подтверждение для деструктивных операций | - | - | plan | - | отложено |
| Read-only гость на воркспейс | - | - | plan | - | отложено |
| Переключатель гостевой регистрации | - | - | plan | - | отложено |
| Публичные ссылки | - | - | plan | - | отложено |
| Отложенное удаление с readonly-окном и sweep | - | - | plan | - | отложено |
| Гвард "единственный owner" | - | - | plan | - | отложено |
| Отмена удаления | - | - | plan | - | отложено |
| Немедленное удаление и блокировка админом | - | - | internal | - | |
| Аренда бэкапа перед удалением | - | - | internal | - | |
| Очистка хранилища | - | - | plan | - | |
| Вход в админку | - | - | plan | - | |
| Единый admin-гейт | - | - | internal | - | |
| Self-host лицензия | - | - | plan | - | |
| Бесплатные лимиты self-host | - | - | plan | - | отложено |
| Мультирегиональность через env-конфиг | - | - | internal | - | |
| Presence-трекинг | - | - | plan | - | отложено |

## Куда смотреть, если нужно...

- Изменить правило блокировки после неудачных логинов -> `server/account/src/utils.ts` (`isAccountPasswordLocked`), env `MAX_FAILED_LOGIN_ATTEMPTS`.
- Добавить нового OAuth-провайдера -> `pods/authProviders/src/` (новый файл по образцу `google.ts`) + регистрация в `pods/authProviders/src/index.ts`.
- Поменять политику пароля на клиенте -> `docs/password_policy.md`, компоненты `SignupForm.svelte` и `PasswordOtp.svelte` в `plugins/login-resources/src/components`.
- Изменить окна отложенного удаления -> `server/account/src/deletion.ts` (`DELETION_GRACE_DAYS`/`DELETION_READONLY_DAYS`).
- Добавить admin-операцию -> `server/account/src/serviceOperations.ts`, обернуть в `requireAdminOp()` (`adminOp.ts`), не забыть `logAdminAction`.
- Поменять содержимое токена/добавить поле -> `foundations/core/packages/token/src/token.ts` (`Token`), `generateToken`/`decodeToken`.
- Изменить роли или их силу -> `foundations/core/packages/core/src/classes.ts` + `assignableRoles` в `server/account/src/utils.ts`.
- Поменять шаги мастера онбординга -> `plugins/onboard-resources/src/index.ts` (`OnboardSteps`), `components/`.
- Изменить письма об удалении/приглашениях -> `server/account/lang/*.json` + `accountStrings` в `server/account-service/src/index.ts`; паритет ключей проверяет `server/account/src/__tests__/lang.test.ts`.
- Изменить пайплайн создания/апгрейда воркспейса -> `server/workspace-service/src/ws-operations.ts`, режим - `WS_OPERATION` в `server/workspace-service/src/index.ts`.
- Изменить restrictions публичной гостевой ссылки -> `plugins/guest/src/model.ts`, `plugins/guest/src/utils.ts`.
- Изменить региональную конфигурацию -> `docs/region_config.md`, `server/account/src/region-config.ts`.

## Настройки и конфигурация

- `MAX_FAILED_LOGIN_ATTEMPTS` (default 5) - лимит неудачных попыток пароля.
- `ADMIN_SESSION_TTL_SEC` (default 43200 = 12ч) - TTL admin-сессии после входа - `token.ts`.
- `ADMIN_OTP_TTL_SEC` / `ADMIN_OTP_DEV_CODE` - TTL и dev-код admin-OTP.
- `ADMIN_PASSWORD` / `BILLING_PASSWORD` - необязательные пароли для входа соответствующей роли в админку; без пароля доступен OTP.
- `ADMIN_EMAILS` / `BILLING_EMAILS` - списки email для полного и billing-only admin доступа. Из `ADMIN_EMAILS` учитываются первые 10 уникальных непустых адресов без учёта регистра. - `server/account/src/admin.ts`.
- `DELETION_GRACE_DAYS` (default 21) / `DELETION_READONLY_DAYS` (default 7) - окна отложенного удаления - `deletion.ts`.
- `DELETED_RETENTION_DAYS` - хранение архива удалённого воркспейса (backup pod).
- `WS_OPERATION` (`create`/`upgrade`/`all`/`all+backup`) - режим воркера workspace-service - `server/workspace-service/src/index.ts`.
- `COMMUNITY_MAX_USERS = 10` - лимит self-host community-редакции лицензии - `license.ts`.
- Метаданные плагина `login`: `Secret` (HMAC-секрет токена), `PasswordValidations`, `UsageUrl`/`SupportUrl`/`LicenseUrl`/`UserAgreementUrl` и др. - `plugins/login/src/index.ts`.

## Тесты

- Макеты для согласования FUSIO-1620: `dev/storybook/src/fusio-1620/` - email-first, OTP с ожиданием и блокировкой, профиль и сквозные сценарии. Обычная регистрация создаёт пространство без ввода токена; регистрация по ссылке показывает пригласившего и пространство и пропускает создание пространства. Используют локальные данные, не меняют живой вход и серверные операции. План: `../foundation-tasks/docs/ux/2026-11-10-login-registration-profile.md`.

- Unit: `server/account/src/__tests__/` - `operations.test.ts`, `utils.test.ts`, `admin-access.test.ts`, `admin-email.test.ts`, `deferred-deletion.test.ts`, `deletion-real.test.ts`, `account-block.test.ts`, `backup-lease-real.test.ts`, `lang.test.ts`, `migrations.test.ts`, `postgres.test.ts`/`postgres-real.test.ts`.
- Unit токена: `foundations/core/packages/token/src/__tests__/token.test.ts`.
- Sanity (Playwright): `tests/sanity/tests/login.spec.ts`, `tests/sanity/tests/workspace/onboarding-workspace.spec.ts`, `tests/sanity/tests/workspace/workspace-settings.spec.ts`, page-объекты `tests/sanity/tests/model/login-page.ts`, `tests/sanity/tests/model/select-workspace-page.ts`.
- api-tests (Docker, реальный стенд): `api-tests/api/src/__tests__/identity-deletion.test.ts`, `account-blocking.test.ts`, `deletion-emails.test.ts`; `ws-tests/sanity/tests/workspace/deletion.spec.ts`.
- qms-tests: `qms-tests/sanity/tests/auth/`.

## Связанные документы

- [../password_policy.md](../password_policy.md) - политика сложности пароля на клиенте.
- [../region_config.md](../region_config.md) - мультирегиональная конфигурация endpoint'ов.
- [../memory/account_db_migrations.md](../memory/account_db_migrations.md) - правила миграций account DB (cockroach-специфика).
- [../memory/deferred-deletion.md](../memory/deferred-deletion.md) - модель отложенного удаления, аренда бэкапа, письма, ловушки.
- [../memory/admin_plugin_refactor.md](../memory/admin_plugin_refactor.md) - вынос админки из login в отдельный плагин `admin`.
