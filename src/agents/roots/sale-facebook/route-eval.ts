// route-eval.ts — ĐO bộ định tuyến sale-facebook trên Jev thật với bộ câu có nhãn (route-cases.ts).
// Đổi mô tả nhánh, đổi ngưỡng, đổi bản model Jev → chạy lại script này TRƯỚC khi tin.
//
// Chạy:
//   bun run src/agents/roots/sale-facebook/route-eval.ts
//   JEV_MODEL=jev-1.14.0 bun run src/agents/roots/sale-facebook/route-eval.ts
//   bun run src/agents/roots/sale-facebook/route-eval.ts --reverse   # đảo thứ tự sub, soi thiên vị vị trí
//
// In: độ chính xác ở ngưỡng đang khai + quét ngưỡng, recall từng nhánh, ma trận nhầm lẫn, danh
// sách ca sai kèm xác suất. Script dev, không nằm trên đường chạy của app. Gửi câu MẪU (không
// phải tin khách thật) sang TypeSafe.

import { CONFIG } from "../../../config.ts";
import { JevJudge } from "../../../judge/index.ts";
import type { ChoiceAnswer } from "../../../judge/types.ts";
import type { HistoryEntry } from "../../../types/index.ts";
import { buildRouteQuestions, buildRouteState, decideRoute } from "../../runtime/judge-router.ts";
import type { SubRoutingSpec } from "../../types.ts";
import { saleFacebookProfile } from "./index.ts";
import { ROUTE_CASES, type RouteCase, type RouteLabel } from "./route-cases.ts";

const EVAL_TIMEOUT_MS = 15_000;
/** Gửi song song từng nhóm — đủ nhanh, không đập vào rate limit. */
const CONCURRENCY = 6;
const SWEEP_THRESHOLDS: readonly number[] = [0.4, 0.5, 0.6, 0.7, 0.8];
const LABELS: readonly RouteLabel[] = ["khai-thac", "chao-hoi", "ngoai-pham-vi", "khieu-nai", "tu-van-san-pham", "hop-tac"];

const apiKey = CONFIG.jev.apiKey;
const spec = saleFacebookProfile.subRouting;
const subs = saleFacebookProfile.subAgents ?? [];
if (apiKey === undefined || spec === undefined || subs.length === 0) {
  console.error("thiếu JEV_API_KEY, hoặc sale-facebook chưa khai subRouting/subAgents.");
  process.exit(2);
}
const orderedSubs = Bun.argv.includes("--reverse") ? [...subs].reverse() : subs;

const judge = new JevJudge({ apiKey, model: CONFIG.jev.model, timeoutMs: EVAL_TIMEOUT_MS });
const questions = buildRouteQuestions(spec, orderedSubs);

function toHistory(routeCase: RouteCase): HistoryEntry[] {
  return routeCase.turns.map((turn, index) => ({
    conversationId: routeCase.id,
    msgId: `${routeCase.id}-${index}`,
    senderId: turn.role === "agent" ? "agent" : "khach",
    text: turn.text,
    imageUrl: turn.image ? "https://example.invalid/anh.jpg" : undefined,
    isGroup: false,
    role: turn.role,
    ts: index,
  }));
}

interface Scored {
  readonly routeCase: RouteCase;
  readonly answer: ChoiceAnswer<string>;
}

async function score(routeCase: RouteCase): Promise<Scored> {
  const answers = await judge.ask({ state: buildRouteState(toHistory(routeCase)), questions });
  return { routeCase, answer: answers.route };
}

async function scoreAll(): Promise<Scored[]> {
  const out: Scored[] = [];
  for (let i = 0; i < ROUTE_CASES.length; i += CONCURRENCY) {
    out.push(...(await Promise.all(ROUTE_CASES.slice(i, i + CONCURRENCY).map(score))));
  }
  return out;
}

function routeAt(scored: Scored, threshold: number): string {
  const atThreshold: SubRoutingSpec = { ...spec!, minProbability: threshold };
  return decideRoute(scored.answer, atThreshold).route;
}

function accuracy(results: readonly Scored[], threshold: number): number {
  return results.filter((s) => routeAt(s, threshold) === s.routeCase.expect).length / results.length;
}

const pct = (x: number): string => `${(x * 100).toFixed(1)}%`;

const started = Date.now();
const results = await scoreAll();
const threshold = spec.minProbability;

console.log(`\nmodel=${CONFIG.jev.model} · ${results.length} ca · ${Date.now() - started}ms · thứ tự sub: ${orderedSubs.map((s) => s.name).join(", ")}`);
// Bộ chính dùng chung vài ví dụ với mô tả nhánh → lạc quan. Holdout mới là ước lượng trên tin lạ.
const mainSet = results.filter((s) => s.routeCase.set === undefined);
const holdoutSet = results.filter((s) => s.routeCase.set === "holdout");
console.log(`\nĐỘ CHÍNH XÁC @ngưỡng ${threshold}:`);
console.log(`  tất cả   ${pct(accuracy(results, threshold))} (${results.length} ca)`);
console.log(`  bộ chính ${pct(accuracy(mainSet, threshold))} (${mainSet.length} ca)`);
console.log(`  HOLDOUT  ${pct(accuracy(holdoutSet, threshold))} (${holdoutSet.length} ca)`);
console.log("\nQuét ngưỡng (tất cả · holdout):");
for (const t of SWEEP_THRESHOLDS) {
  console.log(`  ${t.toFixed(2)} → ${pct(accuracy(results, t))} · ${pct(accuracy(holdoutSet, t))}`);
}

console.log("\nRecall từng nhánh:");
for (const label of LABELS) {
  const ofLabel = results.filter((s) => s.routeCase.expect === label);
  const hit = ofLabel.filter((s) => routeAt(s, threshold) === label).length;
  console.log(`  ${label.padEnd(14)} ${hit}/${ofLabel.length}  ${pct(ofLabel.length === 0 ? 0 : hit / ofLabel.length)}`);
}

console.log("\nMa trận nhầm lẫn (hàng = nhãn đúng, cột = nhánh được chọn):");
console.log(`  ${"".padEnd(14)}${LABELS.map((l) => l.slice(0, 8).padStart(10)).join("")}`);
for (const expected of LABELS) {
  const row = LABELS.map((got) =>
    String(results.filter((s) => s.routeCase.expect === expected && routeAt(s, threshold) === got).length).padStart(10),
  );
  console.log(`  ${expected.padEnd(14)}${row.join("")}`);
}

const misses = results.filter((s) => routeAt(s, threshold) !== s.routeCase.expect);
console.log(`\nCa sai (${misses.length}):`);
for (const miss of misses) {
  const p = miss.answer.probabilities[miss.answer.choice];
  const turns = miss.routeCase.turns.map((t) => `${t.role === "agent" ? "TL" : "K"}: ${t.text}${t.image ? " [ảnh]" : ""}`).join(" | ");
  console.log(
    `  ${miss.routeCase.id.padEnd(18)} cần=${miss.routeCase.expect} jev=${miss.answer.choice}(${p?.toFixed(2) ?? "?"}) → ${routeAt(miss, threshold)}  «${turns}»`,
  );
}
