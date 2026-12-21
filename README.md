# GPX Tracer

選擇起始日期與結束日期，再按「顯示軌跡」。地圖會一起顯示範圍內的 GPX 軌跡，包含首尾兩天。例如從 2026/11/12 到 2026/11/17，共涵蓋六天。時間軸列出有 GPS 紀錄的日期。展開一天即可查看當天的來源檔案，地圖會聚焦並標示當天的軌跡。日期依瀏覽器時區判定。

展開時間軸上的日期後，「當日行程」會按時間列出停留、移動及零散點位。停留依同一軌跡段內距離起點 100 公尺以內、持續至少 5 分鐘的 GPS 點推估。相隔超過 30 分鐘的點會分開處理。啟用 Photon 後，當日未命名的停留會在背景反查街道或行政區，結果會顯示在行程列和地圖標記。手動命名優先，查不到地址時顯示 `Unknown Location`。

點選行程列可在地圖上定位停留點、零散點位或移動路段。定位後可按「編輯地點」替位置命名。之後距離儲存地點 100 公尺內的停留與點位會共用最近地點的名稱，包含不同日期的 GPX 紀錄。

展開地圖下方的「軌跡回放」即可選擇有紀錄的日期、拖曳時間或播放。色帶顯示當日的 GPS 紀錄密度。播放會跳過資料中斷處並接續到下一個紀錄日，1× 速度約為每秒播放一分鐘的紀錄。拖曳地圖可暫停跟隨位置。

「洞察」預設顯示最近有紀錄的年度，可切換年度、全部日期或自訂範圍。累積公里數從所選起始日逐日加總，圖表明細可連回對應日期的地圖。活動日曆以每日公里數著色，可從日期明細連回地圖。移動距離取自同一段 GPX 中都有時間的相鄰點，跨日路段計入抵達日。

## Docker

```sh
docker compose up --build -d
```

開啟 [http://localhost:8080](http://localhost:8080)。可以先預覽內建的布里斯本河畔示範軌跡，或按「匯入示範 GPX」練習完整流程。示範路線的座標取自 OpenStreetMap，時間和海拔為示範資料。 [OpenStreetMap 著作權資訊](https://www.openstreetmap.org/copyright)

- Rust、Axum 和 SQLx 提供 API，啟動時會自動執行資料庫 migration。首次升級日期索引或洞察統計時會處理既有軌跡，時間取決於資料量。
- React、shadcn/ui 和 Leaflet 提供地圖、日期範圍、洞察及操作紀錄，前端使用 pnpm 管理套件。
- PostgreSQL 17 將 GPX 原檔與紀錄保存在 Compose 的 `pgdata` 具名 volume。執行 `docker compose down` 後資料仍會保留。

需要調整連接埠或本機資料庫密碼時，可將 `.env.example` 複製為 `.env`。網站預設使用本機埠 8080，資料庫使用 15432，兩者都綁定於 `127.0.0.1`。預設底圖來自 OpenStreetMap，瀏覽器需要能連到圖磚服務。自訂底圖時，設定 `VITE_MAP_TILE_URL` 和 `VITE_MAP_ATTRIBUTION` 並重新建置前端。 [OpenStreetMap 圖磚使用政策](https://operations.osmfoundation.org/policies/tiles/)

### 自架 Photon

Photon 以獨立的 Docker Compose 服務執行。以下使用 Photon 1.3.0 與澳洲、大洋洲的預建索引，索引壓縮檔約 1.9 GB。Docker 會提供 Java 21，主機只需 Docker Compose、`curl`、`tar` 和 `bzip2`。下載和解壓時需要同時容納壓縮檔與索引。 [Photon 1.3.0](https://github.com/komoot/photon/releases/tag/1.3.0) · [區域索引](https://download1.graphhopper.com/public/australia-oceania/index.html)

從專案根目錄下載並準備索引。`.photon/` 不會進入 Git。

```sh
mkdir -p .photon
(
  cd .photon &&
  curl -fL --retry 3 -C - -o photon-1.3.0.jar \
    https://github.com/komoot/photon/releases/download/1.3.0/photon-1.3.0.jar &&
  curl -fL --retry 3 -C - -o photon-db-australia-oceania-1.0-latest.tar.bz2 \
    https://download1.graphhopper.com/public/australia-oceania/photon-db-australia-oceania-1.0-latest.tar.bz2 &&
  curl -fLO https://download1.graphhopper.com/public/australia-oceania/photon-db-australia-oceania-1.0-latest.tar.bz2.md5 &&
  md5sum -c photon-db-australia-oceania-1.0-latest.tar.bz2.md5 &&
  tar -xjf photon-db-australia-oceania-1.0-latest.tar.bz2
)
```

確認 `.photon/photon_data` 已解壓後，啟動 Photon 並用布里斯本市政廳的公開座標反查。

```sh
docker compose up -d photon
curl -fsS --retry 20 --retry-delay 2 --retry-all-errors http://127.0.0.1:2322/status
curl -fsS 'http://127.0.0.1:2322/reverse?lat=-27.4689&lon=153.0235&limit=1'
```

本機預設從 `127.0.0.1:2322` 存取 Photon。可用 `GPX_PHOTON_PORT` 調整本機埠，或用 `GPX_PHOTON_DATA_DIR` 指定存放 JAR 和 `photon_data` 的目錄。 [Photon API](https://github.com/komoot/photon/blob/1.3.0/docs/api-v1.md#reverse-geocoding)

執行 `docker compose --profile photon up --build -d` 一起啟動，API 會使用 Compose 網路的 `http://photon:2322`。可在 `.env` 設定 `PHOTON_URL` 以改用其他自架服務，或設為空字串以關閉反查。從 Nix shell 直接啟動 Rust API 時，用 `PHOTON_URL=http://127.0.0.1:2322 cargo run --manifest-path backend/Cargo.toml --locked` 連接本機 Photon。

反查在展開日期後開始。同一小範圍的停留共用 PostgreSQL 快取，服務暫時離線時會在背景重試。每次反查只傳送近似停留中心座標給設定的 Photon。

## Nix 開發環境

先啟動本機 Docker daemon，再從專案根目錄開啟終端。Flake 會提供 Rust、Cargo、Node.js、pnpm、PostgreSQL 工具和 Docker CLI。

```sh
nix develop path:.
docker compose up -d --wait db
cargo run --manifest-path backend/Cargo.toml --locked
```

第二個終端用來啟動 Vite。

```sh
nix develop path:.
pnpm --dir frontend install --frozen-lockfile
pnpm --dir frontend dev
```

開啟 [http://localhost:5173](http://localhost:5173)。Vite 會把 `/api` 轉發到 `127.0.0.1:3000`。專案已由 Git 追蹤時，可直接使用 `nix develop`。未啟用 flakes 時可執行 `nix --extra-experimental-features "nix-command flakes" develop path:.`。自訂資料庫埠或密碼時，進入 Nix shell 前匯出對應的 `GPX_DB_PORT` 或 `POSTGRES_PASSWORD`。也可直接設定標準 PostgreSQL 環境變數或 `DATABASE_URL`。

## GPX 與 API

接受 GPX 1.0／1.1 的軌跡、路線及航點，單檔上限為 16 MiB、100,000 個座標。沒有時間資料的檔案仍可在地圖上查看。GPX 若提供未註明時區的時間，會按 UTC 解析。

可一次選取多個 GPX，介面會顯示進度並逐檔匯入。日期篩選預設開啟最近有紀錄的一天，選擇相同的起訖日期可查看單日。地圖一次顯示所有符合範圍的軌跡，側欄清單每頁顯示 30 筆。跨出範圍的 GPX 只繪出範圍內的片段。完全沒有時間的檔案可切到「無時間資料」。

大量軌跡會使用 PostgreSQL 預存的抽樣座標繪製地圖。選取側欄中的檔案可在地圖上標示該檔案並查看原檔摘要，也可匯出完整 GPX。

匯入成功時，伺服器會在同一筆資料庫交易中保存原檔、解析結果和匯入紀錄。匯出會傳回原始位元組，保留原檔中的延伸欄位、時間寫法和字元編碼。操作紀錄包含處理時間、檔名、結果及可取得的檔案大小。匯出紀錄以伺服器產生下載回應為準。

在「操作紀錄」輸入檔名搜尋，或按某筆紀錄的「找同名」篩選完整檔名。找到要移除的匯入紀錄後，按該列的「刪除」，並核對確認視窗內的檔名與匯入時間。刪除會移除該筆匯入的 GPX 原檔和軌跡，並保留既有操作紀錄及新增一筆刪除紀錄。

| 方法與路徑 | 用途 |
| --- | --- |
| `GET /api/health` | 驗證 API 與 PostgreSQL 連線 |
| `POST /api/tracks` | 以 multipart 表單的 `file` 欄位匯入單一 GPX |
| `GET /api/tracks` | 列出已匯入檔案的摘要 |
| `GET /api/archive/days?tz=Asia%2FTaipei` | 取得所選時區中有紀錄的日期，以及是否有無時間資料的檔案 |
| `GET /api/archive/timeline` | 按所選時區 `tz` 取得範圍內每日的檔案數及 GPS 點數，使用與地圖相同的 `start` 和 `end` |
| `GET /api/archive/journey` | 使用 `start` 和 `end` 取得單日按時間排列的停留、移動與單獨 GPS 紀錄 |
| `GET /api/archive/replay` | 使用 `start` 和 `end` 取得單日可回放的分段 GPS 點與時段密度 |
| `POST /api/places` | 提交 `position`（緯度、經度）與 `name`，為附近的共用地點儲存名稱 |
| `POST /api/places/reverse` | 以 `positions` 提交最多 128 組停留座標（緯度、經度），依輸入順序回傳地址與待查詢狀態 |
| `GET /api/archive/insights` | 按所選時區 `tz` 取得每日的移動距離（公尺）及 GPS 點數，使用與地圖相同的 `start` 和 `end` |
| `GET /api/archive/tracks` | 每頁 30 筆。以 RFC 3339 的 `start` 和 `end` 選擇範圍，包含起點。省略範圍可查無時間檔案，下一頁用回應的 `next_before` 作為 `before` |
| `GET /api/archive/map` | 取得同一範圍內所有檔案的繪圖座標，提供 `sampled` 識別是否有抽樣 |
| `GET /api/tracks/{id}` | 取得檔案的座標與時間。可用 `start` 和 `end` 取得範圍內片段，並加上 `preview=true` 降低預覽點數 |
| `GET /api/tracks/{id}/summary` | 只取得指定檔案的摘要 |
| `DELETE /api/tracks/{id}` | 刪除指定匯入的 GPX 原檔和軌跡，保留操作紀錄 |
| `POST /api/tracks/{id}/gpx` | 下載原始 GPX 並寫入匯出紀錄 |
| `GET /api/history` | 每頁 30 筆，預設最新在前。支援 `file_name` 檔名搜尋、`exact=true` 完整檔名比對、`order=file_name` 檔名排序和 `before` 分頁 |

## 檢查

```sh
cargo test --manifest-path backend/Cargo.toml --locked --lib
pnpm --dir frontend build
docker compose config --quiet
```

在 Nix 開發環境中執行後端整合測試。整套測試共用一個 PostgreSQL 執行個體，由測試程式在私人暫存目錄啟動並執行 migrations。各案例依序執行，中間會清空測試資料。測試透過該目錄的 Unix socket 連線，整套跑完後會停止 PostgreSQL 並清除暫存目錄。`DATABASE_URL` 只供應用程式使用。

```sh
cargo test --manifest-path backend/Cargo.toml --locked --test api
```

## Agent Skills

- ui-ux-pro-max
- Claude skills
