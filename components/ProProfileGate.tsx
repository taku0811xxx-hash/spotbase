"use client";

// pro(SpotBase)専用: Firebase Authにはログインしているが users/{uid} が無いアカウント
// (例: 「ここトレ！」で作ったアカウント、管理者がまだ登録していないアカウント)は、
// APIが403になり画面も空になってしまうため、案内とログアウトボタンを全画面で表示する。
// photo / walk モードでは何もしない。利用規約・サポートは未ログインでも見られるページなので除外する。
import { usePathname } from "next/navigation";
import { useAuth } from "@/components/AuthProvider";
import { logout } from "@/lib/auth";
import { APP_MODE } from "@/lib/config";

const PUBLIC_PATHS = ["/terms", "/support", "/join"];

export default function ProProfileGate() {
  const { user, profile, loading } = useAuth();
  const pathname = usePathname();

  if (APP_MODE !== "pro" || loading || !user || profile) return null;
  if (PUBLIC_PATHS.some((p) => pathname === p || pathname?.startsWith(`${p}/`))) return null;

  return (
    <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-gray-50 p-4">
      <div className="w-full max-w-sm rounded-lg border border-gray-200 bg-white p-6 text-center shadow">
        <h1 className="mb-2 text-lg font-bold">このアカウントでは利用できません</h1>
        <p className="mb-4 text-sm text-gray-600">
          このアカウントはSpotBaseの組織に登録されていません。管理者にアカウントの発行を依頼するか、
          登録済みのアカウントでログインし直してください。(通信状況によって一時的に取得できない場合は、
          再読み込みしてください)
        </p>
        <button
          onClick={() => logout()}
          className="w-full rounded-lg bg-blue-600 py-2.5 text-sm font-medium text-white hover:bg-blue-700"
        >
          ログアウト
        </button>
      </div>
    </div>
  );
}
