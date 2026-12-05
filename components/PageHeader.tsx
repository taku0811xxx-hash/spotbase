import Link from "next/link";
import Logo from "./Logo";

type Props = {
  title: string;
  backHref?: string;
  backLabel?: string;
  action?: React.ReactNode;
};

export default function PageHeader({
  title,
  backHref = "/",
  backLabel = "トップページに戻る",
  action,
}: Props) {
  return (
    <header className="sticky top-0 z-[1000] bg-paper text-ink border-b-[1.5px] border-ink">
      <div className="max-w-4xl mx-auto flex items-center justify-between gap-3 px-4 py-3">
        <div className="flex items-center gap-4 min-w-0">
          <Link href="/" className="flex-shrink-0">
            <Logo iconOnly />
          </Link>
          <span className="w-px h-5 bg-rule flex-shrink-0" />
          <Link
            href={backHref}
            className="sb-icon-btn sm:px-4 !text-[length:var(--sb-text-ui)]"
            aria-label={backLabel}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M15 18l-6-6 6-6" />
            </svg>
            <span className="hidden sm:inline">{backLabel}</span>
          </Link>
          <h1 className="font-display text-xl font-bold truncate">{title}</h1>
        </div>
        {action && <div className="flex-shrink-0">{action}</div>}
      </div>
    </header>
  );
}
