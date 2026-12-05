// 場所の「基本情報」。クライアントから直接は書き換えられず、PATCH /api/pins/[pinId] が履歴を残して更新する。
// firestore.rules の pins の update にある一覧と合わせること。
export const PIN_TEXT_FIELDS = [
  "parentLocation", "name", "address", "parkingInfo", "shootingSpots",
  "ipTransmissionInfo", "fpuInfo", "hazards",
] as const;
export const PIN_PHOTO_FIELDS = [
  "photoPaths", "parkingPhotoPaths", "shootingPhotoPaths", "hazardPhotoPaths",
] as const;
export const MAX_PIN_TEXT = 5000;
