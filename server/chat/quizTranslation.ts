import type { Quiz } from "./contract.ts";

type Pair = readonly [string, string];

const SENTENCES: Readonly<Record<string, Pair>> = {
    "We have breakfast at seven.": ["Мы завтракаем в семь.", "Desayunamos a las siete."],
    "Breakfast is ready on the table.": [
        "Завтрак готов на столе.",
        "El desayuno está listo en la mesa.",
    ],
    "She eats breakfast before work.": [
        "Она завтракает перед работой.",
        "Ella desayuna antes de trabajar.",
    ],
    "The weekend starts on Saturday.": [
        "Выходные начинаются в субботу.",
        "El fin de semana empieza el sábado.",
    ],
    "I spend the weekend with friends.": [
        "Я провожу выходные с друзьями.",
        "Paso el fin de semana con amigos.",
    ],
    "Our weekend was quiet and calm.": [
        "Наши выходные были тихими и спокойными.",
        "Nuestro fin de semana fue tranquilo y apacible.",
    ],
    "Our neighbour has a big dog.": [
        "У нашего соседа большая собака.",
        "Nuestro vecino tiene un perro grande.",
    ],
    "The neighbour helped us move.": [
        "Сосед помог нам переехать.",
        "El vecino nos ayudó a mudarnos.",
    ],
    "A new neighbour moved in next door.": [
        "В соседний дом въехал новый сосед.",
        "Un nuevo vecino se mudó a la casa de al lado.",
    ],
    "She feels tired after work.": [
        "Она чувствует усталость после работы.",
        "Ella se siente cansada después del trabajo.",
    ],
    "I was too tired to cook.": [
        "Я слишком устал, чтобы готовить.",
        "Estaba demasiado cansado para cocinar.",
    ],
    "The children were tired by evening.": [
        "К вечеру дети устали.",
        "Los niños estaban cansados al anochecer.",
    ],
    "We went shopping in the morning.": [
        "Мы ходили за покупками утром.",
        "Fuimos de compras por la mañana.",
    ],
    "Shopping is cheaper online.": [
        "Покупать в интернете дешевле.",
        "Comprar por internet es más barato.",
    ],
    "She does her shopping on Fridays.": [
        "Она делает покупки по пятницам.",
        "Ella hace sus compras los viernes.",
    ],
    "We must meet the deadline on Friday.": [
        "Мы должны уложиться в срок в пятницу.",
        "Debemos cumplir el plazo el viernes.",
    ],
    "She missed the deadline by one day.": [
        "Она опоздала со сроком на один день.",
        "Ella incumplió el plazo por un día.",
    ],
    "The client moved the deadline to Monday.": [
        "Клиент перенёс срок на понедельник.",
        "El cliente cambió el plazo al lunes.",
    ],
    "They agreed to extend the deadline.": [
        "Они согласились продлить срок.",
        "Acordaron ampliar el plazo.",
    ],
    "Practice helps me improve fast.": [
        "Практика помогает мне быстро совершенствоваться.",
        "La práctica me ayuda a mejorar rápido.",
    ],
    "He wants to improve his writing.": [
        "Он хочет улучшить свои навыки письма.",
        "Él quiere mejorar su escritura.",
    ],
    "We improve a little every week.": [
        "Мы понемногу совершенствуемся каждую неделю.",
        "Mejoramos un poco cada semana.",
    ],
    "She made the decision alone.": [
        "Она приняла решение самостоятельно.",
        "Ella tomó la decisión sola.",
    ],
    "The decision takes time.": ["Решение требует времени.", "La decisión lleva tiempo."],
    "They postponed the decision until Monday.": [
        "Они отложили решение до понедельника.",
        "Pospusieron la decisión hasta el lunes.",
    ],
    "He is a reliable friend.": ["Он надёжный друг.", "Él es un amigo fiable."],
    "The car is old but reliable.": [
        "Машина старая, но надёжная.",
        "El coche es viejo pero fiable.",
    ],
    "We need a reliable driver.": [
        "Нам нужен надёжный водитель.",
        "Necesitamos un conductor fiable.",
    ],
    "It was a great opportunity.": ["Это была отличная возможность.", "Fue una gran oportunidad."],
    "Do not miss this opportunity.": ["Не упусти эту возможность.", "No pierdas esta oportunidad."],
    "The trip gave her a new opportunity.": [
        "Поездка дала ей новую возможность.",
        "El viaje le dio una nueva oportunidad.",
    ],
    "The trade-off was worth it.": [
        "Компромисс того стоил.",
        "La solución de compromiso valió la pena.",
    ],
    "We accepted a simple trade-off.": [
        "Мы согласились на простой компромисс.",
        "Aceptamos una solución de compromiso sencilla.",
    ],
    "There is always a trade-off in design.": [
        "В дизайне всегда есть компромисс.",
        "Siempre hay una solución de compromiso en el diseño.",
    ],
    "Your assumption is wrong.": ["Твоё предположение неверно.", "Tu suposición es incorrecta."],
    "We questioned the main assumption.": [
        "Мы поставили под сомнение основное предположение.",
        "Cuestionamos la suposición principal.",
    ],
    "The plan rests on one assumption.": [
        "План опирается на одно предположение.",
        "El plan se basa en una suposición.",
    ],
    "Money gives them leverage.": ["Деньги дают им влияние.", "El dinero les da influencia."],
    "He lost all his leverage.": ["Он потерял всё своё влияние.", "Él perdió toda su influencia."],
    "Good data gives us leverage.": [
        "Хорошие данные дают нам влияние.",
        "Los buenos datos nos dan influencia.",
    ],
    "I missed that nuance.": ["Я упустил этот нюанс.", "Se me escapó ese matiz."],
    "This nuance matters a lot.": ["Этот нюанс очень важен.", "Este matiz importa mucho."],
    "She explained every nuance clearly.": [
        "Она ясно объяснила каждый нюанс.",
        "Ella explicó cada matiz con claridad.",
    ],
    "The budget is a constraint.": [
        "Бюджет — это ограничение.",
        "El presupuesto es una limitación.",
    ],
    "We work within one constraint.": [
        "Мы работаем в рамках одного ограничения.",
        "Trabajamos dentro de una limitación.",
    ],
    "That constraint limits the design.": [
        "Это ограничение сужает возможности дизайна.",
        "Esa limitación restringe el diseño.",
    ],
    "The laundry is still wet.": ["Бельё всё ещё мокрое.", "La ropa lavada sigue mojada."],
    "She finished the laundry early.": [
        "Она рано закончила стирку.",
        "Ella terminó de lavar temprano.",
    ],
    "He folded the laundry after dinner.": [
        "Он сложил бельё после ужина.",
        "Él dobló la ropa después de cenar.",
    ],
    "The grocery bill went up.": ["Счёт за продукты вырос.", "La cuenta de la compra subió."],
    "We shared the grocery list.": [
        "Мы поделились списком продуктов.",
        "Compartimos la lista de la compra.",
    ],
    "She carried the grocery bag home.": [
        "Она принесла пакет с продуктами домой.",
        "Ella llevó la bolsa de la compra a casa.",
    ],
    "His commute ends at nine.": [
        "Его дорога на работу заканчивается в девять.",
        "Su trayecto al trabajo termina a las nueve.",
    ],
    "The commute is quiet at night.": [
        "Ночью дорога на работу спокойная.",
        "El trayecto al trabajo es tranquilo por la noche.",
    ],
    "We share the commute by train.": [
        "Мы вместе ездим на работу на поезде.",
        "Compartimos el trayecto al trabajo en tren.",
    ],
    "Music is a cheap hobby.": ["Музыка — недорогое хобби.", "La música es una afición barata."],
    "My hobby takes one evening.": [
        "Моё хобби занимает один вечер.",
        "Mi afición ocupa una tarde.",
    ],
    "A hobby helps you relax.": [
        "Хобби помогает расслабиться.",
        "Una afición te ayuda a relajarte.",
    ],
    "Washing the dishes is my last chore.": [
        "Мытьё посуды — моё последнее домашнее дело.",
        "Lavar los platos es mi última tarea doméstica.",
    ],
    "He forgot to do one chore.": [
        "Он забыл сделать одно домашнее дело.",
        "Él olvidó hacer una tarea doméstica.",
    ],
    "We split every chore at home.": [
        "Мы делим все домашние дела.",
        "Repartimos todas las tareas domésticas en casa.",
    ],
    "That insight saved the week.": ["Эта догадка спасла неделю.", "Esa idea salvó la semana."],
    "Her insight was correct.": ["Её догадка была верной.", "Su idea era correcta."],
    "The talk gave us useful insight.": [
        "Разговор дал нам полезное понимание.",
        "La charla nos aportó una comprensión útil.",
    ],
    "The budget is almost gone.": ["Бюджет почти исчерпан.", "El presupuesto está casi agotado."],
    "We doubled the budget.": ["Мы удвоили бюджет.", "Duplicamos el presupuesto."],
    "The project needs a bigger budget.": [
        "Проекту нужен больший бюджет.",
        "El proyecto necesita un presupuesto mayor.",
    ],
    "My main concern is time.": [
        "Меня больше всего беспокоит время.",
        "Mi principal preocupación es el tiempo.",
    ],
    "The concern faded by Friday.": [
        "К пятнице беспокойство исчезло.",
        "La preocupación desapareció para el viernes.",
    ],
    "Her concern was easy to explain.": [
        "Её беспокойство было легко объяснить.",
        "Su preocupación era fácil de explicar.",
    ],
    "Their approach worked well.": ["Их подход хорошо сработал.", "Su enfoque funcionó bien."],
    "This approach needs a test.": [
        "Этот подход нужно проверить.",
        "Este enfoque necesita una prueba.",
    ],
    "We changed our approach quickly.": [
        "Мы быстро изменили наш подход.",
        "Cambiamos nuestro enfoque rápidamente.",
    ],
    "She can handle the calls.": [
        "Она может обрабатывать звонки.",
        "Ella puede gestionar las llamadas.",
    ],
    "I handle the reports myself.": [
        "Я сам занимаюсь отчётами.",
        "Gestiono los informes yo mismo.",
    ],
    "They handle complaints every day.": [
        "Они каждый день разбирают жалобы.",
        "Ellos gestionan quejas todos los días.",
    ],
    "The inference was too strong.": [
        "Вывод был слишком категоричным.",
        "La inferencia fue demasiado rotunda.",
    ],
    "His inference missed a fact.": [
        "В его выводе был упущен факт.",
        "Su inferencia pasó por alto un hecho.",
    ],
    "We checked the inference twice.": [
        "Мы дважды проверили вывод.",
        "Comprobamos la inferencia dos veces.",
    ],
    "The threshold is quite low.": ["Порог довольно низкий.", "El umbral es bastante bajo."],
    "We raised the threshold.": ["Мы повысили порог.", "Elevamos el umbral."],
    "The alert starts above that threshold.": [
        "Предупреждение срабатывает выше этого порога.",
        "La alerta se activa por encima de ese umbral.",
    ],
    "He added one caveat.": ["Он добавил одну оговорку.", "Él añadió una salvedad."],
    "The caveat is easy to miss.": [
        "Оговорку легко не заметить.",
        "Es fácil pasar por alto la salvedad.",
    ],
    "One caveat applies to this plan.": [
        "К этому плану относится одна оговорка.",
        "Hay una salvedad aplicable a este plan.",
    ],
    "Robustness comes from tests.": [
        "Устойчивость достигается тестами.",
        "La robustez se consigue con pruebas.",
    ],
    "We tested the robustness first.": [
        "Мы сначала проверили устойчивость.",
        "Primero comprobamos la robustez.",
    ],
    "Robustness improves with practice.": [
        "Устойчивость растёт с практикой.",
        "La robustez mejora con la práctica.",
    ],
    "The ambiguity caused a delay.": [
        "Неоднозначность вызвала задержку.",
        "La ambigüedad provocó un retraso.",
    ],
    "Remove the ambiguity early.": [
        "Устраните неоднозначность заранее.",
        "Elimina la ambigüedad pronto.",
    ],
    "We resolved the ambiguity together.": [
        "Мы вместе устранили неоднозначность.",
        "Resolvimos la ambigüedad juntos.",
    ],
};

const PATTERNS: Readonly<Record<string, Pair>> = {
    "___ a bank near here?": ["___ банк поблизости?", "___ un banco cerca de aquí?"],
    "___ there a park here?": ["___ здесь парк?", "___ un parque aquí?"],
    "Is there a station here": ["Здесь есть станция?", "¿Hay una estación aquí?"],
    "___ any milk in the fridge.": ["___ молоко в холодильнике.", "___ leche en la nevera."],
    "There ___ any bread left.": ["Хлеба ___ осталось.", "___ queda pan."],
    "There isn't a problem here": ["Здесь нет проблемы.", "Aquí no hay ningún problema."],
    "We ___ to the zoo yesterday.": ["Мы ___ в зоопарк вчера.", "Nosotros ___ al zoológico ayer."],
    "She ___ TV last night.": [
        "Она ___ телевизор вчера вечером.",
        "Ella ___ la televisión anoche.",
    ],
    "I visited my grandmother yesterday": ["Я навестил бабушку вчера.", "Visité a mi abuela ayer."],
    "She ___ coffee every morning.": [
        "Она ___ кофе каждое утро.",
        "Ella ___ café todas las mañanas.",
    ],
    "He ___ football on Sundays.": [
        "Он ___ в футбол по воскресеньям.",
        "Él ___ al fútbol los domingos.",
    ],
    "My sister reads books often": [
        "Моя сестра часто читает книги.",
        "Mi hermana lee libros a menudo.",
    ],
    "I ___ like coffee.": ["Мне ___ нравится кофе.", "___ me gusta el café."],
    "She ___ know the answer.": ["Она ___ знает ответ.", "Ella ___ sabe la respuesta."],
    "I don't want to go": ["Я не хочу идти.", "No quiero ir."],
    "I saw ___ elephant at the zoo.": [
        "Я видел ___ слона в зоопарке.",
        "Vi ___ elefante en el zoológico.",
    ],
    "She has ___ cat and a dog.": [
        "У неё есть ___ кошка и собака.",
        "Ella tiene ___ gato y un perro.",
    ],
    "I bought an apple yesterday": ["Я купил яблоко вчера.", "Compré una manzana ayer."],
    "I ___ every morning.": ["Я ___ каждое утро.", "Yo ___ todas las mañanas."],
    "We ___ go to the beach on Sundays.": [
        "Мы ___ ходим на пляж по воскресеньям.",
        "Nosotros ___ vamos a la playa los domingos.",
    ],
    "She never eats meat": ["Она никогда не ест мясо.", "Ella nunca come carne."],
    "I ___ breakfast at seven.": ["Я ___ завтрак в семь.", "Yo ___ el desayuno a las siete."],
    "They ___ lunch at noon.": ["Они ___ обед в полдень.", "Ellos ___ el almuerzo al mediodía."],
    "We have dinner at eight": ["Мы ужинаем в восемь.", "Cenamos a las ocho."],
    "My best ___ lives nearby.": ["Мой лучший ___ живёт поблизости.", "Mi mejor ___ vive cerca."],
    "I saw her ___.": ["Я видел её ___.", "La vi ___."],
    "We left ___ it rained.": ["Мы ушли, ___ шёл дождь.", "Nos fuimos ___ llovía."],
    "We chose a ___ route.": ["Мы выбрали ___ маршрут.", "Elegimos una ruta ___."],
    "See you ___ morning.": ["Увидимся ___ утром.", "Nos vemos ___ por la mañana."],
    "They ___ to the park now.": ["Они ___ в парк сейчас.", "Ellos ___ al parque ahora."],
    "I ___ a letter yesterday.": ["Я ___ письмо вчера.", "Yo ___ una carta ayer."],
    "He was reading a book": ["Он читал книгу.", "Él estaba leyendo un libro."],
    "This ___ my new bag.": ["Это ___ моя новая сумка.", "Esta ___ mi bolsa nueva."],
    "They ___ happy today.": ["Они ___ счастливы сегодня.", "Ellos ___ felices hoy."],
    "The books are on the table": ["Книги лежат на столе.", "Los libros están sobre la mesa."],
    ___: ["Где находится магазин?", "¿Dónde está la tienda?"],
    "What ___ you doing?": ["Что ___ ты делаешь?", "¿Qué ___ haciendo?"],
    "Where is the station": ["Где находится станция?", "¿Dónde está la estación?"],
    "I am ___ a film.": ["Я ___ фильм.", "Estoy ___ una película."],
    "Please ___ the door.": ["Пожалуйста, ___ дверь.", "Por favor, ___ la puerta."],
    "She made a decision": ["Она приняла решение.", "Ella tomó una decisión."],
};

/** Перевод относится к самой фразе; английский ответ и порядок слов не раскрываются. */
export function withQuizTranslation(quiz: Quiz | null, locale: "ru" | "en" | "es"): Quiz | null {
    if (quiz === null || locale === "en" || quiz.translation?.trim()) return quiz;
    const phrase = quiz.type === "word-order" ? quiz.answer : quiz.prompt.replace(/^[^:]+:\s*/, "");
    let pair = Object.hasOwn(PATTERNS, phrase)
        ? PATTERNS[phrase]
        : Object.hasOwn(SENTENCES, phrase)
          ? SENTENCES[phrase]
          : undefined;
    if (pair === undefined && phrase.includes("___")) {
        const parts = phrase.split("___");
        const match = Object.keys(SENTENCES).find(
            (sentence) =>
                parts.length === 2 &&
                sentence.startsWith(parts[0] ?? "") &&
                sentence.endsWith(parts[1] ?? "")
        );
        if (match !== undefined) pair = SENTENCES[match];
    }
    if (pair === undefined) return quiz;
    return { ...quiz, translation: pair[locale === "ru" ? 0 : 1] };
}
