// 「ここトレ！」スポット詳細: 撮影のルール。未入力なら何も出さない。
// 「要許可・有料」(と「撮影禁止」)は目立つ色で、「撮影OK」は小さく出す。
import { TriangleAlert } from "lucide-react";
import { sanitizeShootingRule, SHOOTING_RULE_OPTIONS } from "@/lib/photoRule";
import type { PhotoSpot } from "@/lib/types/photoSpot";

export default function PhotoShootingRule({ spot }: { spot: PhotoSpot }) {
  const { shootingRule, ruleNote } = sanitizeShootingRule(spot.shootingRule, spot.ruleNote);
  if (!shootingRule) return null;
  const label = SHOOTING_RULE_OPTIONS.find((o) => o.value === shootingRule)!.label;

  if (shootingRule === "ok") {
    return (
      <p className="text-xs text-photo-muted flex-shrink-0" aria-label="撮影のルール">
        撮影のルール: {label}
        {ruleNote && ` ・ ${ruleNote}`}
      </p>
    );
  }
  return (
    <section className="rounded-photo-card border border-photo-accent bg-photo-accent/10 p-3 flex-shrink-0" aria-label="撮影のルール">
      <span className="inline-flex items-center gap-1.5 text-sm font-bold px-2.5 py-1 rounded-photo-pill bg-photo-accent-solid text-photo-on-amber">
        <TriangleAlert size={14} aria-hidden /> {label}
      </span>
      {ruleNote && <p className="mt-2 text-sm text-photo-body break-words">{ruleNote}</p>}
    </section>
  );
}
