import { TutorGallery } from "@/live/TutorGallery";
import { primaryTutorIds } from "@/live/profiles";
import { motion } from "framer-motion";
import { Users } from "lucide-react";
import { useTranslation } from "react-i18next";
import { fetchTutors } from "@/api/tutors";
import { useMockQuery } from "@/hooks/useMockQuery";
import { TutorsSkeleton } from "@/components/dashboard/skeletons/TutorsSkeleton";
import { SectionFrame } from "@/components/shared/SectionFrame";
import { EmptyState } from "@/components/shared/EmptyState";

export function TutorsPage() {
    const { t, i18n } = useTranslation("dashboard");
    const { t: tCommon } = useTranslation("common");
    const { data: tutors, isLoading } = useMockQuery(fetchTutors);

    if (isLoading || tutors === null) return <TutorsSkeleton />;

    return (
        <SectionFrame>
            <div className="mx-auto max-w-6xl">
                <motion.header
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ duration: 0.2 }}
                    className="mb-5"
                >
                    <h1 className="text-xl font-semibold text-[#f0f0f5]">{t("tutors.title")}</h1>
                    <p className="mt-1 text-sm text-[#f0f0f5]/50">{t("tutors.subtitle")}</p>
                </motion.header>

                {!tutors.some((item) => primaryTutorIds.some((id) => id === item.id)) ? (
                    <EmptyState
                        icon={Users}
                        title={tCommon("states.empty.tutors.title")}
                        description={tCommon("states.empty.tutors.description")}
                    />
                ) : (
                    <TutorGallery language={i18n.language} />
                )}
            </div>
        </SectionFrame>
    );
}
