import type { Strategy } from "./internal.ts";

export function speaking(policy: "deferred" | "immediate" = "deferred"): Strategy {
    return {
        mode: "speaking",
        goal: "Maintain a conversation on the chosen topic.",
        allow(command) {
            switch (command.kind) {
                case "help":
                    return ["EXPLAIN"];
                case "topic":
                    return ["ASK_FOLLOW_UP", "CONTINUE_DIALOGUE"];
                case "answer":
                    return ["CONTINUE_DIALOGUE", "ASK_FOLLOW_UP", "EXPLAIN", "FINISH_LESSON"];
                case "tutor":
                case "finish":
                    return [];
            }
        },
        present({ boards, assessment }, review, command) {
            const correction = boards.find((b) => b.kind === "CorrectionBoard");
            if (
                !(command.kind === "answer" && command.immediate) &&
                policy === "deferred" &&
                correction &&
                assessment?.verdict === "minor"
            ) {
                return { boards: [], review: [...review, correction].slice(-2) };
            }
            return { boards, review };
        },
    };
}
