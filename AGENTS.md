# AGENTS.md

## 專案結構

- `backend/` 使用 Rust、Axum、SQLx 和 PostgreSQL。路由放在 `src/router.rs`，HTTP 處理器放在 `src/handlers/`，資料模型放在 `src/models/`，API 錯誤放在 `src/error.rs`。資料庫操作放在 `src/db/`，SQL 查詢放在 `src/db/sql/` 的獨立檔案，schema 變更放在 `migrations/`。
- `frontend/` 使用 React、TypeScript、shadcn/ui 和 Leaflet。用 pnpm 管理前端套件，套件變更時一起更新 `frontend/pnpm-lock.yaml`。
- 日期範圍以瀏覽器時區計算，包含起訖兩日。地圖顯示所選範圍的全部軌跡，側欄清單分頁。匯出 GPX 保留原始位元組。

## 開發與驗證

- 從專案根目錄執行 `nix develop path:.` 進入開發環境，執行 `docker compose up --build -d` 啟動完整服務。開發流程見 `README.md`。
- 後端單元測試使用 `cargo test --manifest-path backend/Cargo.toml --locked --lib`。前端正式建置使用 `pnpm --dir frontend build`。
- 在 Nix 開發環境執行 `cargo test --manifest-path backend/Cargo.toml --locked --test api` 來跑後端整合測試。整套案例共用一個獨立的暫存 PostgreSQL 執行個體，透過私人 Unix socket 連線，並在案例之間清除測試資料。`DATABASE_URL` 只供應用程式使用。

## Git 提交

- 每筆提交只處理一個可獨立審查的功能、修正或文件變更。驗證一個小步驟後就提交，避免把多項工作累積在同一筆提交。
- 提交標題遵循 Conventional Commits，使用 `<type>(<scope>): <summary>` 格式。`scope` 可省略，例如 `feat(archive): add GPX date range filtering`。
- 標題後留一個空行，正文用 `-` 條列摘要，每點說明一項主要變更。
