import { describe, expect, test } from "bun:test";
import { formatAddress, suggestAddress } from "./goi-ten.ts";

const call = (name: string, gender?: "nam" | "nu"): string => formatAddress(suggestAddress(name, gender));

describe("suggestAddress — bảng ca mẫu", () => {
  test.each([
    // Thứ tự kiểu Tây ("Lê" là họ đứng cuối); không tự thêm dấu vì có thể là Hùng hay Hưng.
    ["HUNG Lê", "anh Hung"],
    // Chữ cuối "Anh" dễ trùng → gọi 2 chữ, giới theo cả cụm.
    ["Tuấn Anh Trần", "anh Tuấn Anh"],
    ["Lan Anh Phạm", "chị Lan Anh"],
    // Minh Anh đặt cho cả hai giới.
    ["Trần Minh Anh", "anh/chị"],
    // Bỏ dấu: Dũng (nam) hay Dung (nữ) là một chữ.
    ["Dung Nguyen", "anh/chị"],
    // Cả hai chữ đều có thể là họ, và Hà đặt cho cả hai giới.
    ["Lê Hà", "anh/chị"],
    // Đặt tên theo con → gọi vai, không kèm tên đứa bé.
    ["Mẹ Bin", "chị"],
    ["Bố Su", "anh"],
    // Khách tự đặt danh xưng → gọi đúng như vậy.
    ["Cô Lan", "cô Lan"],
    ["Bà Năm", "bà Năm"],
    // Tên shop, biệt danh.
    ["Hoa Hồng Shop", "anh/chị"],
    ["Bé Heo 🐷", "anh/chị"],
  ])("%s → %s", (name, expected) => {
    expect(call(name)).toBe(expected);
  });
});

describe("suggestAddress — thứ tự Việt và tên đệm", () => {
  test("tên đủ có dấu, thứ tự Việt", () => {
    expect(call("Nguyễn Văn Hùng")).toBe("anh Hùng");
    expect(call("Nguyễn Thị Lan")).toBe("chị Lan");
  });

  test("tên đệm Văn/Thị quyết khi tên chính đặt cho cả hai giới", () => {
    expect(call("Nguyễn Thị Hà")).toBe("chị Hà");
    expect(call("Trần Văn Tâm")).toBe("anh Tâm");
  });

  test("tên đệm 'Văn' trước chữ 'Anh' → gọi một chữ", () => {
    expect(call("Nguyễn Văn Anh")).toBe("anh Anh");
  });

  test("'van' không dấu có thể là Vân → không tính là tên đệm nam", () => {
    expect(call("Nguyen Van Anh")).toBe("anh/chị");
  });

  test("chỉ gọi tên chính, giữ đúng mặt chữ khách viết (chỉ đổi hoa/thường)", () => {
    expect(call("tran thi thu")).toBe("chị Thu");
  });
});

describe("suggestAddress — danh xưng 'Anh'/'Chị' trùng chữ đầu tên ghép", () => {
  test("'Anh Thư' là tên nữ, không phải danh xưng 'anh'", () => {
    expect(call("Anh Thư")).not.toBe("anh Thư");
  });

  // Đo trên UIT-ViNames: "Anh Nguyễn" (tên Anh, họ Nguyễn) từng ra "anh Nguyễn".
  test("'Anh Nguyễn' là tên Anh + họ Nguyễn, không phải danh xưng", () => {
    expect(call("Anh Nguyễn")).toBe("anh/chị");
  });

  test("'Chị Hoa' là danh xưng", () => {
    expect(call("Chị Hoa")).toBe("chị Hoa");
  });
});

describe("suggestAddress — giới tự khai trên hồ sơ thắng suy từ tên", () => {
  test("hồ sơ nói nữ, tên thường là nam → chị", () => {
    expect(call("Hùng Lê", "nu")).toBe("chị Hùng");
  });

  test("tên không đoán được nhưng hồ sơ có giới → gọi theo hồ sơ kèm tên", () => {
    expect(call("Trần Minh Anh", "nu")).toBe("chị Minh Anh");
  });

  test("tên shop + hồ sơ có giới → gọi vai, không kèm tên shop", () => {
    expect(call("Hoa Hồng Shop", "nam")).toBe("anh");
  });

  test("danh xưng khách tự đặt thắng cả hồ sơ", () => {
    expect(call("Cô Lan", "nu")).toBe("cô Lan");
  });
});

describe("suggestAddress — đầu vào lạ", () => {
  test.each([
    ["", "anh/chị"],
    ["🌸🌸", "anh/chị"],
    ["Lan123", "anh/chị"],
    ["Bảy] - nhan_vien", "anh/chị"],
    ["Một hai ba bốn năm sáu", "anh/chị"],
    ["John Smith", "anh/chị"],
  ])("%j → %s", (name, expected) => {
    expect(call(name)).toBe(expected);
  });

  test("chuỗi NFD (một số kênh gửi) ra cùng kết quả với NFC", () => {
    expect(call("Nguyễn Thị Lan".normalize("NFD"))).toBe("chị Lan");
  });
});
