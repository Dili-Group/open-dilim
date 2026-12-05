// tu-van-san-pham.ts — sub TƯ VẤN SẢN PHẨM: khách hỏi về sản phẩm DiLiM (có gì cho…, công dụng,
// thành phần, liều, uống chung thuốc, nguồn gốc, bên em bán gì).
//
// Tách sub để có chỗ riêng cho mọi thứ của việc tư vấn sản phẩm: kiến thức mở rộng thêm, tool
// tìm ảnh trên Drive (MCP `drive`) + gửi ảnh (`gui_anh`) — gắn vào đây. Root cũng có hai thứ này
// (gửi ảnh khi nêu dòng hỗ trợ cho tình trạng khách kể); Drive không thừa kế nên sub tự khai.
//
// ⚠️ Tool MCP Drive KHÔNG có hàng rào phạm vi trong code: model thấy được mọi thứ đã share cho
// service account, và người nhắn page chưa xác thực. Chỗ được tìm chốt bằng LUẬT trong skill
// (mục "Tìm trên Drive") — vậy nên đừng share cho service account thứ gì không được để khách
// đọc tên/nội dung.
//
// Kiến thức nằm ở skill `tu-van-san-pham-dilim`, KHÔNG chép vào prompt: router trượt (Jev hỏng,
// xác suất thấp) thì câu hỏi sản phẩm rơi về root, root vẫn đọc cùng skill đó. Chép vào đây là
// hai bản kiến thức lệch nhau.
//
// Kể bệnh mà KHÔNG hỏi sản phẩm ("tôi bị gan lâu năm") vẫn là root — đó là khai thác; root nêu
// dòng hỗ trợ theo cùng skill. Hỏi GIÁ cũng là root: luật giá nằm ở `khai-thac-nhu-cau`; sub vẫn
// có `xem_gia_niem_yet` cho câu hỏi sản phẩm kèm giá.

import { SALE_FACEBOOK_PROMPT } from "../../../prompts.ts";
import { LISTED_PRICE_TOOLS, MEDIA_TOOLS } from "../../../../tools/index.ts";
import type { SubAgent } from "../../../types.ts";
import { SALE_FACEBOOK_TOOLS } from "../tools.ts";

const TU_VAN_SAN_PHAM_RULES = [
  "LƯỢT NÀY KHÁCH HỎI VỀ SẢN PHẨM. Trước khi trả lời, gọi `use_skill` với `tu-van-san-pham-dilim`",
  "(nếu lượt này chưa gọi). Mọi tên sản phẩm, công dụng, quy cách, thành phần, liều đều lấy từ",
  "skill đó — KHÔNG lấy từ trí nhớ, KHÔNG suy thêm. Thứ skill không có thì nói bạn tư vấn sẽ",
  "hướng dẫn cụ thể.",
  "- Trả lời đúng câu khách hỏi, ngắn. Công dụng chỉ nói đúng cột \"Được nói\".",
  "- Khách hỏi kèm giá: theo mục \"Khách hỏi giá\" của skill `khai-thac-nhu-cau` — lần đầu",
  "  không nêu số; khách nhất quyết thì `xem_gia_niem_yet`, CHỈ giá lẻ, kèm giá chia theo ngày",
  "  tool tính sẵn; combo, ưu đãi → xin số.",
  "- Khách hỏi \"có gì cho [vấn đề]\" hoặc đã kể tình trạng khớp sản phẩm: nêu tên + câu",
  "  \"Được nói\", gửi ảnh, rồi câu khai thác kế trong bốn câu của skill `khai-thac-nhu-cau`.",
  "  CHƯA xin số ở lượt này.",
  "- Trả lời câu hỏi khác xong: câu khai thác kế mà khách chưa trả lời, hoặc xin số nếu đã tới",
  "  \"Mốc xin số\" của skill `khai-thac-nhu-cau`.",
  "- Khách gửi ảnh hỏi \"cái này phải sản phẩm bên em không\": gọi `xem_anh`, đối chiếu tên trên",
  "  hộp với bảng trong skill. Khớp thì xác nhận và nói câu \"Được nói\"; không đọc rõ hay không",
  "  khớp thì không khẳng định thật giả, xin số để bạn tư vấn kiểm tra.",
  "- Ảnh sản phẩm có CỔNG (mục \"Ảnh sản phẩm\" của skill): gửi khi khách xin xem, hoặc ở lượt",
  "  nêu tên dòng hỗ trợ cho nhu cầu, tình trạng khách TỰ kể. Khách chỉ hỏi chung (\"bán gì\"),",
  "  chỉ hỏi giá, công dụng, thành phần, cách uống thì KHÔNG gửi.",
  "  Gửi thì tìm trên Drive đúng thư mục skill cho phép rồi `gui_anh`, KHÔNG dán link ảnh.",
].join("\n");

export const tuVanSanPhamSub: SubAgent = {
  name: "tu-van-san-pham",
  description:
    "Khách HỎI về sản phẩm DiLiM: bên em bán gì, có những sản phẩm nào; có gì cho một vấn đề sức " +
    "khỏe hay làm đẹp không ('có gì cho gan không', 'mỡ máu dùng loại nào', 'có dầu gội không'); " +
    "hỏi công dụng, thành phần, cách uống, liều, uống chung thuốc được không, ai dùng được, bao lâu " +
    "thấy hiệu quả, xuất xứ, chính hãng, tem nhãn, sản phẩm này khác sản phẩm kia thế nào; gửi ảnh " +
    "hỏi có phải sản phẩm bên em không; xin xem ảnh, hình hộp/chai của sản phẩm. KHÔNG chọn khi khách chỉ kể tình trạng mà không hỏi gì về " +
    "sản phẩm ('dạo này hay mệt', 'bị gan nhiễm mỡ'), khi hỏi giá, khuyến mãi, cách mua, ship, đặt " +
    "hàng, hay khi đang trả lời câu trợ lý vừa hỏi.",
  prompt: [SALE_FACEBOOK_PROMPT, TU_VAN_SAN_PHAM_RULES].join("\n\n"),
  tools: [...SALE_FACEBOOK_TOOLS, ...MEDIA_TOOLS, ...LISTED_PRICE_TOOLS],
  mcpServers: ["drive"],
};
