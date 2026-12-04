import { describe, expect, test } from "bun:test";
import type { Envelope } from "../../types/index.ts";
import type { RedisCommand } from "../../redis/types.ts";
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
