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
