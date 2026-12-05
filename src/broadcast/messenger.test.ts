// Test egress Messenger: shape Send API v26.0, auth header, lỗi Meta không bị nuốt, typing
// best-effort. fetch bị thay bằng stub — không chạm network.

import { afterEach, describe, expect, test } from "bun:test";
import { AGENT_MESSAGE_METADATA, MessengerBroadcaster } from "./messenger.ts";
import { MessengerTypingSender } from "./messenger-typing.ts";
import type { BroadcastTarget } from "./types.ts";

const TOKEN = "page-token";
const TARGET: BroadcastTarget = {
  channel: "meta",
  conversationId: "PSID1",
  isGroup: false,
  replyToSenderId: "PSID1",
};

interface Call {
  readonly url: string;
  readonly headers: Headers;
  readonly body: unknown;
  readonly form: FormData | undefined;
}

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

/** Stub trả lần lượt các response; response hết thì dùng lại cái cuối. */
function stubFetch(...responses: Response[]): Call[] {
  const calls: Call[] = [];
  globalThis.fetch = ((url: string, init?: RequestInit) => {
    const body = init?.body;
    calls.push({
      url,
      headers: new Headers(init?.headers),
      body: typeof body === "string" ? JSON.parse(body) : undefined,
      form: body instanceof FormData ? body : undefined,
    });
    const response = responses[Math.min(calls.length - 1, responses.length - 1)];
    return Promise.resolve(response ?? new Response(null, { status: 500 }));
  }) as unknown as typeof fetch;
  return calls;
}

const ok = () => new Response(JSON.stringify({ recipient_id: "PSID1", message_id: "m" }));
const SEND_URL = "https://graph.facebook.com/v26.0/me/messages";
const IMAGE_URL = "https://cdn/qr.png";
const imageBytes = () => new Response(new Uint8Array([137, 80, 78, 71]), { headers: { "content-type": "image/png" } });
const urlAttachment = {
  recipient: { id: "PSID1" },
  messaging_type: "RESPONSE",
  message: {
    attachment: { type: "image", payload: { url: IMAGE_URL, is_reusable: false } },
    metadata: AGENT_MESSAGE_METADATA,
  },
};
const rejected = () =>
  new Response(JSON.stringify({ error: { message: "Invalid OAuth access token", code: 190 } }), {
    status: 400,
  });

describe("MessengerBroadcaster", () => {
  test("send → POST v26.0/me/messages, RESPONSE, token ở header", async () => {
    const calls = stubFetch(ok());
    await new MessengerBroadcaster(TOKEN).send(TARGET, "dạ em chào anh");

    expect(calls[0]?.url).toBe("https://graph.facebook.com/v26.0/me/messages");
    expect(calls[0]?.url).not.toContain(TOKEN);
    expect(calls[0]?.headers.get("authorization")).toBe(`Bearer ${TOKEN}`);
    expect(calls[0]?.body).toEqual({
      recipient: { id: "PSID1" },
      messaging_type: "RESPONSE",
      message: { text: "dạ em chào anh", metadata: AGENT_MESSAGE_METADATA },
    });
  });

  test("Meta từ chối → throw (không nuốt lỗi)", async () => {
    stubFetch(rejected());
    await expect(new MessengerBroadcaster(TOKEN).send(TARGET, "a")).rejects.toThrow("HTTP 400");
  });

  test("target nhóm → throw, không gọi Meta", async () => {
    const calls = stubFetch(ok());
    await expect(new MessengerBroadcaster(TOKEN).send({ ...TARGET, isGroup: true }, "a")).rejects.toThrow();
    expect(calls).toHaveLength(0);
  });

  test("sendMedia → tải ảnh về, upload multipart (token ở header, không tự đặt content-type), rồi caption", async () => {
    const calls = stubFetch(imageBytes(), ok(), ok());
    await new MessengerBroadcaster(TOKEN).sendMedia(TARGET, { type: "image", url: IMAGE_URL, caption: "QR chuyển khoản" });

    expect(calls[0]?.url).toBe(IMAGE_URL);
    expect(calls[0]?.headers.get("authorization")).toBeNull();
    const upload = calls[1];
    expect(upload?.url).toBe(SEND_URL);
    expect(upload?.headers.get("authorization")).toBe(`Bearer ${TOKEN}`);
    expect(upload?.headers.get("content-type")).toBeNull();
    const form = upload?.form;
    expect(form?.get("recipient")).toBe(JSON.stringify({ id: "PSID1" }));
    expect(form?.get("messaging_type")).toBe("RESPONSE");
    const message = form?.get("message");
    expect(typeof message === "string" ? JSON.parse(message) : message).toEqual({
      attachment: { type: "image", payload: { is_reusable: false } },
      metadata: AGENT_MESSAGE_METADATA,
    });
    const file = form?.get("filedata");
    expect(file instanceof File && file.name === "image.png" && file.type === "image/png").toBe(true);
    expect(calls[2]?.body).toEqual({
      recipient: { id: "PSID1" },
      messaging_type: "RESPONSE",
      message: { text: "QR chuyển khoản", metadata: AGENT_MESSAGE_METADATA },
    });
  });

  test("Meta từ chối upload → thử attachment theo URL", async () => {
    const calls = stubFetch(imageBytes(), rejected(), ok());
    await new MessengerBroadcaster(TOKEN).sendMedia(TARGET, { type: "image", url: IMAGE_URL });

    expect(calls).toHaveLength(3);
    expect(calls[2]?.body).toEqual(urlAttachment);
  });

  test("URL ảnh trả HTML (vd trang login) → không upload, thử attachment theo URL", async () => {
    const calls = stubFetch(new Response("<html></html>", { headers: { "content-type": "text/html" } }), ok());
    await new MessengerBroadcaster(TOKEN).sendMedia(TARGET, { type: "image", url: IMAGE_URL });

    expect(calls).toHaveLength(2);
    expect(calls[1]?.body).toEqual(urlAttachment);
  });

  test("URL http trần → không tải, thử attachment theo URL", async () => {
    const calls = stubFetch(ok());
    await new MessengerBroadcaster(TOKEN).sendMedia(TARGET, { type: "image", url: "http://cdn/qr.png" });

    expect(calls.map((c) => c.url)).toEqual([SEND_URL]);
  });

  test("upload lẫn URL đều hỏng → hạ xuống link text", async () => {
    const calls = stubFetch(imageBytes(), rejected(), rejected(), ok());
    await new MessengerBroadcaster(TOKEN).sendMedia(TARGET, { type: "image", url: IMAGE_URL });

    expect(calls[3]?.body).toEqual({
      recipient: { id: "PSID1" },
      messaging_type: "RESPONSE",
      message: { text: IMAGE_URL, metadata: AGENT_MESSAGE_METADATA },
    });
  });

  test("sendMedia target nhóm → throw, không tải gì", async () => {
    const calls = stubFetch(imageBytes());
    await expect(
      new MessengerBroadcaster(TOKEN).sendMedia({ ...TARGET, isGroup: true }, { type: "image", url: IMAGE_URL }),
    ).rejects.toThrow();
    expect(calls).toHaveLength(0);
  });
});

describe("MessengerTypingSender", () => {
  test("gửi typing_on", async () => {
    const calls = stubFetch(ok());
    await new MessengerTypingSender(TOKEN).typing(TARGET);
    expect(calls[0]?.body).toEqual({ recipient: { id: "PSID1" }, sender_action: "typing_on" });
  });

  test("Meta lỗi → không throw", async () => {
    stubFetch(rejected());
    await expect(new MessengerTypingSender(TOKEN).typing(TARGET)).resolves.toBeUndefined();
  });
});
