// warehouse.ts — root agent cho NHÂN VIÊN KHO trong nhóm nhận hàng hoàn. Chỉ khai báo; luồng
// chạy lượt nằm ở agents/runtime/build-agent.ts.
//
// Bên ĐI HỎI của việc treo (§6): nhận mã hoàn không tra được đơn gốc → mở việc, hệ thống tự hỏi
// đại lý và tự báo kết quả về nhóm này (có thể 1-2 ngày sau).
//
// KHÔNG khai ORDER_TOOLS/DEALER_TOOLS: nhóm kho không thuộc đại lý nào, `roomCustomerId` luôn
// undefined nên mấy tool đó chỉ trả lỗi "chưa biết đại lý". Cần tra đơn thì đi qua nhân viên
// vận hành, đúng như trước khi có agent này.

import { internalOpsSpec } from "../../state/specs.ts";
import {
  COMMON_TOOLS,
  DOC_TOOLS,
  FEE_REMINDER_TOOLS,
  VISION_TOOLS,
  WAREHOUSE_ANNOUNCE_TOOLS,
  WORKFLOW_ASK_TOOLS,
  WORKFLOW_LIST_TOOLS,
} from "../../tools/index.ts";
import { WAREHOUSE_PROMPT } from "../prompts.ts";
import { AgentType, type RootAgentProfile } from "../types.ts";

export const warehouseProfile: RootAgentProfile = {
  agentType: AgentType.Warehouse,
  // Kho làm việc trong NHÓM → phục vụ group (và việc treo neo vào nhóm, không vào người gõ).
  directOnly: false,
  prompt: WAREHOUSE_PROMPT,
  memorySpec: internalOpsSpec,
  tools: [
    ...COMMON_TOOLS,
    ...WORKFLOW_ASK_TOOLS,
    ...WORKFLOW_LIST_TOOLS,
    // Kho chụp ảnh nhiều hơn gõ: tem mã vận đơn trên kiện hoàn, ảnh hàng vỡ/thiếu, phiếu giao
    // hàng. Đọc lười — chỉ mở ảnh khi nội dung ảnh cần cho việc đang xử lý.
    ...VISION_TOOLS,
    // Bảng kê/phiếu xuất gửi dạng file (PDF, Excel) — đọc cùng luật lười như ảnh.
    ...DOC_TOOLS,
    // Xin phát tin hết hàng cho toàn bộ đại lý. Tool tự gate theo `role_slug = warehouse`, và
    // đường phát còn một cửa nữa: người duyệt đích danh gõ /duyet-thongbao. Agent chỉ soạn và xin.
    ...WAREHOUSE_ANNOUNCE_TOOLS,
    // Giao hàng đòi cước → báo đại lý chủ đơn một tin.
    ...FEE_REMINDER_TOOLS,
  ],
};
