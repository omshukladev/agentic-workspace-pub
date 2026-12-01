import { Skeleton } from "@/components/ui/skeleton";

// Mirrors the workspace page's own header and doc/canvas split, so opening a workspace from the
// dashboard or board shows its shape immediately instead of a blank screen.
export default function WorkspaceLoading() {
  return (
    <div className="flex h-dvh flex-col overflow-hidden">
      <header className="flex h-14 shrink-0 items-center border-b border-white/6 bg-background px-4">
        <div className="flex flex-1 items-center gap-3">
          <Skeleton className="size-8 rounded-md" />
          <Skeleton className="h-4 w-44" />
        </div>
        <Skeleton className="h-8 w-52 rounded-lg" />
        <div className="flex flex-1 items-center justify-end gap-2">
          <Skeleton className="h-8 w-20 rounded-lg" />
          <Skeleton className="h-8 w-24 rounded-lg" />
        </div>
      </header>

      <div className="flex flex-1">
        <div className="w-[35%] shrink-0 border-r border-white/10 p-6">
          <Skeleton className="h-7 w-2/3" />
          <div className="mt-6 space-y-2.5">
            {Array.from({ length: 7 }).map((_, i) => (
              <Skeleton key={i} className={i % 3 === 2 ? "h-3 w-1/2" : "h-3 w-full"} />
            ))}
          </div>
          <Skeleton className="mt-8 h-3 w-1/3" />
          <div className="mt-3 space-y-2.5">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className={i % 2 === 0 ? "h-3 w-full" : "h-3 w-2/3"} />
            ))}
          </div>
        </div>
        <div className="flex-1 bg-white/2" />
      </div>
    </div>
  );
}
