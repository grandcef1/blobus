import type { ChatRuleTheory } from "@/api/chat";

interface TheoryCardProps {
    readonly theory: ChatRuleTheory;
    readonly rule: string;
}

export function TheoryCard({ theory, rule }: TheoryCardProps) {
    return (
        <section
            aria-label={rule}
            className="mb-4 space-y-3 rounded-xl border border-white/10 bg-white/5 p-4 text-sm leading-relaxed"
        >
            <h2 className="font-medium text-[#f0f0f5]">{rule}</h2>
            <p className="text-[#f0f0f5]/70">{theory.explanation}</p>
            <p className="font-medium text-[#f0f0f5]/90">{theory.formula}</p>
            <ul className="space-y-1 text-[#f0f0f5]/70">
                {theory.examples.map((example) => (
                    <li key={example}>{example}</li>
                ))}
            </ul>
        </section>
    );
}
