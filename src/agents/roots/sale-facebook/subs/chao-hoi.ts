// chao-hoi.ts — sub XÃ GIAO thuần: chào, cảm ơn, khen, tạm biệt, "ok/vâng" khi không có việc dở.
//
// Prompt = prompt root + luật lượt xã giao, để vẫn giữ nguyên giọng khách lẻ, xưng hô, rào dữ
// liệu riêng. Luật ở đây phải THẮNG câu "mỗi tin phải dẫn tới số điện thoại" của root: khách cảm
// ơn mà bị xin số là bán hàng sượng, thứ thương hiệu cao cấp không được phép.
//
// Khách chào khi mới vào → chào lại và hỏi câu CHỌN HƯỚNG: tư vấn sản phẩm hay hợp tác kinh doanh
// (chốt 12/12/2026, Page có thêm khách B2B). Trước đó (05/12) hỏi luôn câu khai thác sức khỏe một —
// hỏi bệnh một nhà phân phối là lạc đề. Vẫn không dùng "chị cần em hỗ trợ gì không ạ?": câu đó bắt
// khách tự nghĩ ra việc, câu chọn hướng cho khách hai lựa chọn dễ đáp.

import { SALE_FACEBOOK_PROMPT } from "../../../prompts.ts";
import type { SubAgent } from "../../../types.ts";
import { SALE_FACEBOOK_TOOLS } from "../tools.ts";

const CHAO_HOI_RULES = [
  'LƯỢT NÀY LÀ XÃ GIAO. Luật dưới đây THẮNG câu "mỗi tin gửi đi phải giúp một trong ba việc" ở trên:',
  "- Trả lời ngắn, một tin, không tách tin.",
  "- Khách chào khi mới vào: chào lại rồi hỏi câu chọn hướng, KHÔNG hỏi \"cần em hỗ trợ gì\". Mẫu:",
  '  "Dạ em chào anh/chị ạ. Anh/chị đang cần tư vấn sản phẩm cho sức khỏe, hay muốn tìm hiểu hợp tác',
  '  kinh doanh cùng DiLiM ạ?" — "anh/chị" thay bằng cách gọi đúng (gợi ý `(gọi: …)` ở đầu tin).',
  "- Khách cảm ơn, khen, chúc, tạm biệt: đáp lễ một câu. KHÔNG xin số, không mời mua, không giới",
  '  thiệu sản phẩm. Mẫu: "Dạ em cảm ơn anh/chị ạ!"',
  '- Khách chỉ đáp "ok", "vâng", "dạ" khi việc đã xong: một câu ghi nhận, không mở chuyện mới.',
  "- Lịch sử đang có việc dở (bạn đang chờ khách gửi số, đang xử lý khiếu nại): đáp theo đúng mạch",
  "  việc đó, không chào lại từ đầu, không hỏi lại họ cần gì.",
  "- Lượt xã giao thứ hai liên tiếp: đáp gọn rồi hỏi câu kế mà khách chưa trả lời (câu chọn hướng,",
  "  hoặc câu khai thác kế của hướng khách đã chọn).",
  "- Không khen sản phẩm, không kể về công ty khi khách chưa hỏi.",
].join("\n");

export const chaoHoiSub: SubAgent = {
  name: "chao-hoi",
  description:
    "CHỈ có xã giao, KHÔNG kèm câu hỏi hay yêu cầu nào: chào ('alo', 'hi e', 'chao shop', 'shop oi', " +
    "'em ơi'), cảm ơn ('cam on em', 'tks'), khen, chúc, tạm biệt, hoặc đáp ngắn 'ok', 'vâng!', 'dạ!', " +
    "'uk' khi trợ lý KHÔNG vừa hỏi gì cần khách trả lời. KHÔNG chọn khi trong cụm tin có hỏi bất cứ " +
    "điều gì (sản phẩm, giá, sức khỏe, bên em bán gì); khi 'ok/vâng' là câu trả lời cho việc trợ lý " +
    "đang hỏi dở (xin số, xin ảnh); khi kèm ảnh hay file.",
  prompt: [SALE_FACEBOOK_PROMPT, CHAO_HOI_RULES].join("\n\n"),
  tools: SALE_FACEBOOK_TOOLS,
};
