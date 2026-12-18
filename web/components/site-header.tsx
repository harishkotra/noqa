import Link from "next/link";

export function SiteHeader({ current }: { current?: "report" | "home" }) {
  return (
    <header className="site-header">
      <div className="shell flex h-14 items-center justify-between">
        <Link href="/" className="flex items-center gap-2.5 group">
          <span
            aria-hidden
            className="inline-block h-2.5 w-2.5 rounded-full"
            style={{ background: "var(--signal)" }}
          />
          <span className="wordmark">NOQA</span>
          <span className="eyebrow hidden sm:inline" style={{ letterSpacing: "0.18em" }}>
            suppression observatory
          </span>
        </Link>
        <nav className="flex items-center gap-6">
          <Link href="/challenge" className="nav-link">Blind test</Link>
          <Link href="/report" className="nav-link" data-active={current === "report"}>
            The investigation
          </Link>
          <Link href="/#method" className="nav-link hidden sm:inline">
            Method
          </Link>

        </nav>
      </div>
    </header>
  );
}
