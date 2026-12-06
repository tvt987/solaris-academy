# 01. Tổng Quan Dự Án / Project Overview — Solaris Academy v5.0

> **Solaris Academy v5.0** — Nền tảng EdTech Kỹ Thuật Phân Tán, Sa Bàn Giảng Đường 3D Oxford, Trình Chấm Code AST Zero-Eval & Phòng Lab Định Cỡ Hệ Thống FAANG.
>
> **Solaris Academy v5.0** — Full-Stack Distributed Engineering LMS combining an Interactive WebGL2 Oxford Cloud Atrium, Living 3D Campus Choreography, Dual-Runtime Zero-Eval AST Auto-Grader, FAANG Capacity Sizing Lab, SuperMemo-2 Retention Deck, and HMAC-SHA256 Verifiable A4 Certificates.

---

## 1. Bài Toán Thực Tế / Real-World Domain Problem

### Tiếng Việt
Đào tạo kỹ sư phần mềm cấp Senior và Solution Architect trên các nền tảng LMS truyền thống thường vấp phải bốn điểm nghẽn nghiêm trọng:

1. **Học lý thuyết kiến trúc một chiều, thiếu phản hồi trực quan khi hệ thống quá tải**: Học viên đọc tài liệu về Redis Cache Stampede, DB Failover hay HTTP 503 load shedding nhưng không quan sát được hiệu ứng dây chuyền giữa các tầng Edge CDN, API Gateway, App Cluster, Redis và PostgreSQL Sharded DB khi lưu lượng tăng vọt từ 5.000 lên 100.000 RPS.
2. **Rủi ro bảo mật nghiêm trọng ở trình chấm code tự động**: Dùng `eval()` / `new Function()` trên trình duyệt phá vỡ chuẩn Strict Content-Security-Policy (`script-src 'self'`) và mở cửa cho tấn công đánh cắp DOM/prototype pollution (`__proto__`); trong khi dùng `exec()` trên Python dễ bị vượt rào qua chuỗi `().__class__.__base__.__subclasses__()`, còn khởi tạo Docker/MicroVM cho mỗi bài nộp lại gây độ trễ khởi động lạnh 300ms–1.500ms và tốn chi phí hạ tầng.
3. **Đường cong quên lãng sau khi hoàn thành bài giảng**: Kỹ sư hiếm khi nhớ chính xác công thức khóa lạc quan RowVersion, tính chọn lọc chỉ mục B-Tree hay Reciprocal Rank Fusion (RRF) nếu không được ôn luyện lặp lại ngắt quãng có cơ sở toán học.
4. **Chứng chỉ hoàn thành dễ làm giả**: Các file PDF tĩnh truyền thống không chứa chữ ký mật mã hay mã QR xác thực chống giả mạo cho nhà tuyển dụng kiểm tra tức thì.

### English
Traditional video-first LMS platforms fail senior engineering and distributed-systems education in four critical ways:

1. **Passive architecture instruction with zero live failure intuition**: Learners read slides about Redis cache stampedes, primary database failovers, and M/M/c tail-latency hockey sticks without seeing real-time propagation across Edge CDN, API Gateway, stateless compute blades, Redis clusters, and sharded PostgreSQL vaults under 1K–100K RPS traffic surges.
2. **Insecure or costly code grading sandboxes**: Browser `eval()` / `new Function()` violates Strict CSP (`script-src 'self'`) and risks DOM/prototype escapes; naive Python `exec()` is routinely bypassed via `().__class__.__base__.__subclasses__()`; ephemeral MicroVMs per algorithmic submission incur 300ms–1,500ms cold starts and high cloud compute bills.
3. **Rapid post-course forgetting**: Complex production patterns decay quickly without mathematically scheduled spaced repetition.
4. **Forgeable static certificates**: Plain PDFs lack cryptographic signatures and instant QR verification registries.

---

## 2. Mục Tiêu Hệ Thống / System Goals

- **Trực quan hóa hệ thống phân tán thời gian thực (Interactive 3D Cloud Atrium)**: Xây dựng sa bàn 3D WebGL2 phong cách Thư viện Oxford (gỗ Mahogany, đồng thau Satin Antique Brass, đá phiến Indigo-Slate) kết nối trực tiếp với động cơ vật lý hàng đợi M/M/c (`src/engines/systemTopology3dEngine.ts`) và lá chắn bảo mật AST 3D (`AstFirewallShieldGLSL`).
- **Giảng đường sống 3D có đạo diễn kịch bản (Living Oxford Atrium Campus)**: Biến khung cảnh 3D thành không gian học thuật sống động với Giáo sư 3D, 4 sinh viên khán đài, mô hình Hologram DNA/Quỹ đạo và Drone thư viện tự hành chuyển pha mượt mà qua 4 hoạt động lớp học (`src/engines/campusActivityDirector.ts`).
- **Chấm code AST Zero-Eval đồng nhất hai runtime (Dual-Runtime Zero-Eval AST Grader)**: Loại bỏ hoàn toàn `eval`, `exec`, `new Function` trên cả Frontend JavaScript (`src/engines/jsInterpreter.ts`) lẫn Backend Python 3.12 FastAPI (`backend/solaris_api/grader.py`), bảo vệ bằng ngân sách bước thực thi (`10,000` steps), độ sâu đệ quy (`64`) và giới hạn kích thước tập hợp (`10,000`).
- **Định cỡ năng lực hệ thống chuẩn FAANG (Back-of-the-Envelope Capacity Lab)**: Đồng nhất 100% công thức toán học giữa TypeScript (`src/engines/systemDesignEngine.ts`) và Python (`backend/solaris_api/capacity.py`) trên 3 bản thiết kế thực chiến.
- **Ghi nhớ bền vững & Chứng chỉ chống giả mạo**: Đồng bộ thuật toán SuperMemo-2 (`SM-2`) giữa `localStorage` + `IndexedDB` + FastAPI, đi kèm xưởng xuất chứng chỉ vector A4 (`1123x794` SVG/PDF) gắn mã QR xác thực và ký số HMAC-SHA256 so sánh hằng thời gian (`hmac.compare_digest`).
- **Hiệu năng 60 FPS ổn định trên cả GPU rời lẫn SwiftShader phần mềm**: Tối ưu hóa chặt chẽ với 0 `PointLight`, `InstancedMesh`, `fenceSync`, tự động hạ DPR và cơ chế tạm dừng WebGL nền (`tvt:pause-bg-webgl`) về 0% GPU khi người dùng mở tài liệu hoặc hộp thoại.

---

## 3. Tính Năng Chủ Lực / Flagship Capabilities

| Phân Khu / Module | Khả Năng Cốt Lõi (VI) | Flagship Capability (EN) | Tệp Nguồn Chính / Primary Files |
| :--- | :--- | :--- | :--- |
| **Oxford 3D Cloud Atrium** | Sa bàn 4 trạm vật lý (5 tầng logic), mô phỏng 1K–100K RPS, Sập Cache, Lỗi DB, Tự Co Giãn, Mặt Cắt Vault & Khiên AST 3D | WebGL2 4-station architectural plinth (5 logical tiers), 1K–100K RPS physics, Cache Stampede, DB Failover, Auto-Scale, Vault Cutaway & AST Shield Dome | `src/components/SystemTopology3DStage.tsx`, `src/graphics/oxfordAtriumStageRuntime.ts`, `src/engines/systemTopology3dEngine.ts` |
| **Living Oxford Campus** | Giáo sư 3D, 4 sinh viên khán đài, Hologram DNA quỹ đạo & Drone thư viện chạy 4 pha lớp học tự động hoặc thủ công | Articulated 3D Professor, 4 Amphitheater Scholars, Orbital DNA Hologram & Autonomous Drone across 4 choreographed phases | `src/graphics/livingAtriumActors.ts`, `src/engines/campusActivityDirector.ts` |
| **6 Lộ Trình Kỹ Sư (54 Bài)** | `DN10` (.NET 10), `RC19` (React 19), `RAG2` (Applied RAG), `SD10` (System Design 10K RPS), `TS58` (TypeScript), `SQL9` (SQL Tuning) | Six production tracks (54 lessons total) with XP progression, daily streaks, UTF-8 BOM Markdown syllabus & `.ics` schedule exports | `src/data/courses.ts`, `src/components/CatalogSection.tsx`, `src/engines/progression.ts` |
| **Định Cỡ FAANG** | 3 bản thiết kế (Short-URL, Flash-Sale Voucher, Real-Time Chat), so sánh pod `.NET 10` / `Go` / `Node.js`, sơ đồ nghẽn SVG 5 tầng | 3 FAANG blueprints, live DAU/R:W/Peak/Cache/Payload sliders, multi-runtime pod sizing, 5-tier SVG bottleneck inspector & 1-click Auto-Scale | `src/engines/systemDesignEngine.ts`, `src/components/SystemDesignCapacityLab.tsx`, `backend/solaris_api/capacity.py` |
| **Mô Phỏng Thuật Toán** | Chạy từng bước Binary Search, QuickSort (Lomuto với cung hoán đổi SVG) và Dijkstra đồ thị 7 đỉnh (`A`–`G`) kèm Min-Heap | Step-by-step Binary Search, QuickSort (Lomuto with animated SVG swap arcs), and 7-node weighted Dijkstra with live Min-Heap Priority Queue | `src/engines/algoVisualizerEngine.ts`, `src/components/AlgorithmVisualizerLab.tsx` |
| **Chấm Code AST Zero-Eval & Quiz** | 6 bài lab code thực chiến chạy trên trình thông dịch AST không dùng `eval` + 10 câu thi trắc nghiệm kiến trúc tính giờ | 6 production coding labs graded by bounded zero-eval AST interpreter + 10 timed architecture quiz questions | `src/engines/jsInterpreter.ts`, `src/engines/grader.ts`, `src/engines/astPolicyEngine.ts`, `backend/solaris_api/grader.py` |
| **Thẻ Nhớ SM-2** | 18 thẻ ghi nhớ lật 3D (3 thẻ/lộ trình), công thức Ease Factor (`EF >= 1.30`), lưu song song `localStorage` & `IndexedDB` | 18 3D-flip flashcards (3 per track), canonical SuperMemo-2 scheduling (`EF >= 1.30`), dual `localStorage` + `IndexedDB` persistence | `src/engines/sm2.ts`, `src/components/FlashcardTrainer.tsx`, `src/engines/storage.ts` |
| **Chứng Chỉ A4 HMAC & VietQR** | Chứng chỉ vector A4 ngang (`1123x794`) gắn mã QR xác thực + cổng thanh toán gộp gói, mã `SOLARIS20` và mã Techcombank EMVCo VietQR CRC-16 | Archival 1123x794 vector SVG/PDF certificates with scannable QR + HMAC-SHA256 verification + bundle/voucher checkout & EMVCo CRC-16 VietQR | `src/engines/certificate.ts`, `src/engines/pricing.ts`, `src/engines/vietqr.ts` |

---

## 4. Các Nhân Vật Thế Giới Sống 3D / Living World 3D Actors

Toàn bộ diễn viên trong giảng đường Oxford được điêu khắc bằng hình học khớp nối đa tầng (articulated multi-pivot hierarchy) tại `src/graphics/livingAtriumActors.ts` và điều phối hoàn toàn xác định qua `src/engines/campusActivityDirector.ts`:

- **Giáo sư / Cố vấn AI Oxford (3D Professor)**: Đứng trên bục gỗ Mahogany & đồng thau (`PROFESSOR_POS`), mặc áo vest vải tweed xanh hải quân, cà vạt đỏ burgundy, đeo kính gọng mảnh, sở hữu các khớp cổ, thân, vai, khuỷu tay cho chuyển động hít thở, chỉ tay về phía Hologram, quay đầu về phía sinh viên đặt câu hỏi và vỗ tay trong lễ vinh danh.
- **Bục Giảng Quỹ Đạo & Hologram DNA 3D (Orbital Lectern & Hologram)**: Gồm màn hình điều khiển phát sáng, chùm chiếu hình nón bán trong suốt, chuỗi xoắn kép DNA 10 cặp bazơ, 3 vòng quỹ đạo nghiêng đồng tâm và 4 khối đa diện tri thức (Knowledge Orbs) tự động mở rộng (`1.46x`) và tăng tốc quay (`2.6x`) ở pha Thí Nghiệm.
- **4 Sinh Viên Khán Đài Hình Cung (4 Articulated Amphitheater Scholars)**: Bố trí đối xứng 2 cánh trái/phải trên các bệ gỗ Mahogany & ghế nhung đỏ burgundy, trang bị laptop phát sáng và sổ bìa da. Sinh viên 1 (cánh trái trong cùng, `qaStudentIndex = 1`) đóng vai trò **Live Q&A Lead**, giơ thẳng cánh tay phải hướng về phía camera trong pha Hỏi Đáp, kích hoạt tia vòng cung phản hồi xanh lục-lam kèm 7 hạt telemetry chuyển động dọc đường cong Catmull-Rom về phía bục giảng.
- **Drone Thư Viện Tự Hành (Autonomous Campus Library Drone)**: Thiết bị bay 4 cánh quạt viền đồng thau và mắt chiếu cyan tuần tra ở không phận thoáng phía trên khán đài (`y ~ 4.72`), tự động xoay hướng ống kính theo tiêu điểm từng pha (`hologram`, `qa_student`, hoặc `podium`).
- **Vòng Nguyệt Quế Vinh Danh (Honors Golden Laurel Crown)**: Gồm 18 lá nguyệt quế vàng điêu khắc và màn hào quang bao quanh bục giảng khi kích hoạt pha Vinh Danh Học Bổng (`honors_award`).

---

## 5. Giá Trị Kinh Doanh & Hiệu Quả Kỹ Thuật / Business & Engineering ROI

| Hạng Mục / Metric | Hiệu Quả Thực Tế / Verified Impact |
| :--- | :--- |
| **Chi Phí Hạ Tầng Chấm Code / Grading Compute Cost** | **0 USD chi phí MicroVM/Docker khởi tạo nóng** cho bài tập thuật toán nhờ trình thông dịch AST Zero-Eval chạy trong `< 5ms` ngay trên trình duyệt và worker FastAPI. |
| **Khả Năng Triển Khai Linh Hoạt / Deployment Flexibility** | Vận hành **Offline-First 100%** dưới dạng static bundle trên GitHub Pages, đồng thời nâng cấp tức thì lên cụm Full-Stack Production bằng `docker compose up --build` (Nginx + FastAPI + PostgreSQL 16 + Redis 7). |
| **Độ Tin Cậy Toán Học Đa Runtime / Cross-Runtime Parity** | Toàn bộ quy tắc AST, ngân sách tài nguyên, công thức SM-2 và định cỡ năng lực FAANG được khóa chéo bằng bộ vector chuẩn `tests/golden_vectors.json` cùng **127+ Vitest tests** và **41 Pytest tests**. |
| **Tối Ưu Tốc Độ Tải Trang / Initial Bundle Efficiency** | Kiến trúc tách chunk (`react`, `three`, `graphics-aaa`, `workbench-deep`, `ProjectDocsDrawer`) kết hợp `modulePreload` lọc bỏ chunk phụ và prefetch nhàn rỗi qua `startTransition`, giữ màn hình đầu tiên phản hồi mượt mà ngay cả trên thiết bị cấu hình thấp. |
| **Tiêu Chuẩn Bảo Mật Doanh Nghiệp / Enterprise Security Posture** | **0 `eval()`**, **0 `exec()`**, **0 `new Function()`**, **0 `dangerouslySetInnerHTML`**, Strict CSP (`script-src 'self'`), `X-Frame-Options: DENY`, và xác thực chứng chỉ HMAC-SHA256 hằng thời gian. |
