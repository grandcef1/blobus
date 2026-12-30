import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { ArrowUpRight, Calendar } from "lucide-react";
import { useTranslation } from "react-i18next";
import { fetchSettings } from "@/api/settings";
import { useProfile } from "@/hooks/useProfile";
import { useProgress } from "@/hooks/useProgress";
import { useAuthExpiry } from "@/hooks/useAuthExpiry";
import { useAuthStore } from "@/store/auth";
import { SectionFrame } from "@/components/shared/SectionFrame";
import { ErrorState } from "@/components/shared/ErrorState";
import { ProfileSkeleton } from "@/components/dashboard/skeletons/ProfileSkeleton";
import { USE_MOCKS } from "@/lib/env";
import { ProfileSkillsCard } from "./ProfileSkillsCard";
import { ProfileEmailRow } from "./ProfileEmailRow";
import { ProfileAvatar } from "./ProfileAvatar";
import { ProfileNameEdit } from "./ProfileNameEdit";
import "./account.css";

export function ProfilePage() {
    const { t } = useTranslation("dashboard");
    const { t: tCommon } = useTranslation("common");
    const { t: tBilling } = useTranslation("billing");
    const authUser = useAuthStore((state) => state.user);
    const profileQuery = useProfile();
    const progressQuery = useProgress();
    const settings = useQuery({
        queryKey: ["settings", USE_MOCKS ? "mock" : (authUser?.id ?? null)],
        queryFn: fetchSettings,
        enabled: USE_MOCKS || authUser !== null,
        retry: false,
    });
    useAuthExpiry(settings.error, settings.isSuccess);
    const { profile, memberSinceLabel } = profileQuery;
    const { progress } = progressQuery;

    if (profileQuery.isError || progressQuery.isError || settings.isError) {
        return (
            <SectionFrame>
                <div className="account-page">
                    <header>
                        <h1>{t("profile.title")}</h1>
                    </header>
                    <ErrorState
                        title={tCommon("states.error.title")}
                        description={tCommon("states.error.description")}
                        retryLabel={tCommon("states.error.reload")}
                        onRetry={() => {
                            void profileQuery.refetch();
                            void progressQuery.refetch();
                            void settings.refetch();
                        }}
                    />
                </div>
            </SectionFrame>
        );
    }
    if (
        profileQuery.isLoading ||
        progressQuery.isLoading ||
        settings.isPending ||
        !profile ||
        !progress
    )
        return <ProfileSkeleton />;

    return (
        <SectionFrame>
            <div className="account-page">
                <header>
                    <h1>{t("profile.title")}</h1>
                </header>
                <section className="profile-identity">
                    <ProfileAvatar
                        avatarUrl={profile.avatarUrl}
                        providerAvatarUrl={profile.providerAvatarUrl}
                        displayName={profile.displayName}
                    />
                    <div className="profile-identity-copy">
                        <ProfileNameEdit displayName={profile.displayName} />
                        {memberSinceLabel && (
                            <p className="profile-member">
                                <Calendar size={16} aria-hidden="true" />
                                {memberSinceLabel}
                            </p>
                        )}
                    </div>
                    <Link to="/app/billing" className="profile-plan-link">
                        <span>{tBilling("current.title")}</span>
                        <strong>
                            {tBilling(
                                settings.data.plan === "pro" ? "plans.pro.name" : "plans.free.name"
                            )}
                        </strong>
                        <ArrowUpRight size={18} aria-hidden="true" />
                    </Link>
                </section>
                <section className="account-section">
                    <ProfileEmailRow
                        email={authUser?.email ?? ""}
                        isVerified={Boolean(authUser?.emailVerified)}
                    />
                </section>
                <dl className="profile-stats">
                    <div>
                        <dt>{t("profile.stats.sessions")}</dt>
                        <dd>{progress.sessionsTotal}</dd>
                    </div>
                    <div>
                        <dt>{t("profile.stats.words")}</dt>
                        <dd>{progress.wordsTotal}</dd>
                    </div>
                </dl>
                <ProfileSkillsCard score={progress.score} />
            </div>
        </SectionFrame>
    );
}
