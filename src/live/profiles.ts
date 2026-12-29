import { palette, traits, type TraitOverrides } from "blobatar";
import { _marks } from "blobatar/internal";
import { primaryTutorIds } from "../../server/activeTutors";
import { MOCK_BLOBATARS } from "@/api/mocks/blobatars";

export const profiles = MOCK_BLOBATARS.map((profile) => {
    const sample = traits(profile.name, true, { ...profile.traits });
    const color = palette(sample.num("hue", 0, 360), true, sample("tone")).head ?? "#a9a0ff";
    return { ...profile, color };
});

export { primaryTutorIds };
export const identityVariants = ["a", "b"] as const;
export type IdentityVariant = (typeof identityVariants)[number];
export type PrimaryTutorId = (typeof primaryTutorIds)[number];

interface ShapeDesign {
    head: string;
    eye: string;
    traits: TraitOverrides;
}

interface TutorDesign {
    variants: Record<IdentityVariant, ShapeDesign>;
    waves: readonly number[];
    breathMs: number;
    waveMs: number;
    waveOffset: number;
    waveIntensity?: number;
    preferred?: IdentityVariant;
}

const designs: Record<PrimaryTutorId, TutorDesign> = {
    miya: {
        variants: {
            a: {
                head: "#b09af2",
                eye: "#30214e",
                traits: {
                    shape: 0.31,
                    "body.pts": 0.99,
                    "body.r0": 0.63,
                    "body.r1": 0.9,
                    "body.r2": 0.35,
                    "body.r3": 0.88,
                    "body.r4": 0.7,
                    "body.r5": 0.16,
                    "body.r6": 0.59,
                    "body.r7": 0.18,
                    "body.r": 0.72,
                    "body.ratio": 0.01,
                    "eye.gap": 0.48,
                    "eye.scale": 0.44,
                    "eye.stretch": 0.45,
                    "gaze.x": 0.52,
                    "eye.lean": 0.48,
                },
            },
            b: {
                head: "#dba3c4",
                eye: "#3d2338",
                traits: {
                    shape: 0.31,
                    "body.r": 0.82,
                    "body.ratio": 0.2,
                    "body.pts": 0.99,
                    "eye.gap": 0.4,
                    "eye.lean": 0.5,
                },
            },
        },
        waves: [1.12, 1.24, 1.38, 1.55],
        breathMs: 4400,
        waveMs: 1840,
        waveOffset: 0,
    },
    kai: {
        variants: {
            a: {
                head: "#c5d98c",
                eye: "#2b371c",
                traits: {
                    shape: 0.99,
                    "body.r": 0.8,
                    "body.rot": 0.85,
                    "poly.round": 0.96,
                    "eye.lean": 0.34,
                    "eye.rx": 0.92,
                },
            },
            b: {
                head: "#efb27e",
                eye: "#452c21",
                traits: {
                    shape: 0.4,
                    "body.r": 0.76,
                    "body.ratio": 0.62,
                    "body.pts": 0,
                    "body.r0": 0.95,
                    "body.r2": 0.7,
                    "body.r4": 0.16,
                    "body.r1": 0.65,
                    "body.r3": 0.32,
                    "body.r5": 0.88,
                    "eye.rx": 0.72,
                    "eye.lean": 0.33,
                    "gaze.x": 0.69,
                    "eye.ratio": 0.43,
                },
            },
        },
        waves: [1.13, 1.3, 1.5],
        breathMs: 3500,
        waveMs: 1370,
        waveOffset: 0.39,
        preferred: "b",
    },
    oscar: {
        variants: {
            a: {
                head: "#f6f7fa",
                eye: "#24262e",
                traits: {
                    shape: 0.93,
                    "body.rot": 0.5,
                    "body.r": 0.66,
                    "poly.round": 0.99,
                    "eye.lean": 0.5,
                    "eye.n": 0.95,
                    "eye.rx": 0.74,
                    "gaze.x": 0.5,
                    "eye.scale": 0.5,
                    "eye.stretch": 0.48,
                    "eye.ratio": 0.23,
                },
            },
            b: {
                head: "#8bb1ca",
                eye: "#213347",
                traits: {
                    shape: 0.52,
                    "body.rot": 0.48,
                    "body.r": 0.7,
                    "body.n": 0.9,
                    "body.ratio": 0.26,
                    "eye.lean": 0.5,
                    "eye.n": 0.86,
                },
            },
        },
        waves: [1.11, 1.24, 1.37, 1.5],
        breathMs: 4150,
        waveMs: 1750,
        waveOffset: 0,
        waveIntensity: 0.88,
    },
    nova: {
        variants: {
            a: {
                head: "#65c89d",
                eye: "#133d30",
                traits: {
                    shape: 0.57,
                    "body.r": 0.66,
                    "body.rot": 0.84,
                    "body.n": 0.01,
                    "body.ratio": 0.99,
                    "eye.lean": 0.54,
                    "eye.ratio": 0.36,
                },
            },
            b: {
                head: "#a89fda",
                eye: "#302747",
                traits: {
                    shape: 0.32,
                    "body.r": 0.86,
                    "body.ratio": 0.89,
                    "body.pts": 0.99,
                    "body.r0": 0.22,
                    "body.r2": 0.88,
                    "body.r4": 0.7,
                    "eye.lean": 0.57,
                },
            },
        },
        waves: [1.11, 1.19, 1.29, 1.42, 1.56],
        breathMs: 4000,
        waveMs: 1800,
        waveOffset: -0.31,
        waveIntensity: 1.25,
    },
    luna: {
        variants: {
            a: {
                head: "#719ff2",
                eye: "#112c57",
                traits: {
                    shape: 0.29,
                    "body.r": 0.81,
                    "body.pts": 0,
                    "body.r0": 0.97,
                    "body.r1": 0.18,
                    "body.r2": 0.7,
                    "body.r3": 0.21,
                    "body.r4": 0.95,
                    "body.r5": 0.78,
                    "eye.lean": 0.7,
                    "eye.scale": 0.64,
                    "eye.rx": 0.71,
                    "eye.ratio": 0.37,
                    "body.ratio": 0.46,
                },
            },
            b: {
                head: "#e8bb89",
                eye: "#4b3023",
                traits: {
                    shape: 0.55,
                    "body.pts": 0.2,
                    "body.r": 0.77,
                    "body.n": 0.13,
                    "body.rot": 0.15,
                    "body.ratio": 0.8,
                    "eye.lean": 0.21,
                    "eye.scale": 0.88,
                },
            },
        },
        waves: [1.12, 1.25, 1.41, 1.59],
        breathMs: 3660,
        waveMs: 1510,
        waveOffset: 0.72,
    },
};

export function primaryTutor(value?: string | null) {
    return primaryTutorIds.find((id) => id === value) ?? primaryTutorIds[0];
}

// Keep the original name as Blobatar's deterministic seed.
export const preview = {
    miya: ["#F72585", "#C32C69", "#34152B", 3, 5700],
    kai: ["#F1E000", "#C79200", "#201D10", -5, 2900],
    oscar: ["#2563FF", "#2356C4", "#07132D", 0, 7400],
    nova: ["#35CC45", "#218751", "#102F21", 6, 4200],
    luna: ["#8338EC", "#7448B4", "#180832", -3, 6600],
} as const;

export function getTutorIdentity(id: string, variant?: IdentityVariant, scripted = false) {
    const profile = profiles.find((item) => item.id === id);
    if (!profile) return undefined;
    const design = primaryTutorIds.find((item) => item === id);
    const settings = design ? designs[design] : undefined;
    const selected = variant ?? settings?.preferred ?? "a";
    const appearance = settings?.variants[selected];
    const avatarTraits = { ...profile.traits, ...appearance?.traits };
    const theme = scripted && design ? preview[design] : undefined;
    const colors = theme
        ? { head: theme[0], eye: theme[2] }
        : appearance
          ? { head: appearance.head, eye: appearance.eye }
          : undefined;
    return {
        ...profile,
        color: colors?.head ?? profile.color,
        waveColor: theme?.[1],
        twist: theme?.[3] ?? 0,
        drift: theme?.[4],
        avatarTraits,
        colors,
        // ARCHITECT: примитивы тела из Blobatar сохраняют контур при изменении traits.
        contours: _marks(profile.name, { traits: avatarTraits, palette: colors }).marks.slice(
            0,
            -2
        ),
        selected,
        waveIntensity: theme ? 1.85 : (settings?.waveIntensity ?? 1),
        waves:
            theme && id === "luna"
                ? [1.09, 1.18, 1.29, 1.41, 1.54, 1.68]
                : (settings?.waves ?? [1.12, 1.28, 1.46]),
        breathMs: settings?.breathMs ?? 4000,
        waveMs: settings?.waveMs ?? 1800,
        waveOffset: settings?.waveOffset ?? 0,
    };
}

export function resolveTutor(id: string) {
    const profile = profiles.find((item) => item.id === id);
    if (!profile) return undefined;
    const design = primaryTutorIds.find((item) => item === id);
    const settings = design ? designs[design] : undefined;
    const color = settings?.variants[settings.preferred ?? "a"].head ?? profile.color;
    return { id: profile.id, name: profile.name, color };
}

export const tutors = primaryTutorIds.flatMap((id) => resolveTutor(id) ?? []);
