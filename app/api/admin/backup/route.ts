import { NextRequest, NextResponse } from "next/server";
import { verifyRequest } from "@/lib/auth/verifyRequest";
import { getAdminDb } from "@/lib/firebaseAdmin";

// 自組織(呼び出した管理者の organizationId)のデータのみをバックアップする。
// organizationId フィールドを持つコレクションだけを where("organizationId", "==", 自組織) で
// 絞り込んで取得する。それ以外のコレクション(下記)は他組織・一般ユーザーのデータを
// 含みうるため、バックアップには含めない(含める場合は組織の紐付け方を決めてから追加すること)。
const ORG_SCOPED_COLLECTIONS = [
  "users",
  "pins",
  "dispatch_records",
  "incidents",
  "user_locations",
  "location_histories",
  "site_annotations",
  "org_settings",
  "pin_revisions",
  "productions",
  "visit_records",
  "record_revisions",
  "site_stats",
  "site_info",
  "site_info_revisions",
  "site_proposals",
  "ai_usage_logs",
  "member_changes",
  "record_reactions",
];
// member_removals は含めない: 削除の処理中だけの進行の印で、処理が終わると消える
// invitations は含めない: 7日で切れる招待中の状態で、復元すると古い招待が使えるようになるため
// (参加したメンバーは users に含まれる)。旧方式の invites も同様。
// merge_logs は含めない: 統合の取り消しに使う30日間の控えで、復元先のデータがあってこそ意味を持つため。
// survey_responses も同じ理由で含めない(運営者あてのアンケート回答。組織のデータではない)。
// survey_deletions も含めない(運営者がアンケート回答を削除した記録)。
// contact_inquiries / contact_rate_limits は含めない: 組織のデータではなく運営者あての問い合わせで、
// 各社の管理者がダウンロードするバックアップに入れてはいけないため。
// 廃止した field_notes / field_records / activity_logs / spot_reports は含めない(削除予定のダミーデータ)。
// site_record_changes は含めない: 画面の再取得の判定に使う時刻だけで、復元する価値がないため。
// site_overview_cache は含めない: OpenStreetMap から取り直せる派生データ(期限付きキャッシュ)で、
// 復元する価値がなく、バックアップを大きくするだけのため。

export async function GET(request: NextRequest) {
  // 管理者のみ(IDトークン検証+users.accessLevel === "admin")
  const auth = await verifyRequest(request, { admin: true, rateLimit: { key: "backup", limit: 3 } });
  if (!auth.ok) return auth.response;

  try {
    const db = getAdminDb();
    const orgId = auth.profile.organizationId;
    const existing = new Set((await db.listCollections()).map((c) => c.id));

    const backup = {
      timestamp: new Date().toISOString(),
      organizationId: orgId,
      collections: {} as Record<string, Record<string, unknown>[]>,
      // 組織IDを持たない/紐付けできないため含めなかったコレクション
      excludedCollections: [...existing].filter((id) => !ORG_SCOPED_COLLECTIONS.includes(id)),
    };

    for (const name of ORG_SCOPED_COLLECTIONS) {
      if (!existing.has(name)) continue;
      const snap = await db.collection(name).where("organizationId", "==", orgId).get();
      backup.collections[name] = snap.docs.map((d) => ({
        id: d.id,
        ...(serializeData(d.data()) as Record<string, unknown>),
      }));
    }

    const json = JSON.stringify(backup, null, 2);
    return new NextResponse(json, {
      headers: {
        "Content-Type": "application/json",
        "Content-Disposition": `attachment; filename="firestore-backup-${new Date().getTime()}.json"`,
      },
    });
  } catch (error) {
    console.error("Backup failed:", error);
    return NextResponse.json({ error: "バックアップに失敗しました" }, { status: 500 });
  }
}

function serializeData(data: unknown): unknown {
  if (data === null || data === undefined) {
    return data;
  }

  // Firestoreのタイムスタンプを処理
  if (
    data &&
    typeof data === "object" &&
    "_seconds" in data &&
    "_nanoseconds" in data
  ) {
    const seconds = (data as { _seconds?: number })._seconds || 0;
    const nanoseconds = (data as { _nanoseconds?: number })._nanoseconds || 0;
    return new Date(seconds * 1000 + nanoseconds / 1000000).toISOString();
  }

  if (Array.isArray(data)) {
    return data.map((item) => serializeData(item));
  }

  if (typeof data === "object") {
    const serialized: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(data as Record<string, unknown>)) {
      serialized[key] = serializeData(value);
    }
    return serialized;
  }

  return data;
}
