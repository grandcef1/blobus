import { deflateSync, inflateSync } from "node:zlib";
import { z } from "zod";

// lessons.plan is limited to 16 KiB of PostgreSQL jsonb::text, including
// separator spaces. Leave room for the NEXT conditional claim and decimal
// expansion of the usage meter. Keep fields selected by progress queryable.
export class PracticeStorageLimit extends Error {}
const storageLimit = 16384;
const privateLimit = 512 * 1024;
function fits(document: unknown) {
    const raw = JSON.stringify(document);
    const separators =
        raw.match(/"(?:[^"\\]|\\.)*"|[:,]/g)?.filter((x) => x.length === 1).length ?? 0;
    return Buffer.byteLength(raw) + separators + 128 <= storageLimit;
}

export function storePractice<
    T extends { checkpoint: unknown; transcript: unknown; view?: { practice?: unknown } },
>(plan: unknown, state: unknown, practiceV2: T) {
    const document = { plan, state, practiceV2 };
    if (fits(document)) return document;
    const { checkpoint, transcript, view, ...visible } = practiceV2;
    const raw = Buffer.from(JSON.stringify({ checkpoint, transcript, view }));
    if (raw.length > privateLimit) throw new PracticeStorageLimit("PRACTICE_STORAGE_LIMIT");
    const compact = {
        plan,
        state,
        practiceV2: {
            ...visible,
            ...(view ? { view: { practice: view.practice } } : {}),
            compressed: deflateSync(raw).toString("base64"),
        },
    };
    if (!fits(compact)) throw new PracticeStorageLimit("PRACTICE_STORAGE_LIMIT");
    return compact;
}

export function unpackPractice(value: unknown): unknown {
    if (!value || typeof value !== "object" || !("compressed" in value)) return value;
    const { compressed, ...visible } = value;
    const input = z.string().max(storageLimit).base64().parse(compressed);
    const raw = inflateSync(Buffer.from(input, "base64"), { maxOutputLength: privateLimit });
    const data = z
        .strictObject({
            checkpoint: z.unknown(),
            transcript: z.unknown(),
            view: z.unknown().optional(),
        })
        .parse(JSON.parse(raw.toString("utf8")));
    return { ...visible, ...data };
}
