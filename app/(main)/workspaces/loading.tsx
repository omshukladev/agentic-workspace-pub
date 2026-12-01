import { Skeleton } from "@/components/ui/skeleton";

export default function WorkspacesLoading() {
  return (
    <div className="p-8">
      <div className="mb-6 flex items-end justify-between gap-4">
        <div className="space-y-1.5">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-7 w-44" />
        </div>
        <Skeleton className="h-8 w-36" />
      </div>

      {/* Four board columns: Planning, In progress, In review, Done */}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, column) => (
          <div key={column} className="flex flex-col rounded-lg bg-white/3">
            <div className="flex items-center gap-2 px-3 pt-3 pb-1">
              <Skeleton className="h-3 w-20" />
              <Skeleton className="h-3 w-4" />
            </div>
            <div className="flex min-h-40 flex-1 flex-col gap-1.5 p-2">
              {Array.from({ length: column === 0 ? 2 : 1 }).map((_, card) => (
                <div key={card} className="rounded-lg border border-white/10 bg-card p-3">
                  <Skeleton className="h-4 w-4/5" />
                  <Skeleton className="mt-2 h-3 w-1/2" />
                  <Skeleton className="mt-3 h-3 w-16" />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
