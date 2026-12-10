# 作品集

白牆、橡木層板、藏在木頭後面的暖光。作品裝在木框裡，立在架子上。

純靜態網站，沒有安裝步驟，也沒有要打包的東西。

## 在自己電腦上看

在這個資料夾開 PowerShell，執行：

```powershell
python -m http.server 4780
```

然後打開 <http://localhost:4780>。直接雙擊 `index.html` 不會顯示作品，要用上面的方式開。

## 新增或修改作品

全部的文字都在 [`assets/js/works.js`](assets/js/works.js)，檔案最上面有每個欄位的說明。

1. 把圖片存成 WebP，放進 `assets/img/works/`，每張兩個檔：
   - `名稱-1.webp`：大圖，寬約 1800
   - `名稱-1-s.webp`：架上的小圖，寬約 960
2. 在 `works.js` 複製一件相近的作品，改成新的內容。
3. `span` 是在架子上佔的寬度，一排共 12 格。例如 5＋2＋5、4＋4＋4。
4. 不寫 `span` 或沒有圖片的作品，只會出現在索引。

首頁的標題和「關於」在 [`index.html`](index.html)。顏色、字體、間距在 [`assets/css/style.css`](assets/css/style.css) 最上面。

## 檔案

| 位置 | 內容 |
| --- | --- |
| `index.html`、`work.html` | 首頁、作品頁 |
| `assets/js/works.js` | 所有作品的文字 |
| `assets/img/works/` | 作品畫面 |
| `assets/img/scene/` | 算圖出來的牆、層板、木框與燈光 |
| `assets/video/` | 影片 |
| `demo/` | 可以直接試用的作品複本，和原專案各自獨立 |
| `tools/scene/` | 場景的 Blender 原始檔，想換主視覺相框裡的畫面時才需要 |

## 作品畫面的規則

截圖只用空白帳號或示範資料。不放真實的帳目、信件、行事曆、使用紀錄，也不放別人有版權的內容。

## 來源

- 字型：Jost、Noto Sans TC（SIL OFL，由 Google Fonts 載入）
- `demo/vendor/three/`：[three.js](https://threejs.org) r170（MIT）
- 巫師手札與 F1 手札的圖示：[game-icons.net](https://game-icons.net)（CC BY 3.0）
- F1 手札的賽道：[bacinger/f1-circuits](https://github.com/bacinger/f1-circuits)（MIT）
- 鄰食轉運站的地圖：© [OpenStreetMap](https://www.openstreetmap.org/copyright) 貢獻者；專案建立在 [TownPass](https://github.com/hackathon-taipei/TownPass) 上
- World Atlas 100 展示的三張照片：公有領域或 CC0
- 留白 LIU 的空間照片：AI 生成
