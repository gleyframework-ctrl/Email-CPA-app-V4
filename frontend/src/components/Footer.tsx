import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";

const FOOTER_LINKS = [
  { to: "/offer", label: "1. Offer" },
  { to: "/upload", label: "2. Leads" },
  { to: "/pipeline", label: "3. Emails" },
  { to: "/results", label: "4. Send" },
  { to: "/analytics", label: "Results" },
  { to: "/agent", label: "AI Assistant" },
  { to: "/settings", label: "Settings" },
];

export function Footer() {
  const [year, setYear] = useState(2026);

  useEffect(() => {
    setYear(new Date().getFullYear());
  }, []);

  return (
    <footer className="border-t border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] text-[var(--color-text-primary)]">
      <div className="mx-auto max-w-screen-2xl px-6 py-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--color-text-secondary)]">
          <Link
            to="/"
            className="font-display text-sm font-semibold text-[var(--color-text-primary)]"
          >
            Income <span className="text-[var(--color-gold)]">Engine</span>
          </Link>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">&copy; {year}</span>
        </div>

        <nav
          aria-label="Footer navigation"
          className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[var(--color-text-secondary)]"
        >
          {FOOTER_LINKS.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className="hover:text-[var(--color-gold)] transition-colors whitespace-nowrap"
            >
              {item.label}
            </Link>
          ))}
        </nav>
      </div>
    </footer>
  );
}
