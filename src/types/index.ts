// index.ts — type dùng chung xuyên tầng (ingest → broker → worker → broadcast).
// KHÔNG import tầng feature nào → không tạo cycle. Đây là đáy của đồ thị phụ thuộc.

/**
 * Nguồn sinh Envelope. `cron` KHÔNG qua gateway/ACK (scheduler dựng thẳng Envelope).
 * `distill` KHÔNG phải tin nhắn: worker nhận nó thì chỉ chạy chưng cất trí nhớ cho phòng rồi
 * thoát (worker/handler.ts) — ingest dựng khi thấy đổi người nói.
 * `proactive` = câu hỏi trong nhóm KHÔNG mention agent nhưng qua phễu proactive (src/proactive/):
 * không ai trả lời sau thời gian chờ → agent chủ động nhặt. Worker xử lý như tin thường
 * (senderId = người hỏi thật), chỉ khác agent được báo để trả lời kiểu "nhảy vào giúp".
 */
export type MessageSource = "channel" | "cron" | "distill" | "proactive";

/**
 * Mention entity từ payload channel (vd Zalo `mentions[]`). `uid` = id người/agent được nhắc.
 * LẤY TỪ ENTITY, không regex tên trong text (trùng tên / đổi tên → sai người).
 */
export type Mention = { uid: string };

/**
 * Bản tin đã chuẩn hóa — hợp đồng RA khỏi message-ingest, đi tiếp broker → worker → broadcast.
 * Chỉ dữ liệu chuẩn hóa: KHÔNG mang raw payload / secret. `senderId` CHƯA resolve vai — worker
 * làm ở bước AUTH (§5). `isGroup`/`addressedToAgent` chỉ đổi HÀNH VI, KHÔNG cấp quyền.
 */
export interface Envelope {
  readonly source: MessageSource;
  readonly channel: string;
  readonly msgId: string;          // idempotency + audit
  /**
   * Id phía client của tin (Zalo `cliMsgId`). Zalo đòi CẶP `msgId` + `cliMsgId` để quote-reply đúng
   * tin này — lưu lại từ giờ để sau bật quote không phải chờ dữ liệu. undefined = channel không có.
   */
  readonly cliMsgId?: string;
  readonly conversationId: string; // phòng: key state/history/order-lock
  readonly senderId: string;       // người gửi → worker resolve vai
  /**
   * Tên hiển thị channel gửi kèm (Zalo `dName`). CHỈ để gọi tên trong câu trả lời — KHÔNG dùng để
   * suy vai/quyền (người dùng tự đặt được), KHÔNG dùng để đoán giới tính hay tuổi.
   * undefined = payload không có → agent gọi theo vai.
   */
  readonly senderName?: string;
  readonly isGroup: boolean;
  readonly addressedToAgent: boolean; // kết quả trigger gate (§5 bước 2)
  /**
   * true = tin vào hàng đợi CHỈ vì nằm trong phòng chuyên dụng (không @agent, không /lệnh). Worker
   * phải hỏi model phán quyết xem đây có phải việc của phòng không TRƯỚC khi chạy agent
   * (worker/intake.ts). Đặt cờ ở ingest vì chỉ adapter biết tin có nhắm agent hay không.
   */
  readonly intentGate?: boolean;
  readonly text: string;
  /**
   * ẢNH đính kèm của tin này — link CDN do channel cấp. MỘT tin chỉ mang tối đa MỘT ảnh (webhook
   * gửi vậy), nên là field đơn, không phải mảng. Nội dung ảnh KHÔNG được đọc ở ingest: agent tự
   * gọi tool `xem_anh` khi cần (lazy), nên đây chỉ là con trỏ.
   *
   * URL đến TỪ WEBHOOK = untrusted: đã chặn ở adapter cho http(s), nhưng host chỉ được duyệt lúc
   * tải (allowlist CDN, xem vision/image-vision.ts). undefined = tin không kèm ảnh.
   */
  readonly imageUrl?: string;
  /**
   * FILE tài liệu đính kèm (PDF/Word/Excel/CSV...) — link CDN do channel cấp. Cùng luật với
   * `imageUrl`: một tin tối đa MỘT file, ingest KHÔNG mở nội dung, agent tự gọi tool `doc_file`
   * khi cần. Tin vừa có ảnh vừa có file là chuyện của channel, hai field độc lập nhau.
   *
   * URL đến TỪ WEBHOOK = untrusted: adapter đã chặn cho http(s), host chỉ được duyệt lúc tải
   * (allowlist CDN, xem doc/anydoc.ts). undefined = tin không kèm file tài liệu.
   */
  readonly fileUrl?: string;
  /** Tên file channel gửi kèm — để đoán định dạng và để gọi tên trong câu trả lời. */
  readonly fileName?: string;
  /**
   * true = tin là sticker/ảnh động, không mang chữ hay câu hỏi nào. Thiếu cờ thì tin sticker vào
   * context như tin TRỐNG, model tưởng mất nội dung và trả lời "em chưa thấy nội dung".
   */
  readonly sticker?: boolean;
  readonly mentions: readonly Mention[];
  readonly ts: number;             // event time (ms epoch)
}

/**
 * 1 lượt ghi vào history phòng (short-term, §7). Append MỌI tin tại ingest theo giờ nhận →
 * group đa speaker giữ đúng trình tự (không phụ thuộc lúc worker chạy).
 */
/** Ai nói lượt này: người dùng, hay chính agent (flash reply / lượt agent). Quyết định render. */
export type HistoryRole = "user" | "agent";

/**
 * senderId placeholder cho lượt agent trong history: `role="agent"` đã phân biệt vai, render lượt
 * agent bỏ qua senderId (không prefix speaker) → giá trị chỉ để lấp field bắt buộc.
 */
export const AGENT_SENDER_ID = "agent";

export interface HistoryEntry {
  readonly conversationId: string;
  readonly msgId: string;
  readonly senderId: string;
  /** Tên hiển thị lúc gửi (xem `Envelope.senderName`). Lưu theo tin: người ta đổi tên được. */
  readonly senderName?: string;
  readonly text: string;
  /** Ảnh đính kèm của tin (xem `Envelope.imageUrl`). Giữ trong history để lượt sau còn gọi lại được. */
  readonly imageUrl?: string;
  /** File tài liệu đính kèm (xem `Envelope.fileUrl`). Giữ theo tin, cùng lý do với `imageUrl`. */
  readonly fileUrl?: string;
  /** Tên file lúc gửi (xem `Envelope.fileName`). */
  readonly fileName?: string;
  /** Tin sticker/ảnh động (xem `Envelope.sticker`). */
  readonly sticker?: boolean;
  readonly isGroup: boolean;
  /** Người dùng gõ (ingest) hay agent trả (flash reply / lượt agent). Thiếu ở entry cũ → coi là user. */
  readonly role: HistoryRole;
  readonly ts: number;
}

/**
 * Bước trong life cycle §5 nơi lượt xử lý dừng. Có TÊN để log/audit phân biệt được hỏng ở AUTH
 * (không resolve nổi vai) với hỏng ở BROADCAST (kênh chết) — một `catch` chung nuốt hết thì hai
 * cái đó nhìn y hệt nhau.
 */
export type LifecycleStep = "auth" | "state" | "agent" | "broadcast";

/**
 * Kết quả 1 lượt worker chạy 1 Envelope (§1 "worker → emit AgentResult"). Union RỜI RẠC vì 4 kết
 * cục khác BẢN CHẤT, không phải "text + mấy cái cờ":
 *  - reply     : có text cho người dùng → broadcast (§5 bước 9).
 *  - suspended : chạm approval gate (§6) → pending_action đã lưu + yêu cầu duyệt đã phát bởi gate,
 *                worker THOÁT, lượt này KHÔNG có text trả. Chỉ mang `approvalId` — phần còn lại của
 *                pending_action nằm ở DB, không ai phía trên đọc.
 *  - ignored   : lượt CỐ Ý không xử lý (vd nhóm đã /block) — không lỗi, không trả lời. Tách khỏi
 *                `failed` để pool ack chứ không retry, và tách khỏi `reply` rỗng để log đọc ra lý do.
 *  - failed    : lượt hỏng, KHÔNG có text hợp lệ để gửi. Lỗi là GIÁ TRỊ, không phải exception →
 *                caller buộc phải narrow union trước khi chạm `.text`.
 */
export type AgentResult =
  | { readonly status: "reply"; readonly text: string }
  | { readonly status: "suspended"; readonly approvalId: string }
  | { readonly status: "ignored"; readonly reason: string }
  | { readonly status: "failed"; readonly step: LifecycleStep; readonly error: Error };
