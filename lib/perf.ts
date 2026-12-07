// サーバー専用の計測。環境変数 PERF_LOG=1 のときだけ、処理名・所要時間・読み取り件数を出す(中身は出さない)。
export async function timed<T>(label: string, work: Promise<T>, docs?: (result: T) => number): Promise<T> {
  if (process.env.PERF_LOG !== "1") return work;
  const start = performance.now();
  const result = await work;
  const count = docs ? ` docs=${docs(result)}` : "";
  console.log(`[perf] ${label} ms=${(performance.now() - start).toFixed(1)}${count}`);
  return result;
}
