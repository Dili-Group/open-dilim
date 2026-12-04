# Changelog — dilim-agent

Chỉ ghi thay đổi làm agent **hiệu quả hơn**: trả lời đúng hơn, giống người hơn, rẻ hơn, bền hơn,
hoặc làm được việc mới. Bỏ qua chore, đổi câu chữ lặt vặt, hotfix không đổi hành vi.
Mới nhất ở trên. Mỗi dòng kèm mã commit để tra chi tiết (`git show <mã>`).

Nhãn: **[Năng lực]** việc mới làm được · **[Hành vi]** cách trả lời · **[Chi phí]** token/tiền ·
**[Độ bền]** không treo, không mất tin · **[An toàn]** dữ liệu, pháp lý, quyền.

---

## 2026-12

- **[Hành vi]** Xưng hô do code tính sẵn từ tên hồ sơ kênh (`anh Hung`, `chị Lan Anh`, `cô Lan`,
  không chắc thì `anh/chị`). Bảng giới theo tên dựng từ 26.848 họ tên có nhãn; đo trên tập test:
  tên đủ dấu gọi được 72%, sai 1,0%. Khách tự xưng thì đổi ngay. `cbc1488`
- **[Năng lực]** Messenger: hook lấy hồ sơ khách (tên, giới) trước lượt LLM, agent gọi được tên
  thay vì "em chưa biết anh/chị là ai". `46f2364`
- **[Hành vi]** Giọng "nhắn như người Việt": sàn `VAN_VIET_RULE` + một cặp xưng hô cố định, cấm
  câu máy dịch, giọng công văn, lời rào kiểu chatbot; cấm tự hứa ngày giao/freeship/quà ngoài dữ
  liệu. Câu cố định không qua model (announce, flash, lỗi loop) cũng theo giọng này. `8fc7405`
- **[Hành vi]** Tách tin bớt lại: mặc định 1 tin, 2 khi có hai việc, 3 khi đủ ba nhịp (4 tin
  liền bị coi là spam). Khách hỏi nhiều câu → một tin, mỗi câu một dòng. `7df7d6a`
- **[Hành vi]** Zalo trả lời kèm quote tin người hỏi — nhóm đông vẫn biết agent đang đáp tin
  nào. Quote hỏng thì gửi lại trơn một lần, không kẹt lượt. `ef39afc`
- **[Năng lực]** Skill thưởng du lịch Nhật 2027: đối chiếu kỳ xét, chỉ giải thích tiêu chí,
  không tự chốt đạt/chưa. `72ad0e3`
- **[An toàn]** Hướng dẫn kết nối ĐVVC chuyển sang tự làm trong Cài đặt — bỏ bước gửi mật khẩu
  Viettel Post qua chat. `f62694a`

## 2026-11

- **[Năng lực]** Đại lý đọc tài liệu Google Drive (Docs/Sheets) qua MCP tự host, scope
  read-only. Drive hỏng chỉ mất tool Drive, không kéo deploy chết. `84dd6a7` `7e9ed16`
- **[Năng lực]** Tắt/bật agent theo từng thread Zalo OA qua `POST /webhook/zalo-oa/setting`, lưu
  bền Postgres. Thread tắt vẫn ghi history. `1ef3534`
- **[Hành vi]** OA: khách mở đầu bằng sticker/ảnh không chữ → trả thẳng câu hỏi lại, **không gọi
  LLM**, không tự đoán ý ảnh. `6b52ae5`
- **[Hành vi]** Nhóm xác nhận đơn chỉ xử lý tin cuối, không trả lời bù tin cũ hôm trước. `f4374aa`
- **[An toàn]** Khách lẻ: không tư vấn bệnh, không bảo đi khám, không phủ nhận lời bạn tư vấn —
  chỉ xác nhận sản phẩm và xin số. Chặn bằng reply-check `NO_MEDICAL_ADVICE`,
  `NO_CONTRADICT_CONSULTANT`, test bằng tin lỗi thật. `754f07d`
- **[Năng lực]** Skill hướng dẫn DiLiM CRM cho đại lý (6 reference). `bedfc2f`

## 2026-10

- **[Hành vi]** **Reply-checks**: luật bắt được bằng chữ kiểm bằng code trên bản nháp trước khi
  gửi. Trượt → model tự sửa (tối đa 2 lần), vẫn trượt thì gửi bản cuối + log. Từ đây lỗi
  production lặp lại thì thêm check, không chỉ sửa prompt. `76a0c6e`
- **[An toàn]** Khách lẻ chỉ được khuyên ngưng sản phẩm khi hộp quá hạn (check `NO_STOP_ADVICE`);
  kết câu bằng "ạ", không "nhé/nha" (check `NO_CASUAL_CLOSING`). `5b7c257` `cef288b`
- **[Năng lực]** Agent kiểm kho: đọc ảnh bảng kiểm kho, kiểm chéo bằng code (STT, trùng mã, tổng
  dòng Cộng, công thức tồn ca tối) rồi mới ghi; lệch một điểm là không ghi. `50fb18c`
- **[Năng lực]** Agent xác nhận đơn (nhóm Bác Sơn): ghi đăng ký, đối chiếu mã đại lý và đơn thật
  trước khi ghi; dời khung khi gửi muộn; tin lệch khuôn hỏi Jev, dưới 0.5 bỏ trước LLM.
  `c12879f` `3ae4a0b` `709b4d8`
- **[Độ bền]** Mã đợt thông báo sai dạng chặn trước khi xuống Postgres (hết 22P02). `9c881c4`

## 2026-09

- **[Năng lực]** Kênh Facebook Messenger + agent `sale-facebook`. Sau 3 vòng chỉnh, chốt mục tiêu
  chỉ hai việc: hiểu vấn đề và xin số — không báo giá sớm, không gợi sản phẩm, không bỏ khách vì
  "chưa có sản phẩm phù hợp". `7ab06e9` `6694df7` `7d05363` `13ee7ce`
- **[An toàn]** Knowledge base Facebook gói trong 4 sản phẩm, công dụng đúng giấy công bố; bỏ câu
  miễn trừ quảng cáo khỏi tin chat. `f7fe98e` `7f145ba`
- **[Năng lực]** `tra_gia_le` báo giá lẻ theo giỏ (combo hoặc giá niêm yết × số lượng, đã gồm
  ship); danh mục SKU trong mô tả tool để khớp được ảnh hộp. `66e3142` `7b9ecd0` `fed521c` `92881ed`
- **[Hành vi]** Proactive tầng 2: chấm **ý định** bằng Jev thay regex từ khoá, fail-closed; ngưỡng
  đo trên câu thật (11/11 đúng kỳ vọng, 288–816ms). Mở thêm câu hỏi hướng dẫn/xin link. `a29a62c`
  `a16e3dd` `f0902d0`
- **[Năng lực]** `tra_lich_su_vi`: đối soát lịch sử ví 7 ngày, khớp dòng ví với mã vận đơn. `ac9af12`
- **[Năng lực]** Đọc file đính kèm PDF/Word/Excel/CSV qua anydoc → markdown (tool `doc_file`).
  `ebf0c23`
- **[Hành vi]** Bỏ hẳn bước đọc lại số điện thoại để xác nhận — sửa ở skill, tool description và
  mọi nhánh lỗi (tốn 3 commit, là lý do sinh ra reply-checks). `f8100a4` `43e71ba` `f5eebe3`
- **[Hành vi]** Xưng hô theo cặp (cô/chú/bác → "con"), bắt từ tự xưng ở mọi vị trí trong câu;
  sàn độ dài và sàn tách tin đặt ở prompt vì skill hay bị bỏ qua đúng lượt cần. `0819f4b` `0b58f03`
- **[Hành vi]** Trả lời thành nhiều tin ngắn liên tiếp (marker `---` do model đặt), nhịp gõ theo độ
  dài tin. Tắt bong bóng "đang xử lý" trên kênh khách lẻ. `3939a05` `d72d84b`
- **[Năng lực]** Kênh Zalo OA cho khách lẻ + agent `customer` (người chưa xác thực, chỉ ghi một
  chiều `ghi_nhan_khach`) + bộ skill khách lẻ đúng luật TPBS; đọc được ảnh khách gửi.
  `c434a7d` `c10ed64` `849695b`
- **[Độ bền]** Thông báo chung gửi tuần tự, nghỉ 500ms giữa nhóm — tránh bị Zalo coi là spam.
  `db62895`
- **[Độ bền]** Message cuối gửi API luôn là user (hết 400 "thinking must be passed back", hết retry
  vòng 5 phút); optional chain ở biên response endpoint compat. `a086fea` `96b5812`

## 2026-08 — nền tảng

**Hành vi & giọng**
- **[Hành vi]** Persona/giọng nằm ở system prompt (luôn áp), skill `giong-dieu` chỉ cắt thích ứng —
  để ở skill thì lượt nào model không chọn là lượt đó sai giọng. `d7c0e00` `d8f8de1`
- **[Hành vi]** Phá thói mở "Dạ" 100% lượt (announce tool là nguồn ồn nhất); luật câu yêu cầu phải
  nêu người nhận. `2c3a3f0` `eb822e1`
- **[Hành vi]** Luật câu hỏi lặp: không tụng lại trả lời cũ — tra thêm hoặc tag đích danh người
  chốt. `c29e858`
- **[Hành vi]** Tin quan hệ (tri ân, quà) soạn theo mục tiêu, không theo task; trục từ vựng tiếng
  Việt bản địa. `9399a37` `85c3952`
- **[Hành vi]** Cho phép small talk một lượt thay vì từ chối lời chào. `f3f7eb9`
- **[Hành vi]** Prefix `[thời gian - id - tên - vai]` cho mỗi tin — model phân biệt được nhân viên
  với đại lý trong cùng phòng. `2f37e4a` `06bbd26` `d8f8de1`

**Năng lực**
- **[Năng lực]** Tra đơn/thanh toán/video qua API vận hành thật, phạm vi ép theo đại lý chủ phòng;
  tiền giữ nguyên chuỗi số (không parseFloat). `a7027c0` `3bd04af`
- **[Năng lực]** Phiếu thanh toán gộp nhiều đơn + QR SePay gửi dạng ảnh; QR nạp ví; tách rõ hai
  dòng tiền (DH mở khoá đơn, DLM chỉ nạp ví). `8ed1cc1` `5fbbe00` `9497748` `252e3cd`
- **[Năng lực]** Duyệt đơn qua kho + đại lý gửi bill khách CK; kiểm tra giá COD. `6ef0fd7`
  `00c93ac` `a6154ad`
- **[Năng lực]** Workflow treo chờ nhóm khác trả lời (hỏi đơn gốc hàng hoàn DH): tự hỏi, tự nhắc,
  tự báo kết quả; việc đang chờ nạp vào prompt mỗi lượt. `c6bbf8a` `7fb395f` `8e86479`
- **[Năng lực]** Đọc ảnh đính kèm (`xem_anh`, Gemini vision, allowlist host). `89aa88f`
- **[Năng lực]** Phễu proactive nhặt câu hỏi trong nhóm không mention agent (~20% tin nhóm là nhờ
  vả không ai xử lý). `1c14c0c` `2306f10` `20584f0`
- **[Năng lực]** Scheduler cron + `/lich`; báo cáo sổ ngày; thông báo hết hàng toàn đại lý (hai
  chữ ký mới phát). `a71b742` `39fc2bd` `9601100`
- **[Năng lực]** Knowledge base: message_log mọi tin + digest cuối ngày + duyệt bởi nhân viên.
  `d91dd1e`
- **[Năng lực]** Skill chính sách chiết khấu / hoa hồng (bản 03/2026/CS-KD), hub hướng dẫn đại lý,
  giục đơn, hết hàng. `fd89576` `8bcecf5` `2b3841b` `9d242c5`
- **[Năng lực]** Client MCP riêng (allowlist hai lớp, schema chốt lúc boot). `4803859`

**Chi phí**
- **[Chi phí]** Prompt cache: breakpoint ở khối system ổn định (prompt nền + catalog skill + tool
  schema); khối biến động theo phòng nằm sau. `e65ab29`
- **[Chi phí]** Nén hội thoại ngắn hạn bằng Gemini flash-lite; buffer 40 turn. `af143e1` `3328fbb`
  `5a3202d` `4139d70`
- **[Chi phí]** Bảng TOON cho link video: -27% token (chỉ áp chỗ có nhãn lặp — chỗ khác đo thấy tệ
  hơn nên bỏ). `3907c7a`
- **[Chi phí]** Trần chi phí LLM theo phòng/ngày quy ra tiền (không đếm token trần); báo hết hạn
  mức thay vì im. `b41d1a5` `ae125fd`
- **[Chi phí]** Gom tin dồn dập thành một lượt; bundle reference vào `use_skill` (bớt một hop).
  `e859899` `893197e`

**Độ bền & an toàn**
- **[Độ bền]** Deadline 20s mỗi lượt, không để lượt treo giữ lock phòng. `24d85cd`
- **[Độ bền]** Trí nhớ dài hạn được ghi thật (trước đó chỉ test gọi); distill theo nhịp đổi người
  nói. `9b8726f` `10e6264` `3f5c973`
- **[Độ bền]** Echo block thinking qua vòng tool-use — chạy được model reasoning (DeepSeek) sau
  baseURL Anthropic. `f0e7e7a`
- **[Độ bền]** Sentry + vết chạy từng vòng loop (chỉ tên tool và ms, không nội dung). `b2cedc0`
  `7cd8a00`
- **[An toàn]** Chặn giả mạo prefix vai bằng thẻ hex ngẫu nhiên mỗi lượt; luật phạm vi dạng phép
  thử. `530c79d`
- **[An toàn]** Skill scope theo root agent (lọc cả catalog lẫn `use_skill`). `fd89576`

---

## Bài học lặp lại

Rút từ các vòng sửa trên — áp khi thêm luật mới:

1. **Luật chỉ nằm ở prompt sẽ tái phát.** Bắt được bằng chữ → thêm reply-check + test bằng câu lỗi
   thật (`src/agents/reply-checks.ts`).
2. **Skill là model tự chọn** — đúng lượt cần nhất (tin ngắn, task nhỏ) thì không được nạp. Luật
   phải áp mọi lượt → đặt sàn ở prompt, skill chỉ chi tiết.
3. **Tool description thắng skill** vì nằm trong context mọi lượt. Sửa hành vi thì quét cả mô tả
   tool, kết quả tool và nhánh lỗi, không chỉ skill.
4. **Đo trước khi tin**: ngưỡng Jev, TOON, cache hit, xưng hô theo tên đều chốt bằng số đo thật —
   nhiều phương án "nghe hợp lý" đo ra tệ hơn.
