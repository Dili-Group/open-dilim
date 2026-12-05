// messenger.ts — Broadcaster cho kênh Facebook Page: gọi Send API của Graph API v26.0.
//
// Auth: Page Access Token (env, dài hạn) qua header Authorization — không nhét vào query để URL
// lỡ lọt vào log lỗi cũng không kèm token. KHÔNG BAO GIỜ log giá trị token.
// Chỉ chat 1-1: Messenger không có nhóm ở luồng này → `isGroup` = true là lỗi lập trình, throw.
//
// Cửa sổ 24h: `messaging_type: RESPONSE` chỉ hợp lệ trong 24h kể từ tin cuối của khách. Agent luôn
// trả lời ngay sau tin khách nên nằm trong cửa sổ; tin chủ động ngoài cửa sổ cần message tag —
// chưa làm ở đây.

import type { Broadcaster, BroadcastTarget, OutboundMedia } from "./types.ts";

const SEND_URL = "https://graph.facebook.com/v26.0/me/messages";
/**
 * Dấu gắn vào MỌI tin agent gửi (`message.metadata`). Meta trả nguyên chuỗi này trong echo, nên
 * ingest phân biệt được echo của agent với tin nhân viên gõ từ inbox page (echo không có dấu).
 */
export const AGENT_MESSAGE_METADATA = "dilim-agent";
/** Gửi tin gọi ra Meta → cho rộng, nhưng vẫn có trần để lượt hỏng không giữ slot. */
const TIMEOUT_MS = 15_000;
const MAX_ERROR_BODY = 300;
/** Tải ảnh về để upload: cùng trần thời gian với một lời gọi Send API. */
const MEDIA_DOWNLOAD_TIMEOUT_MS = 15_000;
/**
 * Trần byte tải về. Meta nhận ảnh tới 25MB, nhưng ảnh sản phẩm/QR chỉ vài trăm KB — file to hơn
 * trần này là URL trỏ nhầm thứ khác, không đáng giữ cả file trong RAM worker.
 */
const MAX_MEDIA_BYTES = 8 * 1024 * 1024;

export class MessengerBroadcaster implements Broadcaster {
  constructor(private readonly pageAccessToken: string) {}

  async send(target: BroadcastTarget, text: string): Promise<void> {
    await this.#post(target, { text });
  }

  /**
   * Media đi ba nấc, nấc sau chỉ khi nấc trước hỏng:
   *   1. Tự tải byte về rồi UPLOAD lên Send API (multipart `filedata`). Nấc chính vì Meta tự tải
   *      URL hay bị chủ ảnh chặn: ảnh Drive public trả `(#100) Không tải lên được` (subcode
   *      2018007) cho Meta, trong khi server mình tải cùng URL vẫn ra ảnh.
   *   2. Attachment trỏ URL — Meta tự tải. Giữ làm nấc dự phòng: QR SePay chạy được đường này.
   *   3. Gửi link dạng text: khách vẫn mở được, hơn là làm cả lượt thành failed sau khi họ đã
   *      nhận phần chữ.
   */
  async sendMedia(target: BroadcastTarget, media: OutboundMedia): Promise<void> {
    assertDirect(target);
    const delivered = await this.#sendAttachment(target, media);
    if (!delivered) {
      const caption = media.caption === undefined ? "" : `${media.caption}\n`;
      await this.#post(target, { text: `${caption}${media.url}` });
      return;
    }
    if (media.caption !== undefined && media.caption !== "") {
      await this.#post(target, { text: media.caption });
    }
  }

  /** Nấc 1 rồi nấc 2. false = cả hai hỏng, caller hạ xuống link text. */
  async #sendAttachment(target: BroadcastTarget, media: OutboundMedia): Promise<boolean> {
    try {
      await this.#upload(target, media);
      return true;
    } catch (err) {
      console.warn("[broadcast:messenger] upload media hỏng, thử gửi theo URL:", err);
    }
    try {
      await this.#post(target, {
        attachment: { type: media.type, payload: { url: media.url, is_reusable: false } },
      });
      return true;
    } catch (err) {
      console.warn("[broadcast:messenger] gửi media theo URL hỏng, hạ xuống link text:", err);
      return false;
    }
  }

  async #upload(target: BroadcastTarget, media: OutboundMedia): Promise<void> {
    const file = await downloadMedia(media);
    const form = new FormData();
    form.set("recipient", JSON.stringify({ id: target.conversationId }));
    form.set("messaging_type", "RESPONSE");
    form.set(
      "message",
      JSON.stringify({
        attachment: { type: media.type, payload: { is_reusable: false } },
        metadata: AGENT_MESSAGE_METADATA,
      }),
    );
    form.set("filedata", file, fileNameOf(file.type, media.type));
    await callSendApi(this.pageAccessToken, form);
  }

  async #post(target: BroadcastTarget, message: Record<string, unknown>): Promise<void> {
    assertDirect(target);
    await callSendApi(this.pageAccessToken, {
      recipient: { id: target.conversationId },
      messaging_type: "RESPONSE",
      message: { ...message, metadata: AGENT_MESSAGE_METADATA },
    });
  }
}

function assertDirect(target: BroadcastTarget): void {
  if (target.isGroup) {
    throw new Error(`[broadcast:messenger] kênh Messenger không có nhóm (${target.conversationId})`);
  }
}

/**
 * Tải media về RAM để upload. URL tới từ code (QR SePay) hoặc `gui_anh` (chỉ nhận Drive) chứ không
 * từ người nhắn — vẫn chặn http trần, trần byte và sai loại (ảnh mà server trả HTML) để một URL
 * trỏ nhầm không thành tin rác hay giữ cả file lớn trong RAM.
 */
async function downloadMedia(media: OutboundMedia): Promise<Blob> {
  if (!media.url.startsWith("https://")) {
    throw new Error("[broadcast:messenger] chỉ tải media qua https");
  }
  const res = await fetch(media.url, { signal: AbortSignal.timeout(MEDIA_DOWNLOAD_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`[broadcast:messenger] tải media HTTP ${res.status}`);
  const declared = Number(res.headers.get("content-length") ?? "0");
  if (declared > MAX_MEDIA_BYTES) throw new Error(`[broadcast:messenger] media quá lớn (${declared} byte)`);
  const contentType = (res.headers.get("content-type") ?? "").split(";")[0]?.trim() ?? "";
  if (media.type === "image" && !contentType.startsWith("image/")) {
    throw new Error(`[broadcast:messenger] URL ảnh trả về "${contentType}", không phải ảnh`);
  }
  const bytes = await res.arrayBuffer();
  if (bytes.byteLength > MAX_MEDIA_BYTES) {
    throw new Error(`[broadcast:messenger] media quá lớn (${bytes.byteLength} byte)`);
  }
  return new Blob([bytes], { type: contentType });
}

/** Meta đọc loại file theo phần mở rộng tên kèm content-type — đặt tên theo MIME thật. */
function fileNameOf(contentType: string, kind: OutboundMedia["type"]): string {
  const subtype = contentType.split("/")[1] ?? "";
  const extension = /^[a-z0-9.+-]+$/i.test(subtype) ? subtype.replace("jpeg", "jpg") : "bin";
  return `${kind}.${extension}`;
}

/**
 * Một lời gọi Send API. Không 2xx → throw kèm mã lỗi Meta. Không retry: Page Access Token là
 * token tĩnh — bị từ chối (code 190) thì gọi lại cũng vậy, phải thay token trong env.
 * Dùng chung cho typing (`sender_action`) — cùng endpoint, cùng auth.
 */
export async function callSendApi(
  pageAccessToken: string,
  body: Record<string, unknown> | FormData,
  timeoutMs = TIMEOUT_MS,
): Promise<void> {
  // FormData: để fetch tự đặt content-type kèm boundary — tự đặt là Meta không đọc được phần nào.
  const isForm = body instanceof FormData;
  const res = await fetch(SEND_URL, {
    method: "POST",
    headers: isForm
      ? { authorization: `Bearer ${pageAccessToken}` }
      : { authorization: `Bearer ${pageAccessToken}`, "content-type": "application/json" },
    body: isForm ? body : JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (res.ok) return;
  const detail = (await res.text().catch(() => "")).slice(0, MAX_ERROR_BODY);
  throw new Error(`[broadcast:messenger] Meta trả HTTP ${res.status}: ${detail}`);
}
