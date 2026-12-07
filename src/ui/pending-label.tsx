"use client";

import { useLinkStatus } from "next/link";

/**
 * A `<Link>`'s label that turns into "fetching" while its navigation is pending, for a slow
 * destination with no `loading.tsx` (ADR-0015 as amended 2026-12-07). Never render it outside
 * the `<Link>`: there the hook always reads not-pending. Both labels share one grid cell, so
 * the button never changes size when they swap.
 */
export function PendingLabel({ idle, busy }: { idle: string; busy: string }) {
  const { pending } = useLinkStatus();
  return (
    <span className="inline-grid">
      <span className={`[grid-area:1/1] transition-opacity ${pending ? "opacity-0" : ""}`}>{idle}</span>
      <span
        aria-hidden
        className={`[grid-area:1/1] inline-flex items-center justify-center gap-2 transition-opacity ${pending ? "" : "opacity-0"}`}
      >
        <span className="size-4 shrink-0 rounded-full border-2 border-current border-t-transparent motion-safe:animate-spin" />
        {busy}
      </span>
      <span role="status" className="sr-only">
        {pending ? busy : ""}
      </span>
    </span>
  );
}
