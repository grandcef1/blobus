import type { Skill, Study } from "./internal.ts";
import type { Mode } from "./public.ts";
import { violatesAvoid } from "./safety.ts";

// The first three checkpoints diagnose a skill. In a full lesson the same
// skill is revisited with a new communicative purpose and less scaffolding.
// A checkpoint describes observable evidence, never a phrase to match.
export type Checkpoint = {
    skill: Skill;
    label: string;
    ask: string;
    tip: string;
    criterion?: string;
    shape?: "question" | "detail" | "reason" | "recap" | "form" | "pair";
    cue?: string;
};

function step(
    skill: Skill,
    label: string,
    shape: NonNullable<Checkpoint["shape"]>,
    criterion: string,
    ask: string,
    tip: string,
    cue: string
): Checkpoint {
    return { skill, label, shape, criterion, ask, tip, cue };
}

const extension: Record<Exclude<Mode, "speaking">, Checkpoint[]> = {
    general: [
        step(
            "confirm",
            "Ограничение",
            "detail",
            "Names a need, deadline, limit or preference relevant to the arrangement.",
            "Keep the provisional agreement. Ask which other requirement matters most to them.",
            "Укажи одно важное ограничение для этой договорённости.",
            "What else needs to work for you?"
        ),
        step(
            "request",
            "Запасной вариант",
            "detail",
            "Proposes a concrete alternative that addresses the new difficulty.",
            "Introduce one plausible obstacle tied to their latest requirement without undoing previous agreements. Ask them to propose a solution, without suggesting one.",
            "Предложи замену, которая решает возникшую проблему.",
            "That option may not be available. What could we do instead?"
        ),
        step(
            "clarify",
            "Условия",
            "question",
            "Asks about one still unknown condition of the alternative.",
            "Acknowledge their alternative. Keep track of WHO offered to do what. Invite THEM to ask about a detail of their choice that still needs checking. Never answer for them or reopen a settled term.",
            "Уточни, на каких условиях доступна замена.",
            "I can look into that option. What do you need to check about it?"
        ),
        step(
            "confirm",
            "Выбор и причина",
            "reason",
            "Makes a choice and explains why it fits the stated needs.",
            "First give a direct answer to their question consistent with previous terms. Offer two feasible ways to handle an open detail. Ask for the REASON for their preferred option, in one why question. Do not change any agreed terms.",
            "Выбери вариант и обоснуй выбор.",
            "There is no extra charge for the simpler option. Which option suits you better and why?"
        ),
        step(
            "request",
            "Просьба о помощи",
            "detail",
            "Asks the other person to do something specific to carry out the plan.",
            "Refer to their choice. Ask what they need you to do next.",
            "Попроси собеседника выполнить конкретное действие.",
            "What would you like me to arrange for you?"
        ),
        step(
            "clarify",
            "Проверка деталей",
            "question",
            "Checks a practical detail needed to carry out that action.",
            "Confirm the action. YOU have the information. Ask what THEY would like to know about that action. Do not quiz them about an item or condition you control.",
            "Спроси о недостающей детали следующего шага.",
            "I can arrange that in our example. What detail should we check before we go ahead?"
        ),
        step(
            "confirm",
            "Устранение недоразумения",
            "detail",
            "Clarifies a misunderstanding or explicitly restates the intended condition.",
            "Answer the question. Misunderstand one earlier preference as a tentative assumption, inviting them to correct it. Do not invent personal facts.",
            "Поправь собеседника и уточни нужное условие.",
            "I may have misunderstood your preference. What exactly should I put in the plan?"
        ),
        step(
            "request",
            "План на случай изменения",
            "detail",
            "Provides a workable backup if the agreed plan falls through.",
            "Ask what to do if the final arrangement becomes impossible at short notice.",
            "Предложи запасной план на случай отмены.",
            "What should we do if that falls through at the last minute?"
        ),
        step(
            "confirm",
            "Итог договорённости",
            "recap",
            "Summarises the actual deal with at least two concrete details, including who does what.",
            "Accept the backup if feasible. Ask for the main agreement and next action in one short message for the other person.",
            "Коротко напиши, о чём вы договорились и кто что сделает.",
            "Could you sum up our agreement and the next step in one message?"
        ),
    ],
    grammar: [
        step(
            "produce",
            "Смена участника",
            "form",
            "Uses the form correctly with a different subject or participant and a fresh detail.",
            "Ask them to change who the sentence is about while preserving the target. Adapt to the selected rule.",
            "Поменяй действующее лицо и добавь новую деталь.",
            "How could you use the same form to talk about another person?"
        ),
        step(
            "transfer",
            "Контраст",
            "form",
            "Uses the target for a contrast involving a different choice, habit or situation.",
            "Take one specific feature of their last example. Ask them to contrast it with a different case using the target, with no model answer. Do not ask for yet another person.",
            "Покажи отличие от предыдущей ситуации, сохрани изучаемую форму.",
            "How could you use that form to show a contrast with your last example?"
        ),
        step(
            "produce",
            "Подробность",
            "form",
            "Adds a new specific detail in a full original example of the target.",
            "Pick one of their ideas and ask them to extend it with a concrete circumstance while retaining the target.",
            "Добавь в новую фразу, где, как или при каких условиях это происходит.",
            "Could you add a specific detail about where or how in a new sentence?"
        ),
        step(
            "transfer",
            "Причина",
            "reason",
            "Gives a cause or consequence in a sentence using the target accurately.",
            "Ask for an example connecting an event to its cause or effect, with the selected form.",
            "Свяжи действие с причиной или следствием.",
            "How would you connect an event and its reason using the same form?"
        ),
        step(
            "produce",
            "Короткое сообщение",
            "form",
            "Writes a natural message to another person with an accurate target instance.",
            "Set a brief message to a friend for a concrete real-world purpose suited to the rule.",
            "Напиши другу короткое сообщение с этой формой.",
            "What could you write to a friend using this form?"
        ),
        step(
            "transfer",
            "Смена обстановки",
            "form",
            "Applies the target to a fresh setting with different vocabulary.",
            "Change the setting away from the last example. Invite a new application with a different action.",
            "Перенеси форму в новую ситуацию с другим действием.",
            "How would you use the form in a different setting, such as a trip or a class?"
        ),
        step(
            "produce",
            "Две связанные мысли",
            "pair",
            "Connects two distinct ideas coherently and uses the selected form correctly.",
            "Ask for two connected ideas describing a short scene. At least one must use the target.",
            "Опиши сцену двумя связанными мыслями. Употреби изучаемую форму.",
            "Can you describe one small scene in two connected ideas using the form?"
        ),
        step(
            "transfer",
            "Перефразирование",
            "form",
            "Keeps the main meaning of a prior example while changing its wording and retaining the target.",
            "Ask them to express the main idea of their last example differently with the same target. Do not supply the wording.",
            "Сохрани смысл предыдущего примера, но вырази его другими словами.",
            "How could you express that idea differently and still use the same form?"
        ),
        step(
            "transfer",
            "Свободное применение",
            "pair",
            "Uses the target accurately within a short, original account without borrowing a tutor example.",
            "Ask for a final short account with two linked ideas on a topic they choose. No example or scaffolding.",
            "Выбери свою тему и соедини две мысли с изучаемой формой.",
            "Could you use the form in a short two-part story of your own?"
        ),
    ],
    interview: [
        step(
            "background",
            "Сильная сторона",
            "detail",
            "Links a specific personal skill to a real duty of this role.",
            "Ask how one strength would help in a typical duty for this role. Tailor the duty to the vacancy.",
            "Свяжи один свой навык с задачей на этой должности.",
            "Which strength would help you most in this role?"
        ),
        step(
            "example",
            "Сложность",
            "detail",
            "Describes a concrete obstacle in a new project or task they handled.",
            "Ask about a different real or fictional challenge at their experience level.",
            "Назови конкретное препятствие из другого проекта.",
            "What was a difficult part of another project you worked on?"
        ),
        step(
            "example",
            "Принятое решение",
            "reason",
            "Explains a personal decision and a reason in the context of that challenge.",
            "Ask what drove the choice they made. Prefer an actual trade-off to a generic behavioural question.",
            "Объясни, какое решение ты принял и почему.",
            "Why did you choose that way of dealing with the problem?"
        ),
        step(
            "example",
            "Взаимодействие",
            "detail",
            "Describes what they communicated to another person and how.",
            "Ask about explaining the decision to a teammate, customer or relevant stakeholder.",
            "Расскажи, как ты объяснил решение другому человеку.",
            "How did you explain your decision to someone else?"
        ),
        step(
            "outcome",
            "Проверка результата",
            "detail",
            "Gives observable evidence of impact, without requiring statistics.",
            "Ask what evidence showed whether the solution worked. Do not insist on a numeric result.",
            "Укажи, по какому признаку ты заметил результат.",
            "How could you tell whether your approach worked?"
        ),
        step(
            "outcome",
            "Выводы",
            "detail",
            "Identifies a specific improvement they would make if repeating the experience.",
            "Ask what they would do differently next time based on the outcome.",
            "Скажи, что изменишь в следующий раз.",
            "What would you do differently next time?"
        ),
        step(
            "example",
            "Новая рабочая ситуация",
            "detail",
            "Describes a feasible first action for a new role-specific problem.",
            "Pose a realistic short dilemma for this particular job, adjusted to experience. Ask what they would do first.",
            "Предложи первый шаг в новой рабочей ситуации.",
            "Two urgent tasks arrive at once in this role. What would you do first?"
        ),
        step(
            "example",
            "Приоритеты",
            "reason",
            "Justifies the proposed priority using a constraint or risk.",
            "Introduce a realistic constraint on the previous answer. Ask why they would keep or change their priority.",
            "Обоснуй свой приоритет с учётом ограничения.",
            "Time is limited. Why would you keep or change that priority?"
        ),
        step(
            "background",
            "Финальная самопрезентация",
            "recap",
            "Connects role, contribution and supporting experience in a concise closing pitch.",
            "Ask for a brief closing pitch linking their experience to a specific contribution in the role.",
            "В двух фразах свяжи пример опыта с пользой для команды.",
            "How would you sum up what your experience could bring to this team?"
        ),
    ],
};

export function learningPath(
    mode: Exclude<Mode, "speaking">,
    core: Checkpoint[],
    study?: Pick<Study, "extended">
) {
    return study?.extended ? [...core, ...extension[mode]] : core;
}

// Include a small, topic-scoped selection of verified evidence. The latest
// answer remains in history. Questions and hints cannot become learner facts.
export function recall(study: Study, avoid: string[]) {
    const samples = study.samples.filter(
        (item) =>
            item.skill !== "recognize" &&
            item.text.length <= 180 &&
            !violatesAvoid(item.text, avoid, false)
    );
    return [...new Set([samples[0], samples.at(-3), samples.at(-1)])].flatMap((item) =>
        item ? [item.text] : []
    );
}

// The last four messages cannot preserve an earlier promise after help or
// retries. Keep both sides in chronological order, outside learner evidence.
// Omit whole pairs rather than truncate a condition or its negation.
export function roleExchange(study: Study, avoid: string[]) {
    const encoder = new TextEncoder();
    let remaining = 1750;
    const selected = new Map<number, { learner: string; partner: string }>();
    const entries = study.samples.flatMap(({ reply, text, skill }, index) =>
        !reply || violatesAvoid(text, avoid, false) || violatesAvoid(reply, avoid, false)
            ? []
            : [{ index, skill, pair: { learner: text, partner: reply } }]
    );
    for (const { index, pair } of [...entries].sort((a, b) => {
        const importance = (e: typeof a) => (e.skill === "clarify" ? 3 : e.index < 3 ? 2 : 1);
        return importance(b) - importance(a) || b.index - a.index;
    })) {
        const size = encoder.encode(JSON.stringify(pair)).byteLength + 1;
        if (size > remaining) continue;
        selected.set(index, pair);
        remaining -= size;
    }
    return [...selected.entries()].sort(([i], [j]) => i - j).map(([, pair]) => pair);
}

export const conversationMoves = [
    [
        "Explore the first meaningful detail, accepting short replies.",
        "What stands out to you about that?",
    ],
    [
        "Ask for a reason or feeling that has not already been given.",
        "Why is that important to you?",
    ],
    [
        "Invite one concrete example, keeping their own subject.",
        "Can you give me a small example of that?",
    ],
    [
        "Invite the learner to tell a short personal or imagined story.",
        "When did you last notice something like that?",
    ],
    ["Build on the learner's story with a sequence or consequence.", "What happened next?"],
    [
        "Explore a surprise or difficulty without assuming there was one.",
        "What can be difficult about it?",
    ],
    [
        "Bring back an earlier detail and explore a contrasting choice.",
        "What would be a different way to do that?",
    ],
    [
        "Let the learner compare alternatives in their own words.",
        "How would that be different for you?",
    ],
    [
        "Imagine one small change and invite a prediction.",
        "What might happen if you tried it another way?",
    ],
    [
        "Invite the learner's own perspective or a question for the other speaker.",
        "What else would you like to discuss about it?",
    ],
    [
        "Ask what the learner might tell somebody new to the topic.",
        "What would you tell a friend about that?",
    ],
    [
        "Invite a short recap connecting two ideas from their story.",
        "How would you put those ideas together in your own words?",
    ],
] as const;

// The goal applies to the NEXT invitation. Silence, echoes, translation and
// question-only turns do not move the learner through a list of questions.
export function conversationalFocus(replies: number, struggles: number) {
    const index = Math.min(replies, conversationMoves.length - 1);
    return {
        index,
        goal:
            struggles > 1
                ? "Give the learner a simpler choice based on the last meaningful detail."
                : conversationMoves[index][0],
    };
}
