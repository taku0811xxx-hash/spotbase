// テストデータの印。投入(seed-records-test.mjs)と削除(delete-seed-data.mjs)で共有する。
export const SEED_ORG_IDS = ["seed-org-a", "seed-org-b"];
export const SEED_EMAIL_DOMAIN = "@seed.example.com";

// テスト用の組織の中身(seed-realistic.mjs が入れ直す前に削除する)
export const SEED_CONTENT_COLLECTIONS = [
  "pins", "pin_revisions", "visit_records", "record_revisions", "site_stats", "site_record_changes", "site_info",
  "site_info_revisions", "site_proposals", "productions", "site_annotations", "site_overview_cache",
  "merge_logs",
];
// delete-seed-data.mjs が削除するすべて
export const SEED_DELETE_COLLECTIONS = [
  ...SEED_CONTENT_COLLECTIONS, "ai_usage_logs", "org_settings", "dispatch_records", "field_records", "spot_reports",
  "activity_logs", "incidents", "field_notes", "user_locations", "location_histories", "invites", "users",
];

export const isSeedEmail = (email) => typeof email === "string" && email.toLowerCase().endsWith(SEED_EMAIL_DOMAIN);
export const isSeedOrg = (organizationId) => SEED_ORG_IDS.includes(organizationId);

// 削除対象は「テスト用の組織に属するデータ」だけ。ここトレ！(photo_*)は常に対象外。
export const isSeedDocument = (collectionName, data) =>
  !collectionName.startsWith("photo_") && isSeedOrg(data?.organizationId);

// テスト用の組織に、印の無いアカウントがあれば返す(あるときは何も削除しない)
export const unmarkedUsers = (users) => users.filter((u) => !isSeedEmail(u.email));
