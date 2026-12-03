// ARCHITECT: первое сообщение урока — матовая карточка знакомства вместо пузыря: личность репетитора, режим,
// черты, цель и правило урока, сцена и первое задание с примером и переводом. Без glass, градиентов и emoji:
// это контентная поверхность, а не chrome (§ ТЗ-4, §3.5).

import { useTranslation } from "react-i18next";
import type { ChatOpening } from "@/api/chat";
import { getBlobatarById } from "@/api/mocks/blobatars";
import { BlobatarAvatar } from "@/components/shared/BlobatarAvatar";

interface LessonOpeningCardProps {
    readonly opening: ChatOpening;
}

const LABEL = "text-[11px] text-[#f0f0f5]/40";

export function LessonOpeningCard({ opening }: LessonOpeningCardProps) {
    const { t } = useTranslation("chat");
    const tutor = getBlobatarById(opening.tutorId);
    const name = tutor?.name ?? opening.tutorId;

    return (
        <section
            aria-label={t("opening.title")}
            className="w-full rounded-xl border border-white/5 bg-white/[0.02] p-4 md:max-w-[min(85%,70ch)] md:p-5"
        >
            <header className="flex items-start gap-3">
                <BlobatarAvatar id={opening.tutorId} className="size-10" />

                <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                        <h3 className="truncate text-base font-medium text-[#f0f0f5]">{name}</h3>
                        <span
                            aria-label={`${t("opening.mode")}: ${opening.mode}`}
                            className="rounded-full border border-white/10 px-2 py-0.5 text-[11px] text-[#f0f0f5]/60"
                        >
                            {opening.mode}
                        </span>
                    </div>
                    <p className="mt-1 text-[11px] text-[#f0f0f5]/40">{t("opening.title")}</p>
                </div>
            </header>

            <div className="mt-3">
                <p className={LABEL}>{t("opening.traits")}</p>
                <ul className="mt-1 flex flex-wrap gap-1.5">
                    {opening.traits.map((trait) => (
                        <li
                            key={trait}
                            className="rounded-full bg-white/[0.04] px-2 py-0.5 text-[11px] text-[#f0f0f5]/60"
                        >
                            {trait}
                        </li>
                    ))}
                </ul>
            </div>

            <dl className="mt-4 flex flex-col gap-2">
                <div>
                    <dt className={LABEL}>{t("opening.goal")}</dt>
                    <dd className="text-sm text-[#f0f0f5]/70">{opening.goal}</dd>
                </div>
                <div>
                    <dt className={LABEL}>{t("opening.rule")}</dt>
                    <dd className="text-sm text-[#f0f0f5]/70">{opening.rule}</dd>
                </div>
            </dl>

            <p className="mt-3 text-xs text-[#f0f0f5]/50">
                <span className={LABEL}>{t("opening.scene")}: </span>
                {opening.scene}
            </p>

            <div className="mt-4 border-t border-white/5 pt-3">
                <p className={LABEL}>{t("opening.task")}</p>
                <p className="mt-1 text-sm text-[#f0f0f5]/80">{opening.task}</p>
                <p className="mt-1 text-xs text-[#f0f0f5]/60">
                    {t("opening.example", { text: opening.example })}
                </p>
                {opening.translation !== null && (
                    <p className="mt-1 text-xs text-[#f0f0f5]/50">{opening.translation}</p>
                )}
            </div>
        </section>
    );
}
