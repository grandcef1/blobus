import type { KeyboardEvent } from "react";
interface ChoiceOption<T extends string | number> {
    id: T;
    label: string;
    description: string;
}
interface ChoiceGroupProps<T extends string | number> {
    label: string;
    options: readonly ChoiceOption<T>[];
    value: T;
    onChange: (value: T) => void;
    className?: string;
}
export function ChoiceGroup<T extends string | number>({
    label,
    options,
    value,
    onChange,
    className,
}: ChoiceGroupProps<T>) {
    const keys = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
        const delta =
            event.key === "ArrowDown" || event.key === "ArrowRight"
                ? 1
                : event.key === "ArrowUp" || event.key === "ArrowLeft"
                  ? -1
                  : 0;
        if (!delta && event.key !== "Home" && event.key !== "End") return;
        event.preventDefault();
        const next =
            event.key === "Home"
                ? 0
                : event.key === "End"
                  ? options.length - 1
                  : (index + delta + options.length) % options.length;
        onChange(options[next].id);
        (event.currentTarget.parentElement?.children[next] as HTMLButtonElement)?.focus();
    };
    return (
        <div role="radiogroup" aria-label={label} className={className}>
            {options.map((option, index) => (
                <button
                    key={option.id}
                    type="button"
                    className="setup-choice"
                    role="radio"
                    aria-checked={value === option.id}
                    tabIndex={value === option.id ? 0 : -1}
                    onClick={() => onChange(option.id)}
                    onKeyDown={(event) => keys(event, index)}
                >
                    <span>{option.label}</span>
                    <small>{option.description}</small>
                </button>
            ))}
        </div>
    );
}
