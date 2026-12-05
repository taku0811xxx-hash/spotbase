"use client";

// pro: 記録フォームの連絡先(最大 MAX_CONTACTS 件)
import { CONTACT_LIMITS, MAX_CONTACTS, type Contact } from "@/lib/recordModel";

const EMPTY: Contact = { name: "", role: "", phone: "", email: "", memo: "" };
const FIELDS: { key: keyof Contact; label: string; type?: string }[] = [
  { key: "name", label: "氏名(任意)" },
  { key: "role", label: "所属・役割(施設管理、警備、許可窓口など)" },
  { key: "phone", label: "電話(数字とハイフン)", type: "tel" },
  { key: "email", label: "メール", type: "email" },
  { key: "memo", label: "メモ(平日10時〜 など)" },
];

export default function ContactFields({ value, onChange }: { value: Contact[]; onChange: (v: Contact[]) => void }) {
  return (
    <>
      {value.map((c, i) => (
        <fieldset key={i} className="sb-card space-y-2 p-2">
          <legend className="px-1 font-bold">連絡先{i + 1}</legend>
          {FIELDS.map((f) => (
            <input key={f.key} type={f.type ?? "text"} className="sb-input" aria-label={f.label} placeholder={f.label}
              maxLength={CONTACT_LIMITS[f.key]} value={c[f.key]}
              onChange={(e) => onChange(value.map((x, j) => (j === i ? { ...x, [f.key]: e.target.value } : x)))} />
          ))}
          <button type="button" className="sb-btn-quiet" onClick={() => onChange(value.filter((_, j) => j !== i))}>
            この連絡先を外す
          </button>
        </fieldset>
      ))}
      {value.length < MAX_CONTACTS && (
        <button type="button" className="sb-btn" onClick={() => onChange([...value, EMPTY])}>＋ 連絡先を追加</button>
      )}
    </>
  );
}
