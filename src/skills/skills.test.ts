// skills.test.ts — nạp registry từ defs thật + kiểm loader (frontmatter, progressive disclosure,
// chặn traversal) trên fixture tạm.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { buildSkillRegistry } from "./index.ts";
import { SkillRegistry } from "./registry.ts";
import { loadAllSkills, readBody, listReferences, readReference } from "./loader.ts";
import { renderSkillCatalog, useSkill, useReference, visibleTo } from "./selector.ts";

describe("registry (defs thật)", () => {
  test("buildSkillRegistry nạp mọi skill trong defs/", async () => {
    const registry = await buildSkillRegistry();
    const names = registry.catalog().map((m) => m.name).sort();
    expect(names).toEqual([
      "bao-cao-cuoi-ngay",
      "bao-het-hang",
      "chiet-khau",
      "chinh-sach-hoa-hong",
      "dang-ky-xac-nhan",
      "doc-tai-lieu",
      "don-hang",
      "don-hoan",
      "duyet-don-0d",
      "emoji",
      "giong-dieu",
      "giuc-don",
      "grill-me",
      "het-hang",
      "huong-dan",
      "khach-bao-hang-loi",
      "khach-hay-hoi",
      "khai-thac-doi-tac",
      "khai-thac-nhu-cau",
      "kiem-tra-gia-cod",
      "lap-lich",
      "nhan-tin-nhieu-doan",
      "noi-voi-co-chu",
      "thong-bao-chung",
      "thu-cuoc",
      "thuong-du-lich-nhat",
      "tpbs-dung-luat",
      "tu-van-san-pham-dilim",
      "xin-so-dien-thoai",
    ]);
  });

  test("agent customer thấy đủ bộ skill tư vấn khách lẻ", async () => {
    const registry = await buildSkillRegistry();
    const forCustomer = registry.catalog().filter((m) => visibleTo(m, "customer")).map((m) => m.name);
    for (const name of ["tpbs-dung-luat", "khach-hay-hoi", "xin-so-dien-thoai", "noi-voi-co-chu", "khach-bao-hang-loi"]) {
      expect(forCustomer).toContain(name);
    }
    // Skill khách lẻ KHÔNG rò sang agent nội bộ: nội dung viết cho người chưa xác thực.
    const forDealer = registry.catalog().filter((m) => visibleTo(m, "dealer")).map((m) => m.name);
    expect(forDealer).not.toContain("khach-hay-hoi");
  });

  test("agent sale-facebook: chỉ skill hiểu vấn đề + xin số, KHÔNG skill chốt đơn hay cần ghi_nhan_khach", async () => {
    const registry = await buildSkillRegistry();
    const forSale = registry.catalog().filter((m) => visibleTo(m, "sale-facebook")).map((m) => m.name);
    for (const name of ["khai-thac-nhu-cau", "tu-van-san-pham-dilim", "tpbs-dung-luat", "noi-voi-co-chu"]) {
      expect(forSale).toContain(name);
    }
    // `khach-hay-hoi` là catalog của OA, có câu công dụng vượt giấy công bố — Facebook dùng `tu-van-san-pham-dilim`.
    expect(forSale).not.toContain("khach-hay-hoi");
    // Hai skill này dẫn tới `ghi_nhan_khach` (gắn zalo_user_id) — agent Messenger không có tool đó.
    expect(forSale).not.toContain("xin-so-dien-thoai");
    expect(forSale).not.toContain("khach-bao-hang-loi");
    const forCustomer = registry.catalog().filter((m) => visibleTo(m, "customer")).map((m) => m.name);
    // Xin số KHÔNG ghi tool — kênh OA có luồng xin số riêng qua ghi_nhan_khach.
    expect(forCustomer).not.toContain("khai-thac-nhu-cau");
    expect(forCustomer).not.toContain("tu-van-san-pham-dilim");
  });

  test("khai-thac-nhu-cau: kể bệnh khớp sản phẩm → nêu dòng hỗ trợ; không khớp → không đóng cửa", async () => {
    const registry = await buildSkillRegistry();
    const skill = registry.get("khai-thac-nhu-cau");
    expect(skill).toBeDefined();
    const body = await readBody(skill!);
    expect(body).toContain("nêu dòng hỗ trợ rồi khai thác, KHÔNG đóng cửa");
    expect(body).toContain("Bên DiLiM đang có các dòng sản phẩm hỗ trợ");
    expect(body).toContain('KHÔNG nói "bên em chưa có sản phẩm\n  phù hợp"');
    expect(body).toContain("Xin số — kèm lý do gắn với điều khách kể");
    // Đoạn chat thật (05/12/2026): mốc "tin thứ ba" khiến agent xin số trước khi tư vấn được gì.
    expect(body).not.toContain("tin thứ ba");
    expect(body).toContain("Lượt này KHÔNG xin số");
    expect(body).toContain("hay mệt mỏi → Rich Coenzyme Q10");
  });

  test("khai-thac-nhu-cau: bốn câu khai thác đúng thứ tự, xin số sau câu 4", async () => {
    const registry = await buildSkillRegistry();
    const skill = registry.get("khai-thac-nhu-cau");
    expect(skill).toBeDefined();
    const body = await readBody(skill!);
    const section = body.split("## Bốn câu khai thác")[1]?.split("\n## ")[0] ?? "";
    const order = [
      "**Tình trạng hiện tại**",
      "**Vấn đề khác**",
      "**Bao lâu**",
      "**Đã dùng cách gì**",
    ].map((label) => section.indexOf(label));
    expect(order.every((index) => index >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(section).toContain("Khách trả lời xong câu 4 → xin số");
    const milestones = body.split("**Mốc xin số**")[1]?.split("\n## ")[0] ?? "";
    expect(milestones).toContain("Khách đã trả lời câu 4");
    // Mốc cũ: xin số ngay sau một nhịp tư vấn, trước khi khách kể hết.
    expect(milestones).not.toContain("Đã tư vấn một nhịp");
  });

  test("khai-thac-nhu-cau: hỏi giá lần đầu trả lời mềm, nhất quyết thì CHỈ giá lẻ niêm yết", async () => {
    const registry = await buildSkillRegistry();
    const skill = registry.get("khai-thac-nhu-cau");
    expect(skill).toBeDefined();
    const body = await readBody(skill!);
    const section = body.split("## Khách hỏi giá")[1]?.split("\n## ")[0] ?? "";
    // Câu chốt cứng cũ: khách hỏi một con số, nhận lại yêu cầu để số → không biết đáp gì.
    expect(section).not.toContain("để lại số điện thoại để bên");
    expect(section).toContain("Lần đầu hỏi giá — chưa nêu con số");
    expect(section).toContain("`xem_gia_niem_yet`");
    expect(section).toContain("không giá combo");
    // Chưa kể tình trạng mà hỏi giá → vẫn vào bốn câu; báo giá luôn kèm giá chia theo ngày của tool.
    expect(section).toContain("chưa kể tình trạng thì câu 1");
    expect(section).toContain("LUÔN kèm giá\nchia theo ngày");
    // Giá thật chỉ từ tool — số cứng trong skill sẽ lệch khi đổi bảng giá.
    expect(section).not.toMatch(/\d{1,3}(\.\d{3})+ ?đ/);
  });

  test("tu-van-san-pham-dilim: trang thương hiệu trả lời được mọi sản phẩm DiLiM, trừ hàng chưa có số đăng ký", async () => {
    const registry = await buildSkillRegistry();
    const skill = registry.get("tu-van-san-pham-dilim");
    expect(skill).toBeDefined();
    const body = await readBody(skill!);
    expect(body).toContain("## Khách hỏi bên em là ai, bán gì");
    // Chủ chốt (05/12/2026): trang thương hiệu tư vấn toàn bộ danh mục, không còn giới hạn bốn sản phẩm.
    for (const name of ["Rich Coenzyme Q10", "Raydel", "Nattokinase", "DHA·EPA", "Liver Hydrolyzate", "Intestines", "Osake", "Shark Cartilage", "Gluchon", "Fucoidan", "NMN+27000", "Collagen", "Soukaikan", "Ellagic", "Growth Habit", "Oyster"]) {
      expect(body).toContain(name);
    }
    // Insuna: danh mục không có số đăng ký, tên ghi "hỗ trợ điều trị bệnh tiểu đường" — không được nói ra.
    expect(body).not.toContain("Insuna");
  });

  test("tu-van-san-pham-dilim: ảnh tìm trên Drive đúng thư mục, không chép link cứng; từ khoá khớp bảng sản phẩm", async () => {
    const registry = await buildSkillRegistry();
    const skill = registry.get("tu-van-san-pham-dilim");
    expect(skill).toBeDefined();
    const body = await readBody(skill!);
    const [catalog = "", afterImages = ""] = body.split("## Ảnh sản phẩm");
    const section = afterImages.split("\n## ")[0] ?? "";
    expect(section).toContain("`gui_anh`");
    // Tool Drive thấy cả tài liệu nội bộ, khách thì chưa xác thực → phạm vi tìm phải chốt bằng luật.
    expect(body).toContain("## Tìm trên Drive");
    expect(body).toContain("| Ảnh sản phẩm (hộp, chai, nhãn) | Sản phẩm - Agent DiLiM |");
    // Cổng gửi ảnh: chưa biết khách cần gì mà gửi là chào hàng vô tội vạ; đã biết thì gửi cùng
    // lượt nêu dòng hỗ trợ (feedback 05/12/2026).
    expect(section).toContain("Khách đã tự nói tình trạng hay nhu cầu cụ thể chưa");
    expect(section).toContain("khách mới hỏi chung");
    expect(section).toContain("sản phẩm không nêu tên");
    // Link cứng trong skill = ảnh chụp lại trên Drive không bao giờ tới khách.
    expect(body).not.toContain("drive.google.com/file/d/");
    const rows = [...section.matchAll(/^\| ([^|]+?) \| ([^|]+?) \|$/gm)].filter(
      ([, product]) => product !== "Sản phẩm" && !product?.startsWith("---"),
    );
    expect(rows.length).toBeGreaterThan(0);
    for (const [, product] of rows) {
      // Tên lệch bảng sản phẩm thì model không nối được sản phẩm đang tư vấn với từ khoá nào.
      expect(catalog).toContain(`| ${product ?? ""} |`);
    }
  });

  test("huong-dan: hub định tuyến, mọi link chuẩn nằm trong body", async () => {
    const registry = await buildSkillRegistry();
    const skill = registry.get("huong-dan");
    expect(skill).toBeDefined();
    expect(skill?.meta.agents).toEqual(["dealer"]);
    const body = await readBody(skill!);
    // Reference chỉ gọi link theo TÊN → link thật phải có đủ trong body hub.
    expect(body).toContain("https://app.dilisupplement.com/login");
    expect(body).toContain("https://dangky.dilisupplement.com");
    expect(body).toContain("https://sale.dilisupplement.com/register");
    expect(body).toContain("https://crm.dilisupplement.com");
    expect([...(await listReferences(skill!))].sort()).toEqual([
      "crm-doanh-thu-ads.md",
      "crm-doi-dao-tao.md",
      "crm-don-hang.md",
      "crm-hop-thu.md",
      "crm-khach-hang.md",
      "crm-tai-khoan.md",
      "gia-nhap.md",
      "kho-lay-hang.md",
      "mat-khau.md",
      "nhan-su-phu-trach.md",
      "poscake.md",
      "rules-he-thong.md",
      "tai-lieu-group.md",
      "tao-don.md",
      "thanh-toan-cod.md",
      "tich-hop-van-chuyen.md",
    ]);
  });

  test("huong-dan/mat-khau: chỉ hướng dẫn tự đặt lại, không đưa mật khẩu qua chat", async () => {
    const registry = await buildSkillRegistry();
    const skill = registry.get("huong-dan");
    const ref = await readReference(skill!, "mat-khau.md");
    expect(ref).toContain("KHÔNG có mật khẩu của ai");
    // Không nhớ email → tra hồ sơ, không đoán.
    expect(ref).toContain("tra_ho_so_dai_ly");
  });

  test("huong-dan: mốc vận hành chép nguyên từ tài liệu đại lý", async () => {
    const registry = await buildSkillRegistry();
    const skill = registry.get("huong-dan");
    const kho = await readReference(skill!, "kho-lay-hang.md");
    expect(kho).toContain("10:30");
    expect(kho).toContain("16:00");
    expect(kho).toContain("The Manhattan Glory");
    // COD về T2-T4-T6, và agent không tự tính giá nhập.
    const tien = await readReference(skill!, "thanh-toan-cod.md");
    expect(tien).toContain("T2 – T4 – T6");
    expect(tien).toContain("không tự nhân chia");
  });

  test("huong-dan/nhan-su-phu-trach: đúng người đúng số, việc ngoài bảng về Nhóm Hỗ trợ", async () => {
    const registry = await buildSkillRegistry();
    const skill = registry.get("huong-dan");
    const ref = await readReference(skill!, "nhan-su-phu-trach.md");
    // Số chép nguyên từ thông báo phân công 03/09/2026.
    expect(ref).toContain("Trương Thị Mỹ Huyền");
    expect(ref).toContain("0363699432");
    expect(ref).toContain("Lương Tấn Tài");
    expect(ref).toMatch(/cước phí vận chuyển.*Lương Tấn Tài.*0902430082/);
    expect(ref).toContain("0902430082");
    expect(ref).toContain("không gán bừa");
    // Link văn bản gốc nằm trong bảng link chuẩn của hub.
    expect(await readBody(skill!)).toContain("11EpZt-du-wM8XigcWntfsKPyfjdMUxkB");
  });

  test("thuong-du-lich-nhat: xem thời gian trước, chép đúng mốc, chỉ giải thích không chốt", async () => {
    const registry = await buildSkillRegistry();
    const skill = registry.get("thuong-du-lich-nhat");
    expect(skill?.meta.agents).toEqual(["dealer"]);
    const body = await readBody(skill!);
    // Hạn chép nguyên văn bản (30/12, không phải 31/12) — đối chiếu trước khi nói tiêu chí.
    expect(body).toContain("01/01/2026 – 30/12/2026");
    expect(body).toContain("Đã hết thời gian xét");
    expect(body).toContain("6.300.000.000 đ");
    expect(body).toContain("12.600.000.000 đ");
    expect(body).toContain("**50%**");
    // Đạt hay không là quyết định của công ty; số trong hệ thống chỉ có từ tháng 6/2026.
    expect(body).toContain("KHÔNG chốt đạt hay chưa");
    expect(body).toContain("tháng 6/2026");
  });

  test("huong-dan/tich-hop-van-chuyen: đại lý tự kết nối trong Cài đặt, không gửi tài khoản cho ai", async () => {
    const registry = await buildSkillRegistry();
    const skill = registry.get("huong-dan");
    const ref = await readReference(skill!, "tich-hop-van-chuyen.md");
    // Nhãn chép đúng giao diện app đại lý (dilim-system SettingsDialog + ShippingPanel).
    expect(ref).toContain("**Cài đặt** → mục **Vận chuyển**");
    expect(ref).toContain("**Đối tác vận chuyển**");
    expect(ref).toContain("**Kết nối**");
    expect(ref).toContain("Đã kết nối");
    // Luồng cũ bắt đại lý gửi mật khẩu cho Nhóm Hỗ trợ — giờ tự kết nối, credentials chỉ vào hệ thống.
    expect(ref).toContain("không nhắn vào\nnhóm, kể cả Nhóm Hỗ trợ");
    expect(ref).not.toContain("thẳng cho Nhóm Hỗ trợ");
  });

  test("huong-dan/poscake: nêu đường lấy API Key và cảnh báo key = quyền admin", async () => {
    const registry = await buildSkillRegistry();
    const skill = registry.get("huong-dan");
    const ref = await readReference(skill!, "poscake.md");
    expect(ref).toContain("Kết nối bên thứ 3");
    expect(ref).toContain("Webhook/API");
    expect(ref).toContain("quyền ngang tài khoản admin");
    // Backend tự gắn webhook khi nạp → không còn bước đại lý dán Webhook URL.
    expect(ref).toContain("tự gắn Webhook URL");
    expect(ref).not.toContain("Dán Webhook URL");
  });

  test("het-hang nêu đủ ba hướng và không hứa tồn kho", async () => {
    const registry = await buildSkillRegistry();
    const skill = registry.get("het-hang");
    expect(skill).toBeDefined();
    expect(await readBody(skill!)).toContain("KHÔNG có dữ liệu tồn kho");
    expect([...(await listReferences(skill!))].sort()).toEqual(["mau-cau.md", "phuong-an.md"]);
    expect(await readReference(skill!, "phuong-an.md")).toContain("kho hoàn");
  });

  test("lap-lich: nhân viên gõ được ở nhóm đại lý lẫn nhóm vận hành, agent không tự đặt", async () => {
    const registry = await buildSkillRegistry();
    const skill = registry.get("lap-lich");
    expect(skill).toBeDefined();
    expect(skill?.meta.agents).toEqual(["dealer", "operations"]);
    expect(await readBody(skill!)).toContain("Agent KHÔNG đặt được lịch");
  });

  test("emoji: chỉ agent đại lý thấy, luật SENSITIVE và bảng Unicode 6.0 nằm đúng chỗ", async () => {
    const registry = await buildSkillRegistry();
    const skill = registry.get("emoji");
    expect(skill).toBeDefined();
    // Profile viết theo tin gửi đại lý → chỉ agent dealer nạp.
    expect(skill?.meta.agents).toEqual(["dealer"]);
    const body = await readBody(skill!);
    expect(body).toContain("SENSITIVE");
    expect(body).toContain("Không ngoại lệ");
    expect([...(await listReferences(skill!))].sort()).toEqual([
      "bang-emoji.md",
      "ranh-gioi.md",
      "vi-du.md",
    ]);
    // Bảng là nguồn duy nhất model được tra → phải có codepoint để đối chiếu, không chỉ hình.
    expect(await readReference(skill!, "bang-emoji.md")).toContain("U+1F4E6");
  });

  test("catalog chỉ trả meta (name/description)", async () => {
    const registry = await buildSkillRegistry();
    const skill = registry.catalog().find((m) => m.name === "chiet-khau");
    expect(skill).toEqual({
      name: "chiet-khau",
      description: expect.any(String),
      // Skill nhắc tool `tra_ho_so_dai_ly` → chỉ agent đại lý được thấy.
      agents: ["dealer"],
    });
  });

  test("get trả skill, body/references load lazy", async () => {
    const registry = await buildSkillRegistry();
    const skill = registry.get("CHIET-KHAU"); // case-insensitive
    expect(skill).toBeDefined();
    expect(await readBody(skill!)).toContain("NHÂN VIÊN gõ xác nhận");
    // Thứ tự do readdir quyết (khác nhau giữa máy) → so sánh sau khi sort.
    expect([...(await listReferences(skill!))].sort()).toEqual(["bang-muc.md", "nang-muc.md", "xac-nhan-nang.md"]);
    expect(await readReference(skill!, "bang-muc.md")).toContain("500 triệu");
  });

  test("register trùng tên → throw", () => {
    const registry = new SkillRegistry();
    const skill = { meta: { name: "x", description: "d" }, dir: "/tmp" };
    registry.register(skill);
    expect(() => registry.register(skill)).toThrow(/trùng tên/);
  });
});

describe("selector — model tự chọn skill", () => {
  test("renderSkillCatalog liệt kê CHỈ name+description, kèm câu dẫn use_skill", async () => {
    const registry = await buildSkillRegistry();
    const catalog = renderSkillCatalog(registry);
    expect(catalog).toContain("use_skill");
    expect(catalog).toContain("- chiet-khau:");
    // Tầng 1 KHÔNG rò body ra prompt.
    expect(catalog).not.toContain("NHÂN VIÊN gõ xác nhận");
  });

  test("renderSkillCatalog registry rỗng → chuỗi rỗng", () => {
    expect(renderSkillCatalog(new SkillRegistry())).toBe("");
  });

  test("useSkill nạp body + KÈM nội dung mọi reference khi model chọn đúng tên", async () => {
    const registry = await buildSkillRegistry();
    const result = await useSkill(registry, "chiet-khau");
    expect(result).toMatchObject({ ok: true, name: "chiet-khau" });
    if (result.ok) {
      expect(result.body).toContain("NHÂN VIÊN gõ xác nhận");
      expect(result.loaded.map((r) => r.name).sort()).toEqual([
        "bang-muc.md",
        "nang-muc.md",
        "xac-nhan-nang.md",
      ]);
      // Kèm NỘI DUNG, không phải chỉ tên — đó là điểm bỏ được hop use_reference.
      const bangMuc = result.loaded.find((r) => r.name === "bang-muc.md");
      expect(bangMuc?.content).toContain("500 triệu");
      // Cả ba dưới trần → không còn gì phải đào thêm.
      expect(result.remaining).toEqual([]);
    }
  });

  test("mọi skill trong defs: reference kèm đủ, không sót cái nào phải đào thêm", async () => {
    const registry = await buildSkillRegistry();
    const stillPaged: string[] = [];
    for (const meta of registry.catalog()) {
      const result = await useSkill(registry, meta.name);
      if (result.ok && result.remaining.length > 0) {
        stillPaged.push(`${meta.name}: ${result.remaining.join(", ")}`);
      }
    }
    // Không phải luật cấm — chỉ là mốc: skill nào vượt trần thì biết ngay mà tách file, chứ không
    // âm thầm quay lại tốn thêm một hop LLM.
    expect(stillPaged).toEqual([]);
  });

  test("useSkill tên lạ → ok:false structured (không throw)", async () => {
    const registry = await buildSkillRegistry();
    const result = await useSkill(registry, "khong-co");
    expect(result).toEqual({ ok: false, error: expect.stringContaining("không tồn tại") });
  });

  test("useReference đào sâu tầng 3; ref lạ → ok:false", async () => {
    const registry = await buildSkillRegistry();
    const ok = await useReference(registry, "chiet-khau", "bang-muc.md");
    expect(ok).toMatchObject({ ok: true, skill: "chiet-khau", reference: "bang-muc.md" });
    if (ok.ok) expect(ok.content).toContain("500 triệu");

    const bad = await useReference(registry, "chiet-khau", "khong-co.md");
    expect(bad).toEqual({ ok: false, error: expect.stringContaining("không tồn tại") });
  });
});

describe("loader (fixture tạm)", () => {
  let dir: string;

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "skills-test-"));
  });
  afterAll(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  async function writeSkill(name: string, content: string) {
    const skillDir = join(dir, name);
    await mkdir(skillDir, { recursive: true });
    await writeFile(join(skillDir, "SKILL.md"), content);
    return skillDir;
  }

  test("frontmatter thiếu khoá bắt buộc → throw lúc load", async () => {
    await writeSkill("bad-missing", "---\nname: x\n---\nbody");
    await expect(loadAllSkills(dir)).rejects.toThrow(/thiếu khoá bắt buộc/);
  });

  test("frontmatter không đóng → throw", async () => {
    const solo = await mkdtemp(join(tmpdir(), "skills-solo-"));
    await mkdir(join(solo, "s"), { recursive: true });
    await writeFile(join(solo, "s", "SKILL.md"), "---\nname: x\ndescription: d");
    await expect(loadAllSkills(solo)).rejects.toThrow(/không đóng/);
    await rm(solo, { recursive: true, force: true });
  });

  test("folder không có SKILL.md bị bỏ qua (không sập)", async () => {
    const solo = await mkdtemp(join(tmpdir(), "skills-empty-"));
    await mkdir(join(solo, "junk"), { recursive: true });
    expect(await loadAllSkills(solo)).toEqual([]);
    await rm(solo, { recursive: true, force: true });
  });

  test("readReference chặn path traversal", async () => {
    const skillDir = await writeSkill("ok", "---\nname: ok\ndescription: d\n---\nbody");
    const skill = { meta: { name: "ok", description: "d" }, dir: skillDir };
    await expect(readReference(skill, "../SKILL.md")).rejects.toThrow(/không hợp lệ/);
    await expect(readReference(skill, "/etc/passwd")).rejects.toThrow(/không hợp lệ/);
  });
});

describe("scope skill theo root agent", () => {
  let dir: string;

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "skills-scope-"));
    await mkdir(join(dir, "rieng"), { recursive: true });
    await writeFile(
      join(dir, "rieng", "SKILL.md"),
      "---\nname: rieng\ndescription: chỉ đại lý\nagents: dealer, operations\n---\nnội dung riêng",
    );
    await mkdir(join(dir, "chung", "references"), { recursive: true });
    await writeFile(join(dir, "chung", "SKILL.md"), "---\nname: chung\ndescription: ai cũng thấy\n---\nbody");
    await writeFile(join(dir, "chung", "references", "r.md"), "chi tiết chung");
  });
  afterAll(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  async function registryOf(): Promise<SkillRegistry> {
    const registry = new SkillRegistry();
    for (const skill of await loadAllSkills(dir)) registry.register(skill);
    return registry;
  }

  test("frontmatter agents: parse thành danh sách thường hoá", async () => {
    const skills = await loadAllSkills(dir);
    expect(skills.find((s) => s.meta.name === "rieng")?.meta.agents).toEqual(["dealer", "operations"]);
    // Vắng khoá = mọi agent, KHÔNG phải danh sách rỗng.
    expect(skills.find((s) => s.meta.name === "chung")?.meta.agents).toBeUndefined();
  });

  test('khai "agents:" rỗng → throw (lỗi soạn, không đoán thành mọi agent)', async () => {
    const solo = await mkdtemp(join(tmpdir(), "skills-scope-empty-"));
    await mkdir(join(solo, "x"), { recursive: true });
    await writeFile(join(solo, "x", "SKILL.md"), "---\nname: x\ndescription: d\nagents:\n---\nbody");
    await expect(loadAllSkills(solo)).rejects.toThrow(/khai rỗng/);
    await rm(solo, { recursive: true, force: true });
  });

  test("catalog chỉ liệt kê skill khai cho agent đang chạy", async () => {
    const registry = await registryOf();
    expect(renderSkillCatalog(registry, "dealer")).toContain("- rieng:");
    expect(renderSkillCatalog(registry, "personal")).not.toContain("- rieng:");
    expect(renderSkillCatalog(registry, "personal")).toContain("- chung:");
    // Không truyền agent = không lọc (test/dev).
    expect(renderSkillCatalog(registry)).toContain("- rieng:");
  });

  test("useSkill/useReference chặn agent ngoài scope, KHÔNG chỉ lọc catalog", async () => {
    const registry = await registryOf();
    expect(await useSkill(registry, "rieng", "operations")).toMatchObject({ ok: true });
    // Model đoán tên ngoài menu vẫn phải trượt — và trượt y như skill không tồn tại.
    expect(await useSkill(registry, "rieng", "personal")).toEqual({
      ok: false,
      error: "Skill không tồn tại: rieng",
    });
    expect(await useReference(registry, "chung", "r.md", "personal")).toMatchObject({ ok: true });
  });

  test("visibleTo: vắng agents = mọi agent", () => {
    expect(visibleTo({ name: "a", description: "d" }, "personal")).toBe(true);
    expect(visibleTo({ name: "a", description: "d", agents: ["dealer"] }, "DEALER")).toBe(true);
    expect(visibleTo({ name: "a", description: "d", agents: ["dealer"] }, "boss")).toBe(false);
  });
});
