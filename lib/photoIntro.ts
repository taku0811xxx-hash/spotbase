// 「ここトレ！」初回の紹介画面の選択を、端末に保存する(photoモード専用)。
//   null      … まだ選んでいない(紹介画面を出す)
//   "location" … 「近くのスポットを見る」(地図で現在地を使う)
//   "later"    … 「あとで」(許可を求めない。地図の「現在地を使う」ボタンで後から使える)
import { readJson, writeJson } from "./photoStorage";

const KEY = "kokotore_intro_v1";
export type PhotoIntroChoice = "location" | "later";

export async function readPhotoIntro(): Promise<PhotoIntroChoice | null> {
  const v = await readJson<string | null>(KEY, null);
  return v === "location" || v === "later" ? v : null;
}

export async function writePhotoIntro(choice: PhotoIntroChoice): Promise<void> {
  await writeJson(KEY, choice);
}
