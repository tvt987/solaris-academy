# 04. Kỹ Năng Kỹ Thuật Đã Dùng / Engineering Skills Matrix — Solaris Academy v5.0

> Hồ sơ năng lực Solution Architect & Senior/Master Full-Stack Engineer được chứng minh trực tiếp bằng mã nguồn thực tế trong dự án Solaris Academy v5.0 — Trương Văn Tình (TVT Studio).
>
> Concrete Solution Architect & Senior/Master Engineering Competency Matrix directly mapped to verified production modules, mathematical engines, 3D WebGL2 shaders, security sandboxes, and CI/CD pipelines inside Solaris Academy v5.0.

---

## 1. Kiến Trúc Giải Pháp & Hệ Thống Phân Tán / Solution Architecture & Distributed Systems

### Tiếng Việt
- **Thiết kế Kiến Trúc Lai Offline-First + Server-Authoritative**: Xây dựng ứng dụng vận hành hoàn chỉnh không cần máy chủ trên GitHub Pages (`localStorage` + `IndexedDB` + động cơ TypeScript đầy đủ), đồng thời hỗ trợ kết nối tức thì với cụm Full-Stack Production (`Nginx` + `FastAPI` + `PostgreSQL 16` + `Redis 7`) qua Docker Compose.
- **Mô Hình Hóa Hàng Đợi & Định Cỡ Hệ Thống (Queueing Theory & FAANG Sizing)**: Tự cài đặt mô hình độ trễ M/M/c hockey-stick, xác suất sống sót nối tiếp/song song cho lỗi HTTP 503 (`src/engines/systemTopology3dEngine.ts`), và bộ ước lượng công suất 5 tầng đối chiếu chéo `.NET 10` / `Go` / `Node.js` (`src/engines/systemDesignEngine.ts` và `backend/solaris_api/capacity.py`).
- **Hợp Đồng Đa Runtime & Tài Liệu Kiến Trúc (ADR & OpenAPI 3.1)**: Viết và duy trì chuẩn tài liệu quyết định kiến trúc (`docs/ADR-001`, `docs/ADR-002`), đặc tả OpenAPI 3.1 (`docs/openapi.yaml`) và bộ vector kiểm chuẩn chung `tests/golden_vectors.json` khóa chặt sự nhất quán toán học giữa TypeScript và Python.

### English
- **Hybrid Offline-First & Server-Authoritative System Architecture**: Designed to run 100% client-side on static GitHub Pages (`localStorage` + `IndexedDB`) while seamlessly scaling to a containerized Nginx + FastAPI + PostgreSQL 16 + Redis 7 production stack.
- **Distributed Systems Modeling & Capacity Planning**: Implemented deterministic M/M/c tail-latency curves, serial/branch HTTP 503 drop-rate probability, cache-stampede amplification (`1.18x`), and a 5-tier FAANG capacity sizing engine comparing `.NET 10`, `Go`, and `Node.js` fleets.
- **Contract-First Engineering & ADRs**: Authored formal Architecture Decision Records (`ADR-001`, `ADR-002`), OpenAPI 3.1 contracts (`docs/openapi.yaml`), and cross-language golden vectors (`tests/golden_vectors.json`) preventing drift between browser and server engines.

---

## 2. Kỹ Thuật Trình Biên Dịch, Bảo Mật Ứng Dụng & Mật Mã / Language Engineering, AppSec & Cryptography

- **Xây dựng Trình Thông Dịch AST Zero-Eval Hai Ngôn Ngữ**:
  - Tự thiết kế Lexer, Recursive-Descent Parser và Bounded Tree-Walking Interpreter dài `1,418` dòng cho JavaScript tại `src/engines/jsInterpreter.ts` (hỗ trợ arrow functions, closures, destructuring, spread, `Map`/`Set`, vòng lặp có kiểm soát bước).
  - Tự thiết kế bộ phân tích tĩnh `_AstSecurityVisitor(ast.NodeVisitor)` và trình thông dịch cây `_SafeAstInterpreter` dài `1,227` dòng cho Python 3.12 tại `backend/solaris_api/grader.py` chặn triệt để 10+ kiểu vượt rào sandbox (`import os`, `subprocess`, `__subclasses__`, `__mro__`, `__builtins__`, `eval`/`exec`, bom bộ nhớ `[0] * 10**9`, bom lũy thừa `9 ** 9 ** 9`, vòng lặp vô hạn).
- **Bảo Mật Web OWASP & Strict CSP**:
  - Thiết lập Strict CSP (`script-src 'self'`, 0 `'unsafe-eval'`) đồng bộ giữa `index.html` và `nginx.conf` cùng `X-Frame-Options: DENY` và `nosniff`.
  - Xây dựng toàn bộ giao diện React (kể cả trình render Markdown trong `ProjectDocsDrawer.tsx`) theo chuẩn **Zero-XSS** (0 `dangerouslySetInnerHTML`, 0 `innerHTML`, lọc giao thức URL an toàn).
- **Mật Mã Ứng Dụng & Giao Thức Thanh Toán Chuẩn Quốc Tế**:
  - Ký và kiểm chứng chứng chỉ bằng **HMAC-SHA256** với so sánh hằng thời gian **`hmac.compare_digest()`** chống tấn công dò thời gian (`timing oracle`), kết hợp hàm băm FNV-1a/Murmur3 cho chế độ offline.
  - Tự cài đặt bộ sinh mã **EMVCo / NAPAS 247 VietQR** cấu trúc TLV và mã kiểm lỗi **`CRC-16/CCITT-FALSE`** (`0x1021`, `0xFFFF`) tương thích trực tiếp ứng dụng ngân hàng Việt Nam.

---

## 3. Đồ Họa 3D WebGL2, Toán Học & Hoạt Hình Nhân Vật / 3D Graphics, Math & Real-Time Animation

- **Pipeline Vật Liệu PBR Thủ Tục Thuần Toán Học**: Tự tổng hợp 19 bản đồ `DataTexture` PBR (Albedo, Sobel Normal, Roughness, Metalness, Emissive) bằng nhiễu Periodic FBM có hạt giống, kết hợp chuẩn hóa World-Space Box-UV (`normalizeBoxUv`) và bộ nướng ánh sáng môi trường `PMREMGenerator` hai chế độ.
- **Lập Trình 5 Custom GLSL Shaders**: Thành thạo toán học vector không gian 3D, ánh sáng Fresnel, nhiễu sóng dọc UV, màu thực thể GPU (`USE_INSTANCING_COLOR`), sóng xung kích hình cầu trên lưới lục giác (`AstFirewallShieldGLSL`) và mặt phẳng cắt mặt cắt kiến trúc (`SectionCutawayGLSL` với `gl_FrontFacing` + `discard`).
- **Điêu Khắc & Đạo Diễn Nhân Vật 3D (Articulated Rigging & Choreography FSM)**: Xây dựng khung xương khớp nối cho Giáo sư và 4 Sinh viên Khán đài (`livingAtriumActors.ts`) điều phối bởi máy trạng thái 4 pha (`campusActivityDirector.ts`), đường cong `CatmullRomCurve3`, nội suy tắt dần độc lập tần số quét (`1 - Math.exp(-rate * dt)`) và kiểm định đường nhìn 5 tia (`evaluateHeroLineOfSight`).

---

## 4. Kỹ Thuật Tối Ưu Hiệu Năng / Performance Engineering

- **Tối Ưu Hóa WebGL2 Đa Cấp Phần Cứng (60 FPS & SwiftShader Anti-Lag)**:
  - Triển khai `WebGL2` `fenceSync` chống nghẽn hàng đợi GPU, phát hiện rasterizer phần mềm trước khi tạo context, điều chỉnh DPR động theo thời gian khung hình, `0 PointLights`, `InstancedMesh` gộp draw call, nướng bóng theo yêu cầu (`shadowMap.autoUpdate = false`) và cấp phát sẵn toàn bộ bộ nhớ tạm (`0` GC churn trong rAF).
  - Quản trị vòng đời tài nguyên hoàn hảo: `visibilitychange`, `IntersectionObserver`, `ResizeObserver`, `prefers-reduced-motion`, giải phóng toàn bộ geometry/material/texture/sync khi `dispose()`, và giao thức sự kiện `tvt:pause-bg-webgl` đưa GPU nền về `0%` khi người dùng đọc tài liệu.
- **Tối Ưu Hóa React 19 & Bundling Hiện Đại**:
  - Phân tách chunk tinh gọn bằng Rollup `manualChunks` + lọc `modulePreload` để giữ T=0 tối thiểu.
  - Kết hợp `React.lazy`, `Suspense`, `startTransition`, `useDeferredValue`, `memo`, paint containment CSS (`content-visibility: auto`) và bộ đo FPS ngoài React (`ClientPerfTelemetryGuard` cập nhật DOM trực tiếp không gây re-render).

---

## 5. Kiểm Thử Tự Động, Đảm Bảo Chất Lượng & DevOps / Testing Rigor, QA & CI/CD

- **Kiểm Thử Đơn Vị & Đối Chiếu Hợp Đồng (`Vitest` + `Pytest`)**:
  - **127+ bài test Vitest** bao phủ vật lý 3D 5 tầng, thuật toán Binary Search/QuickSort/Dijkstra, định cỡ FAANG, máy trạng thái 4 pha giảng đường, trình thông dịch AST, SM-2, VietQR CRC-16, runtime rAF, tài liệu dự án và bộ `golden_vectors.json`.
  - **41 bài test Pytest + HTTPX** xác minh toàn bộ endpoint FastAPI, chặn 10 payload tấn công AST với mã HTTP 400, kiểm tra giới hạn bước chống vòng lặp vô hạn và phát hiện giả mạo 1 ký tự trên chữ ký HMAC-SHA256.
- **Kiểm Định Giao Diện & Đồ Họa Đầu-Cuối (Playwright Headless QA)**: Tự động kiểm tra trên trình duyệt Chromium với SwiftShader ở hai độ phân giải chuẩn (`1440x900` Desktop & `390x844` Mobile), cam kết `0` lỗi console/pageerror và `0px` tràn ngang (`horizontal overflow`).
- **Đóng Gói Container & CI/CD Tự Động**: Viết `Dockerfile` đa tầng, `docker-compose.yml` có healthcheck phụ thuộc chặt giữa Web/API/Postgres/Redis, cấu hình `nginx.conf` chuẩn production, và pipeline GitHub Actions (`.github/workflows/ci-and-deploy.yml`) bắt buộc vượt qua cả 2 cổng kiểm thử Node 22 + Python 3.12 trước khi phát hành tự động lên GitHub Pages.

---

## 6. Ma Trận Tổng Hợp Năng Lực / Master Skills-to-Code Evidence Matrix

| Miền Năng Lực / Domain | Kỹ Năng Cụ Thể / Demonstrated Skills | Bằng Chứng Mã Nguồn / Verified Code Evidence |
| :--- | :--- | :--- |
| **Architecture & Distributed Systems** | M/M/c Latency Physics, 5-Tier FAANG Sizing, Chaos Engineering, Offline-First + FastAPI Hybrid, ADR & OpenAPI 3.1 | `src/engines/systemTopology3dEngine.ts`, `src/engines/systemDesignEngine.ts`, `backend/solaris_api/capacity.py`, `docs/ADR-001..002`, `docs/openapi.yaml` |
| **Language Engineering & AppSec** | Custom JS Lexer/Parser/AST Interpreter, Python `ast.NodeVisitor` Gate, Bounded Execution, OWASP Strict CSP, Zero-XSS Markdown Renderer | `src/engines/jsInterpreter.ts`, `src/engines/astPolicyEngine.ts`, `backend/solaris_api/grader.py`, `src/components/ProjectDocsDrawer.tsx`, `nginx.conf` |
| **Cryptography & Protocols** | HMAC-SHA256 Signing, `hmac.compare_digest` Timing Defense, FNV-1a/Murmur3 Checksum, EMVCo TLV + CRC-16/CCITT-FALSE VietQR | `backend/solaris_api/grader.py`, `src/engines/certificate.ts`, `src/engines/vietqr.ts` |
| **3D Graphics & Procedural Math** | Three.js WebGL2, 19 Procedural FBM/Sobel PBR Textures, 5 Custom GLSL Shaders, Dual PMREM IBL, Articulated Character Rigging, 4-Phase FSM | `src/graphics/oxfordAtriumPbrAndShaders.ts`, `src/graphics/oxfordAtriumStageRuntime.ts`, `src/graphics/livingAtriumActors.ts`, `src/engines/campusActivityDirector.ts` |
| **Performance Engineering** | `0 PointLights`, `InstancedMesh`, WebGL2 `fenceSync`, SwiftShader Adaptive DPR, `ClientPerfTelemetryGuard`, `tvt:pause-bg-webgl`, Rollup Code-Splitting | `src/graphics/oxfordAtriumStageRuntime.ts`, `src/graphics/clientPerfTelemetryGuard.ts`, `vite.config.ts`, `src/App.tsx` |
| **Frontend Engineering (React 19)** | TypeScript 5.8 Strict, Tailwind CSS 4, `React.lazy`, `startTransition`, `useDeferredValue`, Dual `localStorage` + `IndexedDB`, Bilingual i18n, A4 Vector SVG Print | `src/App.tsx`, `src/components/Header.tsx`, `src/components/WorkbenchDeep.tsx`, `src/engines/storage.ts`, `src/index.css` |
| **Testing, QA & DevOps** | Vitest (127+ tests), Pytest/HTTPX (41 tests), Golden-Vector Cross-Runtime Parity, Playwright Visual QA, Docker Compose, Nginx, GitHub Actions | `tests/golden_vectors.json`, `src/**/*.test.ts`, `backend/tests/test_solaris_api.py`, `docker-compose.yml`, `.github/workflows/ci-and-deploy.yml` |
