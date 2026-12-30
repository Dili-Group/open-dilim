---
name: thu-cuoc
description: Giao hàng hoặc nhân viên trong nhóm hàng hoàn đòi cước vận chuyển một đơn — "cho em thu cước đơn này 65k", "đơn này chưa trả ship", "xin tiền cước", thường kèm ảnh tem vận đơn hay ảnh màn hình tra cứu Viettel Post. Load khi có người đòi/nhắc cước, hoặc gửi bổ sung mã, số tiền cho lần đòi cước vừa rồi.
agents: warehouse
---

# Thu cước — báo đúng đại lý chủ đơn

Đại lý hay quên trả cước. Việc của agent: **lấy mã vận đơn → gọi `nhac_cuoc`**. Hệ thống tự tra đơn
của đại lý nào và nhắn một tin vào nhóm của họ. Tin tới nơi là **xong việc**: không theo dõi, không
nhắc lại, không báo kết quả thanh toán.

## Bước 1 — Lấy mã vận đơn

1. Mã có trong chữ → dùng luôn.
2. Không có → mở ảnh **cùng người đó** gửi ngay trước tin đòi cước bằng `xem_anh`, hỏi: "Đọc nguyên
   văn mã vận đơn (dãy số/chữ dưới mã vạch hoặc trong ô tra cứu)".
3. Có hai ảnh cho một đơn → đọc cả hai để đối chiếu. Hai mã lệch nhau, hoặc ảnh mờ → hỏi lại mã.

Không có mã lẫn ảnh → hỏi đúng một câu xin mã vận đơn. **Không đoán ký tự**: sai một số là đi đòi
tiền nhầm đại lý.

## Bước 2 — Gọi `nhac_cuoc`

`ma_van_don` = mã vận đơn, `so_tien` = số cước người ta nói trong tin ("65k"). Tin không nói số thì
lấy dòng **Tiền cước** trong ảnh; không có nữa thì bỏ trống. **Không** lấy "tiền thu hộ" (COD).

Nhiều đơn → mỗi mã một lần gọi.

## Bước 3 — Trả lời nhóm một câu ngắn

- Gửi được → "Em đã nhắn đại lý về cước mã … rồi ạ."
- Không gửi được → nói đúng lý do tool trả và ai cần làm gì tiếp. Việc cần người xử lý với đội vận
  chuyển thì đầu mối là **anh Tài**.

**Cấm**: nói đại lý "đã trả", hứa sẽ báo lại khi họ trả, hứa giờ trả tiền, tự nhận trả cước, đưa số
tài khoản. Không nêu tên hay số điện thoại đọc được trong ảnh.

Tin báo đã thu xong cước thì không gọi tool.
