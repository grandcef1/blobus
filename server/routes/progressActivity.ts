import { z } from "zod";
import { learningPart } from "../learning/v2/intents.ts";
import type { createUserClient } from "../supabase.ts";

const activity = z.object({
    updatedAt: z.iso.datetime(),
    completedAt: z.iso.datetime().optional(),
    answers: z.array(z.object({ rev: z.int().positive(), at: z.iso.datetime() })),
});

const lessonSchema = z.object({
    id: z.uuid(),
    started_at: z.iso.datetime({ offset: true }),
    status: z.enum(["active", "completed", "paused", "abandoned"]),
    closed: z.boolean().nullish(),
    activity: activity.nullish(),
    topic: z.string().nullish(),
    sessions: z.object({
        id: z.uuid(),
        title: z.string().nullish(),
        tutor_id: z.string(),
        mode: z.string(),
        created_at: z.iso.datetime({ offset: true }),
    }),
});

const messageSchema = z.object({
    id: z.uuid(),
    lesson_id: z.uuid(),
    created_at: z.iso.datetime({ offset: true }),
    content: z.string(),
    payload: z.record(z.string(), z.unknown()).nullable(),
});

type Lesson = z.infer<typeof lessonSchema>;
type Message = z.infer<typeof messageSchema>;
type Client = ReturnType<typeof createUserClient>;
const PAGE_SIZE = 250;

// Keyset pagination stays stable across deletions and works even when PostgREST
// imposes a lower cap. Never infer the end of history from a short page.
export async function eachPage<T extends { id: string }>(
    read: (cursor: string | null) => Promise<T[]>,
    consume: (row: T) => void
) {
    let cursor: string | null = null;
    for (;;) {
        const rows: T[] = await read(cursor);
        if (!rows.length) return;
        for (const row of rows) {
            if (cursor !== null && row.id <= cursor) throw Error("Invalid progress cursor");
            consume(row);
            cursor = row.id;
        }
    }
}

export function localCalendar(timeZone: string) {
    const formatter = new Intl.DateTimeFormat("sv-SE", {
        timeZone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    });
    return (at: string | Date) => formatter.format(new Date(at));
}

function legacyMessage({ payload, content }: Message) {
    if (!content.trim()) return false;
    // The old chat committed a learner message and reply together, with an
    // empty learner payload. Old practice mirrors have no revision. New ones
    // are already in the durable checkpoint, even if the mirror was lost.
    if (!payload || Object.keys(payload).length === 0) return true;
    return (
        payload.engine === "practice-v2" &&
        payload.rev === undefined &&
        Object.keys(payload).every((key) => key === "engine" || key === "tutorId")
    );
}

type Status = "completed" | "active" | "abandoned";

function summarize(lesson: Lesson, lastMessage?: string) {
    const session = lesson.sessions;
    const completed =
        lesson.status === "completed" ||
        lesson.closed === true ||
        Boolean(lesson.activity?.completedAt);
    const status: Status = completed
        ? "completed"
        : lesson.status === "abandoned"
          ? "abandoned"
          : "active";
    return {
        id: session.id,
        title: session.title ?? null,
        tutorId: session.tutor_id,
        mode: session.mode,
        createdAt: session.created_at,
        updatedAt: lesson.activity?.updatedAt ?? lastMessage ?? lesson.started_at,
        topic: lesson.topic?.trim() || null,
        status,
    };
}

export function createActivity(day: ReturnType<typeof localCalendar>, now: Date) {
    const totals = new Map<string, number>();
    const latest = new Map<string, Lesson>();
    const lastMessages = new Map<string, string>();
    const seen = new Set<string>();
    const seenMessages = new Set<string>();
    let completed = 0;
    let messages = 0;

    function count(at: string) {
        const date = day(at);
        totals.set(date, (totals.get(date) ?? 0) + 1);
        messages++;
    }

    function addLesson(lesson: Lesson) {
        if (seen.has(lesson.id)) return;
        seen.add(lesson.id);
        if (summarize(lesson).status === "completed") completed++;
        const revisions = new Set<number>();
        for (const answer of lesson.activity?.answers ?? []) {
            if (revisions.has(answer.rev)) continue;
            revisions.add(answer.rev);
            count(answer.at);
        }
        // Only the most recent lesson of a session can be resumed by its URL.
        const previous = latest.get(lesson.sessions.id);
        const order = previous
            ? Date.parse(lesson.started_at) - Date.parse(previous.started_at)
            : 0;
        if (!previous || order > 0 || (order === 0 && lesson.id > previous.id)) {
            latest.set(lesson.sessions.id, lesson);
        }
    }

    function addMessage(message: Message) {
        if (!seen.has(message.lesson_id) || seenMessages.has(message.id) || !legacyMessage(message))
            return;
        seenMessages.add(message.id);
        const previous = lastMessages.get(message.lesson_id);
        if (!previous || Date.parse(message.created_at) > Date.parse(previous))
            lastMessages.set(message.lesson_id, message.created_at);
        // A saved command can make a legacy chat resumable without being
        // practice. Reuse the lesson parser to exclude help and navigation.
        const text = message.content.trim();
        if (learningPart({ v: 2, kind: "answer", source: "text", text }).practice)
            count(message.created_at);
    }

    function result() {
        const today = Date.parse(day(now) + "T00:00:00Z");
        // Arithmetic on calendar labels, not local instants. DST days can be 23 or 25 hours.
        const days = Array.from({ length: 30 }, (_, index) => {
            const date = new Date(today + (index - 29) * 86_400_000).toISOString().slice(0, 10);
            return { date, messages: totals.get(date) ?? 0 };
        });
        const sessions = Array.from(latest.values())
            .filter(
                (row) =>
                    row.activity || lastMessages.has(row.id) || summarize(row).status !== "active"
            )
            .map((row) => summarize(row, lastMessages.get(row.id)))
            .sort(
                (a, b) =>
                    Date.parse(b.updatedAt) - Date.parse(a.updatedAt) || b.id.localeCompare(a.id)
            );
        return {
            completed,
            messages,
            activeDays: totals.size,
            days,
            resume: sessions.find((row) => row.status === "active") ?? null,
            recent: sessions.slice(0, 5),
        };
    }

    return { addLesson, addMessage, result };
}

export async function readActivity(
    client: Client,
    userId: string,
    day: ReturnType<typeof localCalendar>
) {
    const summary = createActivity(day, new Date());
    // Both storage formats keep these fields outside the private checkpoint and transcript.
    await eachPage(async (cursor) => {
        const query = client
            .from("lessons")
            .select(
                "id,started_at,status,closed:plan->state->closed,activity:plan->practiceV2->activity,topic:plan->practiceV2->view->practice->>topic,sessions!inner(id,title,tutor_id,mode,created_at)"
            )
            .eq("sessions.user_id", userId)
            .order("id")
            .limit(PAGE_SIZE);
        if (cursor) query.gt("id", cursor);
        const { data, error } = await query;
        if (error) throw error;
        return z.array(lessonSchema).parse(data);
    }, summary.addLesson);

    await eachPage(async (cursor) => {
        const query = client
            .from("messages")
            .select(
                "id,lesson_id,created_at,content,payload,lessons!inner(sessions!inner(user_id))"
            )
            .eq("lessons.sessions.user_id", userId)
            .eq("role", "user")
            .is("payload->>rev", null)
            .order("id")
            .limit(PAGE_SIZE);
        if (cursor) query.gt("id", cursor);
        const { data, error } = await query;
        if (error) throw error;
        return z.array(messageSchema).parse(data);
    }, summary.addMessage);

    return summary.result();
}
