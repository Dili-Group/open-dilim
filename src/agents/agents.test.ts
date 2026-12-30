// Test agent loop: LLM⇄tools, dừng đúng theo stop_reason. Provider giả (scripted), không network.
// KHÔNG import config.ts runtime (fail-fast env) — chỉ type + prompt tách rời.

import { describe, expect, test } from "bun:test";
import {
  EMPTY_USAGE,
  singleSystem,
  type ChatRequest,
  type ChatResult,
  type LLMProvider,
  type LlmMessage,
} from "../llm/types.ts";
import type { Identity } from "../flash-command/types.ts";
import type { HistoryEntry } from "../types/index.ts";
import type { McpPort } from "../mcp/types.ts";
import { SkillRegistry } from "../skills/registry.ts";
import { COMMON_TOOLS, buildToolRegistry } from "../tools/index.ts";
import type { ToolContext } from "../tools/types.ts";
import type { ToolFactory } from "../tools/types.ts";
import { customerSupportSpec, internalOpsSpec } from "../state/specs.ts";
import { runAgentLoop } from "./runtime/loop.ts";
import { buildAgentRegistry } from "./registry.ts";
import { customerProfile } from "./roots/customer.ts";
import { saleFacebookProfile } from "./roots/sale-facebook/index.ts";
import { chaoHoiSub } from "./roots/sale-facebook/subs/chao-hoi.ts";
import { hopTacSub } from "./roots/sale-facebook/subs/hop-tac.ts";
import { SALE_FACEBOOK_PROMPT } from "./prompts.ts";
import { tuVanSanPhamSub } from "./roots/sale-facebook/subs/tu-van-san-pham.ts";
import { buildRootAgent } from "./runtime/build-agent.ts";
import { resolveAgentType } from "./router.ts";
import { hangHoanRoom, matchesTemplate, xacNhanRoom } from "./dedicated-rooms.ts";
import { AgentType, type ReplyCheck, type RootAgentProfile, type SubAgent } from "./types.ts";
import type { AgentConfig, AgentDeps } from "./types.ts";

/** Kịch bản test không quan tâm token — provider tự điền usage rỗng. */
type ScriptedTurn = Omit<ChatResult, "usage">;

class ScriptedProvider implements LLMProvider {
  readonly name = "scripted";
  readonly seen: ChatRequest[] = [];
  private index = 0;
  constructor(private readonly script: readonly ScriptedTurn[]) {}
  chat(req: ChatRequest): Promise<ChatResult> {
    this.seen.push(req);
    const result = this.script[this.index];
    this.index += 1;
    if (result === undefined) throw new Error("scripted provider hết kịch bản");
    return Promise.resolve({ ...result, usage: EMPTY_USAGE });
  }
}

/** System giờ là nhiều khối (khối ổn định mang breakpoint cache) — test soi nội dung thì gộp lại. */
function systemText(req: ChatRequest | undefined): string {
  return (req?.system ?? []).map((block) => block.text).join("\n\n");
}

const GUEST: Identity = { role: "guest", senderId: "u1" };
const HISTORY: HistoryEntry[] = [
  { conversationId: "c1", msgId: "m1", senderId: "u1", text: "bạn là ai", isGroup: false, role: "user", ts: 1 },
];
const CFG: AgentConfig = { maxTokens: 100, effort: "low", agentMaxIterations: 4 };

// Registry skill rỗng: test loop/agent không phụ thuộc filesystem skill def.
const SKILLS = new SkillRegistry();
const MESSAGES: LlmMessage[] = [{ role: "user", content: [{ type: "text", text: "bạn là ai" }] }];

/** ToolContext tối thiểu để đọc TÊN tool một profile khai (không chạy tool). */
function toolCtx(): ToolContext {
  return { skills: SKILLS, identity: GUEST };
}

function loop(provider: LLMProvider) {
  return runAgentLoop({
    provider,
    agentType: "test_agent",
    system: singleSystem("s"),
    messages: MESSAGES,
    registry: buildToolRegistry(COMMON_TOOLS, { skills: SKILLS, identity: GUEST }),
    maxTokens: CFG.maxTokens,
    effort: CFG.effort,
    maxIterations: CFG.agentMaxIterations,
  });
}

function agentDeps(provider: LLMProvider): AgentDeps {
  return { provider, config: CFG, skills: SKILLS };
}

describe("runAgentLoop", () => {
  test("text-only → trả text luôn, gọi LLM 1 lần", async () => {
    const provider = new ScriptedProvider([
      { stopReason: "end_turn", content: [{ type: "text", text: "chào bạn" }] },
    ]);
    expect(await loop(provider)).toBe("chào bạn");
    expect(provider.seen).toHaveLength(1);
  });

  test("tool_use → chạy whoami → end_turn; turn 2 mang tool_result", async () => {
    const provider = new ScriptedProvider([
      { stopReason: "tool_use", content: [{ type: "tool_use", id: "t1", name: "whoami", input: {} }] },
      { stopReason: "end_turn", content: [{ type: "text", text: "bạn là khách" }] },
    ]);
    expect(await loop(provider)).toBe("bạn là khách");
    expect(provider.seen).toHaveLength(2);

    const secondTurn = provider.seen[1]!.messages;
    const lastMsg = secondTurn[secondTurn.length - 1]!;
    expect(lastMsg.role).toBe("user");
    const block = lastMsg.content[0]!;
    expect(block.type).toBe("tool_result");
    if (block.type === "tool_result") {
      expect(block.content).toContain("Khách");
      expect(block.isError).toBeFalsy();
    }
  });

  test("model reasoning: block thinking được echo Y NGUYÊN ở turn sau, không lọt vào text trả lời", async () => {
    const thinking = { type: "thinking", thinking: "khách hỏi danh tính", signature: "sig-abc" } as const;
    const provider = new ScriptedProvider([
      {
        stopReason: "tool_use",
        content: [thinking, { type: "tool_use", id: "t1", name: "whoami", input: {} }],
      },
      {
        stopReason: "end_turn",
        content: [
          { type: "redacted_thinking", data: "opaque" },
          { type: "text", text: "bạn là khách" },
        ],
      },
    ]);
    // Thinking không được rò vào câu trả lời cho người dùng.
    expect(await loop(provider)).toBe("bạn là khách");

    // Turn 2: assistant message trước tool_result phải mang NGUYÊN block thinking (API model
    // reasoning bắt buộc echo — thiếu là 400 "thinking must be passed back").
    const secondTurn = provider.seen[1]!.messages;
    const assistantMsg = secondTurn[secondTurn.length - 2]!;
    expect(assistantMsg.role).toBe("assistant");
    expect(assistantMsg.content[0]).toEqual(thinking);
  });

  test("tool lạ → tool_result isError, loop tiếp tục không crash", async () => {
    const provider = new ScriptedProvider([
      { stopReason: "tool_use", content: [{ type: "tool_use", id: "t1", name: "khong_co", input: {} }] },
      { stopReason: "end_turn", content: [{ type: "text", text: "ok" }] },
    ]);
    expect(await loop(provider)).toBe("ok");
    const block = provider.seen[1]!.messages.at(-1)!.content[0]!;
    if (block.type === "tool_result") expect(block.isError).toBe(true);
  });

  test("refusal → câu xin lỗi", async () => {
    const provider = new ScriptedProvider([{ stopReason: "refusal", content: [] }]);
    expect(await loop(provider)).toContain("chưa hỗ trợ được");
  });

  test("model gọi tool mãi → chặn ở maxIterations", async () => {
    const toolTurn: ScriptedTurn = {
      stopReason: "tool_use",
      content: [{ type: "tool_use", id: "t", name: "whoami", input: {} }],
    };
    const provider = new ScriptedProvider([toolTurn, toolTurn, toolTurn, toolTurn]);
    expect(await loop(provider)).toContain("chưa xử lý xong");
    expect(provider.seen).toHaveLength(CFG.agentMaxIterations);
  });
});

describe("reply checks trước khi gửi", () => {
  const NO_BANANA: ReplyCheck = {
    name: "no_banana",
    check: (reply) => (reply.includes("chuối") ? "không được nhắc chuối" : undefined),
  };

  function checkedLoop(provider: LLMProvider, maxIterations = CFG.agentMaxIterations) {
    return runAgentLoop({
      provider,
      agentType: "test_agent",
      system: singleSystem("s"),
      messages: MESSAGES,
      registry: buildToolRegistry(COMMON_TOOLS, { skills: SKILLS, identity: GUEST }),
      maxTokens: CFG.maxTokens,
      effort: CFG.effort,
      maxIterations,
      replyChecks: [NO_BANANA],
    });
  }

  function endTurn(text: string): ScriptedTurn {
    return { stopReason: "end_turn", content: [{ type: "text", text }] };
  }

  test("đạt check → gửi luôn, KHÔNG tốn thêm lượt LLM", async () => {
    const provider = new ScriptedProvider([endTurn("chào bạn")]);
    expect(await checkedLoop(provider)).toBe("chào bạn");
    expect(provider.seen).toHaveLength(1);
  });

  test("vi phạm → nhắn model đúng lý do, gửi bản đã sửa", async () => {
    const provider = new ScriptedProvider([endTurn("ăn chuối nhé"), endTurn("ăn táo nhé")]);
    expect(await checkedLoop(provider)).toBe("ăn táo nhé");
    expect(provider.seen).toHaveLength(2);

    const retry = provider.seen[1]!.messages;
    const draft = retry[retry.length - 2]!;
    expect(draft.role).toBe("assistant");
    const fix = retry[retry.length - 1]!;
    expect(fix.role).toBe("user");
    const block = fix.content[0]!;
    expect(block.type === "text" && block.text.includes("không được nhắc chuối")).toBe(true);
  });

  test("sửa mãi vẫn vi phạm → hết lượt sửa thì gửi bản cuối, khách không bị bỏ rơi", async () => {
    const provider = new ScriptedProvider([
      endTurn("chuối 1"),
      endTurn("chuối 2"),
      endTurn("chuối 3"),
    ]);
    expect(await checkedLoop(provider)).toBe("chuối 3");
    expect(provider.seen).toHaveLength(3);
  });

  test("hết vòng giữa chừng lúc đang sửa → gửi bản nháp cuối, KHÔNG phải câu báo hết bước", async () => {
    const provider = new ScriptedProvider([endTurn("chuối 1"), endTurn("chuối 2")]);
    expect(await checkedLoop(provider, 2)).toBe("chuối 2");
  });

  test("root khai replyChecks → lượt chạy qua check", async () => {
    const provider = new ScriptedProvider([endTurn("chuối"), endTurn("táo")]);
    const profile: RootAgentProfile = {
      agentType: "checked",
      directOnly: false,
      prompt: "P",
      memorySpec: internalOpsSpec,
      tools: COMMON_TOOLS,
      replyChecks: [NO_BANANA],
    };
    const result = await buildRootAgent(profile, agentDeps(provider)).run({
      identity: GUEST,
      history: HISTORY,
    });
    expect(result).toEqual({ status: "reply", text: "táo" });
  });
});

describe("announce giữa lượt", () => {
  /** Tool "chậm" giả: khai announce để loop báo khách trước khi chạy. */
  const slowTool: ToolFactory = () => ({
    name: "cham",
    description: "tool chậm",
    inputSchema: { type: "object", properties: {} },
    announce: "Dạ để em kiểm tra ạ.",
    run: () => Promise.resolve({ content: "xong" }),
  });
  const toolTurn: ScriptedTurn = {
    stopReason: "tool_use",
    content: [{ type: "tool_use", id: "t1", name: "cham", input: {} }],
  };

  function loopWith(
    factories: readonly ToolFactory[],
    script: readonly ScriptedTurn[],
    onAnnounce: (text: string) => Promise<void>,
  ): Promise<string> {
    return runAgentLoop({
      provider: new ScriptedProvider(script),
      agentType: "test_agent",
      system: singleSystem("s"),
      messages: MESSAGES,
      registry: buildToolRegistry(factories, { skills: SKILLS, identity: GUEST }),
      maxTokens: CFG.maxTokens,
      effort: CFG.effort,
      maxIterations: CFG.agentMaxIterations,
      onAnnounce,
    });
  }

  test("tool có announce → gửi ĐÚNG 1 LẦN dù gọi tool nhiều vòng", async () => {
    const sent: string[] = [];
    const text = await loopWith([slowTool], [toolTurn, toolTurn, { stopReason: "end_turn", content: [{ type: "text", text: "rồi ạ" }] }], (t) => {
      sent.push(t);
      return Promise.resolve();
    });
    expect(text).toBe("rồi ạ");
    expect(sent).toEqual(["Dạ để em kiểm tra ạ."]);
  });

  test("tool KHÔNG khai announce → không gửi gì", async () => {
    const sent: string[] = [];
    await loopWith(
      COMMON_TOOLS,
      [
        { stopReason: "tool_use", content: [{ type: "tool_use", id: "t1", name: "whoami", input: {} }] },
        { stopReason: "end_turn", content: [{ type: "text", text: "ok" }] },
      ],
      (t) => {
        sent.push(t);
        return Promise.resolve();
      },
    );
    expect(sent).toEqual([]);
  });

  test("gửi announce hỏng → lượt vẫn trả lời bình thường", async () => {
    const text = await loopWith([slowTool], [toolTurn, { stopReason: "end_turn", content: [{ type: "text", text: "vẫn xong" }] }], () =>
      Promise.reject(new Error("kênh chết")),
    );
    expect(text).toBe("vẫn xong");
  });
});

describe("AgentRegistry", () => {
  test("resolve type lạ → default agent chạy được", async () => {
    const provider = new ScriptedProvider([
      { stopReason: "end_turn", content: [{ type: "text", text: "xin chào" }] },
    ]);
    const registry = buildAgentRegistry(agentDeps(provider));
    const result = await registry.resolve("khong_ton_tai").run({ identity: GUEST, history: HISTORY });
    expect(result).toEqual({ status: "reply", text: "xin chào" });
  });

  test("provider lỗi → run trả failed(agent), KHÔNG reject", async () => {
    // Script rỗng → ScriptedProvider throw ngay lượt đầu, mô phỏng LLMError xuyên qua loop.
    const registry = buildAgentRegistry(agentDeps(new ScriptedProvider([])));
    const result = await registry.resolve().run({ identity: GUEST, history: HISTORY });
    expect(result.status).toBe("failed");
    if (result.status === "failed") expect(result.step).toBe("agent");
  });

  test("default agent mang memorySpec riêng (chưng cất tuỳ agent)", () => {
    const provider = new ScriptedProvider([]);
    const registry = buildAgentRegistry(agentDeps(provider));
    expect(registry.resolve().memorySpec).toBe(customerSupportSpec);
  });

  test("đăng ký đủ 4 root agent, mỗi cái mang prompt+spec riêng", async () => {
    const registry = buildAgentRegistry(agentDeps(new ScriptedProvider([])));
    for (const type of Object.values(AgentType)) {
      expect(registry.resolve(type).agentType).toBe(type);
    }
    expect(registry.resolve(AgentType.Boss).memorySpec).toBe(internalOpsSpec);
    // Trợ lý riêng chỉ chạy 1-1 → worker bỏ qua group MemoryScope.
    expect(registry.resolve(AgentType.Personal).directOnly).toBe(true);
    expect(registry.resolve(AgentType.Dealer).directOnly).toBe(false);
  });

  test("agent dealer nạp đúng prompt của nó vào system", async () => {
    const provider = new ScriptedProvider([
      { stopReason: "end_turn", content: [{ type: "text", text: "dạ" }] },
    ]);
    const registry = buildAgentRegistry(agentDeps(provider));
    await registry.resolve(AgentType.Dealer).run({ identity: GUEST, history: HISTORY });
    expect(systemText(provider.seen[0])).toContain("ĐẠI LÝ");
  });
});

describe("agent customer (Official Account)", () => {
  test("bộ chung + đường GHI lead + đọc ảnh — KHÔNG tool nào ĐỌC dữ liệu đại lý", () => {
    const names = customerProfile.tools.map((factory) => factory(toolCtx()).name);
    expect(names).toEqual([
      ...COMMON_TOOLS.map((f) => f(toolCtx()).name),
      "ghi_nhan_khach",
      // Khách lẻ chụp nhiều hơn gõ (hộp móp, ảnh sản phẩm) — `xem_anh` chỉ mở link do webhook cấp.
      "xem_anh",
      // Cùng lý do cho file: đơn thuốc, phiếu xét nghiệm, hoá đơn dạng PDF.
      "doc_file",
    ]);
  });

  test("prompt chặn đọc dữ liệu riêng ra cho người chưa xác thực", async () => {
    const provider = new ScriptedProvider([
      { stopReason: "end_turn", content: [{ type: "text", text: "dạ" }] },
    ]);
    const registry = buildAgentRegistry(agentDeps(provider));
    await registry.resolve(AgentType.Customer).run({ identity: GUEST, history: HISTORY });
    expect(systemText(provider.seen[0])).toContain("CHƯA được xác thực");
  });

  test("prompt cấm khuyên ngưng thực phẩm bổ sung dựa trên lời kể", async () => {
    const provider = new ScriptedProvider([
      { stopReason: "end_turn", content: [{ type: "text", text: "dạ" }] },
    ]);
    const registry = buildAgentRegistry(agentDeps(provider));
    await registry.resolve(AgentType.Customer).run({ identity: GUEST, history: HISTORY });
    expect(systemText(provider.seen[0])).toContain(
      "KHÔNG BAO GIỜ khuyên khách ngưng, tạm ngưng hay bỏ thực phẩm bổ sung (hay thuốc) dựa trên lời",
    );
    // Khách kể "đau" + "đã uống AFCRICH" → agent bảo ngưng, hoá ra đau ngón chân.
    expect(systemText(provider.seen[0])).toContain("Cửa DUY NHẤT được khuyên ngưng: hạn in trên hộp đã qua");
  });

  // Transcript Zalo OA 12/11/2026: khách gửi sticker rồi ảnh hộp thuốc, không gõ gì → agent soi
  // ảnh, đoán nghi hàng giả, xin số. Khách chưa hỏi gì → hỏi lại, không gọi LLM.
  test("mở đầu bằng sticker → trả câu mẫu, KHÔNG gọi LLM", async () => {
    const provider = new ScriptedProvider([]);
    const registry = buildAgentRegistry(agentDeps(provider));
    const opening: HistoryEntry = { conversationId: "c1", msgId: "m1", senderId: "u1", isGroup: false, role: "user", text: "", sticker: true, ts: Date.now() };
    const result = await registry.resolve(AgentType.Customer).run({ identity: GUEST, history: [opening] });
    expect(result).toEqual({ status: "reply", text: "Dạ anh/chị cần em hỗ trợ gì ạ?" });
    expect(provider.seen).toHaveLength(0);
  });

  test("ảnh kèm câu hỏi → vẫn qua model, prompt có luật CHƯA RÕ Ý", async () => {
    const provider = new ScriptedProvider([
      { stopReason: "end_turn", content: [{ type: "text", text: "dạ" }] },
    ]);
    const registry = buildAgentRegistry(agentDeps(provider));
    const asked: HistoryEntry = {
      conversationId: "c1", msgId: "m1", senderId: "u1", isGroup: false, role: "user",
      text: "hàng này thật không em",
      imageUrl: "https://cdn.zalo.me/a.jpg",
      ts: Date.now(),
    };
    await registry.resolve(AgentType.Customer).run({ identity: GUEST, history: [asked] });
    expect(provider.seen).toHaveLength(1);
    expect(systemText(provider.seen[0])).toContain("CHƯA RÕ Ý");
  });

  test("sale-facebook: cùng hàng rào người chưa xác thực, và không tự tạo đơn", async () => {
    // Root có sub mà không có judge → lượt 0 là bộ định tuyến LLM ("none" = root trả lời).
    const provider = new ScriptedProvider([
      { stopReason: "end_turn", content: [{ type: "text", text: "none" }] },
      { stopReason: "end_turn", content: [{ type: "text", text: "dạ" }] },
    ]);
    const registry = buildAgentRegistry(agentDeps(provider));
    await registry.resolve(AgentType.SaleFacebook).run({ identity: GUEST, history: HISTORY });
    const system = systemText(provider.seen[1]);
    expect(system).toContain("CHƯA được xác thực");
    expect(system).toContain("KHÔNG tự tạo đơn");
    // Khách Messenger xưng "mình" → agent từng đáp "Chào bạn, mình đây"; gọi "e" → agent tự chọn "chị".
    expect(system).toContain('KHÔNG BAO GIỜ dùng cặp "bạn/mình"');
    expect(system).toContain("tự chọn \"chị\" hay \"anh\" là đoán giới tính");
    // Hiểu → tư vấn một nhịp → xin số; tư vấn sâu/chốt là việc người gọi lại. Đoạn chat thật
    // (05/12/2026): khách kể "ngủ nhiều vẫn mệt" → agent xin số ngay, không nêu dòng hỗ trợ nào.
    expect(system).toContain("Nhịp của bạn có BA bước");
    expect(system).toContain("KHÔNG xin số khi");
    // Đoạn chat thật: "giảm trí nhớ" → "chưa có sản phẩm phù hợp, đi khám" → khách đi, không để số.
    expect(system).toContain("Vấn đề không khớp sản phẩm nào KHÔNG phải lý do dừng");
    // Chốt 05/12/2026: bốn câu khai thác theo thứ tự rồi mới xin số; mở đầu không hỏi "cần em hỗ trợ gì".
    expect(system).toContain("khai thác BỐN câu");
    expect(system).toContain("KHÔNG hỏi 'cần em hỗ trợ gì'");
    expect(system).toContain("khách trả lời xong câu bốn mới xin số");
    expect(system).toContain("luôn kèm giá chia theo ngày");
  });

  test("sale-facebook chào hỏi: chào lại rồi hỏi câu chọn hướng, không hỏi cần hỗ trợ gì", () => {
    // Lọt ra Messenger (05/12/2026), khách chỉ chào: "Chào chị Trang ạ, chị cần em hỗ trợ gì không ạ?"
    // Chốt 12/12/2026: Page có thêm khách hợp tác kinh doanh → mở bằng câu chọn hướng, không hỏi bệnh.
    expect(chaoHoiSub.prompt).toContain("cần tư vấn sản phẩm cho sức khỏe, hay muốn tìm hiểu hợp tác");
    expect(chaoHoiSub.prompt).not.toContain("anh/chị cần em hỗ trợ gì ạ");
  });

  test("sale-facebook hợp tác: khai thác theo skill đối tác, không hỏi sức khỏe, không cầm tool giá", () => {
    expect(hopTacSub.prompt).toContain("`khai-thac-doi-tac`");
    expect(hopTacSub.prompt).toContain("KHÔNG hỏi tình trạng sức khỏe");
    const names = hopTacSub.tools.map((factory) => factory(toolCtx()).name);
    expect(names).not.toContain("xem_gia_niem_yet");
    expect(names).not.toContain("tra_gia_le");
    // Root trỏ được tới luồng hợp tác: tin hợp tác mà định tuyến không chắc vẫn rơi về root.
    expect(SALE_FACEBOOK_PROMPT).toContain("`khai-thac-doi-tac`");
  });

  test("sale-facebook: chỉ có giá lẻ niêm yết, không có tool ra giá combo/ưu đãi", () => {
    for (const tools of [saleFacebookProfile.tools, tuVanSanPhamSub.tools]) {
      const names = tools.map((factory) => factory(toolCtx()).name);
      expect(names).not.toContain("tra_gia_le");
      expect(names).toContain("xem_gia_niem_yet");
    }
  });

  test("sale-facebook: root (nêu dòng hỗ trợ theo ngách) và sub tư vấn sản phẩm tìm + gửi được ảnh", () => {
    const rootNames = saleFacebookProfile.tools.map((factory) => factory(toolCtx()).name);
    const subNames = tuVanSanPhamSub.tools.map((factory) => factory(toolCtx()).name);
    expect(rootNames).toContain("gui_anh");
    expect(subNames).toContain("gui_anh");
    expect(saleFacebookProfile.mcpServers).toEqual(["drive"]);
    expect(tuVanSanPhamSub.mcpServers).toEqual(["drive"]);
    expect(tuVanSanPhamSub.prompt).toContain("`gui_anh`");
  });

  test("sale-facebook: khiếu nại KHÔNG có Drive hay gửi ảnh — Drive không thừa kế từ root", () => {
    const khieuNai = saleFacebookProfile.subAgents?.find((sub) => sub.name === "khieu-nai");
    expect(khieuNai).toBeDefined();
    expect(khieuNai?.mcpServers ?? []).toEqual([]);
    expect(khieuNai?.tools.map((factory) => factory(toolCtx()).name)).not.toContain("gui_anh");
  });
});

describe("resolveAgentType", () => {
  test("channel đã map → đúng agent, không phân biệt hoa thường", () => {
    expect(resolveAgentType("zalo")).toBe(AgentType.Dealer);
    expect(resolveAgentType("ZALO-SEP")).toBe(AgentType.Boss);
    expect(resolveAgentType("zalo-canhan")).toBe(AgentType.Personal);
    // Khoá phải khớp key trong CONFIG.channels: lệch tên = OperationsAgent không ai gọi tới.
    expect(resolveAgentType("van-hanh")).toBe(AgentType.Operations);
    expect(resolveAgentType("zalo-oa")).toBe(AgentType.Customer);
    expect(resolveAgentType("meta")).toBe(AgentType.SaleFacebook);
  });

  test("channel lạ → undefined (registry rơi về default, không đoán agent)", () => {
    expect(resolveAgentType("telegram")).toBeUndefined();
  });

  // Nhóm xác nhận đơn nằm trên CHÍNH kênh đại lý → phải tra theo (kênh, nhóm), không theo kênh.
  test("phòng chuyên dụng thắng bảng channel", () => {
    const rooms = xacNhanRoom("GROUP-XN");
    expect(rooms).toBeDefined();
    const list = rooms === undefined ? [] : [rooms];
    expect(resolveAgentType("zalo", "GROUP-XN", list)).toBe(AgentType.OrderConfirm);
  });

  test("nhóm khác trên cùng kênh vẫn về agent của kênh", () => {
    const room = xacNhanRoom("GROUP-XN");
    const list = room === undefined ? [] : [room];
    expect(resolveAgentType("zalo", "GROUP-KHAC", list)).toBe(AgentType.Dealer);
    // Chat 1-1 không có nhóm để tra.
    expect(resolveAgentType("zalo", undefined, list)).toBe(AgentType.Dealer);
  });

  test("thiếu env id nhóm → không có phòng chuyên dụng nào (fail-closed)", () => {
    expect(xacNhanRoom(undefined)).toBeUndefined();
    expect(xacNhanRoom("  ")).toBeUndefined();
    expect(resolveAgentType("zalo", "GROUP-XN", [])).toBe(AgentType.Dealer);
  });
});

// Khuôn STT/KQ: khớp là chạy thẳng, không hỏi model phán quyết (worker/intake.ts).
describe("khuôn tin phòng chuyên dụng", () => {
  const room = xacNhanRoom("GROUP-XN");
  if (room === undefined) throw new Error("xacNhanRoom phải dựng được với id hợp lệ");

  test("tin đăng ký thật của sale khớp, mọi biến thể STT", () => {
    for (const text of [
      "STT: 8 NVH ( đã kí rule)\n1, Tên KH: chị TRANG 94734",
      "Stt 2 :  BCL ( đã kí rule)\n1. Chị Trần Ửng : 66793",
      "Stt 1. HDZ ( đã kí rule)",
    ]) {
      expect(matchesTemplate(room, text)).toBe(true);
    }
  });

  test("tán gẫu KHÔNG khớp", () => {
    for (const text of ["ok em", "bác sĩ gọi chưa ạ", "hôm nay nhiều ca quá", "KQ: 94734 đã chốt"]) {
      expect(matchesTemplate(room, text)).toBe(false);
    }
  });

  test("nhóm hàng hoàn: tin đòi cước tag người khác vẫn khớp, agent vẫn là Warehouse", () => {
    const hangHoan = hangHoanRoom("GROUP-HH");
    if (hangHoan === undefined) throw new Error("hangHoanRoom phải dựng được với id hợp lệ");
    for (const text of [
      "Cho em thu cước đơn này vs nha mn @Chú Tài @Dì Ngà 65k",
      "cho em thu tiền cước đơn này",
      "cho e thu cuoc don nay",
    ]) {
      expect(matchesTemplate(hangHoan, text)).toBe(true);
    }
    for (const text of ["em đã thu cước rồi nhé", "10093412 hoàn về", "ok em"]) {
      expect(matchesTemplate(hangHoan, text)).toBe(false);
    }
    expect(resolveAgentType("zalo-kho", "GROUP-HH", [hangHoan])).toBe(AgentType.Warehouse);
    expect(hangHoanRoom(" ")).toBeUndefined();
  });

  test("phòng khai loại tin để model phán quyết đối chiếu", () => {
    expect(room.intakeKinds.length).toBeGreaterThan(0);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Orchestrator — sub-agent bên trong 1 root: chọn xong thì sub cầm TRỌN lượt (prompt + tool).
// ─────────────────────────────────────────────────────────────────────────────

const SUB_TOOL_NAME = "xem_bao_cao";
const SUB: SubAgent = {
  name: "bao_cao",
  description: "câu hỏi về báo cáo doanh số",
  prompt: "PROMPT_SUB",
  tools: [
    () => ({
      name: SUB_TOOL_NAME,
      description: "xem báo cáo",
      inputSchema: { type: "object", properties: {}, required: [] },
      run: () => Promise.resolve({ content: "ok" }),
    }),
  ],
};

const ROOT_WITH_SUB: RootAgentProfile = {
  agentType: "test_root",
  directOnly: false,
  prompt: "PROMPT_ROOT",
  memorySpec: customerSupportSpec,
  tools: COMMON_TOOLS,
  subAgents: [SUB],
};

/** Lượt LLM của orchestrator: chỉ trả về một tên. */
function routeTo(name: string): ScriptedTurn {
  return { stopReason: "end_turn", content: [{ type: "text", text: name }] };
}

const FINAL_TURN: ScriptedTurn = {
  stopReason: "end_turn",
  content: [{ type: "text", text: "xong" }],
};

describe("orchestrator (sub-agent)", () => {
  test("chọn được sub → sub cầm prompt + bộ tool của nó", async () => {
    const provider = new ScriptedProvider([routeTo("bao_cao"), FINAL_TURN]);
    const agent = buildRootAgent(ROOT_WITH_SUB, agentDeps(provider));

    expect(await agent.run({ identity: GUEST, history: HISTORY })).toEqual({
      status: "reply",
      text: "xong",
    });
    // Lượt 0 = định tuyến: không tool, không prompt agent.
    expect(provider.seen[0]?.tools).toEqual([]);
    // Lượt 1 = sub trả lời: prompt sub thay prompt root, tool cũng của sub.
    expect(systemText(provider.seen[1])).toContain("PROMPT_SUB");
    expect(systemText(provider.seen[1])).not.toContain("PROMPT_ROOT");
    expect(provider.seen[1]?.tools.map((t) => t.name)).toEqual([SUB_TOOL_NAME]);
  });

  test('trả "none" → root tự trả lời', async () => {
    const provider = new ScriptedProvider([routeTo("none"), FINAL_TURN]);
    await buildRootAgent(ROOT_WITH_SUB, agentDeps(provider)).run({
      identity: GUEST,
      history: HISTORY,
    });
    expect(systemText(provider.seen[1])).toContain("PROMPT_ROOT");
  });

  test("trả tên lạ → root tự trả lời (không đoán sub gần đúng)", async () => {
    const provider = new ScriptedProvider([routeTo("phong_ke_toan"), FINAL_TURN]);
    await buildRootAgent(ROOT_WITH_SUB, agentDeps(provider)).run({
      identity: GUEST,
      history: HISTORY,
    });
    expect(systemText(provider.seen[1])).toContain("PROMPT_ROOT");
  });

  test("tool MCP khai ở sub chỉ sub đó cầm — root không thừa hưởng", async () => {
    const drive: McpPort = {
      tools: (server) =>
        server === "drive"
          ? [{ server: "drive", name: "search", description: "tìm", inputSchema: { type: "object" } }]
          : [],
      call: () => Promise.resolve({ text: "", isError: false }),
    };
    const profile: RootAgentProfile = { ...ROOT_WITH_SUB, subAgents: [{ ...SUB, mcpServers: ["drive"] }] };

    const toSub = new ScriptedProvider([routeTo("bao_cao"), FINAL_TURN]);
    await buildRootAgent(profile, { ...agentDeps(toSub), mcp: drive }).run({ identity: GUEST, history: HISTORY });
    expect(toSub.seen[1]?.tools.map((t) => t.name)).toEqual([SUB_TOOL_NAME, "mcp__drive__search"]);

    const toRoot = new ScriptedProvider([routeTo("none"), FINAL_TURN]);
    await buildRootAgent(profile, { ...agentDeps(toRoot), mcp: drive }).run({ identity: GUEST, history: HISTORY });
    expect(toRoot.seen[1]?.tools.map((t) => t.name)).not.toContain("mcp__drive__search");
  });

  test("root không khai sub → KHÔNG tốn lượt LLM định tuyến nào", async () => {
    const provider = new ScriptedProvider([FINAL_TURN]);
    const noSub: RootAgentProfile = { ...ROOT_WITH_SUB, subAgents: undefined };
    await buildRootAgent(noSub, agentDeps(provider)).run({ identity: GUEST, history: HISTORY });
    expect(provider.seen).toHaveLength(1);
    expect(systemText(provider.seen[0])).toContain("PROMPT_ROOT");
  });
});
