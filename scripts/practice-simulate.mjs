import { conversationMoves } from "../server/learning/v2/practice-course.ts";
import { selectedForm, practiceTask } from "../server/learning/v2/practice-modes.ts";
import { practiceLesson } from "../server/learning/v2/practice-lesson.ts";
import { words } from "../server/learning/v2/evidence.ts";
import {
    content,
    fitsTask,
    initiative,
    tokens,
    overlap,
} from "../server/learning/v2/practice-language.ts";

// A small bilingual fixture for exercising the wire contract offline.
// It makes no claim to know arbitrary words or to diagnose grammar.
const vocabulary = new Map(
    Object.entries({
        route: "маршрут, путь от одного места до другого",
        easy: "лёгкий, простой",
        difficult: "трудный, сложный",
        hard: "трудный или твёрдый, в зависимости от контекста",
        fun: "веселье или удовольствие",
        weather: "погода",
        river: "река",
        prefer: "предпочитать, выбирать то, что нравится больше",
        usually: "обычно",
        peaceful: "спокойный, тихий",
        enjoy: "получать удовольствие",
        place: "место",
        matter: "иметь значение",
        interests: "интересует",
        landscape: "пейзаж",
        friend: "друг или подруга",
        path: "тропа или дорожка",
        trail: "тропа, обычно на природе",
        uphill: "в гору",
        alone: "в одиночку",
        scenery: "пейзаж, окружающие виды",
        weekend: "выходные",
        often: "часто",
        together: "вместе",
        outdoors: "на открытом воздухе",
        hobby: "увлечение",
        cycling: "езда на велосипеде",
        expensive: "дорогой",
        cheap: "дешёвый",
        fast: "быстрый",
        slow: "медленный",
        favourite: "любимый",
        favorite: "любимый",
        ride: "ехать верхом или на велосипеде",
        deadline: "крайний срок",
        bicycle: "велосипед",
        велосипед: "по-английски bicycle или bike",
        "перенести встречу": "по-английски reschedule a meeting",
        "как дела": "по-английски How are you",
        "give up": "сдаться или перестать что-то делать",
        "put off": "отложить на более позднее время",
        "look forward to": "с нетерпением ждать",
        "break the ice": "разрядить обстановку в начале знакомства",
        "work out": "тренироваться или найти решение, в зависимости от контекста",
        "figure out": "разобраться, понять или найти решение",
        "get along": "ладить с кем-то",
        "show up": "прийти или появиться",
        "take up": "начать заниматься чем-то или занять место",
        "on the fence": "пока не решиться, колебаться между вариантами",
        "rain check": "предложение отложить встречу на другой раз",
        reschedule: "изменить назначенное время",
        postpone: "отложить на более поздний срок",
        appointment: "назначенная встреча или запись на приём",
        feedback: "отзыв, обратная связь о работе",
        mistake: "ошибка",
        comfortable: "удобный или комфортный",
        hardly: "едва, почти не",
        meeting: "встреча",
        change: "изменение или просьба изменить что-то",
        available: "доступный или свободный",
        check: "проверить или уточнить",
        confirm: "подтвердить",
        time: "время",
        move: "перенести на другое время",
        room: "комната или номер в гостинице",
        role: "роль или должность",
        result: "результат",
        experience: "опыт",
        project: "проект",
        verb: "глагол, слово для действия или состояния",
        past: "прошлое или прошедшее время",
        yesterday: "вчера",
        journey: "путешествие",
        quiet: "тихий",
        loud: "громкий",
    })
);
const details = (t) =>
    tokens(t).filter(
        (x) =>
            x.length > 1 &&
            !/^(the|he|she|we|my|our|am|is|it|are|have|has|is|was|were|in|to|this|that|very|go|like|love|enjoy|prefer|play|will|would|want|because|with|for|and|of|favorite|favourite|really|also|too|can|what|do|you|about|tell|me|more|on|by|at|near|a|an|were|yesterday|from|or|its|just|so|was|there|yes|no|two|three|one|usually|every|sometimes|often)$/.test(
                x
            )
    );

const functionWord =
    /^(?:only|his|her|their|your|its|some|any|each|other|then|than|who|which|how|when|where|why|should|could|must|might|been|being|not|never|does|did|don't|doesn't|don't|into|out|up|down|off|over|under)$/i;
const timeWord =
    /^(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|half|quarter|noon|midnight|morning|afternoon|evening|night|monday|tuesday|wednesday|thursday|friday|saturday|sunday|week|weekend|month|year|today|tomorrow|yesterday|spring|summer|autumn|winter|january|february|march|april|may|june|july|august|september|october|november|december)$/i;
const markedComparison =
    /\bmore\s+(?:cheap|fast|slow|small|large|big|short|long|old|young|high|low|hard|easy|hot|cold|warm|tall|wide|deep|bright|light|heavy|happy|busy|good|bad|better|worse)\s+than\b/i;
function placeIn(text) {
    for (const match of text.matchAll(
        /\b(in|near|by|at|along|around|to)\s+(?:(a|an|the|my|his|her|our|their)\s+)?([a-z]+)(?:\s+([a-z]+))?/gi
    )) {
        const [, prep, article, head, next] = match;
        if (
            timeWord.test(head) ||
            functionWord.test(head) ||
            /^(?:be|do|go|play|work|walk|run|swim|ride|read|learn|help|make|see|visit|meet|eat|sleep|take|get|have|buy|try|find|talk|cook|paint|draw|write)$/i.test(
                head
            )
        )
            continue;
        const noun =
            /^(?:new|old|small|large|quiet|local|public|nearby|front|back)$/i.test(head) &&
            next &&
            !functionWord.test(next)
                ? head + " " + next
                : head;
        return {
            noun,
            phrase:
                prep.toLowerCase() +
                " " +
                (article ? article.toLowerCase() + " " : "") +
                noun.toLowerCase(),
        };
    }
}
function recalledAnswer(text, goal) {
    const who = /\bwho\b.*\b(?:i|we)\b.*\bwith\b/i.test(text);
    const where = /\bwhere\b.*\b(?:i|we)\b/i.test(text);
    const when = /\b(?:when|what time|which day|how often)\b.*\b(?:i|we)\b/i.test(text);
    if (!who && !where && !when) return;
    const facts = [...(goal.answered ?? []).map((entry) => entry.answer), goal.detail]
        .filter(Boolean)
        .reverse();
    for (const fact of facts) {
        // Recall assertions only. A question, wish or negation is not an established fact.
        if (/\?|\b(?:not|never|don't|doesn't|didn't|would|want|wish|hope|if)\b/i.test(fact))
            continue;
        if (
            when &&
            fact.length <= 125 &&
            (tokens(fact).some((t) => timeWord.test(t)) ||
                /\b(?:before|after|during)\b\s+\w+/i.test(fact))
        ) {
            return "You mentioned “" + fact.replace(/[.!]$/, "") + "”.";
        }
        const person = fact
            .match(/\bwith\s+([^,.!?]+)/i)?.[1]
            .split(
                /\s+(?:at|in|on|near|by|along|around|to|every|because|after|before|and|when)\b/i
            )[0]
            .trim();
        if (who && person && tokens(person).length <= 4)
            return "You mentioned " + person.replace(/^(?:my|our)\b/i, "your") + ".";
        const place = placeIn(fact);
        if (where && place) return "You mentioned " + place.phrase.replace(/\bmy\b/i, "your") + ".";
    }
    return "That detail is not available in this practice.";
}
function roleBackground(text, topic) {
    if (
        overlap(text, topic) ||
        /\b(?:this role|this job|at work|experience|skill|project|course|training|team|customers?|clients?|studied|develop\w*|manag\w*|support\w*|design\w*|build|built)\b/i.test(
            text
        )
    )
        return true;
    const fields = [
        [
            /\b(?:teach\w*|tutor|education|school)\b/i,
            /\b(?:teach\w*|taught|pupils?|students?|children|class\w*|lessons?|education|learning)\b/i,
        ],
        [
            /\b(?:architect\w*|interior|construction)\b/i,
            /\b(?:draw\w*|drew|plans?|buildings?|houses?|rooms?|kitchens?|construction|spaces?)\b/i,
        ],
        [
            /\b(?:nurs\w*|doctor|medical|care\w*)\b/i,
            /\b(?:patients?|health|hospital|care|medicine)\b/i,
        ],
        [/\b(?:bak\w*|chef|cook\w*)\b/i, /\b(?:bak\w*|bread|cakes?|food|cook\w*|kitchen)\b/i],
    ];
    return fields.some(([role, evidence]) => role.test(topic) && evidence.test(text));
}

// The offline tutor models the wire format only. It never advances the lesson.
// These contrasts are teaching material, not a list of expected student replies.
const contrasts = [
    [
        /^(?:past simple|simple past|past tense)$/i,
        "I ride to school every day. Yesterday I [rode] to the lake.",
        "Which verb describes the past?",
        "What did you do yesterday?",
        "What did a friend do last weekend?",
    ],
    [
        /^(?:present continuous|present progressive)$/i,
        "I swim every week. I [am swimming] now.",
        "Which two words describe what is happening now?",
        "What are you doing now?",
        "What is someone else doing outside right now?",
    ],
    [
        /^(?:present simple|simple present)$/i,
        "He is cooking now. He [cooks] every day.",
        "Which verb describes his routine?",
        "What do you do every morning?",
        "What does a friend usually do after school?",
    ],
    [
        /^(?:past continuous|past progressive)$/i,
        "I walked to school. At eight I [was walking] home.",
        "Which two words show the action in progress?",
        "What were you doing at six yesterday?",
        "What was a friend doing when the rain started?",
    ],
    [
        /^present perfect$/i,
        "I visited Spain in May. I [have visited] Italy twice.",
        "Which two words show experience without a date?",
        "What have you tried before?",
        "What has a friend done recently?",
    ],
    [
        /^past perfect$/i,
        "I opened the door. My friend [had left] by then.",
        "Which two words describe the earlier action?",
        "What had you done before your last trip?",
        "What had the team finished before lunch?",
    ],
    [
        /^(?:will|future(?: simple)?)$/i,
        "It is hot today. It [will] rain tomorrow.",
        "Which word marks the prediction?",
        "What will you do tomorrow?",
        "What will a friend do next week?",
    ],
    [
        /^articles?$/i,
        "This is a book. That is [an] apple.",
        "Which article comes before the vowel sound?",
        "What is one thing in your room?",
        "What is something you can buy at a market?",
    ],
    [
        /^(?:comparative(?: adjectives?)?s?|comparisons?)$/i,
        "The bus is fast. The train is [faster].",
        "Which word compares their speed?",
        "How is a bike different from a car?",
        "How does winter compare with spring?",
    ],
    [
        /^modal(?: verbs?)?s?$/i,
        "I play every day. I [should] rest today.",
        "Which word introduces advice?",
        "What should a tired student do?",
        "What could someone do to save money?",
    ],
    [
        /^(?:first )?conditionals?$/i,
        "It may rain. [If] it rains, we will stay home.",
        "Which word introduces the condition?",
        "What will you do if it is sunny?",
        "What will a friend do if the train is late?",
    ],
];
// Mark the target expression in the local material once. Neither the engine
// nor the serialized prompt receives an answer key.
function offlineGrammar(topic) {
    const row = contrasts.find(([pattern]) => pattern.test(topic));
    if (!row) return;
    const [, line, ...questions] = row;
    const target = line.match(/\[([^\]]+)\]/)[1].toLowerCase();
    return [target, line.replace(/[[\]]/g, ""), ...questions];
}
const tips = {
    request: "Начни с вежливой просьбы и добавь одну важную деталь.",
    clarify: "Задай вопрос о времени, цене или другом недостающем условии.",
    confirm: "Скажи, подходит ли новый вариант, и повтори существенную деталь.",
    recognize: "Сравни две ситуации. В ответе оставь только нужное слово или группу слов.",
    produce: "Начни с того, кто выполняет действие. Подбери форму глагола и добавь свою деталь.",
    transfer: "Смени действующее лицо или обстоятельства. Примени правило ещё раз.",
    background: "Назови подходящий навык и объясни, как он связан с должностью.",
    example: "Возьми одну конкретную ситуацию. Скажи, что именно ты сделал.",
    outcome: "Опиши изменение или вывод, к которому привело твоё действие.",
};
function explainLanguage(q) {
    if (q.kind === "pronunciation") {
        const word = q.terms[0];
        if (/spell|пишется/i.test(q.text))
            return word + " по буквам — " + [...word].join(" — ") + ".";
        const guide = new Map([
            ["comfortable", "ˈkʌmfətəbl"],
            ["quiet", "ˈkwaɪət"],
            ["through", "θruː"],
            ["enough", "ɪˈnʌf"],
        ]).get(word.toLowerCase());
        return (
            word +
            " — " +
            (guide
                ? "транскрипция " + guide + "."
                : "в этой имитации нет проверенного произношения.")
        );
    }
    const words = q.terms.map((term) => term.toLowerCase());
    if (q.kind === "compare" && words.includes("hard") && words.includes("difficult"))
        return "Hard и difficult означают «трудный». Оба подходят для сложной задачи. Только hard подходит для твёрдой поверхности.";
    if (q.kind === "usage" && words[0] === "give up")
        return "После give up ставят существительное или глагол с окончанием ing. Например, give up smoking.";
    if (q.terms.length)
        return q.terms
            .map(
                (term) =>
                    term +
                    " — " +
                    (vocabulary.get(term.toLowerCase()) ?? "в этой имитации нет точного перевода") +
                    "."
            )
            .join(" ");
    return "Для этого вопроса в имитации нет проверенного объяснения. Задание осталось тем же.";
}
// Approximate local checks are confined to this demonstrator. The real tutor
// evaluates the requested rule in context, including unfamiliar forms.
const past =
    /\b(?:was|were|did|went|rode|ate|ran|bought|saw|met|had|took|came|made|got|wrote|gave|found|said|spoke|built|swam|drove|knew|sent|won|lost|felt|left|learnt|began|chose|brought|told|slept|caught|flew|drank|became|broke|sat|sold|stood|woke|taught|spent|heard|held|grew|drew|sang|fell|paid|wore|understood|thought|kept|led|(?:over|fore)saw|didn['’]t|(?!need\b|speed\b|seed\b|feed\b)[a-z]{3,}ed)\b/i;
const presentContinuous = /\b(?:am|is|are|['’]m|['’]s|['’]re)\s+(?:not\s+)?[a-z]{2,}ing\b/i;
const pastContinuous = /\b(?:was|were) (?:not )?[a-z]{2,}ing\b/i;
const perfect =
    /\b(have|has|had|['’]ve|['’]s|['’]d)(?:n['’]t)?\s+(?:(?:not|ever|never|just|already|[a-z]+ly|always|also|yet)\s+)*(?:[a-z]{3,}ed|[a-z]{3,}en|been|done|gone|met|read|made|had|bought|built|seen|won|lost|left|found|brought|caught|kept|slept|learnt|sent|felt|said|told|paid|cut|put|got|sold|sat|heard|held|run|swum|begun|come|become|drunk|grown|flown|known|taught|thought|spent|stood|understood)\b/i;
const auxiliary = (line) => line.replaceAll("’", "'").toLowerCase().match(perfect)?.[1];
// Distinguish an unavailable local judgement from contradicting the requested form.
// E.g. an unfamiliar irregular verb can still be assessed by the tutor.
function grammarSignal(topic, text, short = false) {
    const clauses = short
        ? [text]
        : text
              .split(
                  /[.!?;]+|\b(?:while|when|because|although|but|after|before|and then|whereas)\b/iu
              )
              .map((s) => s.trim())
              .filter(Boolean);
    const signals = clauses.map((clause) => clauseSignal(topic, clause, short));
    return signals.includes(true) ? true : signals.includes(undefined) ? undefined : false;
}
function clauseSignal(topic, line, short) {
    const t = words(topic);
    const normalized = words(line);
    if (
        !short &&
        /\b(?:i (?:is|are)|(?:we|you|they) (?:is|am|was|has)|(?:he|she|it) (?:are|am|were|have)|(?:i|he|she|we|they) (?:my|a|the|your|our|his|her) \w+$)\b/i.test(
            normalized
        )
    )
        return false;
    const declarative = line.replace(
        /^((?:[a-z]+ )?(?:have|has|had|is|am|are|was|were)) (?:i|he|she|you|we|they|it) /i,
        "$1 "
    );
    const aux = auxiliary(declarative);
    const perfectHead = declarative
        .match(/\b(have|has|had|['’]ve|['’]s|['’]d)\b/i)?.[1]
        ?.toLowerCase();
    if (
        /\bpresent perfect\b/.test(t) &&
        !aux &&
        perfectHead &&
        !["had", "'d"].includes(perfectHead)
    )
        return undefined;
    if (/\bpast perfect\b/.test(t) && !aux && (perfectHead === "had" || perfectHead === "'d"))
        return undefined;
    if (/\bpresent perfect\b/.test(t))
        return (
            !!aux &&
            !["had", "'d"].includes(aux) &&
            (short || !/\b(?:yesterday|last (?:week|year|month)|ago)\b/i.test(line))
        );
    if (/\bpast perfect\b/.test(t)) return aux === "had" || aux === "'d";
    if (/\b(?:past continuous|past progressive)\b/.test(t)) return pastContinuous.test(declarative);
    if (/\b(?:present continuous|present progressive)\b/.test(t))
        return presentContinuous.test(declarative);
    if (/\b(?:past simple|simple past|past tense)\b/.test(t)) {
        if (
            pastContinuous.test(declarative) ||
            aux ||
            presentContinuous.test(declarative) ||
            /\b(?:go|come|buy|eat|see|ride|read|run|take|write|speak|do|have|make|think|bring|teach|tell|find|give|feel|pay|sleep|leave|meet|build|begin)ed\b/i.test(
                line
            )
        )
            return false;
        if (
            past.test(line) ||
            /\b(?:read|put|cut|set|hurt|let|hit|cost|shut|quit|spread|fit)\b/i.test(line)
        )
            return true;
        if (
            /\b(?:am|is|are|will|would|can|go|ride|eat|play|work|see|have|has|do|does)\b/i.test(
                line
            )
        )
            return false;
        return undefined;
    }
    if (/\b(?:simple present|present simple)\b/.test(t))
        return (
            !presentContinuous.test(line) &&
            !aux &&
            !past.test(line) &&
            !/\b(?:will|would|could|going to|yesterday|ago)\b/i.test(line) &&
            !(
                short &&
                /^(?:i|we|they|you|he|she|it|the|a|an|now|today|always|every|day|morning|usually|never|often|sometimes|every day|right now)$/i.test(
                    normalized
                )
            )
        );
    if (/\b(?:future|will)\b/.test(t)) return /\b(?:will|shall|going to|['’]ll)\b/i.test(line);
    if (/\b(?:comparatives?|comparisons?)\b/.test(t))
        return (
            /\b(?:[a-z]{3,}er|more [a-z]+|less [a-z]+|better|worse) (?:than|now|today|here|at|in|on|for|this|these|because)\b/i.test(
                line
            ) ||
            /\b(?:is|are|was|were|seems?|feels?|looks?) (?:much |a bit )?(?:[a-z]{3,}er|more [a-z]+|less [a-z]+|better|worse)[.!?]*$/i.test(
                line
            )
        );
    if (/\barticles?\b/.test(t)) return /\b(?:a|an|the)\b/i.test(line);
    if (/\b(?:modals?|modal verbs)\b/.test(t))
        return /\b(?:should|would|can|could|need|must|might|may|shall|will)\b/i.test(line);
    if (/\bconditionals?\b/.test(t))
        return (
            /\b(?:if|unless)\b/i.test(line) &&
            (short ||
                (/\b(?:will|won['’]t|can|may|might|should)\b|['’]ll\b/i.test(line) &&
                    tokens(line).length >= 5))
        );
    // For an unfamiliar rule the rubric must still confirm correctness.
    return undefined;
}

// A deliberately small independent assessor for the offline demo. Unknown
// vocabulary must not turn a structurally admissible attempt into a correct one.
function localForm(topic, text) {
    if (grammarSignal(topic, text) !== true) return false;
    const s = text.toLowerCase().replaceAll("’", "'");
    if (/\b(?:comparativ\w*|comparisons?)\b/i.test(topic) && markedComparison.test(s)) return false;
    if (
        /\b(?:i|they|he|she|we|you|it) (?:very|green|blue|red|good|happy|because|and|but|the|my|a|an)\b/i.test(
            s
        ) ||
        /(?:^| )(?:and|because|the|very|but|if|a|an)[.!?]*$/i.test(s)
    )
        return false;
    if (/^(?:present simple|simple present)$/i.test(topic)) {
        const clause = s.split(
            /[.!?;]+|\b(?:while|when|because|although|but|after|before|and then|whereas)\b/iu
        );
        return clause.some(
            (line) =>
                /\b(?:am|is|are|has|have|do|does|(?:read|work|play|study|walk|drive|cycle|go|like|buy|eat|drink|cook|help|make|enjoy|live|swim|ride|visit|run|take|watch|write|learn|get|dance|listen|finish|start|wake|sleep|feed|love|use|travel|talk|brush|clean|see|meet|speak|teach|need|prefer|wear|sing|paint|practice|practise|train|exercise)(?:e?s)?|studies)\b/i.test(
                    line
                ) && grammarSignal(topic, line) === true
        );
    }
    if (/\barticles?\b/i.test(topic))
        return (
            /\b(?:is|are|have|has|can|saw|met|found|bought|brought|see|want|need|like|read|wrote|took|watched|ate|get|gave)\b/i.test(
                s
            ) &&
            !/\b(?:a (?:apple|orange|egg|umbrella|onion)|an (?:book|car|bike|dog|cat))s?\b/i.test(s)
        );
    return true;
}
function exampleHint(d, topic) {
    // Give a frame first, never the answer to an open exercise.
    const prompts = {
        request: "Начни с Could we или Would it be possible. Добавь свою просьбу.",
        clarify:
            "Можно начать с What time или How much и добавить деталь, которую хочешь уточнить.",
        confirm: "Укажи новое условие и закончи фразу словами works for me, если оно подходит.",
        recognize: "Сравни две ситуации из вопроса. Что именно изменилось в них?",
        produce:
            "Вспомни пример из начала занятия. Замени героя и действие своими. Правило — " +
            topic +
            ".",
        transfer: "Сохрани ту же форму, но возьми другую ситуацию. Например, расскажи о знакомом.",
        background:
            "Можно начать с I am interested in и добавить навык, который пригодится в работе.",
        example:
            "Возьми реальную или вымышленную трудность. Начни с In one project и расскажи о своём действии.",
        outcome: "Начни с As a result и опиши, что изменилось после твоего действия.",
    };
    return prompts[d.skill];
}
// The offline demonstration has no translator. Give the meaning of the
// current instruction and leave the full original visible for comparison.
const taskMeaning = {
    request: "Какую просьбу или предложение ты хочешь высказать собеседнику?",
    clarify: "Какое условие ты хочешь уточнить, прежде чем решишь?",
    confirm: "Подходит ли тебе изменившееся условие или ты предложишь другой вариант?",
    recognize: "Какое слово или сочетание в примерах показывает изучаемую форму?",
    produce: "Как ты применишь эту форму в своём предложении на тему вопроса?",
    transfer: "Как ты применишь ту же форму в новой ситуации из вопроса?",
    background: "Как твой интерес или опыт связан с этой должностью?",
    example: "Что именно ты сделал, чтобы решить проблему в конкретной ситуации?",
    outcome: "К какому результату привело твоё действие и как ты это понял?",
};
// An open-ended situation still needs a question about a missing term.
// Keep short noun phrases and indirect questions that omit the question mark.
function asksForDetail(text) {
    return (
        /\?|^(?:and |also )?(?:what|when|where|why|which|how|who|is|are|can|could|will|would|does|do|any)\b|\b(?:wonder(?:ing)?|find out|know|clarify|check|confirm|tell me|ask about|need to know)\b/i.test(
            text
        ) ||
        (tokens(text).length <= 4 &&
            /\b(?:price|cost|time|date|address|availability|fee|size|duration|deposit|hours|included)\b/i.test(
                text
            ))
    );
}
function practicalReply(text) {
    if (/\b(?:fee|price|cost|how much|charge|pay|deposit)\b/i.test(text))
        return "It costs ten euros. We only have a slot tomorrow afternoon. Would that work for you?";
    if (/\b(?:where|location|address|place)\b/i.test(text))
        return "We can meet at the front desk. Would tomorrow afternoon work instead?";
    if (/\b(?:how long|duration|minutes|hours)\b/i.test(text))
        return "It takes about an hour. Would tomorrow afternoon work instead?";
    if (/\b(?:when|day|date|time|available|open|free|slot)\b/i.test(text))
        return "The next time available is tomorrow at three. Would that work for you?";
    return "I need to check that detail. If it works out, could we arrange it for tomorrow afternoon instead?";
}
function detailAnswer(text) {
    if (/\b(?:fee|price|cost|how much|charge|pay|deposit)\b/i.test(text))
        return "For this practice, the price is ten euros.";
    if (/\b(?:where|location|address|place)\b/i.test(text))
        return "For this practice, we can meet at the front desk.";
    if (/\b(?:how long|duration|minutes|hours)\b/i.test(text))
        return "It takes about an hour in this situation.";
    if (/\b(?:morning|afternoon|evening)\b/i.test(text))
        return "We can consider that time as an alternative.";
    if (/\b(?:when|day|date|time|available|open|free|slot)\b/i.test(text))
        return "The next available time is tomorrow at three.";
    return "I do not have that detail in this practice.";
}
// Local practice estimates only the shape of the reply. The live transport
// instead checks meaning against the active criterion in the common planner.
function observedShape(task, text, grammar, topic) {
    if (grammar && !localForm(topic, text)) return false;
    const terms = content(text);
    const isQuestion = asksForDetail(text);
    const clauses = text
        .split(
            /[.!?;]+|\b(?:so|because|if|when|while|and|but|although|since|then|as|which|until|that|therefore)\b/iu
        )
        .filter((part) => tokens(part).length >= 2);
    switch (task.shape) {
        case "question":
            return isQuestion;
        case "reason":
            return (
                clauses.length >= 2 ||
                (terms.length >= 2 && /^(?:because|since|to|for)\b/i.test(text))
            );
        case "recap":
            return new Set(terms).size >= 4 && tokens(text).length >= 7;
        case "pair":
            return clauses.length >= 2 && new Set(terms).size >= 3;
        case "form":
            return grammar && tokens(text).length >= 3;
        case "detail":
            return terms.length >= 1 && tokens(text).length >= 3;
        default:
            return false;
    }
}

// No topic-specific answer keys in full practice. In the disconnected
// version, estimate observable form and conversational links only. The
// semantic judgement belongs to the provider when a live lesson is used.
function estimate(data, task, contrast) {
    const { mode, study, previous, topic, command } = data;
    const text = command.text ?? "";
    const terms = content(text);
    const count = tokens(text).length;
    const context = [topic, previous, study.detail, ...study.practice.recall]
        .filter(Boolean)
        .join(" ");
    const linked = overlap(context, text);
    const speaker = /\b(?:i|we|me|us|my|our|mine|ours)\b/i.test(text);
    const reference =
        /\b(?:it|this|that|them|these|those|instead|then|they|there|another|other)\b/i.test(text);
    const dialogue = /\b(?:you|your|please|can|could|would|may|should|must|shall)\b/i.test(text);
    const subject = linked || speaker || reference || dialogue;
    const grammar = mode === "grammar";
    if (task.shape) {
        if (!observedShape(task, text, grammar, topic)) return false;
        if (grammar || task.shape === "question") return true;
        if (task.shape === "recap") return linked;
        return (
            subject ||
            task.shape === "reason" ||
            (mode === "interview" && (study.skill === "outcome" || /\b[a-z]{3,}ed\b/i.test(text)))
        );
    }
    switch (study.skill) {
        case "recognize":
            return !!contrast && tokens(selectedForm(text)).join(" ") === contrast[0];
        case "produce":
        case "transfer":
            return grammar && localForm(topic, text);
        case "request":
            return (
                terms.length > 0 &&
                (dialogue ||
                    linked ||
                    (speaker && count >= 4) ||
                    (/^(?:a|an|some|\d+)\b/i.test(text) && count <= 8))
            );
        case "clarify":
            return asksForDetail(text) && (terms.length > 0 || count <= 3 || reference);
        case "confirm":
            return subject && terms.length > 0 && !/^(?:what|when|who|why|where)\b/i.test(text);
        case "background":
            return terms.length >= 2 && (linked || (speaker && count >= 6));
        case "example":
            return speaker && terms.length >= 2 && count >= 4;
        case "outcome":
            return terms.length >= 2 && count >= 4 && (subject || /\b[a-z]{3,}ed\b/i.test(text));
        default:
            return false;
    }
}

function simulateStudy(data) {
    const { study: d, topic, command, mode } = data;
    const task = d.practice && practiceTask(mode, d.step);
    const opening = command.kind === "topic";
    const text = command.text ?? "";
    const previous = data.previous ?? "";
    const reply = (
        speech,
        assessment,
        action = speech.endsWith("?") ? "ASK_FOLLOW_UP" : "CONTINUE_DIALOGUE"
    ) => ({
        v: 2,
        speech,
        action,
        boards: [],
        ...(assessment ? { assessment } : {}),
    });
    if (d.assistance) {
        const aid =
            task && !d.query
                ? task.tip
                : d.assistance === "translate" && !d.query
                  ? "Смысл задания в имитации передан кратко. " + taskMeaning[d.skill]
                  : d.query && d.query.kind !== "example"
                    ? explainLanguage(d.query)
                    : d.query?.kind === "example"
                      ? exampleHint(d, topic)
                      : tips[d.skill];
        return reply(
            aid,
            command.kind === "answer" ? { verdict: "unclear" } : undefined,
            "EXPLAIN"
        );
    }
    const grammar = mode === "grammar";
    const contrast = grammar && offlineGrammar(topic);
    const interview = mode === "interview";
    const coaching = d.format === "training";
    const challenging = d.difficulty === "challenging";
    const hotel = /\b(?:hotel|room|accommodation|hostel)\b/i.test(topic);
    const meeting = /\b(?:meeting|appointment|call)\b/i.test(topic);
    const experience =
        d.experience === "lead"
            ? "leading a team"
            : d.experience === "experienced"
              ? "your recent work"
              : d.experience === "junior"
                ? "your first projects"
                : "your interests";
    if (opening) {
        if (contrast) return reply(contrast[1] + " " + contrast[2]);
        if (grammar) throw Error("OFFLINE_RULE");
        if (interview)
            return reply(
                "Welcome to this interview for " +
                    topic +
                    ". " +
                    (challenging
                        ? "How would you connect " +
                          experience +
                          " to a difficult part of this role?"
                        : "How do " +
                          (experience === "your recent work" || experience === "leading a team"
                              ? "you see " + experience + " helping in this role?"
                              : experience + " relate to this role?"))
            );
        return reply(
            hotel
                ? "Welcome to our hotel. What kind of room would you like to book?"
                : meeting
                  ? "Our meeting is set for Monday. What would you like to change?"
                  : "We can practise " + topic + " together. What would you like to arrange?"
        );
    }
    // Local checks are deliberately conservative when the fixture cannot judge a claim.
    const relation = task
        ? { [d.skill]: estimate(data, task, contrast) }
        : {
              recognize: contrast && tokens(selectedForm(text)).join(" ") === contrast[0],
              produce: grammar && localForm(topic, text),
              transfer: grammar && localForm(topic, text),
              example:
                  /\b(?:i|my|we|our)\b/i.test(text) &&
                  /\b(?:[a-z]{3,}ed|(?:over|fore)?saw|(?:re)?built|took|drove|drew|wrote|led|won|got|made|ran|gave|sent|found|taught|set up|chose|sold|did|put|created|manage|organize|lead|design|write|maintain|solve|use|support)\b/i.test(
                      text
                  ),
              outcome:
                  /\b(?:[a-z]{3,}ed|result|change|impact|learnt|faster|less|more|so|grew|dropped|up|down|could|able|now|better|cut|won|found|got|became|understood|\d+)\b/i.test(
                      text
                  ),
              request:
                  /\b(?:(?:i|we)(?:['’]d| would) (?:like|prefer|love)|(?:can|may|could) (?:i|we|you)|would (?:you|it)|is it possible|(?:i|we) (?:want|need|suggest|propose|plan|have to)|let['’]?s|how about|please|shall we|looking for|wondering|hoping|possible to|is there|any chance|available)\b/i.test(
                      text
                  ) &&
                  ((!hotel && !meeting) ||
                      (hotel
                          ? /\b(?:room|book|night|bed|single|double|stay|reservation|hotel)\b/i
                          : /\b(?:meeting|move|day|earlier|later|monday|tuesday|wednesday|thursday|friday|saturday|sunday|tomorrow|afternoon|morning|schedule|postpone|reschedule|instead|time|\d+)\b/i
                      ).test(text)),
              clarify:
                  asksForDetail(text) &&
                  ((!hotel && !meeting) ||
                      (hotel
                          ? /\b(?:room|cost|price|much|included|breakfast|wifi|check|available|time|pay|night)\b/i
                          : /\b(?:meeting|when|where|time|hour|day|place|room|long|start|free|available|work|morning|afternoon|evening|earlier|later|price|cost|fee|much|\d+)\b/i
                      ).test(text)),
              confirm:
                  /\b(?:yes|sure|agreed|works?|suits?|fits?|fine|okay|ok|instead|confirm|accept|deal|great|perfect|sounds? good|(?:can|could|may|shall) (?:we|i)|(?:i|we)(?:['’]ll| would| can| will| prefer| agree| accept| cannot| can['’]?t|['’]d))\b/i.test(
                      text
                  ) &&
                  ((!hotel && !meeting) ||
                      /\b(?:room|double|single|bed|price|pay|night|tomorrow|morning|afternoon|evening|time|instead|four|friday|thursday|two|meeting|another|later|earlier|\d+)\b/i.test(
                          text
                      )),
              background:
                  roleBackground(text, topic) &&
                  (!/\b(?:hobby|hobbies|spare time|free time|on weekends|for fun)\b/i.test(text) ||
                      overlap(text, topic) ||
                      /\b(?:this role|this job|at work|experience|skill|because|so that)\b/i.test(
                          text
                      )) &&
                  /\b(?:like|enjoy|love|interest\w*|study|studied|role|job|want|work\w*|experience|skill\w*|course|learn\w*|help\w*|build|built|draw\w*|drew|teach\w*|taught|team|project\w*|can|good|develop\w*|lead|design\w*|support|customers?|training|manag\w*)\b/i.test(
                      text
                  ),
          };
    const accepted = d.eligible && relation[d.skill] !== false;
    const rubric = {
        relevant: accepted ? "yes" : "no",
        understandable: "yes",
        independent: data.assisted ? "no" : "yes",
        needsClarification: "no",
        grammarCorrect: d.focus ? "no" : grammar && relation[d.skill] === true ? "yes" : "unknown",
        vocabularyCorrect: "unknown",
        levelAppropriate: "unknown",
    };
    const assessment =
        !accepted && !d.focus
            ? { verdict: "unclear" }
            : {
                  verdict: d.focus ? "minor" : "relevant",
                  feedback: d.focus
                      ? "Check the verb form."
                      : "The reply addresses the current question.",
                  rubric,
              };
    if (data.final)
        return reply(
            interview ? "Thank you for your time." : "Thank you for sharing your answer.",
            assessment,
            "FINISH_LESSON"
        );
    const say = (speech) => reply(speech, assessment);
    if (d.practice) {
        const { cue, shape } = task;
        const nextCue = practiceTask(mode, d.step + 1)?.cue;
        if (accepted && nextCue) {
            const response =
                mode === "general" && d.skill === "clarify" ? detailAnswer(text) + " " : "";
            const lead =
                interview && coaching && d.skill === "outcome"
                    ? "Keep the result linked to your action. "
                    : "";
            const followUp =
                mode === "general" && shape === "question"
                    ? nextCue.split(/(?<=[.!]) /).at(-1)
                    : nextCue;
            return say(response + lead + followUp);
        }
        if (accepted && d.next === null)
            return say(
                interview
                    ? "Thank you for your time and for sharing your experience."
                    : grammar
                      ? "Thank you for sharing your final example."
                      : "Thank you for confirming the plan."
            );
        if (!accepted && cue) {
            if (d.format === "simulation")
                return say(
                    d.tries % 2
                        ? cue
                        : "Could you give me a more specific example related to that question?"
                );
            if (data.assisted) return say("Now try on your own. " + cue);
            if (d.focus || (grammar && !localForm(topic, text)))
                return say(
                    "Check the target form in your example. Could you try that sentence again?"
                );
            if (d.tries % 2) return say(cue);
            const clarify = {
                question: "What specific question could you ask to get the missing detail?",
                detail: "Could you give one concrete detail in your own words?",
                reason: "Could you connect your choice to a reason?",
                pair: "Can you connect two different ideas in your example?",
                recap: "Could you bring two of the main details together?",
                form: "Can you change the details and give a new example?",
            };
            return say(clarify[shape] ?? cue);
        }
    }
    if (!accepted) {
        if (d.initiative && interview)
            return say(
                "I can discuss the role in general terms. What would you like to share about your experience?"
            );
        const retry = {
            request: [
                "What do you need in this situation?",
                "Could you ask for a specific change or item?",
            ],
            clarify: [
                "Which detail would you like to ask me about?",
                "Could you ask me a question about the offer?",
            ],
            confirm: [
                "How would you confirm the new option in your own words?",
                "Could you mention the changed detail in your reply?",
            ],
            recognize: contrast && [
                contrast[1] + " Which word or phrase shows " + topic + "?",
                contrast[1] + " " + contrast[2],
            ],
            produce: [
                d.focus === "double comparative"
                    ? "Check how many times you mark the comparison. How would you revise your sentence?"
                    : d.focus === "past time"
                      ? "Check the time of the action. How would you change the verb?"
                      : "Could you make a full sentence of your own using " + topic + "?",
                "Can you use the form in a new sentence about yourself?",
            ],
            transfer: [
                "Could you apply the same form to a different situation?",
                "What other example could you give with a different action?",
            ],
            background: [
                "What interests you about this role?",
                "Which experience is most relevant to this role?",
            ],
            example: [
                "What did you personally do in one situation?",
                "Could you describe a specific action you took?",
            ],
            outcome: [
                "What changed after your action?",
                "What did you learn from that experience?",
            ],
        }[d.skill];
        if (mode === "general" && asksForDetail(text))
            return say(detailAnswer(text) + " " + retry[0]);
        if (d.focus === "future condition")
            return say("Look at the verb after if. Can you use the present form there?");
        if (markedComparison.test(text) && grammar)
            return say("Check how you form the comparison. Can you change the adjective?");
        if (d.focus === "article sound")
            return say("Check the sound after the article. Which article fits that sound?");
        const stem =
            data.assisted && !interview && d.step > 0 ? "Now try a new example on your own. " : "";
        return say(stem + (previous.endsWith(retry[0]) ? retry[1] : retry[0]));
    }
    if (grammar)
        return say(
            d.step === 0
                ? contrast[3]
                : d.step === 1
                  ? contrast[4]
                  : "Thank you for using the form in another situation."
        );
    if (interview) {
        if (d.step === 0)
            return say(
                (coaching ? "A concrete example will make your experience clearer. " : "") +
                    (challenging
                        ? "How did you handle a problem when time was limited?"
                        : "What did you do to solve a problem in one project?")
            );
        if (d.step === 1)
            return say(
                (coaching ? "Now connect your action to its impact. " : "") +
                    (challenging
                        ? "How did you know your solution worked?"
                        : "What was the result of that action?")
            );
        return say("Thank you for describing the outcome. This concludes our interview.");
    }
    if (d.step === 0)
        return say(
            hotel
                ? "We have a room available. What would you like to check before you decide?"
                : meeting
                  ? "I can move the meeting. What would you like to check about the new time?"
                  : "I can offer another option. What would you like to check first?"
        );
    if (d.step === 1) {
        if (hotel)
            return say(
                (/breakfast/i.test(text)
                    ? "Breakfast is included. "
                    : /how much|cost|price/i.test(text)
                      ? "It costs eighty euros per night. "
                      : "Check-in begins at two. ") +
                    "Only a double room is free now. How does that work for you?"
            );
        if (meeting)
            return say(
                (/where|room|place/i.test(text)
                    ? "We can use the small meeting room. "
                    : /how long/i.test(text)
                      ? "We need half an hour. "
                      : "I am free after three. ") +
                    "The team can only meet on Thursday at four. Would that work for you?"
            );
        return say(practicalReply(text));
    }
    if (/\?/.test(text)) {
        const proposed = text.match(
            /\b(?:in the (?:morning|afternoon|evening)|on (?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)|at (?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|noon))\b/i
        )?.[0];
        return say(
            proposed
                ? "We can arrange it " +
                      proposed.toLowerCase() +
                      ". Thanks for suggesting that option."
                : "I can check that alternative. Thanks for telling me what you need."
        );
    }
    return say("Thanks for letting me know what works for you.");
}

export function simulate(data) {
    if (data.study) return simulateStudy(data);
    const goal = JSON.parse(data.goal.slice("FREE_PRACTICE_A2 ".length));
    const { topic, intent, question, word } = goal;
    const reply = (speech, action = "ASK_FOLLOW_UP", assessment) => ({
        v: 2,
        speech,
        action,
        boards: [],
        ...(assessment ? { assessment } : {}),
    });
    if (intent === "open") return reply("Hi! What interests you about " + topic + "?");
    if (goal.query?.kind === "example")
        return reply(
            "Начни с одной детали. Например, расскажи, где это было или с кем. " + question,
            "EXPLAIN"
        );
    if (goal.query)
        return reply(explainLanguage(goal.query) + (question ? " " + question : ""), "EXPLAIN");
    if (intent === "word") {
        const meaning = vocabulary.get(word.toLowerCase());
        return reply(
            word +
                " — " +
                (meaning ?? "не знаю точного перевода в этой имитации") +
                ". " +
                question,
            "EXPLAIN"
        );
    }
    if (intent === "repeat") return reply(question, "EXPLAIN");
    if (data.command.kind === "help") {
        const simple = intent === "simplify";
        const line = simple
            ? "Попробуй выбрать одно слово. Easy or difficult?"
            : intent === "scaffold"
              ? "Начни с того, что тебе нравится. "
              : "Можно ответить коротко, своими словами. ";
        return reply(simple ? line : line + question, "EXPLAIN");
    }
    const text = data.command.text
        .replace(/\b(?:frend|freind)\b/gi, "friend")
        .replace(/\brivr\b/gi, "river");
    const terms = details(text).filter((term) => !functionWord.test(term) && !timeWord.test(term));
    const raw =
        terms.find(
            (t) =>
                !tokens(topic).includes(t) &&
                !/^(?:ride|plan|take|takes|cycle|go|went|walk|run|swim|will|make|bring|often|always|usually|sometimes|near|every|really)$/.test(
                    t
                )
        ) ?? terms[0];
    const focus = raw?.replace(/^([a-z]+)(\d+)$/, (_, letters, n) => letters.toUpperCase() + n);
    const kin = text.match(
        /\bmy (brother|sister|friend|friends|mother|father|dad|mum|mom|cousin|partner|dog)\b/i
    )?.[1];
    const location = placeIn(text);
    const place = location?.noun;
    const related =
        intent === "repaired" ||
        intent === "notice" ||
        intent === "model" ||
        fitsTask(data.practice ?? text, topic, question);
    const rubric = {
        independent: "yes",
        relevant: related ? "yes" : "no",
        understandable: "yes",
        needsClarification: "no",
        grammarCorrect:
            intent === "notice" || intent === "model"
                ? "no"
                : intent === "repaired"
                  ? "yes"
                  : "unknown",
        vocabularyCorrect: "unknown",
        levelAppropriate: "unknown",
    };
    const assessment =
        data.recall && !data.practice
            ? { verdict: "unclear" }
            : {
                  verdict: !related
                      ? "irrelevant"
                      : rubric.grammarCorrect === "no"
                        ? "minor"
                        : "relevant",
                  feedback: data.practice
                      ? '"' + data.practice + '"'
                      : focus
                        ? "A detail about " + focus + "."
                        : "A short reply to the question.",
                  rubric,
              };
    const say = (speech) =>
        reply(speech, speech.endsWith("?") ? "ASK_FOLLOW_UP" : "CONTINUE_DIALOGUE", assessment);
    if (goal.recap && !related)
        return say("How could you connect that to our conversation about " + topic + "?");
    if (goal.closing) {
        if (goal.recap) return say("Thanks for sharing that story about " + topic + ".");
        if (kin) return say("Thanks for sharing that about your " + kin + ".");
        if (place) return say("Thanks for telling me about that place.");
        if (
            /\b(?:at|by|around|before|after)\s+(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|noon|midnight)\b|\b(?:in the|every) (?:morning|afternoon|evening|night)\b/i.test(
                text
            )
        )
            return say("Thanks for sharing when you do that.");
        const preference = text.match(
            /^i (?:like|enjoy|love|prefer) (?:the |a |an )?([a-z ]{2,48})[.!]?$/i
        )?.[1];
        if (preference)
            return say("The " + preference + " sounds interesting. Thanks for sharing that.");
        return say("Thanks for sharing that about " + topic + ".");
    }
    if (goal.conversation) {
        if (!related) return say("How does that connect to " + topic + "?");
        const asked = new Set([question, ...(goal.answered ?? []).map((pair) => pair.question)]);
        // Vary the invitation using the learner's own meaning-bearing span.
        // Never turn a question, a wish or a negated claim into a fact.
        const index = goal.conversation.index;
        const activity = text.match(
            /^(?:i|we) (?:really )?(?:like|love|enjoy|prefer) ([a-z][a-z' -]{2,52})[.!]?$/i
        )?.[1];
        const safe =
            activity && !/\b(?:that|because|if|when|while|not|never|to|but|you)\b/i.test(activity);
        const phrasing = safe ? activity.replace(/\b(?:my|our)\b/gi, "your") : null;
        const latest = text.replace(/[.!]+$/, "");
        const fragment =
            /^(?:only |mostly |usually )?(?:before|after|during|at|near|with|on|by|in|around) [a-z][a-z' -]{1,39}$/i.test(
                latest
            ) && tokens(latest).length <= 6;
        const options = [];
        if (index < 3 && phrasing) options.push("What do you like most about " + phrasing + "?");
        if (index < 3 && fragment && !kin) options.push("What makes that a good choice for you?");
        if (index < 6 && kin && /\bwith my\b/i.test(text))
            options.push("What is it like doing that with your " + kin + "?");
        if (index === 3 && !/\b(?:yesterday|last|ago)\b/i.test(text))
            options.push("When was the last time you did something like that?");
        if (index === 6)
            options.push("Thinking back to " + topic + ", what would you change if you could?");
        if (index === 9) options.push("What else would you like to explore about " + topic + "?");
        const tailored = options.find((q) => !asked.has(q));
        if (tailored) return say(tailored);
        const order = conversationMoves
            .slice(goal.conversation.index)
            .concat(conversationMoves.slice(0, goal.conversation.index));
        const next = order.find(([, cue]) => !asked.has(cue));
        return say(next?.[1] ?? "What would you like to add about that?");
    }
    if (intent === "notice") {
        const { subject, issue } = goal.focus;
        return say(
            issue === "past time"
                ? "Think about the past tense. Can you try the sentence again?"
                : "Check the verb after " + subject + ". Can you try that sentence again?"
        );
    }
    if (intent === "model")
        return say("Try saying it this way. " + goal.model + ". What happens next?");
    if (intent === "repaired")
        return say(
            "You changed the verb. " +
                (kin ? "How often do you do that with your " + kin + "?" : "What happened next?")
        );
    if (initiative(text)) {
        const recalled = recalledAnswer(text, goal);
        if (data.recall) return say(recalled ?? "I am not sure which detail you mean.");
        if (recalled)
            return say(recalled + " What else would you like to share about " + topic + "?");
        if (/\b(?:why|what) do you (?:like|love|enjoy)\b/i.test(text))
            return say("I think the best part would be trying something new. What about you?");
        const personal = /\b(?:you|your)\b/i.test(text);
        if (!personal) return say("I don't know enough to answer that here. What do you think?");
        const remembered = goal.detail?.match(/\b(?:by|along|near|at|in) (?:a|the) [a-z]+/i)?.[0];
        if (/\b(?:where|place)\b/i.test(text))
            return say("I'd choose a quiet place outside. Do you prefer busy or quiet places?");
        if (/\b(?:when|time)\b/i.test(text))
            return say("I'd choose the morning. What time works for you?");
        return say(
            "I'd try it with a friend. " +
                (remembered
                    ? "What do you enjoy " + remembered.toLowerCase() + "?"
                    : "Would you prefer to do it alone?")
        );
    }
    const mixed = text.match(
        /(?:^|\s)(парк(?:е|а)?|рек[аиуе]|лес[ау]?|озер[аоу]|друг(?:ом)?|тихо)(?:[.!? ]|$)/iu
    );
    if (mixed) {
        const meaning = [
            [/^парк/iu, "park"],
            [/^рек/iu, "river"],
            [/^лес/iu, "forest"],
            [/^озер/iu, "lake"],
            [/^друг/iu, "friend"],
            [/^тихо/iu, "quiet"],
        ].find(([pattern]) => pattern.test(mixed[1]))[1];
        return reply(
            "Do you mean " +
                (meaning === "quiet"
                    ? "quiet"
                    : meaning === "friend"
                      ? "a friend"
                      : "the " + meaning) +
                "?",
            "ASK_FOLLOW_UP",
            { verdict: "unclear" }
        );
    }
    if (/^(?:sometimes|often|rarely|usually|every (?:day|week|weekend))[.!]?$/i.test(text))
        return say("When was the last time you did that?");
    if (
        /^(?:it['’]?s|it is|that['’]?s|that is) (?:really |very )?(?:fun|great|nice|cool|good|exciting)[.!]?$/i.test(
            text
        )
    )
        return say("What part do you enjoy most about it?");
    if (
        /\b(?:at|by|around|before|after)\s+(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|noon|midnight)\b/i.test(
            text
        )
    )
        return say("Why does that time work for you?");
    if (!focus && !/^(?:yes|no|sure|yeah)/i.test(text))
        return reply("Could you explain that in another way?", "ASK_FOLLOW_UP", {
            verdict: "unclear",
        });
    function follow() {
        if (!related) return "How does that connect to " + topic + "?";
        if (/^(?:yes|no|sure|yeah)[.!]?$/i.test(text)) return "What makes you feel that way?";
        if (place && /\bquiet\b/i.test(text))
            return "The " + place + " sounds peaceful. Do you go there alone or with someone?";
        if (/\bwhen (?:it|we|i)\b/i.test(text)) return "What do you enjoy most about that?";
        if (kin && /\bwith\b/i.test(text)) return "What do you enjoy doing with your " + kin + "?";
        if (/^(?:the|a|an) \w+[.!]?$/i.test(text))
            return "What would you like to do at " + text.replace(/[.!?]/g, "").toLowerCase() + "?";
        if (/\bbecause\b/i.test(text)) {
            if (/^[a-z]+\d+/i.test(text)) return "What else do you like about the " + focus + "?";
            return "Can you give me an example of that?";
        }
        if (/\bwill\b/i.test(text))
            return /\bwith\b/i.test(text)
                ? "What would you like to do together next?"
                : "What else do you need for that?";
        if (/\bwant\b/i.test(text)) return "Who could join you for that?";
        if (kin) return "What do you like doing with your " + kin + "?";
        if (place) return "What do you like about that place?";
        if (/\b(?:make|made|build|built|paint|painted|create|created)\b/i.test(text))
            return "How long does it take to do that?";
        if (/\b(?:riding|ride|walking|walk|playing|swimming)\b/i.test(text))
            return "How often do you do that?";
        if (/\b(?:every|sometimes|usually|on|morning|evening)\b/i.test(text))
            return "Why does that time work for you?";
        if (/\b(?:not|never|don't|do not|wouldn't)\b[^.!?]*\balone\b/i.test(text))
            return "Who do you prefer to go with?";
        if (/\balone\b/i.test(text)) return "What do you enjoy about being alone?";
        if (/\b(?:ride|go|walk|run|swim|cycle|play|take)\b/i.test(text))
            return "What do you like most about it?";
        if (/\b(?:quiet|fast|slow|beautiful|easy|difficult)\b/i.test(text))
            return "What makes it feel that way?";
        return "What do you like about " + (focus ?? topic) + "?";
    }
    const speech = follow();
    return say(speech === question ? "What would you like to try next?" : speech);
}
simulate.topicIssue = (course, topic) =>
    course.mode === "grammar" && !offlineGrammar(topic)
        ? "Для этого правила в имитации пока нет контраста. Выбери один из предложенных вариантов."
        : undefined;

// ARCHITECT: The browser supplies only a course and learner actions. It
// cannot select an upstream transport, and no credentials are needed.
export function previewLesson(course, length = "drill") {
    return practiceLesson(
        "",
        {
            topicIssue: simulate.topicIssue,
            async generate({ prepared }) {
                const data = JSON.parse(prepared.generation.messages[1].content);
                return {
                    raw: JSON.stringify(simulate(data)),
                    meter: { inputTokens: 0, outputTokens: 0, estimatedUsd: 0 },
                };
            },
        },
        course,
        length
    );
}

export function fullLesson(course) {
    return previewLesson(course, "lesson");
}
