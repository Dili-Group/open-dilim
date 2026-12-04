// goi-ten-data.ts — chữ viết tay cho goi-ten.ts (họ, danh xưng, chữ báo tên shop). Thống kê giới
// theo tên nằm ở goi-ten-stats.ts (sinh từ dữ liệu, không viết tay).
//
// Tất cả viết thường, có dấu, NFC.

/** Họ phổ biến (~97% họ trong UIT-ViNames). So khớp cả bản không dấu: "Le" = Lê. */
export const SURNAMES: readonly string[] = [
  "nguyễn", "trần", "lê", "phạm", "hoàng", "huỳnh", "phan", "vũ", "võ", "đặng", "bùi", "đỗ", "hồ",
  "ngô", "dương", "lý", "đinh", "đoàn", "lâm", "mai", "trịnh", "trương", "đào", "cao", "lưu", "tạ",
  "châu", "tô", "hà", "thái", "quách", "kiều", "lương", "triệu", "vương", "phùng", "lại", "tăng",
  "thân", "diệp", "khổng", "lục", "mạc", "tôn", "chu", "chung", "giáp", "la", "thạch", "nông",
  "đồng", "từ", "tống", "đàm", "bạch", "hứa", "đậu", "lư", "mã", "lữ", "lã", "doãn", "dư", "khưu",
];

/** Chữ cuối trùng quá nhiều ("Tuấn Anh", "Lan Anh") — và "anh Anh" nghe lạ → gọi 2 chữ. */
export const WEAK_LAST_NAMES: readonly string[] = ["anh"];

/**
 * Tên đệm nói rõ giới (UIT-ViNames: Văn 1578 nam/3 nữ, Thị 7210 nữ/68 nam). "van" không dấu có thể
 * là Vân (nữ) → không tính; "thi" không dấu ở vị trí đệm vẫn gần như chắc là Thị.
 */
export const MALE_MIDDLE = "văn";
export const FEMALE_MIDDLE = "thị";
export const FEMALE_MIDDLE_PLAIN = "thi";

/** Khách tự đặt danh xưng ở đầu tên ("Cô Lan", "Bà Năm") → gọi đúng như vậy. */
export const SELF_TITLES: readonly string[] = [
  "anh", "chị", "cô", "chú", "bác", "bà", "ông", "dì", "cậu", "mợ", "thím",
];

/** Đặt tên theo con: "Mẹ Bin" → chị, "Bố Su" → anh. Không gọi kèm tên (tên là của đứa bé). */
export const MOTHER_WORDS: readonly string[] = ["mẹ", "má", "me", "mom", "mommy", "mami", "mama"];
export const FATHER_WORDS: readonly string[] = ["bố", "ba", "papa", "daddy", "dad"];

/**
 * Chữ cho thấy đây là tên shop/biệt danh, không phải tên người → "anh/chị". So khớp nguyên chữ CÓ
 * DẤU: bản không dấu đụng tên thật ("quan" = Quân, "hang" = Hằng, "my" = My).
 */
export const NOT_PERSON_WORDS: readonly string[] = [
  "shop", "store", "official", "quán", "tiệm", "spa", "salon", "studio", "boutique", "fashion",
  "beauty", "mart", "cty", "company", "group", "page", "kho", "sỉ", "order", "thuốc", "phẩm",
  "cửa", "online",
];

/** Đứng ĐẦU tên là biệt danh ("Bé Heo", "Cún Con") → "anh/chị". */
export const NICKNAME_PREFIXES: readonly string[] = ["bé", "cún", "heo", "mèo", "gấu"];
