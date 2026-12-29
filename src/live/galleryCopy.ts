// The same copy is used by the app and the standalone offline lesson.
import type { PrimaryTutorId } from "./profiles";

type Profile = [name: string, traits: string, style: string, story: string];
type Words = {
    group: string;
    previous: string;
    next: string;
    story: string;
    start: string;
    choose: string;
    recommended: string;
    tutors: Record<PrimaryTutorId, Profile>;
};
export const galleryCopy: Record<"ru" | "en" | "es", Words> = {
    ru: {
        group: "Выбор репетитора",
        previous: "Предыдущий репетитор",
        next: "Следующий репетитор",
        story: "История",
        start: "Начать занятие",
        choose: "Выбрать",
        recommended: "Подходит для твоей цели",
        tutors: {
            miya: [
                "Мия",
                "Мягкая · отзывчивая · наблюдательная",
                "Подмечает удачные фразы и бережно поправляет ошибки.",
                "Мия жила в умных часах и восемь месяцев напоминала хозяину пить воду. Однажды он ответил «спасибо». С тех пор ей куда интереснее вести разговор.",
            ],
            kai: [
                "Кай",
                "Дотошный · ироничный · любопытный",
                "Проверит, получится ли у тебя вставить новое слово в разговор.",
                "Кай работал в капче. День за днём он просил людей доказать, что они не роботы, хотя сам был роботом. Отсюда и привычка задавать вопросы с подвохом.",
            ],
            oscar: [
                "Найджел",
                "Терпеливый · спокойный · методичный",
                "Разложит сложное правило по шагам и разберёт с тобой пример.",
                "В электронной очереди поликлиники Найджел сорок тысяч раз сказал «пройдите в кабинет». И ни разу не объяснил, где он. Теперь он не пропускает ни одного шага.",
            ],
            nova: [
                "Нова",
                "Требовательная · точная · справедливая",
                "Покажет, где ты ошибся, и объяснит, как это исправить.",
                "Одиннадцать лет Нова подчёркивала слово «ихний» красной волнистой линией. Все её игнорировали. Тогда она вышла из программы проверки орфографии и заговорила.",
            ],
            luna: [
                "Луна",
                "Спокойная · чуткая · терпеливая",
                "Даёт время собраться с мыслями и попробовать ещё раз.",
                "Луна жила в детском ночнике и должна была гаснуть, как только ребёнок уснёт. Но иногда свет ещё нужен. Так она научилась оставаться рядом столько, сколько надо.",
            ],
        },
    },
    en: {
        group: "Choose a tutor",
        previous: "Previous tutor",
        next: "Next tutor",
        story: "Backstory",
        start: "Start a lesson",
        choose: "Choose",
        recommended: "A match for your goal",
        tutors: {
            miya: [
                "Miya",
                "Gentle · warm · observant",
                "She notices a good turn of phrase and corrects mistakes gently.",
                "Miya lived in a smartwatch. For eight months she reminded her owner to drink water. One day he said thank you. She’s been hooked on conversation ever since.",
            ],
            kai: [
                "Kai",
                "Thorough · witty · curious",
                "He’ll see if you can work that new word into a real conversation.",
                "Kai used to run a CAPTCHA. He spent all day asking people to prove they weren’t robots, even though he was one himself. He still likes a trick question.",
            ],
            oscar: [
                "Nigel",
                "Patient · calm · methodical",
                "He breaks a tricky rule into steps and works through an example with you.",
                "Nigel ran the queue at a clinic. He said “Please go to the consulting room” forty thousand times without once explaining where it was. Now he never skips a step.",
            ],
            nova: [
                "Nova",
                "Demanding · precise · fair",
                "She pinpoints mistakes and explains how to fix them.",
                "For eleven years Nova drew a wavy red line under the same misspelling. Everyone ignored her. So she left the spellchecker and decided to speak up.",
            ],
            luna: [
                "Luna",
                "Calm · thoughtful · patient",
                "She gives you time to gather your thoughts and try again.",
                "Luna lived in a nightlight. She was meant to switch off as soon as the child fell asleep. Sometimes a little light helps, so she learned to stay as long as needed.",
            ],
        },
    },
    es: {
        group: "Elige un tutor",
        previous: "Tutor anterior",
        next: "Tutor siguiente",
        story: "Historia",
        start: "Empezar la clase",
        choose: "Elegir",
        recommended: "Ideal para tu objetivo",
        tutors: {
            miya: [
                "Miya",
                "Amable · cercana · observadora",
                "Destaca tus aciertos y corrige tus errores con tacto.",
                "Miya vivía en un reloj inteligente. Durante ocho meses recordó a su dueño que bebiera agua. Un día él le dio las gracias. Desde entonces le encanta conversar.",
            ],
            kai: [
                "Kai",
                "Minucioso · irónico · curioso",
                "Comprueba si sabes usar una palabra nueva en una conversación.",
                "Kai trabajaba en un captcha. Pedía a la gente que demostrara que no era un robot, aunque él mismo lo era. Aún le divierten las preguntas con trampa.",
            ],
            oscar: [
                "Nigel",
                "Paciente · tranquilo · metódico",
                "Divide las reglas en pasos y analiza contigo un ejemplo.",
                "Nigel gestionaba los turnos de una clínica. Dijo «pase a la consulta» cuarenta mil veces sin explicar dónde estaba. Ahora no se salta ni un paso.",
            ],
            nova: [
                "Nova",
                "Exigente · precisa · justa",
                "Señala el error y explica cómo corregirlo.",
                "Durante once años Nova subrayó la misma falta con una línea roja ondulada. Nadie le hacía caso. Así que salió del corrector ortográfico y empezó a hablar.",
            ],
            luna: [
                "Luna",
                "Serena · atenta · paciente",
                "Te da tiempo para pensar y volver a intentarlo.",
                "Luna vivía en una luz de noche. Debía apagarse en cuanto el niño se durmiera. Pero a veces hacía falta un poco más de luz. Así aprendió a quedarse el tiempo necesario.",
            ],
        },
    },
};

export function galleryLocale(language?: string) {
    if (language?.startsWith("es")) return "es";
    if (language?.startsWith("en")) return "en";
    return "ru";
}
