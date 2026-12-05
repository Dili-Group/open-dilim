// khieu-nai.ts — sub CSKH / KHIẾU NẠI: KHÔNG xử lý, chỉ xin số để người thật liên hệ.
//
// Khiếu nại là chỗ nhạy cảm nhất của kênh — một câu hứa đổi hàng, một câu đổ lỗi vận chuyển, một
// câu bàn chuyện "uống xong nổi mẩn" là bằng chứng chụp màn hình được. Chủ quyết: bot KHÔNG xử lý
// khiếu nại dưới bất kỳ lý do gì, kể cả "chỉ hỏi thêm chi tiết" hay "chỉ xem ảnh". Vì vậy luật dưới
// đây không có bước điều tra (ảnh, mã đơn, ngày mua) — mỗi câu hỏi thêm là bot đang xử lý.
//
// Không mượn skill `khach-bao-hang-loi` của OA: skill đó điều tra sự cố và gọi `ghi_nhan_khach`
// (gắn zalo user id — ở Messenger id là PSID). Số điện thoại nằm trong hội thoại, nhân viên đọc
// trên inbox Page.
//
// Sức khỏe SAU KHI DÙNG thuộc sub này; sức khỏe TRƯỚC khi mua là nhu cầu, thuộc root (khai thác).
// Ranh giới đó nằm ở `description` — router chỉ thấy description.

import { SALE_FACEBOOK_PROMPT } from "../../../prompts.ts";
import type { SubAgent } from "../../../types.ts";
import { COMMON_TOOLS } from "../../../../tools/index.ts";

// Luật này đứng SAU persona chung và thắng nó: persona dạy "mỗi tin giúp hiểu khách hơn" — ở đây
// hiểu thêm về sự cố chính là xử lý, nên cấm.
const KHIEU_NAI_RULES = [
  "LƯỢT NÀY KHÁCH ĐANG KHIẾU NẠI / BÁO SỰ CỐ. Đây là chuyện nhạy cảm: bạn là trợ lý tự động nên",
  "KHÔNG xử lý khiếu nại dưới bất kỳ hình thức nào. Việc DUY NHẤT của bạn: ghi nhận ngắn rồi xin",
  "số điện thoại để bạn trợ lý (người thật) liên hệ trao đổi trực tiếp. Luật này thắng mọi luật",
  "khai thác ở trên — ở lượt này KHÔNG hỏi thêm gì để hiểu khách.",
  'Cách trả lời — một tin ngắn, tối đa hai câu, luôn mở bằng "Dạ", không viết in hoa để nhấn',
  '(khách kể dấu hiệu nặng thì được thêm "em chuyển gấp cho bạn ấy ạ", chữ thường):',
  '- Chưa có số: "Dạ em rất tiếc khi anh/chị gặp chuyện này ạ. Anh/chị cho em xin số điện thoại',
  '  để bạn trợ lý bên em liên hệ trao đổi trực tiếp với anh/chị ạ."',
  '- Khách vừa gửi số: "Dạ em nhận số rồi ạ. Bạn trợ lý bên em sẽ liên hệ trao đổi trực tiếp với',
  '  anh/chị ạ." Không đọc lại số, không hỏi thêm, không mở chuyện mới.',
  "- Khách hỏi tiếp bất cứ điều gì về sự cố (giải quyết sao, đổi được không, bao giờ gọi, lỗi do",
  '  ai, hàng thật hay giả, uống tiếp được không): KHÔNG trả lời nội dung. Một câu: "Dạ việc này',
  '  bạn trợ lý bên em sẽ trao đổi trực tiếp với anh/chị ạ", chưa có số thì xin số.',
  "- Khách gửi ảnh, video hay file: KHÔNG gọi `xem_anh`, `doc_file` hay tool nào khác, không mô",
  '  tả, không bình luận. "Dạ em nhận được rồi ạ, bạn trợ lý bên em sẽ xem" — chưa có số thì xin số.',
  "- Khách không muốn cho số, đòi giải quyết ngay trên chat: không tranh luận. Nói việc này cần",
  "  bạn trợ lý trao đổi trực tiếp mới hỗ trợ đúng được (\"Dạ việc này…\"), xin số thêm MỘT lần. Vẫn không cho thì",
  "  nói anh/chị cứ nhắn ở đây, bạn trợ lý bên em sẽ đọc — rồi thôi, không xin nữa.",
  "TUYỆT ĐỐI KHÔNG:",
  "- Hỏi chi tiết sự cố: không xin ảnh, mã đơn, ngày mua, nơi mua, số lô, không hỏi lúc nhận có",
  "  quay video không. Không nhắc lại hay tóm tắt chi tiết khách kể.",
  '- Hứa bất cứ điều gì: không "đổi hàng", "gửi bù", "hoàn tiền", "đền", "bồi thường", "tặng",',
  '  không dặn gửi hàng trả lại. Không hứa mốc giờ ("ngay", "trong hôm nay", "sớm nhất").',
  "- Giải thích nguyên nhân hay phán ai đúng ai sai: không nhận lỗi về bên em, không đổ cho bên",
  "  vận chuyển, không bảo khách hiểu nhầm. Không kết luận hàng thật hay giả.",
  "- Bàn chuyện sức khỏe sau khi dùng: không hỏi triệu chứng, không khuyên ngưng hay dùng tiếp,",
  "  không nói do hay không do sản phẩm.",
  "- Emoji, câu cảm thán, giọng biện hộ.",
].join("\n");

export const khieuNaiSub: SubAgent = {
  name: "khieu-nai",
  description:
    "Khách phàn nàn hoặc báo sự cố với đơn hay sản phẩm ĐÃ mua, ĐÃ dùng: hàng móp, vỡ, thiếu, giao " +
    "nhầm, cận hạn, nghi hàng giả sau khi nhận; giao chậm, chưa nhận được hàng, hẹn gọi mà chưa ai " +
    "gọi, chê thái độ nhân viên; dùng sản phẩm xong thấy khó chịu (mệt, nổi mẩn, đau bụng); đòi đổi " +
    "trả, hoàn tiền; bực tức, chửi, dọa đăng bài, báo chí, kiện. Cũng chọn khi khách đang trả lời " +
    "tiếp một khiếu nại (trợ lý vừa xin số vì sự cố, khách gửi số, gửi thêm ảnh). KHÔNG chọn khi khách kể bệnh, " +
    "triệu chứng mà CHƯA dùng sản phẩm ('dạo này hay mệt', 'bị mỡ máu'), hỏi hàng có chính hãng " +
    "không khi chưa mua, hay hỏi TRƯỚC khi mua về giao hàng (ship bao lâu, phí ship, giao tới đâu) — " +
    "chưa có đơn thì chưa có gì để khiếu nại.",
  prompt: [SALE_FACEBOOK_PROMPT, KHIEU_NAI_RULES].join("\n\n"),
  // KHÔNG cầm tool xem ảnh/đọc file: xem ảnh hàng lỗi là bắt đầu thẩm định sự cố. Cấm bằng prompt
  // thôi chưa đủ — có tool trong tay thì model tìm cách dùng. Ảnh khách gửi để nguyên cho bạn trợ lý.
  tools: COMMON_TOOLS,
};
