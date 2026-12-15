// ARCHITECT: правки — только значимые фрагменты: сервер сам режет кластеры изменений, отбрасывает незначимое
// (пробелы, пунктуация, регистр, строчная i) и выдуманное (слова, которых нет в тексте ученика, кроме служебных
// и словоформ). Модель недоверенная: её «как было» обязано встречаться в сообщении, иначе правка отброшена.
// Модуль чистый: без БД, без модели, без времени — поэтому проверяется юнит-тестами.
import type { CorrectionReason, LessonErrorType } from "./lessonState.ts";

/** Не больше трёх правок на сообщение: карточка не превращается в список. */
export const MAX_CORRECTIONS = 3;

/** Язык объяснений правки: тот же набор, что у profiles.locale и explanationLocale. */
export type RuleLocale = "ru" | "en" | "es";

/**
 * Правило по виду ошибки, когда модель не дала подсказку: короткая детерминированная строка без примеров.
 * Клиент показывает её в карточке правки, поэтому текст фиксирован сервером (§16.8).
 */
export const RULE_TEXTS: Record<LessonErrorType, Record<RuleLocale, string>> = {
    tense: {
        ru: "Согласуй время: вспомогательный глагол и форма должны совпадать.",
        en: "Match the tense: the auxiliary verb and the main form must agree.",
        es: "Concuerda el tiempo: el auxiliar y la forma principal deben coincidir.",
    },
    form: {
        ru: "Проверь форму слова в этом месте предложения.",
        en: "Check the word form in this part of the sentence.",
        es: "Revisa la forma de la palabra en esta parte de la oración.",
    },
    order: {
        ru: "Поставь слова в правильном порядке.",
        en: "Put the words in the right order.",
        es: "Pon las palabras en el orden correcto.",
    },
    lexis: {
        ru: "Выбери слово, которое подходит по смыслу.",
        en: "Choose the word that fits the meaning.",
        es: "Elige la palabra que encaje con el sentido.",
    },
};

/** Правка-фрагмент: что было, как верно, правило и смещения в исходном сообщении ученика. */
export interface CorrectionFragment {
    readonly before: string;
    readonly after: string;
    readonly rule: string;
    readonly errorType: LessonErrorType;
    /** Смещения «как было» в сообщении ученика: 0 <= start < end <= длины сообщения. */
    readonly start: number;
    readonly end: number;
}

/** Вход: правка модели («как было» — fragment, исправленное предложение — examples[0]) и текст ученика. */
export interface ModelCorrection {
    readonly fragment: string;
    readonly rule: string;
    readonly examples: readonly string[];
    readonly errorType: LessonErrorType;
}

// ARCHITECT: выдумкой считается только добавленное слово, которого нет в тексте ученика. Служебные слова
// закрытым списком разрешены: модель их дописывает, когда правит время, артикль или предлог.
const SERVICE_WORDS = new Set([
    "am",
    "is",
    "are",
    "was",
    "were",
    "be",
    "being",
    "been",
    "do",
    "does",
    "did",
    "done",
    "have",
    "has",
    "had",
    "will",
    "would",
    "can",
    "could",
    "should",
    "must",
    "may",
    "might",
    "get",
    "got",
    "gotten",
    "to",
    "a",
    "an",
    "the",
    "at",
    "in",
    "on",
    "for",
    "with",
    "and",
    "of",
    "not",
]);

/** Слово с позицией в исходной строке: смещения считаются по сообщению, а не по нормализованному тексту. */
interface Token {
    readonly text: string;
    readonly at: number;
}

/** Слова текста с позициями: пунктуация и пробелы токенами не считаются. */
function tokenize(text: string): Token[] {
    const tokens: Token[] = [];
    // ARCHITECT: типографский апостроф (’) — тот же разделитель слова, что и прямой ('): иначе «don’t» резалось
    // бы на два токена и давало ложную правку против «don't» (§ ТЗ-30).
    const pattern = /[A-Za-z0-9'’]+/g;
    let match = pattern.exec(text);

    while (match !== null) {
        tokens.push({ text: match[0], at: match.index });
        match = pattern.exec(text);
    }

    return tokens;
}

/** Сравнение токенов без регистра и апострофов: строчная i и dont/don't (в том числе с ’) правкой не считаются. */
function same(left: string, right: string): boolean {
    return left.toLowerCase().replace(/['’]/g, "") === right.toLowerCase().replace(/['’]/g, "");
}

/** Значимость кластера: регистр, апострофы и пунктуация при том же составе слов не показываются. */
function isTrivial(before: readonly string[], after: readonly string[]): boolean {
    if (before.length !== after.length) return false;

    return before.every((word, index) => same(word, after[index] ?? ""));
}

/** Выравнивание по LCS: пары индексов совпавших токенов — по ним кластеры изменений и режутся. */
function lcsPairs(
    before: readonly string[],
    after: readonly string[]
): (readonly [number, number])[] {
    const rows = before.length;
    const cols = after.length;
    const table: number[][] = Array.from({ length: rows + 1 }, () =>
        new Array<number>(cols + 1).fill(0)
    );

    for (let i = rows - 1; i >= 0; i -= 1)
        for (let j = cols - 1; j >= 0; j -= 1) {
            const row = table[i] ?? [];
            const next = table[i + 1] ?? [];

            row[j] = same(before[i] ?? "", after[j] ?? "")
                ? (next[j + 1] ?? 0) + 1
                : Math.max(next[j] ?? 0, row[j + 1] ?? 0);
        }

    const pairs: (readonly [number, number])[] = [];
    let i = 0;
    let j = 0;

    while (i < rows && j < cols) {
        if (same(before[i] ?? "", after[j] ?? "")) {
            pairs.push([i, j]);
            i += 1;
            j += 1;
            continue;
        }

        if ((table[i + 1]?.[j] ?? 0) >= (table[i]?.[j + 1] ?? 0)) i += 1;
        else j += 1;
    }

    return pairs;
}

/** Кластер изменений: диапазоны токенов в «как было» и в «как верно», границы включительно. */
interface Cluster {
    readonly beforeFrom: number;
    readonly beforeTo: number;
    readonly afterFrom: number;
    readonly afterTo: number;
}

/** Кластеры — промежутки между совпавшими токенами; хвост и голова тоже считаются кластерами. */
function clustersOf(
    before: readonly string[],
    after: readonly string[],
    pairs: readonly (readonly [number, number])[]
): Cluster[] {
    const clusters: Cluster[] = [];
    const ends: readonly (readonly [number, number])[] = [
        ...pairs,
        [before.length, after.length] as const,
    ];
    let beforeAt = 0;
    let afterAt = 0;

    for (const [beforeIndex, afterIndex] of ends) {
        if (beforeIndex > beforeAt || afterIndex > afterAt)
            clusters.push({
                beforeFrom: beforeAt,
                beforeTo: beforeIndex - 1,
                afterFrom: afterAt,
                afterTo: afterIndex - 1,
            });

        beforeAt = beforeIndex + 1;
        afterAt = afterIndex + 1;
    }

    return clusters;
}

/** Слово допустимо: оно есть в тексте ученика, служебное или словоформа слова из кластера (морфология). */
function isAllowedAddition(
    word: string,
    sourceWords: ReadonlySet<string>,
    clusterBefore: readonly string[]
): boolean {
    const lower = word.toLowerCase();

    if (sourceWords.has(lower)) return true;
    if (SERVICE_WORDS.has(lower)) return true;

    // ARCHITECT: словоформа слова кластера тоже допустима: added начинается со стема кластерного слова
    // (окончание отсечено), поэтому правка времени или числа не считается выдумкой (§ ТЗ-22).
    return clusterBefore.some((item) => {
        const base = item.toLowerCase();
        const stem = base.slice(0, Math.max(3, base.length - 2));

        if (stem.length >= 3 && lower.startsWith(stem)) return true;

        return base.length >= 4 && lower.startsWith(base.slice(0, 4));
    });
}

/** Приоритет правки при лимите: грамматика, форма и порядок выше лексики — лексика отсекается первой. */
function priorityOf(errorType: LessonErrorType): number {
    return errorType === "lexis" ? 1 : 0;
}

/**
 * Правки-фрагменты по ответу модели: «как было» обязано встречаться в сообщении (иначе галлюцинация и отказ),
 * кластеры режутся LCS-выравниванием, незначимые и выдуманные отбрасываются, фрагмент берётся с одним словом
 * контекста. Результат отсортирован по позиции и ограничен MAX_CORRECTIONS.
 */
export function fragmentCorrections(
    corrections: readonly ModelCorrection[],
    message: string
): CorrectionFragment[] {
    const sourceTokens = tokenize(message);
    const sourceWords = new Set(sourceTokens.map((token) => token.text.toLowerCase()));
    const found: CorrectionFragment[] = [];

    for (const correction of corrections) {
        // ARCHITECT: «как было» модели обязано быть подстрокой сообщения (регистр не важен): иначе правка
        // выдумана, и показывать её нельзя — подчёркивать в реплике нечего (§ канон ТЗ-9).
        const at = message.toLowerCase().indexOf(correction.fragment.trim().toLowerCase());

        if (at < 0 || correction.fragment.trim() === "") continue;

        const beforeTokens = tokenize(correction.fragment);
        const afterTokens = tokenize(correction.examples[0] ?? "");

        if (beforeTokens.length === 0 || afterTokens.length === 0) continue;

        const beforeWords = beforeTokens.map((token) => token.text);
        const afterWords = afterTokens.map((token) => token.text);

        for (const cluster of mergeReorderClusters(
            beforeWords,
            afterWords,
            clustersOf(beforeWords, afterWords, lcsPairs(beforeWords, afterWords))
        )) {
            const clusterBefore = beforeWords.slice(cluster.beforeFrom, cluster.beforeTo + 1);
            const clusterAfter = afterWords.slice(cluster.afterFrom, cluster.afterTo + 1);

            // Незначимое (регистр и пунктуация) отбрасывается целиком: карточки у него нет.
            if (isTrivial(clusterBefore, clusterAfter)) continue;

            // ARCHITECT: выдумка — только ДОБАВЛЕННЫЕ слова: замену (go -> went) проверять на «нет в тексте»
            // нельзя, иначе половина грамматических правок пропадала бы (§ канон ТЗ-9).
            const added = clusterAfter.slice(clusterBefore.length);

            if (!added.every((word) => isAllowedAddition(word, sourceWords, clusterBefore)))
                continue;

            // Кластер плюс не больше одного неизменённого слова контекста с каждой стороны.
            const from = Math.max(0, cluster.beforeFrom - 1);
            const to = Math.min(beforeTokens.length - 1, cluster.beforeTo + 1);
            const startToken = beforeTokens[from];
            const endToken = beforeTokens[to];

            if (startToken === undefined || endToken === undefined) continue;

            // ARCHITECT: «как было» берётся срезом сообщения, а не склейкой токенов: тогда фрагмент остаётся
            // его подстрокой, и подчёркивание сходится с текстом ученика символьно (§ канон ТЗ-9).
            const start = at + startToken.at;
            const end = at + endToken.at + endToken.text.length;
            const before = message.slice(start, end);
            const after = afterWords
                .slice(Math.max(0, cluster.afterFrom - 1), cluster.afterTo + 2)
                .join(" ");

            if (start < 0 || end > message.length || start >= end || before === after) continue;

            found.push({
                before,
                after,
                rule: correction.rule,
                errorType: correction.errorType,
                start,
                end,
            });
        }
    }

    return found
        .sort(
            (left, right) =>
                priorityOf(left.errorType) - priorityOf(right.errorType) || left.start - right.start
        )
        .slice(0, MAX_CORRECTIONS);
}

/** Сливает кластеры, между которыми остался не более одного неизменённого токена: одна правка на фразу. */
function mergeClusters(clusters: readonly Cluster[]): Cluster[] {
    const merged: Cluster[] = [];

    for (const cluster of clusters) {
        const previous = merged[merged.length - 1];

        if (
            previous !== undefined &&
            cluster.beforeFrom - previous.beforeTo <= 2 &&
            cluster.afterFrom - previous.afterTo <= 2
        ) {
            merged[merged.length - 1] = {
                beforeFrom: previous.beforeFrom,
                beforeTo: Math.max(previous.beforeTo, cluster.beforeTo),
                afterFrom: previous.afterFrom,
                afterTo: Math.max(previous.afterTo, cluster.afterTo),
            };
            continue;
        }

        merged.push(cluster);
    }

    return merged;
}

/** Сколько неизменённых токенов допускается между кластерами перестановки: дальше это уже разные правки. */
const REORDER_GAP_TOKENS = 2;

/**
 * Перестановка слов: соседние кластеры, разделённые не более чем двумя токенами и дающие одинаковый состав
 * слов, сливаются в один кластер — иначе дифф режет перестановку на странные удаление и вставку.
 */
function mergeReorderClusters(
    before: readonly string[],
    after: readonly string[],
    clusters: readonly Cluster[]
): Cluster[] {
    const merged: Cluster[] = [];

    for (const cluster of clusters) {
        const previous = merged[merged.length - 1];

        if (
            previous !== undefined &&
            cluster.beforeFrom - previous.beforeTo - 1 <= REORDER_GAP_TOKENS &&
            cluster.afterFrom - previous.afterTo - 1 <= REORDER_GAP_TOKENS
        ) {
            const combinedBefore = before.slice(previous.beforeFrom, cluster.beforeTo + 1);
            const combinedAfter = after.slice(previous.afterFrom, cluster.afterTo + 1);

            if (multisetEqual(combinedBefore, combinedAfter)) {
                merged[merged.length - 1] = {
                    beforeFrom: previous.beforeFrom,
                    beforeTo: Math.max(previous.beforeTo, cluster.beforeTo),
                    afterFrom: previous.afterFrom,
                    afterTo: Math.max(previous.afterTo, cluster.afterTo),
                };
                continue;
            }
        }

        merged.push(cluster);
    }

    return merged;
}

/** Одинаковый состав слов до и после: значит, слова лишь переставлены — это порядок, а не форма. */
function multisetEqual(before: readonly string[], after: readonly string[]): boolean {
    if (before.length !== after.length) return false;

    const counts = new Map<string, number>();

    for (const word of before) {
        const key = word.toLowerCase();

        counts.set(key, (counts.get(key) ?? 0) + 1);
    }

    for (const word of after) {
        const key = word.toLowerCase();
        const left = counts.get(key) ?? 0;

        if (left === 0) return false;

        counts.set(key, left - 1);
    }

    return true;
}

// ARCHITECT: вспомогательный глагол в кластере — признак времени: модель может не пометить вид ошибки, а
// викторина по ошибке выбирает тип по нему (server/chat/lessonState.ts errorQuiz).
const AUXILIARIES = new Set(["am", "is", "are", "was", "were", "do", "does", "did"]);

/** Вид ошибки без подсказки модели: порядок, время по вспомогательному глаголу, иначе форма. */
function inferredErrorType(before: readonly string[], after: readonly string[]): LessonErrorType {
    if (multisetEqual(before, after)) return "order";

    if ([...before, ...after].some((word) => AUXILIARIES.has(word.toLowerCase()))) return "tense";

    return "form";
}

/** Подсказка модели, чей fragment пересекается с кластером правки в тексте ученика (регистр не важен). */
function hintFor(
    hints: readonly ModelCorrection[],
    message: string,
    start: number,
    end: number
): ModelCorrection | null {
    const source = message.toLowerCase();

    for (const hint of hints) {
        const fragment = hint.fragment.trim().toLowerCase();

        if (fragment === "") continue;

        const at = source.indexOf(fragment);

        if (at < 0) continue;
        if (at < end && at + fragment.length > start) return hint;
    }

    return null;
}

// ARCHITECT: guard минимальной правки: если модель переписала больше трёх четвертей токенов или нарезала больше
// четырёх кластеров, correctedMessage недоверен — правим по подсказкам, а не по её переписанному предложению.
// Лимит 0.75 оставляет длинным предложениям больше законных замен, иначе разбор ошибки терялся бы (§ ТЗ-10, ТЗ-22).
const MIN_EDIT_CHANGED_LIMIT = 0.75;
const MIN_EDIT_CLUSTER_LIMIT = 4;

/** Мультимножество токенов: по нему видно, что слова заменены, а не переставлены. */
function countWords(words: readonly string[]): Map<string, number> {
    const counts = new Map<string, number>();

    for (const word of words) counts.set(word, (counts.get(word) ?? 0) + 1);

    return counts;
}

/**
 * Допуск минимальной правки: доля заменённых токенов (перестановка не в счёт — слова те же) и число кластеров.
 * Переписанное предложение заменяет половину и больше слов — это уже не правка, а выдумка (§ ТЗ-10).
 */
function isMinimalEdit(
    before: readonly string[],
    after: readonly string[],
    clusters: number
): boolean {
    const beforeCounts = countWords(before);
    const afterCounts = countWords(after);
    let changed = 0;

    for (const [word, count] of beforeCounts)
        changed += Math.max(0, count - (afterCounts.get(word) ?? 0));
    for (const [word, count] of afterCounts)
        changed += Math.max(0, count - (beforeCounts.get(word) ?? 0));

    const fraction = changed / Math.max(1, before.length + after.length);

    return fraction <= MIN_EDIT_CHANGED_LIMIT && clusters <= MIN_EDIT_CLUSTER_LIMIT;
}

/** Итог разбора правок: фрагменты и причина (дифф, подсказки или guard) — её читает trace хода. */
export interface CorrectionResult {
    readonly fragments: CorrectionFragment[];
    readonly reason: CorrectionReason;
}

/**
 * Правки по диффу реплики и исправленного предложения: кластеры изменений режутся LCS-выравниванием,
 * незначимое отбрасывается, близкие кластеры сливаются. Правило и вид ошибки берутся из подсказки модели,
 * если она пересекается с кластером; иначе вид выводится детерминированно, а правило — из RULE_TEXTS.
 * Пустой correctedMessage возвращает прежний алгоритм по подсказкам без смены поведения (§16.8).
 * Правило считает причину (diff/hints/guard) и возвращает её вместе с фрагментами.
 */
export function buildCorrections(
    message: string,
    correctedMessage: string | null,
    hints: readonly ModelCorrection[],
    locale: RuleLocale
): CorrectionResult {
    const corrected = correctedMessage?.trim() ?? "";

    if (corrected === "") {
        const hinted = fragmentCorrections(hints, message);
        if (hinted.length > 0) return { fragments: hinted, reason: "hints" };

        // Narrow fallback for two unambiguous omitted forms. Never infer the truncated “I f” token.
        const fragments: CorrectionFragment[] = [];
        const name = /\b(My name) ([A-Z][a-z]+)([.!?])(?=\s|$)/g;
        const origin = /\b(I) from ([A-Z][a-z]+)([.!?])?(?=\s|$)/g;
        for (const match of message.matchAll(name)) {
            const start = match.index;
            const before = `${match[1]} ${match[2]}`;
            fragments.push({
                before,
                after: `${match[1]} is ${match[2]}`,
                rule: RULE_TEXTS.form[locale],
                errorType: "form",
                start,
                end: start + before.length,
            });
        }
        for (const match of message.matchAll(origin)) {
            const start = match.index;
            const before = `${match[1]} from ${match[2]}${match[3] ?? ""}`;
            fragments.push({
                before,
                after: `${match[1]} am from ${match[2]}`,
                rule: RULE_TEXTS.form[locale],
                errorType: "form",
                start,
                end: start + before.length,
            });
        }
        return {
            fragments: fragments.sort((a, b) => a.start - b.start).slice(0, MAX_CORRECTIONS),
            reason: "hints",
        };
    }

    const beforeTokens = tokenize(message);
    const afterTokens = tokenize(corrected);
    const beforeWords = beforeTokens.map((token) => token.text);
    const afterWords = afterTokens.map((token) => token.text);
    const pairs = lcsPairs(beforeWords, afterWords);
    const clusters = mergeReorderClusters(
        beforeWords,
        afterWords,
        mergeClusters(clustersOf(beforeWords, afterWords, pairs))
    );

    // ARCHITECT: correctedMessage недоверен, если правка не минимальна: работает путь подсказок, причина — guard.
    if (!isMinimalEdit(beforeWords, afterWords, clusters.length))
        return { fragments: fragmentCorrections(hints, message), reason: "guard_minimal" };

    const found: CorrectionFragment[] = [];

    for (const cluster of clusters) {
        const coreBefore = beforeWords.slice(cluster.beforeFrom, cluster.beforeTo + 1);
        const coreAfter = afterWords.slice(cluster.afterFrom, cluster.afterTo + 1);

        // Регистр, пунктуация, пробелы и строчная i не значимы: карточки у них нет.
        if (isTrivial(coreBefore, coreAfter)) continue;

        // Кластер плюс не больше одного неизменённого слова контекста с каждой стороны.
        const from = Math.max(0, cluster.beforeFrom - 1);
        const to = Math.min(beforeTokens.length - 1, cluster.beforeTo + 1);
        const startToken = beforeTokens[from];
        const endToken = beforeTokens[to];

        if (startToken === undefined || endToken === undefined) continue;

        const start = startToken.at;
        const end = endToken.at + endToken.text.length;
        const before = message.slice(start, end);
        const after = afterWords
            .slice(Math.max(0, cluster.afterFrom - 1), cluster.afterTo + 2)
            .join(" ");

        if (start >= end || before.trim() === "" || after.trim() === "") continue;

        const hint = hintFor(hints, message, start, end);
        const errorType = hint?.errorType ?? inferredErrorType(coreBefore, coreAfter);

        found.push({
            before,
            after,
            rule: hint?.rule ?? RULE_TEXTS[errorType][locale],
            errorType,
            start,
            end,
        });
    }

    return {
        fragments: found
            .sort(
                (left, right) =>
                    priorityOf(left.errorType) - priorityOf(right.errorType) ||
                    left.start - right.start
            )
            .slice(0, MAX_CORRECTIONS),
        reason: "diff",
    };
}

/** Фрагмент правки для выбора паттерна: «как было», «как верно» и вид ошибки (fallback). */
export interface PatternInput {
    readonly before: string;
    readonly after: string;
    readonly errorType: LessonErrorType;
}

/** Слова для сравнения: строчные, без пунктуации (апостроф сохраняется — по нему ловится договор). */
function patternWords(text: string): string[] {
    return text.toLowerCase().match(/[a-zа-я0-9']+/g) ?? [];
}

/** Одинаковый состав слов, но другой порядок: это перестановка, а не замена. */
function isReorder(before: readonly string[], after: readonly string[]): boolean {
    if (before.length < 2 || before.length !== after.length) return false;
    if (before.every((word, index) => word === after[index])) return false;

    const counts = new Map<string, number>();

    for (const word of before) counts.set(word, (counts.get(word) ?? 0) + 1);

    for (const word of after) {
        const left = counts.get(word) ?? 0;

        if (left === 0) return false;

        counts.set(word, left - 1);
    }

    return true;
}

/** Длина общего начала двух слов: по ней видно, что правка осталась внутри одного корня. */
function commonPrefixLength(left: string, right: string): number {
    const limit = Math.min(left.length, right.length);
    let index = 0;

    while (index < limit && left[index] === right[index]) index += 1;

    return index;
}

/** Левенштейн для коротких слов: 0-2 замен/вставок внутри корня — это опечатка, а не новая форма. */
function editDistance(left: string, right: string): number {
    const rows = left.length + 1;
    const cols = right.length + 1;
    const table: number[][] = Array.from({ length: rows }, () => new Array<number>(cols).fill(0));

    for (let i = 0; i < rows; i += 1) {
        const row = table[i];

        if (row !== undefined) row[0] = i;
    }

    for (let j = 0; j < cols; j += 1) {
        const row = table[0];

        if (row !== undefined) row[j] = j;
    }

    for (let i = 1; i < rows; i += 1)
        for (let j = 1; j < cols; j += 1) {
            const row = table[i];
            const previous = table[i - 1];

            if (row === undefined || previous === undefined) continue;

            row[j] =
                left[i - 1] === right[j - 1]
                    ? (previous[j - 1] ?? 0)
                    : 1 + Math.min(previous[j] ?? 0, row[j - 1] ?? 0, previous[j - 1] ?? 0);
        }

    return table[rows - 1]?.[cols - 1] ?? 0;
}

/**
 * Опечатка: ровно одна пара слов отличается вставкой, удалением или заменой одной-двух букв внутри общего
 * корня (длина отличается не больше чем на 1), крайние буквы совпадают — иначе это форма или другое слово.
 */
function isSpelling(before: readonly string[], after: readonly string[]): boolean {
    if (before.length === 0 || before.length !== after.length) return false;

    let different = -1;

    for (let index = 0; index < before.length; index += 1) {
        if (before[index] === after[index]) continue;
        if (different >= 0) return false;
        different = index;
    }

    if (different < 0) return false;

    const left = before[different] ?? "";
    const right = after[different] ?? "";

    if (left.length === 0 || right.length === 0) return false;
    if (Math.abs(left.length - right.length) > 1) return false;
    if (left[0] !== right[0] || left[left.length - 1] !== right[right.length - 1]) return false;
    if (commonPrefixLength(left, right) < 2) return false;

    return editDistance(left, right) <= 2;
}

/** Карта неправильных форм: база — то, что модель могла поправить по времени. */
const IRREGULAR_PAST: Record<string, string> = {
    want: "wanted",
    show: "showed",
    play: "played",
    go: "went",
};

/** after — прошедшая форма before: +ed или из карты неправильных. */
function isPastForm(before: string, after: string): boolean {
    return after === `${before}ed` || IRREGULAR_PAST[before] === after;
}

const BE_FORMS = ["am", "is", "are"];
const ARTICLES = ["the", "a", "an"];
const MEAL_NOUNS = ["breakfast", "lunch", "dinner", "supper", "meal"];
const NEGATION_FORMS = new Set([
    "dont",
    "doesnt",
    "didnt",
    "im",
    "ive",
    "id",
    "isnt",
    "arent",
    "wasnt",
    "werent",
    "cant",
    "wont",
    "couldnt",
    "shouldnt",
    "wouldnt",
]);

// ARCHITECT: третье лицо не только «+s»: go→goes, do→does, watch→watches, fix→fixes (после шипящих и s-звуков
// идёт «+es»), study→studies (y после согласной → ies) и have→has. Иначе такие пары уходили в fallback.
/** Форма третьего лица единственного числа: +s, +es, y→ies или have→has. */
function isThirdPersonForm(before: string, after: string): boolean {
    if (after === `${before}s` || after === `${before}es`) return true;
    if (before.endsWith("y") && after === `${before.slice(0, -1)}ies`) return true;

    return before === "have" && after === "has";
}

/** Третье лицо: after = форма третьего лица before или ушла be-форма при базовом глаголе. */
function isThirdPerson(before: readonly string[], after: readonly string[]): boolean {
    if (before.some((word, index) => isThirdPersonForm(word, after[index] ?? ""))) return true;

    return (
        before.some((word) => BE_FORMS.includes(word)) &&
        !after.some((word) => BE_FORMS.includes(word))
    );
}

/** В after появилась форма с апострофом (dont -> don't), которой не было в before. */
function hasNegationApostrophe(before: readonly string[], after: readonly string[]): boolean {
    const beforeWords = new Set(before);

    return after.some((word) => {
        const bare = word.replace(/'/g, "");

        return word.includes("'") && NEGATION_FORMS.has(bare) && !beforeWords.has(word);
    });
}

/** В after появился артикль, которого не было в before. */
function addsArticle(before: readonly string[], after: readonly string[]): boolean {
    const count = (words: readonly string[]): number =>
        words.filter((word) => ARTICLES.includes(word)).length;

    return count(after) > count(before);
}

/** do/does/did заменён на have/has/had при существительном-приёме пищи. */
function isCollocationHave(before: readonly string[], after: readonly string[]): boolean {
    const meal = [...before, ...after].some((word) => MEAL_NOUNS.includes(word));
    const doAt = before.some((word) => word === "do" || word === "does" || word === "did");
    const haveAt = after.some((word) => word === "have" || word === "has" || word === "had");

    return meal && doAt && haveAt;
}

/**
 * Паттерн ошибки по фрагменту правки и исправленному предложению: сначала конкретные ошибки, иначе — ключ
 * вида ошибки (fallback). Чистая функция: карточку квиза сервер строит по этому ключу, а не по модели.
 */
export function patternOf(fragment: PatternInput, corrected: string | null): string {
    const before = patternWords(fragment.before);
    const after = patternWords(fragment.after);
    const correctedText = patternWords(corrected ?? "").join(" ");
    const beforeText = before.join(" ");
    // ARCHITECT: если фрагмент пришёл без «как верно», вид разбирается по исправленному предложению целиком.
    const afterText = after.length > 0 ? after.join(" ") : correctedText;

    if (beforeText.includes("there is") && afterText.startsWith("is there"))
        return "there_is_question";
    if (beforeText.includes("not have") && !afterText.includes("have")) return "there_is_negative";
    if (before.some((word, index) => isPastForm(word, after[index] ?? ""))) return "past_simple";
    if (isThirdPerson(before, after)) return "third_person_s";
    if (
        hasNegationApostrophe(before, after) ||
        hasNegationApostrophe(before, patternWords(correctedText))
    )
        return "negation_apostrophe";
    if (addsArticle(before, after)) return "article";
    if (isReorder(before, after)) return "word_order";
    if (isCollocationHave(before, after)) return "collocation_have";
    // ARCHITECT: опечатка — отдельный паттерн: сервер тренирует слово, а не правило, которое тут ни при чём.
    if (isSpelling(before, after)) return "spelling";

    return fragment.errorType;
}
