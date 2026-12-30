import { describe, expect, it } from "vitest";
import { createActivity, eachPage, localCalendar } from "./progressActivity.ts";

const first = "2026-03-01T04:59:59Z";
const accepted = "2026-03-01T05:00:00Z";
const today = "2026-03-30T06:00:00Z";

function lesson(id: string, sessionId: string, started = first) {
    return {
        id,
        started_at: started,
        status: "active" as const,
        closed: false,
        activity: null,
        topic: null,
        sessions: {
            id: sessionId,
            title: null,
            mode: "speaking",
            tutor_id: "kai",
            created_at: started,
        },
    };
}

function message(id: string, payload: Record<string, unknown> = {}, content = "I can help.") {
    return { id, lesson_id: "old", payload, content, created_at: first };
}

describe("Local-time lesson summary", () => {
    it("counts unique closed lessons, accepted revisions and only persisted legacy messages", () => {
        const stats = createActivity(localCalendar("America/New_York"), new Date(today));
        const old = { ...lesson("old", "A"), status: "completed" as const };
        const closed = {
            ...lesson("new", "A", accepted),
            closed: true,
            activity: {
                updatedAt: today,
                completedAt: today,
                answers: [
                    { rev: 2, at: accepted },
                    { rev: 2, at: accepted },
                    { rev: 4, at: "2026-03-30T03:59:59Z" },
                    { rev: 5, at: "2026-03-30T04:00:00Z" },
                ],
            },
        };
        stats.addLesson(old);
        stats.addLesson(closed);
        stats.addLesson(closed);
        stats.addLesson(lesson("empty", "B", today));
        stats.addMessage(message("1"));
        stats.addMessage(message("1"));
        stats.addMessage(message("2", { engine: "practice-v2", rev: 2, kind: "answer" }));
        stats.addMessage(message("3", { kind: "help" }));
        stats.addMessage(message("4", { kind: "error" }));
        stats.addMessage(message("5", { kind: "translate" }));
        stats.addMessage(message("6", {}, "  "));
        stats.addMessage({ ...message("7"), lesson_id: "foreign" });
        const result = stats.result();
        expect(result).toMatchObject({ completed: 2, messages: 4, activeDays: 4, resume: null });
        expect(result.recent).toHaveLength(1);
        expect(result.recent[0]).toMatchObject({ id: "A", status: "completed" });
        expect(result.days).toHaveLength(30);
        expect(result.days[0]).toEqual({ date: "2026-03-01", messages: 1 });
        expect(result.days[7]).toEqual({ date: "2026-03-08", messages: 0 });
        expect(result.days.slice(-2)).toEqual([
            { date: "2026-03-29", messages: 1 },
            { date: "2026-03-30", messages: 1 },
        ]);
        expect(result.days.reduce((sum, row) => sum + row.messages, 0)).toBe(3);
    });

    it("keeps revisions scoped to lessons, and excludes legacy commands and failed submissions", () => {
        const stats = createActivity(localCalendar("America/New_York"), new Date(today));
        stats.addLesson(lesson("old", "A"));
        for (const [index, command] of [
            "Give me a hint",
            "Переведи вопрос",
            "Finish the lesson",
            "Поменяем тему",
        ].entries()) {
            stats.addMessage(message("ctrl" + index, { engine: "practice-v2" }, command));
        }
        stats.addMessage(message("refused", { accepted: false }));
        stats.addMessage(message("failed", { error: "timeout" }));
        expect(stats.result()).toMatchObject({ messages: 0, activeDays: 0, resume: { id: "A" } });
        for (const [id, at] of [
            ["B", accepted],
            ["C", today],
        ]) {
            stats.addLesson({
                ...lesson(id, id),
                activity: { updatedAt: at, answers: [{ rev: 1, at }] },
            });
        }
        const result = stats.result();
        expect(result).toMatchObject({ messages: 2, activeDays: 2, resume: { id: "C" } });
        expect(result.days[0].messages).toBe(1);
        expect(result.days[29].messages).toBe(1);
    });

    it("orders lessons by instant across offsets and counts a repeated DST hour as one local day", () => {
        const instant = "2026-11-01T06:30:00Z";
        const stats = createActivity(localCalendar("America/New_York"), new Date(instant));
        stats.addLesson({
            ...lesson("new", "A", "2026-11-01T01:10:00-05:00"),
            activity: { updatedAt: instant, answers: [{ rev: 1, at: instant }] },
        });
        stats.addLesson({
            ...lesson("old", "A", "2026-11-01T01:50:00-04:00"),
            closed: true,
        });
        stats.addMessage({ ...message("1"), created_at: "2026-11-01T05:55:00Z" });
        const result = stats.result();
        expect(result).toMatchObject({
            completed: 1,
            messages: 2,
            activeDays: 1,
            resume: { id: "A" },
        });
        expect(result.days[29]).toEqual({ date: "2026-11-01", messages: 2 });
    });

    it("finds an unfinished lesson beyond the five recent results and ignores a replaced lesson", () => {
        const stats = createActivity(localCalendar("Asia/Tokyo"), new Date(today));
        stats.addLesson({ ...lesson("old", "A"), activity: { updatedAt: accepted, answers: [] } });
        stats.addLesson({ ...lesson("last", "A", today), closed: true });
        stats.addLesson({
            ...lesson("active", "B"),
            activity: { updatedAt: first, answers: [] },
            topic: "A journey",
        });
        for (let n = 0; n < 6; n++)
            stats.addLesson({ ...lesson("ended" + n, "C" + n, today), closed: true });
        const result = stats.result();
        expect(result.recent).toHaveLength(5);
        expect(result.recent.every((row) => row.status === "completed")).toBe(true);
        expect(result.resume).toMatchObject({ id: "B", topic: "A journey", status: "active" });
        expect(result).toMatchObject({ completed: 7, activeDays: 0, messages: 0 });
    });

    it("continues after short pages and stops if the cursor cannot advance", async () => {
        const rows = [{ id: "1" }, { id: "2" }, { id: "3" }];
        const ids: string[] = [];
        await eachPage(
            async (cursor) => rows.filter((row) => !cursor || row.id > cursor).slice(0, 1),
            (row) => ids.push(row.id)
        );
        expect(ids).toEqual(["1", "2", "3"]);
        await expect(
            eachPage(
                async () => rows,
                () => undefined
            )
        ).rejects.toThrow("cursor");
    });
});
