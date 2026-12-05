// sale-facebook — root agent cho KHÁCH LẺ nhắn Facebook Page qua Messenger (kênh `meta`). Chỉ
// khai báo; luồng chạy lượt nằm ở agents/runtime/build-agent.ts.
//
// Cùng hàng rào với customer.ts: người nhắn chưa xác thực → KHÔNG khai ORDER_TOOLS hay bộ nào đọc
// dữ liệu đại lý. KHÔNG khai CUSTOMER_LEAD_TOOLS: `ghi_nhan_khach` gắn `zalo_user_id`, id người
// nhắn ở đây là PSID Messenger — gắn vào là ghi rác vào hồ sơ khách.
//
// Agent chỉ hiểu vấn đề và xin số điện thoại; người thật gọi lại tư vấn, báo giá, chốt đơn. Vì vậy
// KHÔNG khai RETAIL_PRICING_TOOLS: có tool báo giá trong tay thì model sẽ tìm cách dùng nó. Số điện
// thoại không có đường ghi — nằm trong hội thoại, nhân viên đọc trên inbox Page.
//
// ROOT = KHAI THÁC NHU CẦU (việc chính của kênh). Sub chỉ cho NGOẠI LỆ: xã giao thuần, ngoài phạm
// vi, khiếu nại. Khai thác không tách thành sub: router trượt (hỏng, xác suất thấp, tin chỉ có ảnh)
// đều rơi về root, nên root vẫn phải biết khai thác — tách ra là viết cùng luật ở hai nơi.

import { customerSupportSpec } from "../../../state/specs.ts";
import { SALE_FACEBOOK_PROMPT } from "../../prompts.ts";
import {
  NO_AD_DISCLAIMER,
  NO_CASUAL_CLOSING,
  NO_CONTRADICT_CONSULTANT,
  NO_MEDICAL_ADVICE,
  NO_PHU_TRACH,
} from "../../reply-checks.ts";
import { AgentType, type RootAgentProfile, type SubRoutingSpec } from "../../types.ts";
import { chaoHoiSub } from "./subs/chao-hoi.ts";
import { khieuNaiSub } from "./subs/khieu-nai.ts";
import { ngoaiPhamViSub } from "./subs/ngoai-pham-vi.ts";
import { SALE_FACEBOOK_TOOLS } from "./tools.ts";

/**
 * Định tuyến bằng Jev. `minProbability` đo trên bộ câu có nhãn (route-cases.ts, chạy route-eval.ts):
 * đổi mô tả nhánh hay đổi bản model Jev thì chạy lại eval trước khi đổi số này.
 */
export const SALE_FACEBOOK_ROUTING: SubRoutingSpec = {
  rootRoute: {
    name: "khai-thac",
    description:
      "Việc chính của kênh: khách hỏi bên em là ai, bán gì, có sản phẩm nào; hỏi giá, khuyến mãi, " +
      "cách mua, ship, đặt hàng, gửi số điện thoại hay địa chỉ để mua; kể tình trạng sức khỏe hay " +
      "nhu cầu của mình hoặc người nhà (mỡ máu, hay mệt, mất ngủ, mua cho bố mẹ); hỏi công dụng, " +
      "thành phần, cách dùng, hàng có chính hãng không; chào kèm một câu hỏi hay yêu cầu ('chào " +
      "shop, giá bao nhiêu'); gửi số điện thoại, ảnh hay câu trả lời cho điều trợ lý vừa hỏi khi " +
      "không phải đang xử lý khiếu nại.",
  },
  minProbability: 0.6,
};

export const saleFacebookProfile: RootAgentProfile = {
  agentType: AgentType.SaleFacebook,
  // Messenger chỉ có chat 1-1 với Page.
  directOnly: true,
  prompt: SALE_FACEBOOK_PROMPT,
  memorySpec: customerSupportSpec,
  // Khách chụp ảnh sản phẩm/hộp hàng và gửi file đơn thuốc như bên OA.
  tools: SALE_FACEBOOK_TOOLS,
  subAgents: [chaoHoiSub, ngoaiPhamViSub, khieuNaiSub],
  subRouting: SALE_FACEBOOK_ROUTING,
  replyChecks: [NO_AD_DISCLAIMER, NO_CASUAL_CLOSING, NO_MEDICAL_ADVICE, NO_CONTRADICT_CONSULTANT, NO_PHU_TRACH],
};
