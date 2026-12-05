// ingestor.ts — seam per-channel. Adapter sở hữu TRỌN việc platform-specific: verify chữ ký,
// parse shape, và quyết addressedToAgent (trigger gate). Gateway KHÔNG biết gì về platform.
//
// `isAddressed` = helper CHUNG cho case phổ biến (mention @agent / lệnh). Adapter gọi với
// agentUid riêng của nó — nhưng platform lạ có thể tự định nghĩa "addressed" khác (vd Telegram
// reply-to-bot) mà không phải dùng helper này.

import { parseCommand } from "../flash-command/registry.ts";
import type { Envelope, Mention } from "../types/index.ts";

/**
 * Tin có được phép GOM vào lượt sau (bị tin mới hơn cùng phòng đè), hay phải chạy đủ lượt riêng.
 * Cơ chế gom nằm ở `worker/burst.ts`.
 *
 * `/lệnh` KHÔNG bao giờ bị đè và cũng không đè ai: người dùng gõ tay một side-effect (bind/duyệt/
 * lịch), nuốt lệnh là mất đúng việc họ yêu cầu. Envelope không do người gõ (`cron`, `distill`)
 * cũng không có burst nào để gom.
 *
 * Tin `intentGate` (phòng chuyên dụng, chưa biết có phải việc của phòng không) cũng KHÔNG gom: gom
 * theo PHÒNG, mà nhóm đông sale thì câu "ok em" của người B 1 giây sau sẽ đè mất tin đăng ký của
 * người A — rồi lượt của B bị phán "tán gẫu" và bỏ, tin của A mất im lặng.
 *
 * HAI đầu phải dùng đúng một hàm này — ingest đặt vạch, worker soi vạch. Lệch nhau là hoặc bỏ tin
 * (bị một `/lệnh` đè), hoặc gom hụt.
 */
export function isSupersedable(envelope: Envelope): boolean {
  return (
    envelope.source === "channel" &&
    envelope.intentGate !== true &&
    parseCommand(envelope.text) === null
  );
}

/** Phần adapter parse ra. Chỉ `source` (=channel) do gateway gắn khi dựng Envelope. */
export type ParsedMessage = Omit<Envelope, "source">;

/** Một tin NGƯỜI (nhân viên) gửi cho khách thẳng từ tài khoản của kênh — không qua agent. */
export interface HumanReply {
  readonly channel: string;
  /** Thread của khách — cùng giá trị với `conversationId` của tin khách gửi tới. */
  readonly threadId: string;
}

export interface Ingestor {
  readonly channel: string;
  /**
   * Verify chữ ký webhook (transport auth). false → 401, KHÔNG parse.
   * `rawBody` = body THÔ (chưa JSON.parse) để tính HMAC đúng byte.
   */
  verify(headers: Headers, rawBody: string): boolean;
  /** 1 webhook có thể gói NHIỀU event → mảng. Bỏ event không phải tin nhắn (trả []). */
  parse(payload: unknown): ParsedMessage[];
  /**
   * Bắt tay GET lúc đăng ký webhook (Meta: `hub.verify_token` → echo `hub.challenge`). Trả chuỗi
   * phải echo, null = từ chối (403). Platform không bắt tay kiểu này thì không khai → GET 405.
   */
  handshake?(params: URLSearchParams): string | null;
  /** Opt-in cho `POST /webhook/:channel/setting` (tắt/bật reply theo thread). Không khai = 404. */
  readonly supportsThreadSettings?: true;
  /**
   * Tin người gửi từ tài khoản kênh (vd echo Messenger không mang dấu agent). Thread nào agent đã
   * trả lời mà có người nhảy vào → gateway tắt reply thread đó để agent không nói chen. Không khai
   * = kênh không phát hiện được người tiếp quản.
   */
  parseHumanReplies?(payload: unknown): HumanReply[];
}

/**
 * Trigger gate phổ biến (§5 bước 2). Direct luôn nhắm agent. Group: chỉ khi /lệnh hoặc
 * @agent — còn lại nuốt vào history làm ngữ cảnh (chống spam + tốn LLM). Thuần, không I/O.
 */
export function isAddressed(
  isGroup: boolean,
  text: string,
  mentions: readonly Mention[],
  agentUid: string,
): boolean {
  if (!isGroup) return true;
  if (parseCommand(text) !== null) return true;
  return mentions.some((m) => m.uid === agentUid);
}
