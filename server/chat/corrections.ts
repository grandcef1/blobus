// ARCHITECT: правки — только значимые фрагменты: сервер сам режет кластеры изменений, отбрасывает незначимое
// (пробелы, пунктуация, регистр, строчная i) и выдуманное (слова, которых нет в тексте ученика, кроме служебных
// и словоформ). Модель недоверенная: её «как было» обязано встречаться в сообщении, иначе правка отброшена.
// Модуль чистый: без БД, без модели, без времени — поэтому проверяется юнит-тестами.
import type { LessonErrorType } from "./lessonState.ts";

/** Не больше трёх правок на сообщение: карточка не превращается в список. */
export const MAX_CORRECTIONS = 3;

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
    "do",
    "does",
    "did",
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
    const pattern = /[A-Za-z0-9']+/g;
    let match = pattern.exec(text);

    while (match !== null) {
        tokens.push({ text: match[0], at: match.index });
        match = pattern.exec(text);
    }

    return tokens;
}

/** Сравнение токенов без регистра: строчная i -> I значимой правкой не считается. */
function same(left: string, right: string): boolean {
    return left.toLowerCase() === right.toLowerCase();
}

/** Значимость кластера: только регистр при том же составе слов — не значимо и не показывается. */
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

    return clusterBefore.some((item) => {
        const stem = item.toLowerCase().slice(0, Math.max(3, item.length - 2));

        return stem.length >= 3 && lower.startsWith(stem);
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

        for (const cluster of clustersOf(
            beforeWords,
            afterWords,
            lcsPairs(beforeWords, afterWords)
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
