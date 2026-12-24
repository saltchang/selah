# 設計系統

本文件定義 selah 的設計系統：元件清單、design token 與 client 的 route。來源是 selah-design（selah 的介面設計，不在本 repo）的原型。本 repo 不複製原型的檔案與資料。

設計系統以「之後能抽出成獨立的 library，給 selah 以外的產品使用」為前提，分成四個套件：

| 套件 | 位置 | 內容 | 可匯入 |
| --- | --- | --- | --- |
| `@selah/tokens` | `frontend/packages/tokens` | Design token 的 DTCG JSON、由它產生的 CSS，以及字型檔 | 無；產生 CSS 的程式只匯入 Node.js 與 Style Dictionary |
| `@selah/styles` | `frontend/packages/styles` | 元件的 CSS。`index.css` 是 `@selah/ui` 的元件的樣式，`domain.css` 是 `@selah/ui-domain` 的元件的樣式 | 無；CSS 讀 `@selah/tokens` 的 `tokens.css` 設定的變數，由使用它的頁面先載入 `tokens.css` |
| `@selah/ui` | `frontend/packages/ui` | 不屬於 selah 的 domain 的元件 | `@selah/tokens` 與 npm 上的外部套件，如 React Aria Components 與 starter 用到的套件；TanStack Router 與 Lingui 除外 |
| `@selah/ui-domain` | `frontend/packages/ui-domain` | 只對 selah 有意義的元件，如服事模式與曲庫 | `@selah/ui`、`@selah/tokens`、前端的 `domain` 與 npm 上的外部套件；TanStack Router 與 Lingui 除外 |

`@selah/tokens`、`@selah/styles` 與 `@selah/ui` 不匯入 selah 的其他套件。抽出設計系統時，這三個套件移到新的 repo 並發布。`@selah/ui-domain` 與 `@selah/styles` 的 `domain.css` 留在 selah。

不使用 React 的頁面載入 `tokens.css` 與 `index.css`，再寫上元件的 class 與 `data-*` 屬性，就顯示相同的元件。

## 規則

1. 畫面只用元件清單中的元件。分層的規則見[前端分層](architecture.md#前端分層)。Client 的 `ui` 寫原生的 `button`、`input`、`select` 或 `dialog`，或寫 Tailwind 的 arbitrary value 時，`pnpm lint` 失敗。Client 的 `ui` 也不寫 CSS 檔或 `style` prop。
2. 一種互動模式只有一個元件。外觀的差異以元件的 variant 表示。
3. 只有一個畫面使用的組合留在該畫面的程式碼，不進 `@selah/ui` 或 `@selah/ui-domain`。[原型樣式的對照](#原型樣式的對照)標出這些組合屬於哪一個畫面。
4. 需要元件清單沒有的元件時，同一個 PR 把它加進元件清單、加上 story，並改本文件。
5. 元件的樣式只寫在 `@selah/styles`。它的 CSS 只用 [design token](#design-token) 設定顏色、字級、間距、圓角、陰影與動態效果。`pnpm lint` 檢查這一條：
   - `@selah/styles` 的 CSS 寫死顏色、長度或時間，或以 `var()` 讀不存在的 token 時，lint 失敗。`letter-spacing` 的 `em`、百分比與 viewport 的單位除外。CSS 的系統色只用在 `forced-colors`。
   - `@media` 的寬度與每個 `breakpoint` token 的值都不同時，lint 失敗。CSS 的 `@media` 不能讀變數，所以寫出 token 的值。
   - `@selah/ui` 與 `@selah/ui-domain` 的元件寫 `selah-` 以外的 class、以變數傳入 `className`，或寫 CSS 檔或 `style` prop 時，lint 失敗。
   - 元件以 class 指定它是哪個元件，以 `data-*` 屬性指定 variant 與狀態，如 `<button class="selah-button" data-variant="primary">`。React Aria Components 設定狀態的屬性，如 `data-hovered`。
6. 每個互動元件的觸控目標至少 44 × 44 CSS pixel。外觀小於 44 px 的元件以透明的點擊範圍補足。
7. 元件不含資料存取與 route。`@selah/ui` 的連結經 React Aria Components 的 `RouterProvider` 導覽，不匯入 TanStack Router。
8. `@selah/ui` 與 `@selah/ui-domain` 的元件不含要翻譯的文字：標籤與訊息由使用它的畫面以 props 傳入。React Aria Components 內建的螢幕報讀文字依 `@selah/ui` 的 `I18nProvider` 的語系顯示，畫面不直接使用 React Aria Components 的 `I18nProvider`。元件 story 的範例文字以 `@selah/ui/storyText` 的 `text(正體中文, 英文)` 寫出兩種語言。Story 的畫面只有歌名、人名、和弦或數字等不翻譯的文字時，在該 story 或 `meta` 的 `tags` 直接寫 `untranslated`，因為 Storybook 的 index 不讀展開語法帶入的 tag。
9. 每個套件在自己的 `package.json` 宣告它匯入的套件，並只以 `exports` 讓其他套件匯入。套件不以相對路徑匯入套件外的檔案。

## 六種畫面

每個頁面在下表的六種畫面都不跑版。範圍是不跑版的極限，代表尺寸是設計與審查時看的尺寸。

| 畫面 | 範圍 | 代表尺寸 |
| --- | --- | --- |
| 手機直放 | 寬 320–599 px | 390 × 844 |
| 手機橫放 | 高度低於 480 px | 844 × 390 |
| 平板直放 | 寬 600–839 px | 820 × 1180 |
| 平板橫放 | 寬 840–1199 px | 1180 × 820 |
| 桌機小 | 寬 1200–1599 px | 1440 × 900 |
| 桌機大 | 寬 1600–2560 px | 2560 × 1440 |

下列三處使用這六種畫面：

- Storybook 的 Board 頁面在一張畫布上以代表尺寸排出每個頁面的 story，也排出每個元件的 story。有 tag `!dev` 的 story 不在 Board 上。
- `ui-check` 在每種畫面最窄與最寬的尺寸，以淺色與深色主題對每個頁面的 story 截圖。手機橫放的範圍只限制高度，所以它的截圖用 568 × 320 與 956 × 440。
- CI 另外在 320 px 到 2560 px 之間每 16 px 檢查每個頁面的 story。頁面需要左右捲動時，檢查失敗。

`apps/web` 的每個 route 對應一個頁面的 story。新增 route 而沒有加上 story 時，型別檢查失敗。

## 元件清單

「起點」欄的值：

- **starter**：從 React Aria 官方的 Tailwind starter（`adobe/react-spectrum` 的 `starters/tailwind`，Apache-2.0）複製同名的元件，再改用 selah 的 design token。
- **手寫**：starter 沒有對應的元件。以 React Aria Components 或 React Aria 的 hook 寫成。
- **組合**：以本清單的其他元件組成。

「取代的原型樣式」欄寫原型的 CSS class 前綴，`*` 表示該前綴的所有 element。

Logo、ServiceChrome、ServiceProgress、LyricSection 與 LibraryPicker 放在 `@selah/ui-domain`，其餘的元件放在 `@selah/ui`。

### 骨架

| 元件 | 用途 | 取代的原型樣式 | 起點 | Issue |
| --- | --- | --- | --- | --- |
| Button | 按鈕。Variant：`primary`、`secondary`、`ghost`、`danger`、`danger-text`、`icon`、`icon-square`、`floating`、`floating-card`、`floating-icon`、`chip`、`dashed`、`dashed-large`、`dashed-icon`、`dashed-row`。新增一個項目的按鈕用 `dashed` 開頭的 variant | `.selah-btn`、`.selah-btn--primary`、`.selah-btn--ghost`、`.selah-btn--icon`、`.selah-btn--sm`、`.selah-btn--icon-only`、首頁的「歌單」浮動按鈕、`selah-fbar__chip*`、`selah-pdf-toolbar > button`、`selah-pld__format-pill` | starter | #101 |
| Icon | 以 Lucide 的圖示顯示一個圖示，線寬 1.5。尺寸是 14、16 或 20 px。顏色與文字相同，或以 tone 指定 `gold` | 原型的 inline SVG 與 Unicode 符號圖示（如 `◇`、`✉`、`◉`、`▶`） | 手寫 | #101 |

### 動作與表單

| 元件 | 用途 | 取代的原型樣式 | 起點 | Issue |
| --- | --- | --- | --- | --- |
| Link | 文字連結。Variant：`inline`、`plain`、`chip`。`plain` 沒有底線，單獨放在區塊的標題旁。`chip` 以 `aria-current` 標示目前的項目 | `selah-staff-pdf-foot a`、`selah-adm-card__link`、`selah-results__see-more`、`selah-version-page__crumb-link`、`selah-lyric-nav__chip`、`selah-pld__version-pill`、`selah-alb__version-pill` | starter | #103 |
| ToggleButton | 開或關一個狀態，如收藏與服事模式的明暗。Variant：`outlined`、`plain`、`square` | `FavoriteButton`、`selah-pls-svc__chrome-toggle` | starter | #103 |
| Form | 表單與欄位的標籤、說明、必填標示與錯誤訊息 | `selah-ans__form`、`selah-ans__field`、`selah-ans__label`、`selah-ans__hint`、`selah-ans__req`、`selah-ans__optional`、`selah-ans__row`、`selah-ans__grid`、`selah-ans__quad`、`selah-am-invite__field`、`selah-am-invite__hint`、`selah-ar-confirm__label` | starter（Form 與 Field） | #103 |
| TextField | 單行與多行的文字欄位。年份也用它，因為不合法的輸入要留在欄位中並顯示錯誤 | `selah-sd__edit-input`、`selah-sd__hero-title-input`、`selah-sd__hero-sub-input`、`selah-vd__edit-input`、`selah-vd__lyric-edit-body`、`selah-vd__res-edit-url`、`selah-alb__edit-input`、`selah-ans__input`、`selah-plc__input`、`selah-am-invite__field input`、`selah-ar-confirm__input`、`selah-ar-d__compose-input`、`selah-sd__comment-compose-input` | starter | #103 |
| SearchField | 篩選目前列表的搜尋欄位 | `selah-am__search-input`、`selah-ar__search*`、`selah-libp__search`、`selah-libp__input`、`selah-libp__clear` | starter | #103 |
| SearchBox | 搜尋曲庫的大型輸入框，輸入時依類別列出建議。成員可以選一個建議，或送出搜尋字串。1,200 px 以上在輸入框下方顯示建議，較窄時輸入框與建議佔滿畫面 | `selah-search-pill*`、`selah-pill-wrap`、`selah-pill-kbd`、`selah-search-dropdown*`、`selah-suggest-list`、`selah-suggest-row*`、`selah-search-overlay`、`selah-search-overlay__body` | 組合（SearchField、Option、Button） | #119 |
| ComboBox | 輸入時列出建議並選取一項 | 原型沒有 | starter | #103 |
| Select | 從固定的選項選一項 | `selah-vd__edit-select`、`selah-ans__select`、`selah-am__role-select` | starter | #103 |
| DeferredSelect | 關閉的 Select。成員開啟它時，client 才載入 Select 與選項的程式碼。用在每個畫面都有、但成員很少開啟的選單，如頁尾的語言 | 原型沒有 | 組合（Select） | #121 |
| RadioGroup | 從少數選項選一項。Variant：`list`、`segmented` | `selah-ans__seg*`、`selah-vd__report-kind*`、`selah-svc__settings-grp`、`selah-pls__tab*` 以外的分段按鈕 | starter | #103 |
| CheckboxGroup | 從一組選項選多項 | `selah-fbar__opt*`、`selah-am-invite` 的服事角色 | starter（Checkbox 與 CheckboxGroup） | #103 |
| NumberField | 輸入一個數字，如編號與 BPM | `selah-ans__input` 的數字欄位、`selah-vd__edit-input` 的 BPM 欄位 | starter | #103 |
| Slider | 以拖曳選一個值或範圍，如 BPM 範圍與樂譜的縮放。Variant：`default`、`compact`（放在工具列，標籤只給螢幕閱讀器） | `selah-fbar__bpm*`、`selah-pdf-toolbar__slider` | starter | #103 |
| TagField | 加入與移除一組自行輸入的標籤。作品詳情的主題用 ComboBox，因為成員要從既有的主題選擇 | `selah-sd__themes`、`selah-sd__theme*`、`selah-ans__themes`、`selah-ans__theme*` | starter（TokenField） | #103 |
| DropZone | 以拖放或選檔加入檔案，並列出與移除選到的檔案。Variant：`block`、`inline` | `selah-drop*`、`selah-drop--inline`、`selah-ans__drop*`、`selah-ans__file*` | starter | #103 |
| EditBar | 編輯態固定在底部的列：狀態、取消與完成 | `selah-edit-bar*`、`selah-ans__bar*` | 手寫 | #103 |

### 浮層與回饋

| 元件 | 用途 | 取代的原型樣式 | 起點 | Issue |
| --- | --- | --- | --- | --- |
| Dialog | 置中的 modal dialog，如邀請成員與從曲庫挑選。標題上方可以有小標。Size：`md`、`lg`。標題的 size：`sm`、`md`、`lg` | `selah-am-invite__card`、`selah-am-invite__title`、`selah-am-invite__actions`、`selah-libp`（768 px 以上） | starter（Dialog 與 Modal） | #104 |
| AlertDialog | 確認一個操作。Variant：`default`、`danger` | `AdminConfirmDialog`、`SelahConfirm`、`selah-ar-confirm*` | starter | #104 |
| Sheet | 從畫面邊緣滑入的面板。Position：`bottom`、`right`、`panel`（DetailLayout 的 side panel）。`right` 可以把標題只給螢幕閱讀器 | `selah-vd__sheet*`、`selah-plc__sheet*`、`selah-plc__backdrop`、`selah-plc__grip`、`selah-fbar__sheet*`、`selah-fbar__scrim`、`selah-alb__picker*`、`selah-libp__scrim`、`selah-libp__handle`、`selah-home__user-root`、`selah-home__user-backdrop`、`selah-home__user-drawer*` | starter | #104 |
| Popover | 依附在觸發元件旁的浮層 | `selah-fbar__pop*` | starter | #104 |
| Menu | 一組操作的選單 | `selah-am__menu*`、`selah-vd__open-popover*`、`selah-pdf-toolbar__preset*`、`selah-home__user-drawer-item` 的選單項目 | starter | #104 |
| Toast | 不移動 focus 的短暫通知 | `selah-adm__flash*`、`selah-vd__share-copy` 的「已複製」、`selah-alb` 的 `role="status"` 訊息 | starter | #104 |
| Banner | 畫面頂端或區塊內的持續提示。Tone：`info`、`warning`、`danger`。Variant `bar` 橫跨畫面，放在頂端列的下方，例如編輯中的提示 | `selah-sd__editing-banner`、`selah-vd__editing-banner`、`selah-alb__editing-banner`、`selah-sd__interpret-caution*`、離線的狀態列 | 手寫 | #104 |
| StateView | 區塊的載入中、空、錯誤與完成的狀態。Variant：`section`、`row`、`page`。`row` 是虛線框的橫列，取代很短的列表。`page` 是整個畫面的狀態，例如搜尋沒有結果。圖示可以換成 Icon 或 Logo | `selah-search-empty*`、`selah-results__empty`、`selah-ar__empty*`、`selah-pls__empty*`、`selah-am__empty`、`selah-am__invites-empty`、`selah-sd__empty`、`selah-ana__empty`、`selah-ana-prev__empty`、`selah-ans-done*`、`selah-vd__report-done*` | 手寫 | #104 |

原型沒有載入中與錯誤的樣式。StateView 加上它們，因為 #110 到 #127 的每個畫面都要顯示載入中、錯誤與空狀態。

### 導覽與資料顯示

| 元件 | 用途 | 取代的原型樣式 | 起點 | Issue |
| --- | --- | --- | --- | --- |
| Tabs | 切換同一區塊的內容。Variant：`underline`、`segmented`。`underline` 的金色底線與文字同寬，第一個分頁的文字與下方的內容對齊 | `selah-sd__tabs`、`selah-sd__tab`、`selah-pls__tabs`、`selah-pls__tab*`、`selah-ar__tabs`、`selah-ar__tab*`、`selah-score-page__formats`、`selah-score-page__format` | starter | #105 |
| ChipGroup | 以 chip 選一項或多項，如篩選條件。Variant：`solid`、`dashed` | `.selah-chip`、`.selah-chip--active`、`.selah-chip--ghost`、`selah-home__quick-filters*`、`selah-results__filters`、`selah-results__filter*` | starter（TagGroup） | #105 |
| Badge | 不可互動的計數或狀態標籤。Tone：`neutral`、`outline`、`plain`、`gold`、`gold-soft`、`success`、`danger`、`danger-soft`。`gold` 與 `gold-soft` 的文字用 `gold-text` | `selah-ar__row-pill`、`selah-ar-d__status-pill`、`selah-adm__rail-badge`、`selah-pls__tab-count`、`selah-ar__tab-n`、`selah-result__hit-tag`、`selah-sd__interpret-chip`、`selah-fbar__chip-badge`、`selah-results__filter-count`、`selah-am__skill*`、`selah-am__person-tag`、`selah-ans-prev__theme*`、`selah-pld__format-pill.is-readonly` | 手寫 | #105 |
| Card | 卡片的容器。Variant：`static`、`pressable`。背景是 `card` 或 `paper`。內容含有延伸到邊緣的列時，用 `padding="none"` | `.selah-card`、`selah-adm-card*`、`selah-ans__card*`、`selah-pls__card` 的外框、`selah-result` 的外框 | 手寫 | #105 |
| GridList | 可選取、可捲動的列表，以 virtualization 顯示大量的列。Variant：`framed`、`dashed`、`plain`、`inset`、`master`。`dashed` 與 `plain` 沒有外框，`inset` 貼齊 Card 的左右邊。`master` 放在選取項目的內容旁，以金色直線標示選取的列 | `.selah-row`、`selah-home__songrow*`、`selah-home__recent-row`、`selah-sd__version*`、`selah-sd__related-*`、`selah-vd__appears-*`、`selah-alb__row*`、`selah-ana__row*`、`selah-libp__list`、`selah-libp__songrow*`、`selah-libp__verrow`、`selah-ar__list*`、`selah-ar__row*`、`selah-result__version`、`selah-result__version-*` | starter | #105 |
| Disclosure | 展開與收合一個區塊，如依語言分組的版本 | `selah-result__lang-row`、`selah-libp__song-head`、`selah-libp__caret`、`selah-libp__versions`、`selah-sd__lang-row` | starter（Disclosure 與 DisclosureGroup） | #105 |
| Breadcrumbs | 目前畫面在階層中的位置。Variant：`plain`、`underlined`。`underlined` 的上一層一直有底線 | `selah-page__crumb`、`selah-adm__crumb*` | starter | #105 |
| Highlight | 以金色細底線與粗體標出符合搜尋的文字 | `.selah-hit`、`Highlight`、`HighlightFragment`、`selah-result__hit` | 手寫 | #105 |
| Avatar | 成員的頭像或名字的第一個字。Size：22、32、36、40 px。Tone `ink` 標示登入的成員與作者，其他的 tone 讓人分辨一份名單中的成員 | `selah-home__avatar*`、`selah-pls__card-avatar`、`selah-pld__avatar*`、`selah-am__avatar`、`selah-sd__comment-avatar`、`selah-results__person-avatar` | 手寫 | #105 |
| Thumbnail | 方形或圓形的預留圖，圖示或一個字與色調由使用它的畫面以 props 傳入。Size：32、36、44、76 px，以及專輯封面的 132 至 180 px。selah 以它顯示作品、專輯、人物與版本 | `SuggestPlaceholder`、`selah-suggest-ph`、`selah-results__album-cover`、`selah-alb__cover`、`selah-ana-prev__cover`、`selah-sd__version-thumb`、`selah-ans-prev__ver-thumb`、`selah-vd__appears-cover`、`selah-pls-svc__sb-thumb`、`VersionTypeIcon` | 手寫 | #105 |
| QrCode | 以 QR code 顯示一段文字，讓另一個裝置的相機讀取。深色模式中也是淺底深色，因為部分相機讀不到反色的 QR code | 原型沒有 | 手寫 | #123 |
| Separator | 分隔線。Variant：`line`、`ornament`。`ornament` 的中間是花形符號 | `.selah-rule`、`Ornament`、`selah-home__ornament`、`selah-ans-prev__divider`、`selah-ana-prev__divider`、`selah-pdf-toolbar__sep` | starter | #105 |
| SectionHeading | 區塊的標題與 eyebrow 標籤。Size：`title`、`label`。`label` 的標題與 eyebrow 的外觀相同，用在內容比標題重要的區塊 | `.selah-eyebrow`、各畫面的 `__eyebrow`、`selah-home__section-head`、`selah-results__section-head`、`selah-results__section-hint`、`selah-sd__section-h*`、`selah-vd__section-h*` | 手寫 | #105 |
| Logo | selah 的標誌與字標。字標的尺寸：`md`、`sm` | `SelahMark`、`SelahWordmark` | 手寫 | #105 |
| Kbd | 鍵盤按鍵的提示 | `selah-pill-kbd`、`selah-search-dropdown__hint` | 手寫 | #105 |

### 版面

| 元件 | 用途 | 取代的原型樣式 | 起點 | Issue |
| --- | --- | --- | --- | --- |
| AppShell | 每個畫面的外框：紙質背景、頂端列、離線的狀態列。頂端列的標誌由使用它的畫面以 props 傳入 | `.selah-paper`、`.selah`、`selah-home__topbar`、`selah-home__nav` | 手寫 | #132 |
| PageBar | 畫面頂端的列：返回、Breadcrumbs 與操作 | `selah-page__bar`、`selah-alb__bar*`、`selah-pld__bar*`、`selah-pls__bar`、`selah-score-page__bar`、`selah-results__header*`、`selah-results__back`、`selah-search-overlay__bar`、`selah-search-overlay__back` | 手寫 | #132 |
| DetailLayout | 作品、版本等一筆資料的版面：640 px 以上從列表開啟時在 side panel 顯示，直接開啟網址時以全頁顯示 | `selah-panel-*`、`selah-page`、`selah-page__container`、`selah-page__sheet` | 組合（Sheet、PageBar、EditBar、AlertDialog） | #132 |

### 歌單與服事模式

| 元件 | 用途 | 取代的原型樣式 | 起點 | Issue |
| --- | --- | --- | --- | --- |
| SortableList | 以拖曳或鍵盤調整順序的列表。Variant 與 GridList 相同 | `DragList`、`selah-pld__list`、`selah-pld__row*`、`selah-pld__handle`、`selah-pld__num`、`selah-alb__row-edit-tools`、`selah-alb__row-icon-btn`、`selah-ana__tools` | 組合（GridList 加 React Aria 的拖放） | #107 |
| SwipePager | 以左右滑動，或在頁面標記上按方向鍵，切換項目。頁面標記可以隱藏。畫面改變目前的項目時，可以不捲動就切換 | `selah-pls-svc__viewport`、`selah-pls-svc__track`、`selah-pls-svc__slide` | 手寫 | #107 |
| ServiceChrome | 服事模式的控制列，浮在歌詞或樂譜上，不操作 4 秒後隱藏。畫面窄或直放時，置中的標題自成一列。標題也可以靠左 | `selah-svc__chrome*`、`selah-svc__nav`、`selah-svc__foot`、`selah-svc__settings*`、`selah-pls-svc__chrome*`、`selah-pls-svc__controls`、`selah-pls-svc__cluster`、`selah-pls-svc__btn`、`selah-pls-svc__nav-arrow*`、`selah-pls-svc__foot*`、`selah-pls-svc__title-block`、`selah-pls-svc__eyebrow`、`selah-pls-svc__title`、`selah-pls-svc__sub` | 手寫 | #107 |
| ServiceProgress | 服事模式中目前的位置。Variant：`bar`、`segments`。同一個檔案的 ServiceCounter 以數字顯示位置與總數，可以和進度條分開放 | `selah-svc__progress*`、`selah-pls-svc__progress*`、`selah-pls-svc__counter` | starter（ProgressBar） | #107 |
| LyricSection | 歌詞的一個段落：標籤、文字與和弦。Size：`page`、`score`、`service`。服事模式的字級有 `md`、`lg` 與 `xl` | `selah-lyric-sec*`、`selah-chord-sec*`、`selah-svc__sec*`、`selah-pls-svc__sec*`、`selah-pls-svc__chord-row`、`selah-svc__chord-row`、`selah-vd__lyric-sec`、`selah-vd__lyric-label`、`selah-vd__lyric-line` | 手寫 | #107 |
| ZoomToolbar | 樂譜閱讀器的縮放：符合寬度、符合頁面、滑桿與預設比例 | `selah-pdf-toolbar*` | 組合（Button、Slider、Menu） | #107 |

### 管理與回饋

| 元件 | 用途 | 取代的原型樣式 | 起點 | Issue |
| --- | --- | --- | --- | --- |
| ManageLayout | 管理用畫面的版面：1,200 px 以上顯示側邊的導覽，較窄時收進選單。導覽的項目，以及導覽頂部與底部的內容，由使用它的畫面傳入。selah 以它顯示後台、編輯者管理曲庫與回報收件匣，#108 的「後台版面」指它 | `selah-adm`、`selah-adm__rail*`、`selah-adm__main`、`selah-adm__topbar`、`selah-adm__utility`、`selah-adm__role*`、`selah-adm__env`、`selah-adm__content` | 手寫 | #108 |
| DataTable | 可排序、可在儲存格之間以鍵盤移動的資料表；640 px 以下改以列表顯示。Variant：`framed`、`plain`。`plain` 沒有外框，與標題放在同一張 Card 中 | `selah-am__table*`、`selah-am__actions-cell`、`selah-am__person*`、`selah-am__email`、`selah-am__lastactive`、`selah-adm-lib*` | starter（Table） | #108 |
| CommentThread | 一串留言與輸入新留言的欄位。欄位在留言之後或之前。留言之間可以有處理紀錄，每則留言可以有操作的按鈕。Command 或 Control 加 Enter 送出留言 | `selah-sd__comment*`、`selah-ar-d__thread*`、`selah-ar-d__compose*` | 組合（Avatar、TextField、Button） | #108 |
| ActivityList | 依時間排列的事件。每一列的開頭是圓框中的圖示，或事件類別的 Badge | `selah-adm-activity*`、`selah-sd__timeline*`、`selah-adm-report*` | 手寫 | #108 |
| StatCard | 一個指標的數字、標籤與變化。需要成員注意的變化用金色 | `selah-adm-stat*`、`selah-am__dist*`、`selah-am__count` | 組合（Card） | #108 |
| LibraryPicker | 從曲庫搜尋並挑選作品或版本 | `LibraryPicker`、`selah-libp`（`selah-libp__head`、`selah-libp__title`、`selah-libp__sub`、`selah-libp__close`、`selah-libp__foot`、`selah-libp__count`、`selah-libp__empty`、`selah-libp__song`、`selah-libp__song-meta`、`selah-libp__song-title`、`selah-libp__lang*`、`selah-libp__ver*`）、`AnaPickerOverlay` | 組合（Dialog、Sheet、SearchField、GridList、Disclosure） | #108 |

## 原型樣式的對照

[元件清單](#元件清單)列出對應到元件的原型樣式。下表列出其餘的樣式，每一組只屬於一個畫面，不進 `@selah/ui` 或 `@selah/ui-domain`。

| 原型樣式 | 畫面 |
| --- | --- |
| `selah-home`、`selah-home__hero`、`selah-home__verse*`、`selah-quote`、`selah-home__search*`、`selah-home__featured*`、`selah-home__playlist*`、`selah-home__recent-list`、`selah-home__recent-tile`、`selah-home__recent-title`、`selah-home__recent-sub`、`selah-home__recent-when`、`selah-home__sections`、`selah-home__footer-quote`、`selah-home__user-drawer-head`、`selah-home__user-drawer-rule`、`selah-home__avatars` 的排列 | 首頁 |
| `selah-search-empty__theme-grid` | 搜尋 |
| `selah-results`、`selah-results__body`、`selah-results__count`、`selah-results__pill-slot`、`selah-results__header-inner`、`selah-results__header-spacer`、`selah-results__section`、`selah-results__songs`、`selah-results__album*`、`selah-results__people-grid`、`selah-results__person*`、`selah-results__theme*`、`selah-results__lyric*`、`selah-results__scripture*`、`selah-results__playlist*`、`selah-result`、`selah-result__head`、`selah-result__title*`、`selah-result__titles`、`selah-result__subtitle`、`selah-result__meta`、`selah-result__themes`、`selah-result__actions`、`selah-result__cta-row`、`selah-result__versions`、`selah-fav*` | 搜尋的結果 |
| `selah-fbar`、`selah-fbar__rail`、`selah-fbar__chips`、`selah-fbar__eyebrow`、`selah-fbar__reset`、`selah-fbar__active*` | 搜尋的進階篩選 |
| `selah-sd`、`selah-sd__hero*`、`selah-sd__bg-*`、`selah-sd__verse*`、`selah-sd__interpret`、`selah-sd__interpret-row`、`selah-sd__interpret-label`、`selah-sd__interpret-chips`、`selah-sd__interpret-mood`、`selah-sd__interpret-tips`、`selah-sd__note-*`、`selah-sd__lang-name`、`selah-sd__lang-count`、`selah-sd__edit-entry`、`selah-sd__edit-add`、`selah-sd__edit-x`、`selah-sd__section` | 作品詳情 |
| `selah-vd`、`selah-vd__hero*`、`selah-vd__keypill`、`selah-vd__actions`、`selah-vd__appears`、`selah-vd__copyright`、`selah-vd__res-*`、`selah-vd__share-*`、`selah-vd__report-note`、`selah-vd__lyric-edit`、`selah-vd__lyric-edit-head`、`selah-vd__edit-entry`、`selah-vd__edit-add`、`selah-vd__edit-x`、`selah-vd__section` | 版本詳情 |
| `selah-score-page`、`selah-score-page__sheet*`、`selah-score-page__title*`、`selah-score-page__eyebrow`、`selah-score-page__controls`、`selah-score-page__footer`、`selah-score-page__page`、`selah-score-page__transpose`、`selah-score-page__t-*`、`selah-staff-pdf*`、`selah-pdf-viewer*`、`selah-lyric-nav` | 樂譜頁 |
| `selah-svc`、`selah-svc__stage`、`selah-svc__staff-wrap`、`selah-svc__title-block`、`selah-svc__title`、`selah-svc__eyebrow`、`selah-svc__chrome-meta` | 單一版本的服事模式 |
| `selah-pls-svc`、`selah-pls-svc__stage`、`selah-pls-svc__staff-wrap`、`selah-pls-svc__text-scroll`、`selah-pls-svc__sidebar`、`selah-pls-svc__sb-*` | 歌單的服事模式 |
| `selah-pls`、`selah-pls__container`、`selah-pls__grid`、`selah-pls__card-*`、`selah-pls__fab` | 歌單列表 |
| `selah-pld`、`selah-pld__container`、`selah-pld__hero*`、`selah-pld__settings*`、`selah-pld__songs*`、`selah-pld__add-row`、`selah-pld__detail-row`、`selah-pld__title`、`selah-pld__sub` | 歌單詳情 |
| `selah-plc`、`selah-plc__title`、`selah-plc__eyebrow`、`selah-plc__label`、`selah-plc__hint`、`selah-plc__actions` | 建立歌單 |
| `selah-alb`、`selah-alb__container`、`selah-alb__hero*`、`selah-alb__title`、`selah-alb__sub`、`selah-alb__artist`、`selah-alb__meta*`、`selah-alb__eyebrow`、`selah-alb__num`、`selah-alb__list`、`selah-alb__tracks*`、`selah-alb__add-track`、`selah-alb__detail-row`、`selah-alb__row-missing` | 專輯詳情 |
| `selah-adm-dash*`、`selah-adm-shortcut*`、`selah-adm-shortcuts`、`selah-adm-reports`、`selah-adm-eyebrow` | 後台的 dashboard |
| `selah-ans`、`selah-ans__head`、`selah-ans__title`、`selah-ans__sub`、`selah-ans__preview*`、`selah-ans-prev*`、`selah-ans-eyebrow-faint` | 新增作品 |
| `selah-ana`、`selah-ana__add`、`selah-ana__icon`、`selah-ana__list`、`selah-ana__num`、`selah-ana-prev*` | 新增專輯 |
| `selah-ar`、`selah-ar__head*`、`selah-ar__title`、`selah-ar__sub`、`selah-ar__split`、`selah-ar__detail`、`selah-ar__filters`、`selah-ar__chips`、`selah-ar__kind`、`selah-ar__when`、`selah-ar-d`、`selah-ar-d__head*`、`selah-ar-d__body`、`selah-ar-d__target`、`selah-ar-d__by`、`selah-ar-d__when`、`selah-ar-d__actions*`、`selah-ar-confirm__seal`、`selah-ar-confirm__danger` | 回報收件匣 |
| `selah-am`、`selah-am__head`、`selah-am__title`、`selah-am__sub`、`selah-am__filters`、`selah-am__legend*`、`selah-am__invite*`、`selah-am__invites*`、`selah-am__table-wrap` | 成員頁 |

下列原型樣式不屬於任何畫面：

- `selah-sr-only` 改用 `@selah/styles` 的 `selah-visually-hidden`。
- `selah-scroll` 改成 AppShell 的全域樣式。
- `selah-fade-in`、`selah-slide-up` 與 `selah-overlay-in` 改成 Dialog、Sheet、Popover 與 Toast 的進場效果，以[動態效果](#動態效果)的 token 定義。
- `selah-staff` 以五線譜畫出以文字儲存的和弦。這項功能不做，見[原型有而 domain model 沒有的功能](#原型有而-domain-model-沒有的功能)。

## 外觀相近的樣式

原型中下列各組的樣式處理同一種互動，外觀卻不同。每一組只保留一個，元件依保留的樣式建立。「保留」欄是 AI 的提案，需求方在 #100 的 Gate 確認。

| 樣式的組 | 原型中的差異 | 保留 |
| --- | --- | --- |
| 按鈕的高度 | `.selah-btn` 44 px；`.selah-btn--sm` 與 `.selah-chip` 36 px；`selah-pdf-toolbar` 的按鈕 32 px | 44 px。小於 44 px 的外觀以透明的點擊範圍補足 |
| Bottom sheet | 背景是 `paper` 或 `card`；上方圓角 16 或 18 px；768 px 以上變成圓角 12、14 或 16 px 的 dialog | `selah-vd__sheet`：`paper` 背景、上方圓角 16 px、有拖曳把手；768 px 以上改以 Dialog 顯示 |
| 置中的 dialog | `selah-ar-confirm__card` 與 `selah-am-invite__card` 圓角 14 px；`selah-plc__sheet` 圓角 12 px；`selah-libp` 圓角 14 px | `selah-ar-confirm__card`：`card` 背景、圓角 14 px |
| 文字欄位 | `selah-sd__edit-input` 等是 `card` 背景、高 38 px；`selah-ans__input` 是 `paper` 背景、高 40 px | `selah-sd__edit-input` 的外觀，高 44 px |
| 列表的搜尋欄位 | `selah-am__search-input` 與 `selah-ar__search-input` 是高 38 px 的膠囊；`selah-libp__input` 沒有邊框 | `selah-am__search-input` 的外觀，高 44 px |
| 分段的選項與分頁 | `selah-pls__tab` 圓角 6 px、高 40 px；`selah-ar__tab` 圓角 999 px、高 32 px；`selah-score-page__format` 圓角 4 px、高 38 px；`selah-ans__seg` 有 `paper` 底的軌道 | `selah-ans__seg`：軌道圓角 8 px，選項圓角 6 px，高 44 px |
| 選單 | `selah-am__menu-pop` 是 `card` 背景、圓角 8 px；`selah-vd__open-popover` 是 `paper` 背景、圓角 6 px；`selah-pdf-toolbar__preset-menu` 是半透明背景 | `selah-am__menu-pop` |
| 編輯態的底部列 | `selah-edit-bar` 是 `paper` 背景加陰影；`selah-ans__bar` 是半透明背景加 blur | `selah-edit-bar` |
| 檔案拖放區 | `selah-drop` 與 `selah-ans__drop` | `selah-drop` |
| 畫面頂端的列 | `selah-page__bar`、`selah-alb__bar`、`selah-pld__bar`、`selah-pls__bar`、`selah-score-page__bar`、`selah-results__header` 與 `selah-search-overlay__bar` 的高度與間距各不同 | `selah-page__bar` |
| 服事模式 | `selah-svc`（單一版本）與 `selah-pls-svc`（歌單）的控制列、進度與段落各有一套 | `selah-pls-svc` |
| 版本的 pill | `selah-pld__version-pill` 與 `selah-alb__version-pill` | 兩者相同，合併成 Link 的 `chip` |
| 狀態與計數的標籤 | `selah-ar__row-pill`、`selah-ar-d__status-pill`、`selah-adm__rail-badge` 與分頁的計數的字級是 10 到 12 px，內距各不同 | Badge：字級 `fs-3xs`（12 px），圓角 999 px |
| 留言串 | `selah-sd__comment`（作品的評論）與 `selah-ar-d__thread`（問題回報的內部備註） | `selah-sd__comment` |
| 依時間排列的事件 | `selah-sd__timeline`（有直線與圓點）與 `selah-adm-activity`（列表） | `selah-adm-activity` |
| 空狀態 | `selah-ar__empty` 有圖示、標題與說明；`selah-sd__empty` 等只有一行文字 | `selah-ar__empty` |
| Focus 的外框 | `:focus-visible` 是 2 px 的 `ember` 外框；編輯欄位的 focus 是金色細邊加 14% 金色光暈 | 2 px 的 `focus` 外框，與元件距離 2 px |
| 資源的圖示 | `selah-vd__res-icon` 以紅、綠、橘、紫等顏色區分資源的種類 | 以 Icon 區分種類，顏色只用 `ink-mute` |
| 只在 hover 顯示的提示 | `selah-pdf-viewer__hint` 只在滑鼠移上時顯示 | 不保留。觸控裝置看不到它 |

## Design token

Design token 的唯一來源是 `@selah/tokens` 的 DTCG JSON（W3C Design Tokens Community Group 的格式）。建置步驟從它產生 CSS 變數與 Tailwind CSS 4 的 `@theme`，對比檢查也讀它。Token 分兩層：

- **Base token**：色階與尺寸的原始值，依色相與階層命名，如 `navy-900`。元件不直接使用 base token。
- **Semantic token**：本節各表的 token，如 `ink` 與 `paper`。它以 DTCG 的 alias 指向 base token。淺色與深色主題各是一組 semantic token 對 base token 的對應。

另一個產品使用設計系統時，換掉 base token 或 semantic token 的對應，元件不必修改。#101 依本節的值建立 base token。深色主題以 `prefers-color-scheme: dark` 切換 semantic token 的值。

### 顏色

| Token | 用途 | 淺色 | 深色 |
| --- | --- | --- | --- |
| `paper` | 畫面的背景 | `#fbf9f3` | `#161821` |
| `paper-soft` | 內嵌區塊、分段選項的軌道 | `#f3ede5` | `#1c1f2a` |
| `card` | 卡片、dialog、選單與欄位的背景 | `#ffffff` | `#222532` |
| `line` | 卡片的邊與分隔線。只做裝飾，不是辨識元件的唯一依據 | `#e5dfd5` | `#2f3344` |
| `line-strong` | 較深的裝飾線，例如 `ornament` 的分隔線與虛線的 chip | `#d6cfc0` | `#434860` |
| `service-paper` | 服事模式的背景 | `#f6f1e8` | `#161821` |
| `service-ink` | 服事模式的歌詞與標題 | `#1f2434` | `#ece5d3` |
| `service-ink-mute` | 服事模式的副標題、計數與橋段的歌詞 | `#6b6e7a` | `#a7a8b2` |
| `ink` | 主要的文字 | `#1a2c5b` | `#ece5d3` |
| `ink-soft` | 次要的標題文字 | `#2c3e72` | `#d6cfbd` |
| `ink-mute` | 說明、時間等次要文字與 placeholder | `#5a617d` | `#a7a8b2` |
| `ink-faint` | 圖示與欄位的邊框 | `#777d92` | `#858796` |
| `primary` | `primary` 按鈕與選取的 chip 的背景 | `#1a2c5b` | `#d8b96a` |
| `on-primary` | `primary` 背景上的文字與圖示 | `#fbf9f3` | `#161821` |
| `primary-hover` | 滑鼠移到 `primary` 按鈕上的背景 | `#2c3e72` | `#e3c983` |
| `gold` | 金色的裝飾與圖示 | `#957a3c` | `#d8b96a` |
| `gold-text` | 金色的文字，如經文出處 | `#765f28` | `#d8b96a` |
| `danger` | 刪除等危險操作與錯誤訊息的文字與圖示 | `#a14725` | `#e9926c` |
| `success` | 完成狀態的文字與圖示 | `#396c43` | `#86c294` |
| `info` | 標示一個類別的藍色文字，如成員的頭像 | `#004e71` | `#84c0e4` |
| `focus` | Focus 的外框 | `#a14725` | `#e9926c` |
| `hit` | 命中標示的底線 | `rgb(167 137 71 / 0.35)` | `rgb(216 185 106 / 0.5)` |
| `hover` | 滑鼠移到列、chip 與按鈕上時疊加的顏色 | `rgb(26 44 91 / 0.04)` | `rgb(236 229 211 / 0.06)` |
| `pressed` | 按下時疊加的顏色 | `rgb(26 44 91 / 0.08)` | `rgb(236 229 211 / 0.12)` |
| `selected` | 選取的列與項目疊加的顏色 | `rgb(167 137 71 / 0.14)` | `rgb(216 185 106 / 0.16)` |
| `selected-soft` | 比 `selected` 淡的底色，例如編輯中的提示與 `master` 的 GridList 選取的列 | `rgb(167 137 71 / 0.07)` | `rgb(216 185 106 / 0.08)` |
| `selected-line` | `selected-soft` 的底色的邊線 | `rgb(167 137 71 / 0.28)` | `rgb(216 185 106 / 0.28)` |
| `danger-soft` | `danger` 的文字後方疊加的顏色 | `rgb(161 71 37 / 0.08)` | `rgb(233 146 108 / 0.16)` |
| `success-soft` | `success` 的文字後方疊加的顏色 | `rgb(57 108 67 / 0.1)` | `rgb(134 194 148 / 0.16)` |
| `info-soft` | `info` 的文字後方疊加的顏色 | `rgb(0 78 113 / 0.1)` | `rgb(132 192 228 / 0.16)` |
| `qr-paper` | QR code 的背景。深色主題不改變它 | `#ffffff` | `#ffffff` |
| `qr-ink` | QR code 的深色方塊。深色主題不改變它 | `#1a2c5b` | `#1a2c5b` |
| `scrim` | Dialog 與 sheet 背後的遮罩 | `rgb(26 44 91 / 0.28)` | `rgb(0 0 0 / 0.6)` |

`service-*` 的淺色的值沿用原型的服事模式。其他淺色的值沿用原型的 `brand.css`，下列 token 除外。它們改值是為了在背景上，以及疊加 `hover`、`pressed` 或 `selected` 之後，都符合對比的要求：

| Token | 原型的值 | 原型的對比 | 本設計的值 |
| --- | --- | --- | --- |
| `ink-mute` | `#5e6582`（`--ink-mute`） | 疊加 `pressed` 後在 `paper-soft` 上 4.27:1 | `#5a617d` |
| `ink-faint` | `#8b91a6`（`--ink-faint`） | 在 `paper` 上 2.98:1 | `#777d92` |
| `gold`、`gold-text` | `#a78947`（`--gold`） | 文字在 `paper` 上 3.16:1 | `#957a3c`；文字用 `#765f28` |
| `danger`、`focus` | `#b8542e`（`--ember`） | 在 `paper-soft` 上 4.15:1 | `#a14725` |

原型的 `brand.css` 沒有 `success` 與 `info`。

深色的值以原型服事模式的暗色主題（`#161821`、`#ece5d3`、`#8a8b94`、`#d8b96a`）為基礎。原型的其他畫面沒有深色的值。

### 對比

文字至少 4.5:1，圖示與欄位的邊框至少 3:1（[a11y](architecture.md#a11y) 的機制 2）。下表的每一組都符合。值是「淺色 / 深色」。每一格是背景本身，以及背景疊加 `hover`、`pressed` 或 `selected` 之後，其中最低的對比。`service-ink-mute` 只有背景本身。`danger`、`success` 與 `info` 另包含疊加各自的 `-soft` 之後的背景：

| 前景 | 在 `paper` 上 | 在 `paper-soft` 上 | 在 `card` 上 | 在 `service-paper` 上 | 要求 |
| --- | --- | --- | --- | --- | --- |
| `ink` | 11.08 / 10.18 | 10.05 / 9.34 | 11.65 / 8.63 | 10.38 / 10.18 | 4.5 |
| `ink-soft` | 8.45 / 8.24 | 7.67 / 7.56 | 8.88 / 6.98 | 7.92 / 8.24 | 4.5 |
| `ink-mute` | 5.01 / 5.42 | 4.54 / 4.97 | 5.26 / 4.59 | 4.69 / 5.42 | 4.5 |
| `service-ink` | — | — | — | 11.87 / 10.18 | 4.5 |
| `service-ink-mute` | — | — | — | 4.51 / 7.49 | 4.5 |
| `gold-text` | 5.01 / 6.74 | 4.55 / 6.19 | 5.27 / 5.72 | 4.70 / 6.74 | 4.5 |
| `danger` | 5.00 / 5.36 | 4.54 / 4.91 | 5.26 / 4.54 | 4.69 / 5.36 | 4.5 |
| `success` | 5.07 / 6.19 | 4.60 / 5.68 | 5.33 / 5.25 | 4.75 / 6.19 | 4.5 |
| `info` | 7.26 / 6.48 | 6.60 / 5.95 | 7.63 / 5.50 | 6.81 / 6.48 | 4.5 |
| `ink-faint` | 3.36 / 3.60 | 3.05 / 3.30 | 3.53 / 3.05 | 3.15 / 3.60 | 3 |
| `gold` | 3.36 / 6.74 | 3.05 / 6.19 | 3.53 / 5.72 | 3.15 / 6.74 | 3 |
| `focus`（外框） | 5.00 / 5.36 | 4.54 / 4.91 | 5.26 / 4.54 | 4.69 / 5.36 | 3 |
| `primary`（按鈕的邊界） | 12.83 / 9.33 | — | 13.50 / 8.03 | — | 3 |

`on-primary` 在 `primary` 上是 12.83 / 9.33，在 `primary-hover` 上是 9.78 / 10.91。`qr-ink` 在 `qr-paper` 上是 13.50 / 13.50，要求是 4.5。

規則：

1. 對比檢查（#101）讀 `@selah/tokens` 的 DTCG JSON，計算上表的每一組，包含疊加 `hover`、`pressed`、`selected` 與 `-soft` 之後的背景。要檢查的組合與要求寫在前景 token 的 `$extensions`。新增一個顏色 token 時，同一個 PR 把它的每一組加進 `$extensions` 與上表。
2. `gold` 與 `ink-faint` 不用於文字。
3. `line` 只用於裝飾。欄位、checkbox 等需要辨識邊界的元件用 `ink-faint` 的邊框。文字或圖示已經能辨識的按鈕可以用 `line` 或 `line-strong` 的邊框，例如 `Button` 的 `chip`。
4. 狀態不只以顏色表示：選取的 chip 另有勾號或粗體，命中標示另有粗體，錯誤另有圖示與文字。

### 字型

| Token | 值 | 用途 |
| --- | --- | --- |
| `font-sans` | `"Inter Variable", "Noto Sans TC Variable", system-ui, sans-serif` | 介面與歌詞 |
| `font-mono` | `"JetBrains Mono Variable", ui-monospace, monospace` | 調、拍號、BPM、編號與縮放比例 |

字型的來源見[決定總表](decisions.md#前端)的「字型」。

### 字級

| Token | 640 px 以下 | 768 px 以上 | 1,200 px 以上 | 用途 |
| --- | --- | --- | --- | --- |
| `fs-3xs` | 12 px | 12 px | 12 px | Eyebrow、時間、Badge、Kbd |
| `fs-2xs` | 13 px | 13 px | 13 px | 細字、chip |
| `fs-xs` | 14 px | 14 px | 14 px | 次要文字、按鈕 |
| `fs-sm` | 15 px | 15 px | 15 px | 分頁、列表的次要文字 |
| `fs-md` | 16 px | 17 px | 17 px | 內文 |
| `fs-lg` | 18 px | 19 px | 19 px | 小標題 |
| `fs-xl` | 20 px | 22 px | 22 px | 區塊標題 |
| `fs-2xl` | 24 px | 28 px | 28 px | 畫面標題 |
| `fs-3xl` | 28 px | 34 px | 34 px | 作品與版本的標題 |
| `fs-display` | 32 px | 40 px | 44 px | 首頁的經文 |

內文的行高是 1.55。字級沒有小於 12 px 的值；原型中 10 px 與 11 px 的文字改用 `fs-3xs`。

### 間距、尺寸與斷點

| Token | 值 | 用途 |
| --- | --- | --- |
| `spacing` | 4 px（Tailwind 的基本單位） | 內距、間距 |
| `hit-min` | 44 px | 觸控目標的最小邊長 |
| `shell-pad` | 360 px 以下 14 px；640 px 以下 20 px；768 px 以上 36 px；1,200 px 以上 56 px | 畫面左右的留白 |
| `border-width-thin` | 1 px | 一般的邊框與分隔線 |
| `border-width-thick` | 2 px | Focus 外框、選取狀態與控制項的粗邊框 |
| `container-xs` | 20 rem | Popover 的最大寬度，以及 1,200 px 以下右側 Sheet 的最大寬度 |
| `container-md` | 28 rem | Dialog 的最大寬度 |
| `breakpoint-sm` | 640 px | 手機與平板的分界；DetailLayout 從這個寬度起使用 side panel |
| `breakpoint-md` | 768 px | 平板，主要的使用情境 |
| `breakpoint-xl` | 1,200 px | 桌面；ManageLayout 從這個寬度起顯示側邊的導覽，SearchBox 從這個寬度起在輸入框下方顯示建議 |

Tailwind 預設的 `lg`（1,024 px）與 `2xl`（1,536 px）斷點不使用。

### 圓角與陰影

| Token | 值 | 用途 |
| --- | --- | --- |
| `radius-sm` | 6 px | 卡片、欄位、分段選項、`Button` 的 `icon-square` 與 `dashed-row`、`ToggleButton` 的 `square` |
| `radius-md` | 8 px | 選單、分段選項的軌道 |
| `radius-lg` | 14 px | Dialog |
| `radius-xl` | 16 px | Sheet 的上方 |
| `radius-button` | 22 px | `Button`，`icon-square`、`dashed-row`、`floating-card` 與 `floating-icon` 除外。它是 `hit-min` 的一半，所以單行的按鈕是膠囊形，文字換行的按鈕是圓角矩形 |
| `radius-full` | 999 px | `Button` 以外的 chip、Badge、搜尋欄位、`Button` 的 `floating-card` 與 `floating-icon` |

| Token | 淺色 | 深色 | 用途 |
| --- | --- | --- | --- |
| `shadow-card` | `0 1px 0 rgb(26 44 91 / 0.03)` | 無 | 卡片 |
| `shadow-popover` | `0 8px 24px rgb(26 44 91 / 0.15)` | `0 8px 24px rgb(0 0 0 / 0.5)` | 選單、popover |
| `shadow-sheet` | `0 -12px 32px rgb(26 44 91 / 0.14)` | `0 -12px 32px rgb(0 0 0 / 0.5)` | Sheet、side panel、EditBar |
| `shadow-dialog` | `0 20px 60px rgb(26 44 91 / 0.24)` | `0 20px 60px rgb(0 0 0 / 0.6)` | Dialog |

### 動態效果

| Token | 值 | 用途 |
| --- | --- | --- |
| `duration-fast` | 150 ms | Hover、按下、顏色的變化 |
| `duration-base` | 280 ms | Sheet、side panel 與浮層的開關 |
| `ease-out` | `cubic-bezier(0.2, 0.7, 0.3, 1)` | 進場 |
| `scale-pressed` | 0.97 | 按下時元件縮小的比例 |

裝置要求減少動態效果時，每個 duration 是 0 ms，元件不縮放。

## Route

成員以網址開啟每個畫面。Route 的路徑參數與 search 參數依[決定總表](decisions.md#前端)的「路由」以 schema 驗證；不符合 schema 的 search 參數改用預設值。

「權限角色」欄寫能開啟畫面的權限角色；權限的規則見[角色與權限](security.md#角色與權限)。「所有成員」指四種權限角色。

| 網址 | 畫面 | 權限角色 | Phase |
| --- | --- | --- | --- |
| `/` | 沒有登入時是登入頁；登入後是首頁 | 所有人；首頁限所有成員 | Phase 0（登入頁）、Phase 1（首頁，#121） |
| `/setup-password#token=` | 設定密碼 | 持有設定連結的人 | Phase 0 |
| `/sign-in-link#token=` | 以登入連結登入 | 持有登入連結的人 | Phase 0 |
| `/sign-in-failed` | 第三方登入失敗 | 所有人 | Phase 0 |
| `/app-sign-in#…` | 允許 App 登入 | 所有人；允許限所有成員 | Phase 0 |
| `/invitation#token=` | 接受邀請 | 持有邀請連結的人 | Phase 1（#122） |
| `/search?q=&type=&key=&bpm=&meter=&lang=&theme=&score=` | 搜尋的結果與進階篩選；沒有條件時列出所有作品 | 所有成員 | Phase 1（#112、#120、#121） |
| `/works/new` | 新增作品，使用 ManageLayout | `administrator`、`editor` | Phase 1（#116） |
| `/works/:workId` | 作品詳情，使用 DetailLayout | 所有成員 | Phase 1（#110） |
| `/versions/:versionId` | 版本詳情，使用 DetailLayout | 所有成員 | Phase 1（#111） |
| `/people/:personId` | 人物頁，使用 DetailLayout | 所有成員 | Phase 1（#114） |
| `/versions/:versionId/lyrics` | 純歌詞檢視 | 所有成員 | Phase 1（#113） |
| `/versions/:versionId/score?type=&page=` | 樂譜頁 | 所有成員 | Phase 1（#117） |
| `/versions/:versionId/service?type=&page=` | 單一版本的服事模式 | 所有成員 | Phase 1（#118） |
| `/settings` | 個人設定 | 所有成員 | Phase 1（#123、#124） |
| `/admin/members` | 後台的成員頁 | `administrator` | Phase 1（#122） |
| `/admin` | 後台的 dashboard | `administrator` | Phase 2 以後 |
| `/admin/settings` | 教會設定 | `administrator` | Phase 2 以後 |
| `/admin/activity` | 活動紀錄 | `administrator` | Phase 2 以後 |
| `/reports` | 回報收件匣，使用 ManageLayout。`contributor` 只看到自己的回報 | `administrator`、`editor`、`contributor` | Phase 2 以後 |
| `/playlists?tab=` | 歌單列表：我的、共享給我、教會公開 | 所有成員 | Phase 2 以後 |
| `/playlists/:playlistId` | 歌單詳情 | 依[可見範圍](security.md#角色與權限) | Phase 2 以後 |
| `/playlists/:playlistId/service?item=` | 歌單的服事模式 | 依可見範圍 | Phase 2 以後 |
| `/albums/new` | 新增專輯，使用 ManageLayout | `administrator`、`editor` | Phase 2 以後 |
| `/albums/:albumId` | 專輯詳情 | 所有成員 | Phase 2 以後 |
| 其他網址 | 找不到頁面，有回首頁的連結 | 所有人 | Phase 1（#106） |

規則：

1. 成員開啟沒有權限的畫面時，client 顯示找不到頁面，與 API 對不能讀的資源回 `404` 一致。
2. 沒有登入的人開啟需要登入的網址時，client 顯示登入頁，登入後回到原來的網址。
3. 640 px 以上的寬度從列表開啟作品、版本或人物時，DetailLayout 在 side panel 顯示它，網址改成它的網址。直接開啟同一個網址時，DetailLayout 以全頁顯示它。從 side panel 中的作品開啟版本時，版本在同一個 side panel 顯示；關閉 side panel 時，client 回到列表。
4. 搜尋的輸入框（窄於 1,200 px 的全螢幕輸入）、sheet、dialog 與編輯態沒有自己的網址。
5. 服事模式的位置與樂譜的譜種寫在 search 參數，所以重新開啟連結時回到同一個位置。在服事模式翻頁與切換譜種，以及開始與離開服事模式，都取代目前的瀏覽紀錄，所以瀏覽器的「上一頁」離開樂譜。
6. MFA 的驗證與重新驗證是登入頁與 dialog 的步驟，沒有自己的網址。

## 原型有而 domain model 沒有的功能

[Domain model](README.md#domain-model) 沒有下列原型的功能。「決定」欄是 AI 的提案，需求方在 #100 的 Gate 確認。

| 功能 | 原型的位置 | 決定 |
| --- | --- | --- |
| 首頁的經文 | 首頁的 hero | Client 打包一份和合本（公版）的經文清單，依日期輪替，不進 domain model |
| 收藏（愛心） | 搜尋的結果 | 不做。成員以歌單收集常用的版本 |
| 以文字儲存的和弦與移調 | 樂譜頁的和弦譜、服事模式的「移調」 | 不做。和弦譜是樂譜檔（[譜種](README.md#術語表) `chord`） |
| 作品的韻律（如 `8.6.8.6 (CM)`）與首次出版 | 作品詳情的編輯態 | 不做。需要時寫在作品的背景說明 |
| 作品的版本歷程 | 作品詳情的「概覽」 | 由活動紀錄產生，以 ActivityList 顯示，與活動紀錄的畫面同一個 Phase |
| 結構化的詮釋與服事建議（適合的場合、氣氛、帶領建議、注意事項） | 作品詳情 | 不做。作品的詮釋說明是一段文字 |
| 筆記的「上次帶領」與「使用次數」 | 作品詳情的「筆記」 | 有歌單之後由歌單的服事日期計算，不另外儲存 |
| 版本的風格（聖詩、流行、翻唱、古典、純歌詞） | `VersionTypeIcon` | 不做。Thumbnail 依[版本類型](README.md#術語表)顯示 |
| 歌單項目的備註 | 歌單詳情 | 做歌單時把備註加進歌單項目 |
| 歌單的主題 | 歌單列表 | 不做 |
| 歌單的共享連結 | 歌單詳情的共編佔位 | 不做。歌單只以歌單共享給成員 |
| 專輯封面 | 專輯詳情 | 不做。以 Thumbnail 的唱片預留圖顯示 |
| 成員的最後活動時間 | 成員頁 | 不在 Phase 1 |
| 後台 dashboard 的指標與週變化 | 後台的 dashboard | 由活動紀錄計算，與 dashboard 同一個 Phase |
| 服事模式的高對比主題 | 單一版本的服事模式 | 不做。服事模式提供淺色與深色；作業系統的高對比模式（`forced-colors`）由 React Aria Components 處理 |
