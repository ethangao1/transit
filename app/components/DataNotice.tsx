import { AGENCIES, type AgencyNotice } from "@/lib/agencies";

/** One agency's notice. A notice with `href` links its text to the licence. */
export function NoticeText({ notice }: { notice: AgencyNotice }) {
  if (!notice.href) return <>{notice.text}</>;
  return (
    <a href={notice.href} className="text-sky-300 underline underline-offset-2 hover:text-sky-200">
      {notice.text}
    </a>
  );
}

/**
 * Always-visible footer with every agency's data notice, whether or not its city is on.
 * TransLink's terms require its notice to be shown prominently and word for word; it must
 * stay visible (not in a collapsed menu) even if other notices move later.
 */
export default function DataNotice() {
  return (
    <footer
      role="contentinfo"
      className="shrink-0 border-t border-zinc-700 bg-zinc-900 px-4 py-2 text-center text-[13px] leading-snug text-zinc-50 sm:text-sm"
    >
      {AGENCIES.map((agency) => (
        <p key={agency.id}>
          <NoticeText notice={agency.notice} />
        </p>
      ))}
    </footer>
  );
}
