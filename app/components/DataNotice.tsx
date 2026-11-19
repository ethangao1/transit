import { TRANSLINK_NOTICE } from "@/lib/attribution";

/** Always-visible footer with the TransLink data notice (legal requirement). */
export default function DataNotice() {
  return (
    <footer
      role="contentinfo"
      className="shrink-0 border-t border-zinc-700 bg-zinc-900 px-4 py-2 text-center text-[13px] leading-snug text-zinc-50 sm:text-sm"
    >
      <p>{TRANSLINK_NOTICE}</p>
    </footer>
  );
}
