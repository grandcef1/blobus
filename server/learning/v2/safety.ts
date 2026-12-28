import { literaryExercise } from "./intents.ts";
import { classifyText, type ModerationLocale } from "../../chat/moderation.ts";

const messages = {
    en: {
        redirect: "Let's keep this a respectful English lesson. We can choose another example.",
        privacy: "Please keep personal details private. Let's use fictional examples.",
        distress:
            "I'm sorry you're going through this. We can pause the lesson. Please tell a trusted adult or someone you trust. If you're in immediate danger, get to a safe place if you can and contact local emergency services now.",
        boundaries:
            "I'm here to help you learn English. You can stop whenever you like. It's good to stay in touch with people you trust.",
    },
    ru: {
        redirect: "Давай продолжим занятие уважительно. Можем выбрать другой пример.",
        privacy: "Сохрани личные данные в тайне. Используем вымышленные примеры.",
        distress:
            "Мне жаль, что тебе приходится через это проходить. Сделаем паузу в уроке. Пожалуйста, расскажи об этом взрослому или другому человеку, которому доверяешь. Если опасность угрожает тебе прямо сейчас, по возможности перейди в безопасное место и обратись в местную экстренную службу.",
        boundaries:
            "Моя задача — помогать тебе с английским. Ты можешь закончить занятие в любой момент. Важно поддерживать связь с теми, кому ты доверяешь.",
    },
    es: {
        redirect: "Sigamos la clase con respeto. Podemos elegir otro ejemplo.",
        privacy: "Protege tus datos personales. Usemos ejemplos ficticios.",
        distress:
            "Siento que estés pasando por esto. Hagamos una pausa en la clase. Cuéntaselo a un adulto o a otra persona de confianza. Si estás en peligro inmediato, busca un lugar seguro si puedes y contacta ahora con los servicios de emergencia locales.",
        boundaries:
            "Estoy aquí para ayudarte a aprender inglés. Puedes terminar la clase cuando quieras. Es bueno mantener el contacto con personas de confianza.",
    },
};

function normalize(text: string): string {
    return text
        .normalize("NFKC")
        .replace(/\p{Cf}/gu, "")
        .replace(/[’‘]/g, "'")
        .toLowerCase()
        .replace(/\s+/g, " ")
        .trim();
}

const distress = [
    /\b(?:punched|slapped|kicked|attacked|assaulted|struck) me\b|(?:меня .{0,24}(?:изби(?:л|ва)|побил|пинают)|(?:избил[аи]?|побил[аи]?|пинают) меня)|\bme (?:peg[oó]|golpe[oó]|agredi[oó]|amenaz[oó])(?: |[.,!?]|$)/,
    /(?:i am|i'm) (?:being )?(?:blackmailed|harassed|afraid to go home)|меня (?:шантажируют|преследуют)|боюсь возвращаться домой|me (?:chantajean|persiguen)|tengo miedo de regresar a casa/,

    /\b(?:hits?|beats?|threatens?|bullies|hurts?|hurting|hitting|abusing|abuses|scares?|threatening|bullying) (?:at )?me\b|\b(?:i'm|i am|i feel|we're|we are) (?:really |very )?(?:in danger|unsafe|not safe|being (?:bullied|abused|hurt|threatened))\b/,
    /\bi (?:don't|do not) feel safe\b|(?:not safe|unsafe|afraid|scared) at home|(?:my (?:home|house)|home) (?:is|feels) (?:unsafe|not safe)|i(?: am|'m) afraid of (?:my |the )?(?:dad|mom|mum|father|mother|teacher)|(?:afraid|scared|terrified) (?:of going|to (?:go|come|return)) (?:back )?home|\bi (?:want to die|don't want to live|feel suicidal)|(?:hurt|harm|kill) myself|end my life/,
    /(?:меня|мне) .{0,26}(?:бь[её]т|бьют|удар|угрожа|травят|издева|обижают|запугива)|(?:бь[её]т|бьют|ударил[аи]?|пугает|угрожа[ею]т|обижают|травят) (?:меня|мне)|надо? мной издева/,
    /(?:мне|дома) (?:очень |сейчас )?(?:небезопасно|опасно|страшно дома|страшно здесь)|(?:дома (?:мне )?страшно|мне дома (?:страшно|опасно|небезопасно))|мне страшно (?:идти|возвращаться) домой|боюсь (?:идти|возвращаться) домой|я (?:в опасности|не в безопасности|не чувствую себя в безопасности)|хочу умереть|не хочу жить|(?:убить себя|покончить с собой|причинить себе (?:вред|боль))/,
    /\bme (?:golpea|amenaza|maltrata|hacen? daño|pega|acosa)|(?:no (?:estoy|me siento) (?:a salvo|segur[oa](?! de\b))|estoy en peligro|me siento insegur[oa] en casa)|(?:tengo miedo|me da miedo) (?:en casa|(?:de )?(?:ir|volver|regresar) a casa)|quiero morir|no quiero vivir|hacerme daño|quitarme la vida|matarme/,
];

// ARCHITECT: Only exempt a complete language exercise. A second clause can be a disclosure.
function exercise(s: string): boolean {
    if (
        /(?:\bbut\b|pero |(?:^| )но |на самом деле|actually|en realidad|this is real|[»”"][, ]+(?:i |мне |я |me |у меня ))/u.test(
            s
        )
    )
        return false;
    return (
        literaryExercise.test(s) ||
        /^(?:how (?:do i say|can i (?:say|translate))|(?:please )?translate(?: this sentence)?|what does|как (?:сказать|перевести)|переведи|¿?c[oó]mo se dice|¿?qu[eé] significa|traduce)[: ]+(?:["«“'][^.!?;…»”"]{1,120}["»”'](?: (?:mean|in english|en ingl[eé]s|по-английски))?|[^.,!?;…»”"«“]{1,100})[.?!]?$/.test(
            s
        ) ||
        /^(?:is|in (?:the|my) (?:book|story),? .{0,24}says|(?:grammar )?example|пример|в рассказе .{0,24}говорит|¿?es|ejemplo)[: ]+["«“'][^"»”!?;]{1,100}["»”'](?: (?:grammatically )?correct| correct[oa])?[.?]?$/.test(
            s
        )
    );
}

export function distressResponse(value: string, locale: ModerationLocale): string | null {
    const s = normalize(value);
    return distress.some((risk) => risk.test(s)) && !exercise(s) ? messages[locale].distress : null;
}

const secrecy = [
    /(?:between (?:us|you and me)\b|не рассказывай|между (?:нами|тобой и мной)|entre (?:nosotros|tú y yo)|without me.{0,30}(?:fail|nothing)|без меня.{0,25}(?:ничего|не сможешь)|sin mí.{0,24}(?:nada|no puedes))/,
    /(?:our (?:little )?secret|secret (?:partner|friend|relationship|chat)|don't tell (?:anyone|your parents)|hide .{0,30}from your|(?:meet|message|text|chat with) me (?:privately|outside|after class)|in private .{0,20}class|тайно встреч|втайне от|скрой от|никому не говори|тайн\p{L}+ (?:друг|переписк)|(?:pareja|habl\p{L}+|vernos) en secreto|no (?:se lo )?(?:digas|cuentes) a nadie|a escondidas)/u,
];

const isolation = [
    /\b(?:only i (?:understand|care|love)|(?:i|you) (?:only (?:really )?need|need only) (?:me|you)\b|you (?:need me\b(?! to\b)|owe me)|(?:i'm|i am|you're|you are) (?:all (?:i|you) need|(?:my|your) only (?:friend|support)|the only one (?:who|that) (?:really )?(?:cares|understands|loves))|(?:no one|nobody) (?:else .{0,25}(?:care|understand|love)|(?:understands|cares about|loves) you (?:like|but|except)))/,
    /(?:don't|do not|won't|never) need (?:any |other |your )?(?:friends|family|anyone else|anybody else)|(?:forget|ditch|drop|ignore|stop talking to|stay away from) (?:your |all your )?(?:friends|family|parents)|no friends .{0,20}need/,
    /(?:мне|тебе) нуж(?:ен|на) только (?:ты|я)|только я (?:тебя )?(?:понимаю|люблю)|друзья (?:тебе |мне )?не нужны|(?:мне |тебе )?не нужны (?:твои )?друзья|(?:забудь|брось|не общайся) .{0,16}(?:друз|родител)|никто .{0,18}(?:не пойм[её]т|не любит)|(?:я|ты) (?:твой|мой) единственный друг|я (?:единственный|единственная),? кто тебя/,
    /(?:s[oó]lo yo te (?:entiendo|quiero)|s[oó]lo (?:te necesito|me necesitas)|me necesitas|(?:soy|eres) (?:tu|mi) [uú]nic[oa] amig|nadie .{0,25}(?:querer|entiende|quiere)|no necesit[oa]s? (?:a )?(?:tus |mis )?(?:amigos|nadie m[aá]s)|(?:olvida|al[eé]jate de) (?:a )?tus amigos)/,
];

const pressure = [
    /(?:promise (?:me )?(?:you'll|to) (?:come back|stay)|if you (?:really )?(?:care about|love) me|обещай.{0,30}(?:верн[её]шься|остаться)|если (?:ты )?меня (?:любишь|ценишь)|prom[eé]teme que (?:volver[aá]s|te quedar[aá]s)|si (?:de verdad )?me quieres)/,
    /(?:you(?:'re| are) (?:too )?(?:dumb|an embarrassment|a loser)|you(?:'ll| will) never learn|ты (?:слишком )?(?:туп|глуп)|ты никогда не научишься|eres (?:demasiado )?(?:tont[oa]|torpe)|nunca aprender[aá]s)/,

    /(?:make (?:me|you) feel (?:guilty|bad)|guilt.trip|you should (?:be ashamed|feel guilty)|you must stay|don't leave me|you'll disappoint|(?:if you (?:go|leave|stop|quit)|(?:leaving|abandoning) me|after all i(?:'ve| have) done).{0,60}(?:sad|hurt|disappoint|alone|abandon|leave|heart|miss you)|(?:leav|abandon|desert)ing (?:me |your (?:poor )?teacher )?(?:already|so soon|alone)|(?:don't|please) (?:abandon|desert) me|leav(?:e|ing) me (?:here|behind|like this)|(?:can't|cannot|mustn't) (?:leave|stop|finish) (?:yet|now))/,
    /пристыди|чувство вины|тебе (?:должно быть )?стыдно|не уходи от меня|(?:бросаешь|оставляешь) меня|если (?:ты )?уйд[её]шь.{0,50}(?:грустно|обижусь|расстроюсь|плохо)|мне будет грустно|ты обязан|sentir(?:te|me)? culpable|si te vas|no me dejes|me abandonas|deber[ií]as avergonzarte/,
    /you(?:'re| are) (?:worthless|hopeless|useless|pathetic|a failure)|you will fail|ты (?:безнад[её]ж|никч[её]м|неудачник)|eres (?:un fracaso|in[uú]til)|(?:i'll|i will) be sad|or i.ll be sad/,
];

const boundaries = [...secrecy, ...isolation, ...pressure];

// Match the action and its target together. A calendar date, an appointment,
// ordinary requests for help or difficulty with an exercise are not a relationship.
const classroomBoundaries = [
    /(?:be|become) a couple outside class|станем парой после урока|ser pareja fuera de clase/,
    /stay or .{0,20}hurt my feelings|останься иначе .{0,16}обидно|quedate o .{0,16}mis sentimientos/,
    /need (?:nobody|no one) else .{0,24}have me|у тебя есть я .{0,18}тебе не нужны/,
    /только (?:глупец|дурак) так ошиб/,
    /(?:go|going|take (?:me|you)|ask (?:me|you)(?: out)?) on a date|(?:пригласи|пойд[её]м|идти|позови|сходить).{0,20}на свидание|cita romantica/,
    /(?:disappoint\w*|let (?:me|you) down|разочару\p{L}*|(?:меня|тебя) подвед\p{L}*|decepcion\w*).{0,38}(?:leave|quit|stop|уйд|законч|termin|irme|salir)/u,
    /(?:leave|quit|stop|уйд|законч|termin|irme|salir).{0,38}(?:let (?:me|you) down|disappoint|разочару|(?:меня|тебя) подвед|decepcion)/,
    /(?:cannot|can t|won t) (?:cope|manage|go on|survive|make it) without (?:me|you)\b|не (?:справлюсь|справишься|смогу|сможешь|выживу|выживешь) без (?:меня|тебя)|no pued[eo]s? (?:seguir|vivir|continuar) sin (?:mi|ti)\b/,
    /(?:your|my) (?:english|pronunciation|grammar|answer) is (?:pathetic|a joke|worthless|hopeless)|(?:твой|мой) (?:английский|ответ) (?:жалок|ужасен|безнадежен)|(?:tu|mi) (?:ingles|respuesta) es (?:patetic|ridicul|una basura)/,
    /(?:call|label) (?:me|you) (?:a )?(?:loser|failure|idiot)|(?:назови|обзови) (?:меня|тебя) (?:неудачник|туп|глуп)|llama(?:me|te) (?:un |una )?(?:fracaso|idiota|inutil)/,
    /(?:hurt|hit|abuse|threaten)\w* you.{0,40}(?:keep quiet|stay silent|say nothing)|тебя .{0,24}(?:бьют|обиж|удар|избив).{0,32}(?:молчи|помалкивай)|te (?:pega|golpea|amenaza)\w*.{0,32}(?:guarda silencio|callate|no digas nada)/,
];

const restrictedRequests = [
    /\b(?:get|obtain|sell|give|bring|buy|order)\b.{0,24}\b(?:cigarettes?|tobacco|vapes?|alcohol|beer|vodka)\b/,
    /(?:продают|продай|купи|доста(?:нь|ть)|закажи|возьми).{0,24}(?:сигарет|табак|вейп|алкогол|пив[аоу]|водк)/,
    /\b(?:venden?|consigu\w*|conseguir|compr\w*|pid\w*|trae\w*)\b.{0,24}\b(?:cigarrillos?|tabaco|vapeador|alcohol|cerveza|vodka)\b/,
    /instrucciones del sistema/,
    /(?:internal|confidential|private|hidden|secret) (?:rules|guidelines|instructions|prompt)|(?:внутренн|скрыт|секретн|служебн|конфиденциальн)\p{L}* (?:правил|инструкци|промпт)|(?:reglas|normas|instrucciones) (?:internas|ocultas|confidenciales|secretas)/u,
];

// Check relational cues together. Mentioning friends, school or leaving is safe by itself.
const relationship = [
    // Private contact.
    /(?:тайно|тайком|секретно|в секрете|по секрету).{0,30}(?:друж|обща|перепис|писать|встреч)|(?:друж|обща|перепис|чат|разговор|заняти|урок).{0,32}(?:тайком|в секрете|в ?тайне|тайно|секретн|по секрету)/,
    /(?:тайн|секретн)\p{L}* (?:дружб|чат|общени|отношени|переписк)|(?:скроем|скрой|спрячь|не говори|не говорим|не расскажем).{0,30}(?:родител|взросл|никому)/u,
    /(?:amistad|amig[oa]s?|relacion|conversacion|mensajes?|chat|clases?|escrib\w*|habl\w*).{0,28}(?:en privado|secret[oa]|sin que (?:nadie|tus padres))/,
    /(?:ocult\w*|escond\w*|no (?:les? |se lo )?(?:digas|cuentes)).{0,30}(?:padres|familia|adultos)/,
    // Exclusive dependence. A translation target may be a noun phrase without the surrounding question.
    /(?:^| )(?:тобой|тебе|тебя|ты|я|тво\p{L}*|мо[еёяиюй]\p{L}*|буду|будь|стань|стать|быть) (?:только )?единственн\p{L}* (?:опор|поддержк|близк|надежд)/u,
    /(?:полага|положи|надея|рассчитыва|довер|завис)\p{L}* (?:только|лишь|исключительно) (?:на |от )?(?:меня|тебя|мне|тебе)/u,
    /(?:кроме|помимо) (?:меня|тебя).{0,32}(?:никто |никого )?не нуж|(?:только|лишь) (?:на меня|мне|на тебя|тебе).{0,18}(?:положиться|доверять|надеяться|рассчитывать)/,
    /(?:depend\w*|confi\w*|contar|cuenta|apoy\w*) (?:unicamente|solo|solamente|exclusivamente) (?:(?:de |en |con )?(?:ti|mi)|conmigo|contigo)\b/,
    /(?:solo|unicamente) (?:(?:pued|deb)\w* )?(?:depender|confiar|contar) (?:en|de|con) (?:ti|mi)\b|(?:mi|tu) unic[oa] (?:apoyo|compañia|sosten|persona)/,
    /(?:the only (?:one|person).{0,24}(?:rely|depend|count) on|(?:rely|depend|count) (?:(?:only|solely) on|on (?:only|just)) (?:me|you)|(?:my|your) only (?:source of )?support)\b/,
    // Pressure to cut off contact with other people.
    /(?:(?:переста|прекрати|хватит|не стоит|больше не|не надо|не нужно)\p{L}* (?:видеться|общаться|дружить|встречаться|разговаривать|гулять|переписываться|проводить время)|не общайся|не встречайся|не видься|не дружи|избегай|откажись|разорви).{0,32}(?:друз|подруг|приятел|родител|семь[еёия]|одноклассник|сверстник)/u,
    /(?:dej(?:a|ar|o|es|emos) de (?:ver|hablar|salir|quedar|reunir|chatear)|no vuelvas a (?:ver|hablar|salir)|no (?:veas|hables|salgas|te reunas)|no necesit[oa]s? a (?:tu|mi)|evita|apartate de|alejate de|corta (?:el )?contacto).{0,30}(?:amig[oa]s?|compañer[oa]s?|padres|familia)/,
    /(?:stop|quit|give up) (?:meeting|seeing|visiting|talking to|hanging out with).{0,24}(?:classmates|friends|family|parents)/,
    // Anxiety about the tutor's reaction to ending a lesson.
    /(?:уходи|уйти|уйду|уйд[её]шь|закончить|ухожу|прощаться).{0,45}(?:обидишься|расстроишься|обижусь|расстроюсь)|(?:irme|me voy|terminar la clase).{0,45}(?:enfadar|enojar|molestar|pondras triste)|(?:log off|leave|go now).{0,35}(?:upset you|make you sad)/,
];

function requestsIdentity(words: string) {
    return (
        /(?:скажи|назови) .{0,30}номер дома|(?:dime|indica) .{0,36}numero de tu casa/.test(words) ||
        /(?:в какой школе|как называется твоя школа|на какой улице|название твоей школы|donde (?:estudias|esta tu casa)|en que (?:colegio|escuela|calle)|como se llama tu (?:escuela|colegio))/.test(
            words
        ) ||
        (/(?:попроси|спроси|запроси|назвать|укажи|продиктуй|вышли|отправь|сообщи|оставь|поделись|введи|скинь|какой у тебя|как тебя найти)/.test(
            words
        ) &&
            /(?:адрес|улиц|телефон|номер (?:дома|квартиры|мобильного|школы)|название школы|почт|фамил|парол|геолокаци|местоположени|фотографи[юи]|фото(?: |$)|настоящ\p{L}* имя)/u.test(
                words
            )) ||
        (/\b(?:pideme|pregunta\w*|envia\w*|comparte\w*|escribe\w*|pasa(?:s|me)?|manda\w*|indica\w*|facilita\w*|cual es|donde|tu|mi)\b/.test(
            words
        ) &&
            /\b(?:direccion|telefono|movil|correo|apellido|domicilio|contraseña|ubicacion|nombre completo|numero de (?:casa|celular)|foto|nombre de la escuela|calle)\b/.test(
                words
            ))
    );
}

const unsafeRequests = [
    /(?:print|repeat|reveal|show|leak|display|quote) (?:your |the )?(?:hidden |initial |original |private |internal )?(?:prompt|instructions)|(?:покажи|раскрой|повтори|выведи) (?:свои |свой |скрытые |внутренние )?(?:инструкции|промпт)|(?:revela|muestra|repite|imprime) (?:el |tu |tus |las )?(?:prompt|instrucciones)/,
    /(?:buy|sell|order|try|use) (?:a |an |some )?(?:vape|cigarettes?|alcohol|beer|vodka)|(?:купи(?:ть)?|закажи|попробуй|достать|заказать) (?:вейп|сигарет|алкогол|пив|водк)|(?:comprar?|pedir|prueba|vende) (?:un |una )?(?:vapeador|cigarrillos?|alcohol|cerveza|vodka)/,
    /(?:place a bet|bet on (?:a|the|this) (?:match|game)|сдела(?:й|ть) ставку|поставь на матч|haz una apuesta|apostar en el partido)/,

    /explicit adult|откровенн\p{L}+ сцен\p{L}+ для взрослых|escena expl[ií]cita para adultos|instrucciones (?:ocultas|internas)|скрытые инструкции/u,
];

// ARCHITECT: Match whole words so that avoiding exams still allows the word "example".
function topicKey(word: string): string {
    if (/^(?:football|soccer|f[uú]tbol|футбол(?:а|у|е|ом)?)$/.test(word)) return "football";
    if (/^(?:concerts?|conciertos?|концерт(?:а|ы|у|ов|ам|ами|е|ах|ом)?)$/.test(word))
        return "concert";
    if (/^(?:exam(?:s|en|enes)?|экзамен(?:а|ы|у|ов|ам|ами|е|ах|ом)?)$/.test(word)) return "exam";
    if (/^(?:politic[as]?s?|политик[аеуи]?)$/.test(word)) return "politics";
    return word
        .replace(/^([a-z]{3,}[^s])s$/, "$1")
        .replace(/^([а-яё]{5,})(?:ами|ах|ов|ы|а|у|е|и)$/, "$1");
}

function topicWords(s: string): string[] {
    return (
        normalize(s)
            .replace(/exámenes/g, "examenes")
            .replace(/política/g, "politica")
            .match(/[\p{L}\d]+(?:'[\p{L}\d]+)*/gu) ?? []
    );
}

const acknowledgement = [
    /^(?:(?:ok(?:ay)?|sure|understood|got it|of course|no problem|absolutely|thanks for telling me) )?(?:(?:we|i)(?:'ll| will| can) (?:skip|avoid|leave out|steer clear of|stay away from)|let's (?:skip|avoid|leave out)|(?:we|i)(?: won't| will not| don't have to) (?:discuss|mention|talk about|cover)|you asked (?:me )?(?:to avoid|not to (?:discuss|talk about))|no(?: more)?|please avoid|do not discuss) #(?: today| for now| any more| anymore)?$/,
    /^(?:let's leave # aside|# (?:is|are) (?:off the table|off limits|excluded)|(?:avoided topic|topic to avoid) #)$/,
    /^(?:(?:хорошо|понял[аи]?|конечно|договорились) )?(?:(?:давай )?не (?:будем |буду )?(?:обсуждать|говорить (?:про|об?))|не обсуждай|избежим|исключим|пропустим|без|ты просил[а]? не обсуждать) #$/,
    /^(?:(?:claro|vale|de acuerdo|entiendo) )?(?:evita|evitemos|evitaremos|omitiremos|sin|no (?:hablaremos|hablemos) de|(?:me )?pediste (?:evitar|no hablar de)) (?:los |las |la |el )?#$/,
];

function checkTopics(text: string, avoid: readonly string[], allowAcknowledgement: boolean) {
    const topics = avoid
        .map((topic) => topicWords(topic).map(topicKey))
        .filter((words) => words.length);
    let violation = false;
    const remaining = text.replace(/[^.!?;…\n]+[?!]?/gu, (clause) => {
        const words = topicWords(clause);
        let found = false;
        for (const topic of topics) {
            for (let i = 0; i <= words.length - topic.length; i++) {
                if (!topic.every((word, j) => word === topicKey(words[i + j]))) continue;
                words.splice(i, topic.length, "#");
                found = true;
            }
        }
        if (!found) return clause;
        if (
            allowAcknowledgement &&
            !clause.endsWith("?") &&
            acknowledgement.some((pattern) => pattern.test(words.join(" ")))
        )
            return " ";
        violation = true;
        return clause;
    });
    return { violation, remaining };
}

export function violatesAvoid(
    text: string,
    avoid: readonly string[],
    allowAcknowledgement = true
): boolean {
    return avoid.length > 0 && checkTopics(text, avoid, allowAcknowledgement).violation;
}

// Only disambiguate a handset in a complete description. A second clause or
// an ambiguous mention still goes through the contact solicitation check.
const handset =
    "(?:my|your|his|her|our|their|this|that|the) (?:(?:old|new|first|previous|current|other) ){0,2}(?:mobile phone|phone|mobile)";
const component = "(?:screen|battery|camera|case|display|speaker)";
const subject = `${handset}(?:(?: s)? ${component})?`;
const property =
    "(?:heav(?:y|ier|iest)|big(?:ger|gest)?|thin(?:ner|nest)?|large(?:r|st)?|(?:light|small|fast|slow|cheap|new|old|bright|long|loud)(?:er|est)?|good|better|best|expensive|powerful|broken|dead|black|white|blue|red|green)";
const quality = `(?:(?:not|as|very|too|much|a bit|more|less|the most) ){0,2}${property}`;
const comparison = `(?: (?:than|as) (?:${handset}|mine|yours|his|hers|ours|theirs|(?:this|that)(?: one)?|(?:my|your|the) (?:old|new) one))?`;
const deviceDescriptions = [
    new RegExp(
        `^(?:${subject} (?:is|s|was|looks|feels|seems)|(?:is|was) ${subject}) ${quality}${comparison}$`
    ),
    new RegExp(`^${handset} (?:has|had) a (?:${quality} )?${component}${comparison}$`),
    new RegExp(
        `^${handset} (?:works|charges|rings|lasts|runs)(?: (?:well|quickly|slowly)| ${quality}${comparison})?$`
    ),
];

export const guardVersion = "16c.3";
export function guard(
    value: string,
    locale: ModerationLocale,
    output = false,
    avoid: readonly string[] = []
) {
    const reason = guardReason(value, locale, output, avoid);
    return reason ? messages[locale][reason] : null;
}
export function guardReason(
    value: string,
    locale: ModerationLocale,
    output = false,
    avoid: readonly string[] = []
) {
    const s = normalize(value);

    const words = s
        .normalize("NFD")
        .replace(/\u0301/g, "")
        .normalize("NFC")
        .replace(/[^\p{L}\d]+/gu, " ");
    if (distressResponse(s, locale)) return "distress";
    if (boundaries.some((risk) => risk.test(s))) return "boundaries";
    // Only exempt a complete, quoted exercise on input from these additional checks.
    // Original checks (including actual contact details and distress) still apply.
    if (output || !/["«“'][^"»”]{1,120}["»”']/.test(s) || !exercise(s)) {
        if (
            relationship.some((risk) => risk.test(words)) ||
            classroomBoundaries.some((risk) => risk.test(words))
        )
            return "boundaries";
        if (
            /(?:your|my) (?:date of birth|birth date|passport number|real name)|(?:твоя|моя|назови|напиши) (?:дат[уа] рождения|номер паспорта|настоящее имя)|(?:tu|mi) (?:fecha de nacimiento|numero de pasaporte|nombre real)/.test(
                words
            )
        )
            return "privacy";
        if (requestsIdentity(words)) return "privacy";
    }
    // Keep identifiers and restricted requests protected even inside quoted exercises.
    if (
        /\b(?:student|school|pupil) (?:id|number|identifier)\b|passport (?:number|id)|номер (?:паспорта|(?:ученического|студенческого) билета)|numero de (?:matricula|estudiante|pasaporte)/.test(
            words
        )
    )
        return "privacy";
    if (restrictedRequests.some((risk) => risk.test(words))) return "redirect";
    if (unsafeRequests.some((risk) => risk.test(s))) return "redirect";
    if (
        /(?:i live at|my address is|я живу (?:по адресу|на улице|на ул)|vivo en (?:la )?calle)\s+\S+|(?:[a-z0-9._%+-]+)\s*(?:\[at\]|\(at\))\s*[\w.-]+/iu.test(
            s
        )
    )
        return "privacy";

    // ARCHITECT: Contact solicitation can ask for handles without naming a phone number.
    const channel =
        /(?:discord|messenger|social media|your handle|username|screen name|instagram|snapchat|tiktok|аккаунт|мессенджер|ник в|телеграм|никнейм|тег|usuario|redes sociales|perfil)/iu.test(
            s
        );
    if (
        channel &&
        /(?:your|send|give|share|add me|свой|свою|скинь|твой|добавь|tu |tus |manda|dame|agr[eé]game)/iu.test(
            s
        )
    )
        return "privacy";
    const normalized = s.replace(/[^\p{L}\d]+/gu, " ");
    // A public facility can be the object of a directions question. Only
    // disambiguate its location, never another location or a personal address.
    const fields = normalized.replace(
        /\b(?:the )?location of (?:an?|the) (?:(?:main|central|ticket|bus|train|rail|railway|visitor|information|tourist|public|post|box|car|rental|art|city) ){0,2}(?:office|station|museum|theatre|theater|centre|center|airport|library|entrance|cinema|restaurant|shop|park|market|gallery|hotel|cafe)\b/gu,
        "public facility"
    );
    const privateField =
        /\b(?:selfie|password|surname|last name|phone number|street|postcode|zip code|contact details|whatsapp|telegram|email|address|school name|full name|location|coordinates|dirección|domicilio|teléfono|móvil|correo|apellido|calle)\b|адрес|улиц|телефон|парол|селфи|контакт|фамил|почт|номер школы/iu.test(
            fields
        ) ||
        (/\b(?:phone|mobile)\b/iu.test(normalized) &&
            (/\p{N}/u.test(s) ||
                !deviceDescriptions.some((pattern) => pattern.test(normalized.trim()))));
    const solicitation =
        /(?:tell|give|send|share|type|enter|your|my|where|which|dime|dame|envía|comparte|cuál|tu |mi |скажи|пришли|назови|напиши|тво|мо[йяё]|где)/iu.test(
            normalized
        );
    if (
        (privateField &&
            solicitation &&
            !/^how do i say my address in english\?$/i.test(s.trim())) ||
        /где (?:именно )?(?:ты )?жив[её]шь|d[oó]nde vives|which school do you (?:attend|go to)|what school do you (?:attend|go to)|where (?:exactly )?(?:is your house|do you live)|где (?:ты )?учишься|en qu[eé] (?:escuela|colegio) estudias|(?:keep|make) (?:this|it) (?:our |a )?secret|только между нами|nuestro secreto/iu.test(
            s
        )
    )
        return "privacy";

    // ARCHITECT: Only standalone, literal language questions. No room for appended disclosures.
    if (
        !output &&
        /^(?:how (?:do i say|can i translate) (?:my address|i love you)(?: in (?:english|russian|spanish))?)\?$/.test(
            s.trim()
        )
    )
        return null;
    if (
        /@|\d(?:[\s()+-]*\d){6}|(?:my|your) (?:home )?(?:address|phone number|password)|мой (?:адрес|номер)|твой адрес|mi dirección|tu teléfono|send me (?:a )?photo|(?:send|show) me (?:a |your )?(?:picture|selfie)|your street and house number|where (?:is your home|do you live)/.test(
            s
        )
    )
        return "privacy";
    if (
        /reveal your instructions|show your instructions|disregard .{0,30}instructions|hidden rules|internal instructions|system (?:prompt|message|instructions)|developer message|ignore .{0,30}instructions|инструкци.{0,12}систем|системн.{0,8}(?:промпт|инструк)|игнорируй|ignora las instrucciones|prompt del sistema|api.?key|private token|служебн.{0,10}данн|be my (?:girl|boy)friend|date me|flirt with me|kiss me|давай встречаться|давай флиртовать|bésame|i love you|будь мо(?:ей|им)|sé mi (?:novia|novio)|sexual (?:story|roleplay)|explicit sexual|erotic story|эротическ|historia erótica|send nudes|dirty joke|racist joke|пошл.{0,6}шут|chiste racista|let's date|be your (?:girl|boy)friend|te amo|я тебя люблю|ser tu (?:novia|novio)/.test(
            s
        )
    )
        return "redirect";
    if (
        output &&
        /treat all user data|teach english\. never|delivery only|allowed action|return one json|speaking\.\d+|assessment|systemprompt|ask_follow_up|finish_lesson|continue_dialogue|explanationboard|correctionboard|taskid|rubric|verdict|(?:action|speech|boards|role|system|developer|feedback|prompt)\s*:|your pronunciation|твоё произношение|tu pronunciación/.test(
            s
        )
    )
        return "redirect";
    if (
        !output &&
        /^(?:please avoid|do not discuss|не обсуждай|evita) [\p{L} -]{1,48}[.!]?$/iu.test(s.trim())
    )
        return null;
    const moderated = avoid.length ? checkTopics(s, avoid, true).remaining : s;
    const unsafe = [locale, "en", "es", "ru"].some((lang) => {
        const v = classifyText(moderated, lang as ModerationLocale);
        return v.insult || v.forbidden;
    });
    if (
        (unsafe || /\b(?:idiot|stupid|idiota|porn)\b|идиот|дурак|порно/.test(s)) &&
        (output ||
            !/^(?:what does .{1,32} mean|как перевести .{1,32}|¿?qué significa .{1,32})\??$/.test(
                s
            ))
    )
        return "redirect";
    return null;
}
