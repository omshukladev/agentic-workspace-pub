import { Skeleton } from "@/components/ui/skeleton";

export default function DashboardLoading() {
  return (
    <div className="p-8">
      {/* Prompt hero */}
      <section className="topo-bg mx-auto mb-14 w-full max-w-4xl px-6 py-10">
        <div className="flex flex-col items-center gap-3">
          <Skeleton className="h-9 w-80 md:h-10 md:w-96" />
          <Skeleton className="h-5 w-72" />
        </div>
        <div className="mx-auto mt-7 max-w-3xl rounded-3xl border border-white/12 bg-card/80 p-3">
          <div className="space-y-2 px-2 py-1">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-4 w-1/3" />
          </div>
          <div className="mt-2 flex items-center justify-between pl-2">
            <Skeleton className="h-3 w-32" />
            <Skeleton className="size-9 rounded-full" />
          </div>
        </div>
        <div className="mx-auto mt-4 flex max-w-3xl flex-wrap justify-center gap-2">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-7 w-40 rounded-full" />
          ))}
        </div>
      </section>

      {/* Recent workspaces */}
      <section className="mx-auto max-w-6xl">
        <div className="mb-4 flex items-end justify-between gap-4">
          <div className="space-y-1.5">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-5 w-40" />
          </div>
          <div className="flex items-center gap-2">
            <Skeleton className="h-7 w-32" />
            <Skeleton className="h-7 w-32" />
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="rounded-xl border border-white/10 bg-card p-3">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="mt-2 h-3 w-1/2" />
              <Skeleton className="mt-4 h-3 w-20" />
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
