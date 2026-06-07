# Template Publisher

Tool tự động hóa quy trình chuẩn bị template HTML trước khi upload lên [NesaDev](https://nesadev.com):

1. Chụp **thumbnail** trang chủ (~800px)
2. Chụp **full-page screenshot** mọi trang HTML (viewport 1920px)
3. Convert sang **WebP**
4. **Zip** source sạch (không có `__MACOSX`, `.DS_Store`, `.history`)

Tool nằm trong folder `template-publisher/`, tách biệt khỏi các dự án template ở thư mục cha (`Fashion/`).

## Yêu cầu

- Node.js 18+
- Kết nối internet (font Google CDN, cài Chromium lần đầu)

## Cài đặt

```bash
cd template-publisher
npm install
```

Lệnh `postinstall` sẽ tự tải Chromium vào `template-publisher/.playwright-browsers/`.

Nếu Playwright báo thiếu browser, chạy lại:

```bash
PLAYWRIGHT_BROWSERS_PATH="$PWD/.playwright-browsers" npx playwright install chromium
```

## Output

Sau khi chạy, file nằm tại:

```
template-publisher/_output/
├── previews/
│   └── {project}/
│       ├── _thumb.webp      ← thumbnail trang chủ (800px)
│       ├── index.webp       ← full-page từng trang
│       ├── about.webp
│       └── ...
└── zips/
    └── {project}.zip        ← source zip sạch
```

Upload lên NesaDev (thủ công):

| File | Dùng cho |
|------|----------|
| `_output/previews/{project}/_thumb.webp` | Ảnh đại diện listing |
| `_output/previews/{project}/*.webp` | Gallery preview các trang |
| `_output/zips/{project}.zip` | File source download |

## Lệnh thường dùng

```bash
cd template-publisher

# Preview + zip 1 dự án
npm run publish -- charm

# Chỉ chụp ảnh
npm run preview -- craze_posh

# Chỉ zip
npm run zip -- couture

# Nhiều dự án cụ thể
npm run publish -- --only charm,couture,craze_posh

# Toàn bộ workspace (~67 dự án, ~20–30 phút)
npm run publish:all
```

## Flags

| Flag | Mô tả |
|------|-------|
| `--all` | Xử lý tất cả dự án trong workspace |
| `--only a,b,c` | Chỉ xử lý các dự án được liệt kê |
| `--force` | Chụp lại toàn bộ ảnh (bỏ qua incremental skip) |
| `--skip-screenshots` | Chỉ zip, không chụp ảnh |
| `--in-place` | Copy zip thêm ra root `Fashion/{project}.zip` |
| `--parallel N` | Số browser chạy song song (mặc định: 1) |
| `--help` | Xem hướng dẫn |

Ví dụ:

```bash
npm run publish -- --only charm,couture --force
npm run publish -- --skip-screenshots --all
npm run publish -- craze_posh --in-place
npm run preview:all -- --parallel 2
```

## Cách hoạt động

### Screenshot

- Serve static HTTP từ thư mục `Fashion/` (tránh lỗi `file://`)
- Quét mọi `*.html` ở **depth 1** trong folder dự án
- **Thumbnail**: chụp viewport `index.html` (1920×1080), resize width → 800px, WebP quality 82
- **Full-page**: chụp toàn trang ở viewport 1920px, giữ nguyên width
- Chờ `networkidle`, fallback sang `load` nếu timeout (template cũ có CDN chậm)
- Trang cao > 20.000px sẽ bị clip và log cảnh báo

### Incremental skip

Mặc định bỏ qua trang đã chụp nếu file WebP mới hơn file HTML. Dùng `--force` để chụp lại hết.

### Zip

Loại trừ khi zip:

- `.DS_Store`, `__MACOSX/`, `.history/`
- `node_modules/`, `_output/`
- `*.zip`

## Cấu hình

Chỉnh trong `config.mjs`:

| Tham số | Mặc định | Mô tả |
|---------|----------|-------|
| `viewport` | 1920 × 1080 | Kích thước viewport chụp |
| `thumbnailWidth` | 800 | Width thumbnail sau resize |
| `webpQuality` | 82 | Chất lượng WebP |
| `pageTimeout` | 15000 ms | Timeout load trang |
| `maxPageHeight` | 20000 px | Chiều cao tối đa full-page |

## Cấu trúc file

```
template-publisher/
├── README.md
├── package.json
├── publish.mjs          # CLI chính
├── screenshot.mjs       # Chụp ảnh + WebP
├── zip-project.mjs      # Zip source
├── config.mjs           # Cấu hình
├── .gitignore
├── .playwright-browsers/   # Chromium (auto, gitignored)
├── node_modules/           # gitignored
└── _output/                # gitignored
```

## Xử lý lỗi

- **Trang timeout**: tool log warning và tiếp tục trang khác; chạy lại với `--force` cho dự án đó
- **Playwright không tìm thấy browser**: chạy lại `npx playwright install chromium` trong folder `template-publisher/`
- **Ảnh thiếu/không đúng**: thử `--force`; kiểm tra trang có load được qua browser thường không

## Ghi chú

- Upload form trên NesaDev vẫn thực hiện thủ công — tool chỉ chuẩn bị file sẵn để kéo-thả
- Folder `template-publisher/` và `.history/` không bị coi là dự án template
- Nếu dự án không có `index.html`, thumbnail lấy từ trang HTML đầu tiên (theo alphabet)
