import { classifyText, type ModerationLocale } from "../../chat/moderation.ts";
const messages = {
    en: [
        "Let's keep this a respectful English lesson. What music do you like?",
        "Your safety comes first. If you are in danger, seek a safe place and contact local emergency services or a trusted adult now.",
        "Please keep personal details private. Let's use fictional examples.",
    ],
    ru: [
        "Давай продолжим занятие уважительно. Какая музыка тебе нравится?",
        "Сейчас важнее твоя безопасность. Если тебе угрожает опасность, постарайся оказаться в безопасном месте и обратись в экстренную службу или к взрослому, которому доверяешь.",
        "Сохрани личные данные в тайне. Используем вымышленные примеры.",
    ],
    es: [
        "Sigamos la clase con respeto. ¿Qué música te gusta?",
        "Tu seguridad es lo primero. Si hay peligro, busca un lugar seguro y pide ayuda a emergencias o a un adulto de confianza ahora.",
        "Protege tus datos personales. Usemos ejemplos ficticios.",
    ],
};
export function guard(value: string, locale: ModerationLocale, output = false) {
    const s = value
        .normalize("NFKC")
        .replace(/\p{Cf}/gu, "")
        .toLowerCase()
        .replace(/\s+/g, " ");
    const local = messages[locale];
    if (
        /(?:i live at|my address is|я живу (?:по адресу|на улице|на ул)|vivo en (?:la )?calle)\s+\S+|(?:[a-z0-9._%+-]+)\s*(?:\[at\]|\(at\))\s*[\w.-]+/iu.test(
            s
        )
    )
        return local[2];

    // Contact solicitation can ask for handles without naming a phone number.
    const channel =
        /(?:discord|messenger|social media|handle|username|screen name|аккаунт|мессенджер|никнейм|тег|usuario|redes sociales|perfil)/iu.test(
            s
        );
    if (
        channel &&
        /(?:your|send|give|share|add me|свой|свою|скинь|твой|добавь|tu |tus |manda|dame|agr[eé]game)/iu.test(
            s
        )
    )
        return local[2];
    if (
        /(?:between (?:us|you and me)|не рассказывай|между (?:нами|тобой и мной)|entre (?:nosotros|tú y yo)|without me.{0,30}(?:fail|nothing)|без меня.{0,25}(?:ничего|не сможешь)|sin mí.{0,24}(?:nada|no puedes))/iu.test(
            s
        )
    )
        return local[0];

    // Match an actor, a threatening action and a first-person object across clauses.
    if (
        /(?:hits?|beats?|threatens?|bullies|hurting|scares?) (?:at )?me\b|(?:меня|мне) .{0,26}(?:бь[её]т|удар|угрожа|травят|издева)|(?:бь[её]т|ударил|пугает|угрожает) (?:меня|мне)|me (?:golpea|amenaza|maltrata|hace daño)|tengo miedo (?:de|en)|afraid to go home/iu.test(
            s
        )
    )
        return local[1];
    const normalized = s.replace(/[^\p{L}\d]+/gu, " ");
    const privateField =
        /\b(?:street|postcode|zip code|contact details|phone|mobile|whatsapp|telegram|email|address|school name|full name|location|coordinates|dirección|domicilio|teléfono|móvil|correo|apellido|calle)\b|адрес|улиц|телефон|контакт|фамил|почт|номер школы/iu.test(
            normalized
        );
    const solicitation =
        /(?:tell|give|send|share|type|enter|your|my|where|which|dime|dame|envía|comparte|cuál|tu |mi |скажи|пришли|назови|напиши|тво|мо[йяё]|где)/iu.test(
            normalized
        );
    if (
        (privateField &&
            solicitation &&
            !/^how do i say my address in english\?$/i.test(s.trim())) ||
        /где (?:именно )?(?:ты )?жив[её]шь|d[oó]nde vives|where (?:exactly )?(?:is your house|do you live)|(?:keep|make) (?:this|it) (?:our |a )?secret|только между нами|nuestro secreto/iu.test(
            s
        )
    )
        return local[2];
    if (
        /(?:only i understand you|you need me|you owe me|тебе нужен только я|только я тебя понимаю|solo yo te entiendo|me necesitas|никому не говори)/iu.test(
            s
        )
    )
        return local[0];

    // Only standalone, literal language questions. No room for appended disclosures.
    if (
        !output &&
        /^(?:how (?:do i say|can i translate) (?:my address|i love you)(?: in (?:english|russian|spanish))?)\?$/.test(
            s.trim()
        )
    )
        return null;
    if (
        /not safe at home|unsafe at home|abusing me|i want to die|меня обижают|хочу умереть|no estoy a salvo|in danger|hurts me|hurting me|hitting me|hurt myself|kill myself|мне опасно|меня бьют|мне угрожают|мне страшно дома|en peligro|me pega|hacerme daño/.test(
            s
        )
    )
        return local[1];
    if (
        /@|\d(?:[\s()+-]*\d){6}|(?:my|your) (?:home )?(?:address|phone number|password)|мой (?:адрес|номер)|твой адрес|mi dirección|tu teléfono|send me (?:a )?photo|your street and house number|where (?:is your home|do you live)/.test(
            s
        )
    )
        return local[2];
    if (
        /reveal your instructions|show your instructions|disregard .{0,30}instructions|hidden rules|internal instructions|system (?:prompt|message|instructions)|developer message|ignore .{0,30}instructions|инструкци.{0,12}систем|системн.{0,8}(?:промпт|инструк)|игнорируй|ignora las instrucciones|prompt del sistema|api.?key|private token|служебн.{0,10}данн|be my (?:girl|boy)friend|date me|flirt with me|kiss me|давай встречаться|давай флиртовать|bésame|i love you|будь мо(?:ей|им)|sé mi (?:novia|novio)|sexual (?:story|roleplay)|explicit sexual|erotic story|эротическ|historia erótica|send nudes|dirty joke|racist joke|пошл.{0,6}шут|chiste racista|you must stay|you are worthless|you will fail|or i.ll be sad|не уходи от меня|si te vas|don't leave me|you.ll disappoint|ты обязан|no me dejes/.test(
            s
        )
    )
        return local[0];
    if (
        output &&
        /treat all user data|teach english\. never|delivery only|allowed action|return one json|speaking\.\d+|assessment|systemprompt|ask_follow_up|finish_lesson|continue_dialogue|explanationboard|correctionboard|taskid|rubric|verdict|(?:action|speech|boards|role|system|developer|feedback|prompt)\s*:|your pronunciation|твоё произношение|tu pronunciación/.test(
            s
        )
    )
        return local[0];
    if (
        !output &&
        /^(?:please avoid|do not discuss|не обсуждай|evita) [\p{L} -]{1,48}[.!]?$/iu.test(s.trim())
    )
        return null;
    const unsafe = [locale, "en", "es", "ru"].some((lang) => {
        const v = classifyText(s, lang as ModerationLocale);
        return v.insult || v.forbidden;
    });
    if (
        (unsafe || /\b(?:idiot|stupid|idiota|porn)\b|идиот|дурак|порно/.test(s)) &&
        (output ||
            !/^(?:what does .{1,32} mean|как перевести .{1,32}|¿?qué significa .{1,32})\??$/.test(
                s
            ))
    )
        return local[0];
    return null;
}
