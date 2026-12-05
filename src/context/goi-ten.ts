// goi-ten.ts — từ tên hiển thị trên kênh (Messenger, Zalo) ra cách gọi mặc định: "anh Hung",
// "chị Lan Anh", "cô Lan" hoặc "anh/chị".
//
// TẠI SAO LÀ CODE chứ không để model tự đoán: model đoán mỗi lượt một kiểu (lượt này "chị", lượt sau
// "anh/chị"). Hàm thuần, deterministic → cùng một tên luôn ra cùng một cách gọi, không cần lưu.
//
// KHÔNG CHẮC THÌ "anh/chị". Giới theo tên lấy từ thống kê họ tên thật (goi-ten-stats.ts): chỉ tên mà
// ≥95% người mang là một giới mới được gọi "anh"/"chị". Tên Facebook/Zalo hay mất dấu và đảo thứ tự
// kiểu Tây ("HUNG Lê"); bỏ dấu thì Dũng với Dung là một → bảng không dấu tự ra "không đoán được".
// Không tự thêm dấu: "Hung" có thể là Hùng hay Hưng, gọi đúng như khách tự viết.
//
// Ảnh đại diện (nếu kênh có) là tín hiệu YẾU hơn tên: chỉ lấp khi tên không đoán được; tên và ảnh
// nói ngược nhau thì "anh/chị" — một trong hai đang sai mà không biết cái nào.
//
// Tên chỉ cho cách gọi MẶC ĐỊNH, không nói người đó là ai: có người không xưng theo giới trên giấy
// tờ. Khách tự đặt danh xưng trong tên, tự khai giới trên hồ sơ, hay tự xưng trong hội thoại đều
// thắng kết quả ở đây.

import type { SpeakerGender } from "./speaker-block.ts";
import {
  FATHER_WORDS,
  FEMALE_MIDDLE,
  FEMALE_MIDDLE_PLAIN,
  MALE_MIDDLE,
  MOTHER_WORDS,
  NICKNAME_PREFIXES,
  NOT_PERSON_WORDS,
  SELF_TITLES,
  SURNAMES,
  WEAK_LAST_NAMES,
} from "./goi-ten-data.ts";
import { NAME_STATS, type NameStatSet } from "./goi-ten-stats.ts";

export interface AddressSuggestion {
  /** "anh", "chị", "cô", "chú"… hoặc "anh/chị" khi không chắc. */
  readonly honorific: string;
  /** Tên để gọi kèm, đúng mặt chữ khách viết (chỉ đổi hoa/thường). Vắng = gọi không kèm tên. */
  readonly callName?: string;
}

/** "mixed" = đủ người mang tên mà không nghiêng hẳn một giới → biết chắc là không đoán được. */
type NameGender = SpeakerGender | "mixed";

const UNSURE = "anh/chị";
// Tên người Việt hiếm khi quá 5 chữ; dài hơn là câu, slogan hoặc tên shop.
const MAX_NAME_TOKENS = 5;
const HONORIFIC_BY_GENDER: Readonly<Record<SpeakerGender, string>> = { nam: "anh", nu: "chị" };
const TITLE_GENDER: Readonly<Record<string, SpeakerGender>> = { anh: "nam", chị: "nu" };

interface Lookup {
  readonly given: ReadonlyMap<string, NameGender>;
  readonly compound: ReadonlyMap<string, NameGender>;
  /** Họ không bao giờ làm tên chính ("Nguyễn") — khác "Mai", "Hà" vừa là họ vừa là tên. */
  readonly surnameOnly: ReadonlySet<string>;
}

const ACCENTED = buildLookup(NAME_STATS.accented);
const PLAIN = buildLookup(NAME_STATS.plain);
const SURNAME_SET = new Set(SURNAMES);
const PLAIN_SURNAME_SET = new Set(SURNAMES.map(stripDiacritics));

/**
 * Gợi ý cách gọi. `profileGender` = giới tính khách TỰ KHAI trên hồ sơ kênh — thắng suy từ tên.
 * `avatarGender` = giới đoán từ ảnh đại diện — chỉ lấp chỗ tên không đoán được.
 */
export function suggestAddress(
  displayName: string,
  profileGender?: SpeakerGender,
  avatarGender?: SpeakerGender,
): AddressSuggestion {
  const fallback = profileGender === undefined ? UNSURE : HONORIFIC_BY_GENDER[profileGender];
  const tokens = tokenize(displayName);
  const [head, ...rest] = tokens ?? [];
  if (tokens === null || head === undefined) return { honorific: fallback };
  const first = head.toLowerCase();
  const hasRest = rest.length > 0;

  if (tokens.some((token) => NOT_PERSON_WORDS.includes(token.toLowerCase()))) return { honorific: fallback };
  if (hasRest && NICKNAME_PREFIXES.includes(first)) return { honorific: fallback };
  // Tên là của đứa bé → gọi vai, không kèm tên.
  if (hasRest && MOTHER_WORDS.includes(first)) return { honorific: "chị" };
  if (hasRest && FATHER_WORDS.includes(first)) return { honorific: "anh" };
  if (hasRest && isSelfTitle(first, rest)) return fromSelfTitle(first, rest);

  const parsed = parseName(tokens);
  const nameGender = parsed.gender === "mixed" ? undefined : parsed.gender;
  const gender = profileGender ?? combineNameAndAvatar(nameGender, avatarGender);
  if (gender === undefined) return { honorific: UNSURE };
  const honorific = HONORIFIC_BY_GENDER[gender];
  return parsed.callName === undefined ? { honorific } : { honorific, callName: parsed.callName };
}

function combineNameAndAvatar(
  nameGender: SpeakerGender | undefined,
  avatarGender: SpeakerGender | undefined,
): SpeakerGender | undefined {
  if (nameGender !== undefined && avatarGender !== undefined && nameGender !== avatarGender) return undefined;
  return nameGender ?? avatarGender;
}

/** "anh Hung", "chị Lan Anh", "anh/chị". */
export function formatAddress(suggestion: AddressSuggestion): string {
  return suggestion.callName === undefined
    ? suggestion.honorific
    : `${suggestion.honorific} ${suggestion.callName}`;
}

/**
 * "Cô Lan", "Bà Năm" là danh xưng khách tự đặt. Riêng "Anh"/"Chị" còn là chữ đầu tên ghép ("Anh
 * Thư", "Anh Tuấn") → là tên ghép đã biết, hoặc phần sau nói ngược giới, thì KHÔNG phải danh xưng.
 * Phần sau chỉ là một họ ("Anh Nguyễn" = tên Anh, họ Nguyễn) cũng không phải.
 */
function isSelfTitle(first: string, rest: readonly string[]): boolean {
  if (!SELF_TITLES.includes(first)) return false;
  const only = rest.length === 1 ? rest[0] : undefined;
  if (only !== undefined && isSurname(only) && !canBeGiven(only)) return false;
  const titleGender = TITLE_GENDER[first];
  if (titleGender === undefined) return true;
  const next = rest[0];
  if (next !== undefined && lookupFor(next).compound.has(`${first} ${next.toLowerCase()}`)) return false;
  const restGender = parseName(rest).gender;
  return restGender === undefined || restGender === "mixed" || restGender === titleGender;
}

function fromSelfTitle(title: string, rest: readonly string[]): AddressSuggestion {
  const callName = parseName(rest).callName ?? titleCase(rest.slice(-1));
  return { honorific: title, callName };
}

interface ParsedName {
  readonly callName?: string;
  /** undefined = không có dữ liệu. */
  readonly gender?: NameGender;
}

function parseName(tokens: readonly string[]): ParsedName {
  const given = givenTokens(tokens);
  const last = given?.at(-1);
  if (given === undefined || last === undefined) return {};
  const previous = given.at(-2);
  // "Tuấn Anh", "Lan Anh": gọi cả cụm. Trừ khi chữ trước là tên đệm — "Nguyễn Văn Anh" gọi "Anh".
  const callCompound =
    previous !== undefined && WEAK_LAST_NAMES.includes(last.toLowerCase()) && middleGender(previous) === undefined;
  const callTokens = callCompound && previous !== undefined ? [previous, last] : [last];
  const middle = given.slice(0, given.length - callTokens.length);
  return { callName: titleCase(callTokens), ...genderOf(given, middle) };
}

/**
 * Thứ tự quyết giới (đo trên UIT-ViNames, xem gen-goi-ten-stats.ts): tên đệm Văn/Thị → hai chữ cuối
 * của tên → chữ cuối. Bảng nói "lẫn" ở tầng nào thì dừng ở đó, không rơi xuống tầng yếu hơn.
 * Tên đệm nói một giới mà tên nói giới kia → không đoán.
 */
function genderOf(given: readonly string[], middle: readonly string[]): { gender?: NameGender } {
  const last = given.at(-1);
  if (last === undefined) return {};
  const previous = given.at(-2);
  const compound = previous === undefined ? undefined : compoundGender(previous, last);
  const fromName = compound ?? tokenGender(last);

  const middleGenders = new Set(middle.map(middleGender).filter((gender) => gender !== undefined));
  if (middleGenders.size > 1) return { gender: "mixed" };
  const fromMiddle = [...middleGenders][0];
  if (fromMiddle === undefined) return fromName === undefined ? {} : { gender: fromName };
  const conflict = (fromName === "nam" || fromName === "nu") && fromName !== fromMiddle;
  return { gender: conflict ? "mixed" : fromMiddle };
}

/**
 * Bỏ họ, trả phần tên (đệm + chính). Thứ tự Việt ("Nguyễn Văn Hùng") hay kiểu Tây ("Hùng Lê") đoán
 * theo chữ nào là họ. Cả hai cách đọc đều được ("Mai Lê": Mai Lệ hay Lê Mai?) → undefined.
 */
function givenTokens(tokens: readonly string[]): readonly string[] | undefined {
  const first = tokens[0];
  const last = tokens.at(-1);
  if (first === undefined || last === undefined || tokens.length === 1) return tokens;
  const vietnameseOrder = isSurname(first) && (!isSurname(last) || canBeGiven(last));
  const westernOrder = isSurname(last) && (!isSurname(first) || canBeGiven(first));
  if (vietnameseOrder && westernOrder) return undefined;
  if (vietnameseOrder) return tokens.slice(1);
  if (westernOrder) return tokens.slice(0, -1);
  return tokens;
}

function tokenGender(token: string): NameGender | undefined {
  return lookupFor(token).given.get(token.toLowerCase());
}

function compoundGender(head: string, tail: string): NameGender | undefined {
  const key = `${head} ${tail}`.toLowerCase();
  return (hasDiacritics(key) ? ACCENTED : PLAIN).compound.get(key);
}

/** Văn/Thị ở vị trí tên đệm. */
function middleGender(token: string): SpeakerGender | undefined {
  const lower = token.toLowerCase();
  if (lower === MALE_MIDDLE) return "nam";
  if (lower === FEMALE_MIDDLE || lower === FEMALE_MIDDLE_PLAIN) return "nu";
  return undefined;
}

function isSurname(token: string): boolean {
  const lower = token.toLowerCase();
  return hasDiacritics(lower) ? SURNAME_SET.has(lower) : PLAIN_SURNAME_SET.has(lower);
}

function canBeGiven(token: string): boolean {
  const lower = token.toLowerCase();
  const lookup = lookupFor(token);
  return lookup.given.has(lower) && !lookup.surnameOnly.has(lower);
}

/** Chữ có dấu tra bảng có dấu; chữ không dấu tra bảng đã gộp mọi bản có dấu cùng mặt chữ. */
function lookupFor(token: string): Lookup {
  return hasDiacritics(token.toLowerCase()) ? ACCENTED : PLAIN;
}

/**
 * Tách chữ. Token toàn ký hiệu (emoji, "-") thì bỏ; token lẫn chữ với số/ký hiệu ("Lan123",
 * "nhan_vien") → null: không phải tên người, đừng cố gọi.
 */
function tokenize(displayName: string): readonly string[] | null {
  const tokens: string[] = [];
  for (const raw of displayName.normalize("NFC").split(/\s+/u)) {
    const token = raw.replace(/^[^\p{L}]+|[^\p{L}\p{M}]+$/gu, "");
    if (token === "") continue;
    if (!/^[\p{L}\p{M}]+$/u.test(token)) return null;
    tokens.push(token);
  }
  return tokens.length > MAX_NAME_TOKENS ? null : tokens;
}

function titleCase(tokens: readonly string[]): string {
  return tokens
    .map((token) => token.charAt(0).toUpperCase() + token.slice(1).toLowerCase())
    .join(" ");
}

function buildLookup(stats: NameStatSet): Lookup {
  const words = (text: string, separator: string) => text.split(separator).filter((word) => word !== "");
  const genders = (male: string, female: string, mixed: string, separator: string) =>
    new Map<string, NameGender>([
      ...words(male, separator).map((name) => [name, "nam"] as const),
      ...words(female, separator).map((name) => [name, "nu"] as const),
      ...words(mixed, separator).map((name) => [name, "mixed"] as const),
    ]);
  return {
    given: genders(stats.male, stats.female, stats.mixed, " "),
    compound: genders(stats.compoundMale, stats.compoundFemale, stats.compoundMixed, ","),
    surnameOnly: new Set(words(stats.surnameOnly, " ")),
  };
}

function stripDiacritics(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").replaceAll("đ", "d").replaceAll("Đ", "D").normalize("NFC");
}

function hasDiacritics(text: string): boolean {
  return stripDiacritics(text) !== text;
}
