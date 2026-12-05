// messenger-profile.ts — hook kênh Messenger: lấy tên + giới tính khách qua User Profile API.
//
// Webhook Messenger chỉ mang PSID, không mang tên → phải gọi riêng
// `GET /v26.0/<PSID>?fields=name[,gender]` bằng Page Access Token.
//
// `gender` cần quyền `pages_user_gender` (App Review). Xin field chưa được duyệt là Graph báo lỗi
// CẢ request, mất luôn tên → chỉ xin khi cờ `includeGender` bật.
//
// `profile_pic` → (khi có cổng avatar, và khách không tự khai giới) nhìn ảnh đại diện đoán giới cho
// cách gọi — xem vision/avatar-gender.ts. Ảnh hỏng/model lỗi chỉ mất phần đoán, không mất tên.
//
// Cache Redis theo PSID: một khách nhắn chục tin không được thành chục lần gọi Graph (rate limit).
// Cache cả kết quả đoán avatar (không cache link ảnh — link có hạn) → mỗi khách tối đa 1 lần/ngày.
// Token đi header Authorization, không nằm trong URL. KHÔNG log token, KHÔNG log hồ sơ.

import type { SpeakerGender } from "../../context/speaker-block.ts";
import type { RedisCommand } from "../../redis/types.ts";
import type { AvatarGenderPort } from "../../vision/index.ts";
import type { SenderProfile, TurnHook, TurnHookInput, TurnHookResult } from "../turn-hooks.ts";

const GRAPH_URL = "https://graph.facebook.com/v26.0";
const CACHE_PREFIX = "profile";
// 1 ngày: người ta ít đổi tên/giới tính, và hồ sơ cũ một ngày vẫn đúng hơn là không có gì.
const CACHE_TTL_SEC = 24 * 60 * 60;
// Hook nằm trên đường trả lời khách — Graph chậm thì bỏ hồ sơ, không bắt khách chờ.
const FETCH_TIMEOUT_MS = 3_000;
const MAX_NAME_LENGTH = 100;
const MAX_ERROR_BODY = 200;

/** Graph trả `male`/`female`; giá trị tuỳ chỉnh khác → không kết luận. */
const GRAPH_GENDER: Readonly<Record<string, SpeakerGender>> = { male: "nam", female: "nu" };

export interface MessengerProfileHookOptions {
  readonly pageAccessToken: string;
  /** Chỉ bật khi app đã được duyệt quyền `pages_user_gender`. */
  readonly includeGender: boolean;
  readonly send: RedisCommand;
  /** Có = xin thêm `profile_pic` và nhìn avatar đoán giới. Vắng = tắt (không gửi ảnh khách đi đâu). */
  readonly avatar?: AvatarGenderPort;
  /** Tiêm để test. Mặc định fetch toàn cục. */
  readonly fetch?: (url: string, init: RequestInit) => Promise<Response>;
}

export class MessengerProfileHook implements TurnHook {
  readonly name = "messenger-profile";

  constructor(private readonly options: MessengerProfileHookOptions) {}

  async run(input: TurnHookInput): Promise<TurnHookResult> {
    const { channel, senderId } = input.envelope;
    const key = profileCacheKey(channel, senderId);
    const cached = parseProfile(await this.options.send("GET", [key]));
    if (cached !== null) return { profile: cached };

    const { profile: graphProfile, picUrl } = await this.#fetchProfile(senderId, input.signal);
    console.log('picUrl:: ', picUrl)
    const avatarGender =
      graphProfile.gender === undefined && picUrl !== undefined
        ? await this.#classifyAvatar(picUrl, input.signal)
        : undefined;

    console.log('avatarGender:: ', avatarGender)
    console.log('graphProfile:: ', graphProfile)

    const profile = avatarGender === undefined ? graphProfile : { ...graphProfile, avatarGender };
    console.log('profile:: ', profile)
    await this.options.send("SET", [key, JSON.stringify(profile), "EX", String(CACHE_TTL_SEC)]);
    return { profile };
  }

  /** Lỗi ở đây chỉ làm mất phần đoán: log lý do (không log link — có PSID), trả undefined. */
  async #classifyAvatar(url: string, signal: AbortSignal | undefined): Promise<SpeakerGender | undefined> {
    const avatar = this.options.avatar;
    if (avatar === undefined) return undefined;
    try {
      return await avatar.classify(url, signal);
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      console.warn(`[hook] ${this.name} đọc avatar lỗi, bỏ qua: ${reason}`);
      return undefined;
    }
  }

  async #fetchProfile(
    psid: string,
    signal: AbortSignal | undefined,
  ): Promise<{ profile: SenderProfile; picUrl?: string }> {
    const fields = [
      "name",
      ...(this.options.includeGender ? ["gender"] : []),
      ...(this.options.avatar === undefined ? [] : ["profile_pic"]),
    ].join(",");
    // PSID đến từ webhook → encode để không bẻ được path Graph.
    const url = `${GRAPH_URL}/${encodeURIComponent(psid)}?fields=${fields}`;
    const timeout = AbortSignal.timeout(FETCH_TIMEOUT_MS);
    const doFetch = this.options.fetch ?? fetch;
    const response = await doFetch(url, {
      headers: { Authorization: `Bearer ${this.options.pageAccessToken}` },
      signal: signal === undefined ? timeout : AbortSignal.any([signal, timeout]),
    });
    if (!response.ok) {
      const body = (await response.text()).slice(0, MAX_ERROR_BODY);
      throw new Error(`Graph User Profile ${response.status}: ${body}`);
    }
    const body: unknown = await response.json();
    console.log('body:: ', body)
    const profile = parseProfile(body);
    if (profile === null) throw new Error("Graph User Profile trả shape lạ");
    const picUrl = readPicUrl(body);
    return picUrl === undefined ? { profile } : { profile, picUrl };
  }
}

export function profileCacheKey(channel: string, senderId: string): string {
  return `${CACHE_PREFIX}:${channel}:${senderId}`;
}

/**
 * Narrow payload (Graph JSON, hoặc chuỗi JSON từ cache) → SenderProfile. Field sai kiểu thì bỏ field
 * đó, không bỏ cả hồ sơ. Không phải object → null (cache miss / Graph trả rác).
 *
 * Shape Graph (`name`, `gender`: male|female) và shape cache (`name`, `gender`: nam|nu) đi chung
 * một hàm: cache ghi đúng SenderProfile nên `nam`/`nu` phải được nhận lại.
 */
export function parseProfile(raw: unknown): SenderProfile | null {
  let value: unknown = raw;
  if (typeof raw === "string") {
    try {
      value = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (typeof value !== "object" || value === null) return null;
  const record = value as Record<string, unknown>;
  const name = readName(record["name"]);
  const gender = readGender(record["gender"]);
  const avatarGender = readCachedGender(record["avatarGender"]);
  return {
    ...(name === undefined ? {} : { name }),
    ...(gender === undefined ? {} : { gender }),
    ...(avatarGender === undefined ? {} : { avatarGender }),
  };
}

function readPicUrl(raw: unknown): string | undefined {
  if (typeof raw !== "object" || raw === null) return undefined;
  const pic = (raw as Record<string, unknown>)["profile_pic"];
  return typeof pic === "string" && pic.startsWith("https://") ? pic : undefined;
}

/** `avatarGender` chỉ có trong shape cache (do mình ghi) → chỉ nhận đúng nam/nu. */
function readCachedGender(raw: unknown): SpeakerGender | undefined {
  return raw === "nam" || raw === "nu" ? raw : undefined;
}

function readName(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const name = raw.trim().slice(0, MAX_NAME_LENGTH);
  return name === "" ? undefined : name;
}

function readGender(raw: unknown): SpeakerGender | undefined {
  if (raw === "nam" || raw === "nu") return raw;
  if (typeof raw !== "string") return undefined;
  return GRAPH_GENDER[raw];
}
