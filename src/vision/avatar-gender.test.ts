// Test AvatarGenderVision: chỉ tải từ host ảnh Facebook (kể cả sau redirect), và chỉ nhận đúng ba
// đáp án. fetch + VisionReader giả, không mạng thật.

import { describe, expect, test } from "bun:test";
import type { SpeakerGender } from "../context/speaker-block.ts";
import type { VisionReader, VisionRequest } from "../llm/types.ts";
import { AvatarGenderVision, parseAvatarAnswer } from "./avatar-gender.ts";
import { ImageReadError } from "./types.ts";

const PIC = "https://platform-lookaside.fbsbx.com/platform/profilepic/?psid=1";
const CDN = "https://scontent.xx.fbcdn.net/v/t1/abc.jpg";

class FakeReader implements VisionReader {
  readonly name = "fake";
  readonly calls: VisionRequest[] = [];
  constructor(private readonly answer: string) {}
  describe(req: VisionRequest): Promise<string> {
    this.calls.push(req);
    return Promise.resolve(this.answer);
  }
}

/** fetch giả theo URL: map url → response. URL lạ → 404. */
function fakeFetch(routes: Record<string, () => Response>) {
  const calls: string[] = [];
  const impl = ((input: Parameters<typeof fetch>[0]): Promise<Response> => {
    const url = input instanceof Request ? input.url : input.toString();
    calls.push(url);
    const route = routes[url];
    return Promise.resolve(route === undefined ? new Response(null, { status: 404 }) : route());
  }) as typeof fetch;
  return { impl, calls };
}

const jpeg = () => new Response(new Uint8Array([1, 2, 3]), { headers: { "content-type": "image/jpeg" } });
const redirectTo = (location: string) => () => new Response(null, { status: 302, headers: { location } });

describe("AvatarGenderVision", () => {
  test("redirect sang fbcdn → tải, hỏi model, trả giới", async () => {
    const fetchStub = fakeFetch({ [PIC]: redirectTo(CDN), [CDN]: jpeg });
    const reader = new FakeReader("NU");

    const gender = await new AvatarGenderVision(reader, undefined, fetchStub.impl).classify(PIC);

    expect(gender).toBe("nu");
    expect(fetchStub.calls).toEqual([PIC, CDN]);
    expect(reader.calls[0]?.mimeType).toBe("image/jpeg");
  });

  test("host lạ → lỗi, KHÔNG gửi request nào", async () => {
    const fetchStub = fakeFetch({});
    const vision = new AvatarGenderVision(new FakeReader("NAM"), undefined, fetchStub.impl);

    await expect(vision.classify("https://169.254.169.254/x")).rejects.toBeInstanceOf(ImageReadError);
    expect(fetchStub.calls).toHaveLength(0);
  });

  test("redirect sang host lạ → lỗi, không đi theo", async () => {
    const fetchStub = fakeFetch({ [PIC]: redirectTo("https://evil.example/a.jpg") });
    const vision = new AvatarGenderVision(new FakeReader("NAM"), undefined, fetchStub.impl);

    await expect(vision.classify(PIC)).rejects.toBeInstanceOf(ImageReadError);
    expect(fetchStub.calls).toEqual([PIC]);
  });

  test("model trả KHONG_RO → undefined", async () => {
    const fetchStub = fakeFetch({ [PIC]: jpeg });
    const vision = new AvatarGenderVision(new FakeReader("KHONG_RO"), undefined, fetchStub.impl);

    expect(await vision.classify(PIC)).toBeUndefined();
  });
});

describe("parseAvatarAnswer", () => {
  test.each<[string, SpeakerGender | undefined]>([
    ["NAM", "nam"],
    [" nam.\n", "nam"],
    ["NU", "nu"],
    ["Nữ", "nu"],
    ["KHONG_RO", undefined],
    ["Có lẽ là nam", undefined],
    ["", undefined],
  ])("%p → %p", (answer, expected) => {
    expect(parseAvatarAnswer(answer)).toBe(expected);
  });
});
