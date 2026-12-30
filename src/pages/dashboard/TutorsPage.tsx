import { TutorGallery } from "@/live/TutorGallery";
import { primaryTutorIds } from "@/live/profiles";
import { useQuery } from "@tanstack/react-query";
import { Users } from "lucide-react";
import { useTranslation } from "react-i18next";
import { fetchTutors } from "@/api/tutors";
import { useAuthExpiry } from "@/hooks/useAuthExpiry";
import { useAuthStore } from "@/store/auth";
import { USE_MOCKS } from "@/lib/env";
import { TutorsSkeleton } from "@/components/dashboard/skeletons/TutorsSkeleton";
import { SectionFrame } from "@/components/shared/SectionFrame";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorState } from "@/components/shared/ErrorState";
import "./account.css";

export function TutorsPage() {
    const { t, i18n } = useTranslation("dashboard");
    const { t: tCommon } = useTranslation("common");
    const userId = useAuthStore((state) => state.user?.id ?? null);
    const query = useQuery({
        queryKey: ["tutors", userId],
        queryFn: fetchTutors,
        retry: false,
        enabled: USE_MOCKS || userId !== null,
    });
    useAuthExpiry(query.error, query.isSuccess);
    const tutors = query.data ?? [];

    if (query.isPending) return <TutorsSkeleton />;

    return (
        <SectionFrame>
            <div className="account-page tutors-page">
                <header>
                    <h1>{t("tutors.title")}</h1>
                    <p>{t("tutors.subtitle")}</p>
                </header>
                {query.isError ? (
                    <ErrorState
                        title={tCommon("states.error.title")}
                        description={tCommon("states.error.description")}
                        retryLabel={tCommon("states.error.reload")}
                        onRetry={() => void query.refetch()}
                    />
                ) : !tutors.some((item) => primaryTutorIds.some((id) => id === item.id)) ? (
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
