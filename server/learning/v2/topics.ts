import type { Level } from "./public.ts";

export type Localized = readonly [en: string, ru: string, es: string];
type SpeakingTask = readonly [topic: string, opening: string, objective: Localized];
type CatalogTopic = {
    id: string;
    label: Localized;
    tags: readonly string[];
    tasks: readonly [SpeakingTask, SpeakingTask, SpeakingTask];
};

export const speakingTopics: readonly CatalogTopic[] = [
    {
        id: "cafe",
        label: ["At a café", "В кафе", "En una cafetería"],
        tags: [
            "travel",
            "food",
            "roleplay",
            "polite requests",
            "countable nouns",
            "кафе",
            "cafetería",
        ],
        tasks: [
            [
                "Ordering a snack and a drink",
                "You're at a café. What would you like to eat and drink?",
                [
                    "Order with I'd like and ask the price.",
                    "Сделайте заказ с I'd like и спросите цену.",
                    "Pide con I'd like y pregunta el precio.",
                ],
            ],
            [
                "Checking ingredients and changing a café order",
                "You need a dairy-free lunch. What would you ask the server about the soup?",
                [
                    "Ask about ingredients and request a substitution.",
                    "Уточните состав блюда и попросите заменить ингредиент.",
                    "Pregunta por los ingredientes y pide un cambio.",
                ],
            ],
            [
                "Resolving a disputed café bill",
                "The bill includes items your group didn't order. How would you raise the issue with the manager?",
                [
                    "Challenge the bill tactfully and propose a fair resolution.",
                    "Тактично оспорьте счёт и предложите справедливое решение.",
                    "Cuestiona la cuenta con tacto y propón una solución justa.",
                ],
            ],
        ],
    },
    {
        id: "directions",
        label: ["Getting around town", "Ориентирование в городе", "Moverse por la ciudad"],
        tags: [
            "travel",
            "transport",
            "city",
            "roleplay",
            "directions",
            "prepositions of place",
            "транспорт",
            "transporte",
        ],
        tasks: [
            [
                "Asking for directions to the station",
                "You're lost. How would you ask someone where the station is?",
                [
                    "Ask for directions and check one landmark.",
                    "Спросите дорогу и уточните один ориентир.",
                    "Pide indicaciones y confirma un punto de referencia.",
                ],
            ],
            [
                "Planning an alternate route across town",
                "The metro line is closed. How would you get to the museum before it closes?",
                [
                    "Compare two routes and explain your choice.",
                    "Сравните два маршрута и обоснуйте выбор.",
                    "Compara dos rutas y explica cuál elegirías.",
                ],
            ],
            [
                "Proposing a change to the city bus network",
                "A bus route serves few riders but reaches two isolated neighborhoods. What would you recommend?",
                [
                    "Weigh access against cost and defend a compromise.",
                    "Сопоставьте доступность и затраты и обоснуйте компромисс.",
                    "Sopesa la accesibilidad y el coste y defiende un acuerdo.",
                ],
            ],
        ],
    },
    {
        id: "hotel",
        label: ["Staying at a hotel", "Проживание в отеле", "Alojarse en un hotel"],
        tags: [
            "travel",
            "accommodation",
            "roleplay",
            "polite requests",
            "booking",
            "отель",
            "hotel",
        ],
        tasks: [
            [
                "Checking in at a hotel",
                "You're at reception. What would you say to check in?",
                [
                    "Give your booking details and ask about breakfast.",
                    "Назовите данные бронирования и спросите о завтраке.",
                    "Da los datos de la reserva y pregunta por el desayuno.",
                ],
            ],
            [
                "Asking for a different hotel room",
                "Your hotel room is noisy. How would you ask reception for a different room?",
                [
                    "Describe a problem and politely request another room.",
                    "Опишите проблему и вежливо попросите другой номер.",
                    "Describe el problema y pide otra habitación con cortesía.",
                ],
            ],
            [
                "Negotiating a remedy for a hotel booking error",
                "The hotel can't honor your prepaid booking and offers a distant room. How would you negotiate?",
                [
                    "State your priorities and negotiate a concrete remedy.",
                    "Обозначьте приоритеты и договоритесь о конкретном решении.",
                    "Expón tus prioridades y negocia una solución concreta.",
                ],
            ],
        ],
    },
    {
        id: "weekend",
        label: ["Making weekend plans", "Планы на выходные", "Planes para el fin de semana"],
        tags: [
            "friends",
            "outdoors",
            "hobbies",
            "roleplay",
            "invitations",
            "future forms",
            "выходные",
            "fin de semana",
        ],
        tasks: [
            [
                "Inviting a friend to the park",
                "You'd like to go to the park on Saturday. How would you invite a friend?",
                [
                    "Make an invitation and agree on a time and place.",
                    "Пригласите друга и согласуйте время и место.",
                    "Invita a un amigo y acuerda la hora y el lugar.",
                ],
            ],
            [
                "Choosing a weekend activity with friends",
                "One friend suggests a museum, another a hike. What would you suggest?",
                [
                    "Compare plans and suggest a fallback for bad weather.",
                    "Сравните планы и предложите запасной вариант на случай дождя.",
                    "Compara los planes y propón una alternativa si llueve.",
                ],
            ],
            [
                "Planning a weekend outing for a group with conflicting needs",
                "Your friends have different budgets and one needs step-free access. How would you plan the outing?",
                [
                    "Elicit priorities and make a plan that accommodates the group.",
                    "Выясните приоритеты и предложите план с учётом потребностей группы.",
                    "Averigua las prioridades y propón un plan para todo el grupo.",
                ],
            ],
        ],
    },
    {
        id: "project",
        label: ["A project update", "Новости о проекте", "Avances de un proyecto"],
        tags: [
            "work",
            "business",
            "meetings",
            "technology",
            "project management",
            "status updates",
            "present perfect",
            "работа",
            "trabajo",
        ],
        tasks: [
            [
                "Giving a short update about a task",
                "Your teammate asks what you're doing today. What's your task?",
                [
                    "Name the task and say when it will be ready.",
                    "Назовите задачу и срок её выполнения.",
                    "Di cuál es tu tarea y cuándo estará lista.",
                ],
            ],
            [
                "Reporting a project delay at a team meeting",
                "Testing is taking longer than planned. What will you tell the team about the delay?",
                [
                    "Summarize progress, explain a blocker and propose a next step.",
                    "Кратко опишите прогресс, объясните причину задержки и предложите следующий шаг.",
                    "Resume los avances, explica el obstáculo y propone el siguiente paso.",
                ],
            ],
            [
                "Briefing stakeholders on a project at risk",
                "You can keep the deadline or the full feature set. How would you brief the stakeholders?",
                [
                    "Communicate uncertainty and defend a time or scope trade-off.",
                    "Объясните, что пока неизвестно, и обоснуйте выбор между сроком и объёмом работ.",
                    "Explica la incertidumbre y defiende un ajuste de plazo o alcance.",
                ],
            ],
        ],
    },
    {
        id: "feedback",
        label: ["Giving feedback", "Обратная связь", "Dar comentarios"],
        tags: [
            "work",
            "meetings",
            "teamwork",
            "discussion",
            "feedback",
            "hedging",
            "обратная связь",
            "trabajo en equipo",
        ],
        tasks: [
            [
                "Giving feedback on a class poster",
                "A classmate shows you a poster. What do you like about it?",
                [
                    "Say what you like and suggest one simple change.",
                    "Скажите, что вам нравится, и предложите одно изменение.",
                    "Di qué te gusta y sugiere un cambio sencillo.",
                ],
            ],
            [
                "Suggesting an improvement to a teammate's presentation",
                "The presentation contains useful details but the main point is hard to find. What feedback would you give?",
                [
                    "Give specific feedback and soften a suggestion.",
                    "Дайте конкретную обратную связь и смягчите формулировку совета.",
                    "Da comentarios concretos y formula una sugerencia con tacto.",
                ],
            ],
            [
                "Addressing a pattern of missed commitments in a team",
                "A colleague regularly misses handoffs, and the rest of the team has to catch up. How would you discuss it?",
                [
                    "Describe the impact, invite their perspective and agree on a change.",
                    "Опишите последствия, выслушайте коллегу и договоритесь об изменении.",
                    "Explica el impacto, escucha a la otra persona y acuerda un cambio.",
                ],
            ],
        ],
    },
    {
        id: "tools",
        label: [
            "Choosing a digital tool",
            "Выбор цифрового инструмента",
            "Elegir una herramienta digital",
        ],
        tags: [
            "technology",
            "work",
            "discussion",
            "comparisons",
            "comparatives",
            "технологии",
            "tecnología",
        ],
        tasks: [
            [
                "Describing a favorite app",
                "What app do you use every day? What do you do with it?",
                [
                    "Describe what an app does and give one reason to use it.",
                    "Расскажите, что делает приложение и почему вы им пользуетесь.",
                    "Describe qué hace una aplicación y da un motivo para usarla.",
                ],
            ],
            [
                "Comparing tools for a team calendar",
                "Your team needs a shared calendar. Would you choose a simpler tool or one with more features?",
                [
                    "Compare features and recommend a tool for the team.",
                    "Сравните возможности и порекомендуйте инструмент команде.",
                    "Compara las funciones y recomienda una herramienta para el equipo.",
                ],
            ],
            [
                "Evaluating a digital tool for an organization",
                "A new scheduling tool could save staff time but requires extensive customer data. How would you evaluate it?",
                [
                    "Weigh productivity and privacy concerns and defend a decision.",
                    "Сопоставьте экономию времени и риски для конфиденциальности и обоснуйте решение.",
                    "Sopesa la productividad y la privacidad y defiende tu decisión.",
                ],
            ],
        ],
    },
    {
        id: "story",
        label: ["Telling a story", "Рассказ о событии", "Contar una historia"],
        tags: [
            "stories",
            "film",
            "reading",
            "storytelling",
            "past tense",
            "past simple",
            "истории",
            "historias",
        ],
        tasks: [
            [
                "Telling a friend about yesterday",
                "What did you do after lunch yesterday?",
                [
                    "Describe two events in the past and put them in order.",
                    "Расскажите о двух событиях в прошлом в нужном порядке.",
                    "Cuenta dos hechos del pasado y ponlos en orden.",
                ],
            ],
            [
                "Retelling an unexpected moment from a film or book",
                "Think of a story with a surprise. What was happening just before the surprise?",
                [
                    "Set the scene, describe the turning point and explain your reaction.",
                    "Опишите обстановку, поворотный момент и свою реакцию.",
                    "Presenta la escena, cuenta el giro y explica tu reacción.",
                ],
            ],
            [
                "Retelling the same incident from different perspectives",
                "Two characters remember the same event differently. How would each tell the story?",
                [
                    "Shift perspective and signal where each account is uncertain.",
                    "Смените точку зрения и покажите, в чём каждый рассказчик сомневается.",
                    "Cambia de perspectiva e indica qué dudas tiene cada narrador.",
                ],
            ],
        ],
    },
];

const levelBand = { A1: 0, A2: 0, B1: 1, B2: 1, C1: 2, C2: 2 } as const;

const levelFocus: Record<Level, Localized> = {
    A1: ["Use short phrases.", "Используйте короткие фразы.", "Usa frases breves."],
    A2: [
        "Ask a follow-up question.",
        "Задайте уточняющий вопрос.",
        "Haz una pregunta de seguimiento.",
    ],
    B1: [
        "Organize your response in two steps.",
        "Разделите ответ на две части.",
        "Organiza tu respuesta en dos pasos.",
    ],
    B2: [
        "Develop your response with a specific detail.",
        "Дополните ответ конкретной деталью.",
        "Desarrolla tu respuesta con un detalle concreto.",
    ],
    C1: [
        "Acknowledge another perspective.",
        "Учтите другую точку зрения.",
        "Reconoce otro punto de vista.",
    ],
    C2: [
        "State where your conclusion might change.",
        "Укажите, при каких условиях изменится ваш вывод.",
        "Indica en qué condiciones cambiaría tu conclusión.",
    ],
};

export function normalizeTopic(value: string) {
    return value
        .normalize("NFC")
        .toLowerCase()
        .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
        .trim();
}

export function matchesTopic(entry: CatalogTopic, value?: string) {
    const key = normalizeTopic(value ?? "");
    return [entry.id, ...entry.label, ...entry.tasks.map(([topic]) => topic)].some(
        (alias) => normalizeTopic(alias) === key
    );
}

export function speakingTask(entry: CatalogTopic, level: Level) {
    const [topic, opening, [en, ru, es]] = entry.tasks[levelBand[level]];
    const [focusEn, focusRu, focusEs] = levelFocus[level];
    return {
        topic,
        opening,
        summary: [en, ru, es] as const,
        objective: [`${en} ${focusEn}`, `${ru} ${focusRu}`, `${es} ${focusEs}`] as const,
    };
}

export function findSpeakingTopic(topic: string, level: Level) {
    const entry = speakingTopics.find((item) => matchesTopic(item, topic));
    if (!entry) return undefined;
    const task = speakingTask(entry, level);
    return { ...task, objective: task.objective[0] };
}
