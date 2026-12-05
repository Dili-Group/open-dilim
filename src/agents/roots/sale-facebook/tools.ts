// tools.ts — bộ tool chung của root sale-facebook và các sub của nó (trừ `khieu-nai`, cố ý bớt).
//
// Sub dùng cùng bộ với root: router chọn sub bằng text (đính kèm chỉ là nhãn), tin "ok đây" + ảnh
// có thể vào sub xã giao — sub đó vẫn phải xem được ảnh.
// Cả ba bộ đều CHỈ ĐỌC thứ khách tự gửi, nên giữ đủ không mở thêm dữ liệu riêng của ai.
//
// Tách file riêng để subs/*.ts import mà không vòng qua index.ts (index import subs).

import { COMMON_TOOLS, DOC_TOOLS, VISION_TOOLS } from "../../../tools/index.ts";
import type { ToolFactory } from "../../../tools/types.ts";

export const SALE_FACEBOOK_TOOLS: readonly ToolFactory[] = [...COMMON_TOOLS, ...VISION_TOOLS, ...DOC_TOOLS];
