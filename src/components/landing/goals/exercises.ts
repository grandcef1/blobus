export const exercises = [
    {
        id: "past",
        example: ["We", "go", "went", "to the cinema last night."],
        sentence: ["Yesterday I", "to the gym."],
        options: ["go", "went", "gone"],
        answer: "went",
    },
    {
        id: "time",
        example: ["We meet", "in", "on", "Fridays."],
        sentence: ["The train leaves", "Monday."],
        options: ["at", "in", "on"],
        answer: "on",
    },
    {
        id: "order",
        example: ["Where", "you did", "did you", "stay?"],
        sentence: ["What", "buy yesterday?"],
        options: ["did she", "she did", "does she"],
        answer: "did she",
    },
] as const;
