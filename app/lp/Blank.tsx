import { LP_BLANK_LABELS, LP_BLANKS } from "@/lib/lpContent";

// 未入力の項目は目立つ形で出す(開発サーバーでだけ目に入る)
export default function Blank({ k }: { k: keyof typeof LP_BLANKS }) {
  return LP_BLANKS[k] || <mark className="bg-yellow-300 px-1 font-bold text-ink">[未入力: {LP_BLANK_LABELS[k]}]</mark>;
}
