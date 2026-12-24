# Платформа: рабочее место, настройки, экспорт, бэкап, desktop

> Сверено с кодом: коммит 16da753f62, 2026-10-26.

Пользовательский каркас платформы: левая панель приложений и навигатор (workbench), сайдбар с виджетами и вкладками, настройки аккаунта/воркспейса (setting), персональные предпочтения (preference), экспорт данных в файл или в другой воркспейс, резервное копирование/восстановление и Electron-приложение для десктопа. Сущности: `Application`, `Widget`/`WidgetPreference`, `WorkbenchTab`, `SettingsCategory`, `Integration`, `Preference`, `BackupInfo`.

## Где код

| Пакет | Путь | Роль |
| --- | --- | --- |
| @hcengineering/workbench/model | `plugins/workbench/src/model.ts` | модель `Application`/`Widget`/`WidgetPreference`/`WorkbenchTab`/`HiddenApplication`, actions вкладок |
| plugins/workbench | `plugins/workbench/src` | типы (`Application`, `Widget`, `NavigatorModel`, `WidgetTab`), plugin-id |
| plugins/workbench-resources | `plugins/workbench-resources/src` | UI: `Workbench.svelte`, сайдбар/виджеты, вкладки, `connect.ts` (подключение к воркспейсу) |
| @hcengineering/setting/model | `plugins/setting/src/model.ts` | модель категорий настроек, `Integration`/`IntegrationType`, `InviteSettings`/`OfficeSettings`, мискины редактора классов и типов спейсов |
| plugins/setting | `plugins/setting/src` | типы категорий/интеграций, `spaceTypeEditor.ts` |
| plugins/setting-resources | `plugins/setting-resources/src` | UI настроек: `Settings.svelte`, `ClassSetting`, `ManageSpaceTypes`, `Backup.svelte`, `General.svelte`, `Profile.svelte` |
| `@hcengineering/setting/server` | `plugins/setting/src/server.ts` | описание серверных функций/триггера (интерфейс плагина) |
| server-plugins/setting-resources | `server-plugins/setting-resources/src` | реализация: template fields интеграций, триггер `OnRoleNameUpdate` |
| @hcengineering/preference/model | `plugins/preference/src/model.ts` | базовые классы `Preference`/`SpacePreference` |
| plugins/preference | `plugins/preference/src` | типы (`-resources` пакета нет, потребители реализуют UI сами) |
| plugins/desktop-preferences | `plugins/desktop-preferences/src`, `plugins/desktop-preferences/src/model.ts` | типы desktop-уведомлений, модель `DesktopNotificationPreference`, группа в Notification Preferences |
| plugins/desktop-downloads | `plugins/desktop-downloads/src`, `plugins/desktop-downloads/src/model.ts` | `DownloadItem`, IPC-функция `HandleDownloadItem`, сеттер действий `setDownloadItemActions`, `WorkbenchExtension` для панели загрузок |
| plugins/export | `plugins/export/src` | типы (`TransformConfig`, `RelationDefinition`, `ExportResultRecord`), plugin-id |
| plugins/export-resources | `plugins/export-resources/src` | UI (`ExportSettings`, `ExportButton`, `ExportToWorkspaceModal`) + клиент к pod-export |
| services/export/pod-export | `services/export/pod-export/src` | сервис экспорта: `/exportAsync`, `/exportSync`, `/export-to-workspace` |
| server/backup | `server/backup/src` | движок бэкапа/восстановления, аренда, ревизия индекса, чистка удалённых воркспейсов |
| server/backup-service | `server/backup-service/src` | обвязка `backupService`/`doBackupWorkspace` конфигом и storage-адаптерами |
| pods/backup | `pods/backup/src` | под периодического бэкапа (`startBackup`) |
| services/backup/backup-api-pod | `services/backup/backup-api-pod/src` | REST для UI `Backup.svelte`: список файлов снапшота, скачивание |
| desktop | `desktop/src` | Electron: `main/*` (окно, трей, автообновление, IPC) и `ui/*` (renderer, preload) |
| desktop-package | `desktop-package/src` | сборка/подпись дистрибутива, дист-сервер обновлений |

## Модель данных

| Символ | Смысл | Файл |
| --- | --- | --- |
| `Application` (`TApplication`) | приложение левой панели: label/icon/alias/position/hidden/accessLevel/order/hasNavigator | `plugins/workbench/src/model.ts` |
| `ApplicationNavModel` | навигационная модель, расширяет `Application` (`extends: Ref<Application>`) | `plugins/workbench/src/model.ts` |
| `HiddenApplication` | персональный `Preference`, скрывает приложение из панели | `plugins/workbench/src/model.ts` |
| `SpaceView` (mixin) | вешает `ViewConfiguration` на класс спейса | `plugins/workbench/src/model.ts` |
| `Widget`/`WidgetType` | виджет сайдбара: Fixed/Flexible/Configurable, component/tabComponent | `plugins/workbench/src/model.ts`, `plugins/workbench/src/types.ts` |
| `WidgetPreference` | включён ли виджет на воркспейс (создаётся при первом добавлении) | `plugins/workbench/src/model.ts` |
| `WorkbenchTab` | вкладка на аккаунт: attachedTo/location/isPinned | `plugins/workbench/src/model.ts` |
| `WidgetTab` | вкладка внутри виджета, 3 состояния preview/kept/pinned | `plugins/workbench/src/types.ts` (детали - `docs/memory/sidebar-widget-tabs.md`) |
| `SettingsCategory`/`WorkspaceSettingCategory` | категория настроек: name/label/component/role/feature/group | `plugins/setting/src/model.ts` |
| `Integration`/`IntegrationType` | интеграция воркспейса: type/disabled/value/shared; тип: allowMultiple/kind/компоненты connect-reconnect-configure | `plugins/setting/src/model.ts` |
| `Editable`/`UserMixin`/`ClassifierOrder` | мискины: редактируемость класса, удаление кастомных классов, порядок миксинов в редакторе | `plugins/setting/src/model.ts` |
| `SpaceTypeEditor`/`SpaceTypeCreator` | секции редактора типа спейса (general/properties/roles) | `plugins/setting/src/model.ts` |
| `InviteSettings`/`OfficeSettings`/`WorkspaceSetting` | конфигурация приглашений, дефолты офиса, иконка/имя воркспейса | `plugins/setting/src/model.ts` |
| `Preference`/`SpacePreference` | базовый персональный настройка (`attachedTo`) и её сужение до `Ref<Space>` | `plugins/preference/src/model.ts` |
| `DesktopNotificationPreference` | showNotifications/playSound/bounceAppIcon/showUnreadCounter | `plugins/desktop-preferences/src/model.ts` |
| `DownloadItem` | состояние загрузки в desktop: key/state/receivedBytes/totalBytes/savePath | `plugins/desktop-downloads/src/types.ts` |
| `DownloadActionStatus` | результат действия над загрузкой: ok/missing/failed/cancelled/unknown/unavailable | `plugins/desktop-downloads/src/types.ts` |
| `TransformConfig`/`RelationDefinition`/`ExportResultRecord` | правила трансформации при экспорте между воркспейсами, лог результата | `plugins/export/src/types.ts` |
| `BackupInfo` (+ `revision`) | индекс бэкапа: снапшоты, домены, ревизия для контроля конкурентной записи | `server/backup/src/types.ts` |
| `BackupConfig.DeletedRetentionDays` | сколько дней хранить архив удалённого воркспейса (0 = не чистить) | `server/backup/src/service.ts` |

## Как работает

При смене воркспейса `setClient` (packages/presentation/src/utils.ts) до запросов новой модели закрывает глобальную панель через `closePanel(false)`: сбрасываются `panelstore` и внутренний URI панели (packages/ui/src/panelup.ts), адрес назначения сохраняется. Поэтому панель задачи с кастомным классом из предыдущего воркспейса не монтируется с новой иерархией. Повторное подключение к тому же воркспейсу сохраняет панель. Регрессия: packages/presentation/src/___tests___/liveQuery.test.ts.

Короткая ссылка на обычный документ запрашивает возврат к предыдущей панели через `ResolvedLocation.returnToPreviousPanel`. `Workbench.svelte` хранит маршрут возврата для текущего адреса каждой открытой вкладки. При последовательном открытии документов крестик возвращает к предыдущему документу, затем к исходной задаче. При переходе «Назад» к документу из этой цепочки восстанавливается его маршрут возврата. Если исходную панель не удаётся загрузить, открывается исходный список.

`SpacesNavModel.catalog` добавляет постоянную кнопку каталога после кнопки создания в заголовке раздела. `SpacesNav` передает ее через слот `headerActions` у `TreeNode` и `TreeElement`; кнопки доступны при свернутом и пустом разделе. Пустой контейнер действий `NavGroup` не появляется при наведении и не сдвигает соседние кнопки. В трекере каталог проектов открывается по прежнему адресу `all-projects`.

1. **Переключение приложения в левой панели.** Клик по иконке в `Applications.svelte` (`<NavLink app={app.alias}>`) меняет location -> `Workbench.svelte` вызывает `buildNavModel` (`plugins/workbench-resources/src/utils.ts`), который мёрджит `Application` с найденным по `extends` `ApplicationNavModel` в единый `NavigatorModel`. Повторный клик по активному приложению (включая отдельную кнопку уведомлений) ничего не меняет: маршрут, текущий контекст и видимость меню сохраняются. Меню переключается отдельной кнопкой: стрелка вправо открывает, влево скрывает. Кнопка есть только у приложения с `NavigatorModel` или собственным меню компонента (`hasNavigator: true`); до обновления модели собственные меню чата, уведомлений, планировщика, настроек, HR и процессов определяются по alias (`hasApplicationNavigator`, `navigation.ts`); в «Офисе» её нет. Программная навигация (шорткаты, действия) идёт через action `Navigate` (`createNavigateAction`, `plugins/workbench/src/model.ts`, impl `workbench.actionImpl.Navigate`).
2. **Открытие виджета сайдбара.** `WidgetsBar.svelte` вызывает `openWidget` из `sidebar.ts`; первое включение виджета создаёт `WidgetPreference` (`AddWidgetsPopup.svelte`). Открытие объекта внутри виджета - `createWidgetTab` (`sidebar.ts`): для существующего `id` таб фокусируется, иначе заменяет preview-таб виджета или добавляется новым (модель состояний - `docs/memory/sidebar-widget-tabs.md`).
3. **Подключение к воркспейсу и фильтр DISABLED_FEATURES.** `connect()` в `plugins/workbench-resources/src/connect.ts` селектит воркспейс, затем считает `effectiveDisabledFeatures = globalDisabledFeatures \ workspace.disabledFeaturesOverride` (`connect.ts`) и кладёт результат в `presentation.metadata.DisabledFeatures` - им пользуется `isDisabled()` (`packages/presentation/src/utils.ts`), скрывающий категории в `Settings.svelte`, и `ConfigurationManager.has()` (`packages/presentation/src/configuration.ts`): ресурсы выключенного плагина для `hasResource()` недоступны. Запрос social id воркспейса запускается параллельно с открытием сокета (`socialIdsPromise`, `connect.ts`) и дожидается только перед `ensureEmployee` (`connect.ts`).
4. **Отложенное удаление воркспейса/аккаунта (self-service).** Кнопка "Delete workspace" в `General.svelte` (видна только владельцу, `General.svelte`) и "Delete account" в `Profile.svelte` запрашивают код подтверждения через общий `OtpConfirmDialog` (`packages/presentation/src/components/OtpConfirmDialog.svelte`, вызывается из `requestOperationOtpCode`, `plugins/setting-resources/src/utils.ts`), затем зовут account-API (`deleteAccount`, `getDeletionPolicy`, `canDeleteAccount`). Полная механика grace/readonly-периодов, писем и guard "последний owner" - в server/account, см. `docs/memory/deferred-deletion.md`.
5. **Периодический бэкап воркспейса.** `BackupWorker` (`server/backup/src/service.ts`) по расписанию берёт активные воркспейсы; `doBackup(..., withLease=true)` сначала берёт аренду (`updateBackupLease(..., 'acquire')`, `service.ts`), затем каждые 30с продлевает её и при двух подряд ошибках или смене режима воркспейса отменяет бэкап (`isCanceled: () => leaseLost`, `service.ts`). Запись индекса `backup.json.gz` (`writeBackupInfo`, `server/backup/src/backup.ts`) перед каждой записью перечитывает файл и сверяет `revision` (`revisionIsOurs`, `backup.ts`) - если индекс успел поменять другой писатель (workspace-service архивация), прогон отменяется без перезаписи. После удаления воркспейса `cleanupDeletedBackups` (`service.ts`) по истечении `DeletedRetentionDays` удаляет файлы архива поштучно по списку из индекса, не префиксным sweep-ом (`removeBackupFiles`, `service.ts`). Детали и найденные ловушки - `docs/memory/backup_index_revision_guard.md`.
6. **Экспорт документов в другой воркспейс.** Кнопка на объекте зовёт `exportToWorkspace` (`plugins/export-resources/src/export.ts`), которая шлёт `POST {ExportUrl}/export-to-workspace` с `_class`/`query`/`relations`/`fieldMappers` в `pod-export` (`services/export/pod-export/src/server.ts`); там же живут `/exportAsync` (экспорт в файл в Drive) и `/exportSync` (синхронный CSV-ответ, использует `ExportButton.svelte`). Результат кросс-воркспейсной операции логируется в `ExportResultRecord` и уведомляет получателя (`ImportedDocumentsNotification`).

## Фичи

### Workbench

- **Виджеты сайдбара (Fixed/Flexible/Configurable).** В полном экране явное открытие вкладки показывает сайдбар, включая повторное открытие той же карточки через Space (`sidebarOpenSequence`, `createWidgetTab`, `openWidgetTab`). Панель `WidgetsBar.svelte` + попап `AddWidgetsPopup.svelte` управляют включением через `WidgetPreference`. - `plugins/workbench/src/model.ts`, `plugins/workbench-resources/src/components/sidebar/widgets/`.
- **Три состояния вкладки виджета** (preview/kept/pinned), детерминированные id по объекту. - `plugins/workbench-resources/src/sidebar.ts`, см. `docs/memory/sidebar-widget-tabs.md`.
- **Вкладки воркбенча на аккаунт** (`WorkbenchTab`) с pin/unpin/close. - `WorkbenchTabs.svelte`, `WorkbenchTabPresenter.svelte`, actions `PinTab`/`UnpinTab`/`CloseTab`/`CloseCurrentTab` (`plugins/workbench/src/model.ts`).
- **Повторный клик по активному приложению.** Не запускает навигацию и пользовательские обработчики, не переключает меню и не возвращает в предыдущий модуль. Проверка активности есть в `Applications.svelte` и у отдельной кнопки уведомлений в `Workbench.svelte`. Кнопка меню скрыта у приложений без навигатора через `visibility: hidden`, сохраняя место в панели, чтобы соседние кнопки не смещались; `Application.hasNavigator` отмечает собственные меню компонентов.
- **Видимость приложений и меню выбора воркспейса.** `AppSwitcher.svelte` импортирован в `Workbench.svelte`, но нигде не рендерится - мёртвый код. Реальный путь переключения видимости приложений (скрыть/показать через `HiddenApplication`, `hideApplication`/`showApplication`) - категория настроек "Настройки бокового меню" (`SidebarMenuSettings.svelte`, группа `settings-account`, `setting.ids.SidebarMenuSettings`). Клик по логотипу воркспейса открывает `SelectWorkspaceMenu` для перехода между воркспейсами, в которых состоит пользователь. - `SidebarMenuSettings.svelte`, `SelectWorkspaceMenu.svelte`, `plugins/workbench-resources/src/utils.ts` (`hideApplication`/`showApplication`), `plugins/workbench/src/model.ts` (`THiddenApplication`), `plugins/setting/src/model.ts` (категория `sidebarMenu`).
- **"Client statistics" (ServerManager).** Попап агрегированной клиентской статистики сессии, доступен из настроек/действий. - `plugins/workbench/src/model.ts`, `ServerManager.svelte`.
- **Что нового.** Workbench после подключения показывает опубликованную заметку текущей версии при обновлении или при первом входе без сохранённого состояния. Для обычной заметки появляется уведомление, для `featured` открывается диалог. Версия помечается обработанной после открытия заметки или явного закрытия уведомления. Если уведомление исчезло по таймеру, оно снова появится при следующем входе. Заметку можно открыть через Help & Support. Фронт загружает JSON текущей версии из `/docs/release-notes/`. Скриншоты и видео открываются из пункта заметки. — `plugins/workbench-resources/src/components/WhatsNew.svelte`.
- **Расширенный Help & Support.** Help Center, Keyboard Shortcuts, Contact Support, Open Platform Guide. - `HelpAndSupport.svelte`, строки в `plugins/workbench-resources/src/plugin.ts`.
- **Intabia-акцентные темы.** `intabia` (#cf13a2), `intabia2` (#6b3ad3) в списке акцентов. - `Themes.svelte`.

### Settings

- **Категории настроек аккаунта и воркспейса** (Profile/Password/Integrations/Mailboxes; General/Backup/Members/Configure/Classes/Relations/Enums/InviteSettings/Export/OfficeSettings/SpaceTypes), каждая с `role` (минимальная роль доступа) и опциональным `feature` для скрытия. - `plugins/setting/src/model.ts`.
- **Интеграции.** Универсальная карточка подключения/переподключения/настройки стороннего сервиса с `IntegrationType` (allowMultiple/kind/компоненты). - `Integrations.svelte`, `plugins/setting-resources/src/components/integrations/`.
- **Раздел по умолчанию.** Без выбранной категории (`/setting`) открывается первая категория с компонентом (`openFirstCategory`, переход с `replace`); на десктопе повторный клик по выбранной категории её не снимает. На узком экране (плавающий навигатор) показывается список. - `plugins/setting-resources/src/components/Settings.svelte`.
- **Управление типами спейсов и ролями.** `ManageSpaceTypes.svelte` + `SpaceTypeEditor.svelte` + `RoleEditor.svelte` (секции general/properties/roles). - `plugins/setting-resources/src/components/spaceTypes/`.
- **Открытие созданного типа.** `CreateSpaceType` после создания открывает новый тип (`spaceTypes/<id>`); `handleTypeCreated` дополнительных форм (`CreateProjectType`, `CreateDocumentSpaceType`) возвращает id созданного типа. - `plugins/setting-resources/src/components/spaceTypes/CreateSpaceType.svelte`.
- **Редактор классов (Classes).** Просмотр/скрытие атрибутов (типы свойства с `ObjectEditor`: `TypeString`/`TypeHyperlink`/`TypeBoolean`/`TypeDate`/`TypeMarkup`/`TypeNumber`/`TypeIdentifier`/`RefTo`/`EnumOf`/`ArrOf` - UI "Текст/URL/Чекбокс/Дата/Разметка/Число/Id/Ссылка/Выбор/Множественный выбор"), кастомные миксины, порядок классификаторов. `Editable`-миксином со значением `true` помечены `core.class.Contact`/`Member`, `core.class.Space`/`SpaceType` (все спейсы: проекты, каналы, тимспейсы, диски), `task.class.Task`/`Project`, `tracker.class.Issue` (у `card.class.Card` `Editable=false`); из них отключены на проде: нет (lead/recruit/controlled-documents/inventory тоже `Editable=true`, но эти модули выключены - см. "Отключение фич"). - `ClassSetting.svelte`, `CreateAttributePopup.svelte`, actions `HideAttribute`/`ShowAttribute`/`CreateMixin`/`DeleteMixin`, `plugins/setting/src/model.ts` (ObjectEditor mixins), `:644-649` (Space/SpaceType Editable).
- **Перечисления (Enum).** Отдельная категория настроек "Справочники" (`setting.string.Enums`) со списком всех `core.class.Enum` воркспейса, создание через попап `EditEnum`; второй путь - создать новое перечисление прямо из свойства типа "Множественный выбор" в редакторе класса. - `EnumSetting.svelte`, `EditEnum.svelte`, `EnumValues.svelte`, `typeEditors/EnumTypeEditor.svelte`, `plugins/setting-resources/src/components/`; категория - `setting.ids.EnumSetting`, `plugins/setting/src/model.ts`.
- **Удаление кастомного атрибута.** Кнопка в панели `EditAttribute` и пункт меню `ClassAttributesList` ведут в один `MessageBox` - `showDeleteAttributePopup` (`plugins/setting-resources/src/utils.ts`). Под текстом рендерятся компоненты всех `setting.class.AttributeUsageProvider` из модели (`AttributeUsages.svelte`): плагин, который ссылается на атрибуты, регистрирует свой список зависимостей, не создавая зависимости setting-resources от себя. Сейчас провайдер один - workflow (экраны и правила переходов).
- **Самостоятельное удаление воркспейса/аккаунта.** Кнопка в Danger Zone (только владелец), диалог подтверждения с озвученными grace/readonly-периодами (`getDeletionPolicy`), guard на единственного владельца в `Profile.svelte`. - `General.svelte`, `Profile.svelte` (`isLastOwner`, `deleteAccount`), подробности - `docs/memory/deferred-deletion.md`.
- **Настройки пароля.** `Password.svelte` показывает состояние аккаунта и подключает `PasswordOtp.svelte`. Модальное окно подтверждает отправку кода. Код и новый пароль вводятся в разделе настроек. См. [вход и регистрацию](auth-onboarding.md).
- **OTP-подтверждение чувствительных операций.** Общий `OtpConfirmDialog` (запрос кода на email). - `plugins/setting-resources/src/utils.ts`, `packages/presentation/src/components/OtpConfirmDialog.svelte`.
- **Server-пакет `server-setting`.** Presenter интеграции, template fields (Value/OwnerFirstName/ OwnerLastName/Position), триггер `OnRoleNameUpdate`. - `plugins/setting/src/server.ts`, `server-plugins/setting-resources/src/index.ts`.

### Preferences

- **Базовый тип `Preference`/`SpacePreference`.** Переиспользуется всеми пер-аккаунт настройками (скрытые приложения, виджеты, вкладки, desktop-уведомления). - `plugins/preference/src/model.ts`.
- **Desktop-уведомления.** Показ/звук/bounce иконки/счётчик непрочитанных, отдельная группа в Notification Preferences. - `plugins/desktop-preferences/src/model.ts`.
- **Тема и акцентный цвет.** Light/dark + выбор акцента (включая темы Intabia). - `Themes.svelte`.

### Export

- **Экспорт в файл (Drive).** `ExportSettings.svelte` - выбор класса (Issues/Milestones/Documents/ TestCases/TestRuns/TestPlans), формата (JSON/CSV), уровня детализации; асинхронно через `/exportAsync` с уведомлением по готовности. - `plugins/export-resources/src/components/ExportSettings.svelte`.
- **Быстрый CSV-экспорт текущей выборки.** `ExportButton.svelte` зовёт `/exportSync`, получает файл сразу в ответе (`Content-Disposition`). - `plugins/export-resources/src/components/ExportButton.svelte`.
- **Экспорт документов в другой воркспейс.** `ExportToWorkspaceModal.svelte` с настройкой связей (`RelationDefinition`) и правил трансформации полей; пропуск archived/deleted/obsolete через `shouldSkipDocument`/`isEffectiveDocument`. - `plugins/export/src/utils.ts`, `services/export/pod-export/src/server.ts`.

### Backup / restore

- **Периодический бэкап с арендой.** Один под-владелец бэкапа воркспейса за раз (аренда 150с, продление каждые 30с), иначе конкурентный запуск workspace-service архивации ломает индекс. - `server/backup/src/service.ts`, `docs/memory/backup_index_revision_guard.md`.
- **Контроль ревизии индекса.** Любая запись `backup.json.gz` проверяет, что файл не изменился с последнего чтения (`revisionIsOurs`), иначе прогон отменяется без перезаписи чужих данных. - `server/backup/src/backup.ts`.
- **Чистка бэкапов удалённых воркспейсов.** По истечении `DeletedRetentionDays` (0 = выключено) снимает файлы архива по списку из индекса и сбрасывает `backupInfo` в account. - `server/backup/src/service.ts`.
- **UI снапшотов бэкапа.** Список файлов/размеров текущего снапшота и скачивание, доступно владельцу воркспейса. - `plugins/setting-resources/src/components/Backup.svelte`, `services/backup/backup-api-pod/src/server.ts`.
- **Восстановление account-домена.** `restore()` дополнительно восстанавливает person/socialId из бэкапа. - `server/backup/src/restore.ts`, `server/backup/src/accountRemap.ts`.

### Desktop (Electron)

- **Одноэкземплярный запуск + отдельный DEV_INSTANCE.** `requestSingleInstanceLock`, раздельный `userData`. - `desktop/src/main/start.ts`.
- **Персистентная сессия с патчем cookie SameSite.** Partition `persist:huly`/`persist:huly_dev`, `handleSetCookie` на `onHeadersReceived`. - `desktop/src/main/start.ts`.
- **Трей, автозапуск, сохранение геометрии окна.** `TrayController`/`Settings` классы. - `desktop/src/main/tray.ts`, `desktop/src/main/settings.ts`.
- **Пайплайн загрузок.** `will-download` в main-процессе генерирует ключ и шлёт прогресс/завершение в renderer через `IpcMessage.HandleDownloadItem`, модель `DownloadItem`. - `desktop/src/main/start.ts`, `plugins/desktop-downloads/src/types.ts`.
- **Показать загрузку в папке / открыть файл.** В строке завершённой загрузки (попап у иконки в статус-баре) две кнопки `IconButton` по наведению: `RevealDownloadItem` -> `shell.showItemInFolder`, `OpenDownloadItem` -> `shell.openPath`. Renderer называет загрузку только по `key`; main держит `Map<key, savePath>`, которую наполняет `done` со статусом `completed`, и возвращает статус (`ok`/`missing`/`failed`/`cancelled`/`unknown`) - путь из renderer не принимается. Открыть одним кликом можно только безопасные типы (`isSafeToOpen`), остальное main подтверждает нативным диалогом; ошибка рисуется в самой строке (`FileMissing`/`OpenFailed`). OpenDocument (`odt`/`ods`/`odp`) требует подтверждения из-за поддержки макросов. На Linux без `DBUS_SESSION_BUS_ADDRESS` вместо выделения открывается папка; ошибка открытия возвращает `failed`. macOS-сборка включает карантин скачанных файлов через `build.mac.extendInfo.LSFileQuarantineEnabled` в `desktop-package/package.json`. Ошибка IPC отображается в строке, повторные действия блокируются до завершения текущего. Мост регистрирует `desktop/src/ui/index.ts` (`setDownloadItemActions`). - `desktop/src/main/revealDownload.ts`, `desktop/src/main/downloadFileTypes.ts`, `plugins/desktop-downloads-resources/src/components/FileDownloadStatusPopup.svelte`; детали - `docs/memory/desktop-reveal-download.md`.
- **Пакетная загрузка в папку.** `downloadFiles` (presentation) в десктопе зовёт обработчик из `setDownloadFilesHandler` (`desktop/src/ui/index.ts`) -> `IpcMessage.DownloadToFolder`. Main (`downloadToFolder`) один раз спрашивает папку, каждому файлу подбирает свободное имя (занятое на диске или ещё докачиваемое, без учёта регистра, получает суффикс « (1)»; недопустимое для Windows исправляется, длинное обрезается), запоминает путь по адресу и сам запускает `downloadURL`. В `will-download` `applyBatchSavePath` ставит `setSavePath` по цепочке адресов, иначе Electron спросил бы про каждый файл. Путь незапущенной загрузки забывается через минуту. - `desktop/src/main/batchDownload.ts`; детали - `docs/memory/desktop-batch-download.md`.
- **Скриншаринг и бейдж непрочитанных.** `SetBadge` на иконке/доке, `GetScreenSources`/`GetScreenAccess` (desktopCapturer). - `desktop/src/main/start.ts`.
- **Автообновление (electron-updater) с диалогом на русском.** Канал через `resolveUpdateFeed` (`updateChannel.ts`), диалог "Обновить и перезапустить" - `desktop/src/main/start.ts`. Полная цепочка до дист-сервера и разобранные баги multi-range/ дефолтного канала - `docs/memory/desktop-update-system.md`.
- **macOS-подпись и нотаризация.** Инструкция для self-hosted сборки. - `docs/macos_signing.md`.

### Отключение фич (DISABLED_FEATURES)

- **Глобальное отключение через env фронта.** Список ключей (auto-translate, github, mailboxes, export, integration, backup, invites, documents, calendar, inventory, survey, lead, products, telegram, recruit, training, testManagement, process, cards, hide-ru-banned-channels) - полный перечень и семантика в `docs/disableFeatures.md`.
- **Скрытие категорий настроек по `feature`.** `SettingsCategory.feature` + `isDisabled()` в `Settings.svelte`. - `plugins/setting/src/index.ts`.
- **Переопределение на уровне воркспейса.** Админ может точечно вернуть отключённую глобально фичу конкретному воркспейсу (`disabledFeaturesOverride`), правится в admin-панели (`WorkspaceDetails.svelte`), учитывается в `connect.ts`. - `server/account/src/types.ts`, `plugins/admin-resources/src/components/WorkspaceDetails.svelte`.

- **Язык интерфейса: русский и английский.** Список в `SettingsPopup.svelte` задаётся полем `languages` конфигурации брендинга (`dev/prod/public/branding.json`, URL задаётся `BRANDING_URL`; desktop также использует branding.json фронта). Для адреса приложения указывается строка кодов через запятую, например `"languages": "en,ru"`: после перезагрузки приложения в меню видны только перечисленные языки. Веб и desktop передают список через `configureInterfaceLanguages` (`packages/theme/src/language.ts`) в metadata `Languages` до инициализации темы. Файлы остальных переводов сохранены; для включения существующей локали достаточно добавить её код в брендинг. Пустой список или список без известных локалей использует `ru,en`. `getCurrentLanguage` сохраняет разрешённый выбор; недоступный заменяет на английский, а если английский выключен — на первый разрешённый язык, с записью результата в localStorage. `defaultLanguage` задаёт язык для пустого хранилища. Языки ответов ИИ не ограничены этим списком.

## Пользовательская документация

| Фича | ru | en | Статус | Сверено | Расхождение |
| --- | --- | --- | --- | --- | --- |
| Язык интерфейса: русский и английский | - | - | plan | - | |
| Виджеты сайдбара (Fixed/Flexible/Configurable) | getting-started/learn-the-basics, communication/sending-messages | getting-started/learn-the-basics, communication/sending-messages | stale | 0.8.60 | явное открытие вкладки показывает сайдбар в полном экране; страница показывает только значки Планировщика/Офиса (Fixed) и закреплённые чаты (Flexible) в правой панели, без названий типов; кнопка добавления виджета (`AddWidgetsPopup`) на проде недостижима (нет ни одного Configurable-виджета), описывать её не нужно |
| Три состояния вкладки виджета | - | - | plan | - | отложено |
| Вкладки воркбенча на аккаунт | getting-started/learn-the-basics | getting-started/learn-the-basics | partial | 0.8.60 | закрепление и закрытие вкладок страница не описывает |
| Повторный клик по активному приложению | - | - | plan | - | |
| Видимость приложений и меню выбора воркспейса | advanced-settings/main-menu | - | stale | 0.8.60 | при смене воркспейса закрывается панель объекта предыдущего воркспейса, включая задачи кастомного типа; переключатели бокового меню приведены к маленькому размеру UI-кита |
| "Client statistics" (ServerManager) | - | - | plan | - | отложено |
| Что нового | - | - | plan | - | |
| Расширенный Help & Support | advanced-settings/main-menu | - | stale | 0.8.60 | При наличии заметки для текущей версии в меню появляется пункт «Что нового» |
| Intabia-акцентные темы | - | - | plan | - | отложено |
| Категории настроек аккаунта и воркспейса | getting-started/workspace-setup, people-contacts/managing-account | getting-started/workspace-setup | stale | 0.8.60 | частично выключено на проде: integrations, mailboxes, export - категории Settings > Integrations и Settings > Mailboxes скрыты целиком, Settings > Export скрыта (CSV-экспорт из тулбара и экспорт в другой workspace доступны отдельно); в настройках приглашений MiniToggle заменён маленьким переключателем UI-кита; ru workspace-setup:85 называет выключенные модули «Бета-версия», в коде «Ознакомительная версия» (ConfigBeta) - страница не правлена, вне зоны этой сверки; переключатели настроек приведены к маленькому размеру UI-кита |
| Интеграции | - | - | off | - | выключено на проде: integrations (категория Settings > Integrations скрыта целиком; API-ключи и вебхуки - отдельная категория без `feature`, не затронута, расхождений с кодом не найдено) |
| Раздел по умолчанию | - | - | plan | - | отложено |
| Управление типами спейсов и ролями | advanced-settings/space-types, advanced-settings/roles | advanced-settings/space-types, advanced-settings/roles | stale | 0.8.60 | длинное название класса в свойствах типа сокращается многоточием с подсказкой; название типа проекта ограничено 32 символами при создании и переименовании; поле названия в заголовке занимает доступную ширину; переключатели настроек приведены к маленькому размеру UI-кита |
| Открытие созданного типа | advanced-settings/space-types | advanced-settings/space-types | partial | 0.8.60 | страница не говорит явно, что после создания типа пространства происходит автоматический переход в созданный тип - это только подразумевается |
| Редактор классов (Classes) | advanced-settings/classes-enums | advanced-settings/classes-enums | stale | 0.8.60 | переключатели настроек приведены к маленькому размеру UI-кита |
| Перечисления (Enum) | advanced-settings/classes-enums | advanced-settings/classes-enums | ok | 0.8.60 | |
| Удаление кастомного атрибута | advanced-settings/classes-enums | advanced-settings/classes-enums | partial | 0.8.60 | не описан запрос подтверждения (MessageBox) с указанием затронутых workflow/экранов при удалении атрибута, используемого в правилах перехода |
| Самостоятельное удаление воркспейса/аккаунта | getting-started/workspace-setup, people-contacts/managing-account | getting-started/workspace-setup | partial | 0.8.60 | не описаны OTP-подтверждение по коду, grace/readonly-периоды после удаления и guard на единственного владельца - страницы упоминают только сам факт удаления |
| Настройки пароля | - | - | plan | - | |
| OTP-подтверждение чувствительных операций | - | - | plan | - | отложено |
| Server-пакет `server-setting` | - | - | internal | - | |
| Базовый тип `Preference`/`SpacePreference` | - | - | internal | - | |
| Desktop-уведомления | communication/notifications | communication/notifications | stale | 0.8.60 | переключатели настроек приведены к маленькому размеру UI-кита |
| Тема и акцентный цвет | - | - | plan | - | отложено |
| Экспорт в файл (Drive) | - | - | off | - | выключено на проде: export |
| Быстрый CSV-экспорт текущей выборки | - | - | plan | - | отложено |
| Экспорт документов в другой воркспейс | - | - | plan | - | отложено |
| Периодический бэкап с арендой | - | - | internal | - | |
| Контроль ревизии индекса | - | - | internal | - | |
| Чистка бэкапов удалённых воркспейсов | - | - | internal | - | |
| UI снапшотов бэкапа | getting-started/self-host | getting-started/self-host | partial | 0.8.60 | ru и en одинаково упоминают только вскользь, в контексте миграции на self-host (десктоп-приложение, пункт `Резервное копирование`/`Backup`) - список файлов снапшота, размеры и скачивание конкретного файла не описаны ни на одном языке |
| Восстановление account-домена | - | - | internal | - | |
| Одноэкземплярный запуск + отдельный DEV_INSTANCE | - | - | internal | - | |
| Персистентная сессия с патчем cookie SameSite | - | - | internal | - | |
| Трей, автозапуск, сохранение геометрии окна | - | - | plan | - | отложено |
| Пайплайн загрузок | - | - | internal | - | |
| Панель загрузок в десктопе (иконка в статус-баре, «Показать в папке»/«Открыть файл») | - | - | plan | - | в браузере панели нет; в desktop это попап текущей сессии, история загрузок между перезапусками не сохраняется |
| Скриншаринг и бейдж непрочитанных | - | - | plan | - | отложено |
| Автообновление (electron-updater) с диалогом на русском | - | - | plan | - | отложено |
| macOS-подпись и нотаризация | - | - | internal | - | |
| Глобальное отключение через env фронта | - | - | internal | - | |
| Скрытие категорий настроек по `feature` | - | - | internal | - | |
| Переопределение на уровне воркспейса | - | - | internal | - | |

## Куда смотреть, если нужно...

- Добавить приложение в левую панель -> `createDoc(workbench.class.Application, ...)` по образцу существующих в моделях приложений; навигация - `ApplicationNavModel` рядом.
- Добавить новый виджет сайдбара -> `plugins/workbench/src/model.ts` (`TWidget`), компонент - зарегистрировать в модели соответствующего плагина, тип Fixed/Flexible/Configurable выбрать по `WidgetType` (`plugins/workbench/src/types.ts`).
- Добавить категорию настроек -> `builder.createDoc(setting.class.SettingsCategory or WorkspaceSettingCategory, ...)` в `plugins/setting/src/model.ts`, компонент в `setting-resources`.
- Добавить новую интеграцию -> `IntegrationType` с компонентами create/reconnect/configure - `plugins/setting/src/model.ts`, UI - `plugins/setting-resources/src/components/integrations/`.
- Изменить правило удаления воркспейса/аккаунта -> UI в `General.svelte`/`Profile.svelte`, политика/письма - server/account, см. `docs/memory/deferred-deletion.md`.
- Изменить логику бэкапа/аренды -> `server/backup/src/service.ts` (`BackupWorker.doBackup`), запись индекса - `server/backup/src/backup.ts` (`writeBackupInfo`).
- Добавить поле трансформации при экспорте в другой воркспейс -> `TransformConfig`/ `RelationDefinition` (`plugins/export/src/types.ts`), обработка - `services/export/pod-export/src/transformer.ts`.
- Поменять поведение автообновления desktop -> `desktop/src/main/updater.ts`, `desktop/src/main/updateChannel.ts`, дист-сервер - `desktop-package/src/distServer.ts`.
- Добавить ключ в DISABLED_FEATURES -> обновить `docs/disableFeatures.md` и фильтр там, где фича реально проверяется (`isDisabled()`/ручные проверки по имени фичи).

## Настройки и конфигурация

- `DISABLED_FEATURES` (front) - глобальный список отключённых фич, см. `docs/disableFeatures.md`.
- `disabledFeaturesOverride` (per-workspace, admin-панель) - точечное включение фичи для воркспейса.
- `BACKUP_URL` (front/desktop, metadata `setting.metadata.BackupUrl`) - адрес `backup-api-pod` для UI снапшотов.
- `ExportUrl` (metadata `exportPlugin.metadata.ExportUrl`) - адрес `pod-export`.
- `DeletedRetentionDays` (`BackupConfig`, backup-под) - сколько дней хранить архив удалённого воркспейса; 0 и меньше выключает чистку.
- `DESKTOP_UPDATES_CHANNEL`/`DESKTOP_UPDATES_CHANNELS` - канал автообновления desktop (дефолт `latest`).

## Тесты

- Unit: `packages/theme/src/language-storage.test.ts` — публичные `getCurrentLanguage`/`setDefaultLanguage`, миграция сохранённого языка в localStorage и сохранение выбора пользователя.

- Unit: `server/backup/src/__tests__/` (`backup-index-guard`, `backup-lease`, `storage-cleanup`, `stream-errors`); `services/export/pod-export/src/__tests__/` (`workspace-exporter`, `data-mapper`, `attachment-exporter`); `desktop/src/__test__/main/` и `.../ui/` (`updateChannel`, `settings`, `trayUtils`, `config`, ...); `desktop-package/src/__test__/` (`distServer`, `verifyManifests`).
- api-tests: `api-tests/backup/src/__tests__/` (`backup-incremental`, `backup-retention`, `backup-service`); `api-tests/api/src/__tests__/identity-deletion.test.ts`, `deletion-emails.test.ts`.
- Sanity (Playwright): `tests/sanity/tests/settings.spec.ts`, `tests/sanity/tests/workbench.spec.ts`, `tests/sanity/tests/workspace/workspace-settings.spec.ts`, `tests/sanity/tests/workspace/class-settings-navigation.spec.ts`; page-объекты - `tests/sanity/tests/model/settings-page.ts`, `tests/sanity/tests/model/workspace/workspace-settings-page.ts`.

## Связанные документы

- [../architecture.md](../architecture.md) - как плагин/модель/server-plugin/pipeline связаны на уровне платформы.
- [../disableFeatures.md](../disableFeatures.md) - полный список ключей `DISABLED_FEATURES`.
- [../connection_reconnect.md](../connection_reconnect.md) - жизненный цикл клиентского WebSocket-соединения (использует `connect()` из workbench-resources).
- [../macos_signing.md](../macos_signing.md) - подпись и нотаризация desktop-сборки для macOS.
- [../memory/desktop-update-system.md](../memory/desktop-update-system.md) - цепочка автообновления Electron-приложения и разобранные баги.
- [../memory/desktop-reveal-download.md](../memory/desktop-reveal-download.md) - «показать в папке»/«открыть файл» для скачанного: проверка пути, Linux/DBus.
- [../memory/sidebar-widget-tabs.md](../memory/sidebar-widget-tabs.md) - модель состояний вкладок сайдбар-виджетов.
- [../memory/backup_index_revision_guard.md](../memory/backup_index_revision_guard.md) - аренда бэкапа и защита индекса от конкурентной записи.
- [../memory/deferred-deletion.md](../memory/deferred-deletion.md) - отложенное удаление воркспейсов/аккаунтов, grace/readonly-периоды.
