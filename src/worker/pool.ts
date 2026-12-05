// pool.ts — spawn N worker consume broker (design §worker pool.ts). Mỗi worker: take → order-lock
// theo conversationId → handle. Trả handle để bootstrap stop sạch khi shutdown.

import { ConversationLock } from "./lock.ts";
import { handleEnvelope } from "./handler.ts";
import { isSuperseded } from "./burst.ts";
import { captureError } from "../observability/sentry.ts";
import type { AgentResult } from "../types/index.ts";
import type { WorkerPoolDeps } from "./types.ts";

export interface RunningWorkers {
  /** Dừng nhận việc mới, chờ các worker đang chạy thoát vòng. */
  stop(): Promise<void>;
}

export function startWorkers(deps: WorkerPoolDeps): RunningWorkers {
  const controller = new AbortController();
  const lock = new ConversationLock();
  const loops: Promise<void>[] = [];
  for (let i = 0; i < deps.workerCount; i++) {
    loops.push(workerLoop(deps, lock, controller.signal));
  }

  return {
    async stop(): Promise<void> {
      controller.abort();
      await Promise.all(loops);
    },
  };
}

async function workerLoop(
  deps: WorkerPoolDeps,
  lock: ConversationLock,
  signal: AbortSignal,
): Promise<void> {
  while (!signal.aborted) {
    const delivery = await deps.broker.take(signal);
    if (delivery === null) break; // aborted
    const envelope = delivery.envelope;
    // Serialize theo phòng. handleEnvelope trả AgentResult — lỗi là GIÁ TRỊ (status="failed"),
    // không phải exception → lock không có gì để reject. Hợp đồng nằm ở KIỂU, không ở comment.
    //
    // Deadline RIÊNG từng lượt, gộp với signal shutdown: bên nào abort trước thắng. Không dùng
    // thẳng `signal` (chỉ tắt khi shutdown) vì một lượt treo giữ luôn lock phòng — cả phòng đứng.
    // Đặt TRONG lock: đồng hồ chỉ tính lúc thật sự xử lý, không tính lúc xếp hàng sau lượt trước —
    // nếu không, một phòng dồn tin là cả hàng chờ hết hạn oan rồi đi DLQ.
    const result = await lock.run(envelope.conversationId, async (): Promise<AgentResult> => {
      // Gom tin gửi liên tiếp (burst.ts): chờ cửa sổ của kênh, soi vạch — có tin mới hơn thì lượt
      // này thôi, tin đó trả lời thay và đã đọc được tin này trong history. Đặt TRONG lock để cửa
      // sổ chờ chỉ tính lúc thật tới lượt phòng, và lượt bị bỏ nhả lock ngay cho tin kế.
      //
      // Cửa sổ chỉ nghe shutdown; deadline lượt bắt đầu SAU cửa sổ — kênh đặt cửa sổ dài không
      // được ăn vào thời gian dành cho LLM.
      const windowMs = deps.burstWindows?.get(envelope.channel) ?? deps.burstWindowMs;
      if (await isSuperseded(deps.turns, envelope, signal, windowMs)) {
        // Lượt bị bỏ KHÔNG đi qua handler nên không có dòng thời gian nào — nếu không log ở đây thì
        // tin biến mất khỏi log mà không ai biết vì sao.
        // eslint-disable-next-line no-console
        console.log(`[worker] bỏ lượt ${envelope.msgId} phòng ${envelope.conversationId}: có tin mới hơn`);
        return { status: "ignored", reason: "superseded" };
      }
      const turnSignal = AbortSignal.any([signal, AbortSignal.timeout(deps.turnTimeoutMs)]);
      return handleEnvelope(deps, envelope, turnSignal);
    });
    // failed = hỏng hạ tầng/LLM (DB chết, kênh chết) → KHÔNG ack, để broker giao lại; lặp hoài
    // thì broker tự đẩy DLQ. reply/suspended = lượt đã xong đúng nghĩa vụ → ack.
    if (result.status === "failed") {
      console.error(`[worker] msg ${envelope.msgId} hỏng ở bước ${result.step}:`, result.error);
      captureError(result.error, "worker.turn", {
        step: result.step,
        channel: envelope.channel,
        msgId: envelope.msgId,
        conversationId: envelope.conversationId,
      });
    }
    try {
      if (result.status === "failed") await delivery.retryLater();
      else await delivery.ack();
    } catch (err) {
      // Ack hỏng (Redis chớp tắt) không được giết worker: message ở lại PEL, lượt sau reclaim.
      console.error(`[worker] chốt trạng thái msg ${envelope.msgId} hỏng:`, err);
      captureError(err, "worker.ack", { channel: envelope.channel, msgId: envelope.msgId });
    }
  }
}
