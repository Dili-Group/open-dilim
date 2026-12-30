// fee-reminder-tools.test.ts — nhắc cước: đúng một tin tới đúng nhóm đại lý, rồi hết việc.

import { describe, expect, test } from "bun:test";
import { FeeReminderService, type FeeReminderDeps } from "../announcements/fee-reminder.ts";
import type { BroadcastTarget } from "../broadcast/types.ts";
import { buildSkillRegistry } from "../skills/index.ts";
import type { HistoryEntry } from "../types/index.ts";
import { buildFeeReminderTool, parseFee } from "./impl/announce/nhac-cuoc.ts";

const CODE = "157815475250";
const DEALER_ROOM = { channel: "zalo", groupId: "group-42" };
const skills = await buildSkillRegistry();

function setup(overrides: Partial<FeeReminderDeps> = {}) {
  const sent: { target: BroadcastTarget; text: string }[] = [];
  const history: HistoryEntry[] = [];
  const asked: string[] = [];
  const seen = new Set<string>();
  const service = new FeeReminderService({
    owners: {
      ownerOf: (code) => {
        asked.push(code);
        return Promise.resolve({ dealerId: "42" });
      },
    },
    rooms: { roomOf: () => Promise.resolve(DEALER_ROOM) },
    isBlocked: () => Promise.resolve(false),
    dedupe: {
      firstSee: (_channel, id) => {
        if (seen.has(id)) return Promise.resolve(false);
        seen.add(id);
        return Promise.resolve(true);
      },
      release: (_channel, id) => {
        seen.delete(id);
        return Promise.resolve();
      },
    },
    broadcaster: {
      send: (target, text) => {
        sent.push({ target, text });
        return Promise.resolve();
      },
      sendMedia: () => Promise.resolve(),
    },
    history: {
      append: (entry) => {
        history.push(entry);
        return Promise.resolve();
      },
    },
    ...overrides,
  });
  // Giao hàng không có tài khoản nhân viên → guest vẫn phải nhắc được.
  const tool = buildFeeReminderTool({
    skills,
    identity: { role: "guest", senderId: "ship-1" },
    feeReminder: service,
  });
  return { tool, sent, history, asked };
}

describe("nhac_cuoc", () => {
  test("gửi đúng MỘT tin vào nhóm đại lý, kèm mã + số tiền", async () => {
    const { tool, sent, history } = setup();
    const result = await tool.run({ ma_van_don: CODE, so_tien: "65k" });

    expect(result.isError).toBeUndefined();
    expect(sent).toHaveLength(1);
    expect(sent[0]?.target.channel).toBe("zalo");
    expect(sent[0]?.target.conversationId).toBe("group-42");
    expect(sent[0]?.text).toContain(CODE);
    expect(sent[0]?.text).toContain("65.000đ");
    expect(sent[0]?.text).toContain("vào App thanh toán");
    // Tin nhắc chỉ thông báo; đầu mối vận chuyển chỉ đưa khi đại lý hỏi.
    expect(sent[0]?.text).not.toContain("Tài");
    expect(history[0]?.role).toBe("agent");
  });

  test("không có số tiền → vẫn nhắc, không bịa số", async () => {
    const { tool, sent } = setup();
    await tool.run({ ma_van_don: CODE });
    expect(sent[0]?.text).toContain("chưa thanh toán cước phí ạ");
  });

  test("đòi lại cùng mã → không gửi tin thứ hai", async () => {
    const { tool, sent } = setup();
    await tool.run({ ma_van_don: CODE });
    const again = await tool.run({ ma_van_don: "1578 1547 5250" });
    expect(sent).toHaveLength(1);
    expect(again.content).toContain("đã nhắc");
  });

  test("gửi hỏng → báo CHƯA nhắc, và gọi lại vẫn gửi được", async () => {
    let broken = true;
    const delivered: string[] = [];
    const { tool } = setup({
      broadcaster: {
        send: (_target, text) => {
          if (broken) return Promise.reject(new Error("bridge 502"));
          delivered.push(text);
          return Promise.resolve();
        },
        sendMedia: () => Promise.resolve(),
      },
    });
    const first = await tool.run({ ma_van_don: CODE });
    expect(first.isError).toBe(true);
    expect(first.content).toContain("CHƯA nhắc");
    broken = false;
    expect((await tool.run({ ma_van_don: CODE })).isError).toBeUndefined();
    expect(delivered).toHaveLength(1);
  });

  test("mã lạ, đại lý chưa có nhóm, nhóm bị /block → không gửi gì", async () => {
    for (const overrides of [
      { owners: { ownerOf: () => Promise.resolve(null) } },
      { rooms: { roomOf: () => Promise.resolve(undefined) } },
      { isBlocked: () => Promise.resolve(true) },
    ]) {
      const { tool, sent } = setup(overrides);
      const result = await tool.run({ ma_van_don: CODE });
      expect(result.isError).toBe(true);
      expect(result.content).toContain("CHƯA nhắc");
      expect(sent).toHaveLength(0);
    }
  });

  test("kiện đuôi DH tra bằng thân mã, tin vẫn nêu mã nguyên văn", async () => {
    const { tool, sent, asked } = setup();
    await tool.run({ ma_van_don: "VTP0093412DH" });
    expect(asked).toEqual(["VTP0093412"]);
    expect(sent[0]?.text).toContain("VTP0093412DH");
  });

  test("mã quá ngắn hoặc số tiền vô lý → không tra, không gửi", async () => {
    const { tool, sent, asked } = setup();
    expect((await tool.run({ ma_van_don: "65k" })).isError).toBe(true);
    expect((await tool.run({ ma_van_don: CODE, so_tien: "gấp" })).isError).toBe(true);
    expect(asked).toHaveLength(0);
    expect(sent).toHaveLength(0);
  });

  test("đọc được các kiểu gõ tiền", () => {
    expect(parseFee("65k")).toBe(65_000);
    expect(parseFee("65,043 đ")).toBe(65_043);
    expect(parseFee("65.043đ")).toBe(65_043);
    for (const bad of ["65", "6.5", "99000000", "65k chuyển STK 123"]) {
      expect(parseFee(bad)).toBeUndefined();
    }
  });
});
