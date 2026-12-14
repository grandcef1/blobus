import { motion, useReducedMotion } from "framer-motion";
import { useTranslation } from "react-i18next";
import { Play } from "lucide-react";
import { FOCUS_RING } from "@/lib/surfaces";
import { cn } from "@/lib/utils";
import { HeroBlobatar } from "./HeroBlobatar";
import { StartLesson } from "./StartLesson";

export function HeroSection() {
    const { t } = useTranslation("landing");
    const reduce = useReducedMotion();
    return (
        <section className="relative isolate overflow-hidden bg-black [mask-image:linear-gradient(to_bottom,black_calc(100%-3.5rem),transparent)]">
            <div className="mx-auto grid max-w-6xl items-center gap-2 px-4 pb-14 pt-24 sm:px-6 md:min-h-[min(84dvh,48rem)] md:grid-cols-2 md:gap-6 md:pb-12 md:pt-28 lg:px-8">
                <HeroBlobatar />
                <div className="relative z-10 flex flex-col items-center text-center md:order-first md:items-start md:text-left">
                    <h1 className="text-[clamp(1.875rem,9.6vw,2.75rem)] font-bold leading-[1.08] tracking-tighter text-[#f0f0f5] md:text-[clamp(2rem,4.7vw,3.875rem)]">
                        {(["hero.titleLine1", "hero.titleLine2"] as const).map((key, i) => (
                            <span className="block overflow-hidden pb-1" key={key}>
                                <motion.span
                                    className="block"
                                    initial={reduce ? false : { y: "100%" }}
                                    animate={{ y: 0 }}
                                    transition={{
                                        duration: 0.54,
                                        delay: i * 0.09,
                                        ease: [0.16, 1, 0.3, 1],
                                    }}
                                >
                                    {t(key)}{" "}
                                </motion.span>
                            </span>
                        ))}
                    </h1>
                    <p className="mt-3 max-w-md text-balance leading-relaxed text-white/65 md:mt-6 lg:text-lg">
                        {t("hero.subtitle")}
                    </p>
                    <div className="mt-5 flex flex-wrap items-center justify-center gap-2 lg:gap-3 md:mt-8 md:justify-start">
                        <StartLesson />
                        <a
                            href="#lesson"
                            className={cn(
                                "inline-flex min-h-12 items-center justify-center gap-2 rounded-full border border-white/20 px-3 text-sm font-medium text-white transition-colors hover:border-white/40 hover:bg-white/5 active:bg-white/10 lg:px-6",
                                FOCUS_RING
                            )}
                        >
                            <Play
                                className="hidden min-[380px]:block"
                                size={14}
                                fill="currentColor"
                                aria-hidden="true"
                            />
                            {t("hero.demo")}
                        </a>
                    </div>
                    <p className="mt-4 text-xs text-white/55 sm:text-sm">
                        {t("hero.benefits.note")}
                    </p>
                </div>
            </div>
        </section>
    );
}
