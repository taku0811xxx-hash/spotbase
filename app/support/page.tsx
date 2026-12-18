"use client";

// 「ここトレ！」サポート・お問い合わせページ(App Store提出用の公開ページ)。
import { useState } from "react";
import Link from "next/link";
import { SUPPORT_CATEGORIES, sendSupportInquiry, type SupportCategory } from "@/lib/support";

export default function SupportPage() {
  const [category, setCategory] = useState<SupportCategory>(SUPPORT_CATEGORIES[0]);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSending(true);
    setError("");
    try {
      await sendSupportInquiry({ category, name, email, message });
      setDone(true);
    } catch (err) {
      console.error("ここトレ！: お問い合わせの送信に失敗しました", err);
      setError("送信に失敗しました。時間をおいて再度お試しください。");
    } finally {
      setSending(false);
    }
  }

  const inputClass =
    "photo-input";

  return (
    <div className="min-h-screen bg-photo-surface-sub">
      <div className="max-w-xl mx-auto px-4 py-8 space-y-6">
        <h1 className="text-xl font-bold text-photo-ink">ここトレ！ サポート・お問い合わせ</h1>
        <p className="text-sm text-photo-body leading-relaxed">
          このページは「ここトレ！」に関するお問い合わせやご意見・ご要望を受け付けるサポートページです。
          使い方のご質問、不具合のご報告、機能のご要望などを下記のフォームからお送りください。
          内容を確認のうえ、必要に応じてご記入いただいたメールアドレスへご連絡します。
        </p>
        <p className="text-xs text-photo-muted">
          不適切な投稿やユーザーの通報は、アプリ内の各投稿の「…」メニューから行えます。
        </p>

        {done ? (
          <div className="bg-photo-surface border border-photo-line rounded-photo-card p-6 text-center space-y-3">
            <p className="text-sm text-photo-heading">お問い合わせありがとうございます。送信しました。</p>
            <Link href="/" className="inline-block text-sm text-photo-accent hover:underline">
              ホームへ戻る
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="bg-photo-surface border border-photo-line rounded-photo-card p-5 space-y-4">
            <div>
              <label className="photo-label">お問い合わせ種別</label>
              <div className="flex flex-wrap gap-2">
                {SUPPORT_CATEGORIES.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setCategory(c)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-photo-pill border ${
                      category === c ? "bg-photo-accent-solid text-photo-on-accent border-photo-accent-solid" : "border-photo-line text-photo-body-sub"
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="photo-label">お名前(任意)</label>
              <input value={name} onChange={(e) => setName(e.target.value)} maxLength={100} className={inputClass} />
            </div>
            <div>
              <label className="photo-label">メールアドレス</label>
              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                maxLength={200}
                className={inputClass}
              />
            </div>
            <div>
              <label className="photo-label">お問い合わせ内容</label>
              <textarea
                required
                rows={6}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                maxLength={2000}
                className={inputClass}
              />
            </div>
            {error && <p className="text-sm text-photo-danger">{error}</p>}
            <button
              type="submit"
              disabled={sending || !message.trim() || !email.trim()}
              className="w-full rounded-photo-control py-2.5 font-medium text-photo-on-accent photo-gradient-accent shadow-photo-card disabled:opacity-50"
            >
              {sending ? "送信中..." : "送信する"}
            </button>
          </form>
        )}

        <div className="text-center text-xs text-photo-muted space-x-4">
          <Link href="/terms" className="underline">利用規約</Link>
          <Link href="/" className="underline">ホーム</Link>
        </div>
      </div>
    </div>
  );
}
