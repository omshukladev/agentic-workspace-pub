import { cn } from "cn";

// Placeholder block shown by the route-level loading.tsx files while a server page fetches its
// data, so navigation paints the page's shape instead of a blank screen.
export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-md bg-white/6", className)} />;
}
