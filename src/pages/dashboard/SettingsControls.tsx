import { useId } from "react";

interface SettingToggleProps {
    readonly label: string;
    readonly description: string;
    readonly checked: boolean;
    readonly disabled?: boolean;
    readonly onChange: (checked: boolean) => void;
}

export function SettingToggle({
    label,
    description,
    checked,
    disabled,
    onChange,
}: SettingToggleProps) {
    const descriptionId = useId();
    return (
        <button
            type="button"
            className={`account-setting account-toggle${disabled ? " opacity-50" : ""}`}
            role="switch"
            aria-checked={checked}
            aria-label={label}
            aria-describedby={descriptionId}
            disabled={disabled}
            onClick={() => onChange(!checked)}
        >
            <span className="account-setting-copy">
                <strong>{label}</strong>
                <span id={descriptionId}>{description}</span>
            </span>
            <span className="account-switch" aria-hidden="true">
                <span />
            </span>
        </button>
    );
}

interface SettingSelectProps {
    readonly label: string;
    readonly value: string;
    readonly disabled?: boolean;
    readonly onChange: (value: string) => void;
    readonly options: readonly { value: string; label: string }[];
}

export function SettingSelect({ label, value, disabled, onChange, options }: SettingSelectProps) {
    return (
        <label className="account-setting account-select">
            <strong>{label}</strong>
            <select
                value={value}
                disabled={disabled}
                onChange={(event) => onChange(event.currentTarget.value)}
            >
                {options.map((option) => (
                    <option key={option.value} value={option.value}>
                        {option.label}
                    </option>
                ))}
            </select>
        </label>
    );
}
