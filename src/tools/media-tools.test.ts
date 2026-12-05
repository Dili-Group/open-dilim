// Test `gui_anh` trên sender GIẢ (không mạng). Những thứ phải chốt:
//   1. Lượt không có sender → isError, dặn KHÔNG nói đã gửi ảnh.
//   2. Input model untrusted: thiếu/rác → isError, không gửi gì.
//   3. Link Drive mọi dạng → link tải thẳng byte ảnh; link ngoài Drive / thư mục → từ chối.
//   4. Một link hỏng → KHÔNG gửi tấm nào (soát hết trước khi gửi).
//   5. Gửi tuần tự đúng thứ tự; hỏng giữa chừng → báo đúng số đã tới tay khách, không throw.

import { describe, expect, test } from "bun:test";
import type { OutboundMedia } from "../broadcast/types.ts";
import type { Identity } from "../flash-command/types.ts";
import { buildSkillRegistry } from "../skills/index.ts";
import type { SkillRegistry } from "../skills/registry.ts";
import { buildSendImageTool, MAX_IMAGES_PER_CALL, toDirectDriveUrl } from "./impl/media/gui-anh.ts";
import type { ToolContext } from "./types.ts";

const GUEST: Identity = { role: "guest", senderId: "psid-1" };
const ID_HOP = "1vEPcf2Tm754rAYHIDnkjzqA2J_UjRJLG";
const ID_CHAI = "1wUc7HTN8JvU0_dcjGPm8U3H45gxTqGco";
const VIEW_HOP = `https://drive.google.com/file/d/${ID_HOP}/view`;
const VIEW_CHAI = `https://drive.google.com/file/d/${ID_CHAI}/view?usp=sharing`;
const DIRECT_HOP = `https://drive.usercontent.google.com/download?id=${ID_HOP}&export=view`;
const DIRECT_CHAI = `https://drive.usercontent.google.com/download?id=${ID_CHAI}&export=view`;

const skills: SkillRegistry = await buildSkillRegistry();

class FakeSender {
  readonly sent: OutboundMedia[] = [];
  constructor(private readonly failAt?: number) {}
  readonly send = (media: OutboundMedia): Promise<void> => {
    if (this.sent.length === this.failAt) return Promise.reject(new Error("Meta trả HTTP 500"));
    this.sent.push(media);
    return Promise.resolve();
  };
}

function contextOf(sender?: FakeSender): ToolContext {
  return { skills, identity: GUEST, sendMedia: sender?.send };
}

describe("toDirectDriveUrl", () => {
  test("link /file/d/<id>/view → link tải thẳng", () => {
    expect(toDirectDriveUrl(VIEW_HOP)).toEqual({ ok: true, url: DIRECT_HOP });
  });

  test("open?id= và uc?id= → cùng link tải thẳng", () => {
    expect(toDirectDriveUrl(`https://drive.google.com/open?id=${ID_HOP}`)).toEqual({ ok: true, url: DIRECT_HOP });
    expect(toDirectDriveUrl(`https://drive.google.com/uc?export=download&id=${ID_HOP}`)).toEqual({
      ok: true,
      url: DIRECT_HOP,
    });
  });

  test("mã file trần (kết quả tìm Drive trả id, không trả link) → link tải thẳng", () => {
    expect(toDirectDriveUrl(ID_HOP)).toEqual({ ok: true, url: DIRECT_HOP });
  });

  test("link thư mục → từ chối, nói rõ cần link từng file", () => {
    const result = toDirectDriveUrl("https://drive.google.com/drive/folders/1XpHsn5JmWDWaurca46jy9ixO50_nFDr-");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain("THƯ MỤC");
  });

  test("host ngoài Drive, http thường, rác → từ chối", () => {
    expect(toDirectDriveUrl("https://evil.example/file/d/abcdefghijk/view").ok).toBe(false);
    expect(toDirectDriveUrl(`http://drive.google.com/file/d/${ID_HOP}/view`).ok).toBe(false);
    expect(toDirectDriveUrl("không phải link").ok).toBe(false);
  });

  test("mã file lạ (ký tự ngoài bộ mã Drive) → từ chối", () => {
    expect(toDirectDriveUrl("https://drive.google.com/file/d/abc%22def/view").ok).toBe(false);
  });
});

describe("gui_anh", () => {
  test("lượt không có sender → isError, dặn KHÔNG nói đã gửi ảnh", async () => {
    const result = await buildSendImageTool(contextOf()).run({ link_anh: [VIEW_HOP] });

    expect(result.isError).toBe(true);
    expect(result.content).toContain("KHÔNG nói là đã gửi ảnh");
  });

  test("thiếu link_anh / mảng rỗng / phần tử rác → isError, không gửi gì", async () => {
    const sender = new FakeSender();
    const tool = buildSendImageTool(contextOf(sender));

    expect((await tool.run({})).isError).toBe(true);
    expect((await tool.run({ link_anh: [] })).isError).toBe(true);
    expect((await tool.run({ link_anh: [VIEW_HOP, 42] })).isError).toBe(true);
    expect(sender.sent).toHaveLength(0);
  });

  test(`quá ${MAX_IMAGES_PER_CALL} ảnh → isError, không gửi gì`, async () => {
    const sender = new FakeSender();
    const links = Array.from({ length: MAX_IMAGES_PER_CALL + 1 }, (_, i) =>
      `https://drive.google.com/file/d/${ID_HOP.slice(0, -2)}${String(i).padStart(2, "0")}/view`,
    );
    const result = await buildSendImageTool(contextOf(sender)).run({ link_anh: links });

    expect(result.isError).toBe(true);
    expect(sender.sent).toHaveLength(0);
  });

  test("một link hỏng → KHÔNG gửi tấm nào, nêu đúng link hỏng", async () => {
    const sender = new FakeSender();
    const bad = "https://drive.google.com/drive/folders/1XpHsn5JmWDWaurca46jy9ixO50_nFDr-";
    const result = await buildSendImageTool(contextOf(sender)).run({ link_anh: [VIEW_HOP, bad] });

    expect(result.isError).toBe(true);
    expect(result.content).toContain(bad);
    expect(sender.sent).toHaveLength(0);
  });

  test("gửi đúng thứ tự, dạng ảnh, link tải thẳng; trùng link chỉ gửi một lần", async () => {
    const sender = new FakeSender();
    const result = await buildSendImageTool(contextOf(sender)).run({
      link_anh: [VIEW_HOP, VIEW_CHAI, VIEW_HOP],
    });

    expect(result.isError).toBeUndefined();
    expect(result.content).toContain("Đã gửi 2 ảnh");
    expect(sender.sent).toEqual([
      { type: "image", url: DIRECT_HOP },
      { type: "image", url: DIRECT_CHAI },
    ]);
  });

  test("hỏng ở tấm thứ hai → isError báo 1/2, KHÔNG throw", async () => {
    const sender = new FakeSender(1);
    const result = await buildSendImageTool(contextOf(sender)).run({ link_anh: [VIEW_HOP, VIEW_CHAI] });

    expect(result.isError).toBe(true);
    expect(result.content).toContain("1/2");
    expect(sender.sent).toEqual([{ type: "image", url: DIRECT_HOP }]);
  });

  test("lượt đã huỷ → không gửi thêm, báo số đã gửi", async () => {
    const sender = new FakeSender();
    const result = await buildSendImageTool(contextOf(sender)).run(
      { link_anh: [VIEW_HOP] },
      AbortSignal.abort(),
    );

    expect(result.isError).toBe(true);
    expect(result.content).toContain("0/1");
    expect(sender.sent).toHaveLength(0);
  });
});

