import { splitPhrases } from "@/lib/phrases";

// 日本語の文章を、句読点で区切った塊ごとに折り返す。ロゴやボタンの短い文言には使わない。
// 1つの塊が行より長いときは、塊の中で通常どおり折り返す(max-w-full)。
export default function J({ children }: { children: string }) {
  return (
    <>
      {splitPhrases(children).map((p, i) => (
        <span key={i} className="inline-block max-w-full align-top">{p}</span>
      ))}
    </>
  );
}
