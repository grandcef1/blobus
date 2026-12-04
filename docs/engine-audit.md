# Аудит движка урока

## Ответы на 16 пунктов аудита

### 1. Валидатор входа (Zod strict), блокирующий произвольный JSON клиента

- `ChatRequestSchema`, `QuizAnswerRequestSchema` — `server/chat/contract.ts`.
- `SessionRowSchema`, `PlacementRowSchema`, `ProfileRowSchema`, `LessonRowSchema`, `LessonSessionSchema`, `MessageRowSchema` — `server/routes/chat.ts:117-184`.
- `z.strictObject` отбрасывает лишние ключи. Клиент не передаёт `userId`, `level`, `plan`, `tutorId`.

### 2. Кто решает, что следующий ход — коррекция, а не следующий шаг плана

- Сервер: `applyTurn` (`server/chat/lessonState.ts:896`) считает метрики, `turnDirectives` (`server/chat/lessonState.ts:674`) выбирает директивы.
- `nextRule` (`server/chat/lessonState.ts:794`) определяет ошибку по `hasError` / `quizCorrect` / `isNewSentence`.
- `nextStage` (`server/chat/lessonState.ts:872`) выбирает этап на основе метрик, а не ответа модели.

### 3. Гарантия, что целевые слова не утекают в DTO

- `LessonPlanDto` (`server/chat/lessonPlan.ts:387-429`) не содержит `targetWords`.
- `toWordViews` (`server/chat/lessonState.ts:1268`) отдаёт `word/meaning/status`, но только после ввода слова (статус `introduced`+). Скрытые слова (`hidden`) в DTO не уходят.
- Целевые слова в `lessons.plan` jsonb; клиент не читает эту колонку напрямую.

### 4. Максимум ходов и кто его обрезает

- `MAX_LESSON_TURNS = 18` — жёсткий потолок (`server/chat/lessonState.ts:111`).
- `turnsLeftFor` (`server/chat/lessonState.ts:553`) возвращает `min(targetTurns - turnIndex, messagesRemaining)`.
- Обрезает сервер, не модель.

### 5. Есть ли у `lessonState.ts` побочные эффекты (сеть, диск, random)

- Нет. Модуль чистый: без `fetch`, `fs`, `Math.random`, `Date.now`. Все функции детерминированы.

### 6. Где хранятся `targetWords` и можно ли их прочитать из запроса клиента

- В `lessons.plan` jsonb (`server/chat/lessonPlan.ts:37`, поле `targetWords`).
- Клиент получает только `LessonPlanDto` и карточки, но не `targetWords`.

### 7. Кто выбирает сид сцены

- `seedIndex` (`server/chat/lessonState.ts:404`) + `pickSeed` (`server/chat/lessonCatalog.ts`).
- Сцена выбирается детерминированно по индексу урока (`level + mode + lessonIndex`).

### 8. Максимальная длина ответа модели и кто её отрезает

- `WORD_LIMITS` по `PacingMode` (`server/chat/lessonState.ts:139-146`).
- Промпт передаёт лимиты (`server/chat/prompt.ts`), но жёсткая серверная обрезка текста модели по символам отсутствует. Запись в БД ограничена `MESSAGE_MAX_CHARS = 4000` (`server/routes/chat.ts:190`).

### 9. В каком порядке приоритеты тональности (praise / correction / moderation)

- Модерация имеет приоритет: `redirectTurn || pauseTurn` обрабатывается раньше основного хода (`server/routes/chat.ts:1749-1812`).
- Затем коррекция (`hasError === true`) — карточка правки.
- Затем нормальный ход; похвала (`praise`) выводится клиентом при `quizCorrect === true && !hasError`.

### 10. Как сервер решает, что ученик «ответил правильно» на викторину

- `verifyQuizAnswer` (`server/chat/lessonState.ts:1257`): нормализует ответ (`normalizeSentence`) и сравнивает с `quiz.answer` или `quiz.answerId`.
- Вердикт не доверяется клиенту.

### 11. Что произойдёт, если модель вернула битый JSON

- `safeStreamPrefix` (`server/chat/contract.ts:369`) и `extractCardsFromText` (`server/chat/contract.ts:323`) вырезают JSON карточек из текста.
- `resolveCards` + fallback: `fallbackQuiz` / `fallbackWordCard` (`server/chat/lessonState.ts:991,1047`) собирают карточки сервером.
- Квота возвращается через `releaseMessage` (`server/routes/chat.ts:275`), сообщения не сохраняются.

### 12. Какие данные уходят в историю (prompt) и остаются внутри хода

- `selectHistory` (`server/chat/prompt.ts:224`) берёт последние `HISTORY_LIMIT = 20` сообщений `{role, content}`.
- Карточки, corrections и trace в prompt не попадают.

### 13. Кто отвечает за rate-limit — `chat.ts` или внешний слой

- `createRateLimiter` (`server/rate-limit.ts`) — per-IP memory window.
- В `chat.ts`: 6 сообщений в минуту (`CHAT_MAX`, `CHAT_WINDOW_MS`, `server/routes/chat.ts:186-189`).
- Также дневная квота через `reserve_message` из entitlements.

### 14. Какой fallback, если OpenRouter не отвечает

- `createOpenRouterClient` (`server/ai/openrouter.ts`) принимает `primary` и `fallback` модели.
- `MAX_OPEN_ATTEMPTS = 3` (`server/chat/turnMachine.ts:16`) на открытую задачу.
- При сбое потока — событие `error` SSE с возвратом квоты.

### 15. Какие поля из плана (`lessonPlan`) попадают в `state` (`lessonState`) при приветствии

- `buildLessonState` (`server/chat/lessonState.ts:413`):
    - `targetWords` → `words` (статус `hidden`).
    - `rule` → `state.rule` (нулевые метрики).
    - `weakPatterns` → `state.weak_patterns`.
- `goal` и `activities` напрямую в `state` не копируются.

### 16. Как сервер отличает «ответ на викторину» от «ответ на открытый вопрос»

- `PendingTask.kind`: `"quiz"` vs `"open"` (`server/chat/lessonState.ts:82-89`).
- `QuizAnswerRequestSchema` отдельная схема (`server/chat/contract.ts`), но конечная проверка — по `taskBefore.kind === "quiz"` (`server/routes/chat.ts:2268`).

---

## Топ-10 дефектов по ущербу для обучения

| #   | Дефект                                                           | Где                                                                              | Ущерб                                                                                                       | Severity        |
| --- | ---------------------------------------------------------------- | -------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | --------------- |
| 1   | Нет жёсткой серверной обрезки ответа модели по длине             | `server/routes/chat.ts` (отсутствует)                                            | Модель может выдать полотно >4000 символов; клиент получит перегрузку и потеряет фокус.                     | Medium          |
| 2   | `targetWords` видны в `state.words` при статусе `introduced`     | `server/chat/lessonState.ts:1268`                                                | После первой карточки слово раскрывается (by design), но в промежутке между hidden и introduced утечки нет. | Low (by design) |
| 3   | Нет верхней границы на `messagesRemaining` от клиента            | `server/routes/chat.ts` (strict-схема отсекает, но `reserve_message` возвращает) | Невозможно подделать: квота считает БД.                                                                     | Negligible      |
| 4   | `fallbackQuiz` может вернуть `null`, если банк пуст              | `server/chat/lessonState.ts:1047`                                                | Ход без викторины при обязательной проверке — снижение геймплея.                                            | Low             |
| 5   | Rate-limit в памяти: инстансы Vercel не делят счётчики           | `server/rate-limit.ts`                                                           | Прод-окружение требует общего `RateLimitStore`; текущий `createMemoryRateLimitStore` не масштабируется.     | Medium          |
| 6   | `classifyText` не ловит транслитерацию оскорблений               | `server/chat/moderation.ts`                                                      | Пользователь может обойти лексикон транслитом.                                                              | Low             |
| 7   | Нет ограничения на частоту смены задания (`changeTask`)          | `server/routes/chat.ts`                                                          | Ученик может спамить сменой задания, увеличивая расход токенов.                                             | Low             |
| 8   | `quizCorrect` не проверяет регистр/пунктуацию строго             | `server/chat/lessonState.ts:1257`                                                | Нормализация слишком мягкая: «went.» и «went» оба верны. Acceptable.                                        | Negligible      |
| 9   | `turnDirectives` не учитывает бюджет токенов при выборе `pacing` | `server/chat/lessonState.ts:674`                                                 | Исчерпанный бюджет закрывает урок, но pacing может быть `NORMAL` на последнем ходе.                         | Low             |
| 10  | История читает payload как `z.unknown()`                         | `server/routes/chat.ts:161`                                                      | Чужой payload не ломает работу, но может замусорить `lastQuiz`.                                             | Negligible      |
