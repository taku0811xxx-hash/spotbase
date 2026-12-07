"use client";

// お問い合わせフォーム。検証はサーバー側が正。失敗しても入力は消さない。
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { HONEYPOT_FIELD, INQUIRY_MAX, INQUIRY_SUBJECTS } from "@/lib/inquiryModel";

const input = "w-full border border-ink bg-white px-3.5 py-3 text-base text-ink";

function Label({ text, children }: { text: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5 text-[15px] font-bold">
      <span>{text} <span className="text-accent-dark">必須</span></span>
      {children}
    </label>
  );
}

export default function ContactForm() {
  const shownAt = useRef(0);
  const sendingRef = useRef(false);
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    shownAt.current = Date.now();
  }, []);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (sendingRef.current) return; // 二重送信を防ぐ
    sendingRef.current = true;
    setSending(true);
    setError("");
    const form = new FormData(e.currentTarget);
    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...Object.fromEntries(form),
          agreed: form.get("agreed") === "on",
          elapsedMs: Date.now() - shownAt.current,
        }),
      });
      if (res.ok) setDone(true);
      else setError((await res.json().catch(() => null))?.error ?? "送信できませんでした");
    } catch {
      setError("通信に失敗しました。接続を確認して、もう一度お試しください");
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  }

  const box = "min-w-0 flex-[1_1_min(440px,100%)] border-2 border-ink bg-ground p-5 sm:p-7";
  if (done) {
    return (
      <div role="status" className={box}>
        <p className="text-lg font-bold">送信しました。</p>
        <p className="mt-2 text-ink-sub">お問い合わせありがとうございます。</p>
      </div>
    );
  }
  return (
    // method="post": スクリプトの読み込み前に押されても、入力内容をURLに載せない
    <form data-reveal method="post" onSubmit={submit} className={`${box} flex flex-col gap-4`}>
      <Label text="お名前"><input name="name" required maxLength={INQUIRY_MAX.name} autoComplete="name" className={input} /></Label>
      <Label text="会社名・組織名"><input name="company" required maxLength={INQUIRY_MAX.company} autoComplete="organization" className={input} /></Label>
      <Label text="メールアドレス"><input name="email" type="email" required maxLength={INQUIRY_MAX.email} autoComplete="email" className={input} /></Label>
      <Label text="ご用件">
        <select name="subject" required className={input}>
          {INQUIRY_SUBJECTS.map((s) => <option key={s}>{s}</option>)}
        </select>
      </Label>
      <Label text="内容"><textarea name="message" rows={5} required maxLength={INQUIRY_MAX.message} className={input} /></Label>
      <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <input name={HONEYPOT_FIELD} tabIndex={-1} autoComplete="off" />
      </div>
      <label className="flex items-start gap-2.5 text-sm text-ink-sub">
        <input type="checkbox" name="agreed" required className="mt-1 h-[18px] w-[18px]" />
        <span><Link href="/privacy" prefetch={false} target="_blank" className="underline">プライバシーポリシー</Link>に同意します</span>
      </label>
      {error && <p role="alert" className="border-2 border-accent-dark bg-paper px-3 py-2 font-bold text-accent-dark">{error}</p>}
      <button type="submit" disabled={sending} className="min-h-11 border-2 border-ink bg-ink px-6 py-3.5 text-[17px] font-bold text-paper disabled:opacity-50">
        {sending ? "送信中..." : "送信する"}
      </button>
    </form>
  );
}
