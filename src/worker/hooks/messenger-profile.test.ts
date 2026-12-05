import { describe, expect, test } from "bun:test";
import type { Envelope } from "../../types/index.ts";
import type { RedisCommand } from "../../redis/types.ts";
import type { SpeakerGender } from "../../context/speaker-block.ts";
import type { AvatarGenderPort } from "../../vision/index.ts";
import { runTurnHooks, type TurnHook } from "../turn-hooks.ts";
import { MessengerProfileHook, parseProfile, profileCacheKey } from "./messenger-profile.ts";

const PSID = "PSID1";
const TOKEN = "page-token";

function envelope(): Envelope {
  return {
    source: "channel",
    channel: "meta",
    msgId: "m1",
    conversationId: PSID,
    senderId: PSID,
    isGroup: false,
    addressedToAgent: true,
    text: "chào shop",
    mentions: [],
    ts: 1,
  };
}

/** Redis giả bằng Map — chỉ GET/SET là đủ cho hook. */
function fakeRedis(initial: Record<string, string> = {}): { send: RedisCommand; store: Map<string, string> } {
  const store = new Map(Object.entries(initial));
  const send: RedisCommand = (name, args) => {
    const key = args[0] ?? "";
    if (name === "GET") return Promise.resolve(store.get(key) ?? null);
    if (name === "SET") {
      store.set(key, args[1] ?? "");
      return Promise.resolve("OK");
    }
    return Promise.reject(new Error(`lệnh chưa giả: ${name}`));
  };
  return { send, store };
}

interface FetchCall {
  readonly url: string;
  readonly authorization: string | null;
}

function fakeFetch(response: () => Response): {
  fetch: (url: string, init: RequestInit) => Promise<Response>;
  calls: FetchCall[];
} {
  const calls: FetchCall[] = [];
  return {
    calls,
    fetch: (url, init) => {
      calls.push({ url, authorization: new Headers(init.headers).get("Authorization") });
      return Promise.resolve(response());
    },
  };
}

const graphOk = (body: object) => () => new Response(JSON.stringify(body), { status: 200 });

describe("MessengerProfileHook", () => {
  test("cache miss → gọi Graph chỉ xin name, token ở header, ghi cache", async () => {
    const redis = fakeRedis();
    const graph = fakeFetch(graphOk({ name: "Lan Nguyễn", id: PSID }));
    const hook = new MessengerProfileHook({
      pageAccessToken: TOKEN,
      includeGender: false,
      send: redis.send,
      fetch: graph.fetch,
    });

    const result = await hook.run({ envelope: envelope(), history: [] });

    expect(result).toEqual({ profile: { name: "Lan Nguyễn" } });
    expect(graph.calls).toEqual([
      { url: `https://graph.facebook.com/v26.0/${PSID}?fields=name`, authorization: `Bearer ${TOKEN}` },
    ]);
    expect(graph.calls[0]?.url).not.toContain(TOKEN);
    expect(redis.store.get(profileCacheKey("meta", PSID))).toBe(JSON.stringify({ name: "Lan Nguyễn" }));
  });

  test("bật gender → xin thêm field, male/female đổi sang nam/nu", async () => {
    const graph = fakeFetch(graphOk({ name: "Hùng", gender: "male" }));
    const hook = new MessengerProfileHook({
      pageAccessToken: TOKEN,
      includeGender: true,
      send: fakeRedis().send,
      fetch: graph.fetch,
    });

    const result = await hook.run({ envelope: envelope(), history: [] });

    expect(result).toEqual({ profile: { name: "Hùng", gender: "nam" } });
    expect(graph.calls[0]?.url).toEndWith("?fields=name,gender");
  });

  test("cache hit → không gọi Graph", async () => {
    const redis = fakeRedis({ [profileCacheKey("meta", PSID)]: JSON.stringify({ name: "Lan", gender: "nu" }) });
    const graph = fakeFetch(graphOk({}));
    const hook = new MessengerProfileHook({
      pageAccessToken: TOKEN,
      includeGender: true,
      send: redis.send,
      fetch: graph.fetch,
    });

    const result = await hook.run({ envelope: envelope(), history: [] });

    expect(result).toEqual({ profile: { name: "Lan", gender: "nu" } });
    expect(graph.calls).toHaveLength(0);
  });

  test("Graph lỗi (chưa có quyền gender) → throw, không ghi cache", async () => {
    const redis = fakeRedis();
    const graph = fakeFetch(() => new Response('{"error":{"code":100}}', { status: 400 }));
    const hook = new MessengerProfileHook({
      pageAccessToken: TOKEN,
      includeGender: true,
      send: redis.send,
      fetch: graph.fetch,
    });

    await expect(hook.run({ envelope: envelope(), history: [] })).rejects.toThrow("Graph User Profile 400");
    expect(redis.store.size).toBe(0);
  });
});

const PIC = "https://platform-lookaside.fbsbx.com/platform/profilepic/?psid=PSID1";

/** Cổng avatar giả: ghi link được hỏi, trả đáp án dựng sẵn (hoặc ném lỗi). */
function fakeAvatar(answer: SpeakerGender | undefined | Error): AvatarGenderPort & { urls: string[] } {
  const urls: string[] = [];
  return {
    urls,
    classify: (url) => {
      urls.push(url);
      return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer);
    },
  };
}

describe("MessengerProfileHook — avatar", () => {
  test("có cổng avatar → xin profile_pic, đoán giới, cache cả avatarGender (không cache link)", async () => {
    const redis = fakeRedis();
    const graph = fakeFetch(graphOk({ name: "Minh Anh", profile_pic: PIC }));
    const avatar = fakeAvatar("nu");
    const hook = new MessengerProfileHook({
      pageAccessToken: TOKEN,
      includeGender: false,
      send: redis.send,
      fetch: graph.fetch,
      avatar,
    });

    const result = await hook.run({ envelope: envelope(), history: [] });

    expect(result).toEqual({ profile: { name: "Minh Anh", avatarGender: "nu" } });
    expect(graph.calls[0]?.url).toEndWith("?fields=name,profile_pic");
    expect(avatar.urls).toEqual([PIC]);
    expect(redis.store.get(profileCacheKey("meta", PSID))).toBe(
      JSON.stringify({ name: "Minh Anh", avatarGender: "nu" }),
    );
  });

  test("cache hit giữ avatarGender, không nhìn ảnh lại", async () => {
    const redis = fakeRedis({
      [profileCacheKey("meta", PSID)]: JSON.stringify({ name: "Minh Anh", avatarGender: "nam" }),
    });
    const avatar = fakeAvatar("nu");
    const hook = new MessengerProfileHook({
      pageAccessToken: TOKEN,
      includeGender: false,
      send: redis.send,
      fetch: fakeFetch(graphOk({})).fetch,
      avatar,
    });

    const result = await hook.run({ envelope: envelope(), history: [] });

    expect(result).toEqual({ profile: { name: "Minh Anh", avatarGender: "nam" } });
    expect(avatar.urls).toHaveLength(0);
  });

  test("khách tự khai giới → không nhìn ảnh", async () => {
    const avatar = fakeAvatar("nu");
    const hook = new MessengerProfileHook({
      pageAccessToken: TOKEN,
      includeGender: true,
      send: fakeRedis().send,
      fetch: fakeFetch(graphOk({ name: "Minh Anh", gender: "male", profile_pic: PIC })).fetch,
      avatar,
    });

    const result = await hook.run({ envelope: envelope(), history: [] });

    expect(result).toEqual({ profile: { name: "Minh Anh", gender: "nam" } });
    expect(avatar.urls).toHaveLength(0);
  });

  test("đọc avatar lỗi → vẫn giữ tên", async () => {
    const hook = new MessengerProfileHook({
      pageAccessToken: TOKEN,
      includeGender: false,
      send: fakeRedis().send,
      fetch: fakeFetch(graphOk({ name: "Minh Anh", profile_pic: PIC })).fetch,
      avatar: fakeAvatar(new Error("Gemini 503")),
    });

    const result = await hook.run({ envelope: envelope(), history: [] });

    expect(result).toEqual({ profile: { name: "Minh Anh" } });
  });

  test("link ảnh không phải https → không nhìn", async () => {
    const avatar = fakeAvatar("nu");
    const hook = new MessengerProfileHook({
      pageAccessToken: TOKEN,
      includeGender: false,
      send: fakeRedis().send,
      fetch: fakeFetch(graphOk({ name: "Minh Anh", profile_pic: "http://169.254.169.254/x" })).fetch,
      avatar,
    });

    await hook.run({ envelope: envelope(), history: [] });

    expect(avatar.urls).toHaveLength(0);
  });
});

describe("parseProfile", () => {
  test("giới tính tuỳ chỉnh / sai kiểu → bỏ field, giữ tên", () => {
    expect(parseProfile({ name: "A", gender: "custom" })).toEqual({ name: "A" });
    expect(parseProfile({ name: 42, gender: "female" })).toEqual({ gender: "nu" });
  });

  test("cache rác → null (coi như miss)", () => {
    expect(parseProfile("không phải json")).toBeNull();
    expect(parseProfile(null)).toBeNull();
  });
});

describe("runTurnHooks", () => {
  test("hook hỏng không chặn hook sau, hồ sơ gộp theo thứ tự", async () => {
    const hooks: TurnHook[] = [
      { name: "ten", run: () => Promise.resolve({ profile: { name: "Lan" } }) },
      { name: "hong", run: () => Promise.reject(new Error("boom")) },
      { name: "gioi-tinh", run: () => Promise.resolve({ profile: { gender: "nu" } }) },
    ];

    const result = await runTurnHooks(hooks, { envelope: envelope(), history: [] });

    expect(result).toEqual({ profile: { name: "Lan", gender: "nu" } });
  });

  test("không có hook → kết quả rỗng", async () => {
    expect(await runTurnHooks([], { envelope: envelope(), history: [] })).toEqual({});
  });
});
