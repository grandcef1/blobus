import { motion } from "framer-motion";
import type { Variants } from "framer-motion";
import { useTranslation } from "react-i18next";

import { GoalSvg } from "./visuals/GoalSvg";
import { DialogueSvg } from "./visuals/DialogueSvg";
import { GrowthSvg } from "./visuals/GrowthSvg";

// ARCHITECT: подписи шагов — ключи словаря landing: текст живёт в src/locales, а порядок, номера и
// визуалы остаются здесь.
const STEPS = [
    {
        number: "01",
        titleKey: "howItWorks.steps.goal.title",
        descriptionKey: "howItWorks.steps.goal.description",
        Visual: GoalSvg,
    },
    {
        number: "02",
        titleKey: "howItWorks.steps.dialogue.title",
        descriptionKey: "howItWorks.steps.dialogue.description",
        Visual: DialogueSvg,
    },
    {
        number: "03",
        titleKey: "howItWorks.steps.growth.title",
        descriptionKey: "howItWorks.steps.growth.description",
        Visual: GrowthSvg,
    },
] as const;

const containerVariants: Variants = {
    hidden: {},
    visible: {
        transition: { staggerChildren: 0.15 },
    },
};

const itemVariants: Variants = {
    hidden: { opacity: 0, y: 30 },
    visible: {
        opacity: 1,
        y: 0,
        transition: { duration: 0.6, ease: "easeOut" },
    },
};

export function HowItWorksSection() {
    const { t } = useTranslation("landing");

    return (
        <section id="how-it-works" className="relative w-full bg-black py-14 md:py-20">
            <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
                {/* ARCHITECT: отступ уменьшен для более плотной и премиальной композиции */}
                <motion.header
                    initial={{ opacity: 0, y: 24 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true, margin: "-100px" }}
                    transition={{ duration: 0.6, ease: "easeOut" }}
                    className="mb-12 md:mb-16"
                >
                    <h2 className="text-3xl font-bold tracking-tight text-[#f0f0f5] md:text-5xl">
                        {t("howItWorks.title")}
                    </h2>
                    <p className="mt-4 max-w-2xl text-base text-[#f0f0f5]/60 md:text-lg">
                        {t("howItWorks.subtitle")}
                    </p>
                </motion.header>

                <motion.div
                    variants={containerVariants}
                    initial="hidden"
                    whileInView="visible"
                    viewport={{ once: true, margin: "-100px" }}
                    className="flex flex-col"
                >
                    {STEPS.map((step, index) => {
                        const Visual = step.Visual;
                        const isLast = index === STEPS.length - 1;

                        return (
                            <motion.div
                                key={step.number}
                                variants={itemVariants}
                                className="group relative flex flex-col gap-8 py-6 md:flex-row md:items-center md:gap-16 md:py-8"
                            >
                                {!isLast && (
                                    <div
                                        className="absolute bottom-0 left-0 right-0 h-px bg-gradient-to-r from-transparent via-white/10 to-transparent md:left-1/2 md:right-auto md:w-1/2 md:-translate-x-1/2"
                                        aria-hidden="true"
                                    />
                                )}

                                <div className="flex flex-1 flex-col gap-3 md:gap-5">
                                    <span className="text-sm font-medium text-white/30 transition-colors duration-300 group-hover:text-white/60">
                                        {step.number}
                                    </span>
                                    <h3 className="text-2xl font-semibold text-[#f0f0f5]/80 transition-colors duration-300 group-hover:text-[#f0f0f5] md:text-3xl">
                                        {t(step.titleKey)}
                                    </h3>
                                    <p className="max-w-md text-base leading-relaxed text-[#f0f0f5]/50 transition-colors duration-300 group-hover:text-[#f0f0f5]/70">
                                        {t(step.descriptionKey)}
                                    </p>
                                </div>

                                <div className="flex flex-1 items-center justify-center md:justify-end">
                                    {/* ARCHITECT: убраны любые классы, создающие "квадрат". 
                                        Используем чистый radial-gradient, который гарантированно 
                                        уходит в прозрачность без артефактов и границ. */}
                                    <div className="relative flex items-center justify-center p-4 transition-transform duration-700 ease-out group-hover:scale-105">
                                        <div
                                            className="absolute inset-0 transition-opacity duration-700 group-hover:opacity-100 opacity-0 pointer-events-none"
                                            style={{
                                                background:
                                                    "radial-gradient(circle at center, rgba(240, 240, 245, 0.08) 0%, transparent 70%)",
                                                filter: "blur(24px)",
                                            }}
                                            aria-hidden="true"
                                        />
                                        <Visual />
                                    </div>
                                </div>
                            </motion.div>
                        );
                    })}
                </motion.div>
            </div>
        </section>
    );
}
