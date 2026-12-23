# Kỷ niệm ở Nhà thờ Đức Bà

Món quà 3D cho ba má, theo nguyên lý trứng Phục Sinh kiểu Fabergé: vỏ trứng luôn nguyên vẹn, điều bất ngờ nằm bên trong. Trứng mở, nhà thờ vàng lên đèn, ta thu nhỏ bước vào, nắp khép lại; cả buổi tối 23.12.2026 diễn ra trong lòng trứng. Cuối cùng mọi tấm ảnh bay ra, thu về, và trứng đóng lại.

## Mở xem

Bấm đúp `Mo-ky-uc.cmd` (cần Node.js), hoặc:

```powershell
npm install
npm run dev
```

Trang mở ở http://127.0.0.1:5231/

## Sửa nội dung

- **Tiêu đề:** `title` trong `src/story.ts`. Đây là dòng chữ duy nhất trên trang.
- **Ảnh ở mỗi điểm dừng:** `stations` trong `src/story.ts`; ảnh tự xếp vừa khung. Thêm hoặc bớt điểm dừng thì sửa cả `walk` trong `src/timeline.ts`.
- **Ảnh:** ảnh gốc ở thư mục cha, chỉ được đọc chứ không bị sửa. Chạy `python tools/prepare_photos.py` (cần `pip install numpy pillow opencv-python-headless`) để xuất lại toàn bộ. Mức chỉnh lóa, cam, nhiễu, sáng mặt của từng ảnh nằm ở `RECIPES` và `PEOPLE` trong `tools/enhance_photos.py`; ảnh bỏ qua nằm ở `SKIPPED`.

## Cấu trúc `src`

| Tệp | Việc |
| --- | --- |
| `timeline.ts` | Các điểm dừng, đường camera, thời điểm của mọi hiệu ứng |
| `egg.ts`, `hinge.ts` | Trứng, vật liệu đá quý, bản lề |
| `vault.ts` | Lòng trứng dát vàng, cửa kính hoa hồng |
| `cathedral.ts`, `lights.ts` | Nhà thờ LED, shader của từng bóng đèn |
| `city.ts`, `atmosphere.ts` | Bưu điện, xe cộ, mặt đường ướt, bầu trời |
| `photos.ts`, `swarm.ts` | Ảnh trong cảnh, 33 ảnh treo trên vách và bay ra khỏi trứng |
| `post.ts` | Hậu kỳ: bản đầy đủ cho máy tính, bản nhẹ cho điện thoại |
| `music.ts` | Bản "Silent Night" (Gruber, 1818, phạm vi công cộng) tổng hợp trực tiếp |
| `navigation.ts`, `lightbox.ts` | Tiêu đề, thanh chuyển cảnh, xem ảnh lớn |

## Kiểm tra

Khi trang đang chạy: `npm test` (cần Chrome). `node tools/wheel.mjs` đo độ mượt khi lăn chuột (thêm `http://127.0.0.1:5231/ low` để đo trên card tích hợp). `npm run build` kiểm tra kiểu rồi đóng gói vào `dist`.

## Điện thoại yếu

Máy cảm ứng dùng đường vẽ nhẹ: mô hình `Jade23-phone.glb` (94 nghìn tam giác thay vì 293 nghìn), vách trứng và mặt đường nướng sẵn thành ảnh, ảnh gia đình bản `-xs` vẽ riêng ở độ nét cao, video chỉ tải khi sắp tới. Có 4 mức chi tiết, tự đo lúc mở trang. `node tools/phone.mjs` giả lập máy Android yếu; thêm `http://127.0.0.1:5231/ cpu` để thử khi không có card đồ họa.
