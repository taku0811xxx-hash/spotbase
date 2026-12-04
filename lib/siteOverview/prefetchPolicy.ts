// ピン保存時に見取り図を事前取得してよいかの判定(外部依存なし)。
// 機密の現場の座標を、利用者の操作なしに外部へ送らないため、
// 現場の登録・編集画面で手入力した場合だけ許可する。経路が未指定なら取得しない。
export type PinSaveRoute =
  | "manual-register" // /pin/new で利用者が位置を指定して登録
  | "manual-edit" // /pin/[pinId]/edit で編集
  | "dispatch-prefill" // 出動記録の内容を引き継いで /pin/new から登録
  | "dispatch-sync" // 出動記録からの自動生成・更新
  | "quick"; // 簡易登録(事案の現場をその場で作る)

// moved: 新規登録は true、編集は位置が変わったときだけ true
export function shouldPrefetch(route: PinSaveRoute | undefined, moved: boolean): boolean {
  return moved && (route === "manual-register" || route === "manual-edit");
}
