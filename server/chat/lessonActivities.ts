import type { LessonLevel, LessonMode, PlanLocale } from "./lessonPlan.ts";

type Localized = readonly [en: string, ru: string, es: string];
type SceneBeats = readonly [opening: Localized, change: Localized, resolution: Localized];

const LOCALE_INDEX = { en: 0, ru: 1, es: 2 } as const;
const TURNS_PER_BEAT = 6;

const SCENE_BEATS: Readonly<Record<string, SceneBeats>> & { readonly airport: SceneBeats } = {
    airport: [
        ["You are at the airport.", "Вы в аэропорту.", "Estás en el aeropuerto."],
        ["Your flight is late.", "Ваш рейс задержали.", "Tu vuelo lleva retraso."],
        [
            "Your gate is open now.",
            "Ваш выход на посадку открыт.",
            "Tu puerta de embarque ya está abierta.",
        ],
    ],
    "call-centre": [
        [
            "A customer calls for help.",
            "Клиент звонит и просит помочь.",
            "Un cliente llama para pedir ayuda.",
        ],
        ["The customer calls again.", "Клиент снова звонит.", "El cliente vuelve a llamar."],
        ["You have one more minute.", "У вас осталась одна минута.", "Te queda un minuto."],
    ],
    "rush-cafe": [
        ["The café is full.", "В кафе нет свободных мест.", "La cafetería está llena."],
        ["A table is free now.", "Освободился столик.", "Ya hay una mesa libre."],
        ["Your order is ready.", "Ваш заказ готов.", "Tu pedido está listo."],
    ],
    stadium: [
        ["The match has just started.", "Матч только начался.", "El partido acaba de empezar."],
        [
            "Both teams have one point.",
            "У обеих команд по одному очку.",
            "Los dos equipos tienen un punto.",
        ],
        ["The match is over.", "Матч закончился.", "El partido ha terminado."],
    ],
    "moving-day": [
        ["Your boxes are outside.", "Ваши коробки на улице.", "Tus cajas están fuera."],
        ["One box is too heavy.", "Одну коробку не поднять.", "Una caja pesa demasiado."],
        ["The boxes are all inside.", "Все коробки уже внутри.", "Todas las cajas están dentro."],
    ],
    "space-station": [
        [
            "You are on a space station.",
            "Вы на космической станции.",
            "Estás en una estación espacial.",
        ],
        ["You lose the radio signal.", "Связь по радио пропадает.", "Pierdes la señal de radio."],
        ["A new team arrives.", "Прибывает новая команда.", "Llega un nuevo equipo."],
    ],
    museum: [
        ["You are in a museum.", "Вы в музее.", "Estás en un museo."],
        ["One room is closed.", "Один зал закрыт.", "Una sala está cerrada."],
        ["The museum closes soon.", "Музей скоро закроется.", "El museo cierra pronto."],
    ],
    "cooking-show": [
        ["You are on a cooking show.", "Вы на кулинарном шоу.", "Estás en un programa de cocina."],
        ["Your plate is still empty.", "Ваша тарелка пока пуста.", "Tu plato aún está vacío."],
        [
            "The judges are ready to eat.",
            "Судьи готовы попробовать блюдо.",
            "El jurado está listo para probar la comida.",
        ],
    ],
    "tail-job": [
        [
            "Two cars stop at the light.",
            "Две машины остановились у светофора.",
            "Dos coches se paran en el semáforo.",
        ],
        [
            "One car turns left.",
            "Одна машина поворачивает налево.",
            "Un coche gira a la izquierda.",
        ],
        [
            "The street is quiet again.",
            "На улице снова тихо.",
            "La calle vuelve a estar tranquila.",
        ],
    ],
    "zoo-webcam": [
        [
            "You are watching the zoo camera.",
            "Вы смотрите трансляцию из зоопарка.",
            "Estás viendo la cámara del zoo.",
        ],
        ["The animal is out of sight.", "Животное пропало из кадра.", "El animal ya no se ve."],
        [
            "The animal is back on screen.",
            "Животное снова в кадре.",
            "El animal vuelve a aparecer en la pantalla.",
        ],
    ],
    festival: [
        [
            "You are at a music festival.",
            "Вы на музыкальном фестивале.",
            "Estás en un festival de música.",
        ],
        ["The singer is late.", "Певец опаздывает.", "El cantante llega tarde."],
        ["The music starts.", "Начинает играть музыка.", "Empieza la música."],
    ],
    "broken-call": [
        ["You are on a video call.", "Вы на видеозвонке.", "Estás en una videollamada."],
        [
            "You cannot hear the other person.",
            "Вы не слышите собеседника.",
            "No oyes a la otra persona.",
        ],
        [
            "You can hear each other again.",
            "Вы снова слышите друг друга.",
            "Ya podéis oíros de nuevo.",
        ],
    ],
    "film-set": [
        [
            "A team is making a film.",
            "Команда снимает фильм.",
            "Un equipo está rodando una película.",
        ],
        ["A light goes out.", "Одна из ламп гаснет.", "Se apaga una luz."],
        [
            "The team is ready again.",
            "Команда снова готова снимать.",
            "El equipo está listo para rodar otra vez.",
        ],
    ],
    "holiday-post": [
        ["You are at the post office.", "Вы на почте.", "Estás en la oficina de correos."],
        [
            "You cannot find your parcel.",
            "Вы не можете найти свою посылку.",
            "No encuentras tu paquete.",
        ],
        [
            "The clerk brings a parcel.",
            "Сотрудник приносит посылку.",
            "El empleado trae un paquete.",
        ],
    ],
    "mountain-hut": [
        ["You are at a mountain hut.", "Вы в горной хижине.", "Estás en un refugio de montaña."],
        ["You cannot see the path.", "Тропы не видно.", "No puedes ver el sendero."],
        ["You find a map.", "Вы находите карту.", "Encuentras un mapa."],
    ],
    newsroom: [
        ["You work at a newspaper.", "Вы работаете в газете.", "Trabajas en un periódico."],
        [
            "Your story is due soon.",
            "Статью скоро сдавать.",
            "Pronto tienes que entregar tu artículo.",
        ],
        [
            "Your story is on the page.",
            "Вашу статью уже сверстали.",
            "Tu artículo ya está en la página.",
        ],
    ],
    warehouse: [
        ["You are in a warehouse.", "Вы на складе.", "Estás en un almacén."],
        ["One box is missing.", "Одной коробки не хватает.", "Falta una caja."],
        ["The last box is found.", "Последняя коробка нашлась.", "Aparece la última caja."],
    ],
    "dance-school": [
        [
            "It is your first dance class.",
            "Это ваш первый урок танцев.",
            "Es tu primera clase de baile.",
        ],
        [
            "Your partner forgets a step.",
            "Ваш партнёр забывает движение.",
            "Tu pareja de baile olvida un paso.",
        ],
        [
            "The teacher plays the music again.",
            "Учитель снова включает музыку.",
            "El profesor vuelve a poner la música.",
        ],
    ],
    "beach-patrol": [
        ["You are on the beach.", "Вы на пляже.", "Estás en la playa."],
        [
            "You find a bag in the sand.",
            "Вы находите сумку на песке.",
            "Encuentras un bolso en la arena.",
        ],
        [
            "Someone asks about a bag.",
            "Кто-то спрашивает о сумке.",
            "Alguien pregunta por un bolso.",
        ],
    ],
    "night-shift": [
        [
            "The office is empty tonight.",
            "Сегодня ночью в офисе никого нет.",
            "La oficina está vacía esta noche.",
        ],
        ["You hear a noise outside.", "Вы слышите шум снаружи.", "Oyes un ruido fuera."],
        ["Someone turns on a light.", "Кто-то включает свет.", "Alguien enciende una luz."],
    ],
};

interface Activity {
    readonly instruction: Localized;
    readonly frame: Localized;
    readonly sampleEnding: string;
}

function activity(instruction: Localized, frame: Localized, sampleEnding: string): Activity {
    return { instruction, frame, sampleEnding };
}

// ARCHITECT: образец показывает такую же конструкцию на другом содержании. Задание спрашивает о выборе
// ученика, поэтому в рамке открыта целая мысль, а не слово с единственным правильным ответом.
export const BASIC_ACTIVITIES: Readonly<Record<LessonMode, readonly Activity[]>> = {
    interview: [
        activity(
            [
                "Name a skill for this job.",
                "Назовите полезный для этой работы навык.",
                "Menciona una habilidad para este trabajo.",
            ],
            ["I am good at ___.", "Я хорошо умею ___.", "Se me da bien ___."],
            "drawing pictures"
        ),
        activity(
            ["Say how you can help.", "Скажите, чем можете помочь.", "Di cómo puedes ayudar."],
            ["I can help with ___.", "Я могу помочь с ___.", "Puedo ayudar con ___."],
            "the school play"
        ),
        activity(
            [
                "Name a skill to learn.",
                "Назовите навык, который хотите освоить.",
                "Menciona una habilidad que quieras aprender.",
            ],
            ["I want to learn to ___.", "Я хочу научиться ___.", "Quiero aprender a ___."],
            "play chess"
        ),
        activity(
            [
                "Tell us why you applied.",
                "Скажите, почему хотите здесь работать.",
                "Di por qué solicitaste el puesto.",
            ],
            [
                "I want this job because ___.",
                "Я хочу здесь работать, потому что ___.",
                "Quiero este trabajo porque ___.",
            ],
            "I love books"
        ),
        activity(
            ["Describe how you work.", "Расскажите, как вы работаете.", "Describe cómo trabajas."],
            [
                "I work best when ___.",
                "Я лучше всего работаю, когда ___.",
                "Trabajo mejor cuando ___.",
            ],
            "it is quiet"
        ),
        activity(
            [
                "Ask about the job.",
                "Задайте вопрос о работе.",
                "Haz una pregunta sobre el trabajo.",
            ],
            ["Will I need to ___?", "Нужно ли будет ___?", "¿Tendré que ___?"],
            "wear a uniform"
        ),
    ],
    speaking: [
        activity(
            ["Ask someone for help.", "Попросите кого-нибудь помочь.", "Pídele ayuda a alguien."],
            ["Can you help me ___?", "Не могли бы вы помочь мне ___?", "¿Me ayudas a ___?"],
            "open this jar"
        ),
        activity(
            [
                "Suggest what to do next.",
                "Предложите, что делать дальше.",
                "Sugiere qué hacer después.",
            ],
            ["Let's ___.", "Давайте ___.", "Vamos a ___."],
            "take a short walk"
        ),
        activity(
            [
                "Ask for something you need.",
                "Попросите то, что вам нужно.",
                "Pide algo que necesites.",
            ],
            ["Could I have ___, please?", "Можно мне ___, пожалуйста?", "¿Me das ___, por favor?"],
            "a pencil"
        ),
        activity(
            ["Offer to do one thing.", "Предложите что-нибудь сделать.", "Ofrécete a hacer algo."],
            ["I can ___ for you.", "Я могу ___ для вас.", "Puedo ___ por ti."],
            "water the plants"
        ),
        activity(
            [
                "Tell a friend what happened.",
                "Расскажите другу, что произошло.",
                "Cuéntale a un amigo qué pasó.",
            ],
            ["I just ___.", "Я только что ___.", "Acabo de ___."],
            "dropped my ice cream"
        ),
        activity(
            [
                "Invite someone to join you.",
                "Пригласите кого-нибудь пойти с вами.",
                "Invita a alguien a acompañarte.",
            ],
            ["Do you want to ___?", "Хотите ___?", "¿Quieres ___?"],
            "play a game"
        ),
    ],
    grammar: [
        activity(
            [
                "Say what someone does here.",
                "Скажите, что обычно делает один из людей в этой сцене.",
                "Di qué suele hacer alguien en esta escena.",
            ],
            ["She usually ___.", "Она обычно ___.", "Ella suele ___."],
            "walks her dog"
        ),
        activity(
            [
                "Name one thing you see.",
                "Назовите один предмет, который видите.",
                "Menciona una cosa que veas.",
            ],
            ["There is ___ here.", "Здесь есть ___.", "Aquí hay ___."],
            "a tall tree"
        ),
        activity(
            [
                "Say what you did yesterday.",
                "Скажите, что вы здесь делали вчера.",
                "Di qué hiciste aquí ayer.",
            ],
            ["Yesterday I ___.", "Вчера я ___.", "Ayer ___."],
            "washed my bike"
        ),
        activity(
            [
                "Imagine what someone is doing.",
                "Представьте, что кто-то делает сейчас.",
                "Imagina qué está haciendo alguien.",
            ],
            ["He is ___ now.", "Сейчас он ___.", "Ahora está ___."],
            "feeding the birds"
        ),
        activity(
            [
                "Say what you cannot see.",
                "Скажите, чего вы здесь не видите.",
                "Di qué es lo que no ves aquí.",
            ],
            ["I cannot see ___.", "Я не вижу ___.", "No veo ___."],
            "the moon"
        ),
        activity(
            [
                "Describe what you will do.",
                "Скажите, что собираетесь сделать.",
                "Di qué vas a hacer.",
            ],
            ["I am going to ___.", "Я собираюсь ___.", "Voy a ___."],
            "draw a picture"
        ),
    ],
    general: [
        activity(
            [
                "Name something you need here.",
                "Назовите одну вещь, которая вам здесь нужна.",
                "Menciona algo que necesites aquí.",
            ],
            ["I need ___.", "Мне нужно ___.", "Necesito ___."],
            "a paintbrush"
        ),
        activity(
            [
                "Choose a place to wait.",
                "Выберите место, где подождёте.",
                "Elige un lugar para esperar.",
            ],
            ["I'll wait ___.", "Я подожду ___.", "Esperaré ___."],
            "under the tree"
        ),
        activity(
            ["Say what you can hear.", "Скажите, что вы слышите.", "Di qué oyes."],
            ["I can hear ___.", "Я слышу ___.", "Oigo ___."],
            "a dog barking"
        ),
        activity(
            [
                "Choose one thing to bring.",
                "Выберите одну вещь, которую возьмёте с собой.",
                "Elige una cosa para llevar.",
            ],
            ["I'll bring ___.", "Я возьму с собой ___.", "Llevaré ___."],
            "a bottle of water"
        ),
        activity(
            [
                "Say how you feel here.",
                "Скажите, как вы себя здесь чувствуете.",
                "Di cómo te sientes aquí.",
            ],
            ["I feel ___ here.", "Здесь я чувствую себя ___.", "Aquí me siento ___."],
            "safe"
        ),
        activity(
            ["Pick someone to talk to.", "Выберите, с кем поговорить.", "Elige con quién hablar."],
            ["I'll talk to ___.", "Я поговорю с ___.", "Hablaré con ___."],
            "my teacher"
        ),
    ],
};

const ADVANCED_ACTIVITIES: Readonly<Record<LessonMode, readonly Activity[]>> = {
    interview: [
        activity(
            [
                "Describe how you'd handle this.",
                "Расскажите, как бы вы поступили в этой ситуации.",
                "Explica cómo actuarías en esta situación.",
            ],
            [
                "My first step would be to ___.",
                "Первым делом я бы ___.",
                "Lo primero que haría sería ___.",
            ],
            "check the list of guests"
        ),
        activity(
            [
                "Name a relevant past experience.",
                "Приведите пример опыта, полезного для этой работы.",
                "Menciona una experiencia previa útil para este trabajo.",
            ],
            [
                "This reminds me of when I ___.",
                "Это напоминает мне, как я ___.",
                "Esto me recuerda a cuando ___.",
            ],
            "organised a school book sale"
        ),
    ],
    speaking: [
        activity(
            [
                "Explain why you would wait.",
                "Объясните, почему вы бы подождали.",
                "Explica por qué esperarías.",
            ],
            [
                "I'd rather wait because ___.",
                "Я бы предпочёл подождать, потому что ___.",
                "Prefiero esperar porque ___.",
            ],
            "the rain might stop soon"
        ),
        activity(
            [
                "Ask someone to confirm details.",
                "Попросите кого-нибудь подтвердить подробности.",
                "Pídele a alguien que confirme los detalles.",
            ],
            [
                "Could you tell me whether ___?",
                "Не могли бы вы сказать, ___ ли?",
                "¿Podrías decirme si ___?",
            ],
            "we need a ticket"
        ),
    ],
    grammar: [
        activity(
            [
                "Imagine how this could change.",
                "Представьте, как может измениться ситуация.",
                "Imagina cómo podría cambiar la situación.",
            ],
            [
                "If we had more time, we could ___.",
                "Если бы у нас было больше времени, мы могли бы ___.",
                "Si tuviéramos más tiempo, podríamos ___.",
            ],
            "plant more trees"
        ),
        activity(
            [
                "Imagine an earlier action.",
                "Представьте, что сделали до прихода сюда.",
                "Imagina qué hiciste antes de llegar aquí.",
            ],
            [
                "By the time I arrived, I had ___.",
                "К тому моменту, как я пришёл, я уже ___.",
                "Para cuando llegué, ya había ___.",
            ],
            "spoken to the teacher"
        ),
    ],
    general: [
        activity(
            [
                "Explain what you would change.",
                "Объясните, что бы вы изменили.",
                "Explica qué cambiarías.",
            ],
            [
                "If I could change one thing, I'd ___.",
                "Если бы я мог что-то изменить, я бы ___.",
                "Si pudiera cambiar algo, ___.",
            ],
            "add a bike rack"
        ),
        activity(
            [
                "Suggest a plan for later.",
                "Предложите, что сделать потом.",
                "Propón un plan para más tarde.",
            ],
            [
                "Once we're done here, we could ___.",
                "Когда мы здесь закончим, можно будет ___.",
                "Cuando terminemos aquí, podríamos ___.",
            ],
            "go for a swim"
        ),
    ],
};

const PATTERN_ACTIVITIES: ReadonlyMap<string, Activity> = new Map([
    [
        "past_simple",
        activity(
            [
                "Recall something you already did.",
                "Вспомните, что сделали до прихода сюда.",
                "Recuerda algo que hiciste antes de llegar aquí.",
            ],
            [
                "Before I got here, I ___.",
                "Прежде чем прийти сюда, я ___.",
                "Antes de llegar aquí, ___.",
            ],
            "ate lunch"
        ),
    ],
    [
        "third_person_s",
        activity(
            [
                "Describe someone's job here.",
                "Скажите, что обычно делает один из работников.",
                "Describe qué suele hacer alguien que trabaja aquí.",
            ],
            [
                "The manager usually ___.",
                "Руководитель обычно ___.",
                "La persona encargada suele ___.",
            ],
            "checks the calendar"
        ),
    ],
    [
        "there_is_question",
        activity(
            [
                "Ask if something is nearby.",
                "Спросите, есть ли что-нибудь поблизости.",
                "Pregunta si hay algo cerca.",
            ],
            ["Is there ___ nearby?", "Есть ли поблизости ___?", "¿Hay ___ cerca?"],
            "a bookshop"
        ),
    ],
    [
        "there_is_negative",
        activity(
            [
                "Name something missing here.",
                "Скажите, чего здесь не хватает.",
                "Menciona algo que falte aquí.",
            ],
            ["There isn't ___ here.", "Здесь нет ___.", "Aquí no hay ___."],
            "a bus stop"
        ),
    ],
    [
        "article",
        activity(
            [
                "Describe one thing you find.",
                "Опишите одну вещь, которую вы нашли.",
                "Describe una cosa que encuentras.",
            ],
            ["I found ___ here.", "Я нашёл здесь ___.", "Aquí encontré ___."],
            "an old key"
        ),
    ],
]);

interface LessonActivityContext {
    readonly seed: string;
    readonly seedPosition: number;
    readonly mode: LessonMode;
    readonly level: LessonLevel;
    readonly locale: PlanLocale;
    readonly turnIndex: number;
    readonly patterns: readonly string[];
}

interface LessonActivity {
    readonly frame: string;
    readonly frameTranslation: string | null;
    readonly example: string;
}

const INTERVIEW: Localized = [
    "This is a job interview.",
    "Это собеседование на работу.",
    "Estás en una entrevista de trabajo.",
];

function activityText(
    beat: Localized,
    selected: Activity,
    context: LessonActivityContext,
    locale: PlanLocale
): string {
    const at = LOCALE_INDEX[locale];
    const interview = context.mode === "interview" ? `${INTERVIEW[at]} ` : "";

    return `${beat[at]} ${interview}${selected.instruction[at]} ${selected.frame[at]}`;
}

/** Открытое задание подготавливается целиком: ситуация, действие ученика, рамка и образец не расходятся. */
export function lessonActivity(context: LessonActivityContext): LessonActivity {
    const offset = context.turnIndex - 1;
    const beats = SCENE_BEATS[context.seed] ?? SCENE_BEATS.airport;
    const beat = beats[Math.floor(offset / TURNS_PER_BEAT)] ?? beats[2];
    const basic = BASIC_ACTIVITIES[context.mode];
    const advanced = ADVANCED_ACTIVITIES[context.mode];
    const beginner = context.level === "A1" || context.level === "A2";
    const pool = beginner || offset < TURNS_PER_BEAT ? basic : [...basic, ...advanced];
    // ARCHITECT: третьи ходы могут нести открытое задание. Один паттерн на эпизод оставляет место другим
    // заданиям, даже если одна и та же ошибка остаётся открытой.
    const patternActivity =
        offset % TURNS_PER_BEAT === 2
            ? context.patterns
                  .map((pattern) => PATTERN_ACTIVITIES.get(pattern))
                  .find((candidate) => candidate !== undefined)
            : undefined;
    const selected = patternActivity ?? pool[(context.seedPosition + offset) % pool.length]!;

    return {
        frame: activityText(beat, selected, context, "en"),
        frameTranslation:
            context.locale === "en" ? null : activityText(beat, selected, context, context.locale),
        example: selected.frame[0].replace("___", selected.sampleEnding),
    };
}
