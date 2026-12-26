# Трекер

> Сверено с кодом: коммит 39ae47eb6f, 2026-09-23.

Проекты (`Project`) объединяют задачи (`Issue`), компоненты (`Component`) и вехи (`Milestone`). `task` задаёт типы задач и статусы, `workflow` проверяет переходы, `view` строит представления, `tags` связывает метки с задачами.


## Подробные карты

| Документ | Содержание |
| --- | --- |
| [Задачи, время и представления](tracker-issues.md) | Issue, подзадачи, связи, шаблоны, отчёты времени, списки, канбан, поиск, фильтры и метки |
| [Доски задач](tracker-boards.md) | Board, колонки, дорожки, карточки, настройки, доступ, навигация и создание |
| [Проекты, типы задач и workflow](tracker-projects-workflow.md) | Создание и настройки проектов, компоненты, вехи, TaskType, статусы, правила переходов и импорт |

## Общая архитектура

- `Issue` наследует `Task`; `Project` определяет пространство задач и значения по умолчанию.
- Модели регистрируют классы, представления и действия; resources-пакеты реализуют UI, серверные пакеты проверяют транзакции и пересчитывают данные.
- `WorkflowMiddleware` проверяет переходы статуса; `BoardMiddleware` после него проверяет запись досок.
- `OnIssueUpdate` обновляет учёт времени, `reduceChildInfoTree` агрегирует дерево подзадач.
- Назначение исполнителя или Active/ToDo у Issue создаёт `ToDo`; `WorkSlot` зеркалится в `TimeSpendReport`. Закрытие `ToDo` не меняет статус Issue.

## Где код

| Пакет | Путь | Роль |
| --- | --- | --- |
| @hcengineering/tracker/model | `plugins/tracker/src/model.ts` | Модель Issue/Project/Component/Milestone/IssueTemplate/TimeSpendReport, миграции, actions, viewlets, permissions |
| tracker | `plugins/tracker/src`, `plugins/tracker/src/assets.ts`, `plugins/tracker/src/lang.ts`, `plugins/tracker/lang/*.json` | Типы/enum'ы, shared-хелпер `CreateIssue`, `duration.ts`, `splitReportedTime`/`reduceChildInfoTree`; ресурсы и переводы |
| tracker-resources | `plugins/tracker-resources/src` | UI: список/канбан задач, диалоги создания/редактирования, time tracking |
| `@hcengineering/tracker/server` | `plugins/tracker/src/server.ts` | ID серверных ресурсов (презентеры, link-провайдеры), модель в `plugins/tracker/src/server-model.ts` |
| server-tracker-resources | `server-plugins/tracker-resources/src` | Триггеры `OnIssueUpdate`/`OnComponentRemove`/`OnProjectRemove`, `BoardMiddleware` (`middleware.ts`), миграции (`migration.ts`) |
| @hcengineering/task/model | `plugins/task/src/model.ts` | Базовый `Task`, `TaskType`, `TaskTypeDescriptor`, категории статусов |
| task | `plugins/task/src`, `plugins/task/src/assets.ts`, `plugins/task/src/lang.ts`, `plugins/task/lang/*.json` | Типы + `transfer/` (экспорт/импорт TaskType); ресурсы и переводы |
| task-resources | `plugins/task-resources/src` | UI: `StatusSelector`, диаграмма иерархии типов |
| `@hcengineering/task/server` | `plugins/task/src/server.ts`, `plugins/task/src/server-model.ts` | ID и декларации серверной модели |
| server-task-resources | `server-plugins/task-resources/src` | Триггеры `OnStateUpdate`/`OnTaskTypeUpdate`/`OnTaskTypeRemove`, `TaskMiddleware` (`middleware.ts`) и миграции |
| @hcengineering/view/model | `plugins/view/src/model.ts` | Viewlet-дескрипторы (Table/List/MasterDetail/Tree/Document/RelationshipTable), миксины Groupping/Aggregation/SortFuncs |
| view | `plugins/view/src` | Типы viewlet/filter-механики |
| view-resources | `plugins/view-resources/src` | UI-реализация списков/фильтров/сохранённых представлений |
| view | `plugins/view/src/server.ts`, `plugins/view/src/server-model.ts` | ID сервера и модель `ServerLinkIdProvider` |
| server-view-resources | `server-plugins/view-resources/src` | Триггер `OnCustomAttributeRemove` и миграции представлений |
| workflow | `plugins/workflow/src/model.ts`, `plugins/workflow/src`, `plugins/workflow/src/assets.ts`, `plugins/workflow/src/lang.ts`, `plugins/workflow/lang/*.json` | `Workflow`/`WorkflowTransition`/`ProjectWorkflow`, 36 функций-трансформов, `schema/` (правила перехода), `transfer/` (экспорт/импорт конфигурации), `utils.ts`; ресурсы и переводы |
| workflow-resources | `plugins/workflow-resources/src` | UI редактора workflow, триггеры удаления (`WorkflowTrigger.ts`) |
| workflow | `plugins/workflow/src/server.ts` | идентификаторы серверных ресурсов |
| server-workflow-resources | `server-plugins/workflow-resources/src` | серверная модель, middleware и каскадное удаление (Workflow/TaskType/Status/Screen/Attribute) |
| tags, tags-resources | `plugins/tags*` | Модель, типы и UI меток |
| server-tags-resources | `server-plugins/tags-resources` | Триггеры на удаление меток и ссылок |
| model-card, card, card-resources | `plugins/card/src/model.ts`, `plugins/card*` | Отдельная generic-модель "карточек" (`Card`/`MasterTag`/`Tag`) - трекер её не импортирует; основной текст карточки в поиске - `content` (`contentField`, `plugins/card/src/server-model.ts`) |

## Связанные документы

- [../architecture.md](../architecture.md) - слои плагина и путь запроса.
- [planner-calendar.md](planner-calendar.md) - планировщик и календарь.
- [cards.md](cards.md) - отдельная generic-модель Card, которую трекер не импортирует.
