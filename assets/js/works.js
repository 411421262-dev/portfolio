/*
  所有作品的內容都在這個檔案。要新增、修改、刪除作品，只改這裡就好。

  一件作品長這樣：
  {
    id: 'liu',                  網址用的英文代號，不能重複
    cat: 'service',             放在哪一層架子（對照下面的 CATEGORIES）
    title: '留白 LIU',          名稱
    date: '2026.12',            年.月
    line: '一句話介紹',          架子下面的小字
    lead: '一段介紹',            作品頁最上面的文字
    points: ['重點', '重點'],    作品頁的條列
    tools: 'Claude Code',       一起做的工具
    span: 5,                    在架子上佔幾格，一排共 12 格
    wood: 'walnut',             木框顏色：不寫是橡木，walnut 是胡桃木
    images: [['liu-1', 1800, 1125, '圖片說明']],   檔名（不含 .webp）、寬、高、說明
    play: 'demo/liu/',          可以直接試用的網址，沒有就不寫
    role: '我做的部分',          團隊作品才寫
  }
  圖片放在 assets/img/works/，每張要有兩個檔：liu-1.webp（大圖）和 liu-1-s.webp（架上的小圖）。
*/

export const GITHUB = 'https://github.com/411421262-dev';

export const CATEGORIES = [
  { id: 'daily', name: '日常工具', text: '每天會打開的 App。' },
  { id: 'play', name: '遊戲', text: '在瀏覽器裡就能玩，不用安裝。' },
  { id: 'team', name: '團隊與黑客松', text: '和別人一起做的，以及為比賽做的原型。' },
  { id: 'service', name: '服務與資訊', text: '給別人用的服務，和每天幫我整理資訊的小程式。' },
  { id: 'image', name: '影像', text: '動畫短片和海報。' },
  { id: 'study', name: '學習', text: '考試前為自己做的工具和講義。' },
];

const WIDE = [1800, 1125];
const PHONE = [900, 1948];

export const WORKS = [
  // ── 日常工具 ─────────────────────────────
  {
    id: 'wizard', cat: 'daily', title: '巫師手札', date: '2026.11', span: 5, tools: 'Claude Code',
    line: '把大學生活變成一本會升級的魔法手冊',
    lead: '待辦、行事曆、習慣和專注計時都放進一座 3D 城堡。投入多少時間，城堡裡對應的區域就升多少級。',
    points: [
      '生活分成六個區域：學業之塔、體能廣場、交誼酒館、財富金庫、心靈庭園、創作工房，各自累積時數與等級。',
      '專注一分鐘得一點經驗，再由天賦、裝備、咒語加成。最高 40 級。',
      '羊皮紙與暗色皮革兩種介面，晚上七點後自動換成暗色。',
      '電腦與手機都能用，進度自動存檔，每天備份。',
    ],
    note: '圖示來自 game-icons.net（CC BY 3.0）。',
    images: [['wizard-1', ...WIDE, '夜晚的 3D 城堡地圖，各區域標著名稱與等級'], ['wizard-2', ...WIDE, '天賦頁面，五張彩繪玻璃風格的卡片']],
  },
  {
    id: 'ledger', cat: 'daily', title: '懶人帳', date: '2026.12', span: 2, wood: 'walnut', tools: 'Claude Code',
    line: '刷卡和發票自動入帳、自動對帳',
    lead: '記帳最難的是每天記。懶人帳讓 Apple Pay、銀行通知信和電子發票自己進來，同一筆消費會合成一筆，只有看不懂的才來問我。',
    points: [
      '金額相同、日期接近的紀錄會自動對成一筆，現金消費之後收到發票也會補上。',
      '看不懂的資料不會亂猜金額，會留下原文等我確認。',
      '改過一次店家的分類，以前和以後的同一家店都會跟著改。',
      '電腦和 iPhone 讀同一份資料。',
    ],
    note: '畫面裡的消費都是示範資料。',
    images: [['ledger-2', ...PHONE, '手機版總覽，顯示當月花費與分類'], ['ledger-1', ...WIDE, '電腦版，右側是一筆消費的對帳來源']],
  },
  {
    id: 'f1', cat: 'daily', title: 'F1 手札', date: '2026.12', span: 5, tools: 'Claude Code',
    line: '專注的時候，賽車就在真實賽道上跑',
    lead: '從巫師手札改造的賽車版本。把一段讀書時間排成一場正賽：選輪胎、等五盞紅燈熄滅，跑完一段就進站休息。',
    points: [
      '輪胎就是專注長度：軟胎 15 分鐘、中性胎 25 分鐘、硬胎 45 分鐘。',
      '賽道輪廓來自真實資料，共 40 條，升一級解鎖一條。',
      '五種鏡頭可以切換，途中會超車，也會被反超。',
      '3D 模型都是用程式做的原創造型，車隊是虛構的。',
    ],
    note: '個人用的非官方作品。賽道中心線來自 bacinger/f1-circuits（MIT）。圖示來自 game-icons.net（CC BY 3.0）。',
    images: [['f1-1', ...WIDE, '世界賽道頁面，深色地球儀上標著各條賽道'], ['f1-2', ...WIDE, '專注賽事的設定畫面，選擇輪胎與時間']],
  },
  {
    id: 'nested', cat: 'daily', title: '備忘錄 Nested Notes', date: '2026.12', span: 4, tools: 'Codex、Claude Code',
    line: '檔案夾可以一層一層放下去的備忘錄',
    lead: '手感比照 iPhone 內建的備忘錄，多了我最需要的一件事：檔案夾裡可以再放檔案夾，沒有層數上限。',
    points: ['用拖曳就能搬動筆記和檔案夾。', '先存在自己的裝置，再同步到自己的雲端空間。', 'iPhone 和 Windows 用同一個網頁 App。'],
    images: [['nested-1', ...WIDE, '三欄介面：檔案夾、筆記列表與內容'], ['nested-2', ...PHONE, '手機版的檔案夾列表']],
  },
  {
    id: 'screentime', cat: 'daily', title: '螢幕時間', date: '2026.11', span: 4, wood: 'walnut', tools: 'Claude Code',
    line: '看看今天的時間花在哪個程式上',
    lead: 'Windows 沒有好用的螢幕使用時間，所以做了一個。在背景記錄正在使用的程式，打開就是當天的報告。',
    points: ['只計算畫面最前面的程式，離開座位五分鐘會自動停止計時。', '看影片、玩全螢幕遊戲時有不同的判斷方式。', '有木質和賽車螢光兩種外觀。'],
    note: '畫面裡的時間是示範資料。',
    images: [['screentime-1', ...WIDE, '當日報告，左邊是程式排行，右邊是每小時長條圖']],
  },
  {
    id: 'shizhang', cat: 'daily', title: '拾帳', date: '2026.11', span: 4, tools: 'Codex', play: 'demo/shizhang/',
    line: '先記金額，細節之後再補',
    lead: '比懶人帳更早的互動原型，試的是另一種想法：付款當下只記數字，晚上再花一分鐘補上買了什麼。',
    points: ['待補記的消費會留在首頁，不會忘記。', '每日支出與分類分析。', '這一版只驗證操作流程，內容是示範資料。'],
    images: [['shizhang-1', ...WIDE, '總覽頁，深綠色卡片顯示本月支出']],
  },
  {
    id: 'swim', cat: 'daily', title: '游泳歌單', date: '2026.11', span: 5, tools: 'Claude Code',
    line: '把歌單整理好，放進游泳用的耳機',
    lead: '把歌單變成游泳耳機能播的 MP3：照順序編號、調成一樣大聲，再一次更新到耳機裡。',
    points: ['貼上「歌手 - 歌名」就能加歌。', '移出歌單的檔案會搬到另一個資料夾，不會刪掉。', '接上耳機後，一個按鈕更新完成。'],
    images: [['swim-1', ...WIDE, '歌單畫面，右側是更新耳機按鈕']],
  },
  {
    id: 'timenoder', cat: 'daily', title: '待辦 TimeNoder', date: '2026.12', span: 4, tools: 'Codex',
    line: '任務、行程、習慣和計時放在一起',
    lead: '參考 TimeNoder2 的公開介面，練習把一個成熟 App 的資訊架構重新做成網頁版。',
    points: ['任務、月曆、四象限、習慣、獎勵與計時。', '月曆可以拖曳調整時間長度。', '手機底部的四個分頁可以自己選。'],
    note: '學習用的練習作品，與原 App 無關。',
    images: [['todo-1', ...WIDE, '暖橘色的任務清單']],
  },
  {
    id: 'suiji', cat: 'daily', title: '隨記', date: '2026.12', span: 3, wood: 'walnut', tools: 'Codex',
    line: '打開就能寫的筆記',
    lead: '腦中的一閃，先留在這裡。開啟後直接是輸入框，寫完再決定要不要整理。',
    points: ['iOS 版用 SwiftUI，Windows 版用 WPF。', '筆記只存在自己的裝置。', '程式已完成建置，還沒有上架，也還沒在實機完整測試。'],
    images: [['suiji-1', 900, 908, '隨記的兩個畫面：淺色的列表與深色的輸入頁']],
  },
  {
    id: 'gamelock', cat: 'daily', title: 'GameLock', date: '2026.11', tools: 'Claude Code',
    line: '時間到了就鎖上遊戲',
    lead: '想少玩一點，光靠意志力不夠。GameLock 在開放時段以外鎖住遊戲平台，真的想玩，要按住一顆紅球整整 60 秒。',
    points: ['中途放開就從頭開始。解鎖後倒數 30 分鐘，時間到自動上鎖。', '上鎖前會提醒，不會搶走遊戲的畫面。', '遊戲檔案不會被搬動或刪除，移除後全部還原。'],
    images: [],
  },

  // ── 遊戲 ─────────────────────────────
  {
    id: 'coast', cat: 'play', title: '海岸線嘉年華', date: '2026.10', span: 6, tools: 'Claude Code', play: 'demo/coast/',
    line: '開放世界 3D 賽車',
    lead: '在瀏覽器裡開車環島。4 × 4 公里的島嶼由程式生成，有雪山、麥田、海灘、港灣城市和一座摩天輪。',
    points: ['八台車，各有不同的引擎和變速箱。', '甩尾、倒帶、快速旅行，也能用 Xbox 手把。', '天空、地形、車輛和音效全部由程式產生。'],
    note: '建議用電腦開啟，需要鍵盤或手把。',
    images: [['coast-1', ...WIDE, '銀色轎車開上草原，遠方是雪山'], ['coast-3', ...WIDE, '沿著公路行駛，右下角是時速表'], ['coast-2', ...WIDE, '遊戲標題畫面']],
  },
  {
    id: 'daybreak', cat: 'play', title: '破曉行動', date: '2026.10', span: 6, wood: 'walnut', tools: 'Claude Code', play: 'demo/daybreak/',
    line: '有劇情的第一人稱射擊遊戲',
    lead: '原創劇情，六個任務，發生在一座虛構的半島。可以潛入、開車，也可以先把四座哨站清掉。',
    points: ['敵人會找掩體、包抄、丟手榴彈，身邊有兩名隊友。', '晝夜與暴風雨，對白由瀏覽器語音念出來。', '人物、組織與地點都是虛構的。'],
    note: '建議用電腦開啟，需要鍵盤和滑鼠。',
    images: [['daybreak-1', ...WIDE, '標題畫面，清晨的山谷小鎮'], ['daybreak-2', ...WIDE, '第一人稱視角，前進基地的帳篷']],
  },
  {
    id: 'arcanum', cat: 'play', title: '奧術學院', date: '2026.11', span: 4, tools: 'Claude Code', play: 'https://411421262-dev.github.io/arcanum-quests/', repo: 'https://github.com/411421262-dev/arcanum-quests',
    line: '分學院、解任務的魔法手冊',
    lead: '比巫師手札更早的一次嘗試。選一個學院入學，把每天的任務變成修行。',
    points: ['四個學院，各有自己的徽章與顏色。', '裡面有一座 3D 城堡。', '可以安裝到手機主畫面。'],
    images: [['arcanum-1', ...WIDE, '入學儀式畫面，羊皮紙上有四個學院徽章']],
  },
  {
    id: 'star', cat: 'play', title: 'Star Swatter', date: '2026.11', span: 4, tools: 'Claude Code', play: 'demo/star/',
    line: '打太空蟲的小遊戲',
    lead: '第一次試用 Claude Code 時做的。移動、射擊，別讓蟲子碰到你。',
    points: ['鍵盤和手機觸控都能玩。', '沒有安裝、沒有註冊，按下去就開始。'],
    images: [['star-1', ...WIDE, '深藍色星空，綠色的太空蟲往下飛']],
  },
  {
    id: 'focusbet', cat: 'play', title: 'FocusBet', date: '2026.04', span: 4, wood: 'walnut', tools: 'Cursor', play: 'https://411421262-dev.github.io/Core-X-System/', repo: 'https://github.com/411421262-dev/Core-X-System',
    line: '先專注，才能上桌',
    lead: '番茄鐘加上虛擬籌碼。專注完成才拿得到虛擬幣，遊戲是專注後的獎勵。',
    points: ['專注 1 到 60 分鐘，用圓弧滑桿設定。', '虛擬幣沒有任何真實價值。', '這裡最早的一件作品。'],
    images: [['focusbet-1', ...WIDE, 'FocusBet 的專注計時畫面']],
  },

  // ── 團隊與黑客松 ─────────────────────────────
  {
    id: 'mekuri', cat: 'team', title: 'mekuri', date: '2026.11', span: 5, tools: 'Claude Code、Codex', repo: 'https://github.com/mekuri-comics/mekuri-hub',
    line: 'Windows 與 Android 的漫畫閱讀器',
    lead: '讀自己的漫畫檔：整理書櫃、翻頁、在頁面上畫重點，再透過區域網路同步到另一台裝置。多人協作的專案。',
    role: '書庫、閱讀引擎、標註、標籤、下載佇列、插件執行環境與區網同步的實作，以及 Windows 版的設計系統元件。',
    points: ['Windows 版用 Electron 與 React，Android 版用 Flutter，共用同一份規格。', '功能以插件擴充，不內建任何網站，也不提供漫畫內容。'],
    note: '畫面裡的書是測試用的假資料。',
    images: [['mekuri-1', 1045, 589, '深色書櫃首頁'], ['mekuri-2', 1045, 589, '淺色書櫃首頁']],
  },
  {
    id: 'relay', cat: 'team', title: '鄰食轉運站', date: '2026.11', span: 2, wood: 'walnut', tools: 'Claude Code', repo: 'https://github.com/hackathon-taipei/TownPass',
    line: '把剩食送到不用手機的長輩手上',
    lead: '2026 臺北秋季程式設計節的團隊作品，建立在臺北市開源的城市通 TownPass 上。長輩不需要手機，由志工取餐、送到家、順便關心近況。',
    role: '地圖介面、共用元件與動畫，以及志工、提供者、據點三種角色的頁面。',
    points: ['店家上架食物，志工到據點掃描每 30 秒更換的 QR Code 報到，再接任務。', '地圖用三種顏色分辨狀態，志工是一隻企鵝。', '所有長者與店家都是模擬資料。'],
    note: '地圖資料 © OpenStreetMap 貢獻者。',
    images: [['relay-1', ...PHONE, '地圖上有企鵝志工與食物定位針'], ['relay-2', ...PHONE, '剩食地圖與店家列表'], ['relay-3', ...PHONE, '看板上的地圖與今日數字']],
  },
  {
    id: 'city', cat: 'team', title: '城市對話入口', date: '2026.10', span: 5, tools: 'Claude Code', play: 'demo/city/',
    line: '讓市政通知變得看得懂',
    lead: '為 2026 臺北秋季程式設計節做的提案原型。施工、停水、補助這些通知，主動送到面前，再用白話說清楚。',
    points: ['每則通知分四段：發生什麼事、影響多久、跟我有什麼關係、下一步做什麼。', '可以直接追問，只回答想知道的那一段。', '按「自動 Demo」會自己演示一遍。'],
    note: '全部是模擬資料，不是真實的市政服務。',
    images: [['city-1', ...WIDE, '左邊是手機對話畫面，右邊是五個設計重點']],
  },

  // ── 服務與資訊 ─────────────────────────────
  {
    id: 'liu', cat: 'service', title: '留白 LIU', date: '2026.12', span: 5, tools: 'Codex、Claude Code', play: 'demo/liu/',
    line: '預約一段安靜的時光',
    lead: '把時間，留給自己。一個預約安靜空間的 App 原型，像一本生活選物誌，也像走進一間木質調的小店。',
    points: ['用心情找空間：讀書、喝咖啡，或動手做東西。', '選日期、人數與兩小時的時段，預約後收在「我的留白」。', '不用倒數計時，也不用促銷紅字。'],
    note: '空間與價格都是虛構的，照片由 AI 生成。',
    images: [['liu-1', ...WIDE, '首頁，左側是導覽，右側是木質閱讀室的照片'], ['liu-2', ...WIDE, '三個空間的卡片'], ['liu-3', ...PHONE, '手機版首頁']],
  },
  {
    id: 'guanchao', cat: 'service', title: '潮單', date: '2026.11', span: 3, wood: 'walnut', tools: 'Claude Code',
    line: '接案者的報價單、請款單、勞報單',
    lead: '接案的人常常算不清楚實際會拿到多少。潮單先試算扣繳和二代健保，再直接產生三種單據。',
    points: ['可以從報價推實領，也可以從想拿的金額反推報價。', '身分證字號等資料只留在自己的瀏覽器。', '依民國 115 年的扣繳與補充保費規則計算。'],
    note: '還沒有正式上線。',
    images: [['guanchao-1', ...WIDE, '實領試算畫面'], ['guanchao-2', ...WIDE, '報價單編輯與預覽']],
  },
  {
    id: 'briefing', cat: 'service', title: '全球資訊大全', date: '2026.11', span: 4, tools: 'Claude Code',
    line: '每天早上的一份白話財經晨報',
    lead: '自動抓全球財經新聞和行情，整理成新手也看得懂的一頁。先講今天最重要的一件事，再用三分鐘講完重點。',
    points: ['一個按鈕完成抓取、整理與排版。', '過去每天的晨報都留著，可以回頭看。', '有淺色和暗夜兩種模式。'],
    note: '個人閱讀用，不是投資建議。',
    images: [['briefing-1', ...WIDE, '晨報首頁，列出當天重點']],
  },
  {
    id: 'culture', cat: 'service', title: '文化幣展演清單', date: '2026.12', tools: 'Codex',
    line: '146 筆台北與花蓮的展演，一次查完',
    lead: '想用完文化幣，又不想一個一個網站找，所以整理成一份可以搜尋和篩選的清單。',
    points: ['依地區、類型、日期與場館查詢。', '每一筆都連到官方售票或活動頁。', '查詢基準是 2026 年 12 月 2 日。'],
    images: [['culture-1', ...WIDE, '展演清單與篩選欄位']],
  },
  {
    id: 'digest', cat: 'service', title: '每日信箱重點', date: '2026.11', tools: 'Claude',
    line: '每天早上十點，把重要的信整理成一封',
    lead: '用 Google Apps Script 把前一天的信分成學校通知和重要信件，廣告只告訴我有幾封。',
    points: ['不使用 AI，規則清楚，也不花錢。', '信件內容不會離開自己的信箱。'],
    images: [],
  },

  // ── 影像 ─────────────────────────────
  {
    id: 'oddtown', cat: 'image', title: 'Odd Town', date: '2026.12', span: 4, tools: 'Codex、Blender', video: 'assets/video/odd-town.mp4',
    line: '說謊的人會飄起來的小鎮',
    lead: '30 秒的英文短篇動畫。在 Floatwell，說謊的人會飄到空中。鎮長一直站在地上，直到有個小孩看見他鞋底的鏈條。',
    points: ['場景、角色、動畫都由程式在 Blender 裡產生。', '配樂和音效是原創，旁白是電腦語音。', '做了兩種開場，比較哪一種更讓人想看下去。'],
    images: [['odd-1', 720, 1280, '穿紅色帽 T 的方塊人站在小鎮街上']],
  },
  {
    id: 'atlas', cat: 'image', title: 'World Atlas 100', date: '2026.11', span: 8, tools: 'Codex',
    line: '一百個地景，提煉成一百個符號',
    lead: '每張海報上半是真實的風景攝影，下半是從同一個地景抽出來的幾何符號。一共一百張。',
    points: ['上下嚴格各佔一半，1440 × 2560 像素。', '符號從輪廓、結構和負空間提煉，由 AI 生成。', '附可以搜尋的離線圖庫，逐張記錄攝影者與授權。'],
    note: '這裡展示的三張，照片是公有領域或 CC0：太魯閣峽谷、羚羊峽谷、吉薩金字塔。',
    images: [['atlas-0', 1800, 1014, '三張海報：太魯閣、羚羊峽谷、吉薩金字塔'], ['atlas-1', 900, 1600, '太魯閣峽谷海報'], ['atlas-2', 900, 1600, '羚羊峽谷海報'], ['atlas-3', 900, 1600, '吉薩金字塔海報']],
  },

  // ── 學習 ─────────────────────────────
  {
    id: 'handbook', cat: 'study', title: '學習手札', date: '2026.12', span: 5, tools: 'Codex', play: 'demo/handbook/',
    line: '段考前的作戰室',
    lead: '輸入考試日期和範圍，自動把每一章拆成理解、主動回想、練習、訂正四個步驟，再排進每天的空檔。',
    points: ['今日、行事曆、艾森豪矩陣、任務清單看的是同一份資料。', '整個 App 只有一個檔案，離線就能用。', '進度存在自己的瀏覽器，可以匯出備份。'],
    images: [['handbook-1', ...WIDE, '今日作戰室，深綠色側欄與讀書計畫'], ['handbook-2', ...WIDE, '艾森豪矩陣']],
  },
  {
    id: 'discrete', cat: 'study', title: '離散數學複習講義', date: '2026.11', span: 3, wood: 'walnut', tools: 'Codex',
    line: '兩天，從零開始讀完期末範圍',
    lead: '把 288 頁教材重新排成兩天的讀書路線：先會做，再求熟。每個單元照順序讀，卡住時知道該先放掉哪一段。',
    points: ['24 個複習單元，標出 A、B、C 三種優先順序。', '每一段寫明要花幾分鐘。', '另外寫了一份遞迴關係的白話筆記。'],
    images: [['discrete-1', 1182, 1258, '講義第一頁，列出兩天的讀書路線']],
  },
  {
    id: 'ccguide', cat: 'study', title: 'Claude Code 學習站', date: '2026.12', span: 4, tools: 'Codex',
    line: '把官方文件整理成初學者的路線',
    lead: '自己學 Claude Code 時做的中文筆記網站，從第一個專案到每天的工作流程。',
    points: ['10 章、54 個重點、42 個指令，附 45 份官方來源。', '收藏與進度記在瀏覽器裡。'],
    note: '個人整理，不是 Anthropic 的官方網站。',
    images: [['ccguide-1', ...WIDE, '學習總覽頁']],
  },
  {
    id: 'academic', cat: 'study', title: '學習航線', date: '2026.11', span: 6, tools: 'Codex',
    line: '先記下來，再決定什麼時候做',
    lead: '比學習手札早一點的嘗試。一個輸入框先收下所有事情，再決定怎麼安排。',
    points: ['今日任務、優先矩陣、時間區塊和學習紀錄四個頁面。', '做成可以安裝的網頁 App，離線也能開。', '沒有使用任何第三方套件。'],
    images: [['academic-1', ...WIDE, '今日任務頁，紫色調介面']],
  },
  {
    id: 'planner', cat: 'study', title: '段考行事曆概念圖', date: '2026.12', span: 6, wood: 'walnut', tools: 'ChatGPT',
    line: '讀書進度和生活排在同一張行事曆',
    lead: '段考範圍、吃飯、睡覺和社交都在同一張週曆上。先把想要的樣子畫出來，看看這個想法成不成立。',
    points: ['進度落後時會提出調整建議，確認後才套用。', '右側看得到段考倒數和每科完成多少。'],
    note: '這是概念圖，不是可以操作的 App。',
    images: [['planner-1', 1586, 992, '週行事曆概念圖，右側是段考倒數與進度']],
  },
  {
    id: 'reader', cat: 'study', title: '原文書閱讀器', date: '2026.10', tools: 'Claude Code',
    line: '滑鼠停在英文上，就浮出中文',
    lead: '讀英文課本時，不用在書和翻譯之間切換。停在一段文字上半秒，翻譯就出現在旁邊。',
    points: ['自動從 PDF 整理出章節目錄。', '翻過的段落會存起來，第二次不用再等。', '可以切回原始頁面，對照公式和圖。'],
    images: [],
  },
  {
    id: 'yt2obsidian', cat: 'study', title: 'yt2obsidian', date: '2026.10', tools: 'Claude Code',
    line: '把教學影片變成 Obsidian 筆記',
    lead: '貼上影片網址，自動產生有時間標記的重點、名詞表、複習題和心智圖，再分類放進筆記庫。',
    points: ['兩三小時的課程也能處理。', '專有名詞一律寫成「中文（English）」。'],
    images: [],
  },
  {
    id: 'lecture', cat: 'study', title: '課堂錄音轉筆記', date: '2026.11', tools: 'Codex',
    line: '錄音留在自己電腦，筆記可以對回時間',
    lead: '把 iPhone 的課堂錄音轉成逐字稿和複習稿。每一段都標了時間，可以選片段重聽、校對。',
    points: ['語音辨識在自己的電腦上執行。', '要不要用 AI 整理，每次由我決定。'],
    images: [],
  },
  {
    id: 'electronics', cat: 'study', title: '電子電路白話詳解', date: '2026.12', tools: 'Codex',
    line: '第四章到第五章，從零開始',
    lead: '為考試整理的講義，分成白話詳解和詳細解題兩種，寫給第一次讀這兩章的自己。',
    points: ['另外有一份只有題目的版本，可以自己先做一次。'],
    images: [],
  },
];
