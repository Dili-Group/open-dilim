// zalo.ts — Broadcaster thật cho kênh Zalo: POST /send lên bridge nội bộ (cùng bridge với typing).
// Map BroadcastTarget → body bridge: threadId = conversationId (adapter ingest đã set group→idTo,
// direct→uidFrom), threadType = isGroup ? "group" : "user".
//
// KHÁC ZaloTypingSender: gửi hỏng phải THROW. Typing là tín hiệu cosmetic nên nuốt được, còn đây
// là câu trả lời — nuốt lỗi = người dùng ngồi chờ mãi mà worker báo "xong".

import type { ZaloBridgeConfig } from "../config.ts";
import type { Broadcaster, BroadcastTarget, OutboundMedia, QuotedMessage } from "./types.ts";

// Header auth service-to-service với bridge. Sai/thiếu → bridge trả 401.
const BRIDGE_AUTH_HEADER = "x-dilim-zalo-bridge";
const SEND_PATH = "/send";
// Bridge chỉ có MỘT endpoint media là /send-image (không có /send-file). Handler đó fetch URL
// bất kỳ, đặt tên file theo đuôi URL rồi attach qua zca-js sendMessage — file thường (xlsx, pdf…)
// đi qua vẫn được, miễn URL có đuôi file. URL không đuôi sẽ bị fallback thành image.png.
const MEDIA_PATH = "/send-image";
// Gửi tin nặng hơn typing (bridge phải gọi Zalo) → cho rộng hơn, nhưng vẫn có trần để lượt hỏng
// không giữ worker slot vô hạn.
const TIMEOUT_MS = 15_000;
// Gửi ảnh: bridge tải ảnh về (tự cho tới 15s) RỒI mới upload lên Zalo. Cắt sớm hơn nó là bên này
// tưởng hỏng và gửi lại trong khi bridge vẫn gửi xong → người nhận thấy tin hai lần.
const MEDIA_TIMEOUT_MS = 45_000;

export class ZaloBroadcaster implements Broadcaster {
  private readonly baseUrl: string;
  private readonly secret: string;

  constructor(config: ZaloBridgeConfig) {
    this.baseUrl = config.baseUrl.replace(/\/$/, "");
    this.secret = config.secret;
  }

  async send(target: BroadcastTarget, text: string): Promise<void> {
    // Group + có tên hiển thị → prepend "@Tên " và gửi mention trỏ đúng token đó. Mention chỉ
    // highlight khi offset khớp "@Tên hiển thị" — sai offset thì Zalo gửi text trơn và KHÔNG báo
    // lỗi → thiếu tên (announcement, cron cũ, payload không mang dName) thì gửi text trơn có
    // chủ đích thay vì đoán.
    const name = target.replyToSenderName;
    const body: Record<string, unknown> =
      !target.isGroup || name === undefined || name === ""
        ? { message: text }
        : {
            message: `@${name} ${text}`,
            mentions: [{ pos: 0, len: `@${name}`.length, uid: target.replyToSenderId }],
          };
    const quote = toBridgeQuote(target.quote);
    if (quote === undefined) {
      await this.post(SEND_PATH, target, body);
      return;
    }
    try {
      await this.post(SEND_PATH, target, { ...body, quote });
    } catch (err) {
      // Quote là trang trí, câu trả lời mới là hàng. Zalo từ chối trích (tin gốc đã thu hồi, quá
      // cũ…) thì gửi lại trơn — throw ở đây thì broker giao lại lượt và hỏng y hệt mãi.
      console.warn(`[broadcast:zalo] gửi kèm quote hỏng, gửi lại không quote:`, err);
      await this.post(SEND_PATH, target, body);
    }
  }

  async sendMedia(target: BroadcastTarget, media: OutboundMedia): Promise<void> {
    // Bridge nhận `imageUrl` (không phải `url`) — tên field giữ theo hợp đồng /send-image
    // dù nội dung có thể là file thường.
    const body = {
      imageUrl: media.url,
      ...(media.caption === undefined ? {} : { caption: media.caption }),
    };
    await this.post(MEDIA_PATH, target, body, MEDIA_TIMEOUT_MS);
  }

  private async post(
    path: string,
    target: BroadcastTarget,
    body: Record<string, unknown>,
    timeoutMs: number = TIMEOUT_MS,
  ): Promise<void> {
    const threadType = target.isGroup ? "group" : "user";
    const res = await fetch(`${this.baseUrl}${path}`, {
      method: "POST",
      headers: {
        [BRIDGE_AUTH_HEADER]: this.secret,
        "content-type": "application/json",
      },
      body: JSON.stringify({ threadId: target.conversationId, threadType, ...body }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) {
      // Body lỗi của bridge là `{ ok:false, error }` — kèm vào message để log biết Zalo từ chối
      // vì gì. Đọc hỏng cũng không được che mất status.
      const detail = await res.text().catch(() => "");
      throw new Error(
        `[broadcast:zalo] bridge trả ${res.status} (${threadType}/${target.conversationId})${
          detail === "" ? "" : `: ${detail}`
        }`,
      );
    }
  }
}

/**
 * Field `quote` theo hợp đồng bridge /send. Bridge trả 400 khi thiếu field nào, kể cả `content`
 * rỗng — tin chỉ có ảnh/sticker không có chữ để hiện trong khung trích → bỏ quote, gửi trơn.
 */
function toBridgeQuote(quote: QuotedMessage | undefined): Record<string, unknown> | undefined {
  if (quote === undefined || quote.text.trim() === "") return undefined;
  return {
    msgId: quote.msgId,
    cliMsgId: quote.cliMsgId,
    content: quote.text,
    uidFrom: quote.senderId,
    ts: quote.ts,
  };
}
