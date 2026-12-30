// types.ts — hợp đồng tầng agents. File LÁ: registry.ts và roots/* cùng import từ đây nên không
// tạo cycle (contract ← root agent ← registry).

import type { AnnouncePort, FeeReminderPort } from "../announcements/types.ts";
import type { OutboundMedia } from "../broadcast/types.ts";
import type { Effort } from "../config.ts";
import type { LLMProvider } from "../llm/types.ts";
import type { McpPort } from "../mcp/types.ts";
import type { Identity } from "../flash-command/types.ts";
import type {
  CustomerZaloLinkPort,
  DailyPort,
  DealerPort,
  DiscountPort,
  InternalOrdersPort,
  InventoryCountPort,
  OrderConfirmPort,
  OrderPort,
  PoscakePort,
  RetailPricingPort,
} from "../operational/types.ts";
import type { PendingNotice } from "../context/pending-block.ts";
import type { TurnSpeaker } from "../context/speaker-block.ts";
import type { WorkflowPort } from "../workflows/service.ts";
import type { RoomRef } from "../workflows/types.ts";
import type { AgentResult, HistoryEntry } from "../types/index.ts";
import type { ProactiveJudgeSpec } from "../proactive/judge-spec.ts";
import type { DistillSpec, MemoryRecall, MemoryScope } from "../state/types.ts";
import type { SkillRegistry } from "../skills/registry.ts";
import type { ToolFactory } from "../tools/types.ts";
import type { DocPort } from "../doc/types.ts";
import type { JudgePort } from "../judge/types.ts";
import type { VisionPort } from "../vision/types.ts";
// Nhập THẲNG từ meter.ts, không qua usage/index.ts: index kéo theo budget.ts, mà budget.ts đọc
// AgentType từ chính file này → vòng lặp import.
import type { UsageMeter } from "../usage/meter.ts";

/**
 * Whitelist root agent. Router (router.ts) chỉ được trả giá trị trong đây — chuỗi tự do lọt vào
 * registry là route mù. Thêm nghiệp vụ = thêm 1 hằng ở đây + 1 profile ở roots/ + 1 dòng register.
 */
export const AgentType = {
  Operations: "operations",
  Dealer: "dealer",
  Personal: "personal",
  Boss: "boss",
  Warehouse: "warehouse",
  /** Khách lẻ nhắn vào Official Account — người nhắn CHƯA được xác thực. */
  Customer: "customer",
  /**
   * Thư ký sổ của NHÓM XÁC NHẬN ĐƠN (BS Sơn). Chọn theo (kênh, id nhóm) chứ không theo kênh:
   * nhóm này nằm trên chính tài khoản Zalo đại lý — xem agents/dedicated-rooms.ts.
   */
  OrderConfirm: "xac-nhan-don",
  /**
   * Khách lẻ nhắn Facebook Page (Messenger) — người nhắn CHƯA được xác thực, như Customer. Khác
   * Customer ở đích: gom đủ thông tin lên đơn rồi dừng cho nhân viên lên đơn, thay vì xin số bàn giao.
   */
  SaleFacebook: "sale-facebook",
  /**
   * Ghi số KIỂM KHO từ ảnh bảng kiểm kho gửi vào NHÓM BÁO TỒN. Chọn theo (kênh, id nhóm) như
   * OrderConfirm — nhóm này nằm trên tài khoản Zalo kho, cạnh nhóm hàng hoàn của agent Warehouse.
   */
  InventoryCount: "kiem-kho",
} as const;
export type AgentType = (typeof AgentType)[keyof typeof AgentType];

/** Config con agent cần (subset của CONFIG) — narrow để test khỏi dựng full Config. */
export interface AgentConfig {
  readonly maxTokens: number;
  readonly effort: Effort;
  readonly agentMaxIterations: number;
}

/** Mọi thứ root agent cần, dựng 1 lần ở bootstrap. */
export interface AgentDeps {
  readonly provider: LLMProvider;
  readonly config: AgentConfig;
  /** Catalog skill vào system prompt + backing cho tool use_skill. */
  readonly skills: SkillRegistry;
  /** Cổng CHỈ-ĐỌC (đường ghi memory là distiller chạy ngầm sau lượt, không phải việc của agent). */
  readonly memory?: MemoryRecall;
  /** Cổng đọc đơn hàng cho tool tra đơn. undefined = chưa nối → tool trả lỗi nghiệp vụ, không chặn boot. */
  readonly orders?: OrderPort;
  /** Cổng đọc hồ sơ đại lý cho tool tra bậc chiết khấu. undefined = chưa nối → tool trả lỗi nghiệp vụ. */
  readonly dealer?: DealerPort;
  /** Cổng bậc chiết khấu (đọc danh mục + GHI lệnh nâng bậc). undefined = chưa nối → tool trả lỗi. */
  readonly discount?: DiscountPort;
  /** Cổng đọc sổ ngày cho tool báo cáo cuối ngày. undefined = chưa nối → tool trả lỗi nghiệp vụ. */
  readonly daily?: DailyPort;
  /**
   * Cổng đọc sổ xuất kho / hoá đơn MISA TOÀN HỆ THỐNG (không gắn đại lý) cho agent nội bộ.
   * undefined = chưa nối → tool trả lỗi nghiệp vụ.
   */
  readonly internal?: InternalOrdersPort;
  /** Cổng nạp tài khoản PosCake của đại lý (Shop ID + API Key). undefined = chưa nối → tool trả lỗi. */
  readonly poscake?: PoscakePort;
  /** Cổng đọc ảnh đính kèm cho tool `xem_anh`. undefined = chưa nối → tool trả lỗi nghiệp vụ. */
  readonly vision?: VisionPort;
  /** Cổng đọc file tài liệu đính kèm cho tool `doc_file`. undefined = chưa nối → tool trả lỗi. */
  readonly doc?: DocPort;
  /**
   * Cổng TOOL NGOÀI qua giao thức MCP. undefined = chưa khai server nào → agent nào khai
   * `mcpServers` cũng chỉ đơn giản không có tool đó, không phải lỗi.
   */
  readonly mcp?: McpPort;
  /** Cổng việc-chờ-trả-lời (§6) cho tool mở/đóng việc treo. undefined = chưa nối → tool trả lỗi. */
  readonly workflow?: WorkflowPort;
  /**
   * Cổng PHÁT TIN CHUNG tới mọi nhóm đại lý (kho báo hết hàng). Chỉ có đường XIN phát — quyết
   * định duyệt nằm ở `AnnounceApprovalPort`, cổng đó KHÔNG đi qua agent. undefined = chưa nối.
   */
  readonly announce?: AnnouncePort;
  /** Cổng nhắc cước cho tool `nhac_cuoc`. undefined = chưa nối → tool trả lỗi nghiệp vụ. */
  readonly feeReminder?: FeeReminderPort;
  /** Cổng GẮN zalo user id vào hồ sơ khách cho tool `ghi_nhan_khach`. undefined = chưa nối. */
  readonly customerZalo?: CustomerZaloLinkPort;
  /** Cổng SỔ XÁC NHẬN ĐƠN (nhóm BS Sơn). undefined = chưa nối → tool trả lỗi nghiệp vụ. */
  readonly orderConfirm?: OrderConfirmPort;
  /** Cổng BÁO GIÁ LẺ cho tool `tra_gia_le`. undefined = chưa nối → tool trả lỗi nghiệp vụ. */
  readonly retailPricing?: RetailPricingPort;
  /** Cổng GHI SỐ KIỂM KHO cho tool `ghi_ton_kho`. undefined = chưa nối → tool trả lỗi nghiệp vụ. */
  readonly inventoryCount?: InventoryCountPort;
  /**
   * Model PHÁN QUYẾT (Jev) cho root khai `subRouting`: chọn sub bằng một câu hỏi `choice` có phân
   * phối xác suất thay cho lượt LLM sinh tên. undefined = thiếu JEV_API_KEY → root đó rơi về bộ
   * định tuyến LLM như cũ, không chặn boot.
   */
  readonly judge?: JudgePort;
}

export interface AgentRunInput {
  readonly identity: Identity;
  readonly history: readonly HistoryEntry[];
  /**
   * Vai/tên của MỌI người có mặt trong `history`, theo senderId — worker resolve, agent chỉ chuyển
   * tiếp vào prefix từng tin. Không có = mọi tin in vai `?` (vẫn chạy, chỉ kém ngữ cảnh).
   */
  readonly speakers?: ReadonlyMap<string, TurnSpeaker>;
  /** Bản tóm phần hội thoại đã trôi khỏi `history` — worker đọc, agent chỉ chuyển tiếp. */
  readonly summary?: string;
  /** Do worker cấp — agent KHÔNG tự derive (derive sai = rò memory sang khách khác). */
  readonly memoryScope?: MemoryScope;
  /**
   * Đại lý sở hữu PHÒNG (worker tra từ group_map). Tool nghiệp vụ chặn phạm vi theo đây, không
   * theo identity người gõ. undefined = chat 1-1 hoặc phòng chưa `/ketnoi-daily`.
   */
  readonly roomCustomerId?: string;
  /**
   * NHÓM của lượt này (kênh + id nhóm) — do worker cấp, agent KHÔNG tự derive. Việc treo liên
   * nhóm (§6) neo vào đây: nhóm hỏi là nhóm này, và chỉ nhóm ĐƯỢC hỏi mới đóng được việc.
   * undefined = chat 1-1 (không có nhóm để neo việc).
   */
  readonly room?: RoomRef;
  /**
   * Việc nhóm này đang được hỏi mà chưa trả lời (§6) — worker tra, agent chỉ chuyển tiếp vào
   * ngữ cảnh. Nhờ khối này mà câu trả lời đến sau 2 ngày vẫn khớp được việc (xem
   * context/pending-block.ts).
   */
  readonly pending?: readonly PendingNotice[];
  /**
   * Lượt này do PHỄU PROACTIVE đánh thức (Envelope source `proactive`): người hỏi không mention
   * agent, không ai trả lời. Agent gắn `profile.proactive.turnNote` vào prompt nền để đổi giọng
   * "nhảy vào giúp". Worker chỉ chuyển cờ — nội dung note thuộc về profile của agent.
   */
  readonly proactive?: boolean;
  /** Nhịp báo "đang xử lý" về kênh mỗi bước loop. Worker bind sẵn target; agent chỉ gọi. */
  readonly onStep?: () => Promise<void>;
  /**
   * Gửi 1 tin "đang làm việc X" giữa lượt (trước khi chạy tool chậm — xem `Tool.announce`).
   * Tách khỏi `onStep`: onStep là tín hiệu typing cosmetic, đây là TIN NHẮN thật gửi vào phòng.
   */
  readonly onAnnounce?: (text: string) => Promise<void>;
  /**
   * Gửi media (ảnh) vào cuộc trò chuyện giữa lượt — worker bind sẵn target, agent chỉ chuyền xuống
   * tool (`ToolContext.sendMedia`). Tách khỏi `onAnnounce` vì đây là nội dung trả lời thật, kênh
   * nào tắt tin báo tiến trình vẫn phải gửi được ảnh.
   */
  readonly onSendMedia?: (media: OutboundMedia) => Promise<void>;
  /**
   * Bộ cộng token của lượt — WORKER cấp, agent chỉ chuyền xuống loop/sub-router rồi worker đọc
   * lại sau lượt. Là object khả biến (không phải giá trị trả về) để không phải đổi kiểu trả của
   * `run` chỉ vì mang thêm một con số.
   *
   * undefined = không đo (chưa nối tầng usage) → lượt vẫn chạy bình thường.
   */
  readonly meter?: UsageMeter;
  readonly signal?: AbortSignal;
}

export interface RootAgent {
  readonly agentType: string;
  /**
   * Agent CHỈ xử lý 1-1 (không phục vụ group). Worker dựa cờ này để bỏ qua group MemoryScope:
   * không có phòng thì không có chỗ gắn fact, không đọc/ghi trí nhớ theo phòng.
   */
  readonly directOnly: boolean;
  /** Policy chưng cất trí nhớ CỦA agent này — bộ chưng cất tuỳ agent, không chung một kiểu. */
  readonly memorySpec: DistillSpec;
  /**
   * KHÔNG reject: lỗi trong lượt trả `{status:"failed"}`, chạm approval gate (§6) trả
   * `{status:"suspended"}`. Worker dựa hợp đồng này để không phải bọc catch mọi thứ.
   */
  run(input: AgentRunInput): Promise<AgentResult>;
}

/**
 * Nhánh chuyên môn BÊN TRONG một root agent (§4: root chọn theo domain/vai, sub chọn theo TASK).
 * Sub thay prompt + bộ tool của root cho trọn lượt, KHÔNG chạy loop lồng loop: chọn xong thì sub
 * là người trả lời. Không có sub nào khớp → root tự trả lời.
 *
 * Sub KHÔNG khai memorySpec/directOnly: trí nhớ và phạm vi phòng thuộc về ROOT (cùng một hội
 * thoại), sub chỉ đổi cách xử lý lượt.
 */
export interface SubAgent {
  /** Định danh sub trong root — orchestrator trả đúng chuỗi này. */
  readonly name: string;
  /** Mô tả CHO ORCHESTRATOR ĐỌC: khi nào chọn sub này. Viết như mô tả tool. */
  readonly description: string;
  /** System prompt thay cho prompt root khi sub cầm lượt. */
  readonly prompt: string;
  readonly tools: readonly ToolFactory[];
  /**
   * Server MCP sub này được dùng tool — KHÔNG thừa kế `mcpServers` của root: sub cố ý bớt tool
   * (vd khiếu nại không thẩm định ảnh) mà tự nhận tool ngoài của root là phá đúng chỗ bớt đó.
   * Thiếu/rỗng = không có tool ngoài nào.
   */
  readonly mcpServers?: readonly string[];
}

/**
 * Định tuyến sub bằng model phán quyết. Root là một LỰA CHỌN THẬT có mô tả, không phải "none":
 * tài liệu Jev ghi option "none of the above" chấm kém, mà đường root lại là đường của phần lớn
 * tin (việc chính của kênh) — nó cần được mô tả rõ như mọi nhánh.
 */
export interface SubRoutingSpec {
  /** Nhánh "root tự trả lời". Tên không được trùng tên sub nào. */
  readonly rootRoute: { readonly name: string; readonly description: string };
  /**
   * Xác suất tối thiểu của SUB được chọn; thấp hơn → root. Root là đường an toàn: định tuyến sai
   * sang sub là trả lời bằng prompt khác, còn về root thì tệ nhất là thiếu luật chuyên sâu.
   */
  readonly minProbability: number;
}

/**
 * Luật câu trả lời kiểm được BẰNG CODE, chạy trên bản model soạn xong, trước khi gửi. Luật nằm ở
 * prompt thì model vẫn có lúc quên, và mỗi lần tái phát lại phải sửa rải rác skill + tool +
 * prompt. Check bắt chắc chắn, rồi nhắn model sửa đúng chỗ (xem loop.ts).
 *
 * Chỉ khai luật bắt được không mơ hồ bằng chữ. Luật cần hiểu ý (xưng hô theo cặp…) để ở prompt.
 */
export interface ReplyCheck {
  /** Tên để log khi vi phạm — log tên, KHÔNG log nội dung câu trả lời. */
  readonly name: string;
  /** Trả lý do vi phạm (model đọc để sửa), hoặc undefined nếu câu trả lời đạt. */
  check(reply: string): string | undefined;
}

/**
 * Khai báo một root agent — DATA, không phải code. Bộ máy chạy lượt nằm ở `buildRootAgent`
 * (runtime/build-agent.ts) và dùng chung cho mọi agent: thêm agent = thêm 1 file data ở roots/, không
 * copy-paste vòng assemble-context → orchestrate → loop.
 */
export interface RootAgentProfile {
  readonly agentType: string;
  /** Xem `RootAgent.directOnly`. */
  readonly directOnly: boolean;
  /** Persona + nhiệm vụ, làm prompt nền cho context assembler. */
  readonly prompt: string;
  readonly memorySpec: DistillSpec;
  readonly tools: readonly ToolFactory[];
  /**
   * Tên server MCP (khớp `name` trong MCP_SERVERS) mà agent này được dùng tool. Thiếu/rỗng =
   * KHÔNG thấy tool ngoài nào — mặc định đóng, dù server đã nối được.
   *
   * Khai ở ROOT chứ không ở từng sub-agent: sub-agent đổi prompt và bộ tool nghiệp vụ, nhưng
   * "agent này được nói chuyện với hệ thống ngoài nào" là tính chất của cả lượt.
   */
  readonly mcpServers?: readonly string[];
  /** Rỗng/thiếu = root tự xử lý mọi lượt, KHÔNG tốn lượt LLM định tuyến nào. */
  readonly subAgents?: readonly SubAgent[];
  /**
   * Chọn sub bằng model phán quyết (runtime/judge-router.ts) thay cho lượt LLM. Thiếu = bộ định
   * tuyến LLM như cũ. Chỉ có tác dụng khi `subAgents` không rỗng và bootstrap nối `judge`.
   */
  readonly subRouting?: SubRoutingSpec;
  /**
   * Phễu PROACTIVE (src/proactive/): nhặt câu hỏi trong nhóm không mention agent mà không ai
   * trả lời. Thiếu = agent KHÔNG dùng phễu — mặc định đóng, giống `mcpServers`. Mỗi agent tự
   * khai trigger/tiêu chí/giọng của mình; engine phễu dùng chung, không rẽ nhánh theo agentType.
   */
  readonly proactive?: ProactiveSpec;
  /**
   * Luật câu trả lời kiểm bằng code trước khi gửi. Thiếu/rỗng = gửi thẳng như cũ. Khai ở ROOT vì
   * luật thuộc về người đọc của kênh (nhóm có bác sĩ, khách lẻ…), sub nào cầm lượt cũng phải theo.
   */
  readonly replyChecks?: readonly ReplyCheck[];
  /**
   * Câu gửi thẳng, KHÔNG gọi LLM, khi lượt là mở đầu chưa rõ ý — khách chỉ gửi sticker, ảnh không
   * chữ hay câu chào trống, và agent chưa nói gì gần đây (runtime/unclear-opening.ts). Để model tự
   * xử lý thì nó soi ảnh, đoán khách muốn gì rồi trả lời chuyện khách chưa hỏi.
   * Thiếu = mọi lượt đều qua model như cũ.
   */
  readonly unclearOpeningReply?: string;
}

/**
 * Sentinel model trả về để TỪ CHỐI một lượt proactive. Trước đây turnNote bảo "im lặng = trả
 * lời chuỗi rỗng" — model tuân thủ nửa vời, viết literal "Chuỗi rỗng — [giải thích]" và câu đó
 * lọt ra phòng thật. Bắt trả đúng chuỗi cố định thì model theo được, và worker nuốt trọn cả khi
 * model lỡ kèm giải thích phía sau sentinel.
 */
export const PROACTIVE_DECLINE = "[BO-QUA]";

/**
 * Config phễu proactive CỦA MỘT agent — DATA thuần, engine đọc ở hai chỗ: ingest (tầng 0) và
 * poller (tầng 1-3). Xem docs thiết kế phễu trong src/proactive/.
 */
export interface ProactiveSpec {
  /**
   * Tầng 2: agent này làm được việc gì, và ngưỡng nào thì nhảy vào (proactive/judge.ts chấm bằng
   * model phán quyết có kiểu). Thay cho danh sách regex trước đây — regex đo từ ngữ, thứ cần đo
   * là ý định, và regex không trả ra con số nào để biết mình đang sai bao nhiêu.
   */
  readonly judge: ProactiveJudgeSpec;
  /**
   * Tầng 1: chờ người thật trả lời bao lâu trước khi agent nhặt. Đến hạn mà trong phòng đã có
   * NGƯỜI KHÁC lên tiếng sau câu hỏi → coi như có người lo, agent đứng ngoài.
   */
  readonly waitMs: number;
  /**
   * Tầng 3: chỉ dẫn gắn thêm vào system prompt của LƯỢT proactive (giọng "nhảy vào giúp",
   * trả lời ngắn, nhắc @mention lần sau). Lượt thường không mang khối này.
   */
  readonly turnNote: string;
  /** Trần lượt proactive mỗi phòng mỗi giờ — chống spam khi nhóm bàn tán sôi nổi. */
  readonly maxPerRoomPerHour: number;
  /**
   * Chỉ nhặt trong phòng ĐÃ XÁC THỰC (đã bind chủ phòng, vd `/ketnoi-daily`). Agent phục vụ
   * theo phòng-của-khách (dealer) bật cờ này: phòng chưa bind thì tool nghiệp vụ không có phạm
   * vi dữ liệu, agent nhảy vào cũng không giúp được gì. Thiếu/false = không đòi.
   */
  readonly requireBoundGroup?: boolean;
}
