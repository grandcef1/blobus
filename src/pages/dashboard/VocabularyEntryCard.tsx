// ARCHITECT: единая карточка для обеих веток: страница сводит мок и real к одной view-model, поэтому
// переименование context→example живёт здесь, а колонка в схеме остаётся прежней. Озвучки, процента
// освоения и транскрипции нет — владелец убрал их из словаря. null-поле не рендерится.

import type { Ref } from "react";

export interface VocabularyCardModel {
    readonly id: string;
    readonly term: string;
    readonly translation: string | null;
    readonly example: string | null;
    readonly exampleTranslation: string | null;
    readonly nextDueAt: string;
}

interface VocabularyEntryCardProps {
    readonly model: VocabularyCardModel;
    readonly currentRef?: Ref<HTMLElement>;
}

export function VocabularyEntryCard({ model, currentRef }: VocabularyEntryCardProps) {
    return (
        <article
            ref={currentRef}
            aria-current={currentRef ? "true" : undefined}
            tabIndex={currentRef ? -1 : undefined}
        >
            <div>
                <h3 lang="en">{model.term}</h3>
                {model.translation !== null && <p>{model.translation}</p>}
            </div>
            {model.example !== null && (
                <div>
                    <p lang="en">{model.example}</p>
                    {model.exampleTranslation !== null && <p>{model.exampleTranslation}</p>}
                </div>
            )}
        </article>
    );
}
