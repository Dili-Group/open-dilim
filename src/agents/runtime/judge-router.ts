// judge-router.ts — TẦNG 2 (mịn) bằng model PHÁN QUYẾT: một câu hỏi `choice` cho Jev, các lựa
// chọn là root + từng sub, Jev trả phân phối xác suất, CODE quyết theo ngưỡng.
//
// Vì sao không để LLM sinh tên như sub-router.ts: LLM trả một chuỗi, không cho biết nó chắc tới
// đâu, nên không có số để đặt ngưỡng hay đo độ chính xác. Jev trả xác suất của từng nhánh → ngưỡng
// chỉnh được trên dữ liệu thật, và tin mơ hồ rơi về root thay vì bị đoán vào một sub.
//
// Root đứng ĐẦU danh sách lựa chọn: tài liệu Jev ghi model nghiêng về lựa chọn đầu, và nếu có
// nghiêng thì phải nghiêng về đường an toàn (root = việc chính của kênh).
//
// Jev hỏng (JudgeError) → root trả lời, log cảnh báo. Không làm hỏng cả lượt: root là đường mặc
// định đầy đủ, khách vẫn được trả lời đúng việc chính. Lỗi KHÁC JudgeError là bug → ném tiếp.

import { JudgeError, choice, type ChoiceAnswer, type JudgePort } from "../../judge/types.ts";
import type { HistoryEntry } from "../../types/index.ts";
import type { SubAgent, SubRoutingSpec } from "../types.ts";

/** Số tin khách gần nhất đưa vào state. Khách Việt hay nhắn dồn 2–4 tin ngắn cho một ý. */
export const ROUTE_MAX_CUSTOMER_MESSAGES = 5;
/** Tài liệu Jev: thừa ngữ cảnh làm giảm độ chính xác ("context rot") → cắt gọn. */
const MAX_CUSTOMER_CHARS = 400;
const MAX_AGENT_CHARS = 300;

/**
 * Dãy ≥ 8 chữ số (cho phép cách, chấm, gạch giữa) = số điện thoại / mã đơn. Che trước khi gửi
 * sang nhà cung cấp ngoài: phán quyết chỉ cần biết "khách gửi một số", không cần chính con số.
 */
const LONG_NUMBER_PATTERN = /\d(?:[\s.-]?\d){7,}/g;
const MASKED_NUMBER = "[dãy số]";

const ROUTE_INSTRUCTIONS =
  "Khách nhắn Facebook Page của một thương hiệu. Tin mới nhất của khách ở `tin_moi_cua_khach` " +
  "(có thể nhiều tin nhắn dồn — xét chung cả cụm). Bộ phận nào nên trả lời cụm tin này? " +
  "`tin_truoc_cua_tu_van` là câu trợ lý vừa nói trước đó: khách có thể đang trả lời tiếp chuyện đó.";

export interface RouteState {
  readonly tin_moi_cua_khach: readonly string[];
  readonly tin_truoc_cua_tu_van?: string;
}

/**
 * State đem chấm: CỤM tin khách từ sau lượt trợ lý gần nhất + câu trợ lý ngay trước đó. Không
 * senderId, không tên: state đi sang nhà cung cấp ngoài, định danh không giúp gì cho phán quyết.
 *
 * Đính kèm thành nhãn chữ vì router không xem được ảnh: "ok đây" + ảnh trong luồng khiếu nại phải
 * được thấy là "có ảnh", không phải một câu xã giao.
 */
export function buildRouteState(history: readonly HistoryEntry[]): RouteState {
  let lastAgentIndex = -1;
  for (let i = history.length - 1; i >= 0; i--) {
    if (history[i]?.role === "agent") {
      lastAgentIndex = i;
      break;
    }
  }
  const customerMessages = history
    .slice(lastAgentIndex + 1)
    .filter((entry) => entry.role !== "agent")
    .slice(-ROUTE_MAX_CUSTOMER_MESSAGES)
    .map(describeCustomerMessage)
    .filter((text) => text !== "");
  const lastAgent = lastAgentIndex >= 0 ? history[lastAgentIndex] : undefined;
  return lastAgent === undefined
    ? { tin_moi_cua_khach: customerMessages }
    : { tin_moi_cua_khach: customerMessages, tin_truoc_cua_tu_van: clean(lastAgent.text, MAX_AGENT_CHARS) };
}

function describeCustomerMessage(entry: HistoryEntry): string {
  const markers = [
    entry.imageUrl !== undefined ? "[kèm ảnh]" : "",
    entry.fileUrl !== undefined ? "[kèm file]" : "",
    entry.sticker === true ? "[sticker]" : "",
  ].filter((marker) => marker !== "");
  return [clean(entry.text, MAX_CUSTOMER_CHARS), ...markers].filter((part) => part !== "").join(" ");
}

function clean(text: string, max: number): string {
  return text.replace(LONG_NUMBER_PATTERN, MASKED_NUMBER).replace(/\s+/g, " ").trim().slice(0, max);
}

/** Câu hỏi `choice`: root trước, sub theo thứ tự khai. Tên trùng = lỗi cấu hình, ném ngay. */
export function buildRouteQuestions(spec: SubRoutingSpec, subAgents: readonly SubAgent[]) {
  if (subAgents.some((sub) => sub.name === spec.rootRoute.name)) {
    throw new Error(`subRouting: tên nhánh root "${spec.rootRoute.name}" trùng tên một sub-agent`);
  }
  const criteria: Record<string, string> = { [spec.rootRoute.name]: spec.rootRoute.description };
  for (const sub of subAgents) criteria[sub.name] = sub.description;
  return { route: choice(ROUTE_INSTRUCTIONS, criteria) } as const;
}

export type RouteReason = "sub" | "root_chosen" | "below_threshold" | "missing_probability";

export interface RouteDecision {
  /** Tên nhánh được giao lượt: tên một sub, hoặc `rootRoute.name`. */
  readonly route: string;
  /** Xác suất Jev cho nhánh nó chọn (không phải `confidence` — xem tài liệu Jev về choice). */
  readonly probability?: number;
  readonly reason: RouteReason;
}

/**
 * Luật thuần: phân phối → nhánh. Ngưỡng đọc XÁC SUẤT của lựa chọn được chọn, không đọc
 * `confidence`: confidence của choice chỉ là biến đổi tuyến tính của p_max theo số lựa chọn, còn
 * probability mới là "khả năng lựa chọn này đúng" (tài liệu Jev, mục confidence).
 */
export function decideRoute(answer: ChoiceAnswer<string>, spec: SubRoutingSpec): RouteDecision {
  const root = spec.rootRoute.name;
  const probability = answer.probabilities[answer.choice];
  if (answer.choice === root) return { route: root, probability, reason: "root_chosen" };
  if (probability === undefined) return { route: root, reason: "missing_probability" };
  if (probability < spec.minProbability) return { route: root, probability, reason: "below_threshold" };
  return { route: answer.choice, probability, reason: "sub" };
}

export interface JudgeRouteInput {
  readonly judge: JudgePort;
  readonly spec: SubRoutingSpec;
  readonly subAgents: readonly SubAgent[];
  readonly history: readonly HistoryEntry[];
  /** Chỉ để log. */
  readonly agentType: string;
  readonly signal?: AbortSignal;
}

/** undefined = root tự trả lời. Log CHỈ nhánh + số, không log nội dung tin khách. */
export async function chooseSubAgentByJudge(input: JudgeRouteInput): Promise<SubAgent | undefined> {
  const state = buildRouteState(input.history);
  if (state.tin_moi_cua_khach.length === 0) return undefined;

  const questions = buildRouteQuestions(input.spec, input.subAgents);
  let answer: ChoiceAnswer<string>;
  try {
    const answers = await input.judge.ask({ state, questions }, input.signal);
    answer = answers.route;
  } catch (err) {
    if (!(err instanceof JudgeError)) throw err;
    console.warn(
      `[sub-router] agent=${input.agentType} judge hỏng (${err.status}) → root trả lời: ${err.message}`,
    );
    return undefined;
  }

  const decision = decideRoute(answer, input.spec);
  console.info(
    `[sub-router] agent=${input.agentType} via=judge route=${decision.route} ` +
      `p=${decision.probability?.toFixed(2) ?? "?"} reason=${decision.reason}`,
  );
  return input.subAgents.find((sub) => sub.name === decision.route);
}
