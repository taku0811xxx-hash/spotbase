// pro: 公開のランディングページ。photo のビルドでは app/lp と public/lp を退避する(scripts/build-photo.mjs)。
// アプリのデータは読まない。外部のスクリプト・解析タグ・外部画像は入れない。
import type { Metadata, Viewport } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { APP_MODE } from "@/lib/config";
import {
  contactHref, isContactFormEnabled, isLpVisible, LP_DESCRIPTION, LP_SITE_URL, LP_TERMS_URL, LP_TITLE, missingLpFields,
} from "@/lib/lpContent";
import Blank from "./Blank";
import ContactForm from "./ContactForm";
import J from "./Phrases";
import RedirectIfSignedIn from "./RedirectIfSignedIn";

export const metadata: Metadata = {
  metadataBase: new URL(LP_SITE_URL),
  title: { absolute: LP_TITLE },
  description: LP_DESCRIPTION,
  alternates: { canonical: "/lp" },
  robots: { index: true, follow: true },
  openGraph: {
    title: LP_TITLE, description: LP_DESCRIPTION, url: "/lp", type: "website", locale: "ja_JP",
    images: [{ url: "/lp/og.jpg", width: 1200, height: 630, alt: "spotbase の地図と現場情報パネル" }],
  },
  twitter: { card: "summary_large_image" },
};

// LPは拡大できるようにする(アプリ画面の設定は変えない)
export const viewport: Viewport = { width: "device-width", initialScale: 1, maximumScale: 5, userScalable: true };

const wrap = "mx-auto w-full max-w-[1200px] px-5 sm:px-8";
const h2 = "font-display font-extrabold leading-snug text-[26px] sm:text-4xl";
const eyebrow = "text-sm font-bold tracking-[.08em] text-accent-dark";
const btn = "inline-block border-2 border-ink px-7 py-4 text-[17px] font-bold";
const band = "border-y-2 border-ink bg-paper";

const NAV = [["#features", "機能"], ["#flow", "使い方"], ["#trust", "安全性"], ["#faq", "よくある質問"], ["#contact", "お問い合わせ"]];

const PROBLEMS = [
  ["毎回ゼロから下調べ", "過去に誰かが行った場所でも、駐車場や電源の確認から、また電話とネット検索で始める。"],
  ["前の人の対応が分からない", "誰がどう対応し、何が危なかったか。記録は個人のメモやチャットに埋もれ、次の人に届かない。"],
  ["担当者や条件が変わる", "前回の窓口が異動していたり、ルールが変わっていたりする。情報の古さが、現場で初めて分かる。"],
];

const STEPS = [
  ["訪問を記録する", "どの番組・作品で対応したかを選び、種別(報道・中継・ロケ・ドラマ・映画・CM)に合わせた項目に入力。前回の記録をコピーして、変わった点だけ直せます。"],
  ["時系列で残る", "同じ場所の記録が、訪問ごとに並びます。ディレクターとカメラマンなど、別々に書いた記録も、同じ場所にまとまります。"],
  ["現場情報にまとまる", "複数の記録から、AIが重要点を案として要約。人が確認して確定した情報だけが「現場情報」になり、確認日も残ります。"],
];

const FEATURES = [
  { title: "地図で現場の場所を探す", body: "地図で場所を探し、記録の有無は一覧と詳細で分かります。縮尺に合わせてピンがまとまり、拡大すると増えていきます。",
    image: { src: "/lp/map.webp", w: 1560, h: 975, split: false, alt: "地図画面。近いピンは件数の丸にまとまり、上部に検索欄がある" } },
  { title: "開いた瞬間に、注意事項まで見える", body: "駐車場・電源・通信・許可・注意事項・ヒヤリハット・周辺ロジの7項目。最終確認から1年たつと「要再確認」の印が付きます。",
    image: { src: "/lp/site-info.webp", w: 1560, h: 1480, split: true, alt: "現場情報の7項目。確定と要再確認の印が付いている" } },
  { title: "訪問ごとに記録。前回をコピーして、変わった点だけ直す", body: "番組・作品と種別を選ぶと、入力項目が切り替わります。連絡先は時系列で残り、窓口が変わっても追えます。",
    image: { src: "/lp/record.webp", w: 1560, h: 1200, split: true, alt: "中継の入力項目を表示した記録フォームと、訪問の時系列" } },
  { title: "AIが案を出し、人が確認して確定する", body: "複数の記録から、AIが重要点を案として要約。確定するまで現場情報は変わらず、変更の履歴も残ります。",
    image: { src: "/lp/ai-proposal.webp", w: 1560, h: 1200, split: true, alt: "AI案(未確認)と「確認して確定」ボタン" } },
];

const EXTRAS = [
  ["写真・図面", "記録に添付できます。スマホからその場で入力できます。"],
  ["見取り図", "地図から自動で生成します。行く前の確認に使えます。"],
  ["入力途中でも安心", "入力した内容(写真・図面を除く)は、端末に残ります。"],
  ["「秘匿」の記録", "本人と管理者だけが見られる記録にできます。"],
];

const TRUST = [
  ["共有は“会社”の中だけ", "別の会社のデータは、見えません。共有するのは、同じ会社のメンバーです。"],
  ["「秘匿」の記録", "記録した本人と管理者だけが見られます。他の人には記録がないものとして扱われ、場所には「秘匿データあり」の印だけが付きます。AI要約にも使いません。"],
  ["AIへ送る内容を絞る", "現場情報のAI要約には、座標や写真を送りません。電話番号とメールは、伏せ字にしてから送ります。"],
  ["AIは「案」を出すだけ", "人が確認して確定するまで、現場情報は書き換わりません。履歴も残ります。"],
];

const CTA = "導入のご相談・お問い合わせ";

function ContactButton({ href, className }: { href: string; className: string }) {
  return <a href={href} className={className} rel={href.startsWith("https://") ? "noopener noreferrer" : undefined}>{CTA}</a>;
}

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <div className="border-2 border-ink bg-paper">
      <div aria-hidden="true" className="flex h-[26px] items-center gap-1.5 border-b border-ink bg-wash px-2.5">
        <span className="h-[9px] w-[9px] rounded-full bg-chip-line" />
        <span className="h-[9px] w-[9px] rounded-full bg-rule" />
        <span className="h-[9px] w-[9px] rounded-full bg-rule" />
      </div>
      {children}
    </div>
  );
}

export default function LandingPage() {
  if (APP_MODE !== "pro" || !isLpVisible()) notFound();

  const form = isContactFormEnabled();
  const href = contactHref();

  const faq: [string, React.ReactNode][] = [
    ["料金は?", href ? "料金は、導入のご相談の際にご案内します。" : "料金は、現在検討中です。"],
    ["他の会社に、記録を見られませんか?", "見られません。共有は、同じ会社のメンバー内だけです。さらに「秘匿」にした記録は、本人と管理者以外に見えません。"],
    ["AI要約は、勝手に情報を書き換えますか?", "いいえ。AIは案を出すだけで、人が確認して確定するまで、現場情報は変わりません。"],
    ["スマホでも使えますか?", "はい。ブラウザで動き、PCとスマホの両方に対応しています。"],
  ];
  const missing = missingLpFields();

  return (
    <div className="w-full bg-ground text-base leading-[1.8] text-ink">
      <RedirectIfSignedIn />
      {missing.length > 0 && (
        <p role="alert" className="bg-yellow-300 px-5 py-2 text-center text-sm font-bold">
          未入力の項目が{missing.length}件あります(lib/lpContent.ts)。入力するまで、公開できません。
        </p>
      )}

      <header className={`${wrap} flex flex-wrap items-center justify-between gap-x-7 gap-y-3 py-5`}>
        <div className="font-display text-[26px] font-extrabold tracking-wide">spotbase</div>
        <nav className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[15px] font-medium">
          {NAV.filter(([id]) => form || id !== "#contact").map(([href, label]) => <a key={href} href={href}>{label}</a>)}
          <Link href="/login" prefetch={false}>ログイン</Link>
          {href && <ContactButton href={href} className="bg-ink px-5 py-2.5 font-bold text-paper" />}
        </nav>
      </header>

      <main>
        <section className={`${wrap} flex flex-wrap items-center gap-12 pt-8 pb-20 sm:pt-12 sm:pb-24`}>
          <div className="min-w-0 flex-[1_1_min(420px,100%)]">
            <p className="mb-6 inline-block border border-ink bg-wash px-3.5 py-1 text-sm font-bold">放送・映像制作の現場情報アプリ</p>
            <h1 className="mb-6 font-display text-[36px] font-extrabold leading-[1.3] sm:text-[56px]"><J>ノウハウを、</J><br /><J>組織の資産にする。</J></h1>
            <p className="mb-8 text-lg text-ink-sub"><J>ロケ・中継・ドラマ・CM・映画。現場で得た知見を、個人のメモで終わらせず、次に行く人へ。駐車場、電源、通信、注意事項まで、行く前に分かります。</J></p>
            <div className="flex flex-wrap items-center gap-4">
              {href && <ContactButton href={href} className={`${btn} bg-accent text-paper`} />}
              <a href="#features" className={`${btn} bg-paper`}>機能を見る</a>
            </div>
          </div>
          <div className="relative min-w-0 flex-[1_1_min(480px,100%)] pb-9">
            <Frame>
              {/* 狭い画面では、左側(現場情報パネル)を大きく見せる */}
              <div className="relative aspect-[4/5] sm:aspect-[16/10]">
                <Image src="/lp/hero-pc.webp" alt="地図と、注意事項が開いた現場情報パネル" fill loading="eager" fetchPriority="high"
                  sizes="(max-width: 640px) 200vw, (max-width: 1100px) 100vw, 620px" className="object-cover object-left-top" />
              </div>
            </Frame>
            <div className="absolute right-4 bottom-0 w-[24%] min-w-[110px] overflow-hidden rounded-2xl border-2 border-ink bg-paper">
              <Image src="/lp/hero-sp.webp" alt="スマホで開いた記録フォーム" width={600} height={1298} loading="eager"
                sizes="160px" className="h-auto w-full" />
            </div>
          </div>
        </section>

        <section className={band}>
          <div className={`${wrap} py-[72px]`}>
            <p className={eyebrow}>PROBLEM</p>
            <h2 className={`${h2} mt-2 mb-10`}><J>現場の知見が、人の頭と個人のメモに散らばっている。</J></h2>
            <div className="flex flex-wrap gap-6">
              {PROBLEMS.map(([title, body], i) => (
                <div key={title} className="flex-[1_1_min(280px,100%)] border border-ink bg-ground p-6">
                  <p className="font-display text-[28px] font-extrabold text-accent-dark">0{i + 1}</p>
                  <h3 className="my-2 text-[19px] font-bold"><J>{title}</J></h3>
                  <p className="text-[15px] text-ink-sub"><J>{body}</J></p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="flow" className={`${wrap} py-20`}>
          <p className={eyebrow}>HOW IT WORKS</p>
          <h2 className={`${h2} mt-2 mb-10`}><J>行った人が書く。次に行く人が、読む。</J></h2>
          <ol className="flex flex-wrap gap-6">
            {STEPS.map(([title, body], i) => (
              <li key={title} className="flex-[1_1_min(300px,100%)] border-t-4 border-ink pt-4">
                <p className="font-bold text-accent-dark">STEP {i + 1}</p>
                <h3 className="mt-1 mb-2 font-display text-2xl font-extrabold"><J>{title}</J></h3>
                <p className="text-ink-sub"><J>{body}</J></p>
              </li>
            ))}
          </ol>
        </section>

        <section id="features" className={band}>
          <div className={`${wrap} pt-20 pb-6`}>
            <p className={eyebrow}>FEATURES</p>
            <h2 className={`${h2} mt-2 mb-14`}><J>アプリの画面で、できることを見る。</J></h2>
            {FEATURES.map((f, i) => (
              <div key={f.title} className={`mb-[72px] flex flex-wrap items-center gap-10 ${i % 2 ? "flex-row-reverse" : ""}`}>
                <div className="min-w-0 flex-[1_1_min(520px,100%)]">
                  <Frame>
                    {f.image.split ? (
                      // 2列の画面は、狭い画面では左の列だけを大きく見せる(文字を読めるように)
                      <div className="relative aspect-[2/3] sm:aspect-auto">
                        <Image src={f.image.src} alt={f.image.alt} width={f.image.w} height={f.image.h}
                          sizes="(max-width: 640px) 200vw, (max-width: 1000px) 100vw, 690px"
                          className="h-full w-full object-cover object-left-top sm:h-auto" />
                      </div>
                    ) : (
                      <Image src={f.image.src} alt={f.image.alt} width={f.image.w} height={f.image.h}
                        sizes="(max-width: 1000px) 100vw, 690px" className="h-auto w-full" />
                    )}
                  </Frame>
                </div>
                <div className="min-w-0 flex-[1_1_min(360px,100%)]">
                  <p className={eyebrow}>FEATURE 0{i + 1}</p>
                  <h3 className="mt-1.5 mb-3 font-display text-2xl font-extrabold leading-snug sm:text-[30px]"><J>{f.title}</J></h3>
                  <p className="text-ink-sub"><J>{f.body}</J></p>
                </div>
              </div>
            ))}
            <div className="mb-14 flex flex-wrap gap-5">
              {EXTRAS.map(([title, body]) => (
                <div key={title} className="flex-[1_1_min(240px,100%)] border border-ink p-5">
                  <h3 className="mb-1.5 text-lg font-bold"><J>{title}</J></h3>
                  <p className="text-[15px] text-ink-sub"><J>{body}</J></p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="trust" className={`${wrap} py-20`}>
          <p className={eyebrow}>SECURITY</p>
          <h2 className={`${h2} mt-2 mb-4`}><J>社外に出したくない情報は、出さない設計。</J></h2>
          <p className="mb-10 max-w-[720px] text-ink-sub"><J>作品名や現場の情報は、扱いに気を使うものです。共有の範囲を、最初から絞っています。</J></p>
          <div className="flex flex-wrap gap-6">
            {TRUST.map(([title, body]) => (
              <div key={title} className="flex-[1_1_min(260px,100%)] border border-ink bg-wash p-6">
                <h3 className="mb-2 text-lg font-bold"><J>{title}</J></h3>
                <p className="text-[15px] text-ink-sub"><J>{body}</J></p>
              </div>
            ))}
          </div>
        </section>

        <section className="bg-ink text-paper">
          <div className={`${wrap} flex flex-wrap items-center gap-8 py-16`}>
            <div className="flex-[1_1_min(420px,100%)]">
              <h2 className="mb-3 font-display text-[28px] font-extrabold leading-snug sm:text-[32px]"><J>制作会社の、現場のために。</J></h2>
              <p className="text-ground"><J>ディレクターも、カメラマンも。同じ場所の記録を、同時に書き、同じ画面で読めます。</J></p>
            </div>
            <ul className="flex flex-[1_1_min(380px,100%)] flex-wrap gap-2.5">
              {["報道", "中継", "ロケ", "ドラマ", "映画", "CM"].map((k) => (
                <li key={k} className="border border-paper px-4 py-1.5 font-bold">{k}</li>
              ))}
            </ul>
          </div>
        </section>

        <section id="faq" className="mx-auto max-w-[900px] px-5 py-20 sm:px-8">
          <p className={eyebrow}>FAQ</p>
          <h2 className={`${h2} mt-2 mb-8`}>よくある質問</h2>
          <div className="border-t-2 border-ink">
            {faq.map(([q, a]) => (
              <div key={q} className="border-b border-chip-line py-5">
                <h3 className="mb-1.5 text-lg font-bold"><J>{q}</J></h3>
                <p className="text-ink-sub">{typeof a === "string" ? <J>{a}</J> : a}</p>
              </div>
            ))}
          </div>
        </section>

        {href && (
        <section id="contact" className="border-t-2 border-ink bg-paper">
          <div className="mx-auto flex max-w-[1000px] flex-wrap gap-12 px-5 py-20 sm:px-8">
            <div className="min-w-0 flex-[1_1_min(320px,100%)]">
              <p className={eyebrow}>CONTACT</p>
              <h2 className="mt-2 mb-4 font-display text-[28px] font-extrabold leading-snug sm:text-[34px]">導入のご相談・デモのご依頼</h2>
              <p className="mb-6 text-ink-sub"><J>会社での使い方や、データの扱いについてのご質問も、お気軽にどうぞ。</J>{form && <Blank k="replyEstimate" />}</p>
              <ContactButton href={href} className={`${btn} bg-accent text-paper`} />
            </div>
            {form && <ContactForm />}
          </div>
        </section>
        )}
      </main>

      <footer className={`${wrap} ${href ? "" : "border-t border-chip-line"} flex flex-wrap justify-between gap-x-6 gap-y-3 py-8 text-sm text-ink-sub`}>
        <div>© spotbase　<Blank k="operatorName" /></div>
        {(form || LP_TERMS_URL) && (
          <div>
            {form && <><Blank k="contactAddress" /> ・ <Link href="/privacy" prefetch={false} className="underline">プライバシーポリシー</Link></>}
            {form && LP_TERMS_URL && " ・ "}
            {LP_TERMS_URL && <a href={LP_TERMS_URL} className="underline">利用規約</a>}
          </div>
        )}
      </footer>
    </div>
  );
}
