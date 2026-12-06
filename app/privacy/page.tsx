// 要確認: 法的な文面は未確定。公開前に運営者が内容を確認すること(このコメントは画面に出ない)。
// 記載は実装(app/api/contact/route.ts)に合わせる。実装を変えたら、ここも直す。
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { APP_MODE } from "@/lib/config";
import { isContactFormEnabled, isLpVisible } from "@/lib/lpContent";
import Blank from "../lp/Blank";

export const metadata: Metadata = { title: "プライバシーポリシー(お問い合わせ)" };

const h2 = "mt-8 mb-2 font-display text-xl font-extrabold";

export default function PrivacyPage() {
  if (APP_MODE !== "pro" || !isLpVisible() || !isContactFormEnabled()) notFound();
  return (
    <main className="mx-auto w-full max-w-[760px] px-5 py-12 leading-[1.8] text-ink">
      <h1 className="font-display text-3xl font-extrabold">プライバシーポリシー</h1>
      <p className="mt-3">spotbase のお問い合わせフォームで取得する情報の扱いを説明します。運営者: <Blank k="operatorName" /></p>

      <h2 className={h2}>取得する情報</h2>
      <ul className="list-disc pl-6">
        <li>お名前</li><li>会社名・組織名</li><li>メールアドレス</li><li>ご用件</li><li>内容</li>
      </ul>
      <p className="mt-2">あわせて、送信日時と対応の状態(未対応・対応済)を記録します。</p>
      <p className="mt-2">
        迷惑メールや大量送信を防ぐため、送信元のIPアドレスとメールアドレスは、元の値に戻せない形(鍵付きハッシュ)に変換し、
        送信の回数と時刻とともに保存します。IPアドレスそのものは、このデータベースに保存しません。
        なお、配信に利用するサーバー事業者のアクセスログには、IPアドレスが残る場合があります。
      </p>

      <h2 className={h2}>利用目的</h2>
      <p>お問い合わせへの対応と、フォームの濫用防止のために利用します。</p>

      <h2 className={h2}>保存先</h2>
      <p>
        Google の Firebase(Cloud Firestore)に保存します。読み書きはサーバー側のみで行い、ブラウザから直接は読めません。
        内容を確認できるのは、運営者の管理者だけです。画面の配信とサーバー処理には Vercel を利用します。
      </p>

      <h2 className={h2}>保存期間</h2>
      <p><Blank k="retentionPeriod" /></p>

      <h2 className={h2}>第三者への提供</h2>
      <p>
        法令に基づく場合を除き、第三者に提供しません。上記のサーバー事業者(Google、Vercel)は、保存と処理のために利用します。
        お問い合わせの内容を、AIのサービスへ送ることはありません。
      </p>

      <h2 className={h2}>お問い合わせ先</h2>
      <p><Blank k="contactAddress" /></p>

      <p className="mt-10"><Link href="/lp" className="underline">spotbase のトップへ戻る</Link></p>
    </main>
  );
}
