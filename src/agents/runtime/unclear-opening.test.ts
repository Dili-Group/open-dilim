import { describe, expect, test } from "bun:test";
import type { HistoryEntry } from "../../types/index.ts";
import { CONVERSATION_IDLE_MS, isUnclearOpening } from "./unclear-opening.ts";

const NOW = 1_800_000_000_000;
const IMAGE = "https://cdn.zalo.me/hop-thuoc.jpg";

function user(over: Partial<HistoryEntry> = {}): HistoryEntry {
  return {
    conversationId: "c1",
    msgId: "m1",
    senderId: "khach",
    text: "",
    isGroup: false,
    role: "user",
    ts: NOW,
    ...over,
  };
}

function agent(text: string, ts = NOW - 60_000): HistoryEntry {
  return user({ senderId: "agent", role: "agent", text, ts });
}

describe("isUnclearOpening", () => {
  // Transcript Zalo OA 12/11/2026: sticker → ảnh mấy hộp thuốc, khách không gõ chữ nào.
  test("sticker ở tin đầu → chưa rõ ý", () => {
    expect(isUnclearOpening([user({ sticker: true })], NOW)).toBe(true);
  });

  test("ảnh không chữ ở tin đầu → chưa rõ ý", () => {
    expect(isUnclearOpening([user({ imageUrl: IMAGE })], NOW)).toBe(true);
  });

  test("sticker + ảnh gom chung một lượt → chưa rõ ý", () => {
    expect(isUnclearOpening([user({ sticker: true }), user({ imageUrl: IMAGE })], NOW)).toBe(true);
  });

  test("chỉ chào → chưa rõ ý", () => {
    for (const text of ["alo", "Shop ơi!!", "chào em ạ", "hi 👋", "có ai không?"]) {
      expect(isUnclearOpening([user({ text })], NOW)).toBe(true);
    }
  });

  test("ảnh kèm câu hỏi → rõ ý, để model xử lý", () => {
    expect(
      isUnclearOpening([user({ text: "hàng này thật không em", imageUrl: IMAGE })], NOW),
    ).toBe(false);
  });

  test("chào kèm yêu cầu → rõ ý", () => {
    expect(isUnclearOpening([user({ text: "alo shop ơi hộp này móp" })], NOW)).toBe(false);
  });

  test("file tài liệu không chữ → rõ ý (file tự nó là việc cần xử lý)", () => {
    expect(isUnclearOpening([user({ fileUrl: "https://cdn.zalo.me/don.pdf" })], NOW)).toBe(false);
  });

  test("agent vừa nhờ chụp mặt sau hộp → ảnh là câu trả lời, KHÔNG chặn", () => {
    const history = [
      user({ text: "hộp này của bên em à" }),
      agent("Dạ anh/chị chụp giúp em mặt sau hộp ạ."),
      user({ imageUrl: IMAGE }),
    ];
    expect(isUnclearOpening(history, NOW)).toBe(false);
  });

  test("đã hỏi 'cần hỗ trợ gì' rồi khách gửi tiếp ảnh không chữ → để model (không lặp câu mẫu)", () => {
    const history = [
      user({ sticker: true }),
      agent("Dạ anh/chị cần em hỗ trợ gì ạ?"),
      user({ imageUrl: IMAGE }),
    ];
    expect(isUnclearOpening(history, NOW)).toBe(false);
  });

  test("agent nói lần cuối đã lâu → khách quay lại gửi sticker là mở đầu mới", () => {
    const history = [
      user({ text: "cảm ơn em" }),
      agent("Dạ em cảm ơn anh/chị ạ.", NOW - CONVERSATION_IDLE_MS - 1),
      user({ sticker: true }),
    ];
    expect(isUnclearOpening(history, NOW)).toBe(true);
  });

  test("history kết bằng lượt agent (không có tin khách chờ) → không chặn", () => {
    expect(isUnclearOpening([agent("Dạ.", NOW - CONVERSATION_IDLE_MS - 1)], NOW)).toBe(false);
  });
});
