// お問い合わせフォームが無効の間は、一覧も出さない(CONTACT_FORM_ENABLED はビルド時と実行時の両方で見る)
import { notFound } from "next/navigation";
import { isContactFormEnabled } from "@/lib/lpContent";

export default function InquiriesLayout({ children }: { children: React.ReactNode }) {
  if (!isContactFormEnabled()) notFound();
  return children;
}
