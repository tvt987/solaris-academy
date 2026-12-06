# 03. Công Nghệ Bên Trong / Tech Stack & Architecture — Solaris Academy v5.0

> Phân tích chi tiết ngăn xếp công nghệ, kiến trúc phân rã mô-đun, hệ thống đồ họa WebGL2 + 5 Custom GLSL Shaders, chiến lược 60 FPS chống lag trên SwiftShader (0 PointLights), động cơ AST Zero-Eval song song TypeScript/Python và phòng thủ OWASP Strict CSP.
>
> Deep technical reference detailing exact package versions, full-stack modular boundaries, WebGL2 procedural PBR & 5 custom GLSL shaders, 60 FPS SwiftShader anti-lag architecture (0 PointLights), dual-runtime Zero-Eval AST & capacity parity engines, and OWASP Strict CSP hardening.

---

## 1. Ngăn Xếp Công Nghệ Chính Xác / Exact Tech Stack Versions

### Frontend (`package.json`)
| Thành Phần / Package | Phiên Bản / Version | Vai Trò Kỹ Thuật / Engineering Role |
| :--- | :--- | :--- |
| `react` / `react-dom` | `^19.1.0` | UI runtime với `React.lazy`, `Suspense`, `startTransition`, `useDeferredValue`, `memo` |
| `typescript` | `~5.8.3` | Strict mode (`strict`, `noUnusedLocals`, `noUnusedParameters`, `noUncheckedIndexedAccess`) |
| `vite` / `@vitejs/plugin-react` | `^6.3.5` / `^4.4.1` | Bundler ESM, Rollup `manualChunks`, lọc `modulePreload` và nhập tài liệu `?raw` |
| `tailwindcss` / `@tailwindcss/vite` | `^4.1.4` | Utility CSS v4 + `@custom-variant dark`, CSS custom properties cho Parchment & Indigo Dark |
| `three` / `@types/three` | `^0.187.0` | Engine đồ họa WebGL2 trực tiếp (0 wrapper trung gian), `InstancedMesh`, `PMREMGenerator`, GLSL |
| `qrcode` / `@types/qrcode` | `^1.5.4` / `^1.5.5` | Sinh ma trận QR vector SVG thuần (Error Correction `M`) cho Chứng chỉ A4 & EMVCo VietQR |
| `vitest` | `^3.1.3` (CLI `3.2.7`) | Bộ chạy kiểm thử đơn vị siêu tốc trên môi trường Node cho toàn bộ động cơ toán học & bảo mật |

### Backend & Production Infrastructure (`backend/requirements.txt`, `docker-compose.yml`, `nginx.conf`)
| Thành Phần / Service | Phiên Bản / Version | Vai Trò Kỹ Thuật / Engineering Role |
| :--- | :--- | :--- |
| Python + `fastapi` | `3.12` / `0.115.6` | REST API xác thực AST Python, Định cỡ FAANG, SM-2 & Chứng chỉ HMAC-SHA256 |
| `uvicorn[standard]` | `0.34.0` | ASGI production server hiệu năng cao phục vụ cổng `8000` |
| `pydantic` | `2.10.4` | Xác thực schema v2 chặt chẽ (ràng buộc biên DAU, max_steps, pattern regex, độ dài hex 64 ký tự) |
| `pytest` / `httpx` | `8.3.4` / `0.28.1` | 41 bài kiểm thử tích hợp API, payload độc hại AST và đối chiếu toán học TypeScript |
| `postgres` / `redis` | `16-alpine` / `7-alpine` | Tầng lưu trữ production với healthcheck `pg_isready` và Redis AOF persistence (`--appendonly yes`) |
| `nginx` | `1.27-alpine` | Reverse proxy `/api/*` và `/health`, nén gzip, cache bất biến 1 năm `/assets/` và bơm OWASP CSP headers |

---

## 2. Kiến Trúc Mô-Đun Toàn Hệ Thống / Full-Stack Modular Architecture

```text
+-----------------------------------------------------------------------------------+
| CLIENT SPA · React 19 + TypeScript 5.8 + Tailwind CSS 4 + Three.js 0.187 (Vite 6) |
|                                                                                   |
|  [Header.tsx]  ---> Sticky 48px Masthead + 7 Tabs + Locale/Currency/Theme/Docs    |
|  [HeroSection] ---> [SystemTopology3DStage.tsx] (Persistent WebGL2 Canvas)        |
|                        |-- src/graphics/oxfordAtriumStageRuntime.ts               |
|                        |-- src/graphics/oxfordAtriumPbrAndShaders.ts (5 GLSL)     |
|                        |-- src/graphics/livingAtriumActors.ts (Prof + 4 Scholars) |
|                        |-- src/graphics/clientPerfTelemetryGuard.ts (Rule 14)     |
|                        |-- src/engines/systemTopology3dEngine.ts (M/M/c Physics)  |
|                        |-- src/engines/campusActivityDirector.ts (4-Phase FSM)    |
|                        |-- src/engines/astPolicyEngine.ts (Shield Probes)         |
|                                                                                   |
|  [Lazy: WorkbenchDeep.tsx] (Single consolidated below-the-fold chunk)             |
|    |-- CatalogSection · AlgorithmVisualizerLab · SystemDesignCapacityLab          |
|    |-- CodeSandboxLab (jsInterpreter.ts + grader.ts) · FlashcardTrainer (sm2.ts)  |
|    |-- CertificateModal (certificate.ts) · CheckoutModal (pricing.ts + vietqr.ts) |
|                                                                                   |
|  [Lazy: ProjectDocsDrawer.tsx] (Pure-JSX Markdown Reader + tvt:pause-bg-webgl)    |
|  [Local Persistence] ---> localStorage + IndexedDB (solaris_academy_db)           |
+-----------------------------------------+-----------------------------------------+
                                          | HTTPS / Strict CSP
                                          v
+-----------------------------------------------------------------------------------+
| EDGE PROXY · nginx:1.27-alpine (nginx.conf · Port 80/8080)                        |
|   Strict CSP · X-Frame-Options: DENY · X-Content-Type-Options: nosniff · Gzip     |
+-----------------------------------------+-----------------------------------------+
                                          | /api/* & /health
                                          v
+-----------------------------------------------------------------------------------+
| API TIER · Python 3.12 FastAPI (backend/solaris_api/main.py · Port 8000)          |
|   POST /api/v1/system-design/capacity  --> capacity.py (100% parity w/ TS)        |
|   POST /api/v1/sandbox/grade           --> grader.py (_AstSecurityVisitor+Walker) |
|   POST /api/v1/srs/review              --> grader.py (schedule_sm2_review)        |
|   POST /api/v1/certificates/issue      --> grader.py (HMAC-SHA256 signer)         |
|   POST /api/v1/certificates/verify     --> grader.py (hmac.compare_digest)        |
|   GET  /health                         --> Readiness & engine telemetry           |
+------------------------------------+-------------------------+--------------------+
                                     |                         |
                                     v                         v
                       [PostgreSQL 16-alpine]           [Redis 7-alpine AOF]
```

### Chiến Lược Chia Chunk & Tối Ưu Tải Khởi Đầu (Rule 5 TCP-Burst Cure)
Trong `vite.config.ts`, cấu hình Rollup `manualChunks` tách rõ luồng khởi động quan trọng khỏi khối công cụ sâu:
- `react`: `react`, `react-dom`, `scheduler`.
- `three`: lõi `three`.
- `graphics-aaa`: `src/graphics/*`, `SystemTopology3DStage`, `systemTopology3dEngine`, `astPolicyEngine`, `progression`, `sm2`.
- `workbench-deep`: gom duy nhất 1 chunk hợp nhất cho toàn bộ 7 phân khu bên dưới (Catalog, Algorithms, System Sizing, Sandbox, Flashcards, Certificate, Checkout, `qrcode`, `src/data/*`).
- `ProjectDocsDrawer` (tự động tách chunk riêng qua `React.lazy`): chỉ tải khi người dùng nhấn nút `Docs & Tech` (0 byte ảnh hưởng T=0).
- `modulePreload.resolveDependencies` lọc bỏ `workbench-deep` khỏi preload tại T=0, sau đó `App.tsx` nạp nền sau `120ms` thông qua `startTransition` giúp chuyển tab tức thì `0ms` mà không nghẽn luồng chính.

---

## 3. Đồ Họa WebGL2, PBR Thủ Tục & 5 Custom GLSL Shaders

### 3.1 Năm Bộ Vật Liệu PBR Thủ Tục (19 DataTextures + 1 PMREM = 20 PBR Maps)
Thay vì tải hàng chục megabyte ảnh tĩnh bên ngoài (vi phạm CSP hoặc gây giật mạng), `src/graphics/oxfordAtriumPbrAndShaders.ts` tổng hợp xác định **19 `THREE.DataTexture` (128x128)** hoàn toàn bằng toán học nhiễu FBM tuần hoàn có hạt giống (seeded periodic FBM) và bộ lọc đạo hàm Sobel (`normalStrength <= 0.62`, `normalScale <= 0.22`) kết hợp hàm chuẩn hóa UV không gian thế giới `normalizeBoxUv`:

1. **`oxford-mahogany` (3 maps)**: Albedo vân gỗ nhà thờ có đường ghép ván, Normal Map Sobel và Roughness Map.
2. **`satin-antique-brass` (4 maps)**: Kim loại đồng thau chải xước có lớp patina tự nhiên (`metalness ~ 0.90`).
3. **`scholarly-indigo-slate` (4 maps)**: Đá phiến xanh chàm có rãnh kiến trúc cho bệ trạm & thân drone.
4. **`optical-bus-deck` (5 maps)**: Bo mạch dẫn quang viền đồng thau tích hợp `emissiveMap` phát sáng mạch ngọc lục bảo.
5. **`bodleian-parchment-inlay` (3 maps)**: Mặt giấy da chia ô tọa độ kiến trúc cho bàn sa bàn.

### 3.2 Năm Custom GLSL Shaders (`activeCustomShaders === 5`)
1. **`OxfordClerestoryVaultGLSL`**: Vòm không gian thư viện Oxford với cung nhọn Gothic, ô cửa kính màu clerestory và vầng nắng hướng tâm chuyển mượt giữa Indigo đêm và nắng trưa Bodleian (`uDaylightMix`).
2. **`TrafficPacketFlowGLSL`**: Sóng ánh sáng gói tin chảy theo đường cong `CatmullRomCurve3` dọc tuyến cáp đồng thau có viền Fresnel và chuyển dần sang đỏ khi áp lực hàng đợi (`uQueuePressure`) tăng cao.
3. **`NodeThermalLoadGLSL`**: Vỏ máy chủ phiến tản nhiệt đọc trực tiếp `USE_INSTANCING_COLOR` (`instanceColor`) phát sáng theo nhiệt tải CPU/P99 thực tế của từng tầng.
4. **`AstFirewallShieldGLSL`**: Vòm khiên bảo mật lục giác bán trong suốt (`opacity = 0.24 < 0.5` đảm bảo chuẩn đường nhìn 5 tia), vẽ sóng xung kích hình cầu đỏ-chuyển-ngọc lục bảo tính từ tọa độ điểm chạm (`uProbeOrigin`, `uProbeRipple`) mỗi khi phát hiện đòn tấn công AST.
5. **`SectionCutawayGLSL`**: Cắt mặt phẳng tùy ý (`uClipPlane` + `discard`) trên lớp vỏ kho PostgreSQL khi bật `Vault Cutaway`, phủ màu cắt kiến trúc (`uPocheColor`) mặt trong và viền phát sáng đồng thau dọc mép cắt.

### 3.3 Hệ Thống Chiếu Sáng 0 PointLights (Zero PointLights Lighting Rig)
Toàn bộ cảnh 3D và diễn viên sử dụng **tuyệt đối 0 `PointLight`** nhằm triệt tiêu chi phí nhân bóng và tính toán đèn điểm trên mỗi fragment:
- **1 `HemisphereLight`** (ánh sáng bầu trời & phản xạ sàn gỗ Mahogany).
- **2 `DirectionalLight`**: 1 đèn chính (`keyLight`) tạo bóng đổ có vùng nhìn trực giao chặt `[-10.5, 10.5]` và 1 đèn viền ngược (`rimLight`) tách khối hình học.
- **Dual-Mode Cached PMREM IBL (`createOxfordAtriumPmremRig`)**: Nướng sẵn 2 bản đồ môi trường (`indigoTarget` và `noonTarget`) một lần duy nhất lúc khởi tạo và kiểm tra cờ bẩn (`appliedMode === mode`), đạt chi phí **`0ms` trong vòng lặp rAF**.

---

## 4. Chiến Lược 60 FPS & Chống Lag Trên SwiftShader / 60 FPS Anti-Lag Architecture

`src/graphics/oxfordAtriumStageRuntime.ts` và `src/graphics/clientPerfTelemetryGuard.ts` triển khai hệ thống phòng thủ hiệu năng nhiều tầng:

1. **Phát hiện Rasterizer Phần Mềm Trước Khi Tạo Context (`probeSoftwareGpuBeforeContext`)**: Kiểm tra chuỗi `UNMASKED_RENDERER_WEBGL` khớp `swiftshader|llvmpipe|softpipe|mesa offscreen|swrast` trên canvas 1x1 tạm thời trước khi khởi tạo WebGLRenderer chính. Trên SwiftShader, tự động tắt 4x MSAA (`antialias: false`) trong khi GPU phần cứng vẫn giữ khử răng cưa đầy đủ.
2. **DPR Thích Ứng Theo Hạng Phần Cứng**:
   - SwiftShader: `maxDpr = 0.48`, `minDprFloor = 0.44`, bản đồ bóng `512x512` (`PCFShadowMap`).
   - Integrated GPU (Intel/Apple/Vega): `maxDpr = 1.25`, bản đồ bóng `1024x1024` (`PCFSoftShadowMap`).
   - Discrete GPU: `maxDpr = 1.5`, tự động hạ bậc `adaptiveDprScale` (`1.0 -> 0.82 -> 0.72`) nếu phát hiện 6 khung hình liên tiếp vượt `24ms`.
3. **Chống Nghẽn Hàng Đợi GPU Bằng WebGL2 `fenceSync`**: Chèn `gl2.fenceSync(SYNC_GPU_COMMANDS_COMPLETE, 0)` sau mỗi lần render và kiểm tra không chặn bằng `clientWaitSync(..., SYNC_FLUSH_COMMANDS_BIT, 0)` ở nhịp kế tiếp, ngăn hoàn toàn hiện tượng xếp hàng lệnh GPU gây giật chuột.
4. **Nướng Bóng Theo Yêu Cầu (`shadowMap.autoUpdate = false`)**: Chỉ bật `needsUpdate = true` khi cấu trúc node, ánh sáng hoặc mặt cắt thực sự thay đổi, tiết kiệm tới 40% thời gian vẽ khung hình.
5. **Không Cấp Phát Bộ Nhớ Trong Vòng Lặp Khung Hình & Batching `InstancedMesh`**: Toàn bộ vector tạm (`scratchPt`, `scratchDroneTarget`, `tmpObj`, `colBlend`) được cấp phát sẵn bên ngoài vòng lặp; các đối tượng lặp (8 lăng kính CDN, 16 phiến Gateway/App, 6 mảnh Redis, 18 đĩa B-Tree, 56 gói tin quang, 42 tia lửa 503, 10 cột hành lang) đều gom bằng `InstancedMesh`.
6. **Cơ Chế Nhường Luồng & Ngắt GPU Nền (`tvt:pause-bg-webgl`)**:
   - Tự động dừng rAF khi ẩn tab (`visibilitychange`), cuộn khỏi khung nhìn (`IntersectionObserver` ngưỡng `0.05`) hoặc nhận sự kiện `window.dispatchEvent(new CustomEvent('tvt:pause-bg-webgl', { detail: { paused: true } }))` khi mở Trình đọc Tài liệu Dự án (`0% GPU` khi đọc).
   - Tự động nhường khung hình khi cuộn trang (`scroll`/`wheel`) hoặc có thao tác DOM liên tiếp trên SwiftShader để giữ thao tác người dùng mượt mà.
   - `preserveDrawingBuffer: false` ngăn lỗi đóng băng 25 giây khi chụp ảnh màn hình trên SwiftShader.
7. **Đo Đạc FPS Không Gây Re-Render React (`ClientPerfTelemetryGuard`)**: Bỏ qua `5` khung hình khởi động (`skipFirstN = 5`), tính trung bình trượt trên bộ đệm vòng `Float32Array(16)`, cập nhật trực tiếp `textContent` của một nút DOM duy nhất theo nhịp `domUpdateStride = 3` (tuyệt đối không gọi `setState` trong rAF) và khóa nhất quán toán học giữa FPS và ms (`assertRule14Consistency`).

---

## 5. Các Động Cơ Nghiệp Vụ & Bảo Mật Cốt Lõi / Core Domain & Security Engines

### 5.1 Trình Thông Dịch AST Zero-Eval Song Hành (ADR-001)
- **Trình duyệt (`src/engines/jsInterpreter.ts` + `src/engines/grader.ts` + `src/engines/astPolicyEngine.ts`)**: Bộ tách từ (Lexer), phân tích cú pháp đệ quy (Recursive-Descent Parser) và thông dịch cây AST hoàn chỉnh cho tập con JavaScript (hỗ trợ destructuring, arrow function, closures, `Map`/`Set`, array methods, `for..of`), chặn cứng `window`, `document`, `fetch`, `eval`, `Function`, `__proto__`, `constructor`, `prototype`, `while(true)`.
- **Máy chủ FastAPI (`backend/solaris_api/grader.py`)**: Kiểm duyệt tĩnh bằng `_AstSecurityVisitor(ast.NodeVisitor)` chặn `Import`, `ImportFrom`, `ClassDef`, `With`, `Async*`, decorators, mọi thuộc tính/định danh dunder (`__class__`, `__subclasses__`, `__builtins__`, `__import__`) và trả về HTTP `400 AST_SECURITY_VIOLATION`, trước khi thực thi bằng `_SafeAstInterpreter` có giới hạn cứng:
  - `DEFAULT_MAX_STEPS = 10,000` (tối đa `50,000`)
  - `MAX_RECURSION_DEPTH = 64`
  - `MAX_COLLECTION_SIZE = 10,000`
  - `MAX_EXPONENT = 1,000`

### 5.2 Đồng Nhất Toán Học Đa Runtime (Shared `tests/golden_vectors.json`)
- **Định cỡ FAANG (`systemDesignEngine.ts` <-> `capacity.py`)**: Chia sẻ hằng số năng lực chuẩn (`.NET 10`: `3,500 QPS/pod`, `Go`: `4,200 QPS/pod`, `Node.js`: `1,600 QPS/pod`; API GW `15,000 QPS/node`; Redis `45,000 QPS/shard`; DB Primary `2,500 write QPS/shard`; DB Read Replica `4,000 QPS`; ngưỡng dự phòng `65%`; lưu trữ 5 năm x3 bản sao).
- **SuperMemo-2 (`sm2.ts` <-> `grader.py`)**: Công thức chuẩn `EF' = max(1.30, round(EF + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)), 2))`, lưu trữ hai lớp `localStorage` + `IndexedDB` phía client và API `/api/v1/srs/review` phía server.
- **Chứng chỉ mật mã (`certificate.ts` <-> `grader.py`)**: Client dùng hàm băm FNV-1a + Murmur avalanche 32-bit cho chế độ offline tĩnh; Backend ký số chuẩn **HMAC-SHA256** trên chuỗi chuẩn hóa `SOLARIS-CERT-V2|...` và kiểm chứng bằng **`hmac.compare_digest()`** chống tấn công dò thời gian (timing-oracle attack).
- **EMVCo VietQR (`vietqr.ts`)**: Mã hóa cấu trúc TLV chuẩn NAPAS 247 (`A000000727` + `QRIBFTTA` + BIN Techcombank `970407`) kèm mã kiểm lỗi `CRC-16/CCITT-FALSE` (đa thức `0x1021`, giá trị khởi tạo `0xFFFF`).

---

## 6. Phòng Thủ Bảo Mật OWASP & Strict CSP / OWASP Hardening & Strict CSP

| Lớp Phòng Thủ / Defense Layer | Cấu Hình Thực Tế / Verified Implementation |
| :--- | :--- |
| **Strict Content-Security-Policy** | Khóa đồng bộ tại `index.html` và `nginx.conf`: `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none';` — **tuyệt đối không có `'unsafe-eval'`**. |
| **Chống Clickjacking & MIME Sniffing** | `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`. |
| **Chống XSS Tuyệt Đối (Zero-XSS UI)** | **0** lời gọi `dangerouslySetInnerHTML`, **0** `innerHTML`, **0** `eval`/`new Function`. Chứng chỉ SVG thoát ký tự XML bằng `escapeXml`; Trình đọc tài liệu `ProjectDocsDrawer.tsx` chuyển đổi Markdown hoàn toàn thành cây React JSX thuần và chỉ cho phép giao thức liên kết `https://`, `http://` hoặc `#`. |
| **Kiểm Soát Đầu Vào & CORS API** | FastAPI khóa danh sách nguồn `SOLARIS_ALLOWED_ORIGINS`, tắt `allow_credentials`, chỉ mở `GET`/`POST`/`OPTIONS`, và giới hạn biên mọi tham số bằng Pydantic v2 (`max_length=25_000` cho mã nguồn, regex `^[A-Za-z][A-Za-z0-9_]*$` cho tên hàm). |
| **Kiểm Định Tĩnh Tự Động Trong CI** | Bài test `goldenVectorsParity.test.ts` quét toàn bộ mã nguồn `.ts`/`.tsx` để đảm bảo 0 lần xuất hiện `eval(` hay `new Function(` và xác nhận CSP bắt buộc trong `index.html`. |
