// テストデータの印。投入(seed-records-test.mjs)と削除(delete-seed-data.mjs)で共有する。
export const SEED_ORG_IDS = ["seed-org-a", "seed-org-b"];
export const SEED_EMAIL_DOMAIN = "@seed.example.com";

export const isSeedEmail = (email) => typeof email === "string" && email.toLowerCase().endsWith(SEED_EMAIL_DOMAIN);
export const isSeedOrg = (organizationId) => SEED_ORG_IDS.includes(organizationId);

// 削除対象は「テスト用の組織に属するデータ」だけ。ここトレ！(photo_*)は常に対象外。
export const isSeedDocument = (collectionName, data) =>
  !collectionName.startsWith("photo_") && isSeedOrg(data?.organizationId);

// テスト用の組織に、印の無いアカウントがあれば返す(あるときは何も削除しない)
export const unmarkedUsers = (users) => users.filter((u) => !isSeedEmail(u.email));
