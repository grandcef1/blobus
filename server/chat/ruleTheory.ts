import type { PlanLocale } from "./lessonPlan.ts";

export type RuleTheory = {
    readonly explanation: string;
    readonly formula: string;
    readonly examples: string[];
};

type Localized = readonly [en: string, ru: string, es: string];
const AT = { en: 0, ru: 1, es: 2 } as const;

interface RuleGuide {
    readonly topic?: string;
    readonly match: RegExp;
    readonly explanation: Localized;
    readonly formula: string;
    readonly examples: readonly string[];
    readonly frames: readonly string[];
}

const GUIDES: readonly RuleGuide[] = [
    {
        topic: "Passive voice",
        match: /passive|пассив|страдательн|voz pasiva/i,
        explanation: [
            "Use the passive when the thing receiving an action matters more than who does it. Change be to show the time; keep the main verb in its past participle form. With a modal, use modal + be + past participle.",
            "Пассив нужен, когда важнее предмет действия, чем тот, кто его делает. Время показывает be, а основной глагол стоит в третьей форме. После модального глагола: modal + be + третья форма.",
            "La pasiva destaca lo que recibe la acción. Be indica el tiempo; el verbo principal va en participio. Con un modal: modal + be + participio.",
        ],
        formula: "am / is / are / was / were + past participle; modal + be + past participle",
        examples: [
            "The tickets are checked at the entrance.",
            "The door was closed at six.",
            "The form must be signed.",
        ],
        frames: [
            "The ___ is checked every day.",
            "The ___ was closed yesterday.",
            "The ___ must be checked.",
        ],
    },
    {
        topic: "Mixed conditionals",
        match: /mixed conditional|смешанн.*услов|condicionales mixtas/i,
        explanation: [
            "Connect an unreal past cause to an imagined result now. The if-part says what did not happen; would says how things would be different now.",
            "Связываем нереальное условие в прошлом с результатом сейчас. После if — то, чего не случилось; после would — что было бы иначе сейчас.",
            "Une una condición irreal del pasado con un resultado imaginado ahora. La parte con if cuenta lo que no pasó; would expresa cómo sería el presente.",
        ],
        formula: "If + had + past participle, would + base verb",
        examples: ["If I had booked earlier, I would have a seat now."],
        frames: ["If I had ___, I would ___ now."],
    },
    {
        topic: "Third conditional",
        match: /third conditional|треть.*услов|tercera condicional/i,
        explanation: [
            "Imagine a different past: something did not happen, so its possible result did not happen either.",
            "Представляем другое прошлое: условие не выполнилось, поэтому возможный результат тоже не наступил.",
            "Imagina un pasado distinto: la condición no se cumplió y su posible resultado tampoco ocurrió.",
        ],
        formula: "If + had + past participle, would have + past participle",
        examples: ["If I had left earlier, I would have caught the train."],
        frames: ["If I had ___, I would have ___."],
    },
    {
        topic: "Conditionals",
        match: /conditional|условн|condicional/i,
        explanation: [
            "For a real future possibility, use if + present and will + verb. For an imagined or unlikely situation, use if + past and would + verb. Don't put will in the if-part.",
            "Для реальной возможности в будущем: if + настоящее время, затем will + глагол. Для воображаемой или маловероятной ситуации: if + прошедшее, затем would + глагол. После if не ставим will.",
            "Para una posibilidad futura real: if + presente y will + verbo. Para algo imaginario o poco probable: if + pasado y would + verbo. No uses will tras if.",
        ],
        formula: "If + Present Simple, will + verb; if + Past Simple, would + verb",
        examples: ["If I arrive early, I will get a seat.", "If I had more time, I would walk."],
        frames: ["If I ___, I will ___.", "If I ___, I would ___."],
    },
    {
        topic: "Articles",
        match: /articles|артикл|artículos/i,
        explanation: [
            "Use a/an for one countable thing when it is first mentioned. Use an before a vowel sound. Use the when both people know which thing you mean. Plurals and uncountable nouns usually have no article when you speak generally.",
            "A/an — один исчисляемый предмет, о котором говорим впервые. An ставим перед гласным звуком. The — когда собеседнику понятно, какой именно предмет. Во множественном числе и с неисчисляемыми словами при общем значении артикля обычно нет.",
            "A/an presenta una cosa contable por primera vez; an va ante un sonido vocálico. The indica algo que ambos pueden identificar. Para hablar en general, los plurales y los incontables suelen ir sin artículo.",
        ],
        formula: "a ticket; an apple; the ticket we booked; water / tickets in general",
        examples: ["I need a ticket.", "The ticket is on the desk.", "Water is important."],
        frames: ["I need a ___.", "The ___ is here.", "I can see an ___."],
    },
    {
        topic: "Modal verbs",
        match: /^(?!.*\bcan\b).*(?:modal|модальн|модал[ьы]|modales|\bshould\b|\bmust\b|have to)/i,
        explanation: [
            "Should gives advice; must and have to express a requirement. Use the base verb after should and must. Mustn't means something is forbidden; don't have to means it isn't necessary.",
            "Should — совет, must и have to — необходимость. После should и must нужна начальная форма без to. Mustn't — запрещено, don't have to — необязательно.",
            "Should da un consejo; must y have to expresan obligación. Tras should y must usa el verbo sin to. Mustn't significa prohibición; don't have to, que no hace falta.",
        ],
        formula: "should / must + base verb; have to + base verb",
        examples: [
            "You should check the time.",
            "We must show our tickets.",
            "You don't have to wait.",
        ],
        frames: ["You should ___.", "We must ___.", "You don't have to ___."],
    },
    {
        topic: "Can",
        match: /\bcan\b/i,
        explanation: [
            "Can describes ability or asks for help. Use the base verb after can; don't add -s. For a question put can first; for a negative use can't.",
            "Can — умение или просьба. После can ставим начальную форму без to и без -s. В вопросе can идёт в начало, в отрицании используем can't.",
            "Can expresa capacidad o una petición. Le sigue el verbo sin to ni -s. En preguntas va al principio; para negar se usa can't.",
        ],
        formula: "can / can't + base verb; Can + subject + base verb?",
        examples: ["I can help.", "She can't come.", "Can you check this?"],
        frames: ["I can ___.", "She can't ___.", "Can you ___?"],
    },
    {
        topic: "To be",
        match: /\bto be\b|\bam.?is.?are\b/i,
        explanation: [
            "Use am with I, is with he/she/it, and are with you/we/they. Add not to make a negative. To ask a question, put am/is/are before the person; don't use do.",
            "С I используем am, с he/she/it — is, с you/we/they — are. Для отрицания добавляем not. В вопросе ставим am/is/are перед подлежащим; do не нужен.",
            "Con I usa am; con he/she/it, is; con you/we/they, are. Añade not para negar. En preguntas pon am/is/are delante del sujeto, sin do.",
        ],
        formula: "I am; he / she / it is; you / we / they are",
        examples: ["I am ready.", "She isn't here.", "Are you ready?"],
        frames: ["I am ___.", "She isn't ___.", "Are you ___?"],
    },
    {
        match: /present perfect continuous/i,
        explanation: [
            "Use this for an activity that started earlier and is still happening, or has just stopped. For says how long; since says when it started.",
            "Так говорим о действии, которое началось раньше и ещё продолжается или только что закончилось. For — сколько времени, since — с какого момента.",
            "Se usa para una actividad que empezó antes y sigue ahora o acaba de terminar. For indica cuánto tiempo; since, desde cuándo.",
        ],
        formula: "have / has + been + verb-ing",
        examples: ["I have been waiting for ten minutes.", "She has been working since nine."],
        frames: ["I have been ___ for ten minutes.", "She has been ___ since nine."],
    },
    {
        match: /past simple.*present perfect|present perfect.*past simple/i,
        explanation: [
            "Use Past Simple when you say when a finished event happened. Use Present Perfect for its result now, without a finished past time.",
            "Past Simple — событие в законченное время: вчера, в прошлом году. Present Perfect — важен результат сейчас, без указания законченного времени.",
            "Past Simple sitúa un hecho en un momento pasado terminado. Present Perfect destaca su resultado ahora, sin un tiempo pasado terminado.",
        ],
        formula: "yesterday: verb-ed / past form; now: have / has + past participle",
        examples: ["I sent the form yesterday.", "I have already sent the form."],
        frames: ["Yesterday, I ___. Now I have already ___."],
    },
    {
        match: /present perfect/i,
        explanation: [
            "Use this when a past action matters now. Just means a moment ago; already means before now; yet means up to now in questions and negatives. Put just/already after have or has, and yet at the end. The past participle is the third verb form: do → done, go → gone.",
            "Так говорим о прошлом действии, когда важен результат сейчас. Just — только что, already — уже, yet — ещё в отрицаниях и уже в вопросах. Just/already ставим после have или has, yet — в конце. Третья форма глагола: do → done, go → gone.",
            "Se usa cuando una acción pasada importa ahora. Just significa acabar de; already, ya; yet, todavía en negativas y ya en preguntas. Just/already van tras have o has; yet, al final. El participio es la tercera forma: do → done, go → gone.",
        ],
        formula: "I / you / we / they + have; he / she / it + has; have / has + past participle",
        examples: [
            "I have just finished.",
            "She has already left.",
            "Have you eaten yet?",
            "I haven't eaten yet.",
        ],
        frames: [
            "I have just ___.",
            "She has already ___.",
            "Have you ___ yet?",
            "I haven't ___ yet.",
        ],
    },
    {
        match: /past continuous/i,
        explanation: [
            "Past Continuous shows an action in progress in the past. Past Simple shows a shorter event that happened during it.",
            "Past Continuous — действие, которое длилось в прошлом. Past Simple — короткое событие на его фоне.",
            "Past Continuous describe una acción en curso en el pasado. Past Simple describe un hecho más breve que ocurrió durante ella.",
        ],
        formula: "was / were + verb-ing; when + Past Simple",
        examples: ["I was waiting when she called."],
        frames: ["I was ___ when ___.", "We were ___ when ___."],
    },
    {
        match: /present simple.*present continuous|present continuous.*present simple/i,
        explanation: [
            "Present Simple describes habits. Present Continuous describes what is happening now. Add -s with he, she, it in Present Simple.",
            "Present Simple — привычки. Present Continuous — то, что происходит сейчас. В Present Simple с he, she, it добавляем -s.",
            "Present Simple expresa hábitos; Present Continuous, lo que pasa ahora. Con he, she, it se añade -s en Present Simple.",
        ],
        formula: "usually: verb / verb-s; now: am / is / are + verb-ing",
        examples: ["I usually walk, but today I am taking the bus."],
        frames: ["I usually ___, but now I am ___."],
    },
    {
        match: /present continuous/i,
        explanation: [
            "Use am, is or are and a verb ending in -ing for something happening now. The same form can describe a future arrangement with a time or place agreed.",
            "Для действия сейчас нужны am, is или are и глагол с -ing. Этой же формой можно говорить о будущей договорённости с согласованным временем или местом.",
            "Para algo que sucede ahora, usa am, is o are y el verbo con -ing. También sirve para una cita futura ya acordada.",
        ],
        formula: "I am; he / she / it is; you / we / they are + verb-ing",
        examples: ["She is checking the tickets now.", "We are meeting at six tomorrow."],
        frames: ["I am ___ now.", "She is ___ now.", "We are ___ now."],
    },
    {
        match: /past simple/i,
        explanation: [
            "Use this for a finished past event. Regular verbs end in -ed; irregular verbs have a past form. After did or didn't, use the base verb.",
            "Так говорим о законченном событии в прошлом. У правильных глаголов добавляем -ed, у неправильных берём форму прошедшего времени. После did и didn't нужна начальная форма.",
            "Se usa para un hecho pasado terminado. Los verbos regulares llevan -ed; los irregulares tienen otra forma. Tras did o didn't se usa el infinitivo sin to.",
        ],
        formula: "verb-ed / past form; did + subject + base verb?; didn't + base verb",
        examples: ["I checked the time.", "She went home.", "Did you call?"],
        frames: ["Yesterday, I ___.", "Did you ___ yesterday?", "I didn't ___ yesterday."],
    },
    {
        match: /present simple/i,
        explanation: [
            "Use this for habits and facts. Add -s with he, she, it. In questions and negatives use do/does and the base verb.",
            "Так говорим о привычках и фактах. С he, she, it добавляем -s. В вопросах и отрицаниях нужны do/does и начальная форма глагола.",
            "Se usa para hábitos y hechos. Añade -s con he, she, it. En preguntas y negativas, usa do/does y el infinitivo sin to.",
        ],
        formula: "I / you / we / they + verb; he / she / it + verb-s; do / does + base verb",
        examples: [
            "I check the time every day.",
            "She checks the time.",
            "Does she check the time?",
        ],
        frames: ["I usually ___.", "She usually ___.", "Do you usually ___?"],
    },
    {
        match: /there is|there are/i,
        explanation: [
            "Use there is to say one thing exists in a place; there are for more than one. Add not for a negative; put is/are first for a question.",
            "There is — где-то есть один предмет, there are — несколько. Для отрицания добавляем not, для вопроса ставим is/are в начало.",
            "There is indica que hay una cosa; there are, varias. Añade not para negar y pon is/are al principio para preguntar.",
        ],
        formula: "there is + one thing; there are + several things",
        examples: ["There is a desk near the door.", "Are there any seats?"],
        frames: ["There is ___ here.", "There are ___ here.", "Is there ___ here?"],
    },
];

export function ruleTheory(rule: string, locale: PlanLocale): RuleTheory | null {
    const guide = GUIDES.find(({ match }) => match.test(rule));
    return guide === undefined
        ? null
        : {
              explanation: guide.explanation[AT[locale]],
              formula: guide.formula,
              examples: [...guide.examples],
          };
}

export function rulePractice(
    rule: string,
    locale: PlanLocale,
    turn: number,
    goal: string
): {
    readonly task: string;
    readonly example: string;
} | null {
    const guide = GUIDES.find(({ match }) => match.test(rule));
    if (guide === undefined) return null;
    const offset = Math.max(0, Math.floor(turn) - 1);
    const frame = guide.frames[offset % guide.frames.length]!;
    const topic =
        guide.topic ??
        rule
            .match(/(?:present|past) (?:perfect(?: continuous)?|simple|continuous)/gi)
            ?.join(" / ") ??
        "there is / there are";
    const instructions: readonly Localized[] = [
        [
            `Choose an action to ${goal} and describe it.`,
            `Выберите действие, чтобы ${goal}, и опишите его.`,
            `Elige una acción para ${goal} y descríbela.`,
        ],
        [
            `Give a new detail as you try to ${goal}.`,
            `Добавьте новую деталь: вы пытаетесь ${goal}.`,
            `Añade un detalle nuevo mientras intentas ${goal}.`,
        ],
        [
            `Write a short exchange as you try to ${goal}.`,
            `Составьте короткий диалог: вы пытаетесь ${goal}.`,
            `Escribe un diálogo breve mientras intentas ${goal}.`,
        ],
        [
            `Describe a problem as you try to ${goal}.`,
            `Опишите затруднение: вы пытаетесь ${goal}.`,
            `Describe un problema mientras intentas ${goal}.`,
        ],
        [
            `Describe another way to ${goal}.`,
            `Опишите другой способ ${goal}.`,
            `Describe otra manera de ${goal}.`,
        ],
        [
            `Finish this part of the scene: ${goal}.`,
            `Завершите эту часть сцены: ваша задача — ${goal}.`,
            `Termina esta parte de la escena: tu objetivo es ${goal}.`,
        ],
    ];
    const instruction = instructions[offset % instructions.length]![AT[locale]];
    const task =
        instruction +
        " " +
        [
            `Use ${topic}. Start with: ${frame}`,
            `Используйте ${topic}. Начало: ${frame}`,
            `Usa ${topic}. Empieza así: ${frame}`,
        ][AT[locale]];
    return { task, example: guide.examples[offset % guide.examples.length]! };
}
