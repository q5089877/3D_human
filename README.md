# 3D 人體痛點偵探與穴道按壓指南

以 **Three.js + 資料驅動 MVP 架構（JSON + ES Modules）** 建置的互動式 3D 人體痛點排查工具，協助一般人從「體感痛區」反推深層與遠端轉移痛兇手、定位按壓穴道，並提供對應的伸展與強化防復發運動。

## 專案結構

```text
├── index.html              # 主應用程式入口（方案 B：JSON + ES Modules）
├── 3d.html                 # 舊版單檔備份
├── data/                   # 純內容資料層（日常微調只需改這裡）
│   ├── config.json         # 模型 CDN 路徑與預設參數
│   ├── pain-zones.json     # 19 個白話痛區與嫌疑兇手關聯
│   ├── culprits.json       # 24 個高頻肇事肌群（自測、成因、按法、紅旗警訊）
│   ├── acupoints.json      # 23 個穴道 3D 表面吸附參數
│   ├── exercises.json      # 24 個零器材伸展／強化防復發動作
│   └── anatomy-zh.json     # 解剖名詞中譯對照與分區 Fallback
└── js/                     # 3D 引擎與 MVP 控制層
    ├── main.js
    ├── model.js            # JSON 載入、搜尋、啟動期資料完整性校驗
    ├── scene-view.js       # Three.js、材質池化、筋膜獨立層、3D 轉移痛虛線
    ├── hud-view.js         # 安全 DOM 渲染（防 XSS）
    └── presenter.js        # 狀態機與自動透視／轉鏡協調
```

## 本機啟動

因使用 `fetch('./data/*.json')`，請透過靜態伺服器啟動（勿直接雙擊 `file://` 開啟）：

```bash
# Python
python -m http.server 8080

# 或 Node.js
npx serve -l 8080 .
```

開啟 `http://localhost:8080` 即可使用，亦可直接部署至 **GitHub Pages**。
