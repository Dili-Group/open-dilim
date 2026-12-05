// avatar-gender.ts — nhìn ảnh đại diện khách (Messenger `profile_pic`) để đoán nam/nữ cho cách gọi.
//
// TẠI SAO: tên hồ sơ không đoán được giới ~30% ca ("Minh Anh", "Thao Nguyen", tên không dấu) → agent
// gọi "anh/chị" suốt. Ảnh đại diện là MỘT người lớn rõ mặt thì đủ để gọi "anh"/"chị" thay vì chung
// chung. Đây là tín hiệu YẾU: ảnh có thể là con, người yêu, thần tượng → goi-ten.ts chỉ dùng nó khi
// tên không nói gì, và tên với ảnh nói ngược nhau thì về "anh/chị".
//
// Chỉ ba đáp án, không hỏi tuổi: đoán tuổi qua ảnh sai là gọi "cô" người ba mươi — khách nhớ lâu.
//
// Link ảnh lấy từ Graph (gọi bằng token của mình), nhưng vẫn là link ngoài → duyệt host trước khi
// tải, redirect đi theo tay và duyệt lại host từng bước (CDN Facebook hay 302 sang host ảnh khác).

import type { SpeakerGender } from "../context/speaker-block.ts";
import type { VisionReader } from "../llm/types.ts";
import { isAllowedHost, readImageBody } from "./image-vision.ts";
import { ImageReadError } from "./types.ts";

/** Host ảnh đại diện của Facebook: link Graph trả nằm ở fbsbx, ảnh thật nằm ở fbcdn. */
export const AVATAR_HOSTS: readonly string[] = ["fbsbx.com", "fbcdn.net"];
const MAX_REDIRECTS = 2;
const DOWNLOAD_TIMEOUT_MS = 5_000;

const ANSWER_GENDER: Readonly<Record<string, SpeakerGender>> = { NAM: "nam", NU: "nu" };

// Liệt kê hết ca KHONG_RO: model rẻ hay cố trả lời cho có — ảnh hai người cũng chọn một.
const AVATAR_QUESTION = [
  "Đây là ảnh đại diện một tài khoản mạng xã hội. Trả lời đúng MỘT từ, không giải thích:",
  "NAM — ảnh có đúng một người, là người lớn, thấy rõ mặt, rõ ràng là nam.",
  "NU — ảnh có đúng một người, là người lớn, thấy rõ mặt, rõ ràng là nữ.",
  "KHONG_RO — mọi trường hợp khác: không có người, từ hai người trở lên, trẻ em, tranh vẽ/hoạt" +
    " hình, che mặt, ảnh mờ, logo, phong cảnh, sản phẩm, hoặc không chắc.",
].join("\n");

export interface AvatarGenderPort {
  /** undefined = ảnh không cho kết luận (KHONG_RO, hoặc model trả gì khác ba đáp án). */
  classify(url: string, signal?: AbortSignal): Promise<SpeakerGender | undefined>;
}

export class AvatarGenderVision implements AvatarGenderPort {
  constructor(
    private readonly reader: VisionReader,
    private readonly allowedHosts: readonly string[] = AVATAR_HOSTS,
    /** Điểm tiêm cho test — chạy thật luôn là fetch của runtime. */
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async classify(url: string, signal?: AbortSignal): Promise<SpeakerGender | undefined> {
    const image = await this.#download(url, signal);
    const answer = await this.reader.describe({
      imageBase64: image.base64,
      mimeType: image.mimeType,
      question: AVATAR_QUESTION,
      ...(signal === undefined ? {} : { signal }),
    });
    return parseAvatarAnswer(answer);
  }

  async #download(raw: string, signal?: AbortSignal): Promise<{ base64: string; mimeType: string }> {
    const timeout = AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS);
    const merged = signal === undefined ? timeout : AbortSignal.any([signal, timeout]);
    let url = this.#checkUrl(raw);
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const response = await this.fetchImpl(url, { redirect: "manual", signal: merged });
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location");
        if (location === null) throw new ImageReadError("Avatar redirect thiếu Location");
        url = this.#checkUrl(new URL(location, url).toString());
        continue;
      }
      if (!response.ok) throw new ImageReadError(`Avatar trả lỗi ${response.status}`);
      return readImageBody(response);
    }
    throw new ImageReadError(`Avatar redirect quá ${MAX_REDIRECTS} lần`);
  }

  /** Duyệt TRƯỚC khi chạm mạng: chỉ https, chỉ host ảnh Facebook. */
  #checkUrl(raw: string): URL {
    let url: URL;
    try {
      url = new URL(raw);
    } catch {
      throw new ImageReadError("Link avatar không hợp lệ");
    }
    if (url.protocol !== "https:" || !isAllowedHost(url.hostname, this.allowedHosts)) {
      throw new ImageReadError(`Link avatar ngoài host được phép: ${url.hostname}`);
    }
    return url;
  }
}

/** Chỉ nhận đúng NAM/NU (bỏ dấu câu, hoa/thường, "NỮ" có dấu). Mọi thứ khác → không kết luận. */
export function parseAvatarAnswer(answer: string): SpeakerGender | undefined {
  const word = answer
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toUpperCase()
    .replace(/[^A-Z_]/g, "");
  return ANSWER_GENDER[word];
}
