export function SiteFooter() {
  return (
    <footer className="hairline mt-auto">
      <div className="shell flex flex-col gap-6 py-10 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <span
              aria-hidden
              className="inline-block h-2.5 w-2.5 rounded-full"
              style={{ background: "var(--signal)" }}
            />
            <span className="wordmark">NOQA</span>
          </div>
          <p className="mt-3 max-w-sm text-sm" style={{ color: "var(--muted)" }}>
            Every ignored warning is feedback its maintainer never received.
          </p>
        </div>
        <div className="flex flex-col gap-2 sm:items-end">
          <div className="mono text-[11px] uppercase tracking-[0.1em]" style={{ color: "var(--muted)" }}>
            Built with SubQ Savant · Subquadratic hackathon
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px]" style={{ color: "var(--muted)" }}>
            <span>
              Built by{" "}
              <a className="footer-link" href="https://harishkotra.me" target="_blank" rel="noreferrer">
                Harish Kotra
              </a>
            </span>
            <span aria-hidden>·</span>
            <a className="footer-link" href="https://dailybuild.xyz" target="_blank" rel="noreferrer">
              Checkout my other builds
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}
