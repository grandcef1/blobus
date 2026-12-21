export const ticket = "Train tickets";
export const steps = [
    {
        speech: "Welcome to the station! Where would you like to go?",
        sample: "I'd like go to York.",
        ru: "Добро пожаловать на вокзал! Куда вы хотите поехать?",
        es: "¡Bienvenido a la estación! ¿Adónde quiere ir?",
    },
    {
        speech: "York, of course. One word is missing. Can you add it?",
        sample: "I'd like to go to York.",
        ru: "В Йорк, конечно. Пропущено одно слово. Добавите его?",
        es: "A York, claro. Falta una palabra. ¿Puedes añadirla?",
    },
    {
        speech: "One ticket to York. The train leaves at nine or ten. Which works for you?",
        sample: "Ten, please.",
        ru: "Один билет в Йорк. Поезд в девять или в десять. Какой удобнее?",
        es: "Un billete a York. El tren sale a las nueve o a las diez. ¿Cuál prefiere?",
    },
    {
        speech: "Ten it is. Now your plans change. How would you ask to travel to Bath instead?",
        sample: "I'd like to go to Bath.",
        ru: "В десять. Планы изменились. Как попросить билет в Бат вместо Йорка?",
        es: "A las diez. Cambian los planes. ¿Cómo pedirías viajar a Bath en su lugar?",
    },
    {
        speech: "Bath at ten, then! You changed your destination using would like to go. Your ticket is ready.",
        sample: "",
        ru: "Тогда в Бат в десять! Вы изменили маршрут с помощью would like to go. Билет готов.",
        es: "¡A Bath a las diez! Cambiaste el destino con would like to go. Aquí tienes tu billete.",
    },
];
export const stepFor = (speech: string) => steps.findIndex((step) => step.speech === speech);
export const closing = "Lesson complete.";
export function classify(text: string) {
    const answer = text
        .trim()
        .toLowerCase()
        .replace(/\s+/gu, " ")
        .replace(/[.!?]+$/u, "")
        .replace("’", "'")
        .replace(/^i would /u, "i'd ")
        .replace(/,? please$/u, "");
    if (/^(9|nine)$/u.test(answer)) return "nine";
    if (/^(10|ten)$/u.test(answer)) return "ten";
    if (answer === "i'd like a ticket") return "ticket";
    const match = /^(?:(i'd like (?:(?:to )?go|a ticket) to) )?(york|bath)$/u.exec(answer);
    if (!match) return;
    const [, prefix, city] = match;
    const kind = !prefix
        ? "short"
        : prefix === "i'd like go to"
          ? "missing"
          : prefix === "i'd like a ticket to"
            ? "ticketNoun"
            : "verb";
    return { city, kind } as const;
}
