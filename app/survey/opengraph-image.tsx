// /survey の OGP 画像(1200x630)。ビルド時に1回だけ生成する。
import { ImageResponse } from "next/og";
import { SURVEY_TITLE } from "@/lib/surveyContent";

export const alt = `spotbase ${SURVEY_TITLE}`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// 日本語フォントは同梱せず、使う文字だけを Google Fonts から取得する(next/font と同じくビルド時の通信)。
// 取れないときは、文字化けした画像を出さずにビルドを失敗させる。
async function font(text: string): Promise<ArrayBuffer> {
  const css = await (await fetch(`https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@800&text=${encodeURIComponent(text)}`)).text();
  const url = css.match(/src: url\(([^)]+)\) format\('(?:truetype|opentype)'\)/)?.[1];
  if (!url) throw new Error("OGP画像のフォントを取得できません");
  const res = await fetch(url);
  if (!res.ok) throw new Error("OGP画像のフォントを取得できません");
  return res.arrayBuffer();
}

export default async function Image() {
  const data = await font(`spotbase${SURVEY_TITLE}`);
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", padding: 36, background: "#e7e2d8", color: "#1c1b19", fontFamily: "NotoSansJP" }}>
        <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", border: "4px solid #1c1b19", background: "#faf7f2" }}>
          <div style={{ fontSize: 120, letterSpacing: 4 }}>spotbase</div>
          <div style={{ width: 160, height: 10, margin: "28px 0 40px", background: "#c2410c" }} />
          <div style={{ fontSize: 58 }}>{SURVEY_TITLE}</div>
        </div>
      </div>
    ),
    { ...size, fonts: [{ name: "NotoSansJP", data, weight: 800, style: "normal" }] }
  );
}
