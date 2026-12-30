// nhac-cuoc.ts — tool `nhac_cuoc`: báo đại lý chủ đơn là mã vận đơn này chưa thanh toán cước. Một
// tin, gửi xong là hết việc (announcements/fee-reminder.ts).
//
// Không gate theo vai: người đòi cước thường là giao hàng, không có tài khoản nhân viên. An toàn nằm
// ở chỗ khác — câu chữ cố định, nhóm nhận tra từ mã, mỗi mã một tin mỗi ngày.

import { readStringField } from "../../input.ts";
import type { Tool, ToolContext, ToolResult } from "../../types.ts";

const NON_ALNUM = /[^A-Z0-9]/g;
/** Mã vận đơn thật dài hơn nhiều; ngưỡng này chặn "65k" hay số thứ tự bị truyền nhầm làm mã. */
const MIN_CODE_LENGTH = 8;

/** Khoảng hợp lý của cước MỘT kiện. Ngoài khoảng = đọc nhầm (thiếu "k", hay lấy nhầm tiền hàng). */
const MIN_FEE_VND = 1_000;
const MAX_FEE_VND = 5_000_000;

/** "65k", "65.043 đ", "65,043", "65000". Dấu chấm/phẩy chỉ nhận ở vị trí ngăn hàng nghìn. */
const FEE_PATTERN = /^(\d{1,3}(?:[.,]\d{3})+|\d+)\s*(k|đ|d|₫|vnd|vnđ|đồng|dong)?$/iu;

export function parseFee(raw: string): number | undefined {
  const match = FEE_PATTERN.exec(raw.normalize("NFC").trim());
  const digits = match?.[1]?.replace(/[.,]/g, "");
  if (digits === undefined) return undefined;
  const amount = Number(digits) * (match?.[2]?.toLowerCase() === "k" ? 1_000 : 1);
  return amount >= MIN_FEE_VND && amount <= MAX_FEE_VND ? amount : undefined;
}

export function buildFeeReminderTool(ctx: ToolContext): Tool {
  return {
    name: "nhac_cuoc",
    description:
      "GỬI một tin vào nhóm của đại lý chủ đơn, báo mã vận đơn này chưa thanh toán cước phí vận " +
      "chuyển. Hệ thống tự tra mã ra đại lý và nhóm của họ. Gửi xong là xong việc, không theo dõi " +
      "tiếp. Dùng khi giao hàng/nhân viên đòi cước một đơn. Nhiều đơn thì mỗi mã gọi một lần.",
    inputSchema: {
      type: "object",
      properties: {
        ma_van_don: {
          type: "string",
          description: "Mã vận đơn, chép NGUYÊN VĂN từ tin nhắn hoặc từ ảnh. Không đoán ký tự mờ.",
        },
        so_tien: {
          type: "string",
          description:
            "Số tiền cước như người ta nói, ví dụ 65k hoặc 65.043đ. Không phải tiền thu hộ (COD). " +
            "Không có thì bỏ trống.",
        },
      },
      required: ["ma_van_don"],
    },
    run: (input: unknown, signal?: AbortSignal): Promise<ToolResult> => run(ctx, input, signal),
  };
}

async function run(
  ctx: ToolContext,
  input: unknown,
  signal: AbortSignal | undefined,
): Promise<ToolResult> {
  const port = ctx.feeReminder;
  if (port === undefined) return fail("Chức năng nhắc cước chưa sẵn sàng. CHƯA nhắc đại lý.");

  const code = readStringField(input, "ma_van_don")?.toUpperCase().replace(NON_ALNUM, "") ?? "";
  if (code.length < MIN_CODE_LENGTH) {
    return fail("Mã vận đơn thiếu hoặc quá ngắn. CHƯA nhắc đại lý — hỏi lại mã, không đoán.");
  }
  const rawFee = readStringField(input, "so_tien");
  const amount = rawFee === undefined ? undefined : parseFee(rawFee);
  if (rawFee !== undefined && amount === undefined) {
    return fail(
      `"${rawFee}" không phải số tiền cước hợp lệ. CHƯA nhắc đại lý — gọi lại với đúng số người ta ` +
        "nói, hoặc bỏ trống so_tien.",
    );
  }

  let outcome;
  try {
    outcome = await port.remind({
      trackingNumber: code,
      ...(amount === undefined ? {} : { amount }),
      nowMs: Date.now(),
      ...(signal === undefined ? {} : { signal }),
    });
  } catch (err) {
    console.error(`[nhac_cuoc] nhắc mã ${code} lỗi:`, err);
    return fail(`Lỗi khi tra đơn hoặc gửi tin. CHƯA nhắc đại lý mã ${code} — nhờ gửi lại sau ít phút.`);
  }

  switch (outcome.kind) {
    case "sent":
      return { content: `Đã nhắn đại lý chủ đơn về cước mã ${code}. Báo nhóm một câu ngắn, xong việc.` };
    case "already_sent":
      return { content: `Mã ${code} đã nhắc đại lý trong 24 giờ qua, không gửi lại. Báo nhóm như vậy.` };
    case "unknown_order":
      return fail(`Hệ thống không có mã ${code}. CHƯA nhắc ai — nhờ người gửi kiểm tra lại mã.`);
    case "no_room":
      return fail(
        `Đại lý chủ đơn ${code} chưa có nhóm chat nhận được tin. CHƯA nhắc — nhờ anh Tài (đầu mối ` +
          "vận chuyển) liên hệ đại lý.",
      );
  }
}

function fail(content: string): ToolResult {
  return { content, isError: true };
}
