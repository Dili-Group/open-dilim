// unclear-opening.ts — nhận ra lượt MỞ ĐẦU mà khách chưa nói mình cần gì (chỉ sticker, ảnh không
// chữ, hay câu chào trống), để agent hỏi lại một câu thay vì tự đoán.
//
// Lỗi gốc (Zalo OA, 12/11/2026): khách gửi sticker → agent "tin nhắn vừa rồi em chưa thấy nội
// dung"; khách gửi tiếp ảnh mấy hộp thuốc, không gõ gì → agent tự soi ảnh, đoán khách nghi hàng
// giả rồi xin số điện thoại. Khách chưa hỏi gì cả.
//
// Chỉ quyết bằng code ca CHẮC CHẮN: cả lượt chưa có câu chữ nào VÀ không có việc đang dở (agent
// chưa nói gì gần đây). Ca cần hiểu ngữ cảnh — ảnh gửi ngay sau khi agent nhờ chụp — để prompt lo.

import type { HistoryEntry } from "../../types/index.ts";

/**
 * Lượt agent cũ hơn mốc này coi như cuộc chat đã nguội: khách quay lại gửi sticker/ảnh không chữ
 * thì là mở đầu mới, không phải trả lời cho câu agent hỏi từ hôm trước.
 */
export const CONVERSATION_IDLE_MS = 6 * 60 * 60 * 1000;

/**
 * Câu chào/gọi không mang yêu cầu. Khớp SAU khi đã bỏ dấu câu, emoji và khoảng trắng thừa, nên chỉ
 * khớp khi CẢ tin chỉ có vậy — "alo shop ơi hàng này thật không" không khớp.
 */
const GREETING_ONLY_PATTERN =
  /^(?:(?:alo|a lô|hi|hello|helo|chào|xin chào|chào shop|chào em|chào ad|shop|ad|admin|em|bạn|có ai không|ơi|ạ|dạ)\s*)+$/iu;

/** Bỏ mọi thứ không phải chữ/số (dấu câu, emoji) rồi gom khoảng trắng. */
function normalizeText(text: string): string {
  return text
    .normalize("NFC")
    .replace(/[^\p{L}\p{M}\p{N}\s]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** Tin không cho biết khách cần gì: sticker, ảnh không chữ, tin trống hay chỉ một câu chào. */
function carriesNoRequest(entry: HistoryEntry): boolean {
  // File tài liệu (đơn thuốc, hoá đơn PDF) tự nó đã là một việc cần xử lý.
  if (entry.fileUrl !== undefined) return false;
  const text = normalizeText(entry.text);
  return text === "" || GREETING_ONLY_PATTERN.test(text);
}

/**
 * true = lượt này là mở đầu chưa rõ ý: mọi tin khách gửi kể từ lượt agent gần nhất đều không mang
 * yêu cầu nào, VÀ agent chưa nói gì trong `CONVERSATION_IDLE_MS` vừa qua.
 *
 * `now` truyền vào để test cố định được thời gian.
 */
export function isUnclearOpening(history: readonly HistoryEntry[], now: number): boolean {
  let lastAgentIndex = -1;
  for (let i = history.length - 1; i >= 0; i--) {
    if (history[i]?.role === "agent") {
      lastAgentIndex = i;
      break;
    }
  }
  const lastAgent = lastAgentIndex === -1 ? undefined : history[lastAgentIndex];
  if (lastAgent !== undefined && now - lastAgent.ts < CONVERSATION_IDLE_MS) return false;

  const pending = history.slice(lastAgentIndex + 1);
  return pending.length > 0 && pending.every(carriesNoRequest);
}
