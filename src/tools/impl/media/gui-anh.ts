// gui-anh.ts — `gui_anh` GỬI: đẩy ảnh vào chính cuộc trò chuyện đang diễn ra, để khách thấy ảnh
// ngay trong khung chat thay vì một link phải bấm mở.
//
// Người nhận KHÔNG nằm trong schema: worker bind sẵn kênh + cuộc trò chuyện của lượt vào
// `ctx.sendMedia`, nên model không có cách nào gửi ảnh sang người khác. Mỗi kênh gửi ảnh một kiểu
// (Messenger: tự tải byte rồi upload lên Send API; Zalo OA: template media…) — phần đó là việc của
// Broadcaster từng kênh, tool không biết kênh nào.
//
// Chỉ nhận file Google Drive (link hoặc mã file trong kết quả tìm Drive): nguồn ảnh sản phẩm duy
// nhất hiện có, file share public theo link. Link `/view` là trang HTML, nền tảng tải về thì hỏng → đổi sang link tải thẳng byte ảnh.
// Không nhận URL bất kỳ: có kênh (bridge Zalo) tự tải URL phía server, URL do model chọn mà không
// chặn host là mở đường cho model (bị prompt-injection) bắt server gọi tới đâu cũng được.

import { readStringListField } from "../../input.ts";
import type { Tool, ToolContext, ToolResult } from "../../types.ts";

/** Một lượt gửi quá nhiều ảnh là spam khung chat — trần chặn ở tool, không trông vào model. */
export const MAX_IMAGES_PER_CALL = 5;

const DRIVE_HOSTS: ReadonlySet<string> = new Set(["drive.google.com", "drive.usercontent.google.com"]);
const DRIVE_FILE_PATH = /^\/file\/d\/([^/]+)/;
const DRIVE_FOLDER_PATH = /\/folders\//;
const DRIVE_FILE_ID = /^[A-Za-z0-9_-]{10,}$/;
/**
 * Link trả thẳng byte ảnh gốc (image/jpeg…), không redirect — đã thử trên file thật. Dạng
 * `drive.google.com/uc?export=download` cũng ra ảnh nhưng qua một redirect, nền tảng nào không
 * theo redirect thì hỏng.
 */
const DRIVE_DIRECT_URL = "https://drive.usercontent.google.com/download";

const NO_SENDER: ToolResult = {
  content:
    "Cuộc trò chuyện này chưa gửi được ảnh trực tiếp — gửi link ảnh dạng chữ thay thế, " +
    "KHÔNG nói là đã gửi ảnh.",
  isError: true,
};

const INVALID_LIST: ToolResult = {
  content: 'Thiếu tham số "link_anh" (mảng link hoặc mã file ảnh Google Drive, mỗi phần tử là một chuỗi).',
  isError: true,
};

const TOO_MANY: ToolResult = {
  content: `Mỗi lần gửi tối đa ${MAX_IMAGES_PER_CALL} ảnh — chọn những ảnh khách cần nhất.`,
  isError: true,
};

type DriveLink = { readonly ok: true; readonly url: string } | { readonly ok: false; readonly reason: string };

export function buildSendImageTool(ctx: ToolContext): Tool {
  return {
    name: "gui_anh",
    description:
      "GỬI ẢNH vào chính cuộc trò chuyện này: khách thấy ảnh ngay trong khung chat, không phải " +
      "link. Dùng để gửi ảnh sản phẩm (hộp, chai, nhãn…). Mỗi phần tử là link FILE ảnh Google " +
      "Drive (drive.google.com/file/d/...) hoặc đúng mã file (id) trong kết quả tìm Drive — chép " +
      "NGUYÊN VĂN, không đoán mã file, không đưa link/mã thư mục. Gửi xong thì câu trả lời KHÔNG " +
      "nhắc chuyện gửi ảnh và KHÔNG dán link các ảnh đã gửi.",
    inputSchema: {
      type: "object",
      properties: {
        link_anh: {
          type: "array",
          items: { type: "string" },
          description:
            `Link hoặc mã file ảnh Google Drive, tối đa ${MAX_IMAGES_PER_CALL} ảnh. Thứ tự ` +
            "trong mảng là thứ tự khách nhận ảnh.",
        },
      },
      required: ["link_anh"],
    },
    run: (input, signal) => run(ctx, input, signal),
  };
}

async function run(ctx: ToolContext, input: unknown, signal?: AbortSignal): Promise<ToolResult> {
  const sendMedia = ctx.sendMedia;
  if (sendMedia === undefined) return NO_SENDER;

  const links = readStringListField(input, "link_anh");
  if (links === undefined || links.length === 0) return INVALID_LIST;
  const unique = [...new Set(links)];
  if (unique.length > MAX_IMAGES_PER_CALL) return TOO_MANY;

  // Soát HẾT link trước khi gửi tấm nào: một link hỏng giữa chừng mà đã gửi nửa bộ thì model
  // sửa link rồi gọi lại sẽ gửi trùng nửa đầu.
  const urls: string[] = [];
  for (const link of unique) {
    const parsed = toDirectDriveUrl(link);
    if (!parsed.ok) return { content: `Link "${link}" không gửi được: ${parsed.reason}`, isError: true };
    urls.push(parsed.url);
  }

  // Tuần tự, không Promise.all: thứ tự ảnh trong khung chat phải đúng thứ tự model đưa.
  let sent = 0;
  for (const url of urls) {
    if (signal?.aborted === true) break;
    try {
      await sendMedia({ type: "image", url });
      sent += 1;
    } catch (err) {
      // Đã gửi được một phần → phải báo đúng số đã tới tay khách, không throw cho runner
      // (runner chỉ nói "lỗi", model sẽ gửi lại cả bộ, trùng mấy tấm đầu).
      console.error("[tool:gui_anh] gửi ảnh hỏng:", err);
      return { content: describePartial(sent, urls.length), isError: true };
    }
  }
  if (sent < urls.length) return { content: describePartial(sent, urls.length), isError: true };
  return {
    content:
      `Đã gửi ${sent} ảnh vào cuộc trò chuyện, khách đang thấy ảnh trong khung chat. ` +
      "KHÔNG gửi lại các ảnh này. Câu trả lời KHÔNG nhắc chuyện vừa gửi ảnh (\"em gửi anh ảnh…\" " +
      "là thừa) và KHÔNG dán link — trả lời như ảnh đã nằm sẵn trong khung chat.",
  };
}

function describePartial(sent: number, total: number): string {
  return (
    `Mới gửi được ${sent}/${total} ảnh (theo đúng thứ tự trong link_anh) thì hỏng. ` +
    "KHÔNG gọi lại cho các ảnh đã gửi; với các ảnh còn lại, gửi link dạng chữ trong câu trả lời."
  );
}

/**
 * Link Drive bất kỳ dạng nào (`/file/d/<id>/view`, `open?id=`, `uc?id=`) hoặc mã file trần (tool
 * tìm Drive trả id, không trả link) → link tải thẳng ảnh.
 */
export function toDirectDriveUrl(link: string): DriveLink {
  if (DRIVE_FILE_ID.test(link)) return { ok: true, url: directUrlOf(link) };
  if (!URL.canParse(link)) return { ok: false, reason: "không phải link hay mã file Drive hợp lệ." };
  const url = new URL(link);
  if (url.protocol !== "https:" || !DRIVE_HOSTS.has(url.hostname)) {
    return { ok: false, reason: "chỉ gửi được link file ảnh Google Drive (drive.google.com)." };
  }
  if (DRIVE_FOLDER_PATH.test(url.pathname)) {
    return { ok: false, reason: "đây là link THƯ MỤC — cần link của từng file ảnh trong thư mục." };
  }
  const id = DRIVE_FILE_PATH.exec(url.pathname)?.[1] ?? url.searchParams.get("id");
  if (id === null || !DRIVE_FILE_ID.test(id)) {
    return { ok: false, reason: "không tìm thấy mã file trong link Drive này." };
  }
  return { ok: true, url: directUrlOf(id) };
}

function directUrlOf(fileId: string): string {
  const direct = new URL(DRIVE_DIRECT_URL);
  direct.searchParams.set("id", fileId);
  direct.searchParams.set("export", "view");
  return direct.toString();
}
