"use client";

// ホーム。モード(ビルド時固定の NEXT_PUBLIC_APP_MODE)で中身を切り替えるだけの入口。
//  - photo(ここトレ！): components/home/PhotoHome.tsx
//  - それ以外(pro / walk): components/home/ProHome.tsx(従来の SpotBase のホーム)
import { APP_MODE } from "@/lib/config";
import PhotoHome from "@/components/home/PhotoHome";
import ProHome from "@/components/home/ProHome";

export default function Home() {
  return APP_MODE === "photo" ? <PhotoHome /> : <ProHome />;
}
