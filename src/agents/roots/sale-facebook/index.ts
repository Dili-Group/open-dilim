// sale-facebook — root agent cho KHÁCH LẺ nhắn Facebook Page qua Messenger (kênh `meta`). Chỉ
// khai báo; luồng chạy lượt nằm ở agents/runtime/build-agent.ts.
//
// Cùng hàng rào với customer.ts: người nhắn chưa xác thực → KHÔNG khai ORDER_TOOLS hay bộ nào đọc
// dữ liệu đại lý. KHÔNG khai CUSTOMER_LEAD_TOOLS: `ghi_nhan_khach` gắn `zalo_user_id`, id người
// nhắn ở đây là PSID Messenger — gắn vào là ghi rác vào hồ sơ khách.
//
// Agent hiểu vấn đề, gợi ý dòng hỗ trợ (kèm ảnh) rồi xin số; người thật gọi lại tư vấn sâu, báo giá
// combo/ưu đãi, chốt đơn. Vì vậy KHÔNG khai RETAIL_PRICING_TOOLS (ra cả giá chương trình) — chỉ
// LISTED_PRICE_TOOLS: giá lẻ niêm yết khi khách nhất quyết hỏi (chốt 05/12/2026). Số điện thoại
// không có đường ghi — nằm trong hội thoại, nhân viên đọc trên inbox Page.
//
// ROOT = KHAI THÁC NHU CẦU (việc chính của kênh). Sub cho việc tách riêng: xã giao thuần, ngoài phạm
// vi, khiếu nại, tư vấn sản phẩm, hợp tác kinh doanh (khách B2B cùng Page, chốt 12/12/2026). Khai thác không tách thành sub: router trượt (hỏng, xác suất
// thấp, tin chỉ có ảnh) đều rơi về root, nên root vẫn phải biết khai thác — tách ra là viết cùng
// luật ở hai nơi.

import { customerSupportSpec } from "../../../state/specs.ts";
import { SALE_FACEBOOK_PROMPT } from "../../prompts.ts";
import {
  NO_AD_DISCLAIMER,
  NO_CASUAL_CLOSING,
  NO_CONTRADICT_CONSULTANT,
  NO_IMAGE_NARRATION,
  NO_MEDICAL_ADVICE,
  NO_PHU_TRACH,
  NO_VAGUE_OPENER,
} from "../../reply-checks.ts";
import { AgentType, type RootAgentProfile, type SubRoutingSpec } from "../../types.ts";
import { chaoHoiSub } from "./subs/chao-hoi.ts";
import { hopTacSub } from "./subs/hop-tac.ts";
import { khieuNaiSub } from "./subs/khieu-nai.ts";
import { ngoaiPhamViSub } from "./subs/ngoai-pham-vi.ts";
import { tuVanSanPhamSub } from "./subs/tu-van-san-pham.ts";
import { LISTED_PRICE_TOOLS, MEDIA_TOOLS } from "../../../tools/index.ts";
import { SALE_FACEBOOK_TOOLS } from "./tools.ts";

/**
 * Định tuyến bằng Jev. `minProbability` đo trên bộ câu có nhãn (route-cases.ts, chạy route-eval.ts):
 * đổi mô tả nhánh hay đổi bản model Jev thì chạy lại eval trước khi đổi số này.
 */
export const SALE_FACEBOOK_ROUTING: SubRoutingSpec = {
  rootRoute: {
    name: "khai-thac",
    description:
      "Việc chính của kênh: hỏi giá, khuyến mãi, cách mua, ship, đặt hàng, trả góp, mua ở đâu; gửi " +
      "số điện thoại hay địa chỉ để mua; kể tình trạng sức khỏe hay nhu cầu của mình hoặc người nhà, người thân" +
      "mà chưa hỏi sản phẩm (mỡ máu, hay mệt, mất ngủ, mua cho bố mẹ); nhờ tư vấn chung chung; chào " +
      "kèm hỏi giá ('chào shop, giá bao nhiêu'); gửi số điện thoại hay câu trả lời cho điều trợ lý " +
      "vừa hỏi khi không phải đang xử lý khiếu nại hay hợp tác kinh doanh.",
  },
  minProbability: 0.6,
};

export const saleFacebookProfile: RootAgentProfile = {
  agentType: AgentType.SaleFacebook,
  // Messenger chỉ có chat 1-1 với Page.
  directOnly: true,
  prompt: SALE_FACEBOOK_PROMPT,
  memorySpec: customerSupportSpec,
  // Khách chụp ảnh sản phẩm/hộp hàng và gửi file đơn thuốc như bên OA. Root nêu tên dòng hỗ trợ
  // khi khách kể tình trạng (khai thác theo ngách) → gửi kèm ảnh sản phẩm: cần `gui_anh` + tìm Drive.
  // Drive không thừa kế xuống sub — sub nào cần tự khai (tu-van-san-pham), khiếu nại thì không.
  // Phạm vi tìm Drive chốt bằng luật trong skill tu-van-san-pham-dilim, xem cảnh báo ở sub đó.
  tools: [...SALE_FACEBOOK_TOOLS, ...MEDIA_TOOLS, ...LISTED_PRICE_TOOLS],
  mcpServers: ["drive"],
  subAgents: [chaoHoiSub, ngoaiPhamViSub, khieuNaiSub, tuVanSanPhamSub, hopTacSub],
  subRouting: SALE_FACEBOOK_ROUTING,
  replyChecks: [NO_AD_DISCLAIMER, NO_CASUAL_CLOSING, NO_MEDICAL_ADVICE, NO_CONTRADICT_CONSULTANT, NO_PHU_TRACH, NO_IMAGE_NARRATION, NO_VAGUE_OPENER],
};
