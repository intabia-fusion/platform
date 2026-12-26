# Платформенные утилиты (emoji, tags, templates, achievement, survey, rating, questions, inventory, products, print)

> Сверено с кодом: коммит 39ae47eb6f, 2026-09-23.

Набор небольших независимых модулей платформы: кастомные эмодзи, цветные метки (tags), шаблоны сообщений с подстановками, значки достижений, опросы, рейтинг документов и пользователей, банк вопросов для тестов, товарный каталог (inventory) и QMS-продукты с версионированием.

## Где код

| Пакет | Путь | Роль |
| --- | --- | --- |
| plugins/emoji | `plugins/emoji/src`, `plugins/emoji/src/model.ts` | id плагина, ресурсы пикера, модель `CustomEmoji`, настройка воркспейса |
| plugins/emoji-resources | `plugins/emoji-resources/src` | UI: пикер, категории, skin tone |
| plugins/emoji | `plugins/emoji/src` | иконки/переводы |
| plugins/tags | `plugins/tags/src/model.ts` | `TagElement`, `TagReference`, `TagCategory`, фильтры |
| server-plugins/tags-resources | `server-plugins/tags-resources/src/migration.ts` | миграция пространства меток |
| plugins/tags | `plugins/tags/src` | id плагина, аналитика |
| plugins/tags-resources | `plugins/tags-resources/src` | UI меток (30+ компонентов) |
| plugins/tags | `plugins/tags/src` | иконки/переводы |
| plugins/tags | `plugins/tags/src/server.ts` | описание триггера `onTagReference` |
| server-plugins/tags-resources | `server-plugins/tags-resources/src` | реализация триггера и каскадного удаления |
| plugins/templates | `plugins/templates/src/model.ts` | модель и действия Copy/Move/EditGroup |
| server-plugins/templates-resources | `server-plugins/templates-resources/src/migration.ts` | миграция пространства шаблонов |
| plugins/templates | `plugins/templates/src` | `MessageTemplate`, `TemplateField`, `TemplateDataProvider` |
| plugins/templates-resources | `plugins/templates-resources/src` | UI шаблонов, `fillTemplate` |
| plugins/templates | `plugins/templates/src` | иконки/переводы |
| `@hcengineering/templates/server` | `plugins/templates/src/server.ts` | `ServerTemplateField` (мixin-описание) |
| `@hcengineering/templates/server-model` | `plugins/templates/src/server-model.ts` | wiring `TServerTemplateField` в билдер модели |
| plugins/achievement | `plugins/achievement/src`, `plugins/achievement/src/model.ts`, `plugins/achievement/src/assets.ts`, `plugins/achievement/src/lang.ts`, `plugins/achievement/lang/*.json` | модель регистрации `PersonAchievementsPresenter`, значки и переводы |
| plugins/achievement-resources | `plugins/achievement-resources/src` | презентер в профиле |
| @hcengineering/survey/model | `plugins/survey/src/model.ts` | миграция и дефолтный спейс |
| plugins/survey | `plugins/survey/src` | модель Survey и Poll, приложение Surveys, id плагина, типы |
| plugins/survey-resources | `plugins/survey-resources/src` | UI опросов/голосований |
| plugins/survey | `plugins/survey/src` | иконки/переводы |
| plugins/rating/src/model.ts | `plugins/rating/src/model.ts` | миграция рейтинга |
| plugins/rating | `plugins/rating/src` | `DocRating`, `DocReaction`, `ReactionKind` |
| plugins/rating-resources | `plugins/rating-resources/src` | UI рейтинга |
| plugins/rating | `plugins/rating/src` | иконки/переводы |
| server-plugins/rating-resources | `server-plugins/rating-resources/src` | `RatingMiddleware` - запрет прямых правок |
| services/rating | `services/rating/src` (пакет `@hcengineering/pod-rating`) | отдельный под, пересчитывает рейтинг из очереди транзакций |
| plugins/questions | `plugins/questions/src/model.ts` | `Question`, типы вопросов, `QuestionMixin` |
| plugins/questions | `plugins/questions/src` | id плагина, типы |
| plugins/questions-resources | `plugins/questions-resources/src` | утилиты оценки ответов, UI |
| plugins/questions | `plugins/questions/src` | иконки/переводы |
| server-plugins/inventory-resources | `server-plugins/inventory-resources/src/migration.ts` | миграция каталога |
| plugins/inventory | `plugins/inventory/src` | модели каталога и действие `CreateSubcategory` |
| plugins/inventory-resources | `plugins/inventory-resources/src` | UI: `Categories.svelte`, `HierarchyView.svelte` |
| plugins/inventory | `plugins/inventory/src` | иконки/переводы |
| plugins/inventory | `plugins/inventory/src/server.ts` | описание `ProductUrlPresenter` |
| server-plugins/inventory-resources | `server-plugins/inventory-resources/src` | реализация presenter'а ссылки на продукт |
| server-plugins/inventory-resources | `plugins/inventory/src/server-model.ts` | регистрация presenter'а в activity |
| @hcengineering/products/model | `plugins/products/src/model.ts` | роли QARA/Manager/Qualified User, действие `DeleteProductVersion` |
| plugins/products | `plugins/products/src` | `Product`, `ProductVersion` (поверх controlled-documents) |
| plugins/products-resources | `plugins/products-resources/src` | UI версий продукта, change control |
| plugins/products | `plugins/products/src` | иконки/переводы |
| `@hcengineering/products/server-model` | `plugins/products/src/server-model.ts` | `SearchPresenter` для глобального поиска (основной текст - `fullDescription`) |
| plugins/print | `plugins/print/src/model.ts` | действие "Print to PDF", DOCX-превью |
| plugins/print | `plugins/print/src` | id плагина, `printToPDF`/`convertToHTML` (HTTP-клиент к поду) |
| plugins/print-resources | `plugins/print-resources/src` | UI печати, публичная ссылка + подпись PDF |
| plugins/print | `plugins/print/src` | иконки/переводы |
| services/print | `services/print/pod-print/src` (пакет `@hcengineering/pod-print`) | отдельный под: рендер страницы в PDF/картинку, конвертация DOCX |

Важно: `inventory.Product` (товар каталога) и `products.Product` (версионируемый QMS-продукт) - два разных, не связанных класса с одинаковым именем в разных плагинах.

## Модель данных

| Класс/интерфейс | Смысл | Файл |
| --- | --- | --- |
| `CustomEmoji` | кастомный эмодзи организации, `shortcode` + `image: Ref<Blob>` | `plugins/emoji/src/model.ts` |
| `TagElement` | метка: `title`/`targetClass`/`color`/`category` | `plugins/tags/src/model.ts` |
| `TagReference` | привязка метки к документу, поле `weight` | `plugins/tags/src/model.ts` |
| `TagCategory` | категория меток (icon/label/tags/default) | `plugins/tags/src/model.ts` |
| `MessageTemplate` | шаблон сообщения `title` + `message: Markup` | `plugins/templates/src/index.ts` |
| `TemplateField` / `ServerTemplateField` | вычисляемое поле `${...}`, серверная реализация | `plugins/templates/src/index.ts`, `plugins/templates/src/server.ts` |
| `TSurvey` | опрос: `name` (fulltext), `prompt`, `questions?` | `plugins/survey/src/model.ts` |
| `TPoll` | голосование, attached к `TSurvey`, `isCompleted` | `plugins/survey/src/model.ts` |
| `DocRating` | агрегированный рейтинг документа | `plugins/rating/src/index.ts` |
| `DocReaction` / `ReactionKind` | реакция (Emoji=0/Star=1/RateValue=3, 0..10); в активити не попадает (`activity.mixin.IgnoreActivity`) | `plugins/rating/src/model.ts`, `plugins/rating/src/index.ts` |
| `PersonRating` | персональная статистика (months, starsEarned, rageOperations) | `plugins/rating/src/model.ts` |
| `Question<QuestionData>` | вопрос: `rank`, `title`, `owner: Ref<Employee>`, `releasedOn/By` | `plugins/questions/src/model.ts` |
| `TSingleChoiceQuestion`/`TMultipleChoiceQuestion`/`TOrderingQuestion` | три готовых типа вопросов | `plugins/questions/src/model.ts` |
| `QuestionMixin` | расширяемый миксин кастомного типа вопроса | `plugins/questions/src/model.ts` |
| `Category`/`Product`/`Variant` (inventory) | иерархия каталога, `Variant.sku` | `plugins/inventory/src/model.ts` |
| `Product` (products) | внешний спейс controlled-documents, `fullDescription`/`attachments` | `plugins/products/src/types.ts` |
| `ProductVersion` | `major/minor/patch`, `codename`, `state`, `parent`, `changeControl?: Ref<Document>` | `plugins/products/src/types.ts` |

Веса знания у `TagReference.weight`: `InitialKnowledge = 0\|1\|2`, `MeaningfullKnowledge = 3\|4\|5`, `ExpertKnowledge = 6\|7\|8` - `plugins/tags/src/index.ts`.

`Product`/`ProductVersion` наследуют `ExternalSpace`/`Project`/`Document` из `@hcengineering/controlled-documents` (`plugins/products/src/types.ts`) - модуль products - специализация QMS-подсистемы controlled-documents, описана отдельно (см. "Связанные документы").

## Как работает

1. **Метка на документе (tags).** Клиент создает `TagReference` через `TagsEditor`/`TagsAttributeEditor` (`plugins/tags-resources/src/components/TagsAttributeEditor.svelte`) -> сервер матчит триггер по `TxCreateDoc`/`TxRemoveDoc` класса `TagReference` (`plugins/tags/src/server-model.ts`) -> вызывается `OnTagReference` (`server-plugins/tags-resources/src/index.ts`) -> при удалении `TagElement` триггерится каскадное удаление через `ObjectDDParticipant`/`TagElementRemove` (`server-plugins/tags-resources/src/index.ts`).
2. **Подстановка в шаблон сообщения.** UI открывает `TemplatePopup.svelte`, `TemplateDataProvider.fillTemplate` (`plugins/templates-resources/src/utils.ts`) ищет `${...}` по `templateFieldRegexp` (`plugins/templates/src/index.ts`) и подставляет значения полей, включая серверные `ServerTemplateField` (`plugins/templates/src/server.ts`).
3. **Пересчет рейтинга.** Прямая правка `DocRating`/`PersonRating` с клиента блокируется `RatingMiddleware.validateReactionUpdate` (`server-plugins/rating-resources/src/middleware.ts`, запрет дублей, значение вне 0..10). Фактический пересчет делает отдельный под `pod-rating`: `WorkspaceManager.startRatingCalculator` (`services/rating/src/manager.ts`) поднимает `RatingCalculator` (`services/rating/src/calculator.ts`), читающий очередь транзакций Kafka (`getPlatformQueue`, `services/rating/src/index.ts`) и пишущий агрегаты напрямую в Postgres.
4. **Печать документа в PDF.** Клиент вызывает `printToPDF(link, token)` (`plugins/print/src/utils.ts`) -> HTTP GET `/print` на под `pod-print` -> `createServer` проверяет токен через account-client и allowlist хоста (`services/print/pod-print/src/server.ts`) -> `print()` открывает страницу в headless Chrome (puppeteer) и рендерит PDF/скриншот (`services/print/pod-print/src/print.ts`) -> результат кладется в storage воркспейса.
5. **Конвертация DOCX для превью.** `GET /convert/:file` на `pod-print` читает файл из storage, конвертирует через `mammoth.convertToHtml` (`services/print/pod-print/src/convert.ts`) и кэширует HTML по `file@etag` (`services/print/pod-print/src/server.ts`); клиент показывает результат в `DOCXViewer.svelte`.
6. **Прохождение теста (вопросы + training).** Модуль `questions` не имеет собственного UI-приложения - вопросы/ответы/оценка используются модулем `plugins/training/src/model.ts`, `plugins/training-resources` (`plugins/training-resources/src/components/TrainingPanelQuestions.svelte`); проходной балл считает `calculateAnswersToPass` (`plugins/questions-resources/src/utils/calculateAnswersToPass.ts`), оценку одного ответа - `assessAnswer` (`plugins/questions-resources/src/utils/assessAnswer.ts`).

## Фичи

### Emoji
- **Кастомные эмодзи организации.** Домен `emoji`, `shortcode` + `image: Ref<Blob>`. - `CustomEmoji`, `plugins/emoji/src/model.ts`.
- **Пикер с категориями и поиском.** Категории SmileysAndPeople/AnimalsAndNature/FrequentlyUsed и т.д. - `EmojiPopup.svelte`, `plugins/emoji-resources/src/components/EmojiPopup.svelte`.
- **Тональность кожи.** Выбор skin tone для эмодзи-людей. - `SkinTonePopup.svelte`/`SkinToneTooltip.svelte`, `GetEmojiByShortCode`, `plugins/emoji/src/plugin.ts`.
- **Разбор текста с эмодзи.** Ресурс возвращает узлы и флаг "только эмодзи". - `ParseTextWithEmojis`, `plugins/emoji/src/plugin.ts`, тип в `plugins/emoji/src/types.ts`.
- **Эмодзи в настройках воркспейса.** Таблица кастомных эмодзи в настройках. - `SettingsEmojiTable.svelte`, `plugins/emoji/src/model.ts`.
- **Бордер выбранной кнопки эмодзи.** Fallback `transparent` для `--button-primary-BorderColor`. - `EmojiButton.svelte`, коммит `8c472b4b88`.

### Tags
- **Цветные метки с привязкой к классу.** - `TagElement`, `plugins/tags/src/model.ts`.
- **Привязка к документу с весом знания.** 3 уровня (0-2/3-5/6-8). - `TagReference`, `plugins/tags/src/model.ts`.
- **Категории меток.** - `TagCategory`, `plugins/tags/src/model.ts`.
- **Фильтры по меткам.** "Есть метка"/"Нет метки". - `FilterTagsIn`/`FilterTagsNin`, `plugins/tags/src/index.ts`.
- **Серверная синхронизация при создании/удалении ссылки на метку.** - `OnTagReference`, `server-plugins/tags-resources/src/index.ts`.
- **Каскадное удаление ссылок при удалении метки.** - `TagElementRemove`, `server-plugins/tags-resources/src/index.ts`.
- **Аналитика создания/удаления меток.** - `TagsEvents.TagCreated`/`TagRemoved`, `plugins/tags/src/analytics.ts`.
- **(FUSIO-812) Ограничение длины названия/описания.** `MAX_TITLE_LENGTH=64`, `MAX_DESCRIPTION_LENGTH=256` с автообрезкой. - `plugins/tags-resources/src/components/CreateTagElement.svelte`, коммит `e70cf67d79`.
- **(FUSIO-675/813/777) UI и презентация меток.** Правки `LabelsPresenter`/`TagReferencePresenter`/`TagsAttributeEditor`/`TagsPopup`/`CreateTagElement`/`EditTagElement`/`TagsView`. - коммиты `5a351aad48`, `d39b11abec`, `83de7bce80`.

### Templates
- **Шаблоны сообщений с плейсхолдерами.** `title` + `message: Markup` в спейсе `TemplateCategory`. - `MessageTemplate`, `plugins/templates/src/index.ts`.
- **Вычисляемые поля `${...}`.** Regex + провайдер подстановки, включая серверные поля. - `templateFieldRegexp`, `TemplateDataProvider.fillTemplate`, `plugins/templates/src/index.ts`, `plugins/templates-resources/src/utils.ts`.
- **Копирование/перемещение/групповое редактирование.** - `Copy.svelte`/`Move.svelte`/`EditGroup.svelte`, `plugins/templates-resources/src/components/`.
- **Публичный спейс "Public templates" по умолчанию.** Миграция создает `private:false, autoJoin:true`. - `server-plugins/templates-resources/src/migration.ts`.

### Achievement
- **Значки достижений.** Earliest Adopter / Epic / Legendary. - `plugins/achievement/src/index.ts`.
- **Показ в профиле.** ComponentPointExtension. - `PersonAchievementsPresenter`, `plugins/achievement/src/model.ts`.
- Серверной части нет.

### Survey
- **Документ-опрос.** `name` (fulltext), `prompt`, `questions?: Question[]`. - `TSurvey`, `plugins/survey/src/model.ts`.
- **Голосование (Poll).** Attached-документ к опросу, `isCompleted`; таблица опросов (`survey.viewlet.TablePoll`, скрывает `name`/`survey`/`questions`) и действие "Удалить опрос" (`survey.action.DeletePoll`, доступно на любом количестве выбранных). - `TPoll`, `plugins/survey/src/model.ts`; `plugins/survey/src/model.ts`.
- **Приложение "Surveys" с дефолтным спейсом.** Единственный спецраздел навигатора - `SpecialView` над `survey.class.Survey` (label `survey.string.Surveys`, в ru "Анкеты"). - `plugins/survey/src/model.ts`, `createDefaultSpace(..., {name:'Surveys'})`, `server-plugins/survey-resources/src/migration.ts`.
- Серверной части нет.

### Rating
- **Рейтинг документа.** rating/updates/messages/stars/reactions. - `DocRating`, `plugins/rating/src/index.ts`.
- **Реакции трех типов.** Emoji(0)/Star(1)/RateValue(3, 0..10). - `ReactionKind`, `plugins/rating/src/index.ts`.
- **Персональный рейтинг со статистикой.** months, starsEarned, rageOperations. - `PersonRating`, `plugins/rating/src/model.ts`.
- **Серверная защита от прямых правок и дублей.** - `RatingMiddleware`, `server-plugins/rating-resources/src/middleware.ts`.
- **Сводка реакций в заголовке.** `RatingEditor` в шапке документа - одна кнопка: звезда (жёлтая, если моя, «подпрыгивает», когда её ставят), число звёзд и до трёх самых частых эмодзи; пока открыт попап, кнопка нажата. По клику `ReactionsPopup` - панель быстрых реакций: круглая кнопка звезды без подписи (Star / Unstar в подсказке, при наведении поворот и искры), затем до шести эмодзи (уже поставленные на документе, потом частые из `getFrequentlyEmojis`, потом набор по умолчанию) со счётчиками и «+» к полному `EmojiPopup`; после выбора панель закрывается. Для узкой панели - действия Star и «Добавить реакцию» в режиме `header`. Логика - `plugins/rating-resources/src/reactions.ts`. - `RatingEditor`, `ReactionsPopup`, `StarMark`, `plugins/rating/src/model.ts`, `plugins/rating/src/actions.ts`.
- **Отдельный под-калькулятор рейтинга.** Слушает Kafka-очередь транзакций воркспейса, пишет агрегаты в Postgres. - `@hcengineering/pod-rating`, `services/rating/src/manager.ts`, `services/rating/src/calculator.ts`.

### Questions
- **Вопрос/оценка/ответ с рангом и владельцем.** - `Question`/`Assessment`/`Answer`, `plugins/questions/src/model.ts`.
- **Три готовых типа вопросов.** Single/Multiple choice, Ordering (+ данные/оценка/ответ для каждого). - `plugins/questions/src/model.ts`.
- **Расширяемый миксин кастомного типа.** presenter/editor/answerClassRef. - `QuestionMixin`, `plugins/questions/src/model.ts`.
- **Типы Rank/Percentage.** - `TTypeRank`/`TTypePercentage`, `plugins/questions/src/model.ts`.
- **Оценка ответа и расчет проходного балла.** - `assessAnswer`, `calculateAnswersToPass`, `plugins/questions-resources/src/utils/assessAnswer.ts`, `.../calculateAnswersToPass.ts`.
- **Потребитель - модуль training.** UI вопросов/тестов встроен в `plugins/training/src/model.ts`/`plugins/training-resources`, отдельного приложения у questions нет.

### Inventory / Products
- **Иерархия каталога Категория -> Продукт -> Вариант.** `Variant.sku`. - `plugins/inventory/src/model.ts`; UI `Categories.svelte`/`HierarchyView.svelte`.
- **Создание подкатегории.** - `action.CreateSubcategory`, `plugins/inventory/src/model.ts`.
- **Ссылка на продукт в activity-фиде.** - `ProductUrlPresenter`, `server-plugins/inventory-resources/src/index.ts`.
- **QMS-продукт как внешний спейс controlled-documents.** `fullDescription`, `attachments`. - `Product`, `plugins/products/src/types.ts`.
- **Версии с семантическим версионированием.** major/minor/patch/codename/state(Active\|Released)/parent. - `ProductVersion`, `plugins/products/src/types.ts`.
- **Связка версии с change control документом.** - `changeControl?: Ref<Document>`, `ChangeControlInlineEditor.svelte`, `plugins/products-resources/src/components/product-version/ChangeControlInlineEditor.svelte`.
- **Роли продукта.** QARA / Manager / Qualified User, права controlled-documents. - `plugins/products/src/model-roles.ts`.
- **Удаление версии продукта.** - `action.DeleteProductVersion` + `CanDeleteProductVersion`, `plugins/products/src/index.ts`.
- **Поиск продукта в глобальном поиске.** SearchPresenter по name/icon/color; `contentField: 'fullDescription'` - основной текст в индексе (`fulltextSummary`), остальное в `fulltextExtra`. - `plugins/products/src/server-model.ts`.

### Print
- **Печать документа в PDF.** Перед одиночной и массовой печатью `ensurePublicLink` использует существующую ссылку или создаёт новую и ждёт её URL. Файлы новой ссылки регистрируются при создании; сбой регистрации останавливает печать. Рендер в headless Chrome проверяет загрузку файловых изображений платформы; ошибка внешнего изображения не останавливает печать. - `printToPDF`, `plugins/print/src/utils.ts`; `print()`, `services/print/pod-print/src/print.ts` (puppeteer).
- **Массовая печать.** - `PrintBulkToPDF.svelte`, `plugins/print-resources/src/components/PrintBulkToPDF.svelte`.
- **Подпись PDF после генерации.** Использует сервис `sign` (см. `docs/memory/qms-tests-integration.md`). - `plugins/print-resources/src/printUtils.ts` (импорт `signPDF` из `@hcengineering/sign`).
- **Просмотр DOCX превью через конвертацию в HTML.** - `convertToHTML`, `plugins/print/src/utils.ts`; `convertToHtml` (mammoth), `services/print/pod-print/src/convert.ts`; `DOCXViewer.svelte`.
- **Действие "Print to PDF" на любом документе.** - `plugins/print/src/model.ts`, видимость через `CanPrint`.

## Пользовательская документация

| Фича | ru | en | Статус | Сверено | Расхождение |
| --- | --- | --- | --- | --- | --- |
| Кастомные эмодзи организации | - | - | plan | - | |
| Пикер с категориями и поиском | - | - | plan | - | |
| Тональность кожи | - | - | plan | - | |
| Разбор текста с эмодзи | - | - | internal | - | |
| Эмодзи в настройках воркспейса | - | - | plan | - | |
| Бордер выбранной кнопки эмодзи | - | - | internal | - | |
| Цветные метки с привязкой к классу | task-tracking/labels | task-tracking/labels | partial | 0.8.60 | страница только про метки Трекера; привязка к классу/категории (`TagCategory`/`targetClass`) не упоминается - описаны лишь название, описание и цвет метки |
| Привязка к документу с весом знания | - | - | plan | - | |
| Категории меток | - | - | plan | - | |
| Фильтры по меткам | task-tracking/labels | task-tracking/labels | partial | 0.8.60 | описан только включающий фильтр (выбрать метки); противоположный режим «не равен»/«is not» (`FilterTagsNin`, `view.string.FilterIsNot`) не упомянут |
| Серверная синхронизация при создании/удалении ссылки на метку | - | - | internal | - | |
| Каскадное удаление ссылок при удалении метки | - | - | internal | - | |
| Аналитика создания/удаления меток | - | - | internal | - | |
| (FUSIO-812) Ограничение длины названия/описания | - | - | plan | - | |
| (FUSIO-675/813/777) UI и презентация меток | task-tracking/labels | task-tracking/labels | ok | 0.8.60 | |
| Шаблоны сообщений с плейсхолдерами | advanced-settings/text-templates | advanced-settings/text-templates | ok | 0.8.60 | |
| Вычисляемые поля `${...}` | advanced-settings/text-templates | advanced-settings/text-templates | ok | 0.8.60 | |
| Копирование/перемещение/групповое редактирование | - | - | plan | - | |
| Публичный спейс "Public templates" по умолчанию | advanced-settings/text-templates | advanced-settings/text-templates | ok | 0.8.60 | |
| Значки достижений | - | - | off | - | не документируем |
| Показ в профиле | - | - | off | - | не документируем |
| Документ-опрос | additional-modules/surveys | additional-modules/surveys | off | - | выключено на проде: survey |
| Голосование (Poll) | additional-modules/surveys | additional-modules/surveys | off | - | выключено на проде: survey |
| Приложение "Surveys" с дефолтным спейсом | additional-modules/surveys | additional-modules/surveys | off | - | выключено на проде: survey |
| Рейтинг документа | - | - | off | - | не документируем |
| Реакции трех типов | - | - | off | - | не документируем |
| Персональный рейтинг со статистикой | - | - | off | - | не документируем |
| Серверная защита от прямых правок и дублей | - | - | internal | - | |
| Сводка реакций в заголовке | - | - | off | - | не документируем |
| Отдельный под-калькулятор рейтинга | - | - | internal | - | |
| Вопрос/оценка/ответ с рангом и владельцем | additional-modules/trainings | additional-modules/trainings | off | - | выключено на проде: training |
| Три готовых типа вопросов | additional-modules/trainings | additional-modules/trainings | off | - | выключено на проде: training |
| Расширяемый миксин кастомного типа | - | - | internal | - | |
| Типы Rank/Percentage | - | - | off | - | не документируем |
| Оценка ответа и расчет проходного балла | - | - | internal | - | |
| Потребитель - модуль training | additional-modules/trainings | additional-modules/trainings | off | - | выключено на проде: training |
| Иерархия каталога Категория -> Продукт -> Вариант | - | - | off | - | не документируем |
| Создание подкатегории | - | - | off | - | не документируем |
| Ссылка на продукт в activity-фиде | - | - | off | - | не документируем |
| QMS-продукт как внешний спейс controlled-documents | controlled-documents/products | controlled-documents/products | off | - | выключено на проде: products |
| Версии с семантическим версионированием | controlled-documents/products | controlled-documents/products | off | - | выключено на проде: products |
| Связка версии с change control документом | controlled-documents/products | controlled-documents/products | off | - | выключено на проде: products |
| Роли продукта | - | advanced-settings/roles | off | - | выключено на проде: products |
| Удаление версии продукта | - | - | off | - | не документируем |
| Поиск продукта в глобальном поиске | - | - | off | - | не документируем |
| Печать документа в PDF | knowledge-management/documents | knowledge-management/documents | stale | 0.8.60 | печать ждёт регистрацию файлов и завершается ошибкой при недоступном изображении платформы |
| Массовая печать | - | - | off | - | не документируем |
| Подпись PDF после генерации | - | - | off | - | не документируем |
| Просмотр DOCX превью через конвертацию в HTML | - | - | off | - | не документируем |
| Действие "Print to PDF" на любом документе | knowledge-management/documents | knowledge-management/documents | ok | 0.8.60 | |

## Куда смотреть, если нужно...

- Добавить категорию/иконку эмодзи -> `plugins/emoji/src/plugin.ts`, `plugins/emoji-resources/src/components/EmojiPopup.svelte`.
- Изменить диапазоны веса знания метки -> `plugins/tags/src/index.ts` (`InitialKnowledge`/`MeaningfullKnowledge`/`ExpertKnowledge`).
- Поменять лимит длины названия/описания метки -> `plugins/tags-resources/src/components/CreateTagElement.svelte`.
- Добавить каскадную реакцию на удаление TagElement -> `server-plugins/tags-resources/src/index.ts` (`TagElementRemove`).
- Добавить новое вычисляемое поле шаблона -> `plugins/templates/src/index.ts` (`TemplateField`) + `plugins/templates/src/server.ts` для серверных.
- Изменить правила серверной защиты рейтинга (диапазон значений, антидубли) -> `server-plugins/rating-resources/src/middleware.ts` (`RatingMiddleware`).
- Поменять логику пересчета/агрегации рейтинга -> `services/rating/src/calculator.ts` (`RatingCalculator`).
- Добавить новый тип вопроса (кроме Single/Multiple/Ordering) -> `plugins/questions/src/model.ts` (`QuestionMixin`) и типы вопроса в модели.
- Изменить формулу проходного балла теста -> `plugins/questions-resources/src/utils/calculateAnswersToPass.ts`.
- Добавить поле/уровень в иерархию каталога inventory -> `plugins/inventory/src/model.ts`, UI `plugins/inventory-resources/src/components/HierarchyView.svelte`.
- Изменить права ролей продукта (QARA/Manager/Qualified User) -> `plugins/products/src/model-roles.ts`.
- Поменять формат/margin PDF или таймауты рендера -> `services/print/pod-print/src/print.ts`.
- Изменить allowlist хостов или порт пода печати -> `services/print/pod-print/src/config.ts` (`ALLOWED_HOSTNAMES`, `PORT`, дефолт 4005).

## Настройки и конфигурация

- `pod-print`: `PORT` (по умолчанию 4005), `SECRET`, `ACCOUNTS_URL`, `ALLOWED_HOSTNAMES` (whitelist доменов для `/print`), `PUPPETEER_ARGS` - `services/print/pod-print/src/config.ts`.
- `print.metadata.PrintURL` - адрес пода печати, читается клиентом через `getMetadata` - `plugins/print/src/utils.ts`.
- `pod-rating`: `DB_URL`, `ACCOUNTS_URL`, `SERVER_SECRET`, `MODEL_JSON` - `services/rating/src/index.ts`.

## Тесты

- Юнит-тест конвертации/печати: `plugins/print-resources/src/printUtils.test.ts`.
- Юнит-тест калькулятора рейтинга: `services/rating/src/__tests__/raiting.spec.ts`.
- Sanity (Playwright), печать документа в PDF: `tests/sanity/tests/documents/documents-print-preview.spec.ts`.
- Sanity QMS (products/controlled-documents), в т.ч. связка с training-продуктом: `qms-tests/sanity/tests/documents/REQ-10.spec.ts`.
- Выделенных sanity-тестов на emoji/tags/templates/achievement/survey/rating/questions/inventory нет - эти модули косвенно затрагиваются в `tests/sanity/tests/chat/*`, `tests/sanity/tests/workspace/workspace-settings.spec.ts`.

## Связанные документы

- [Controlled Documents (QMS) - обзор](../controlDocumentsOverview.md) - базовый модуль, на котором построен `products`.
- [QMS sanity tests integration](../memory/qms-tests-integration.md) - интеграция qms-тестов, включая сервис `sign`, используемый print-подсистемой для подписи PDF.
