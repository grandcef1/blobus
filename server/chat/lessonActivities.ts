import type { LessonLevel, LessonMode, PlanLocale } from "./lessonPlan.ts";
import { rulePractice } from "./ruleTheory.ts";

type Localized = readonly [en: string, ru: string, es: string];
type SceneBeat = readonly [en: string, ru: string, es: string, exampleAction: string];
type SceneBeats = readonly [opening: SceneBeat, change: SceneBeat, resolution: SceneBeat];

const LOCALE_INDEX = { en: 0, ru: 1, es: 2 } as const;
const TURNS_PER_BEAT = 6;

// The goal is something the learner can accomplish in the scene. The sample
// action is one possible way to do it, leaving the learner free to choose another.
const SCENE_BEATS: Readonly<Record<string, SceneBeats>> & { readonly airport: SceneBeats } = {
    airport: [
        [
            "get your boarding pass",
            "получить посадочный талон",
            "conseguir tu tarjeta de embarque",
            "show my passport at the desk",
        ],
        [
            "find out why the flight is late",
            "узнать причину задержки рейса",
            "averiguar por qué se retrasa el vuelo",
            "ask someone at the gate",
        ],
        [
            "get to the gate on time",
            "вовремя добраться до выхода на посадку",
            "llegar a tiempo a la puerta de embarque",
            "take the lift downstairs",
        ],
    ],
    "call-centre": [
        [
            "find out what went wrong with the order",
            "выяснить, что случилось с заказом",
            "averiguar qué pasó con el pedido",
            "ask for the order number",
        ],
        [
            "help a customer who has called twice",
            "помочь клиенту, который звонит уже второй раз",
            "ayudar a un cliente que ya ha llamado dos veces",
            "check where the parcel is",
        ],
        [
            "agree on a solution before the call ends",
            "найти решение до конца звонка",
            "acordar una solución antes de terminar la llamada",
            "offer to send a new parcel",
        ],
    ],
    "rush-cafe": [
        [
            "order a drink in a busy café",
            "заказать напиток в переполненном кафе",
            "pedir una bebida en una cafetería llena",
            "order at the counter",
        ],
        [
            "make room for your group at the table",
            "рассадить всю компанию за столиком",
            "hacer sitio para tu grupo en la mesa",
            "ask for another chair",
        ],
        [
            "pick up your order before you leave",
            "забрать заказ перед уходом",
            "recoger tu pedido antes de salir",
            "check the name on the cup",
        ],
    ],
    stadium: [
        [
            "find your seat before the match starts",
            "найти своё место до начала матча",
            "encontrar tu asiento antes de que empiece el partido",
            "ask which row we are in",
        ],
        [
            "help your team when the score is tied",
            "поддержать свою команду при равном счёте",
            "animar a tu equipo cuando el marcador está empatado",
            "start a chant",
        ],
        [
            "meet your friends after the match",
            "встретиться с друзьями после матча",
            "encontrarte con tus amigos después del partido",
            "wait by the main gate",
        ],
    ],
    "moving-day": [
        [
            "get the boxes into your new flat",
            "занести коробки в новую квартиру",
            "llevar las cajas al piso nuevo",
            "carry the small boxes first",
        ],
        [
            "move the heaviest box",
            "перенести самую тяжёлую коробку",
            "mover la caja más pesada",
            "ask a neighbour for help",
        ],
        [
            "find what you need for your first night",
            "найти всё нужное на первую ночь",
            "encontrar lo que necesitas para la primera noche",
            "unpack a blanket",
        ],
    ],
    "space-station": [
        [
            "get the station ready for the next crew",
            "подготовить станцию к прибытию нового экипажа",
            "preparar la estación para la próxima tripulación",
            "check that the food is ready",
        ],
        [
            "get back in touch when the radio goes silent",
            "восстановить связь, когда рация замолчит",
            "recuperar el contacto si deja de funcionar la radio",
            "try the other radio",
        ],
        [
            "show the new crew how the station works",
            "показать новому экипажу, как устроена станция",
            "mostrar a la nueva tripulación cómo funciona la estación",
            "show them where to find the tools",
        ],
    ],
    museum: [
        [
            "find a work of art worth showing a friend",
            "найти экспонат, который стоит показать другу",
            "encontrar una obra que merezca la pena mostrarle a un amigo",
            "look at the paintings near the stairs",
        ],
        [
            "find another exhibit while the room is closed",
            "найти другой экспонат, пока зал закрыт",
            "encontrar otra pieza mientras la sala está cerrada",
            "ask the guide what is upstairs",
        ],
        [
            "see one last exhibit before closing time",
            "успеть посмотреть ещё один экспонат до закрытия",
            "ver una última pieza antes del cierre",
            "visit the dinosaur room",
        ],
    ],
    "cooking-show": [
        [
            "choose a dish for the cooking show",
            "выбрать блюдо для кулинарного шоу",
            "elegir un plato para el concurso de cocina",
            "make tomato soup",
        ],
        [
            "get something onto the empty plate in time",
            "успеть выложить блюдо на пустую тарелку",
            "poner algo en el plato vacío a tiempo",
            "add a spoonful of rice",
        ],
        [
            "show the judges what makes your dish special",
            "показать судьям, чем примечательно ваше блюдо",
            "mostrar al jurado qué hace especial tu plato",
            "serve the sauce on the side",
        ],
    ],
    "tail-job": [
        [
            "tell which car stopped at the lights",
            "объяснить, какая машина остановилась у светофора",
            "indicar qué coche se paró en el semáforo",
            "describe the blue car",
        ],
        [
            "report which car turned left",
            "сообщить, какая машина повернула налево",
            "avisar de qué coche giró a la izquierda",
            "say where the blue car went",
        ],
        [
            "give your partner a clear report on what happened",
            "понятно рассказать напарнику, что произошло",
            "contarle a tu compañero con claridad qué pasó",
            "repeat the street name",
        ],
    ],
    "zoo-webcam": [
        [
            "show the keeper what the animal is doing on camera",
            "показать смотрителю, что животное делает в кадре",
            "mostrarle al cuidador qué hace el animal en cámara",
            "point out the bear near the tree",
        ],
        [
            "find the animal when it goes out of sight",
            "найти животное, когда оно пропадёт из кадра",
            "encontrar al animal cuando deje de verse",
            "check the camera by the water",
        ],
        [
            "record what the animal does when it comes back",
            "записать, что животное делает, вернувшись в кадр",
            "anotar qué hace el animal cuando vuelve a verse",
            "note that the bear is eating",
        ],
    ],
    festival: [
        [
            "find the right stage at the music festival",
            "найти нужную сцену на музыкальном фестивале",
            "encontrar el escenario correcto en el festival de música",
            "check the map by the entrance",
        ],
        [
            "find out when the singer will arrive",
            "выяснить, когда приедет певец",
            "averiguar cuándo llegará el cantante",
            "ask someone at the information desk",
        ],
        [
            "help your friends find you when the music starts",
            "помочь друзьям найти вас, когда заиграет музыка",
            "ayudar a tus amigos a encontrarte cuando empiece la música",
            "send a message with my location",
        ],
    ],
    "broken-call": [
        [
            "make sure everyone can join the video call",
            "проверить, все ли могут подключиться к видеозвонку",
            "asegurarte de que todos puedan unirse a la videollamada",
            "send the link again",
        ],
        [
            "recover the part you missed when the sound dropped",
            "узнать, что вы пропустили, когда пропал звук",
            "enterarte de lo que te perdiste cuando se cortó el sonido",
            "ask them to repeat the last sentence",
        ],
        [
            "make sure you understood the plan after the call",
            "убедиться, что вы верно поняли план после звонка",
            "asegurarte de que entendiste el plan después de la llamada",
            "send a short summary",
        ],
    ],
    "film-set": [
        [
            "get the next shot ready on the film set",
            "подготовить следующую сцену к съёмке",
            "preparar el siguiente plano del rodaje",
            "move the camera closer",
        ],
        [
            "finish the shot after a light goes out",
            "закончить съёмку, когда погаснет одна из ламп",
            "terminar el plano cuando se apague una luz",
            "move a lamp closer to the actor",
        ],
        [
            "check that the last line was recorded clearly",
            "проверить, хорошо ли записалась последняя реплика",
            "comprobar que la última frase se grabó con claridad",
            "listen to the last take",
        ],
    ],
    "holiday-post": [
        [
            "collect a parcel at the post office",
            "забрать посылку на почте",
            "recoger un paquete en correos",
            "show the delivery notice",
        ],
        [
            "help the clerk find your missing parcel",
            "помочь сотруднику найти вашу посылку",
            "ayudar al empleado a encontrar tu paquete",
            "give the clerk the tracking number",
        ],
        [
            "check that the parcel is yours",
            "убедиться, что посылка ваша",
            "comprobar que el paquete es tuyo",
            "read the name on the label",
        ],
    ],
    "mountain-hut": [
        [
            "get ready to leave the mountain hut",
            "подготовиться к выходу из горной хижины",
            "prepararte para salir del refugio de montaña",
            "fill my water bottle",
        ],
        [
            "find the path in the fog",
            "найти тропу в тумане",
            "encontrar el sendero en la niebla",
            "look for the sign by the door",
        ],
        [
            "choose a route with the map you found",
            "выбрать маршрут по найденной карте",
            "elegir una ruta con el mapa que encontraste",
            "follow the short path to the stream",
        ],
    ],
    newsroom: [
        [
            "choose a story for today's newspaper",
            "выбрать новость для сегодняшней газеты",
            "elegir una noticia para el periódico de hoy",
            "report on the new park",
        ],
        [
            "get your story ready before the deadline",
            "подготовить статью к сроку",
            "preparar tu artículo antes de la fecha de entrega",
            "check the names before the deadline",
        ],
        [
            "check the final page before it goes to print",
            "проверить готовую страницу перед печатью",
            "revisar la página final antes de que se imprima",
            "read the headline one more time",
        ],
    ],
    warehouse: [
        [
            "check a delivery at the warehouse",
            "проверить поставку на складе",
            "revisar una entrega en el almacén",
            "count the boxes near the door",
        ],
        [
            "find the box that's missing from the order",
            "найти коробку, которой не хватает в заказе",
            "encontrar la caja que falta en el pedido",
            "look on the top shelf",
        ],
        [
            "send the complete order once the box turns up",
            "отправить полный заказ, когда коробка найдётся",
            "enviar el pedido completo cuando aparezca la caja",
            "check the address on the label",
        ],
    ],
    "dance-school": [
        [
            "learn the first move in dance class",
            "выучить первое движение на уроке танцев",
            "aprender el primer paso en la clase de baile",
            "watch the teacher's feet",
        ],
        [
            "help your partner remember the next step",
            "помочь партнёру вспомнить следующее движение",
            "ayudar a tu pareja de baile a recordar el siguiente paso",
            "show the turn slowly",
        ],
        [
            "practise the dance when the music starts again",
            "повторить танец, когда снова включат музыку",
            "practicar el baile cuando vuelva a sonar la música",
            "count to four before we start",
        ],
    ],
    "beach-patrol": [
        [
            "report what you found on your beach patrol",
            "рассказать о находке во время обхода пляжа",
            "informar de lo que encontraste al patrullar la playa",
            "describe a towel left by the stairs",
        ],
        [
            "work out whose bag you found in the sand",
            "выяснить, чью сумку вы нашли на песке",
            "averiguar de quién es el bolso que encontraste en la arena",
            "ask the people near the water",
        ],
        [
            "return the bag to the right person",
            "вернуть сумку владельцу",
            "devolver el bolso a su dueño",
            "ask them to describe it",
        ],
    ],
    "night-shift": [
        [
            "get the office ready for the night shift",
            "подготовить офис к ночной смене",
            "preparar la oficina para el turno de noche",
            "check that the front door is closed",
        ],
        [
            "find out where the noise outside came from",
            "узнать, откуда донёсся шум снаружи",
            "averiguar de dónde vino el ruido de fuera",
            "look through the window",
        ],
        [
            "check who turned on the light",
            "выяснить, кто включил свет",
            "averiguar quién encendió la luz",
            "call the guard at the front desk",
        ],
    ],
};

interface Activity {
    readonly instruction: Localized;
    readonly frame: Localized;
    readonly examplePrefix?: string;
}

function activity(instruction: Localized, frame: Localized, examplePrefix?: string): Activity {
    return { instruction, frame, examplePrefix };
}

const BASIC_ACTIVITIES: Readonly<Record<LessonMode, readonly Activity[]>> = {
    interview: [
        activity(
            [
                "At a job interview, describe how you can {goal}.",
                "На собеседовании расскажите, как можете {goal}.",
                "En una entrevista de trabajo, cuenta cómo puedes {goal}.",
            ],
            ["I can ___.", "Я могу ___.", "Puedo ___."]
        ),
        activity(
            [
                "Tell the interviewer what you want to do first to {goal}.",
                "Скажите на собеседовании, что хотите сделать первым делом, чтобы {goal}.",
                "Dile a quien te entrevista qué quieres hacer primero para {goal}.",
            ],
            ["First, I want to ___.", "Сначала я хочу ___.", "Primero, quiero ___."]
        ),
        activity(
            [
                "Explain how you can help the team {goal}.",
                "Объясните, чем можете помочь команде, чтобы {goal}.",
                "Explica cómo puedes ayudar al equipo a {goal}.",
            ],
            [
                "To help the team, I can ___.",
                "Чтобы помочь команде, я могу ___.",
                "Para ayudar al equipo, puedo ___.",
            ]
        ),
        activity(
            [
                "Give the interviewer an idea for how to {goal}.",
                "Предложите на собеседовании способ {goal}.",
                "Propón en la entrevista una forma de {goal}.",
            ],
            ["One idea is to ___.", "Один из вариантов — ___.", "Una idea es ___."]
        ),
        activity(
            [
                "Ask your interviewer about one thing you need to do to {goal}.",
                "Спросите на собеседовании, что вам нужно сделать, чтобы {goal}.",
                "Pregunta en la entrevista por algo que tienes que hacer para {goal}.",
            ],
            ["Do I need to ___?", "Мне нужно ___?", "¿Tengo que ___?"]
        ),
        activity(
            [
                "Closing the interview, say what you are ready to do to {goal}.",
                "В конце собеседования скажите, что готовы сделать, чтобы {goal}.",
                "Al final de la entrevista, di qué puedes hacer para {goal}.",
            ],
            ["I'm ready to ___.", "Могу сразу ___.", "Ya puedo ___."]
        ),
    ],
    speaking: [
        activity(
            [
                "Ask someone to help you {goal}.",
                "Попросите помочь вам {goal}.",
                "Pide ayuda para {goal}.",
            ],
            ["Can you help me ___?", "Поможете мне ___?", "¿Me ayudas a ___?"]
        ),
        activity(
            [
                "Tell your partner one thing you can do to {goal}.",
                "Скажите напарнику, что можете сделать, чтобы {goal}.",
                "Dile a tu compañero qué puedes hacer para {goal}.",
            ],
            ["I can ___.", "Я могу ___.", "Puedo ___."]
        ),
        activity(
            [
                "Suggest a first step to {goal}.",
                "Предложите первый шаг, чтобы {goal}.",
                "Propón un primer paso para {goal}.",
            ],
            ["Let's ___ first.", "Давайте сначала ___.", "Primero vamos a ___."]
        ),
        activity(
            [
                "Ask someone if you can do something to {goal}.",
                "Спросите разрешения сделать что-нибудь, чтобы {goal}.",
                "Pide permiso para hacer algo que te permita {goal}.",
            ],
            ["Can I ___?", "Можно мне ___?", "¿Puedo ___?"]
        ),
        activity(
            [
                "Ask if your partner wants to help you {goal}.",
                "Спросите, хочет ли напарник помочь вам {goal}.",
                "Pregunta si tu compañero quiere ayudarte a {goal}.",
            ],
            ["Do you want to help me ___?", "Хотите помочь мне ___?", "¿Quieres ayudarme a ___?"]
        ),
        activity(
            [
                "Agree with your partner on what to do next to {goal}.",
                "Договоритесь с напарником, что сделать дальше, чтобы {goal}.",
                "Acuerda con tu compañero qué hacer después para {goal}.",
            ],
            ["Next, we can ___.", "Потом мы можем ___.", "Después podemos ___."]
        ),
    ],
    grammar: [
        activity(
            [
                "Say what you need to do to {goal}.",
                "Скажите, что вам нужно сделать, чтобы {goal}.",
                "Di qué necesitas hacer para {goal}.",
            ],
            ["I need to ___.", "Мне нужно ___.", "Necesito ___."]
        ),
        activity(
            [
                "Say what your team plans to do to {goal}.",
                "Скажите, что команда собирается сделать, чтобы {goal}.",
                "Di qué va a hacer tu equipo para {goal}.",
            ],
            ["We are going to ___.", "Мы собираемся ___.", "Vamos a ___."]
        ),
        activity(
            [
                "Give one piece of advice on how to {goal}.",
                "Дайте один совет, как {goal}.",
                "Da un consejo sobre cómo {goal}.",
            ],
            ["You should ___.", "Вам стоит ___.", "Deberías ___."]
        ),
        activity(
            [
                "Say what the person helping you wants to do to {goal}.",
                "Скажите, что ваш помощник хочет сделать, чтобы {goal}.",
                "Di qué quiere hacer la persona que te ayuda para {goal}.",
            ],
            ["My helper wants to ___.", "Мой помощник хочет ___.", "Quien me ayuda quiere ___."]
        ),
        activity(
            [
                "Say what you will do right away to {goal}.",
                "Скажите, что вы сейчас сделаете, чтобы {goal}.",
                "Di qué vas a hacer ahora mismo para {goal}.",
            ],
            ["I'll ___ now.", "Я сейчас ___.", "Ahora voy a ___."]
        ),
        activity(
            [
                "Recall something you had to do to {goal}.",
                "Вспомните, что вам пришлось сделать, чтобы {goal}.",
                "Recuerda algo que tuviste que hacer para {goal}.",
            ],
            ["I had to ___.", "Мне пришлось ___.", "Tuve que ___."]
        ),
    ],
    general: [
        activity(
            [
                "Tell your team your plan to {goal}.",
                "Расскажите команде, как хотите {goal}.",
                "Cuéntale a tu equipo tu plan para {goal}.",
            ],
            ["I want to ___.", "Я хочу ___.", "Quiero ___."]
        ),
        activity(
            [
                "Offer to do one thing to {goal}.",
                "Предложите сделать что-нибудь, чтобы {goal}.",
                "Ofrécete a hacer algo para {goal}.",
            ],
            ["I can ___.", "Я могу ___.", "Puedo ___."]
        ),
        activity(
            [
                "Tell your partner how you'll start to {goal}.",
                "Скажите напарнику, с чего начнёте, чтобы {goal}.",
                "Dile a tu compañero qué harás primero para {goal}.",
            ],
            ["First, I'll ___.", "Сначала я ___.", "Primero voy a ___."]
        ),
        activity(
            [
                "Suggest one thing you and your partner can do to {goal}.",
                "Предложите, что можно сделать вместе, чтобы {goal}.",
                "Sugiere qué podéis hacer juntos para {goal}.",
            ],
            ["Let's ___.", "Давайте ___.", "Vamos a ___."]
        ),
        activity(
            [
                "Ask your partner about a possible way to {goal}.",
                "Спросите напарника о возможном способе {goal}.",
                "Pregunta a tu compañero por una forma de {goal}.",
            ],
            ["Should we ___?", "Может, нам ___?", "¿Deberíamos ___?"]
        ),
        activity(
            [
                "Say what to do before time runs out to {goal}.",
                "Скажите, что нужно успеть сделать, чтобы {goal}.",
                "Di qué hay que hacer antes de que se acabe el tiempo para {goal}.",
            ],
            ["We need to ___ now.", "Нам нужно сейчас ___.", "Tenemos que ___ ya."]
        ),
    ],
};

const ADVANCED_ACTIVITIES: Readonly<Record<LessonMode, Activity>> = {
    interview: activity(
        [
            "Explain what you'd do differently to {goal}.",
            "Объясните, что бы вы сделали иначе, чтобы {goal}.",
            "Explica qué harías de otra forma para {goal}.",
        ],
        [
            "If I did it again, I'd ___.",
            "В следующий раз можно было бы ___.",
            "Si volviera a hacerlo, podría ___.",
        ]
    ),
    speaking: activity(
        [
            "Make a backup plan with your partner so you can still {goal}.",
            "Предложите напарнику запасной план, чтобы всё-таки {goal}.",
            "Propón a tu compañero un plan alternativo para poder {goal}.",
        ],
        [
            "If that doesn't work, we could ___.",
            "Если это не сработает, мы можем ___.",
            "Si eso no funciona, podríamos ___.",
        ]
    ),
    grammar: activity(
        [
            "Say what you would do if you had more time to {goal}.",
            "Скажите, что бы вы сделали, если бы у вас было больше времени, чтобы {goal}.",
            "Di qué harías si tuvieras más tiempo para {goal}.",
        ],
        [
            "If we had more time, I'd ___.",
            "Если бы у нас было больше времени, я бы ___.",
            "Si tuviéramos más tiempo, podría ___.",
        ]
    ),
    general: activity(
        [
            "Explain what you would do first if you had to {goal}.",
            "Объясните, что бы вы сделали в первую очередь, если бы вам нужно было {goal}.",
            "Explica qué harías primero si tuvieras que {goal}.",
        ],
        [
            "I'd start by finding a way to ___.",
            "Для начала я бы придумал(а), как ___.",
            "Para empezar, buscaría una forma de ___.",
        ]
    ),
};

const PATTERN_ACTIVITIES: ReadonlyMap<string, Activity> = new Map([
    [
        "past_simple",
        activity(
            [
                "Recall what you decided to do to {goal}.",
                "Вспомните, что вы решили сделать, чтобы {goal}.",
                "Recuerda qué decidiste hacer para {goal}.",
            ],
            ["I decided to ___.", "Я решил(а) ___.", "Decidí ___."]
        ),
    ],
    [
        "third_person_s",
        activity(
            [
                "Say what your partner plans to do to {goal}.",
                "Скажите, что напарник собирается сделать, чтобы {goal}.",
                "Di qué piensa hacer tu compañero para {goal}.",
            ],
            ["My partner plans to ___.", "Мой напарник собирается ___.", "Mi compañero piensa ___."]
        ),
    ],
    [
        "there_is_question",
        activity(
            [
                "Ask about a way to {goal}.",
                "Спросите, можно ли как-нибудь {goal}.",
                "Pregunta si hay alguna forma de {goal}.",
            ],
            ["Is there a way to ___?", "Можно ли как-нибудь ___?", "¿Hay alguna forma de ___?"]
        ),
    ],
    [
        "there_is_negative",
        activity(
            [
                "Say what is difficult when you try to {goal}.",
                "Скажите, что трудно сделать, когда пытаетесь {goal}.",
                "Di qué resulta difícil cuando intentas {goal}.",
            ],
            ["There isn't an easy way to ___.", "Непросто ___.", "No hay una forma fácil de ___."]
        ),
    ],
    [
        "article",
        activity(
            [
                "Name something you found that could help you {goal}.",
                "Назовите то, что вы нашли, чтобы {goal}.",
                "Di qué encontraste que puede ayudarte a {goal}.",
            ],
            [
                "I found ___ that might help.",
                "Я нашёл кое-что полезное: ___.",
                "Encontré algo que puede ayudar: ___.",
            ],
            "a way to "
        ),
    ],
]);

interface LessonActivityContext {
    readonly opening?: boolean;
    readonly rule?: string;
    readonly seed: string;
    readonly seedPosition: number;
    readonly mode: LessonMode;
    readonly level: LessonLevel;
    readonly locale: PlanLocale;
    readonly turnIndex: number;
    readonly patterns: readonly string[];
    readonly shownWords: readonly string[];
}

interface LessonActivity {
    readonly frame: string;
    readonly frameTranslation: string | null;
    readonly example: string;
}

function activityText(
    beat: SceneBeat,
    selected: Activity,
    locale: PlanLocale,
    word?: string
): string {
    const at = LOCALE_INDEX[locale];
    const wordInstruction =
        word === undefined
            ? ""
            : ` ${[`Use “${word}”.`, `Используйте слово «${word}».`, `Usa «${word}».`][at]}`;
    return `${selected.instruction[at].replace("{goal}", beat[at])}${wordInstruction} ${selected.frame[at]}`;
}

/** Открытое задание: цель в текущем эпизоде, доступная рамка и один из возможных ответов. */
export function lessonActivity(context: LessonActivityContext): LessonActivity {
    const offset = context.turnIndex - 1;
    const slot = offset % TURNS_PER_BEAT;
    const episode = Math.floor(offset / TURNS_PER_BEAT);
    const beats = SCENE_BEATS[context.seed] ?? SCENE_BEATS.airport;
    const beat = beats[episode] ?? beats[2];
    const practiceTurn = context.opening ? 1 : context.turnIndex + 1;
    const focused = rulePractice(context.rule ?? "", "en", practiceTurn, beat[0]);
    if (focused !== null)
        return {
            frame: focused.task,
            frameTranslation:
                context.locale === "en"
                    ? null
                    : rulePractice(
                          context.rule ?? "",
                          context.locale,
                          practiceTurn,
                          beat[LOCALE_INDEX[context.locale]]
                      )!.task,
            example: focused.example,
        };
    const beginner = context.level === "A1" || context.level === "A2";
    // Один грамматический паттерн на эпизод оставляет время на остальные задания.
    const patternActivity =
        slot === 2
            ? context.patterns.map((pattern) => PATTERN_ACTIVITIES.get(pattern)).find(Boolean)
            : undefined;
    const basic = BASIC_ACTIVITIES[context.mode];
    const start =
        context.mode === "interview" || context.mode === "general" ? 0 : context.seedPosition;
    const choice =
        !beginner && slot === 5 && episode === 1
            ? ADVANCED_ACTIVITIES[context.mode]
            : basic[(start + slot + episode) % basic.length]!;
    const selected = patternActivity ?? choice;
    const sampleAction = beat[3];
    // Подсказываем только уже показанное слово, которое подходит к этому действию.
    const sampleWords = sampleAction.split(" ");
    const word = context.shownWords.find((candidate) => sampleWords.includes(candidate));

    return {
        frame: activityText(beat, selected, "en", word),
        frameTranslation:
            context.locale === "en" ? null : activityText(beat, selected, context.locale, word),
        example: selected.frame[0].replace("___", `${selected.examplePrefix ?? ""}${sampleAction}`),
    };
}
