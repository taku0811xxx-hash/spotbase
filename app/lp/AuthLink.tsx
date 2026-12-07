"use client";

// ログイン済みなら「アプリを開く」。認証の読み込み中は「ログイン」のまま。
import Link from "next/link";
import { useAuth } from "@/components/AuthProvider";

export default function AuthLink() {
  const { user } = useAuth();
  return <Link href={user ? "/" : "/login"} prefetch={false}>{user ? "アプリを開く" : "ログイン"}</Link>;
}
