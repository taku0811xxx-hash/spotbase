import { doc, getDoc } from "firebase/firestore";
import { db } from "./firebase";

export type AccessLevel = "admin" | "member";
export type UserCategory = "記者" | "技術" | "カメラマン" | "ディレクター";

export const USER_CATEGORIES: UserCategory[] = ["記者", "技術", "カメラマン", "ディレクター"];

export type UserProfile = {
  uid: string;
  email: string;
  name: string;
  organizationId: string;
  organizationName: string;
  category: UserCategory;
  accessLevel: AccessLevel;
  phone?: string; // 連絡先電話番号(任意。未設定の場合はUI側でフォールバック表示)
};

const COLLECTION = "users";

export async function getUserProfile(uid: string): Promise<UserProfile | null> {
  const snap = await getDoc(doc(db, COLLECTION, uid));
  if (!snap.exists()) return null;
  // 組織に属さない(organizationIdが欠落・空)アカウントは「プロフィールなし」として扱い、
  // 組織IDを前提とする画面・購読が空の組織IDで動かないようにする。
  const orgId = snap.data().organizationId;
  if (typeof orgId !== "string" || orgId.trim() === "") return null;
  return { uid: snap.id, ...(snap.data() as Omit<UserProfile, "uid">) };
}
