// ARCHITECT: шаг 1 «Знакомство» — оркестратор двух фаз: приветствие и аккаунт. Отдельного номера у
// фаз нет: для человека это один шаг, поэтому внутренние компоненты сохранены как есть.
// ARCHITECT: фаза аккаунта получает тот же контейнер, что остальные шаги мастера: приветствие
// занимает весь экран, а форма должна стоять по общей вертикали.

import { useState } from "react";

import { useAuthStore } from "@/store/auth";
import { trackLanding } from "@/lib/landingEvents";
import { AuthStep } from "./AuthStep";
import { WelcomeStep } from "./WelcomeStep";

interface IntroStepProps {
    onNext: () => void;
    step: number;
    totalSteps: number;
}

// ARCHITECT: смена фазы раньше была сменой шага мастера и анимировалась его переходом. Теперь фазы
// живут внутри шага, поэтому короткий fade смены состояния ставится здесь — иначе переход
// приветствие → аккаунт был бы единственным мгновенным на экране.

type IntroPhase = "welcome" | "auth";

export function IntroStep({ onNext, step, totalSteps }: IntroStepProps) {
    const [phase, setPhase] = useState<IntroPhase>("welcome");
    const isAuthenticated = useAuthStore((state) => state.user !== null);

    if (phase === "welcome") {
        return (
            <div key="welcome">
                <WelcomeStep
                    onNext={() => {
                        // ARCHITECT: Google-возврат приходит в мастер уже авторизованным; форма
                        // регистрации предложила бы завести дубль аккаунта.
                        if (isAuthenticated) {
                            onNext();
                            return;
                        }
                        trackLanding("registration_opened");
                        setPhase("auth");
                    }}
                />
            </div>
        );
    }

    // ARCHITECT: «Назад» на фазе аккаунта возвращает к приветствию, а не выводит из мастера:
    // внутри одного шага назад значит предыдущая фаза.
    return (
        <div key="auth" className="mx-auto w-full max-w-4xl setup-content">
            <AuthStep
                onNext={onNext}
                onBack={() => setPhase("welcome")}
                step={step}
                totalSteps={totalSteps}
            />
        </div>
    );
}
