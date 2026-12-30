// index.ts — COMPOSITION ROOT. Nơi DUY NHẤT wiring toàn hệ thống (ARCHITECTURE.md §bootstrap).
// Đổi broker/adapter/provider chỉ sửa ở đây; tầng khác nhận qua port, không tự dựng kết nối.
//
// bootstrap() = dựng service (DI). start() = bootstrap + khởi động gateway + worker pool.
// src/index.ts (entrypoint) chỉ gọi start() rồi wire signal shutdown.

import { dedicatedRooms, startGateway, type IngestDeps } from "../message-ingest/index.ts";
import { buildSkillRegistry, type SkillRegistry } from "../skills/index.ts";
import { flashRegistry } from "../flash-command/index.ts";
import { closeDb, sql } from "../db/client.ts";
import { SqlUsageStore } from "../usage/index.ts";
import { closeRedis, commandOf, redis } from "../redis/client.ts";
import { buildBroker } from "../broker/index.ts";
import { buildLlmProvider, buildMemoryLlmProvider, buildVisionReader } from "../llm/index.ts";
import {
  KbDigestExtractor,
  KbDigestService,
  KbReviewService,
  SqlKbDigestStore,
  startKbDigestPoller,
} from "../kb-digest/index.ts";
import { AvatarGenderVision, CdnImageVision, type VisionPort } from "../vision/index.ts";
import { AnydocDocReader, type DocPort } from "../doc/index.ts";
import { buildMcpRegistry } from "../mcp/index.ts";
import { buildAgentRegistry, type AgentRegistry } from "../agents/index.ts";
import {
  BroadcastRouter,
  ConsoleBroadcaster,
  ConsoleTypingSender,
  TypingFactory,
  ZaloBroadcaster,
  ZaloOaBroadcaster,
  MessengerBroadcaster,
  MessengerTypingSender,
  ZaloOaTokenSource,
  ZaloTypingSender,
} from "../broadcast/index.ts";
import {
  CachedIdentityResolver,
  SqlCustomerRoomLookup,
  SqlGroupCustomerLookup,
  SqlIdentityRepo,
  SqlIdentityResolver,
} from "../auth/index.ts";
import { OperationalOpsPort } from "../operational/ops-port.ts";
import { AgentApiClient } from "../operational/agent-api.ts";
import { AgentApiOrderPort } from "../operational/order-api.ts";
import { AgentApiDealerPort } from "../operational/profile-api.ts";
import { AgentApiDiscountPort } from "../operational/discount-api.ts";
import { AgentApiDailyPort } from "../operational/daily-api.ts";
import { AgentApiInternalOrdersPort } from "../operational/internal-api.ts";
import { AgentApiInventoryCountPort } from "../operational/inventory-count-api.ts";
import { AgentApiPoscakePort } from "../operational/poscake-api.ts";
import { AgentApiCustomerZaloPort } from "../operational/customer-zalo-api.ts";
import { AgentApiOrderConfirmPort } from "../operational/xac-nhan-api.ts";
import { AgentApiOrderOwnerPort } from "../operational/owner-api.ts";
import { AgentApiRetailPricingPort } from "../operational/pricing-api.ts";
import {
  SqlPendingStore,
  WorkflowService,
  buildWorkflowRegistry,
  startWorkflowPoller,
} from "../workflows/index.ts";
import {
  AnnouncementService,
  FeeReminderService,
  RedisDraftStore,
  SqlAnnouncementStore,
  SqlDealerRoomLookup,
  startAnnouncementPoller,
} from "../announcements/index.ts";
import { SqlApproverRoomLookup } from "../announcements/store.ts";
import { RedisSpeakerTracker } from "../state/speaker-tracker.ts";
import {
  buildDedupe,
  buildTurnMarker,
  buildHistoryStore,
  buildMessageLog,
  buildThreadSettings,
  sqlExecutor,
  buildMemoryStore,
  buildMemoryWriters,
  buildCompactor,
  type MemoryStore,
} from "../state/index.ts";
import { startWorkers } from "../worker/index.ts";
import { MessengerProfileHook } from "../worker/hooks/messenger-profile.ts";
import type { TurnHook } from "../worker/turn-hooks.ts";
import {
  ProactiveIngest,
  RedisProactivePending,
  buildProactiveClassify,
  buildProactiveVerify,
  proactiveSpecFor,
  startProactivePoller,
} from "../proactive/index.ts";
import { JevJudge } from "../judge/index.ts";
import { SqlJobRepo, startScheduler } from "../scheduler/index.ts";
import { checkInfra, loadConfig } from "./env.ts";
import { OPERATIONS_CHANNEL, type BaseChannelConfig } from "../config.ts";
import { type RunningSystem, type Services } from "./container.ts";

/**
 * Dựng mọi service (DI). Fail-fast: env thiếu (loadConfig) / DB+Redis chưa lên (checkInfra) /
 * consumer group không tạo được (buildBroker) / skill def hỏng đều throw TRƯỚC khi mở port.
 */
export async function bootstrap(): Promise<Services> {
  const config = loadConfig();
  await checkInfra();
  const skills = await buildSkillRegistry();

  // Port ingress trên Redis — 1 instance broker, 2 góc nhìn: publish (ingest) + take/ack (worker).
  // History cũng 1 instance: ingest append, worker recent. State nằm ngoài process → restart app
  // không mất queue lẫn ngữ cảnh ngắn hạn.
  const broker = await buildBroker();
  const history = buildHistoryStore();
  const dedupe = buildDedupe();
  // Vạch "ai vừa nói": ingest dùng để phát hiện đổi người nói → đẩy envelope `distill`.
  const speakers = new RedisSpeakerTracker(commandOf(redis));
  // Vạch "tin mới nhất phòng": ingest nâng, pool soi để gom tin gửi liên tiếp thành một lượt.
  const turns = buildTurnMarker();
  // Raw log bền knowledge base: mọi tin qua ingest vào Postgres, best-effort (gateway tự nuốt lỗi).
  const messageLog = buildMessageLog();
  // Phễu proactive (proactive/): tin group không mention agent → gate + hàng chờ Redis; poller
  // (khởi động ở start()) nhặt câu không ai trả lời. Id "chính mình" tra theo config kênh để
  // agent không tự trigger trên tin nó gửi vọng lại webhook.
  const selfIdsFor = buildSelfIdsLookup(config);
  const proactivePending = new RedisProactivePending(commandOf(redis));
  // ProactiveIngest + ingestDeps lắp Ở DƯỚI, sau khi có groupCustomer + usage: bước verify của
  // phễu cần hai cổng đó (phòng đã xác thực, ngân sách còn) trước khi cho câu hỏi vào hàng chờ.

  const llm = buildLlmProvider(config);
  // Memory dài hạn cần embedder Gemini (buildEmbedder throw nếu thiếu key). Không có key → chạy
  // KHÔNG có trí nhớ dài hạn thay vì chặn boot: agent vẫn trả lời được bằng history ngắn hạn.
  let memory: MemoryStore | undefined;
  if (config.geminiApiKey === undefined) {
    console.warn("[bootstrap] thiếu GEMINI_API_KEY → tắt trí nhớ dài hạn (recall bỏ qua).");
  } else {
    memory = buildMemoryStore();
  }

  // Đọc ảnh đính kèm: cần CẢ key Gemini LẪN allowlist host CDN. Thiếu thứ nào cũng không dựng cổng
  // — tool `xem_anh` tự báo "chưa sẵn sàng", hơn là dựng một cổng từ chối mọi link rồi để model
  // tưởng ảnh nào cũng hỏng. Allowlist rỗng = fail-closed, không phải "cho phép tất".
  let vision: VisionPort | undefined;
  if (config.geminiApiKey === undefined) {
    console.warn("[bootstrap] thiếu GEMINI_API_KEY → tắt đọc ảnh đính kèm (tool xem_anh).");
  } else if (config.vision.allowedHosts.length === 0) {
    console.warn("[bootstrap] thiếu CDN_ALLOWED_HOSTS → tắt đọc ảnh đính kèm (không tải link lạ).");
  } else {
    vision = new CdnImageVision(buildVisionReader(config), config.vision.allowedHosts);
  }

  // Đọc file đính kèm: cần CẢ endpoint anydoc LẪN key LẪN allowlist host CDN. Thiếu thứ nào cũng
  // không dựng cổng — tool `doc_file` tự báo "chưa sẵn sàng", hơn là dựng một cổng hỏng rồi để
  // model tưởng file nào cũng lỗi. Allowlist rỗng = fail-closed, giống hệt đường đọc ảnh.
  let doc: DocPort | undefined;
  const anydoc = config.anydoc;
  if (anydoc.baseUrl === undefined || anydoc.apiKey === undefined) {
    console.warn("[bootstrap] thiếu ANYDOC_URL/ANYDOC_API_KEY → tắt đọc file đính kèm (doc_file).");
  } else if (anydoc.allowedHosts.length === 0) {
    console.warn("[bootstrap] thiếu CDN_ALLOWED_HOSTS → tắt đọc file đính kèm (không tải link lạ).");
  } else {
    doc = new AnydocDocReader({
      baseUrl: anydoc.baseUrl,
      apiKey: anydoc.apiKey,
      allowedHosts: anydoc.allowedHosts,
    });
  }

  // Tool NGOÀI qua MCP. Nối + chốt danh sách tool NGAY Ở BOOT: danh sách tool nằm trước system
  // prompt nên phải tĩnh cả vòng đời process. MCP_SERVERS rỗng → registry rỗng, không tốn gì.
  // Server nào chết thì buildMcpRegistry warn rồi bỏ, KHÔNG chặn boot (xem mcp/registry.ts).
  const mcp = await buildMcpRegistry(config.mcp.servers, {
    connectTimeoutMs: config.mcp.connectTimeoutMs,
    callTimeoutMs: config.mcp.callTimeoutMs,
  });


  // skills đi thẳng vào agent: catalog vào system prompt + backing cho tool use_skill.
  // memory = cổng CHỈ-ĐỌC; scope (phòng nào) do worker cấp từng lượt qua groupCustomer.
  // orders = API vận hành `/agent/*`; đại lý của từng lượt đi lên header, client không giữ state.
  // Một client cho mọi endpoint `/agent/*` (orders + profile): cùng base URL, cùng service token,
  // không giữ state theo đại lý — đại lý của từng lượt đi lên header.
  const agentApi = new AgentApiClient(config.agentApi);
  const orders = new AgentApiOrderPort(agentApi);
  const dealer = new AgentApiDealerPort(agentApi);
  // Cổng DUY NHẤT có đường ghi nghiệp vụ (nâng bậc chiết khấu) — cùng client, khác port để tool
  // đọc hồ sơ không cầm được đường ghi.
  const discount = new AgentApiDiscountPort(agentApi);
  const daily = new AgentApiDailyPort(agentApi);
  // Cổng DUY NHẤT không gắn đại lý: sổ xuất kho + hoá đơn MISA của toàn hệ thống. Cùng client,
  // khác header (chỉ `x-staff-id`) — tách port riêng để chỉ agent nội bộ cầm được.
  const internal = new AgentApiInternalOrdersPort(agentApi);
  // Ghi số kiểm kho (`/agent/internal/inventory-counts`) dưới tên nhân viên gửi bảng. Port riêng
  // để chỉ agent nhóm báo tồn cầm đường ghi này, agent đọc sổ nội bộ thì không.
  const inventoryCount = new AgentApiInventoryCountPort(agentApi);
  // Cổng ghi CREDENTIAL PosCake của đại lý — tách port riêng để chỉ tool `nap_poscake` cầm được,
  // tool đọc đơn/hồ sơ không chạm tới key của đại lý.
  const poscake = new AgentApiPoscakePort(agentApi);
  // Cổng GẮN zalo user id vào hồ sơ khách (tra theo số điện thoại) — không gắn đại lý lẫn nhân
  // viên: chính nó là bước tra ra đại lý. Tách port riêng để chỉ tool `ghi_nhan_khach` cầm được.
  const customerZalo = new AgentApiCustomerZaloPort(agentApi);
  // Sổ xác nhận đơn của nhóm BS Sơn → `/agent/expert-verifications` + tra mã đại lý. Cùng client
  // `/agent/*`, không gắn đại lý lẫn nhân viên: việc của nó là TRA RA đại lý từ mã cạnh STT. Gọi
  // hỏng thì tool báo "chưa ghi được", agent vẫn chạy.
  const orderConfirm = new AgentApiOrderConfirmPort(agentApi);
  // Báo giá lẻ cho khách Messenger (`/products` + `/pricing-vector/recommend`). Cùng client, chỉ
  // service token — không gắn đại lý: giá lẻ không thuộc đại lý nào.
  const retailPricing = new AgentApiRetailPricingPort(agentApi);

  // Egress dựng TRƯỚC agent vì tầng workflows cần broadcaster (báo kết quả về phòng đã hỏi, có
  // khi 2 ngày sau — lúc đó không còn lượt agent nào đang chạy để nhờ gửi hộ).
  // Fallback console cho channel chưa có adapter. Zalo có bridge config → gửi thật (cả reply lẫn
  // typing), thiếu config → console cho cả hai (dev thấy được luồng, không chặn boot).
  const broadcaster = new BroadcastRouter(new ConsoleBroadcaster());
  const typing = new TypingFactory(new ConsoleTypingSender());
  // Hook riêng từng kênh chạy trước LLM (worker/turn-hooks.ts). Dựng cùng vòng egress vì dùng chung
  // credential gửi tin của kênh.
  const turnHooks = new Map<string, readonly TurnHook[]>();
  for (const [channel, channelConfig] of Object.entries(config.channels)) {
    if (channelConfig === undefined) continue;
    // OA gửi qua Open API v3 (access_token do backend cấp), KHÔNG qua bridge zca-js. Không có
    // typing API cho OA → kênh này giữ ConsoleTypingSender, chỉ đăng ký broadcaster.
    if (channelConfig.platform === "zalo-oa") {
      if (channelConfig.tokenUrl === undefined) {
        console.warn(`[bootstrap] kênh ${channel} thiếu *_TOKEN_URL → egress dùng console.`);
        continue;
      }
      const token = new ZaloOaTokenSource({
        url: channelConfig.tokenUrl,
        serviceToken: config.agentApi.serviceToken,
      });
      broadcaster.register(channel, new ZaloOaBroadcaster(token));
      continue;
    }
    // Messenger gửi qua Send API bằng Page Access Token trong env (token tĩnh, không refresh).
    if (channelConfig.platform === "messenger") {
      if (channelConfig.pageAccessToken === undefined) {
        console.warn(`[bootstrap] kênh ${channel} thiếu *_PAGE_ACCESS_TOKEN → egress dùng console.`);
        continue;
      }
      broadcaster.register(channel, new MessengerBroadcaster(channelConfig.pageAccessToken));
      typing.register(channel, new MessengerTypingSender(channelConfig.pageAccessToken));
      const avatarOn = channelConfig.profileAvatar && config.geminiApiKey !== undefined;
      if (channelConfig.profileAvatar && !avatarOn) {
        console.warn(`[bootstrap] kênh ${channel} bật *_PROFILE_AVATAR nhưng thiếu GEMINI_API_KEY → tắt.`);
      }
      turnHooks.set(channel, [
        new MessengerProfileHook({
          pageAccessToken: channelConfig.pageAccessToken,
          includeGender: channelConfig.profileGender,
          send: commandOf(redis),
          ...(avatarOn ? { avatar: new AvatarGenderVision(buildVisionReader(config)) } : {}),
        }),
      ]);
      continue;
    }
    if (channelConfig.bridge === undefined) {
      console.warn(`[bootstrap] kênh ${channel} thiếu *_BRIDGE_URL/SECRET → egress dùng console.`);
      continue;
    }
    // Bridge của CHÍNH tài khoản kênh đó — đăng ký theo tên kênh để không gửi nhầm tài khoản.
    broadcaster.register(channel, new ZaloBroadcaster(channelConfig.bridge));
    typing.register(channel, new ZaloTypingSender(channelConfig.bridge));
  }

  // Việc treo chờ phòng khác trả lời (§6). Dùng LẠI đúng broker/history/dedupe của ingest → lượt
  // hỏi đi chung queue, chung history phòng, chung cửa sổ dedupe với tin người dùng.
  // Registry của def nhận cổng riêng của nó (tra chủ đơn + tra nhóm đại lý) — bộ máy không biết.
  const workflowRegistry = buildWorkflowRegistry({
    owners: new AgentApiOrderOwnerPort(agentApi),
    rooms: new SqlCustomerRoomLookup(),
  });
  const workflowDeps = {
    store: new SqlPendingStore(),
    broker,
    history,
    dedupe,
    broadcaster,
  };
  const workflow = new WorkflowService(workflowDeps, workflowRegistry);

  // Phát tin chung tới mọi nhóm đại lý (kho báo hết hàng). Dùng LẠI broadcaster + history của
  // egress: tin phát chung đi cùng đường với câu trả lời thường, và nằm trong history nhóm đại lý
  // để agent bên đó trích lại được (skill het-hang Luật 2).
  //
  // KHÔNG dùng broker: phía nhận không chạy lượt LLM nào — mọi đại lý phải đọc đúng một câu.
  const announceDeps = {
    store: new SqlAnnouncementStore(),
    rooms: new SqlDealerRoomLookup(),
    drafts: new RedisDraftStore(commandOf(redis)),
    broadcaster,
    history,
    approverRooms: new SqlApproverRoomLookup(OPERATIONS_CHANNEL),
    approverUserId: config.announce.approverUserId,
    imageHosts: config.vision.allowedHosts,
  };
  if (config.announce.approverUserId === undefined) {
    console.warn(
      "[bootstrap] thiếu ANNOUNCE_APPROVER_USER_ID → KHÔNG phát được thông báo nào cho đại lý " +
        "(fail-closed: không có người duyệt thì không ai phát được).",
    );
  }
  const announce = new AnnouncementService(announceDeps);

  const identityRepo = new SqlIdentityRepo(commandOf(redis));
  const feeReminder = new FeeReminderService({
    owners: new AgentApiOrderOwnerPort(agentApi),
    rooms: new SqlCustomerRoomLookup(),
    isBlocked: (room) => identityRepo.isGroupBlocked(room),
    dedupe,
    broadcaster,
    history,
  });

  // Model phán quyết dùng chung: chọn sub-agent (root khai `subRouting`), tầng 2 phễu proactive,
  // cổng ý định phòng chuyên dụng. Dựng TRƯỚC registry vì agent cầm nó từ lúc dựng.
  const judge =
    config.jev.apiKey === undefined
      ? undefined
      : new JevJudge({
          apiKey: config.jev.apiKey,
          model: config.jev.model,
          timeoutMs: config.jev.timeoutMs,
        });

  const agents = buildAgentRegistry({
    provider: llm,
    config,
    skills,
    memory,
    orders,
    dealer,
    discount,
    daily,
    internal,
    poscake,
    vision,
    doc,
    mcp,
    workflow,
    announce,
    feeReminder,
    customerZalo,
    orderConfirm,
    retailPricing,
    inventoryCount,
    judge,
  });
  assertSkillAgentScopes(skills, agents);

  // Đường GHI dựng SAU agents vì nó theo `memorySpec` của từng agent: agent vận hành nhớ việc,
  // agent đại lý nhớ khách — cùng một writer là chưng cất sai prompt cho một nửa số agent.
  const memoryWriters =
    memory === undefined
      ? undefined
      : buildMemoryWriters(memory, new Map(agents.all().map((a) => [a.agentType, a.memorySpec])));
  // Nén hội thoại ngắn hạn: theo phòng (conversationId), KHÔNG theo MemoryScope → chạy cho cả
  // phòng chưa `/ketnoi-daily`. Không cần embedder nên bật kể cả khi tắt trí nhớ dài hạn.
  const { compactor, summaries } = buildCompactor();
  const groupCustomer = new SqlGroupCustomerLookup();
  // Cache-aside Redis (session 8h) chặn trước Postgres; chỉ cache nhân_viên/đại_lý.
  const identity = new CachedIdentityResolver(new SqlIdentityResolver(groupCustomer), commandOf(redis));
  // Port flash command: ghi định danh (Postgres) + gọi hệ vận hành (verify token, tra đại lý).
  const ops = new OperationalOpsPort();
  // MỘT instance cho cả hai đầu: poller đọc/claim, flash command `/lich` thêm-sửa-xoá. Cùng bảng
  // scheduler_jobs → việc nhân viên vừa đặt là việc tick sau lên lịch.
  const jobs = new SqlJobRepo();

  // Digest cuối ngày + kiểm duyệt KB. MỘT store cho cả ba đầu: poller (claim/quét), pipeline
  // (extract + gửi), flash command (bind/duyệt). Extractor chạy con nhẹ — cùng provider với
  // distiller. `memory` có thể vắng (thiếu Gemini) → duyệt fail-closed, digest vẫn chạy.
  const kbDigestStore = new SqlKbDigestStore(sqlExecutor);
  const kbDigest = new KbDigestService({
    store: kbDigestStore,
    extractor: new KbDigestExtractor(buildMemoryLlmProvider()),
    broadcaster,
  });
  const kbReview = new KbReviewService({ store: kbDigestStore, memory });

  // Sổ cái ở Postgres (nguồn sự thật), bộ đếm ở Redis (cache) — mất Redis thì hạn mức trong
  // ngày dựng lại từ sổ, không reset về 0. Hoist khỏi return vì verify của phễu cũng cần.
  const usage = {
    port: new SqlUsageStore(sql, commandOf(redis)),
    usdVndRate: config.usdVndRate,
    enforce: config.enforceBudget,
  };

  // Nhóm chuyên dụng (nhóm xác nhận đơn của BS Sơn). CÙNG danh sách mà ingest dùng để đặt cờ
  // intentGate — router, worker, phễu proactive và ingest lệch nhau là tin lọt vào rồi bị agent
  // kênh trả lời.
  const rooms = dedicatedRooms();
  for (const room of rooms) {
    console.info(`[bootstrap] gác phòng chuyên dụng ${room.channel}/${room.groupId} → ${room.agentType}`);
  }
  if (rooms.length === 0) {
    console.warn(
      "[bootstrap] thiếu ZALO_XACNHAN_GROUP_ID → agent xác nhận đơn TẮT, nhóm đó do agent đại lý trả lời.",
    );
  }

  // TẦNG 2 của phễu: model phán quyết chấm "câu này có đáng đánh thức agent không". Thiếu key →
  // undefined → poller KHÔNG nhặt câu nào (fail-closed): tầng 0 không còn regex gác trước nữa.
  const proactiveClassify = judge === undefined ? undefined : buildProactiveClassify(judge);
  if (proactiveClassify === undefined) {
    console.warn("[bootstrap] thiếu JEV_API_KEY → phễu proactive TẮT (agent chỉ trả lời khi được tag).");
  } else {
    console.info(`[bootstrap] phễu proactive dùng model phán quyết ${config.jev.model}.`);
  }

  const proactive = new ProactiveIngest({
    pending: proactivePending,
    specFor: (channel, groupId) => proactiveSpecFor(channel, groupId, rooms),
    selfIdsFor,
    // Verify trước khi vào hàng chờ: phòng đã /ketnoi-daily (spec đòi) + ngân sách phòng còn.
    verify: buildProactiveVerify({ groups: groupCustomer, usage, dedicatedRooms: rooms }),
  });
  const ingestDeps: IngestDeps = {
    broker,
    history,
    dedupe,
    speakers,
    turns,
    messageLog,
    proactive,
    settings: buildThreadSettings(),
    historyLookup: history,
    settingsToken: config.settingsToken,
  };

  return {
    config,
    ingestDeps,
    skills,
    flash: flashRegistry,
    identityRepo,
    ops,
    jobs,
    llm,
    agents,
    dedicatedRooms: rooms,
    intakeJudge: judge,
    broadcaster,
    typing,
    identity,
    groupCustomer,
    broker,
    workflow,
    workflowDeps,
    workflowRegistry,
    announce,
    announceDeps,
    mcp,
    historyReader: history,
    historyWriter: history,
    turns,
    turnHooks,
    memoryWriters,
    compactor,
    summaries,
    usage,
    proactiveClassify,
    kbDigestStore,
    kbDigest,
    kbReview,
    proactivePending,
  };
}

/** Id "chính mình" theo kênh (mention + tài khoản gửi tin) — ingest và poller phễu dùng chung. */
function buildSelfIdsLookup(config: Services["config"]): (channel: string) => readonly string[] {
  const selfIdsByChannel = new Map<string, readonly string[]>(
    Object.entries(config.channels).flatMap(([channel, channelConfig]) =>
      channelConfig === undefined
        ? []
        : [
            [
              channel,
              channelConfig.selfUid === undefined
                ? [channelConfig.agentUid]
                : [channelConfig.agentUid, channelConfig.selfUid],
            ] as const,
          ],
    ),
  );
  return (channel) => selfIdsByChannel.get(channel) ?? [];
}

/**
 * Bootstrap + khởi động HTTP gateway (ingress) + worker pool (processing). Trả RunningSystem
 * có stop() cho graceful shutdown (drain worker → đóng server → đóng pool DB).
 */
export async function start(): Promise<RunningSystem> {
  const services = await bootstrap();
  const server = startGateway(services.ingestDeps, services.config.port);
  const workers = startWorkers({
    broker: services.broker,
    history: services.historyReader,
    historyWriter: services.historyWriter,
    identity: services.identity,
    flash: services.flash,
    identityRepo: services.identityRepo,
    ops: services.ops,
    jobs: services.jobs,
    groupCustomer: services.groupCustomer,
    memoryWriters: services.memoryWriters,
    compactor: services.compactor,
    summaries: services.summaries,
    agents: services.agents,
    dedicatedRooms: services.dedicatedRooms,
    intakeJudge: services.intakeJudge,
    broadcaster: services.broadcaster,
    typing: services.typing,
    workflow: services.workflow,
    usage: services.usage,
    // Chỉ để `/mcp` báo tình trạng — agent gọi tool ngoài qua AgentDeps.mcp, không qua worker.
    mcp: services.mcp,
    announceApprovals: services.announce,
    kbReview: services.kbReview,
    workerCount: services.config.workerCount,
    turnTimeoutMs: services.config.turnTimeoutMs,
    // Gom tin gửi liên tiếp: CÙNG vạch mà ingest nâng (services.ingestDeps.turns).
    turns: services.turns,
    burstWindows: burstWindowsByChannel(services.config.channels),
    turnHooks: services.turnHooks,
  });

  // Nguồn trigger theo THỜI GIAN (§8). Dùng lại đúng broker/history/dedupe của ingest → lượt cron
  // đi chung queue, chung history phòng, chung cửa sổ dedupe với tin người dùng.
  const scheduler = startScheduler(
    {
      repo: services.jobs,
      broker: services.ingestDeps.broker,
      history: services.historyWriter,
      dedupe: services.ingestDeps.dedupe,
      // Báo trước "sắp chạy job" cho phòng — dùng chung egress với worker.
      typing: services.typing,
      broadcaster: services.broadcaster,
    },
    services.config.schedulerTickMs,
  );

  // Nguồn trigger thứ hai theo THỜI GIAN: nhắc lại việc treo chưa được trả lời, đóng việc quá hạn.
  // Dùng chung nhịp quét với scheduler — mốc nhắc tính theo giờ nên không cần dày hơn.
  const workflowPoller = startWorkflowPoller(
    services.workflowDeps,
    services.workflowRegistry,
    services.config.schedulerTickMs,
  );

  // Nguồn phát thứ ba: gửi dần các đợt thông báo ĐÃ ĐƯỢC DUYỆT tới từng nhóm đại lý. Đợt chưa
  // duyệt không có row nào tới hạn nên poller chạy không cũng vô hại.
  const announcePoller = startAnnouncementPoller(
    services.announceDeps,
    services.config.schedulerTickMs,
  );

  // Nguồn phát thứ tư: digest cuối ngày các nhóm có nhân viên trao đổi + đề xuất KB chờ duyệt.
  // Chưa /kiemduyet-kb thì config rỗng → tick chạy không, vô hại.
  const kbDigestPoller = startKbDigestPoller(
    services.kbDigestStore,
    services.kbDigest,
    services.config.schedulerTickMs,
  );

  // Nguồn phát thứ năm: phễu proactive — câu hỏi trong nhóm không ai trả lời, đến hạn chờ thì
  // publish envelope `proactive` vào chung queue tin thường. Tầng 2 (classifier) CHƯA nối:
  // deps.classify vắng → mọi câu qua tầng 1 đi thẳng tới agent, đã có trần maxPerRoomPerHour đỡ.
  const proactivePoller =
    services.proactivePending === undefined
      ? undefined
      : startProactivePoller(
          {
            pending: services.proactivePending,
            history: services.historyReader,
            broker: services.ingestDeps.broker,
            send: commandOf(redis),
            specFor: (channel, groupId) =>
              proactiveSpecFor(channel, groupId, services.dedicatedRooms),
            selfIdsFor: buildSelfIdsLookup(services.config),
            ...(services.proactiveClassify === undefined
              ? {}
              : { classify: services.proactiveClassify }),
          },
          services.config.schedulerTickMs,
        );

  async function stop(): Promise<void> {
    await proactivePoller?.stop(); // ngừng nhặt câu hỏi mới TRƯỚC khi drain worker
    await kbDigestPoller.stop(); // ngừng digest KB (có thể đang giữa call LLM)
    await announcePoller.stop(); // ngừng phát tin đại lý
    await workflowPoller.stop(); // ngừng nhắc việc treo
    await scheduler.stop(); // ngừng bắn job mới TRƯỚC khi drain worker
    await workers.stop(); // ngừng nhận việc mới, chờ worker đang chạy xong
    await server.stop(true); // đóng cả connection đang mở
    await services.mcp.close(); // sau workers.stop(): lượt cuối đã gọi xong tool ngoài
    await closeDb();
    closeRedis(); // sau workers.stop(): lệnh XACK cuối cùng đã đi xong
  }

  return { services, server, stop };
}

export { bootstrap as default };
export type { RunningSystem, Services } from "./container.ts";

/** Kênh nào khai `<PREFIX>_BURST_WINDOW_MS` → cửa sổ gom riêng; kênh khác dùng mặc định. */
function burstWindowsByChannel(
  channels: Readonly<Record<string, BaseChannelConfig | undefined>>,
): ReadonlyMap<string, number> {
  const windows = new Map<string, number>();
  for (const [channel, channelConfig] of Object.entries(channels)) {
    if (channelConfig?.burstWindowMs !== undefined) windows.set(channel, channelConfig.burstWindowMs);
  }
  return windows;
}

/**
 * Skill khai `agents:` một tên không có root agent nào → skill đó VÔ HÌNH với mọi agent, và không
 * ai biết cho tới khi khách hỏi trúng nghiệp vụ đó. Gõ sai tên là lỗi soạn skill → chặn ngay ở boot.
 */
function assertSkillAgentScopes(skills: SkillRegistry, agents: AgentRegistry): void {
  const known = new Set(agents.all().map((agent) => agent.agentType));
  for (const meta of skills.catalog()) {
    for (const name of meta.agents ?? []) {
      if (!known.has(name)) {
        throw new Error(
          `Skill "${meta.name}" khai agents: "${name}" — không có root agent nào tên vậy ` +
            `(có: ${[...known].sort().join(", ")}).`,
        );
      }
    }
  }
}
