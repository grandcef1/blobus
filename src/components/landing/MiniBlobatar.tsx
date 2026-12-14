import { Blobatar } from "@blobatar/react";
export interface MiniBlobatarProps {
    name: string;
    traits: Record<string, number | number[]>;
}

export function MiniBlobatar({ name, traits }: MiniBlobatarProps) {
    // ARCHITECT: движение задаёт общая лента. Статичные миниатюры не запускают отдельные циклы на каждую копию.
    return (
        <div className="flex size-20 items-center justify-center">
            <Blobatar name={name.toLowerCase()} traits={traits} className="size-full" alt="" />
        </div>
    );
}
