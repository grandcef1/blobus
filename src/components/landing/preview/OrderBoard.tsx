import { useState, type ReactNode } from "react";
import { ArrowRight, Check } from "lucide-react";
import { useTranslation } from "react-i18next";

const drinks = ["espresso", "latte", "tea"] as const;
type Drink = (typeof drinks)[number];
export type Turn = { step: "order" } | { step: "fix" } | { step: "snack" | "done"; drink: Drink };

interface OrderBoardProps {
    turn: Turn;
    advance: (next: Turn) => void;
    cta: ReactNode;
}

export function OrderBoard({ turn, advance, cta }: OrderBoardProps) {
    const { t } = useTranslation("landingPreview");
    const [retry, setRetry] = useState(false);
    const title = turn.step === "order" ? "choose" : turn.step;
    const drink =
        "drink" in turn &&
        (turn.drink === "latte"
            ? `${t("answer.start")} an ${t("answer.drink")}`
            : t(`answer.${turn.drink}`));

    return (
        <div className="lp-board" role="group" aria-labelledby="sample-action">
            {turn.step === "snack" && (
                <p
                    className="mb-4 ml-auto w-fit rounded-2xl rounded-br-sm bg-white/10 px-4 py-3"
                    lang="en"
                >
                    <span className="sr-only">{t("you")} </span>
                    {drink}
                </p>
            )}
            <h3 id="sample-action" className="flex items-center gap-2 text-[#b4b4bb]">
                {turn.step === "done" && (
                    <Check size={18} className="text-emerald-300" aria-hidden />
                )}
                {t(title)}
            </h3>
            {turn.step === "order" && (
                <div className="mt-4 grid gap-2" lang="en">
                    {drinks.map((item) => (
                        <button
                            key={item}
                            type="button"
                            className="lp-answer"
                            onClick={() =>
                                advance(
                                    item === "latte"
                                        ? { step: "fix" }
                                        : { step: "snack", drink: item }
                                )
                            }
                        >
                            {t(`answer.${item}`)}
                            <ArrowRight size={17} aria-hidden />
                        </button>
                    ))}
                </div>
            )}
            {turn.step === "fix" && (
                <>
                    <p className="lp-line" lang="en">
                        {t("answer.start")} <del className="text-red-300">a</del>{" "}
                        <ins className="text-emerald-300">an</ins> {t("answer.drink")}
                    </p>
                    <p className="lp-note">{t("explain")}</p>
                    <button
                        type="button"
                        className="lp-answer mt-5"
                        onClick={() => advance({ step: "snack", drink: "latte" })}
                    >
                        {t("next")} <ArrowRight size={17} aria-hidden />
                    </button>
                </>
            )}
            {turn.step === "snack" && (
                <>
                    <p className="lp-line" lang="en">
                        {retry ? <del className="text-red-300">An</del> : "___"} {t("answer.snack")}
                    </p>
                    <div className="mt-4 grid grid-cols-2 gap-2" lang="en">
                        <button
                            type="button"
                            className="lp-answer"
                            aria-disabled={retry}
                            onClick={retry ? undefined : () => setRetry(true)}
                        >
                            An
                        </button>
                        <button
                            type="button"
                            className="lp-answer"
                            onClick={() => advance({ step: "done", drink: turn.drink })}
                        >
                            A
                        </button>
                    </div>
                    <p role="status" className="lp-note min-h-12">
                        {retry && t("retry")}
                    </p>
                </>
            )}
            {turn.step === "done" && (
                <>
                    <p className="lp-line" lang="en">
                        {drink} <strong className="text-emerald-300">A</strong> {t("answer.snack")}
                    </p>
                    <p className="lp-note mb-5">{t("review")}</p>
                    {cta}
                </>
            )}
        </div>
    );
}
