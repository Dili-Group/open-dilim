// fee-reminder.ts — báo MỘT tin cho đúng đại lý chủ đơn: mã vận đơn này chưa thanh toán cước.
//
// Gửi tới nơi là XONG: không chờ trả lời, không nhắc lại, không báo kết quả về — nên không dùng
// workflows/ (việc treo). Khác announcement thường ở chỗ chỉ một nhóm nhận và câu chữ cố định, nên
// không có nháp và không cần duyệt.
//
// Nhóm nhận do SERVER tra từ mã vận đơn. Cố ý không có tham số "gửi vào nhóm nào": model đọc nhầm
// một câu là đòi tiền nhầm đại lý.

import type { CustomerRoom, CustomerRoomLookup } from "../auth/types.ts";
import { capForChannel } from "../broadcast/limits.ts";
import type { Broadcaster } from "../broadcast/types.ts";
import type { OrderOwnerPort } from "../operational/types.ts";
import { AGENT_SENDER_ID, type HistoryEntry } from "../types/index.ts";
import type { FeeReminderInput, FeeReminderOutcome, FeeReminderPort } from "./types.ts";

export interface FeeReminderDeps {
  readonly owners: OrderOwnerPort;
  readonly rooms: CustomerRoomLookup;
  /** Nhóm đã `/block` là nhóm vận hành cố ý tắt agent — gửi thẳng vào là đi vòng quyết định đó. */
  readonly isBlocked: (room: CustomerRoom) => Promise<boolean>;
  readonly dedupe: {
    firstSee(channel: string, msgId: string): Promise<boolean>;
    release(channel: string, msgId: string): Promise<void>;
  };
  readonly broadcaster: Broadcaster;
  readonly history: { append(entry: HistoryEntry): Promise<void> };
}

/** Kiện hoàn đuôi `DH` không có trong hệ vận hành; phần thân mã mới tra ra đại lý. */
const RETURN_SUFFIX = /DH$/;

const moneyFormat = new Intl.NumberFormat("vi-VN");

export function feeReminderText(trackingNumber: string, amount: number | undefined): string {
  const fee = amount === undefined ? "" : ` ${moneyFormat.format(amount)}đ`;
  return (
    `Dạ anh/chị ơi, có mã vận đơn ${trackingNumber} chưa thanh toán cước phí${fee} ạ. ` +
    "Anh/chị vào App thanh toán phần cước này để đơn hàng được tiếp tục xử lý giúp em nhé."
  );
}

export class FeeReminderService implements FeeReminderPort {
  constructor(private readonly deps: FeeReminderDeps) {}

  async remind(input: FeeReminderInput): Promise<FeeReminderOutcome> {
    const { trackingNumber, amount, nowMs, signal } = input;
    const owner = await this.deps.owners.ownerOf(trackingNumber.replace(RETURN_SUFFIX, ""), signal);
    if (owner === null) return { kind: "unknown_order" };

    const room = await this.deps.rooms.roomOf(owner.dealerId);
    if (room === undefined || (await this.deps.isBlocked(room))) return { kind: "no_room" };

    // Hai người cùng đòi một đơn, hay lượt bị giao lại → đại lý chỉ nhận một tin trong cửa sổ dedupe.
    const msgId = `nhac-cuoc:${trackingNumber}`;
    if (!(await this.deps.dedupe.firstSee(room.channel, msgId))) return { kind: "already_sent" };

    const text = capForChannel(room.channel, feeReminderText(trackingNumber, amount));
    try {
      await this.deps.broadcaster.send(
        {
          channel: room.channel,
          conversationId: room.groupId,
          isGroup: true,
          replyToSenderId: AGENT_SENDER_ID,
        },
        text,
      );
    } catch (err) {
      // Chưa tới tay ai → nhả dấu, nếu không lần gọi lại sẽ báo "đã nhắc" trong khi chưa nhắc.
      await this.deps.dedupe.release(room.channel, msgId);
      throw err;
    }

    // Để agent bên nhóm đại lý hiểu khi họ hỏi lại. Hỏng thì chỉ log: tin đã tới nơi rồi.
    try {
      await this.deps.history.append({
        conversationId: room.groupId,
        msgId: `${msgId}:${nowMs}`,
        senderId: AGENT_SENDER_ID,
        text,
        isGroup: true,
        role: "agent",
        ts: nowMs,
      });
    } catch (err) {
      console.error(`[fee-reminder] ghi history nhóm ${room.groupId} lỗi:`, err);
    }
    return { kind: "sent" };
  }
}
