import Link from "next/link";
import { isContactFormEnabled, LP_BLANKS, LP_TERMS_URL } from "@/lib/lpContent";
import Blank from "./Blank";
import { wrap } from "./SiteHeader";

// LPとアンケートで共通のフッター。bordered: 直前に区切りがないとき(最後が行動を促す部分でないとき)に線を引く
// neutral(アンケート): 製品名を出さず、未入力のお問い合わせ先の表示も出さない
export default function SiteFooter({ bordered, neutral = false }: { bordered: boolean; neutral?: boolean }) {
  const form = isContactFormEnabled();
  const address = !neutral || !!LP_BLANKS.contactAddress;
  return (
    <footer className={`${wrap} ${bordered ? "border-t border-chip-line" : ""} flex flex-wrap justify-between gap-x-6 gap-y-3 py-8 text-sm text-ink-sub`}>
      <div>© {!neutral && "spotbase　"}<Blank k="operatorName" /></div>
      {(form || LP_TERMS_URL) && (
        <div>
          {form && <>{address && <><Blank k="contactAddress" /> ・ </>}<Link href="/privacy" prefetch={false} className="underline">プライバシーポリシー</Link></>}
          {form && LP_TERMS_URL && " ・ "}
          {LP_TERMS_URL && <a href={LP_TERMS_URL} className="underline">利用規約</a>}
        </div>
      )}
    </footer>
  );
}
