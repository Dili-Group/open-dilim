// types.ts — hợp đồng egress. Worker emit kết quả → Broadcaster gửi ngược về kênh
// (design §broadcast). Direct → DM; group → topic phòng, @ lại người hỏi.

export interface BroadcastTarget {
  readonly channel: string;
  readonly conversationId: string;
  readonly isGroup: boolean;
  /** senderId người vừa hỏi — group thì @ lại họ. */
  readonly replyToSenderId: string;
  /**
   * Tên hiển thị người vừa hỏi (Zalo `dName`, đã sanitize ở ingest). Mention chỉ highlight khi
   * text chứa đúng token "@Tên hiển thị" — thiếu tên thì broadcaster gửi text trơn, không đoán.
   */
  readonly replyToSenderName?: string;
  /** Tin gốc để quote-reply (Zalo). undefined = gửi không trích — channel không có, hoặc tin đầu đã trích rồi. */
  readonly quote?: QuotedMessage;
}

/**
 * Tin được trích khi trả lời. Zalo trỏ về tin gốc bằng CẶP `msgId` + `cliMsgId`; `text` chỉ là
 * đoạn chữ hiện trong khung trích, `ts` là giờ gửi tin gốc (ms epoch).
 */
export interface QuotedMessage {
  readonly msgId: string;
  readonly cliMsgId: string;
  readonly senderId: string;
  readonly text: string;
  readonly ts: number;
}

/** Nội dung media gửi đi — `type` quyết định endpoint bridge (ảnh vs file khác nhau). */
export interface OutboundMedia {
  readonly type: "image" | "file";
  readonly url: string;
  readonly caption?: string;
}

export interface Broadcaster {
  send(target: BroadcastTarget, text: string): Promise<void>;
  sendMedia(target: BroadcastTarget, media: OutboundMedia): Promise<void>;
}
