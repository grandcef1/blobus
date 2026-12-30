// ARCHITECT: Настройки — компактные, без иконок в заголовках, монохромные строки. Пять настроек (звук, язык
// интерфейса, язык объяснений, автокоррекция, озвучка) читаются и пишутся реальным API: источник правды —
// сервер, страница лишь показывает оптимистичное значение и откатывает его, если запрос не прошёл.
// ARCHITECT: язык интерфейса остаётся на store/language (сервер про него не знает), а язык объяснений и
// озвучка живут в preferences и уходят на сервер частичным патчем. Тариф приходит из ответа и меняет только
// описание озвучки: тумблер доступен обоим тарифам — free озвучивает голосом устройства.

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { ArrowUpRight } from "lucide-react";
import { useTranslation } from "react-i18next";

import { ApiError } from "@/api/client";
import { fetchSettings, updateSettings } from "@/api/settings";
import type { SettingsPatch } from "@/api/settings";
import { SectionFrame } from "@/components/shared/SectionFrame";
import { ErrorState } from "@/components/shared/ErrorState";
import { SettingSelect, SettingToggle } from "./SettingsControls";
import { SettingsSkeleton } from "@/components/dashboard/skeletons/SettingsSkeleton";
import { useAuthExpiry } from "@/hooks/useAuthExpiry";
import { SUPPORTED_LANGUAGES } from "@/lib/i18n";
import { useLanguageStore } from "@/store/language";
import { toast } from "@/store/toast";
import type { SettingsState } from "@/types/settings";
import { useAuthStore } from "@/store/auth";
import { USE_MOCKS } from "@/lib/env";
import "./account.css";

const SETTINGS_KEY = ["settings"] as const;

// ARCHITECT: константы на модуле, а не в теле компонента: подписи языков одни и те же у языка интерфейса и
// языка объяснений, а описание озвучки выбирается по тарифу.
const LANGUAGE_OPTION_KEYS = {
    ru: "settings.preferences.language.ru",
    en: "settings.preferences.language.en",
    es: "settings.preferences.language.es",
} as const;

const VOICE_DESCRIPTION_KEYS = {
    free: "settings.preferences.voice.descriptionFree",
    pro: "settings.preferences.voice.descriptionPro",
} as const;

export function SettingsPage() {
    const { t } = useTranslation("dashboard");
    const { t: tCommon } = useTranslation("common");
    const { t: tBilling } = useTranslation("billing");
    const queryClient = useQueryClient();
    const currentLang = useLanguageStore((state) => state.lang);
    const setLanguage = useLanguageStore((state) => state.setLanguage);
    const userId = useAuthStore((state) => state.user?.id ?? null);
    const settingsKey = [...SETTINGS_KEY, USE_MOCKS ? "mock" : userId];

    const query = useQuery({
        queryKey: settingsKey,
        queryFn: fetchSettings,
        enabled: USE_MOCKS || userId !== null,
        retry: false,
    });

    // ARCHITECT: истёкшую сессию разбирает общий хук: один тост и один редирект на все запросы страницы.
    useAuthExpiry(query.error, query.isSuccess);

    const mutation = useMutation({
        mutationFn: updateSettings,
        // ARCHITECT: оптимистичный патч: меняется только присланное поле, а снимок возвращается при отказе —
        // при медленной сети интерфейс не ждёт ответа, но и не врёт при ошибке.
        onMutate: async (patch) => {
            await queryClient.cancelQueries({ queryKey: SETTINGS_KEY });
            const previous = queryClient.getQueryData<SettingsState>(settingsKey);

            // ARCHITECT: патч накладывается на текущее состояние: тариф и незатронутые настройки целы.
            if (previous !== undefined) {
                queryClient.setQueryData<SettingsState>(settingsKey, {
                    ...previous,
                    preferences: { ...previous.preferences, ...patch },
                });
            }

            return { previous, key: settingsKey };
        },
        onError: (error, _patch, context) => {
            if (context?.previous !== undefined) {
                queryClient.setQueryData(context.key, context.previous);
            }

            // ARCHITECT: 401 разбирает useAuthExpiry — свой тост был бы вторым.
            if (!(error instanceof ApiError && error.statusCode === 401)) {
                toast.error(t("settings.error"));
            }
        },
        onSettled: () => {
            // ARCHITECT: после ответа кэш сверяется с сервером: оптимистичное значение могло разойтись.
            void queryClient.invalidateQueries({ queryKey: SETTINGS_KEY });
        },
    });
    useAuthExpiry(mutation.error, false);

    if (query.isLoading) return <SettingsSkeleton />;

    if (query.isError || query.data === undefined) {
        return (
            <SectionFrame>
                <div className="account-page settings-page">
                    <header>
                        <h1>{t("settings.title")}</h1>
                    </header>
                    <ErrorState
                        title={tCommon("states.error.title")}
                        description={tCommon("states.error.description")}
                        retryLabel={tCommon("states.error.reload")}
                        onRetry={() => void query.refetch()}
                    />
                </div>
            </SectionFrame>
        );
    }

    const { preferences, plan } = query.data;
    // ARCHITECT: опции собираются один раз: обе строки языка показывают один и тот же список подписей.
    const languageOptions = SUPPORTED_LANGUAGES.map((code) => ({
        value: code,
        label: t(LANGUAGE_OPTION_KEYS[code]),
    }));
    const busy = mutation.isPending;

    const update = (patch: SettingsPatch): void => {
        // ARCHITECT: гард от параллельных: пока идёт мутация, второй клик игнорируется (§16.7).
        if (!busy) mutation.mutate(patch);
    };

    return (
        <SectionFrame>
            <div className="account-page settings-page">
                <header>
                    <h1>{t("settings.title")}</h1>
                </header>

                <section className="account-section settings-preferences">
                    <h2>{t("settings.preferences.title")}</h2>
                    <div>
                        <SettingToggle
                            label={t("settings.preferences.soundEffects.label")}
                            description={t("settings.preferences.soundEffects.description")}
                            checked={preferences.soundEffects}
                            disabled={busy}
                            onChange={(checked) => update({ soundEffects: checked })}
                        />

                        <SettingSelect
                            label={t("settings.preferences.language.label")}
                            value={currentLang}
                            onChange={(value) => {
                                const next = SUPPORTED_LANGUAGES.find((code) => code === value);
                                if (next) setLanguage(next);
                            }}
                            options={languageOptions}
                        />

                        <SettingSelect
                            label={t("settings.preferences.explanationLanguage.label")}
                            disabled={busy}
                            value={preferences.explanationLocale}
                            onChange={(value) => {
                                const next = SUPPORTED_LANGUAGES.find((code) => code === value);
                                if (next) update({ explanationLocale: next });
                            }}
                            options={languageOptions}
                        />

                        <SettingToggle
                            label={t("settings.preferences.autoCorrection.label")}
                            description={t("settings.preferences.autoCorrection.description")}
                            checked={preferences.autoCorrection}
                            disabled={busy}
                            onChange={(checked) => update({ autoCorrection: checked })}
                        />

                        <SettingToggle
                            label={t("settings.preferences.voice.label")}
                            description={t(VOICE_DESCRIPTION_KEYS[plan])}
                            checked={preferences.voiceEnabled}
                            disabled={busy}
                            onChange={(checked) => update({ voiceEnabled: checked })}
                        />
                    </div>
                </section>
                <Link to="/app/billing" className="settings-billing account-section">
                    <span>
                        <strong>{tBilling("page.title")}</strong>
                        <span>
                            {tBilling(plan === "pro" ? "plans.pro.name" : "plans.free.name")}
                        </span>
                    </span>
                    <ArrowUpRight size={20} aria-hidden="true" />
                </Link>
            </div>
        </SectionFrame>
    );
}
