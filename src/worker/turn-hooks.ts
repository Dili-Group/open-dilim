// turn-hooks.ts — hook RIÊNG từng kênh, chạy trong worker SAU khi nạp history và TRƯỚC khi gọi LLM.
//
// Vì sao ở worker chứ không ở gateway: gateway phải ACK 202 ngay và adapter parse thuần, không I/O.
// Việc cần gọi ra ngoài (Graph API lấy hồ sơ khách…) đặt ở đây thì chỉ làm chậm lượt trả lời, không
// làm chậm webhook.
//
// Hook TRẢ dữ liệu, handler quyết dùng vào đâu — hook không tự sửa context. Hook hỏng = lượt vẫn
// chạy như không có hook: thiếu tên/giới tính chỉ làm câu trả lời kém cá nhân, không được làm mất nó.

import type { Envelope, HistoryEntry } from "../types/index.ts";
import type { SpeakerGender } from "../context/speaker-block.ts";

export interface TurnHookInput {
  readonly envelope: Envelope;
  /** Cửa sổ history phòng, đã gồm chính tin này (ingest append trước khi publish). */
  readonly history: readonly HistoryEntry[];
  readonly signal?: AbortSignal;
}

/** Hồ sơ người GÕ lượt này do kênh cung cấp. Mọi field là do người dùng tự khai trên kênh. */
export interface SenderProfile {
  /** Tên hiển thị — người dùng tự đặt, UNTRUSTED. */
  readonly name?: string;
  readonly gender?: SpeakerGender;
  /**
   * Giới ĐOÁN từ ảnh đại diện (một người lớn rõ mặt) — suy đoán, không phải tự khai. Chỉ dùng để
   * chọn cách gọi khi tên không đoán được; không in vào khối system như `gender`.
   */
  readonly avatarGender?: SpeakerGender;
}

export interface TurnHookResult {
  readonly profile?: SenderProfile;
}

export interface TurnHook {
  /** Tên để log khi hook hỏng. */
  readonly name: string;
  run(input: TurnHookInput): Promise<TurnHookResult>;
}

/** channel → hook của kênh đó, chạy theo đúng thứ tự khai. */
export type TurnHookRegistry = ReadonlyMap<string, readonly TurnHook[]>;

/**
 * Chạy tuần tự các hook của kênh, gộp kết quả (hook sau ghi đè field hook trước). Tuần tự vì hook
 * sau có quyền dựa vào hiệu ứng của hook trước; kênh chỉ có một vài hook nên không đáng song song.
 *
 * Mỗi hook cô lập lỗi riêng. Log CHỈ tên hook + message lỗi — không log hồ sơ (PII).
 */
export async function runTurnHooks(
  hooks: readonly TurnHook[],
  input: TurnHookInput,
): Promise<TurnHookResult> {
  let profile: SenderProfile | undefined;

  for (const hook of hooks) {
    try {
      const result = await hook.run(input);
      if (result.profile !== undefined) profile = { ...profile, ...result.profile };
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      console.warn(`[hook] ${hook.name} kênh ${input.envelope.channel} lỗi, bỏ qua: ${reason}`);
    }
  }
  return profile === undefined ? {} : { profile };
}
