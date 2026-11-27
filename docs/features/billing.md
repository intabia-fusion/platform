# Биллинг, подписки, лимиты, платежи

> Проверки мест, приглашения и исключение для `ensureEmployee` сверены с кодом FUSIO-1620 в коммите этой правки, 2026-11-19. Остальная карта: коммит 39ae47eb6f, 2026-09-23.

Воркспейс живёт на тарифе (`Subscription`) с лимитами по местам, хранилищу, AI-токенам, встречам и трафику. Оплату проводит `pod-tbank-subscriptions` (T-Bank) через фасад `pod-payment` (там же реализованы провайдеры Stripe/Polar/Mock). Учёт использования и принудительное применение лимитов - отдельный `pod-billing`. Разовые пакеты (доп. хранилище, AI-токены) оформляются как `WorkspacePurchase`.

## Где код

| Пакет | Путь | Роль |
| --- | --- | --- |
| models/billing | `models/billing/src` | категория настроек Billing (роль Owner) + extension воркбена |
| plugins/billing | `plugins/billing/src` | типы планов/пакетов, локализация, `pricing.ts` (расчёт цены) |
| plugins/billing-resources | `plugins/billing-resources/src` | UI: подписки, лимиты, usage, админ-вкладки |
| plugins/billing-assets | `plugins/billing-assets` | иконки/ассеты плагина billing |
| packages/billing-client | `packages/billing-client/src` | HTTP-клиент к `pod-billing` (статистика, usage) |
| packages/payment-client | `packages/payment-client/src` | HTTP-клиент к `pod-payment` (подписки, checkout, preview) |
| server/account | `server/account/src` | модель `Subscription`/`WorkspacePurchase`, free-лимиты, seat-проверки, админ-операции |
| foundations/core/packages/account-client | `foundations/core/packages/account-client/src` | RPC-клиент аккаунт-сервиса (`getSubscriptions`, `claimIntent`, `proration.ts`) |
| foundations/server/packages/middleware | `foundations/server/packages/middleware/src` | серверные миддлвары `PlanLimitsBootMiddleware`, `SeatLimitsMiddleware` |
| services/payment/pod-payment | `services/payment/pod-payment/src` | фасад провайдеров оплаты, REST API, trial/free-provisioning |
| services/payment/pod-tbank-subscriptions | `services/payment/pod-tbank-subscriptions/src` | T-Bank: чекаут, рекуррент, вебхуки, планировщик, уведомления |
| services/billing/pod-billing | `services/billing/pod-billing/src` | учёт usage, `LimitsEngine`, статистика хранилища/AI-токенов |
| pods/server | `pods/server/src/limitsProvider.ts` | провайдер лимитов для транзактора (`AccountLimitsProvider`) |

## Модель данных

| Символ | Смысл | Файл |
| --- | --- | --- |
| `Subscription` | workspaceUuid/accountUuid, provider, providerSubscriptionId, type, status, plan, снапшот `limits?: TierLimits`, trialEnd, periodStart/End | `server/account/src/types.ts` |
| `SubscriptionType` | `Tier` (основной план) / `Support` (донат) / `Package` (доп. пакет) | `server/account/src/types.ts` |
| `SubscriptionStatus` | `Active`/`Trialing`/`PastDue`/`ReadOnly`/`Canceled`/`Paused`/`Expired` (Postgres ENUM) | `server/account/src/types.ts` |
| `TierLimits` | storageLimitGB, trafficLimitGB, meetingMinutesLimit, tokenLimit, usersLimit, windowMonthLimit (AI-окно/мес) | `server/account/src/types.ts` |
| `WorkspacePurchase` | разовая покупка: pending/active/consumed/failed | `server/account/src/types.ts` |
| `DEFAULT_FREE_PLAN`/`parseFreePlanLimits`/`getFreePlanLimits` | бесплатный фолбэк (5 юзеров, 2 ГБ/юзер, 100k токенов), переопределяется env `FREE_PLAN_LIMITS` | `server/account/src/freeLimits.ts` |
| `assertSeatAvailable` | проверка `usersLimit` при выдаче приглашения, повышении роли и выдаче прав | `server/account/src/utils.ts` |
| `ProviderPool` | providerId/model/periodStart/usedTokens/purchasedTokens (пул AI-провайдера) | `services/billing/pod-billing/src/types.ts` |
| `LimitCategory`/`LimitStatus`/`QueueWorkspaceLimitsMessage` | категории (disk/tokens/transcript/meetingMinutes/Payment/Plan/Members), статус Exhausted/Ok, очередь `LimitsChanged` | `foundations/server/packages/core/src/queue/workspace.ts` |
| `token_balance` | купленный AI-баланс (не сгорает), отдельно от тарифного окна | таблица `billing`, см. `docs/memory/ai_token_topups.md` |

## Как работает

1. **Оформление подписки (T-Bank).** UI `Subscriptions.svelte` -> `payment-client` `createSubscription` -> `pod-payment` `POST /api/v1/subscriptions/:workspace/subscribe` (`services/payment/pod-payment/src/server.ts`) -> провайдер `tbank` создаёт черновик подписки в статусе `past_due` (`pending:true`) и чекаут-ссылку (`services/payment/pod-tbank-subscriptions/src/server.ts`, `buildSubscriptionData`).
2. **Подтверждение оплаты.** T-Bank шлёт вебхук `CONFIRMED`/`AUTHORIZED` в очередь `QueueTopic.TbankWebhook` -> consumer `processWebhook` (`pod-tbank-subscriptions/src/server.ts`) -> перепроверка через `GetState` -> запись переходит в `active` (`server.ts`); `upsertSubscription` в аккаунт-сервисе гарантирует не более одной активной tier-подписки на воркспейс (`server/account/src/serviceOperations.ts`).
3. **Продление и грейс.** Планировщик `scheduler.ts` каждые `SCHEDULER_INTERVAL_MINUTES` (default 60) берёт подписки по `SubscriptionStorage.needsRenewal` (`storage.ts`), списывает `Charge` (`renewSubscription`, `scheduler.ts`); неудача -> `active -> past_due` с ретраями (`MAX_RETRY_ATTEMPTS=3`, 24ч интервал); после исчерпания ретраев и `now > periodEnd + GRACE_PERIOD_DAYS` (7 дней) -> `readonly` (`enforceGracePeriod`, `scheduler.ts`). Полная таблица переходов и квирков - `docs/billing-subscription-status-transitions.md`.
4. **Применение лимитов на запись.** Транзактор читает `PlanLimits` через `AccountLimitsProvider` (`pods/server/src/limitsProvider.ts`, `getPlanLimits`, `activeOnly=false`, fail-open в `ZERO_LIMITS` при сбое аккаунт-сервиса) -> `PlanLimitsBootMiddleware` кладёт лимиты в shared `contextVars` (`foundations/server/packages/middleware/src/planLimitsMiddleware.ts`) -> `SeatLimitsMiddleware` делает write-транзакции read-only для участников сверх `usersLimit`, кроме `GUEST_ROLES` (`foundations/server/packages/middleware/src/seatLimits.ts`).
5. **Учёт использования и AI-токены.** aibot/datalake/love шлют usage-дельты в Kafka `QueueTopic.BillingUsage` -> `pod-billing` `UsageWorker` (`services/billing/pod-billing/src/usage.ts`) батчит дельты, идемпотентно по `ref` (`accumulateUsageDelta`), пересчитывает `LimitsEngine` (`services/billing/pod-billing/src/limits.ts`): эффективный лимит (`effectiveLimit`) = тарифное окно + купленный `token_balance`, купленное списывается первым (`settleTokenBalance`); при исчерпании -> очередь `LimitsChanged` -> `PlanLimitsBootMiddleware` перечитывает `PLAN_LIMITS_MAP_KEY` без рестарта пода.
6. **Удаление воркспейса отменяет подписки.** Пользовательское или админское удаление воркспейса (`server/account/src/operations.ts`) вызывает `cancelWorkspaceSubscriptions` (`server/account/src/serviceOperations.ts`) - все неотменённые подписки воркспейса сразу уходят в `Canceled` (`providerData.status='WORKSPACE_DELETION'`), пишутся в платёжный леджер; для tier дополнительно публикуется `limitsChanged(Plan, Ok)`. Воркспейс становится read-only ещё до архивации (см. `docs/memory/deferred-deletion.md`).

## Фичи

### Тарифы и подписки
- **Три типа подписки.** Tier (основной план), Support (донат), Package (доп. пакет, напр. хранилище) - независимые записи `Subscription` на воркспейс. - `SubscriptionType`, `server/account/src/types.ts`.
- **Триал при заведении воркспейса.** Если в `plan-config.trial` задан план - создаётся `Trialing`-подписка с плоским AI-окном на период триала; иначе сразу free. - `createTrialSubscription`, `services/payment/pod-payment/src/server.ts`.
- **Прората смены сидов/пакета без возврата.** Апгрейд - доплата за добавленные ситы до конца периода; даунгрейд - кредит удлиняет период; округление в пользу клиента. - `prorateSeats`/`proratePackage`/`floorToRubles`, `foundations/core/packages/account-client/src/proration.ts`.
- **Предпросмотр смены плана.** Сумма к оплате/зачтению без мутации состояния. - `POST .../previewPlanChange`, `services/payment/pod-payment/src/server.ts`.
- **Ночной свип истёкших триалов** с провизингом free вместо истёкшего триала. - `expireTrials`, `services/payment/pod-payment/src/trialExpiry.ts`.
- **Инвариант "одна активная tier-подписка".** Любой upsert `type=tier`+`active` переводит прочие active/trialing tier-записи воркспейса в `Canceled` (`REPLACED`). - `server/account/src/serviceOperations.ts`.
- **Отмена при удалении воркспейса.** См. сценарий 6 выше. - `cancelWorkspaceSubscriptions`, `server/account/src/serviceOperations.ts`.
- **Email-напоминания перед списанием/окончанием подписки.** За 5 дней до: окончания триала, даты очередного рекуррентного платежа, окончания разового пакета без автопродления, окончания подписки после отмены - письмо с датой, тарифом и ссылкой на управление подпиской. - `notifyUpcoming`, `packages/billing-mail/src/notifications.ts`, `templates/upcoming.ts`; вызовы - `notifyUpcomingExpiry`, `services/payment/pod-tbank-subscriptions/src/scheduler.ts`, и `services/payment/pod-payment/src/trialExpiry.ts`.
- **Письма о результате оплаты и об окончании доступа.** Квитанция при успешном платеже, письмо с причиной отказа при неудачном списании (ссылка на оплату) и письмо о переходе на free/окончании доступа после истечения триала, грейс-периода или отмены. - `notifyPaymentSucceeded`/`notifyPaymentFailed`/`notifyExpired`, `packages/billing-mail/src/notifications.ts`.

### T-Bank интеграция
- **Клиент T-Bank API** (Init/Charge/Cancel/RemoveCard/GetState/CheckOrder) на native fetch, без внешних зависимостей; единый контракт ошибок (HTTP 200+Success:false -> объект, транспорт/5xx -> throw). - `services/payment/pod-tbank-subscriptions/src/tbank.ts`. Детали протокола - `docs/memory/tbank_api_spec.md`.
- **Вебхуки через очередь.** HTTP-хендлер только валидирует подпись и кладёт в `QueueTopic.TbankWebhook`, партиционировано по `PaymentId`; обработка (перепроверка + apply) - в consumer'е, идемпотентно. - `services/payment/pod-tbank-subscriptions/src/server.ts` (`handleWebhook`, `processWebhook`).
- **Планировщик рекуррентных списаний**: продление, ретраи, grace-period, отложенная отмена по `willCancelAt`, зачистка брошенных черновиков чекаута (>24ч). - `services/payment/pod-tbank-subscriptions/src/scheduler.ts`.
- **Mock-режим для dev/тестов**: HTML-страница чекаута, кнопки шлют вебхуки CONFIRMED/REJECTED. - `services/payment/pod-tbank-subscriptions/src/mockTbank.ts`.
- **Ledger платёжных операций** через Kafka topic `payment-operation` -> таблица `global_account.payment_operation` (append-only). - `logPaymentOperation`, `server/account/src/serviceOperations.ts`; см. `docs/memory/billing_dev_stand_quirks.md`.

### Лимиты и usage
- **Режим без платежей.** Account возвращает синтетическую подписку для внутренних проверок. Billing показывает редакцию Community или Corporate. Лимит записи общий для установки: 10 активных человеческих аккаунтов в Community и настроенное число в Corporate; `maxUsers=0` снимает лимит. Места распределяются по дате регистрации, затем по UUID. Остальные активные аккаунты сохраняют доступ только для чтения: Account возвращает `readonly` в `getLoginWithWorkspaceInfo`, транзактор помечает сессию read-only в `addSession` и отклоняет её клиентские транзакции. Создание аккаунтов не ограничено лимитом. Админка показывает доступ аккаунтов и общий счётчик. Пространства и число участников в них не зависят от тарифа пространства.
- **Разрешение платежей.** Payment проверяет `LICENSE_KEY` локально. Сборка с публичным ключом требует бессрочной SaaS-лицензии. Сборка без публичного ключа позволяет запускать мок-платежи. Compose для self-host исключает Payment и T-Bank.
- **Двух-пул AI-токены**: тарифное окно (сгорает в конце периода) + купленный баланс (не сгорает, тратится первым). - `LimitsEngine.effectiveLimit`/`settleTokenBalance`, `services/billing/pod-billing/src/limits.ts`; модель целиком - `docs/memory/ai_token_topups.md`.
- **Seat-лимит с приоритетом ролей.** `assertSeatAvailable` проверяет место при выдаче и переотправке приглашения на платную роль, прямом повышении роли и выдаче гранта. При первом вступлении существующего аккаунта по приглашению проверка выполняется в транзакции. Новый аккаунт с незавершённой регистрацией может принять ранее выданное приглашение сверх лимита без вытеснения занятых мест. Обычные участники получают места по приоритету роли и UUID, сверхлимитные - после них в порядке вступления. Для участника без места транзактор допускает только собственный `ensureEmployee`, пока не созданы активный Employee и PersonSpace; остальные записи ограничены обычными правилами. - `assertSeatAvailable` и `doJoinByInvite`, `server/account/src/utils.ts`; `completeOnboardingInvite`, `server/account/src/collections/postgres/postgres.ts`; `SeatLimitsMiddleware` и `EnsureEmployeeMiddleware`, `foundations/server/packages/middleware/src/seatLimits.ts` и `ensureEmployee.ts`.
- **Fail-open лимитов.** Ошибка аккаунт-сервиса или отсутствие данных -> `ZERO_LIMITS` (безлимит), не блокировка. - `pods/server/src/limitsProvider.ts`, `foundations/server/packages/middleware/src/planLimits.ts`.
- **Пороговые уведомления пулов AI-провайдеров** (80%/100%) админам по email. - `createPoolNotifier`, `services/billing/pod-billing/src/notify.ts`.
- **Учёт хранилища по типам файлов** и крупнейшим файлам/пространствам. Суммы пространств включают вложения `Attachment` и все версии файлов Drive (`FileVersion`) до сортировки и выбора десяти крупнейших. Общий список показывает размер и версии файлов Drive; кнопка удаляет файл Drive со всеми версиями после подтверждения и проверки прав. - `handleGetStats`/`collectDatalakeStats`/`handleGetLargestSpaces`, `services/billing/pod-billing/src/billing.ts`.
  Удаление blob размером строго больше 50 МБ (50 000 000 байт) в datalake запускает пересчет использования и лимитов через consumer `billing-storage-deletions` в `main.ts`, без ожидания часового обновления. Размер передается в `meta.size` события удаления; меньшие файлы учитываются при плановом пересчете. `LimitsEngine` сохраняет состояние до отправки `LimitsChanged` и кэширует последний успешно отправленный статус категории в памяти процесса. После ошибки отправки статус повторяется при следующем фактическом пересчете; после перезапуска кэш пуст. Уведомления о шагах заполнения токенов в 5% сохраняются для обновления интерфейса.
- **Удаление из списка крупных файлов.** При подготовке удаления файла Drive кнопка показывает ожидание. После успешного удаления вложения строка исчезает сразу, затем `refreshQueries` обновляет список и заполняет освободившееся место. - `plugins/billing-resources/src/components/LargestFiles.svelte`.

### UI
- **Админка Community и Corporate.** Флаг `canRunPayment` из Account управляет видимостью вкладок платежей и AI, отчёта по платным пространствам, сводки подписок, фильтров тарифов и подписок в карточке пространства.
- **Настройки Billing** с вкладками Subscriptions/Resource Usage, диалоги смены плана/сидов/пакета, read-only баннер. - `plugins/billing-resources/src/components/{Settings,Subscriptions,PlanCheckoutDialog,ChangeSeatsDialog,PackageChangeDialog,ReadOnlyBanner}.svelte`.
  Плашки Trial/Free определяются действующим тарифом, а при его отсутствии - последним tier без черновиков оплаты. `checkWorkspaceLimits` (`plugins/billing-resources/src/utils.ts`) использует `isCheckoutDraft` (`account-client`), включая старые T-Bank-черновики `Canceled/ABANDONED` без `draft:true`.
- **Индикаторы использования ресурсов.** - `LimitsIndicator.svelte`, `UsagePopup.svelte`, `UsageProgress.svelte`.
- **Плашка исчерпания лимитов пространства.** `ReadOnlyBanner.svelte` показывает "Лимиты пространства исчерпаны" рядом с тарифом. `LimitsIndicator.svelte` читает сохраненные состояния disk/tokens/transcript для участников пространства и обновляет плашку после события `LimitsChanged`.
- **AI-калькулятор и таблица моделей по уровням.** - `ModelsTab.svelte`, `CalculatorTab.svelte`.
- **Админ-вкладки**: текущие подписки в `GeneralTab.svelte` разделены на платные, ручные (`manual`), пробные, бесплатные и без данных о стоимости; категория приходит из `getWorkspacesSummary` отдельно от реального тарифа. Для ручных подписок, включая ручные триалы, места считаются по текущим участникам без гостевых ролей, администраторов и AI-бота; все текущие manual-пространства перечислены в отдельной таблице. `PaymentsTab.svelte` разделен на "Платежи", "Требует внимания" и "Журнал". Денежные операции объединяются по провайдеру и paymentId; связанная история и исходные данные раскрываются в строке. В деталях доступны PaymentId, OrderId, CustomerId и CustomerKey при наличии в событиях, с копированием значений. Причина и код последней финансовой ошибки показаны в "Требует внимания"; история сохраняет сообщения и подробности каждого события. Период, поиск и провайдер общие, журнал дополнительно фильтруется по операции и статусу. Таблицы показывают по 25 строк. Показатели поступлений, возвратов и итога вычисляются по подтвержденным событиям за период; денежные итоги доступны для T-Bank (RUB). Неизвестная сумма возврата оставляет итог неизвестным. Полный журнал выбранного периода и история найденных платежей загружаются страницами по 500 событий, чтобы не разрывать платеж между страницами таблицы и не относить повторное подтверждение к новому периоду. История фильтруется через `getPaymentOperations({ provider, paymentId })`; порядок `(created_on DESC, id DESC)` сохраняет стабильность страниц при одинаковых временных метках. При одинаковом `createdOn` последнее финансовое состояние T-Bank выбирается по стадии платежа, а не по UUID. Группировка выполняется в браузере и хранит в памяти все события выбранного периода. Подписки trial/free остаются на "Обзоре"; в "Требует внимания" попадают просроченные платные/manual подписки. `subscriptionMetrics.ts` разделяет trial и платные подписки для экрана и отчета. `RegistrationsChart.svelte` показывает только историю регистраций: история мест недоступна из изменяемого текущего снимка подписки. Список клиентов и использования ресурсов - `ClientsTab.svelte` в `billing-resources`.

`GET /api/v1/:workspace/limits` возвращает persisted disk/tokens/transcript состояния через `BillingDB.getLimitState`.
Маршрут защищен `withToken` и `withWorkspaceMember`: участник читает состояния только своего пространства. Системный клиент love проверяет снимок перед новым запуском записи или транскрипции. Уже начатые записи и транскрипции продолжаются при исчерпании лимитов.

## Пользовательская документация

| Фича | ru | en | Статус | Сверено | Расхождение |
| --- | --- | --- | --- | --- | --- |
| Режим без платежей | - | - | plan | - | |
| Три типа подписки | - | - | plan | - | |
| Триал при заведении воркспейса | tariffs/tariff-plans, tariffs/tariff-change | - | stale | 0.8.60 | скрины active-tariff.png и result.png устарели (показывают полосу «Всего токенов», которой больше нет; у Бизнеса в списке возможностей не хватает «Корпоративный домен») |
| Прората смены сидов/пакета без возврата | tariffs/tariff-change | - | partial | 0.8.60 | описана только прората при смене мест, прората пакетов (доп. хранилище) не упомянута |
| Предпросмотр смены плана | - | - | internal | - | |
| Ночной свип истёкших триалов | - | - | internal | - | |
| Инвариант "одна активная tier-подписка" | - | - | internal | - | |
| Отмена при удалении воркспейса | - | - | internal | - | |
| Email-напоминания перед списанием/окончанием подписки | tariffs/notification-letters | - | no-en | 0.8.60 | |
| Письма о результате оплаты и об окончании доступа | tariffs/tariff-change | - | partial | 0.8.60 | нет писем об отказе платежа и об окончании доступа |
| Клиент T-Bank API | - | - | internal | - | |
| Вебхуки через очередь | - | - | internal | - | |
| Планировщик рекуррентных списаний | - | - | internal | - | |
| Mock-режим для dev/тестов | - | - | internal | - | |
| Ledger платёжных операций | - | - | internal | - | |
| Двух-пул AI-токены | - | - | plan | - | |
| Seat-лимит с приоритетом ролей | - | - | plan | - | |
| Fail-open лимитов | - | - | internal | - | |
| Пороговые уведомления пулов AI-провайдеров | - | - | internal | - | |
| Учёт хранилища по типам файлов | - | - | plan | - | |
| Плашка исчерпания лимитов пространства | - | - | plan | - | |
| Настройки Billing | tariffs/tariff-plans, tariffs/tariff-change, tariffs/using-resources | - | stale | 0.8.60 | Без платежей в верхней панели показано название редакции `Community edition` или `Corporate`. На экране выбора пространства его нет, вкладка подписок и покупки скрыты. Плашки Trial/Free и ReadOnlyBanner не описаны. |
| Индикаторы использования ресурсов | tariffs/using-resources | - | stale | 0.8.60 | скрин resurces.png устарел: надпись «нажмите на иконку», полосы «Время встреч/Всего токенов/Участники», которых в попапе больше нет (сейчас — хранилище и отдельно токены ИИ за месяц) |
| AI-калькулятор и таблица моделей по уровням | - | - | off | - | не документируем |
| Админ-вкладки | - | - | internal | - | |

## Куда смотреть, если нужно...

- Добавить/поменять тариф или его лимиты -> `dev/plan-config.yaml` + валидация в `services/payment/pod-payment/src/config.ts`.
- Поменять free-лимиты по умолчанию -> `server/account/src/freeLimits.ts` (`DEFAULT_FREE_PLAN`, env `FREE_PLAN_LIMITS`).
- Разобраться в статусах подписки и переходах -> `docs/billing-subscription-status-transitions.md` (единственное место, где это собрано целиком).
- Добавить обработку нового вебхука T-Bank -> `services/payment/pod-tbank-subscriptions/src/server.ts` (`processWebhook`) + `docs/memory/tbank_api_spec.md`.
- Поменять логику продления/ретраев/grace -> `services/payment/pod-tbank-subscriptions/src/scheduler.ts`.
- Поменять расчёт цены/прораты -> `plugins/billing/src/pricing.ts` (цена), `foundations/core/packages/account-client/src/proration.ts` (прората).
- Добавить новую метрику usage (кроме tokens/transcript/storage/meetingMinutes) -> `services/billing/pod-billing/src/types.ts` (`UsageMetric`), `limits.ts` (`metricToCategory`).
- Поменять enforcement лимитов на транзакторе -> `foundations/server/packages/middleware/src/{planLimits,planLimitsMiddleware,seatLimits}.ts`.
- Поменять UI подписок/лимитов -> `plugins/billing-resources/src/components/`, стор - `stores/subscription.ts`.
- Разобраться в AI-токен-балансе (покупка, списание, миграции) -> `docs/memory/ai_token_topups.md`.
- Добавить админ-операцию над подпиской -> `server/account/src/serviceOperations.ts` (требует OTP через `requireAdminOp`).

## Настройки и конфигурация

- `FREE_PLAN_LIMITS` (JSON, partial override) - `server/account/src/freeLimits.ts`.
- `PROVIDER` - выбор активного платёжного провайдера (`tbank`/`stripe`/`polar`/`mock`) - `services/payment/pod-payment/src/factory.ts`.
- `AllowMockProvider` - явный opt-in на mock-провайдер - `services/payment/pod-payment/src/config.ts`.
- `SCHEDULER_INTERVAL_MINUTES` (default 60), `GRACE_PERIOD_DAYS` (default 7) - env, `services/payment/pod-tbank-subscriptions/src/config.ts`; `MAX_RETRY_ATTEMPTS` (3), `RETRY_INTERVAL_MS` (24ч) - хардкод-константы в `scheduler.ts`; `MANUAL_RETRY_INTERVAL_MS` (1ч) - хардкод-константа в `server.ts`.
- `SubscriptionRateLimitMax`/`PlanConfigRateLimitMax`, `ReconciliationIntervalMinutes`, `TbankSubscriptionsUrl`, `TrialExpiryHourUtc`/`TrialExpiryIntervalMinutes`, `RunWindowBackfill` (одноразовый бэкт-филл AI-окон) - `services/payment/pod-payment/src/config.ts`.
- `dev/plan-config.yaml` - каталог планов (цены, `windowMonthLimit`, `guestsLimit`, `trial`), публикуется публично через `GET /api/v1/plan-config`.

## Тесты

- Unit: `server/account/src/__tests__/{subscription-real,payment-intent-real}.test.ts`; `foundations/core/packages/account-client/src/__tests__/proration.test.ts`; `foundations/server/packages/middleware/src/__tests__/seatLimits.test.ts`.
- `services/billing/pod-billing/src/__tests__/{limits,billing,postgres-rounding,main-consumer,config}.test.ts`.
- `services/payment/pod-payment/src/__tests__/{server,trialExpiry,windowBackfill,middleware,reconciliation,config,utils}.test.ts` + провайдеры в `providers/{stripe,polar,mock,tbank}/__tests__/`.
- `services/payment/pod-tbank-subscriptions/src/__tests__/{scheduler,webhook,cancel,updatePlan,storage,notifications,tbank,mockTbank,...}.test.ts`.
- Sanity Playwright: `tests/sanity/tests/billing/billing.spec.ts`, `tests/sanity/tests/limits/{plan-limits,plan-limits-extra,billing-ui}.spec.ts`, API-хелпер `tests/sanity/tests/API/Billing.ts`.
- api-tests: `api-tests/api/src/__tests__/plan-{seats,seats-ui,trial,unpaid,volume}.test.ts`.

## Связанные документы

- [Статусы подписки и переходы](../billing-subscription-status-transitions.md) - единственное полное описание state machine.
- [Billing limits enforcement](../memory/billing-limits-enforcement.md) - история FUSIO-740, payment publisher, runtime refresh лимитов.
- [Billing dev stand quirks](../memory/billing_dev_stand_quirks.md) - относительные URL, дрейф схемы БД, tbank ledger.
- [AI-токены: два пула](../memory/ai_token_topups.md) - модель тарифного окна и купленного баланса.
- [T-Bank API spec](../memory/tbank_api_spec.md) - протокол, подпись запросов, семантика отмены.
- [Отложенное удаление пространств и аккаунтов](../memory/deferred-deletion.md) - контекст read-only при удалении воркспейса (см. сценарий 6).
