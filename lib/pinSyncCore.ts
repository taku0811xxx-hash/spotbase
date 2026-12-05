// 出動記録 → 現場への反映の手順(外部依存なし。単体テストのため分離)。
//
// AIの要約は、現場の手入力欄(parkingInfo / shootingSpots / ipTransmissionInfo / fpuInfo / hazards)には
// 書かない。保存先は pins の aiProposal.content.pinSummary だけ。
// 既存の現場を更新する手段は、このモジュールには意図的に渡さない。

export type PinSummary = {
  parkingInfo: string;
  shootingSpots: string;
  ipTransmissionInfo: string;
  fpuInfo: string;
  hazards: string;
};

export const EMPTY_PIN_FIELDS: PinSummary = {
  parkingInfo: "",
  shootingSpots: "",
  ipTransmissionInfo: "",
  fpuInfo: "",
  hazards: "",
};

export type PinSyncDeps = {
  findNearbyPinId: () => Promise<string | undefined>;
  // pinId を渡すと、API側が aiProposal.content.pinSummary に保存する
  summarize: (pinId?: string) => Promise<PinSummary | null>;
  createPin: (fields: PinSummary) => Promise<string>;
  saveSuggestion: (pinId: string, summary: PinSummary) => Promise<void>;
};

export async function runPinSync(deps: PinSyncDeps): Promise<void> {
  const existingId = await deps.findNearbyPinId();
  if (existingId) {
    await deps.summarize(existingId);
    return;
  }
  // 要約に失敗したときは、従来どおり現場を作らない
  const summary = await deps.summarize();
  if (!summary) return;
  const pinId = await deps.createPin({ ...EMPTY_PIN_FIELDS });
  await deps.saveSuggestion(pinId, summary);
}
