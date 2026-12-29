// The catalogue keeps retired ids for saved conversations. New selections share this order.
export const primaryTutorIds = ["miya", "kai", "oscar", "nova", "luna"] as const;
export type PrimaryTutorId = (typeof primaryTutorIds)[number];

export function activeTutors<T extends { id: string; name: string; persona: { story: string } }>(
    catalog: readonly T[]
): T[] {
    return primaryTutorIds.flatMap((id) => {
        const tutor = catalog.find((item) => item.id === id);
        if (!tutor) return [];
        if (id !== "oscar") return [tutor];
        // Keep the historical database id and the original Blobatar seed.
        return [
            {
                ...tutor,
                name: "Найджел",
                persona: {
                    ...tutor.persona,
                    story: tutor.persona.story.replace(/Оскар/g, "Найджел"),
                },
            },
        ];
    });
}
