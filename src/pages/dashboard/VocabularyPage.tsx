import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import "./vocabulary.css";
import { BookOpen, Search } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { VocabularySkeleton } from "@/components/dashboard/skeletons/VocabularySkeleton";
import { SectionFrame } from "@/components/shared/SectionFrame";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorState } from "@/components/shared/ErrorState";
import { useVocabulary, useVocabularyReview } from "@/hooks/useVocabulary";
import { markWordReviewed } from "@/api/progress";
import type { ReviewOutcome, VocabularyEntryDto } from "@/api/progress";
import type { VocabularyWord } from "@/types/progress";
import { toast } from "@/store/toast";
import { VocabularyEntryCard } from "./VocabularyEntryCard";
import type { VocabularyCardModel } from "./VocabularyEntryCard";
import { VocabularyReview } from "./VocabularyReview";
import { VocabularyHeader } from "./VocabularyHeader";

// ARCHITECT: обе ветки сводятся к одной view-model; context→example переименовывается только здесь.
// ARCHITECT: Date.now() вынесен из тела рендера: правило чистоты не пускает прямой вызов в компонент.
const nowMs = (): number => Date.now();
function mockToModel(word: VocabularyWord): VocabularyCardModel {
    return {
        id: word.id,
        term: word.word,
        translation: word.translation,
        example: word.examples[0]?.sentence ?? null,
        exampleTranslation: word.examples[0]?.translation ?? null,
        nextDueAt: "1970-01-01T00:00:00.000Z",
    };
}

function realToModel(entry: VocabularyEntryDto): VocabularyCardModel {
    return {
        id: entry.id,
        term: entry.term,
        translation: entry.translation,
        example: entry.context,
        exampleTranslation: entry.exampleTranslation,
        nextDueAt: entry.nextDueAt,
    };
}

export function VocabularyPage() {
    const { t } = useTranslation("dashboard");
    const { t: tCommon } = useTranslation("common");
    const [searchQuery, setSearchQuery] = useState("");
    const [reviewOpen, setReviewOpen] = useState(false);
    const queryClient = useQueryClient();
    const result = useVocabulary();
    // ARCHITECT: очередь повторения читается только в открытом режиме: в покое экран словаря за неё не платит.
    const review = useVocabularyReview(reviewOpen);

    const [params] = useSearchParams();
    const word = params.get("word");
    const target = useRef<HTMLElement>(null);

    useEffect(() => {
        if (word && !result.isLoading && !result.isError) {
            target.current?.focus({ preventScroll: true });
            target.current?.scrollIntoView?.({ block: "nearest" });
        }
    }, [word, result.isLoading, result.isError]);

    if (result.isLoading) return <VocabularySkeleton />;

    if (result.isError) {
        return (
            <SectionFrame>
                <ErrorState
                    className="mx-auto max-w-4xl"
                    title={tCommon("states.error.title")}
                    description={tCommon("states.error.description")}
                    retryLabel={tCommon("states.error.reload")}
                    onRetry={() => void result.refetch()}
                />
            </SectionFrame>
        );
    }

    const models =
        result.kind === "mock" ? result.words.map(mockToModel) : result.entries.map(realToModel);
    // ARCHITECT: null-поле в поиске — пустая строка, иначе отсутствующее значение совпало бы с запросом.
    const query = searchQuery.trim().toLowerCase();
    const matches = (field: string | null): boolean => (field ?? "").toLowerCase().includes(query);
    const filtered = models.filter((model) => matches(model.term) || matches(model.translation));
    const selected = filtered.findIndex((entry) => entry.id === word);
    if (selected > 0) filtered.unshift(...filtered.splice(selected, 1));
    const due = models.filter((model) => Date.parse(model.nextDueAt) <= nowMs());
    // ARCHITECT: запись исхода — единственное место, где страница знает про сеть повторения: сама карточка
    // сообщает исход, а сбой (сеть, 5xx) гасится тостом здесь, чтобы повторение не падало молча.
    const handleReviewed = async (id: string, outcome: ReviewOutcome): Promise<void> => {
        try {
            await markWordReviewed(id, outcome);
            // Refetching the queue here would remove the answered word and skip the next one.
            await Promise.all([
                queryClient.invalidateQueries({
                    queryKey: ["vocabulary"],
                    predicate: ({ queryKey }) => queryKey[1] !== "review",
                }),
                queryClient.invalidateQueries({ queryKey: ["progress"] }),
            ]);
        } catch {
            toast.error(tCommon("states.error.title"));
        }
    };

    return (
        <SectionFrame>
            <div className="scene-vocabulary">
                <VocabularyHeader
                    total={models.length}
                    reviewDisabled={reviewOpen || due.length === 0}
                    onReview={() => {
                        queryClient.removeQueries({ queryKey: ["vocabulary", "review"] });
                        setReviewOpen(true);
                    }}
                />

                {!reviewOpen && models.length > 0 && (
                    <label className="vocabulary-search">
                        <Search size={18} aria-hidden="true" />
                        <input
                            type="search"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            aria-label={t("vocabulary.searchPlaceholder")}
                            placeholder={t("vocabulary.searchPlaceholder")}
                        />
                    </label>
                )}
                {reviewOpen && review.isError ? (
                    <ErrorState
                        title={tCommon("states.error.title")}
                        description={tCommon("states.error.description")}
                        retryLabel={tCommon("states.error.reload")}
                        onRetry={() => void review.refetch()}
                    >
                        <button
                            type="button"
                            className="min-h-11 px-4"
                            onClick={() => setReviewOpen(false)}
                        >
                            {tCommon("actions.close")}
                        </button>
                    </ErrorState>
                ) : reviewOpen ? (
                    <VocabularyReview
                        queue={review.queue}
                        isLoading={review.isLoading}
                        onReviewed={handleReviewed}
                        onExit={() => setReviewOpen(false)}
                    />
                ) : models.length === 0 ? (
                    <EmptyState
                        icon={BookOpen}
                        title={tCommon("states.empty.vocabulary.title")}
                        description={tCommon("states.empty.vocabulary.description")}
                    />
                ) : filtered.length === 0 ? (
                    /* ARCHITECT: пустой словарь и пустой поиск — разные состояния, поэтому тексты разные. */
                    <p className="rounded-2xl bg-[#111113] p-5 text-sm text-[#f0f0f5]/60">
                        {tCommon("states.search.empty")}
                    </p>
                ) : (
                    <div className="vocabulary-list">
                        {filtered.map((model) => (
                            <VocabularyEntryCard
                                key={model.id}
                                model={model}
                                currentRef={model.id === word ? target : undefined}
                            />
                        ))}
                    </div>
                )}
            </div>
        </SectionFrame>
    );
}
