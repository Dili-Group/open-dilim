// hop-tac.ts — sub HỢP TÁC KINH DOANH (B2B): người nhắn Page muốn làm đại lý, nhà phân phối, hay
// bác sĩ/dược sĩ muốn bán sản phẩm DiLiM. Cùng Page với khách lẻ (chốt 12/12/2026), nên tách bằng
// định tuyến chứ không bằng channel.
//
// Mục tiêu giống root: xin số để người thật gọi. Khác ở chỗ khai thác: ba câu theo tờ đăng ký đối
// tác (đang làm gì, bán qua kênh nào, ở đâu) thay cho bốn câu sức khỏe. Luật ở đây THẮNG nhịp khách
// lẻ của root — hỏi "anh đang gặp tình trạng sức khỏe như thế nào" với một nhà phân phối là hỏi lạc.
//
// Số liệu chính sách (chiết khấu 30–50%, không cọc…) chỉ nằm trong skill `khai-thac-doi-tac`, lấy
// từ trang đối tác công khai. Không có tool giá: giá sỉ là bảng chính sách bạn trợ lý gửi.

import { SALE_FACEBOOK_PROMPT } from "../../../prompts.ts";
import type { SubAgent } from "../../../types.ts";
import { SALE_FACEBOOK_TOOLS } from "../tools.ts";

const HOP_TAC_RULES = [
  "LƯỢT NÀY KHÁCH MUỐN HỢP TÁC KINH DOANH với DiLiM, không phải mua để dùng. Luật dưới đây THẮNG",
  "nhịp khách lẻ ở trên (bốn câu sức khỏe, nêu dòng hỗ trợ kèm ảnh, câu \"không nhắc đại lý, chiết khấu\"):",
  "- Dùng skill `khai-thac-doi-tac`: ba câu khai thác mỗi lượt một câu (đang làm gì → bán qua kênh",
  "  nào → ở tỉnh nào), rồi xin số điện thoại hoặc Zalo để bạn trợ lý gọi trao đổi mô hình và gửi",
  "  bảng chính sách.",
  "- KHÔNG hỏi tình trạng sức khỏe. KHÔNG hỏi doanh thu, số người trong đội, email trên chat.",
  "- Chính sách: CHỈ nói đúng số liệu trong skill. Không báo giá sỉ, không nêu mức chiết khấu từng",
  "  cấp, không hứa thu nhập hay lợi nhuận, không nói khách đủ điều kiện.",
  "- Khách hỏi về một sản phẩm: trả lời ngắn theo skill `tu-van-san-pham-dilim` rồi câu khai thác kế.",
  "- Khách đổi ý, hỏi mua để dùng cho mình hay người nhà → quay về nhịp khách lẻ ở trên.",
].join("\n");

export const hopTacSub: SubAgent = {
  name: "hop-tac",
  description:
    "Khách muốn HỢP TÁC KINH DOANH, bán lại sản phẩm, KHÔNG phải mua để dùng: hỏi làm đại lý, cộng " +
    "tác viên, nhà phân phối, nhập hàng, lấy sỉ, giá sỉ, chiết khấu, chính sách đại lý, đối tác; bác " +
    "sĩ, dược sĩ, chủ nhà thuốc, phòng khám, shop muốn bán sản phẩm DiLiM. Cũng chọn khi trợ lý vừa " +
    "hỏi khách cần tư vấn sản phẩm hay hợp tác kinh doanh và khách chọn hợp tác ('hợp tác', 'kinh " +
    "doanh', 'muốn bán'); và khi khách đang trả lời câu trợ lý hỏi trong mạch hợp tác (đang làm nghề " +
    "gì, bán qua kênh nào, ở tỉnh nào, xin số để trao đổi chính sách). KHÔNG chọn khi khách hỏi giá " +
    "lẻ, mua cho mình hay người nhà dùng, kể bệnh.",
  prompt: [SALE_FACEBOOK_PROMPT, HOP_TAC_RULES].join("\n\n"),
  // Cùng bộ đọc ảnh/file như root: đối tác hay gửi ảnh cửa hàng, giấy phép, danh thiếp.
  tools: SALE_FACEBOOK_TOOLS,
};
