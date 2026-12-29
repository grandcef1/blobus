import {
    useEffect,
    useMemo,
    useRef,
    useState,
    useSyncExternalStore,
    type CSSProperties,
} from "react";
import { Blobatar } from "@blobatar/react";
import { happy, idle, thinking, unsure, type Expression } from "blobatar/expression";
import { motion } from "framer-motion";
import { BASE_SCALE, BREATHING } from "@/lib/lesson-stage/tokens";
import { getTutorIdentity, type IdentityVariant } from "./profiles";
import "./identity.css";

const attentive: Expression = { ...idle, p: { ...idle.p, esx: 1.04, esy: 1.14, edy: -0.5 } };
const explaining: Expression = { ...idle, p: { ...idle.p, esy: 0.94, edy2: 1.5, tilt2: 4 } };
const waiting: Expression = { ...idle, p: { ...idle.p, esy: 0.9, edy: 0.8 } };
const speaking: Expression = { ...idle, p: { ...idle.p, esy: 1.09, tilt: -3 } };

const poses = {
    idle: { expression: idle, scale: BASE_SCALE.idle, opacity: 0.72 },
    waiting: { expression: waiting, scale: BASE_SCALE.idle, opacity: 0.81 },
    listening: { expression: attentive, scale: BASE_SCALE.listening, opacity: 0.94 },
    thinking: { expression: thinking, scale: BASE_SCALE.thinking, opacity: 1 },
    speaking: { expression: speaking, scale: BASE_SCALE.speaking, opacity: 0.95 },
    explaining: { expression: explaining, scale: BASE_SCALE.praised, opacity: 0.87 },
    correcting: { expression: attentive, scale: BASE_SCALE.correcting, opacity: 0.76 },
    error: { expression: unsure, scale: BASE_SCALE.concerned, opacity: 0.45 },
    finished: { expression: happy, scale: BASE_SCALE.praised, opacity: 0.9 },
} as const;

const crossfade = { duration: 0.5, ease: [0.22, 1, 0.36, 1] } as const;

const motionPreference = "(prefers-reduced-motion: reduce)";
const isReduced = () => window.matchMedia?.(motionPreference).matches ?? false;
const subscribeToMotion = (update: () => void) => {
    const preference = window.matchMedia?.(motionPreference);
    preference?.addEventListener("change", update);
    return () => preference?.removeEventListener("change", update);
};

type TutorIdentity = NonNullable<ReturnType<typeof getTutorIdentity>>;
const layerKey = (identity: TutorIdentity) => identity.id + identity.selected;

export interface IdentityProps {
    id: string;
    state: string;
    name?: string;
    variant?: IdentityVariant;
    scripted?: boolean;
    direction?: number;
}

export function Identity({ id, state, name, variant, scripted, direction = 0 }: IdentityProps) {
    const identity = useMemo(
        () => getTutorIdentity(id, variant, scripted),
        [id, variant, scripted]
    );
    const hasIdentity = Boolean(identity);
    const root = useRef<HTMLDivElement>(null);
    const reducedMotion = useSyncExternalStore(subscribeToMotion, isReduced, () => false);
    const [active, setActive] = useState(true);

    useEffect(() => {
        const element = root.current;
        if (!hasIdentity || !element) return;
        let inView = true;
        const update = () => setActive(inView && !document.hidden);
        const observer =
            typeof IntersectionObserver === "undefined"
                ? undefined
                : new IntersectionObserver(([entry]) => {
                      inView = entry?.isIntersecting ?? true;
                      update();
                  });
        observer?.observe(element);
        document.addEventListener("visibilitychange", update);
        update();
        return () => {
            observer?.disconnect();
            document.removeEventListener("visibilitychange", update);
        };
    }, [hasIdentity]);

    const animate = active && !reducedMotion;
    const [layers, setLayers] = useState<{ current?: TutorIdentity; previous?: TutorIdentity }>({
        current: identity,
    });
    if (layers.current !== identity) {
        const previous =
            layers.current && identity && layerKey(layers.current) !== layerKey(identity)
                ? layers.current
                : undefined;
        setLayers({ current: identity, previous: animate ? previous : undefined });
    } else if (!animate && layers.previous) {
        setLayers({ current: identity });
    }

    if (!identity) return null;
    const poseKey = state.toLowerCase();
    const pose = Object.prototype.hasOwnProperty.call(poses, poseKey)
        ? poses[poseKey as keyof typeof poses]
        : poses.idle;
    return (
        <div
            className="live-tutor"
            data-pose={poseKey}
            data-active={animate}
            data-identity={identity.id}
            ref={root}
            role="img"
            aria-label={name ?? identity.name}
        >
            {[layers.previous, identity].map((layer) => {
                if (!layer) return null;
                const current = layer === identity;
                const styling = {
                    "--identity-color": layer.waveColor ?? layer.color,
                    "--drift": layer.drift ? layer.drift + "ms" : undefined,
                    "--twist": layer.twist + "deg",
                    "--identity-breath": layer.breathMs + "ms",
                    "--identity-wave": layer.waveMs + "ms",
                    "--identity-breath-scale": 1 + BREATHING.amplitude,
                    "--identity-pose-opacity": pose.opacity,
                    "--identity-pose-scale": pose.scale,
                } as CSSProperties;
                return (
                    <motion.div
                        key={layerKey(layer)}
                        className="live-tutor__identity"
                        data-preview={layer.drift ? layer.id : undefined}
                        aria-hidden="true"
                        initial={
                            layers.previous
                                ? { opacity: 0, scale: direction ? 0.93 : 0.96, x: direction * 68 }
                                : false
                        }
                        animate={
                            current
                                ? { opacity: 1, scale: 1, x: 0 }
                                : { opacity: 0, scale: direction ? 0.94 : 1.04, x: -direction * 68 }
                        }
                        transition={animate ? crossfade : { duration: 0 }}
                        onAnimationComplete={() => {
                            if (current) return;
                            setLayers((value) =>
                                value.previous === layer ? { current: value.current } : value
                            );
                        }}
                        style={styling}
                    >
                        <svg
                            className="live-tutor__waves"
                            viewBox="-25 -25 150 150"
                            fill="none"
                            stroke="currentColor"
                        >
                            {layer.waves.map((scale, index) => {
                                const offset = layer.waveOffset * index;
                                return (
                                    <g
                                        key={scale}
                                        className="live-tutor__wave"
                                        style={
                                            {
                                                "--identity-wave-alpha":
                                                    layer.waveIntensity * (0.25 - index * 0.038),
                                                "--identity-wave-delay": index * 57 + "ms",
                                            } as CSSProperties
                                        }
                                    >
                                        <g
                                            transform={`translate(${50 + offset} 50) scale(${scale}) rotate(${index * layer.twist}) translate(-50 -50)`}
                                        >
                                            {layer.contours.map((mark, markIndex) =>
                                                mark.kind === "circle" ? (
                                                    <circle
                                                        key={markIndex}
                                                        cx={mark.cx}
                                                        cy={mark.cy}
                                                        r={mark.r}
                                                        vectorEffect="non-scaling-stroke"
                                                    />
                                                ) : (
                                                    <path
                                                        key={markIndex}
                                                        d={mark.d}
                                                        vectorEffect="non-scaling-stroke"
                                                    />
                                                )
                                            )}
                                        </g>
                                    </g>
                                );
                            })}
                        </svg>
                        <Blobatar
                            name={layer.name}
                            traits={layer.avatarTraits}
                            palette={layer.colors}
                            expression={pose.expression}
                            background={false}
                            className="live-tutor__avatar"
                        />
                    </motion.div>
                );
            })}
        </div>
    );
}
