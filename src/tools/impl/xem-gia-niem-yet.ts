// xem-gia-niem-yet.ts — `xem_gia_niem_yet` ĐỌC: giá lẻ niêm yết MỘT đơn vị của một sản phẩm, cho
// khách Messenger đã hỏi giá mà nhất quyết muốn biết số.
//
// Tách khỏi `tra_gia_le` có chủ đích: tool đó áp combo, khuyến mãi, quà — phần chốt (05/12/2026)
// để bạn tư vấn báo khi gọi. Tool này chỉ có giá lẻ niêm yết trong bảng, không có đường nào ra số
// combo hay ưu đãi, nên model không thể lỡ báo giá chương trình.
//
// Không có tham số danh tính: giá niêm yết như nhau với mọi người hỏi.

import { readStringField } from "../input.ts";
import type { Tool, ToolResult } from "../types.ts";
import { formatMoney } from "./order/scope.ts";
import { findCatalogProduct, listedRetailPrice, renderCatalog } from "./retail-catalog.ts";

const INVALID_INPUT: ToolResult = {
  content: 'Thiếu "ma_san_pham" — truyền đúng MÃ trong danh mục ở mô tả tool (vd "AFCRICH").',
  isError: true,
};

export function buildListedPriceTool(): Tool {
  return {
    name: "xem_gia_niem_yet",
    description:
      "ĐỌC: giá LẺ NIÊM YẾT một hộp/lọ của MỘT sản phẩm. CHỈ gọi khi khách đã hỏi giá mà vẫn hỏi " +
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
  return {
    content: [
      `Giá lẻ niêm yết ${product.name}: ${formatMoney(String(price)) ?? String(price)} một hộp/lọ.`,
      "Cách nói: báo đúng con số này và nói rõ là giá lẻ một hộp/lọ. KHÔNG làm tròn, KHÔNG tự " +
        "giảm, KHÔNG nói về phí ship. Combo, mua nhiều, ưu đãi đang chạy thì bạn tư vấn báo khi " +
        "gọi — mời khách để lại số để được báo ưu đãi đó.",
    ].join("\n"),
  };
}
