// judge-router.test.ts — định tuyến sub bằng model phán quyết, trên judge GIẢ (không mạng).
// Chốt: state gửi đi đúng cụm tin + không rò số điện thoại; root đứng đầu lựa chọn; ngưỡng đọc
// xác suất; Jev hỏng → root; nối vào buildRootAgent không tốn lượt LLM định tuyến.

import { describe, expect, test } from "bun:test";
import {
  JudgeError,
  type AnswersOf,
  type ChoiceAnswer,
  type JudgeAsk,
  type JudgePort,
  type QuestionSet,
} from "../../judge/types.ts";
import { EMPTY_USAGE, type ChatRequest, type ChatResult, type LLMProvider } from "../../llm/types.ts";
import { SkillRegistry } from "../../skills/registry.ts";
import { customerSupportSpec } from "../../state/specs.ts";
import { COMMON_TOOLS, DOC_TOOLS, VISION_TOOLS } from "../../tools/index.ts";
import type { HistoryEntry } from "../../types/index.ts";
import { saleFacebookProfile } from "../roots/sale-facebook/index.ts";
import { SALE_FACEBOOK_TOOLS } from "../roots/sale-facebook/tools.ts";
import { SALE_FACEBOOK_PROMPT } from "../prompts.ts";
import type { RootAgentProfile, SubAgent, SubRoutingSpec } from "../types.ts";
import { buildRootAgent } from "./build-agent.ts";
import {
  buildRouteQuestions,
  buildRouteState,
  chooseSubAgentByJudge,
  decideRoute,
} from "./judge-router.ts";

let seq = 0;
function msg(role: "user" | "agent", text: string, extra: Partial<HistoryEntry> = {}): HistoryEntry {
  seq += 1;
  return { conversationId: "c1", msgId: `m${seq}`, senderId: "u1", text, isGroup: false, role, ts: seq, ...extra };
}

const SPEC: SubRoutingSpec = { rootRoute: { name: "goc", description: "việc chính" }, minProbability: 0.6 };
const SUB_A: SubAgent = { name: "sub-a", description: "nhánh A", prompt: "PROMPT_A", tools: COMMON_TOOLS };
const SUB_B: SubAgent = { name: "sub-b", description: "nhánh B", prompt: "PROMPT_B", tools: COMMON_TOOLS };

/** Judge giả: trả phân phối dựng sẵn cho câu hỏi `route`, hoặc ném lỗi; ghi lại state đã gửi. */
class FakeJudge implements JudgePort {
  readonly asked: JudgeAsk<QuestionSet>[] = [];
  constructor(private readonly outcome: ChoiceAnswer<string> | Error) {}
  ask<Q extends QuestionSet>(input: JudgeAsk<Q>): Promise<AnswersOf<Q>> {
    this.asked.push(input);
    if (this.outcome instanceof Error) return Promise.reject(this.outcome);
    // Test chỉ hỏi đúng một câu `route` kiểu choice — ép kiểu trong phạm vi judge giả.
    return Promise.resolve({ route: this.outcome } as unknown as AnswersOf<Q>);
  }
}

function picked(choice: string, probability: number): ChoiceAnswer<string> {
  return { choice, probabilities: { [choice]: probability } };
}

describe("buildRouteState", () => {
  test("chỉ cụm tin khách SAU lượt trợ lý gần nhất, kèm câu trợ lý đó", () => {
    const state = buildRouteState([
      msg("user", "giá bao nhiêu"),
      msg("agent", "Dạ anh cho em xin số điện thoại ạ"),
      msg("user", "hi e"),
      msg("user", "bên e bán gì á"),
    ]);
    expect(state.tin_moi_cua_khach).toEqual(["hi e", "bên e bán gì á"]);
    expect(state.tin_truoc_cua_tu_van).toBe("Dạ anh cho em xin số điện thoại ạ");
  });

  test("chưa có lượt trợ lý → không có tin_truoc_cua_tu_van", () => {
    const state = buildRouteState([msg("user", "alo")]);
    expect(state).toEqual({ tin_moi_cua_khach: ["alo"] });
  });

  test("đính kèm thành nhãn chữ — router không xem được ảnh", () => {
    const state = buildRouteState([
      msg("user", "ok đây", { imageUrl: "https://cdn/a.jpg" }),
      msg("user", "", { fileUrl: "https://cdn/b.pdf" }),
      msg("user", "", { sticker: true }),
    ]);
    expect(state.tin_moi_cua_khach).toEqual(["ok đây [kèm ảnh]", "[kèm file]", "[sticker]"]);
  });

  test("che dãy số dài (số điện thoại, mã đơn) trước khi gửi ra ngoài", () => {
    const state = buildRouteState([msg("user", "sdt e 0912 345 678 nhé, đơn 202611050001")]);
    const text = state.tin_moi_cua_khach[0] ?? "";
    expect(text).not.toMatch(/\d{4}/);
    expect(text).toContain("[dãy số]");
  });

  test("giữ tối đa 5 tin khách gần nhất", () => {
    const state = buildRouteState(Array.from({ length: 8 }, (_, i) => msg("user", `tin ${i}`)));
    expect(state.tin_moi_cua_khach).toEqual(["tin 3", "tin 4", "tin 5", "tin 6", "tin 7"]);
  });
});

describe("buildRouteQuestions", () => {
  test("root đứng ĐẦU lựa chọn, sub theo thứ tự khai", () => {
    const { route } = buildRouteQuestions(SPEC, [SUB_A, SUB_B]);
    expect(route.type).toBe("choice");
    expect(Object.keys(route.criteria)).toEqual(["goc", "sub-a", "sub-b"]);
  });

  test("tên root trùng tên sub → ném (lỗi cấu hình, không đoán)", () => {
    const clash: SubRoutingSpec = { ...SPEC, rootRoute: { name: "sub-a", description: "x" } };
    expect(() => buildRouteQuestions(clash, [SUB_A])).toThrow();
  });
});

describe("decideRoute", () => {
  test("sub đạt ngưỡng → sub", () => {
    expect(decideRoute(picked("sub-a", 0.9), SPEC)).toEqual({ route: "sub-a", probability: 0.9, reason: "sub" });
  });

  test("đúng bằng ngưỡng → vẫn sub", () => {
    expect(decideRoute(picked("sub-a", 0.6), SPEC).route).toBe("sub-a");
  });

  test("sub dưới ngưỡng → root", () => {
    expect(decideRoute(picked("sub-a", 0.59), SPEC)).toEqual({
      route: "goc",
      probability: 0.59,
      reason: "below_threshold",
    });
  });

  test("Jev chọn root → root, kể cả xác suất thấp", () => {
    expect(decideRoute(picked("goc", 0.3), SPEC).reason).toBe("root_chosen");
  });

  test("thiếu phân phối → root, không đắp số", () => {
    expect(decideRoute({ choice: "sub-a", probabilities: {} }, SPEC)).toEqual({
      route: "goc",
      reason: "missing_probability",
    });
  });
});

describe("chooseSubAgentByJudge", () => {
  const base = { spec: SPEC, subAgents: [SUB_A, SUB_B], agentType: "test", history: [msg("user", "x")] };

  test("Jev chọn sub đủ chắc → trả sub đó", async () => {
    const sub = await chooseSubAgentByJudge({ ...base, judge: new FakeJudge(picked("sub-b", 0.95)) });
    expect(sub?.name).toBe("sub-b");
  });

  test("JudgeError → undefined (root trả lời), không làm hỏng lượt", async () => {
    const sub = await chooseSubAgentByJudge({ ...base, judge: new FakeJudge(new JudgeError("sập", 529, true)) });
    expect(sub).toBeUndefined();
  });

  test("lỗi KHÁC JudgeError là bug → ném tiếp", async () => {
    const run = chooseSubAgentByJudge({ ...base, judge: new FakeJudge(new Error("bug")) });
    await expect(run).rejects.toThrow("bug");
  });

  test("không có tin khách nào sau lượt trợ lý → không gọi Jev", async () => {
    const judge = new FakeJudge(picked("sub-a", 0.9));
    const sub = await chooseSubAgentByJudge({ ...base, judge, history: [msg("agent", "dạ")] });
    expect(sub).toBeUndefined();
    expect(judge.asked).toHaveLength(0);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Nối vào buildRootAgent
// ─────────────────────────────────────────────────────────────────────────────

class ScriptedProvider implements LLMProvider {
  readonly name = "scripted";
  readonly seen: ChatRequest[] = [];
  private index = 0;
  constructor(private readonly script: readonly Omit<ChatResult, "usage">[]) {}
  chat(req: ChatRequest): Promise<ChatResult> {
    this.seen.push(req);
    const result = this.script[this.index];
    this.index += 1;
    if (result === undefined) throw new Error("scripted provider hết kịch bản");
    return Promise.resolve({ ...result, usage: EMPTY_USAGE });
  }
}

const REPLY: Omit<ChatResult, "usage"> = { stopReason: "end_turn", content: [{ type: "text", text: "xong" }] };
const ROOT: RootAgentProfile = {
  agentType: "test_root",
  directOnly: false,
  prompt: "PROMPT_ROOT",
  memorySpec: customerSupportSpec,
  tools: COMMON_TOOLS,
  subAgents: [SUB_A, SUB_B],
  subRouting: SPEC,
};

function systemOf(req: ChatRequest | undefined): string {
  return (req?.system ?? []).map((block) => block.text).join("\n\n");
}

describe("buildRootAgent + subRouting", () => {
  const deps = (provider: LLMProvider, judge: JudgePort) => ({
    provider,
    config: { maxTokens: 100, effort: "low" as const, agentMaxIterations: 4 },
    skills: new SkillRegistry(),
    judge,
  });
  const run = { identity: { role: "guest" as const, senderId: "u1" }, history: [msg("user", "hàng bị móp")] };

  test("có judge → chọn bằng Jev, KHÔNG tốn lượt LLM định tuyến", async () => {
    const provider = new ScriptedProvider([REPLY]);
    await buildRootAgent(ROOT, deps(provider, new FakeJudge(picked("sub-b", 0.9)))).run(run);
    expect(provider.seen).toHaveLength(1);
    expect(systemOf(provider.seen[0])).toContain("PROMPT_B");
  });

  test("Jev hỏng → root trả lời, lượt vẫn thành công", async () => {
    const provider = new ScriptedProvider([REPLY]);
    const result = await buildRootAgent(ROOT, deps(provider, new FakeJudge(new JudgeError("x", 0, true)))).run(run);
    expect(result).toEqual({ status: "reply", text: "xong" });
    expect(systemOf(provider.seen[0])).toContain("PROMPT_ROOT");
  });
});

describe("sale-facebook: khai báo định tuyến", () => {
  const subs = saleFacebookProfile.subAgents ?? [];

  test("năm sub: xã giao, ngoài phạm vi, khiếu nại, tư vấn sản phẩm, hợp tác — khai thác ở root", () => {
    expect(subs.map((sub) => sub.name)).toEqual(["chao-hoi", "ngoai-pham-vi", "khieu-nai", "tu-van-san-pham", "hop-tac"]);
    expect(saleFacebookProfile.subRouting?.rootRoute.name).toBe("khai-thac");
  });

  test("prompt sub = prompt root + luật riêng (giữ nguyên rào dữ liệu, giọng, luật không tư vấn bệnh)", () => {
    for (const sub of subs) {
      expect(sub.prompt.startsWith(SALE_FACEBOOK_PROMPT)).toBe(true);
      expect(sub.prompt.length).toBeGreaterThan(SALE_FACEBOOK_PROMPT.length);
    }
  });

  test("sub cầm trọn bộ xem ảnh/đọc file của root — tin kèm ảnh lỡ vào sub nào cũng xem được ảnh", () => {
    // Sub được THÊM tool riêng phía sau (vd `gui_anh`), không được bớt bộ đọc thứ khách gửi.
    for (const sub of subs.filter((candidate) => candidate.name !== "khieu-nai")) {
      expect(sub.tools.slice(0, SALE_FACEBOOK_TOOLS.length)).toEqual([...SALE_FACEBOOK_TOOLS]);
    }
    expect(saleFacebookProfile.tools.slice(0, SALE_FACEBOOK_TOOLS.length)).toEqual([...SALE_FACEBOOK_TOOLS]);
  });

  test("khieu-nai KHÔNG cầm tool xem ảnh/đọc file — bot không thẩm định sự cố", () => {
    const khieuNai = subs.find((sub) => sub.name === "khieu-nai");
    expect(khieuNai?.tools).toEqual(COMMON_TOOLS);
    for (const factory of [...VISION_TOOLS, ...DOC_TOOLS]) expect(khieuNai?.tools).not.toContain(factory);
  });

  test("dựng được câu hỏi định tuyến (không trùng tên)", () => {
    const spec = saleFacebookProfile.subRouting;
    expect(spec).toBeDefined();
    if (spec !== undefined) expect(() => buildRouteQuestions(spec, subs)).not.toThrow();
  });
});
