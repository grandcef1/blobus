import type { Command } from "./public.ts";

// Keep quotes, negation and sentence boundaries. A command embedded in a
// translation, story or example must never cause a state transition.
function direct(text: string) {
    return text
        .normalize("NFKC")
        .replace(/[’‘]/gu, "'")
        .replace(/\s+/gu, " ")
        .trim()
        .replace(/^[¿¡]/u, "")
        .replace(/^(?:please|пожалуйста|por favor)[, ]+/iu, "")
        .replace(/[.!?… ]+$/u, "")
        .replace(/[, ]+(?:please|пожалуйста|por favor)$/iu, "");
}

const finish = [
    /^(?:goodbye|bye(?: bye)?|see you (?:later|tomorrow|next time)|пока|до свидания|до встречи|adiós|hasta (?:luego|mañana))$/iu,
    /^(?:(?:let's|let us|can we|could we|i (?:want|need) to|i'd like to|i would like to) )?(?:stop|end|wrap up|finish) (?:(?:our|the|this|my) )?(?:(?:english|practice|mock|training|speaking|grammar) ){0,2}(?:practice|interview|lesson|conversation|class|session)(?: here)?(?: today| for today| now| right now)?$/iu,
    /^(?:закончите|завершите|заверши|закончим|заканчивай(?:те)?|давай(?:те)? закончим)(?: (?:этот |наше |нашу )?(?:занятие|урок|практику|интервью|разговор))?(?: на сегодня| сейчас)?$/iu,
    /^(?:стоп|заканчиваем|хочу закончить на сегодня|заверши(?:ть)? практику|закончить практику|закончим практику|давай закончим практику)$/iu,
    /^(?:(?:i (?:want|need) to|can we|could we|let's|i'd like to) )?(?:(?:stop|finish|end|wrap up) (?:practi[cs]ing|(?:this |the |our )?(?:practice|interview|conversation))(?: now| here| for today)?)$/iu,
    /^(?:(?:let's|let us|can we|could we|can i|i (?:want|need) to|i'd like to|i would like to) (?:please )?)?(?:finish|stop|end|wrap up|call it quits)(?: (?:this|the|our) (?:lesson|class|session))?(?: here)?(?: now| for today| for now)?$/iu,
    /^(?:let's call it a day|(?:that(?:'s| is) |i've had )?enough(?: practice)? for today|i(?:'m| am) done (?:for today|with (?:this|the) lesson)|i (?:have|need) to go(?: now)?)$/iu,
    /^(?:(?:давай(?:те)?|можно) )?(?:закончим|завершим|остановимся|прервёмся)(?: (?:этот )?(?:урок|занятие))?(?: здесь| на этом| на сегодня| сейчас)?$/iu,
    /^(?:(?:я )?(?:хочу|хотелось бы)|можно|давай(?:те)?|пора)? ?(?:закончить|завершить|остановиться|закончи|заверши)(?: (?:урок|занятие))?(?: на сегодня)?$|^(?:на сегодня (?:всё|все|хватит|достаточно)|(?:хватит|достаточно) на сегодня|мне пора (?:идти|уходить)|(?:давай(?:те)? )?на этом (?:закончим|остановимся))$/iu,
    /^(?:terminemos|acabemos|paremos|dejémoslo|dejemos la clase|(?:podemos|quiero|me gustaría|necesito) (?:terminar|acabar|parar))(?: (?:la|esta) (?:clase|lección|sesión))?(?: aquí)?(?: por hoy| ahora)?$/iu,
    /^(?:es todo por hoy|por hoy (?:es todo|basta)|(?:ya )?tengo que irme|ya es suficiente por hoy|me voy(?: a [a-záéíóúñ]+)?,? seguimos mañana)$/iu,
];

// Normalise the surface of an explicit command, never the learner's
// original answer. In particular a courtesy can interrupt the verb phrase.
function instructionText(text: string) {
    return direct(text).replace(/,? (?:please|пожалуйста|por favor),? /giu, " ");
}

// A direct Russian request has a head, an object and optional modifiers.
// Classify the parts independently so moving a courtesy or a time qualifier
// does not change the command. Unknown objects, negation, quotations and
// reporting clauses must remain learner text.
function russianControl(part: string): "repeat" | "finish" | undefined {
    if (!/^[а-яё ,–—-]+$/iu.test(part)) return;
    const phrase = part
        .toLowerCase()
        .replace(/ё/g, "е")
        .replace(/[,–—]+/g, " ")
        .replace(/\s+/g, " ")
        .trim();
    const [verb, ...tail] = phrase
        .replace(
            /(?:^| )(?:(?:еще|один) раз|заново|вновь|снова|на сегодня|на этом|до завтра|прямо сейчас|сейчас|пожалуйста|целиком|полностью|дословно|помедленнее|медленнее)(?= |$)/gu,
            ""
        )
        .trim()
        .replace(
            /^(?:(?:ты |вы )?(?:можешь|можете|можно|давай|давайте|прошу|попрошу|хочу|пора)(?: ли)? |(?:не могли бы вы|не мог бы ты) )/u,
            ""
        )
        .split(" ");
    const end =
        /^(?:законч(?:и|ите|им|ить)|заверш(?:и|ите|им|ить)|прекрат(?:и|ите|им|ить)|останов(?:и|ите|им|ить|имся|иться)|закругл(?:имся|иться))$/u.test(
            verb
        );
    const replay = /^(?:повтори(?:те|ть)?|продублируй(?:те)?|напомни(?:те|ть)?)$/u.test(verb);
    const again = /(?:^| )(?:еще раз|один раз|заново|вновь|снова)(?: |$)/u.test(phrase);
    const ask =
        again &&
        /^(?:зада(?:й(?:те)?|ть)|прочита(?:й(?:те)?|ть)|ска(?:жи(?:те)?|зать)|пока(?:жи(?:те)?|зать)|озвуч(?:ь(?:те)?|ить))$/u.test(
            verb
        );
    if (!end && !replay && !ask) return;
    const object = tail
        .filter(
            (w) =>
                !/^(?:мо[йею]|наш[уе]?|свой|сво[юе]|ваш[еу]?|этот|эту|это|тот|ту|то|же|все|весь|всю|мне|(?:последн|предыдущ|исходн|текущ|прошл|начальн|полн|первоначальн|учебн|английск|разговорн)(?:ий|ый|ое|ее|ую|юю))$/u.test(
                    w
                )
        )
        .join(" ");
    if (end) {
        if (!object && tail.length) return;
        if (
            !object ||
            /^(?:урок|занятие|практику|диалог|разговор|сессию|тренировку|собеседование|интервью|беседу)(?: (?:интервью|собеседования|по английскому|английского языка|английского))?$/u.test(
                object
            )
        )
            return "finish";
    } else if (
        (replay && !tail.length && verb.startsWith("повтор")) ||
        /^(?:вопрос|условие|задание|фразу|варианты|инструкцию|предложение|формулировку|текст)(?: (?:интервью|задания|вопроса|упражнения|для перевода|из интервью|из задания))?$/u.test(
            object
        ) ||
        /^что (?:нужно|надо|требуется|следует|я должен|я должна) (?:сделать|делать|сказать|ответить)(?: в (?:этом )?(?:задании|упражнении))?$/u.test(
            object
        )
    )
        return "repeat";
}

export function isFinish(text: string): boolean {
    const t = direct(text)
        .replace(/^(?:ok(?:ay)?|thanks|thank you|спасибо|хорошо|gracias|vale)[,.! ]+/iu, "")
        .replace(/[,.!; ]+(?:thanks|thank you|спасибо|gracias|i(?:'m| am) heading out)$/iu, "")
        .replace(/^[¿¡]/u, "");
    const closing = (part: string) => {
        // Possessives and modifiers of the lesson are independent of the verb.
        // Leave objects like "the exercise" or "the report" untouched.
        const request = instructionText(part)
            .replace(/^(?:then|so|тогда|поэтому)[, ]+/iu, "")
            .replace(/^(?:please |пожалуйста,? )/iu, "")
            .replace(
                /^(?:(?:can|could|would) you )?(?:close|end|conclude|finish|wrap up) (?=(?:this |my |the |our )?(?:lesson|practice|class|session|interview|conversation)\b)/iu,
                "end "
            )
            .replace(
                /\b(?:(?:our|this|the|my) )?(?:(?:english|practice|mock|training|speaking|grammar|interview) ){1,3}(?:dialogue|practice|session|lesson|interview|class|conversation)(?= |$)/iu,
                "the lesson"
            )
            .replace(
                /((?:законч|заверш)[а-яё]+) (?:наш[еуа]?|весь|всю|вс[её]|эт[оу]?) (?:урок|занятие|практику|интервью|разговор)(?= |$)/iu,
                "$1 урок"
            );
        return (
            russianControl(request) === "finish" ||
            finish.some((pattern) => pattern.test(request)) ||
            /^i(?:'m| am) (?:finished|done) with (?:this|the|our) (?:lesson|interview|class|session)(?: now| for today)?$/iu.test(
                request
            )
        );
    };
    if (closing(t)) return true;
    // A clear stop may have politeness, a reason or another stop attached.
    // Never strip a correction ("just kidding") or a subsequent question.
    const segments = t
        .replace(quotedText, "…quoted…")
        .split(
            /(?:[.!?;]+|,\s*(?=i |so |please |давай|законч|заверш|мне |я )| (?:and|и) (?=(?:please )?(?:finish|stop|end|законч|заверш)))\s*/iu
        )
        .map(instructionText)
        .filter(Boolean);
    const reason =
        /^(?:(?:because |as )?i (?:need|have|want) to (?:go|leave|run|log off)(?: now| soon)?|i (?:do not|don't) (?:wish|want) to (?:continue|go on)(?: (?:the |this |our )?(?:lesson|practice|session|interview))?|stop asking (?:me )?(?:questions|anything)|i(?:'m| am) (?:done|tired|out of time|leaving|going)(?: now)?|(?:мне )?пора(?: идти| уходить)?|я (?:устал[а]?|не хочу продолжать)|на сегодня (?:хватит|достаточно) [а-яё -]+|thanks|thank you|спасибо)$/iu;
    // With an explicit stop, permit a reason about not continuing. This
    // cannot end the lesson by itself or turn a request to stop an exercise
    // into an exit. Unrelated answers remain available to finalContribution.
    const wrapUp =
        /^(?:that(?:'s| is) all(?: for (?:today|now))?|i (?:won't|will not|can't|cannot) (?:continue|carry on|do (?:any )?more|study|practi[cs]e)\b[^!?]*|(?:сегодня )?(?:я )?(?:уже |больше )?не (?:буду (?:заниматься|продолжать|учиться)|продолжу|могу (?:заниматься|продолжать))(?: сегодня| дальше)?|(?:давай(?:те)? )?(?:остановим|закончим|завершим) (?:тренировку|практику)(?: [а-яё-]+)?)$/iu;
    return (
        segments.length > 1 &&
        segments.some(closing) &&
        segments.every(
            (v) =>
                closing(v) ||
                reason.test(v) ||
                wrapUp.test(v) ||
                /^(?:(?:я )?(?:продолжу|продолжим|вернусь|вернемся|вернёмся)(?: учиться| заниматься| к уроку| занятие| урок)? (?:завтра|позже|в другой раз|вечером|потом)|спасибо за (?:урок|занятие|практику|помощь)|(?:i'll|we'll|i will|we will) (?:continue|come back|practi[cs]e|study) (?:tomorrow|later|another day)|thank(?:s| you) for (?:the |today's )?(?:lesson|practice|help))$/iu.test(
                    v
                )
        )
    );
}

// Remove only a direct request's polite introduction, never a reporting clause.
function requestText(text: string) {
    return direct(text)
        .replace(
            /^(?:sorry|excuse me|pardon(?: me)?|извини(?:те)?|простите|прошу прощения|perd[oó]n|disculpa)[,!. ]+/iu,
            ""
        )
        .replace(
            /^(?:(?:can|could|would|will) you|можешь|можете|puedes|podrías) (?:please )?/iu,
            ""
        )
        .replace(/^(?:please|пожалуйста|por favor)[, ]+/iu, "");
}

export function repeatsQuestion(command: Command) {
    if (command.kind !== "answer") return false;
    // An utterance can contain an explanation as well as a direct request.
    // Split outside quotes and normalise modifiers separately from the verb.
    // Never execute reported speech or a command inside an example.
    const pieces = partsOf(command.text).clauses;
    const reason =
        /^(?:I (?:didn['’]?t|did not|couldn['’]?t|missed|lost|can['’]?t|was |could not )|it was|the (?:line|audio|sound)|я (?:не |пропуст|отвл[её]к)|не (?:слыш|услыш|расслыш))/iu;
    const [main, ...rest] = pieces.filter((p) => !reason.test(p) || p.includes("?"));
    if (!main || rest.length) return false;
    const asked = requestText(instructionText(main.replace(/[:;]\s*$/u, "")))
        .replace(
            /\b(?:that|this|the|your) (?:(?:same|exact|original|last|current|previous|whole|interview) )+(?=question|instruction|task|part|sentence)/iu,
            "the "
        )
        .replace(/^(ask|say|read) (?:me |to me )/iu, "$1 ")
        .replace(/ (?:for|to) me (?=again|once more|one more time)/iu, " ")
        .replace(
            /,? (?:a bit |a little )?(?:slower|more slowly|slowly|помедленнее|медленнее)$/iu,
            ""
        );
    if (russianControl(asked) === "repeat") return true;
    return /^(?:(?:repeat|read back)(?: (?:the |your |that |this )?(?:last |previous |interview |original )?(?:question|part|instruction|instructions|task|sentence|that|it|what you said))?(?: (?:once more|again|one more time))?|(?:ask|say|read) (?:the |your |that |this )?(?:last |previous |interview )?(?:question|that|it|task|instruction|sentence) (?:again|once more|one more time)|повтори(?:те|ть)?(?: (?:последний |предыдущий |свой |своё )?(?:вопрос|это|задание|фразу|условие|варианты)|,? (?:что|каки[ех]|как|где|во сколько|когда) .{1,100})?(?: ещ[её] раз)?|(?:repite|repetir) (?:la |tu )?(?:última )?pregunta)$/iu.test(
        asked
    );
}

const translate =
    /^(?:(?:how (?:do|can) i )?translate|(?:как )?(?:переведи(?:те)?|перевести|переводится)|(?:cómo puedo )?(?:traduce|traducir|tradúceme))(?=$|[ ,:])/iu;

export function translationTarget(text: string, previous: string): string {
    const target = requestText(text)
        .replace(translate, "")
        .replace(
            /^ *(?:(?:in|into|to) (?:Russian|English|Spanish)|на (?:русский|английский|испанский)|al (?:ruso|inglés|español))(?=$|[:, ])/iu,
            ""
        )
        .replace(/^[: ,]+/u, "");
    const quoted = target.match(/^(?:.{0,48}?[ :])?["«“'](.+?)["»”'](?:[.!? ]|$)/u)?.[1];
    if (quoted) return quoted;
    const references = [
        /^(?:(?:the|your|my|this|that|our) )?(?:(?:last|previous) )?(?:it|this|that|question|answer|sentence|message|reply|what you said)(?: in(?:to)? .+)?$/iu,
        /^(?:это|(?:твой |твою |последн[юийе]+ |предыдущ[уюийе]+ )?(?:вопрос|ответ|фразу|реплику))(?: на .+)?$/iu,
        /^(?:esto|eso|(?:tu |la |el )?(?:última |último )?(?:pregunta|respuesta|frase|mensaje))(?: al .+)?$/iu,
    ];
    return !target || references.some((r) => r.test(target)) ? previous : target;
}

// Prefer a specific teaching request to a generic "explain". Ordinary
// conversational questions ("Why did you visit?") are not grammar requests.
const comparisons = [
    /^(?:(?:what(?:'s| is)|explain|tell me|show me) (?:the )?difference between|how (?:do|does) .+ differ from|compare )/iu,
    /^(?:(?:в ч[её]м|какая|объясни) разниц[ау] между|чем .+ отлича[ею]тся от|чем отличаются |сравни )/iu,
    /^(?:(?:cuál es|explica) la diferencia entre|en qué se diferencia|compara )/iu,
    /^[\p{L}'“”"«» -]{1,28} (?:vs\.?|versus) [\p{L}'“”"«» -]{1,28}$/iu,
];
export const literaryExercise =
    /^in (?:this|the|my) (?:novel|book|story),? (?:a |the )?character says ["“][^"”!?;]{1,100}["”]\. (?:explain|check) (?:the |this )?(?:sentence )?grammar[.?]?$/iu;
const grammar = [
    literaryExercise,
    /^(?:покажи|объясни) .{0,30}(?:таблицу форм|спряжение)/iu,
    /^(?:why |when (?:do|should) (?:we|i) |how (?:do|can) (?:we|i) ).*\b(?:use|used|using|say|said|tense|verb|article|plural|instead|different from|rather than|grammar|preposition)\b/iu,
    /^(?:почему|когда|зачем|как ).*(?:здесь [a-z“"']|тут [a-z“"']|употреб|использ|говорим|правил|врем[яе]|артикл|глагол|а не )/iu,
    /^(?:por qué|cuándo|cómo ).*(?:se usa|usamos|usa[rs]|decimos|tiempo|verbo|artículo|en vez de| y no )/iu,
    /^(?:explain|what is|what's|объясни(?:те|ть)?|покажи|explica(?:me)?|explícame) .*(?:rule|grammar|tense|perfect|continuous|past simple|правил|граммат|форм[ыу]|время|regla|gramática|tiempo)/iu,
];
const examples = [
    /^(?:(?:can|could) i )?(?:(?:give|show|tell|provide|have|see|get|share)(?: me| us)? |(?:another|an) ).{0,30}\bexamples?\b/iu,
    /^(?:можно |дай |дайте |покажи |приведи(?:те)? |привести |показать |дать |ещ[её] ).{0,30}пример(?:а|ы|ов)?(?: |$)/iu,
    /^(?:dame|muéstrame|darme|mostrarme|ponme|dime|otro|un) .{0,30}ejemplos?\b/iu,
];
const expressions = [
    /^(?:teach|give|show|suggest|tell|i'd like|i want to learn)(?: me| us)? .{0,40}(?:phrase|expression|idiom)/iu,
    /^(?:научи|дай|подскажи|покажи|хочу выучить|предложи) .{0,40}(?:фраз|выражени)/iu,
    /^(?:enséñame|dame|quiero aprender|enseñarme) .{0,40}(?:expresión|frase|modismo)/iu,
];
function difficulty(text: string): Help | null {
    const t = text
        .replace(/^(?:can we |could we |let's |давай(?:те)? |podemos )/iu, "")
        .replace(
            /^(?:make (?:it|this|that|the task)|try|give me|ask me|use|i want|this is|that's|сделай|можно|хочу|это|мне|дай|hazlo|quiero|es|dame) /iu,
            ""
        )
        .replace(
            /^(?:something(?: a bit| a little)?|a bit|a little|a|an|что-нибудь|немного|чуть|задание|вопрос|algo|un poco) /iu,
            ""
        )
        .replace(/ (?:questions?|task|level|words|задание|вопрос|preguntas?)$/iu, "");
    if (
        /^(?:easier|simpler|too (?:hard|difficult)|(?:по)?проще|полегче|слишком сложно|más (?:fácil|sencillo)|demasiado difícil)$/iu.test(
            t
        ) ||
        /^(?:(?:lower|decrease|reduce) (?:the )?difficulty|снизить сложность|снизь сложность|baja(?:r)? la dificultad)$/iu.test(
            t
        )
    )
        return "easier";
    if (
        /^(?:harder|more (?:difficult|challenging)|too easy|посложнее|сложнее|слишком просто|más difícil|demasiado fácil)$/iu.test(
            t
        ) ||
        /^(?:(?:raise|increase) (?:the )?difficulty|повысь сложность|повысить сложность|sube la dificultad|subir la dificultad)$/iu.test(
            t
        )
    )
        return "harder";
    if (
        /^(?:change (?:the )?difficulty|изменить сложность|измени сложность|cambia(?:r)? la dificultad)$/iu.test(
            t
        )
    )
        return "clarify";
    return null;
}
const previous = [
    /^explain(?: again| that| this| it| what you| (?:your|the) (?:last |previous )?(?:answer|question|response|message|reply)|$)/iu,
    /^объясни(?:ть|те)?(?: (?:это|ещ[её]|снова|свой|свою|твой|твою|последн|предыдущ|ответ|вопрос)|$)/iu,
    /^(?:explicar(?:me)?|explícame|explica)(?: (?:eso|esto|tu|la|el|otra vez)|$)/iu,
];

type Help =
    | "translate"
    | "word"
    | "rule"
    | "compare"
    | "example"
    | "expression"
    | "easier"
    | "harder"
    | "explain"
    | "simplify"
    | "scaffold"
    | "clarify";
// A request about language is data, never a learner attempt or an embedded command.
// Preserve phrases and contractions. Strip only a matching pair of outer quotes.
export type LanguageQuery = {
    kind: "meaning" | "translation" | "compare" | "pronunciation" | "usage" | "rule" | "example";
    terms: string[];
    text: string;
};
// An explanation can precede a direct request, and phrases may be quoted
// anywhere in it. Detect sentence boundaries outside quotations only.
const quotedText =
    /(?:^|(?<=[\s,(]))(?:“[^”]*”|«[^»]*»|"[^"]*"|‘[^’]*’|'(?:[^']|'(?=\p{L}))*?')(?=$|[\s.?!,:;)])/gu;
function partsOf(input: string) {
    const quoted: string[] = [];
    const masked = input.replace(quotedText, (phrase) => {
        quoted.push(phrase.slice(1, -1).trim());
        return " ".repeat(phrase.length);
    });
    let offset = 0;
    const clauses = masked
        .split(/(?<=[.?!;:])(?=\s|$)/u)
        .map((part) => {
            const clause = input.slice(offset, offset + part.length).trim();
            offset += part.length;
            return clause;
        })
        .filter(Boolean);
    return { clauses, quoted, masked };
}

export function languageQuery(input: string): LanguageQuery | undefined {
    const t = requestText(input);
    if (!t || t.length > 600) return;
    const { clauses, quoted, masked } = partsOf(t);
    const terms = quoted
        .filter((v) => v.length <= 84 && /^[\p{L}\p{M}\d][\p{L}\p{M}\d '’-]*$/u.test(v))
        .slice(0, 2);
    // A reported question or an imperative in a quote is not a request to the tutor.
    const outside = masked.replace(/\s+/g, " ").trim();
    const appeal =
        /(?:^|[.?!;:,] )(?:i (?:need|could use|want to know|would like|(?:do not|don't) know how|can(?:not|'t) (?:tell|work out|figure out|say|remember))|i'm (?:not sure|unsure|struggling|confused)|i'd like|how (?:can|do|should) i|what(?:'s| is) (?:the |a )?|(?:please )?(?:help|explain|show|give|tell)|(?:(?:can|could|would) you )?(?:please )?(?:explain|show|help|give)|(?:я )?(?:не знаю|не понимаю|не уверен|забыл|запутал)|мне (?:сложно|трудно|нужн)|как |почему |чем |подскаж|помог|объясни|покаж|не могу|не помню|можно ли|no (?:sé|entiendo)|necesito|ayúdame|explícame)/iu.test(
            outside
        );
    const linguistic =
        /\b(?:in(?:to)? english|english (?:for|word|expression|phrase)|word(?:s|ing)?|phrases?|expressions?|difference|mean(?:s|ing)?|grammar|pronunciation|word order|preposition|conjugation|spelling|verb|idiom|adjective|language help|without sounding|explanation|translate|express|how to say|en inglés|palabra|frase|expresi[oó]n)\b|английск|выр[ао]ж|вырази|значит|означа|слов[оаеу]|фраз|граммат|порядок слов|правил|сказа|употреб|произн|формулир|перевести/iu.test(
            outside
        );
    if (
        appeal &&
        linguistic &&
        terms.length &&
        /(?:[?]|не знаю|нужн|трудно|подскаж|объясни|explain|need|not sure|i'd like|difference|mean)/iu.test(
            t
        )
    ) {
        const kind =
            terms.length > 1
                ? "compare"
                : /\b(?:pronounce|spell)\b|произн|пишется/iu.test(outside)
                  ? "pronunciation"
                  : /\b(?:in(?:to)? english|translate)\b|по-английски|на английск|переве|перевод/iu.test(
                          outside
                      )
                    ? "translation"
                    : /\b(?:mean|meaning|define)\b|означа|значит/iu.test(outside)
                      ? "meaning"
                      : "usage";
        return { kind, terms, text: t };
    }
    const explicit = singleQuery(t);
    if (explicit) return explicit;
    for (const part of clauses) {
        const q = singleQuery(part);
        if (q) return { ...q, text: t };
    }
    if (
        appeal &&
        linguistic &&
        !/^(?:i (?:asked|said|told|often|used to)|he |she |they |я (?:сказал|спросил))/iu.test(
            outside
        )
    )
        return { kind: "usage", terms: [], text: t };
}
function singleQuery(input: string): LanguageQuery | undefined {
    const t = requestText(input);
    if (!t || t.length > 260) return;
    // A reference to the conversation scopes the explanation. Keep it
    // in the original query for the tutor, outside the span it must explain.
    const contextSuffix =
        /\s+(?:в (?:этой|той|данной|предыдущей|твоей|последней) (?:фразе|реплике|ситуации|строке)|в (?:этом|том|данном|предыдущем|твоём|твоем|последнем) (?:контексте|предложении|примере|вопросе|ответе|диалоге)|in (?:this|that|your|the previous|the last) (?:context|sentence|phrase|example|reply|question|answer)|en (?:esta|esa|tu) (?:frase|pregunta|respuesta)|en (?:este|ese) (?:contexto|ejemplo))$/iu;
    function parse(kind: LanguageQuery["kind"], ...raw: string[]): LanguageQuery | undefined {
        const terms = raw.map((v) =>
            v
                .trim()
                .replace(contextSuffix, "")
                .replace(/^["'“«](.+)["'”»]$/u, "$1")
                .trim()
        );
        if (
            terms.some(
                (v) => !v || v.length > 84 || !/^[\p{L}\p{M}\d][\p{L}\p{M}\d '’-]*$/u.test(v)
            )
        )
            return;
        return { kind, terms, text: t };
    }
    const pair =
        t.match(
            /^(?:(?:what(?:'s| is)|explain|tell me|show me) (?:the )?difference between|(?:в ч[её]м|какая|объясни) разниц[ау] между|чем отличаются|сравни|compare|(?:cuál es|explica) la diferencia entre)\s+(.+?)\s+(?:and|и|y|e|with)\s+(.+)$/iu
        ) ??
        t.match(/^(.{1,68}?)\s+(?:vs\.?|versus)\s+(.+)$/iu) ??
        t.match(/^(?:how (?:does|do)|чем)\s+(.+?)\s+(?:differ from|отлича[ею]тся от)\s+(.+)$/iu);
    if (pair) return parse("compare", pair[1], pair[2]);
    const meaning =
        t.match(
            /^what (?:does|do)\s+(.+?)\s+mean(?: here| in (?:this|that) (?:context|sentence|question))?$/iu
        ) ??
        t.match(
            /^(?:(?:teach|tell|show) me|explain)(?: to me)? what (?:an? |the )?(.+?) means?(?: here| in English| in this context)?$/iu
        ) ??
        t.match(
            /^(?:(?:what(?:'s| is) (?:the )?)?meaning of|explain (?:the )?(?:word|expression|phrase|idiom)|что (?:значит|означает)(?: здесь| тут)?(?: слово| выражение| фраза)?|объясни (?:слово|выражение|фразу)|qué significa)\s+(.+?)(?: here| здесь| в этом контексте)?$/iu
        ) ??
        t.match(/^(?:explain|объясни)\s+([a-z][a-z'’-]*|["'“«].+["'”»])$/iu) ??
        t.match(/^(?:what(?:'s| is)|что такое)\s+(["'“«].+["'”»])(?: in English)?$/iu);
    if (meaning && !/^(?:it|that|this|это)$/iu.test(meaning[1]))
        return parse("meaning", meaning[1]);
    const translation = t.match(
        /^(?:(?:how (?:do|can|would) (?:i|you|we) (?:say|translate))|translate|как (?:можно )?(?:сказать|перевести|переводится|будет)|переведи(?:те)?|cómo se dice)(?: по-английски| на английском| in English)?[\s:]+(.+?)(?: (?:in|into|to) (?:English|Spanish|Russian)| на (?:русский|английский|английском)| по-английски)?$/iu
    );
    if (
        translation &&
        !/^(?:(?:the |your )?(?:last |previous )?(?:question|answer|sentence|word|it|that|this)|это|(?:твой |последний )?вопрос|фразу)$/iu.test(
            translation[1]
        )
    )
        return parse("translation", translation[1]);
    const sound = t.match(
        /^(?:how (?:do|can|should) (?:you|i|we) (?:say|pronounce|spell)|pronounce|spell|как (?:произнести|произносится|читается|пишется))\s+(.+)$/iu
    );
    if (sound) return parse("pronunciation", sound[1]);
    const usage = t.match(
        /^(?:(?:how|when) (?:can|do|should) (?:i|we|you) use|как (?:использовать|употреблять))\s+(.+)$/iu
    );
    if (usage) return parse("usage", usage[1]);
    // A quotation can be the subject of a question about register or usage.
    // A standalone quote, reported speech and examples remain non-commands.
    const phrases = [
        ...t.matchAll(/(?:^|[\s,(])["'“«]([^"“”«»\n]{1,84}?)["'”»](?=[\s.,:;!?)]|$)/gu),
    ].map((m) => m[1]);
    if (
        phrases.length &&
        /^(?:can|could|would|should|may|does|do|is|are|which|why|when|how|можно|уместно|нормально|правильно|как|почему|звучит|что лучше)(?=[\s,])/iu.test(
            t
        ) &&
        /\b(?:say|use|mean|sounds?|natural|formal|informal|polite|correct|stronger|softer|idiomatic|rude|casual|better|write|works?|expression|phrase|grammar)\b|звуч|сказа|употреб|формальн|вежлив|уместн|говори|подход|лучш|правил/iu.test(
            t
        )
    ) {
        const q = parse(phrases.length > 1 ? "compare" : "usage", ...phrases.slice(0, 2));
        if (q) return q;
    }
    if (comparisons.some((pattern) => pattern.test(t))) return parse("compare");
    if (grammar.some((pattern) => pattern.test(t))) return parse("rule");
    if (examples.some((pattern) => pattern.test(t))) return parse("example");
}

// Distinguish help *forming* language from a request inside the role-play.
// The learner may describe their difficulty in any words after the request.
// Only a direct appeal and its linguistic object count, never reported speech.
function requestsScaffold(t: string) {
    if (
        /^(?:(?:give|offer|show|send) (?:me )?|(?:i (?:need|could use|would like)|i'd like) )?(?:(?:a|one|another) )?(?:(?:small|little|quick|short|tiny|useful) )?(?:hint|clue|pointer)(?=$|[, :.!?])|^(?:(?:дай(?:те)?|можно|нужна) (?:мне )?)?(?:небольшую |маленькую )?подсказк[ауи](?=$|[, :.!?])|^(?:dame|darme|necesito) (?:una )?pista(?=$|[, :.!?])/iu.test(
            t
        )
    )
        return true;
    const appeal = t.match(
        /^(?:help me|i need (?:some |your )?help|i could use (?:some |your )?help|(?:помоги(?:те)?|подскажи(?:те)?)(?: мне)?|мне нужна помощь|(?:ayúdame|ayudarme))(?=$|[ ,:])([^.!?;]{0,180})[.!?]?$/iu
    );
    if (!appeal) return false;
    const object = appeal[1].trim();
    return (
        !object ||
        /\b(?:say|word|wording|phrase|rephrase|express|explain|reply|respond|answer|sentence|grammar|pronounce|translate|tense|in(?:to)? english|formulate|how to ask|in words|in english|responder|decir|frase|respuesta|en inglés)\b|английск|сказа|ответ|слов[оа]|предложени|фраз|сформулир|вырази|спроси|перев[ео]|граммат/iu.test(
            object
        )
    );
}
export function helpType(c: Command): Help | null {
    if (c.kind === "help") return c.request === "rephrase" ? "simplify" : c.request;
    if (c.kind !== "answer") return null;
    const t = requestText(c.text);
    if (/^(?:example|пример|ejemplo)$/iu.test(t)) return "example";
    if (
        /^(?:help(?: me)?|(?:give|show|offer) (?:me )?(?:a |one |another )?(?:small |little |short )?(?:hint|clue)|подскажи(?:те)?|(?:дай|дайте|можно) (?:мне )?(?:одну )?подсказку|помоги(?:те)?(?: мне)?|подсказка)$/iu.test(
            t
        )
    )
        return "scaffold";
    if (translate.test(t)) return "translate";
    if (requestsScaffold(t)) return "scaffold";
    if (
        /^(?:rephrase|reword|say (?:it|that) differently|перефразируй(?:те)?|скажи иначе|reformula|reformular|dilo de otra manera)(?: |$)/iu.test(
            t
        )
    )
        return "simplify";
    if (
        /^(?:help me (?:express|say|phrase|answer|respond)|помоги(?:те)? (?:выразить|сформулировать|ответить|сказать)|(?:ayúdame|ayudarme) a (?:expresar|decir|responder))(?: |$)/iu.test(
            t
        )
    )
        return "scaffold";
    if (comparisons.some((pattern) => pattern.test(t))) return "compare";
    if (grammar.some((pattern) => pattern.test(t))) return "rule";
    if (
        /^(?:what does .+ mean|explain (?:the )?(?:word|expression|phrase)|что (?:значит|означает)|qué significa)/iu.test(
            t
        )
    )
        return "word";
    const question = languageQuery(c.text);
    if (question?.kind === "meaning" || question?.kind === "pronunciation") return "word";
    // A broad usage question can also be an explicit request for material.
    // Preserve the more specific teaching action when no expression was supplied.
    if (!question?.terms.length) {
        if (examples.some((pattern) => pattern.test(t))) return "example";
        if (expressions.some((pattern) => pattern.test(t))) return "expression";
    }
    if (question?.kind === "usage") return "rule";
    if (question?.kind === "translation") return "scaffold";
    if (question?.kind === "compare") return "compare";
    const level = difficulty(t);
    if (level) return level;
    if (previous.some((pattern) => pattern.test(t))) return "explain";
    if (/^(?:i (?:don't|do not) understand|(?:я )?не понимаю|no entiendo|say that again)/iu.test(t))
        return "simplify";
    if (
        /(?:don't|do not) know (?:what|how) to say|^how (?:do|can) i say|не знаю[, ]+как (?:это )?сказать|^как сказать|no sé (?:cómo |qué )?decir|^cómo (?:se dice|digo)/iu.test(
            t
        )
    )
        return "scaffold";
    if (
        /^(?:(?:maybe|perhaps|should we|может|quizás|tal vez)[, ]+.{0,18}(?:stop|finish|закончим|остановимся|terminamos|paramos)|done|enough|хватит|всё|basta|why|почему|por qué|change|поменяем|cambiamos)$/iu.test(
            t
        )
    )
        return "clarify";
    return null;
}

const refusal = [
    /^(?:avoid talking about|avoid|skip|let's (?:avoid talking about|avoid|skip)|(?:can|could) we (?:please )?(?:avoid|skip|not talk about)|(?:i (?:don't|do not) want to|i'd rather not|don't|do not|let's not|stop) (?:discuss|talk(?:ing)? about|speak about)) (.+)$/iu,
    /^(?:давай(?:те)? (?:без|не будем (?:обсуждать|говорить (?:про|об|о)))|(?:я )?не хочу (?:обсуждать|говорить (?:про|об|о))|не обсуждай(?:те)?|не говори(?:те)? (?:про|об|о)|избегай(?:те)?) (.+)$/iu,
    /^(?:evita|evitemos|podemos evitar|no (?:hables|hablemos|quiero hablar) (?:de|sobre)|prefiero no hablar de) (.+)$/iu,
];
const suggested =
    /^(?:can we talk about|let's talk about|could we (?:discuss|talk about)|(?:let's )?(?:switch|change) (?:the topic )?to|давай(?:те)? поговорим (?:о|про)|(?:давай(?:те)? |лучше )?обсудим|можно поговорить (?:о|про)|podemos hablar (?:de|sobre)|hablemos (?:de|sobre)|cambiemos a) (.+?)(?: instead| вместо .+| en vez de .+)?$/iu;
const change =
    /^(?:pick a different (?:practice )?topic|выбери другую тему(?: для практики)?|elige otro tema(?: para practicar)?|(?:can we |could we |let's )?(?:(?:change|switch) (?:the )?topics?|talk about (?:something else|another topic))|(?:давай(?:те)? |можно )?(?:(?:сменим|поменяем|сменить) тему|поговорим о другом|другую тему)|(?:podemos cambiar|cambiemos) de tema|hablemos de otra cosa)$/iu;

export function topicRequest(text: string, current: string | null) {
    const avoid: string[] = [];
    let requested: string | null = null;
    let switchTopic = false;
    let answer = false;
    // Do not split quoted sentences into standalone preference commands.
    const clauses = text.replace(/"[^"]*"|“[^”]*”|«[^»]*»|‘[^’]*’/gu, "…");
    for (const part of clauses.split(/[.?!;]+|,\s+(?=let['’]s|давай|hablemos)/iu)) {
        const t = direct(part);
        if (!t) continue;
        const excluded = refusal.map((pattern) => t.match(pattern)?.[1]).find(Boolean);
        if (excluded) {
            const topic =
                /^(?:this(?: topic)?|it|это|эту тему|этом|об этом|esto|este tema)$/iu.test(excluded)
                    ? current
                    : excluded;
            if (topic) avoid.push(...topic.split(/,\s*| (?:and|or|и|или|y|ni) /iu));
            switchTopic = true;
        } else if (change.test(t)) switchTopic = true;
        else {
            const target = t.match(suggested)?.[1];
            if (target) requested = target;
            else answer = true;
        }
    }
    return { avoid, requested, switchTopic, preferenceOnly: switchTopic && !answer && !requested };
}

// Separate only an explicit final command after a complete contribution.
// Preserve punctuation and offsets for evidence. Quotes are not commands.
export function finalContribution(input: string) {
    const { masked } = partsOf(input);
    for (const boundary of masked.matchAll(/[.?!]\s+/gu)) {
        const end = boundary.index + 1;
        if (!isFinish(input.slice(end))) continue;
        const text = input.slice(0, end);
        const cmd: Command = { v: 2, kind: "answer", source: "text", text };
        if (helpType(cmd) || repeatsQuestion(cmd) || !learningPart(cmd).practice) return;
        return text;
    }
}

export function isExit(command: Command) {
    return command.kind === "finish" || (command.kind === "answer" && isFinish(command.text));
}

// Preserve original offsets for evidence. Commands inside quotations are examples.
const memoryCheck =
    /^(?:(?:do|can|did) you (?:still )?(?:remember|recall)|(?:what|which|who|where|when|how) .*(?:did i (?:mention|say|tell|ask|talk|call)|have i (?:mentioned|said|told)|i (?:mentioned|said|told)|earlier|before)|remind me (?:what|which)|(?:ты )?помнишь|что я (?:говорил|сказал|упоминал|просил)|(?:какой|какую|о чём|о чем) .*?(?:я |раньше)|напомни|(?:te )?(?:acuerdas|recuerdas)|(?:qué|cuál) .*(?:dije|mencioné|te conté|antes))/iu;
const lessonControl =
    /^(?:pause|resume|continue (?:the |our )?(?:lesson|class)|(?:let's |can we )?(?:skip (?:this|the next)|move on|change (?:the )?tutor)|(?:speak|go) (?:more )?(?:slowly|slower|faster)|(?:давай )?(?:продолжим|пропустим|сменим преподавателя|сделаем паузу)|говори (?:медленнее|быстрее)|(?:pausa|sigamos|cambiemos de profesor|habla más (?:lento|despacio)))(?: |$)/iu;
export function learningPart(command: Command) {
    const none = { practice: null, mixed: false, control: null };
    if (command.kind !== "answer" || helpType(command)) return none;
    const { text } = command;
    const form = text.match(
        /^(?:(?:please|пожалуйста|por favor)[, ]+)?(?:(?:can|could) you )?(?:check|correct|проверь|исправь|corrige|revisa)(?: (?:the grammar of|my sentence|эту фразу|esta frase))?[:, ]+["“«'](.+)["”»'][.?! ]*$/iu
    );
    if (form) return { ...none, practice: form[1] };
    const pieces = text.replace(/"[^"]*"|“[^”]*”|«[^»]*»|‘[^’]*’/gu, (s) => "x".repeat(s.length));
    const segments = pieces.split(
        /(?<=[.?!;])\s*|,\s+(?=let['’]s|давай|hablemos|can we|what |do you remember)/iu
    );
    let at = 0,
        practice: string | null = null,
        control: "memory" | "topic" | "lesson" | null = null;
    for (const segment of segments) {
        const start = pieces.indexOf(segment, at);
        at = start + segment.length;
        const t = direct(segment);
        if (!t) continue;
        const part = text.slice(start, at).trim();
        if (memoryCheck.test(t)) control = "memory";
        else if (change.test(t) || suggested.test(t) || refusal.some((r) => r.test(t)))
            control ??= "topic";
        else if (
            lessonControl.test(t) ||
            isFinish(t) ||
            repeatsQuestion({ ...command, text: part }) ||
            helpType({ ...command, text: part })
        )
            control ??= "lesson";
        else if (!/^(?:okay|ok|thanks|thank you|gracias|спасибо|хорошо)$/iu.test(t))
            practice ??= part;
    }
    return { practice: control ? practice : text, mixed: !!control && !!practice, control };
}
