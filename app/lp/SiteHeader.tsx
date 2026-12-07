import Link from "next/link";
import AuthLink from "./AuthLink";
import { contactHref, isLpPublished } from "@/lib/lpContent";
import { isContactFormEnabled } from "@/lib/lpContent";
import { isSurveyOn } from "@/lib/surveyEnabled";

const NAV = [["#features", "機能"], ["#flow", "使い方"], ["#trust", "安全性"], ["#faq", "よくある質問"], ["#contact", "お問い合わせ"]];
export const wrap = "mx-auto w-full max-w-[1200px] px-5 sm:px-8";
export const CTA = "導入のご相談・お問い合わせ";

// 相談ボタンのリンク先。LP以外のページでは "#…" を /lp#… に直し、LPが開けないときは出さない
export function ctaHref(onLp: boolean): string {
  const href = contactHref();
  if (!href.startsWith("#")) return href;
  return onLp ? href : isLpPublished() ? `/lp${href}` : "";
}

export function ContactButton({ href, className }: { href: string; className: string }) {
  return <a href={href} className={className} rel={href.startsWith("https://") ? "noopener noreferrer" : undefined}>{CTA}</a>;
}

// LPとアンケートで共通のヘッダー。ロゴから /lp に戻れる(LPが開けないときは /)
export default function SiteHeader({ onLp }: { onLp: boolean }) {
  const lp = isLpPublished();
  const base = onLp ? "" : "/lp";
  const form = isContactFormEnabled();
  const href = ctaHref(onLp);
  return (
    // 背景と下の線は画面の幅いっぱい、中身は最大幅の中。上の余白は globals.css の header の12px + pt-2 で、下と同じ20px
    <header className="border-b-2 border-ink bg-paper">
      <div className={`${wrap} flex flex-wrap items-center justify-between gap-x-7 gap-y-3 pt-2 pb-5`}>
        <Link href={lp ? "/lp" : "/"} prefetch={false} className="font-display text-[26px] font-extrabold tracking-wide">spotbase</Link>
        <nav className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[15px] font-medium">
          {(onLp || lp) && NAV.filter(([id]) => form || id !== "#contact").map(([id, label]) => <a key={id} href={`${base}${id}`}>{label}</a>)}
          {isSurveyOn() && <Link href="/survey" prefetch={false}>アンケート</Link>}
          <AuthLink />
          {href && <ContactButton href={href} className="bg-ink px-5 py-2.5 font-bold text-paper" />}
        </nav>
      </div>
    </header>
  );
}
