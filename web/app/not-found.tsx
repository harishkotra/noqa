import Link from "next/link";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";

export default function NotFound() {
  return (
    <>
      <SiteHeader />
      <main className="shell flex-1 py-28 sm:py-36">
        <div className="eyebrow" style={{ color: "var(--signal)" }}>404 · nothing to ignore here</div>
        <h1 className="display mt-5 max-w-2xl text-[clamp(40px,6vw,72px)]">
          This page was never at the top of the file.
        </h1>
        <p className="prose-narrow mt-5">
          The address does not exist. The investigation, however, does.
        </p>
        <Link href="/" className="btn mt-8">
          Back to the beginning <span className="arrow">→</span>
        </Link>
      </main>
      <SiteFooter />
    </>
  );
}
