// gen-goi-ten-stats.ts — sinh src/context/goi-ten-stats.ts từ bộ UIT-ViNames (họ tên + nhãn giới).
//
//   bun run gen:goi-ten "/đường/dẫn/UIT-ViNames - Full.csv"
//
// Nguồn: https://github.com/JkUndead/UIT-ViNames-Dataset (26.850 họ tên, Gender 1 = nam, 0 = nữ;
// bài NLPIR2020 "Gender Prediction Based on Vietnamese Names with Machine Learning Techniques").
// Repo không ghi giấy phép → KHÔNG chép bộ dữ liệu vào repo, chỉ lưu bảng thống kê đã gộp.
//
// Ngưỡng chọn bằng cách đo trên tập Test tách riêng (bảng dựng từ Train):
//   ≥95% một giới, ≥10 người: họ tên đủ có dấu → gọi được 72%, sai 1,5%;
//   chỉ còn tên chính ("Thảo Nguyễn") → gọi được 52%, sai 2,5%. Phần còn lại → "anh/chị".
// Nhãn trong bộ dữ liệu là giới trên giấy tờ, không phải cách người đó muốn được gọi → bảng chỉ
// cho cách gọi MẶC ĐỊNH; khách tự xưng/tự khai luôn thắng (xem goi-ten.ts).

const SHARE_THRESHOLD = 0.95;
const MIN_PEOPLE = 10;
// Đứng đầu họ tên nhiều gấp ≥ 20 lần đứng cuối → gần như chỉ là họ. Bộ dữ liệu có ít dòng ghi ngược
// kiểu Tây ("Hồ Nguyễn") nên "Nguyễn" vẫn lọt ≥10 lần vào vị trí tên; thiếu bảng này thì "Nguyễn Thị
// Hà" bị đọc được cả hai chiều và mất luôn cách gọi.
const SURNAME_RATIO = 20;
const OUTPUT = new URL("./goi-ten-stats.ts", import.meta.url);
const LINE_WIDTH = 96;

type Counts = [female: number, male: number];

interface Buckets {
  readonly male: string[];
  readonly female: string[];
  readonly mixed: string[];
}

function normalize(text: string): string {
  return text.normalize("NFC").replaceAll("ð", "đ").replaceAll("Ð", "Đ").toLowerCase().trim();
}

function stripDiacritics(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").replaceAll("đ", "d").normalize("NFC");
}

function readRows(csv: string): Array<{ tokens: string[]; male: boolean }> {
  const rows: Array<{ tokens: string[]; male: boolean }> = [];
  for (const line of csv.split(/\r?\n/).slice(1)) {
    const comma = line.lastIndexOf(",");
    if (comma < 0) continue;
    const gender = line.slice(comma + 1).trim();
    if (gender !== "0" && gender !== "1") continue;
    const tokens = normalize(line.slice(0, comma)).split(/\s+/).filter((token) => token !== "");
    if (tokens.length >= 2) rows.push({ tokens, male: gender === "1" });
  }
  return rows;
}

function bucket(table: ReadonlyMap<string, Counts>): Buckets {
  const result: Buckets = { male: [], female: [], mixed: [] };
  for (const [name, [female, male]] of [...table].sort(([a], [b]) => a.localeCompare(b, "vi"))) {
    const total = female + male;
    if (total < MIN_PEOPLE) continue;
    const share = male / total;
    if (share >= SHARE_THRESHOLD) result.male.push(name);
    else if (share <= 1 - SHARE_THRESHOLD) result.female.push(name);
    else result.mixed.push(name);
  }
  return result;
}

function count(table: Map<string, Counts>, key: string, male: boolean): void {
  const counts = table.get(key) ?? [0, 0];
  counts[male ? 1 : 0] += 1;
  table.set(key, counts);
}

function buildStats(rows: ReadonlyArray<{ tokens: string[]; male: boolean }>, plain: boolean) {
  const convert = plain ? stripDiacritics : (token: string) => token;
  const last = new Map<string, Counts>();
  const compound = new Map<string, Counts>();
  const firstCount = new Map<string, number>();
  const lastCount = new Map<string, number>();
  for (const row of rows) {
    const tokens = row.tokens.map(convert);
    const given = tokens.at(-1);
    if (given === undefined) continue;
    count(last, given, row.male);
    if (tokens.length >= 3) count(compound, tokens.slice(-2).join(" "), row.male);
    const surname = tokens[0] ?? given;
    firstCount.set(surname, (firstCount.get(surname) ?? 0) + 1);
    lastCount.set(given, (lastCount.get(given) ?? 0) + 1);
  }
  return {
    given: bucket(last),
    compound: bucket(compound),
    surnameOnly: [...firstCount]
      .filter(([token, n]) => n >= MIN_PEOPLE && n >= SURNAME_RATIO * (lastCount.get(token) ?? 0))
      .map(([token]) => token)
      .sort(),
  };
}

/** Mảng chữ → chuỗi literal cắt dòng; tên ghép ngăn bằng "," vì chứa dấu cách. */
function literal(words: readonly string[], separator: string, indent: string): string {
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const next = line === "" ? word : `${line}${separator}${word}`;
    if (next.length > LINE_WIDTH - indent.length - 6 && line !== "") {
      lines.push(`${line}${separator}`);
      line = word;
    } else {
      line = next;
    }
  }
  lines.push(line);
  return lines.map((part) => `${indent}"${part}"`).join(` +\n`);
}

function renderSet(stats: ReturnType<typeof buildStats>): string {
  const indent = "      ";
  const field = (name: string, words: readonly string[], separator: string) =>
    `    ${name}:\n${literal(words, separator, indent)},`;
  return [
    field("male", stats.given.male, " "),
    field("female", stats.given.female, " "),
    field("mixed", stats.given.mixed, " "),
    field("compoundMale", stats.compound.male, ","),
    field("compoundFemale", stats.compound.female, ","),
    field("compoundMixed", stats.compound.mixed, ","),
    field("surnameOnly", stats.surnameOnly, " "),
  ].join("\n");
}

async function main(): Promise<void> {
  const input = process.argv[2];
  if (input === undefined) throw new Error("Thiếu đường dẫn CSV UIT-ViNames");
  const rows = readRows(await Bun.file(input).text());
  const accented = buildStats(rows, false);
  const plain = buildStats(rows, true);
  const source = [
    "// goi-ten-stats.ts — SINH TỰ ĐỘNG bởi gen-goi-ten-stats.ts, đừng sửa tay.",
    `// UIT-ViNames, ${rows.length} họ tên; ngưỡng ≥${SHARE_THRESHOLD * 100}% một giới, ≥${MIN_PEOPLE} người.`,
    "// Chữ thường NFC. Tên đơn ngăn bằng dấu cách, tên ghép (2 chữ cuối) ngăn bằng dấu phẩy.",
    "",
    "export interface NameStatSet {",
    "  readonly male: string;",
    "  readonly female: string;",
    "  /** Đủ người mang tên mà không đạt ngưỡng một giới → biết chắc là KHÔNG đoán được. */",
    "  readonly mixed: string;",
    "  readonly compoundMale: string;",
    "  readonly compoundFemale: string;",
    "  readonly compoundMixed: string;",
    "  /** Chữ gần như chỉ làm họ (đứng đầu ≥ 20 lần đứng cuối) — để đoán thứ tự họ-tên. */",
    "  readonly surnameOnly: string;",
    "}",
    "",
    "export const NAME_STATS: { readonly accented: NameStatSet; readonly plain: NameStatSet } = {",
    "  accented: {",
    renderSet(accented),
    "  },",
    "  plain: {",
    renderSet(plain),
    "  },",
    "};",
    "",
  ].join("\n");
  await Bun.write(OUTPUT, source);
  console.log(`Đã ghi ${OUTPUT.pathname}`);
}

await main();
