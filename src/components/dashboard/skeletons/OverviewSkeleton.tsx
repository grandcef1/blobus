import { Skeleton } from "@/components/ui/skeleton";

export function OverviewSkeleton() {
    return (
        <div
            className="mx-auto max-w-[77rem] space-y-5 p-4 md:p-6 motion-reduce:[&>*]:animate-none"
            aria-busy="true"
        >
            <Skeleton className="h-7 w-32" />
            <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
                <Skeleton className="h-48 rounded-2xl motion-reduce:animate-none" />
                <Skeleton className="h-32 rounded-2xl motion-reduce:animate-none lg:h-48" />
            </div>
            <Skeleton className="h-72 rounded-2xl" />
            <Skeleton className="h-6 w-40" />
            <Skeleton className="h-14 rounded-xl" />
            <Skeleton className="h-14 rounded-xl" />
        </div>
    );
}
