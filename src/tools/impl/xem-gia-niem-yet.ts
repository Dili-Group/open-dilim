// xem-gia-niem-yet.ts — `xem_gia_niem_yet` ĐỌC: giá lẻ niêm yết MỘT đơn vị của một sản phẩm, cho
// khách Messenger đã hỏi giá mà nhất quyết muốn biết số.
//
// Tách khỏi `tra_gia_le` có chủ đích: tool đó áp combo, khuyến mãi, quà — phần chốt (05/12/2026)
// để bạn tư vấn báo khi gọi. Tool này chỉ có giá lẻ niêm yết trong bảng, không có đường nào ra số
// combo hay ưu đãi, nên model không thể lỡ báo giá chương trình.
//
// Giá chia theo ngày (chốt 05/12/2026): "một lọ 2.890.000 ₫ dùng 60 ngày, mỗi ngày chỉ khoảng
// 48.000 ₫" — con số nhỏ bớt làm khách băn khoăn chuyện tiền. Phép chia làm ở đây, không để model tự
// tính: model nhẩm sai một chữ số là báo giá sai.
//
// Không có tham số danh tính: giá niêm yết như nhau với mọi người hỏi.

import { readStringField } from "../input.ts";
import type { Tool, ToolResult } from "../types.ts";
import { formatMoney } from "./order/scope.ts";
import { dailyUsage, findCatalogProduct, listedRetailPrice, renderCatalog } from "./retail-catalog.ts";

/** Giá mỗi ngày làm tròn tới nghìn, nói kèm "khoảng": 2.890.000 / 60 = 48.167 → "khoảng 48.000". */
const DAILY_PRICE_ROUNDING = 1_000;

const INVALID_INPUT: ToolResult = {
  content: 'Thiếu "ma_san_pham" — truyền đúng MÃ trong danh mục ở mô tả tool (vd "AFCRICH").',
  isError: true,
};

export function buildListedPriceTool(): Tool {
  return {
    name: "xem_gia_niem_yet",
    description:
      "ĐỌC: giá LẺ NIÊM YẾT một hộp/lọ của MỘT sản phẩm, kèm giá chia theo ngày khi có số ngày " +
      "dùng. CHỈ gọi khi khách đã hỏi giá mà vẫn hỏi " +
      "lại hoặc nhất quyết muốn biết con số (\"cứ báo giá đi\", hỏi giá lần hai). Khách mới hỏi giá " +
      "lần đầu thì KHÔNG gọi — làm theo mục \"Khách hỏi giá\" của skill `khai-thac-nhu-cau`. Không " +
      "có giá combo, mua nhiều, khuyến mãi: phần đó bạn tư vấn báo khi gọi.\n" +
      "Đối chiếu tên khách nói với danh mục dưới rồi truyền MÃ.\n" +
      "Danh mục (MÃ: tên):\n" +
      renderCatalog(),
    inputSchema: {
      type: "object",
      properties: {
        ma_san_pham: { type: "string", description: 'Mã sản phẩm trong danh mục, vd "AFCRICH".' },
      },
      required: ["ma_san_pham"],
    },
    run: (input: unknown): Promise<ToolResult> => Promise.resolve(run(input)),
  };
}

function run(input: unknown): ToolResult {
  const code = readStringField(input, "ma_san_pham")?.trim();
  if (code === undefined || code === "") return INVALID_INPUT;
  const product = findCatalogProduct(code);
  if (product === undefined) {
    return { content: `Không có mã "${code}" trong danh mục — chọn lại đúng MÃ ở mô tả tool.`, isError: true };
  }
  const price = listedRetailPrice(product.sku);
  if (price === undefined) {
    return {
      content:
        `${product.name} chưa có giá niêm yết. KHÔNG tự đoán giá — nói bạn tư vấn sẽ báo giá ` +
        "chính xác khi gọi, rồi xin số.",
    };
  }
  return { content: [describePrice(product.name, product.sku, price), PRICE_SPEAKING_RULE].join("\n") };
}

const PRICE_SPEAKING_RULE =
  "KHÔNG tự làm tròn hay tự tính con số khác, KHÔNG tự giảm, KHÔNG nói về phí ship. Combo, mua " +
  "nhiều, ưu đãi đang chạy thì bạn tư vấn báo khi gọi. Nói giá xong thì quay lại câu khai thác " +
  "khách chưa trả lời (skill `khai-thac-nhu-cau`); đã hỏi đủ thì mời để lại số để được báo ưu đãi.";

function describePrice(name: string, sku: string, price: number): string {
  const unitPrice = money(price);
  const usage = dailyUsage(sku);
  if (usage === undefined) {
    return (
      `Giá lẻ niêm yết ${name}: ${unitPrice} một hộp/lọ. Sản phẩm này chưa có số ngày dùng đã ` +
      "đối chiếu — chỉ báo giá một hộp/lọ, KHÔNG tự chia theo ngày."
    );
  }
  const perDay = Math.round(price / usage.days / DAILY_PRICE_ROUNDING) * DAILY_PRICE_ROUNDING;
  return [
    `Giá lẻ niêm yết ${name}: ${unitPrice} một hộp/lọ, dùng được ${String(usage.days)} ngày ` +
      `(mỗi ngày ${usage.dailyDose}) → mỗi ngày khoảng ${money(perDay)}.`,
    "Cách nói: LUÔN báo kèm giá chia theo ngày, giá một hộp/lọ trước rồi tới mỗi ngày, vd " +
      `"Dạ giá lẻ niêm yết ${name} là ${unitPrice} một hộp/lọ, dùng được ${String(usage.days)} ` +
      `ngày, mỗi ngày ${usage.dailyDose} chỉ khoảng ${money(perDay)} ạ."`,
  ].join("\n");
}

function money(amount: number): string {
  return formatMoney(String(amount)) ?? String(amount);
}
