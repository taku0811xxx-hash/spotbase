// アンケートの「リンクを共有」(外部依存なし)。設問の版には依存しない。
// 共有するのは固定の公開URLだけ。window.location は使わない(プレビューや旧ドメイン、クエリを混ぜない)。
export const SITE_URL = "https://spotbase.jp";
export const SURVEY_SHARE_URL = `${SITE_URL}/survey`;
export const SURVEY_SHARE_TITLE = "制作の現場についてのアンケート";
export const SURVEY_SHARE_TEXT =
  "放送・映像制作の現場向けアプリ「spotbase」の開発のため、現場の方にアンケートへのご協力をお願いしています。よろしければご協力ください。(所要時間は約5分です)";
export const SURVEY_LINE_URL = `https://line.me/R/msg/text/?${encodeURIComponent(`${SURVEY_SHARE_TEXT}\n${SURVEY_SHARE_URL}`)}`;

// クリップボードにコピーする。使えない・失敗したときは、textarea + execCommand に切り替える(iOS Safari など)
export async function copyText(
  text: string,
  clipboard: Pick<Clipboard, "writeText"> | undefined = globalThis.navigator?.clipboard,
  doc: Document = globalThis.document
): Promise<boolean> {
  try {
    if (clipboard) {
      await clipboard.writeText(text);
      return true;
    }
  } catch {
    // 下の方法を試す
  }
  const area = doc.createElement("textarea");
  area.value = text;
  area.readOnly = true; // キーボードを出さない
  area.style.cssText = "position:fixed;top:0;left:0;opacity:0;font-size:16px"; // 16px未満は iOS が拡大する
  doc.body.appendChild(area);
  try {
    area.select();
    area.setSelectionRange(0, text.length); // iOS は select() だけでは選択されない
    return doc.execCommand("copy");
  } catch {
    return false;
  } finally {
    area.remove();
  }
}
