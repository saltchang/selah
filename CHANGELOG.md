# Changelog

## [0.4.0](https://github.com/saltchang/selah/compare/v0.3.0...v0.4.0) (2026-12-17)


### Features

* [issue [#20](https://github.com/saltchang/selah/issues/20)] 新增離線切片，成員把一件作品與它的 PDF 樂譜檔存到裝置後斷網仍能開啟 ([#79](https://github.com/saltchang/selah/issues/79)) ([f7427fd](https://github.com/saltchang/selah/commit/f7427fd5730fc443102b7eb7b3fd76913a74d57f))
* [issue [#81](https://github.com/saltchang/selah/issues/81)] 補上登入的安全缺口：Google 帳號的自動連結、管理者的復原與每個 client IP 的 rate limit ([#87](https://github.com/saltchang/selah/issues/87)) ([11813f3](https://github.com/saltchang/selah/commit/11813f36ba6b480b4042491f4f6f6d284541d4da))
* [issue [#83](https://github.com/saltchang/selah/issues/83)] 上傳樂譜檔在 30 秒沒有收到資料或超過 10 分鐘時才逾時，並更正三處文件 ([#89](https://github.com/saltchang/selah/issues/89)) ([e6f46cb](https://github.com/saltchang/selah/commit/e6f46cb663e8cf9673e9f8ea0bcf4f6cab77d8e9))
* [issue [#84](https://github.com/saltchang/selah/issues/84)] App 一次完成登入、能登出，並開啟大於 10 MB 的樂譜檔 ([#90](https://github.com/saltchang/selah/issues/90)) ([052939f](https://github.com/saltchang/selah/commit/052939f1d1756ba3f481398ebf72d04d299959e0))
* **deploy:** [issue [#131](https://github.com/saltchang/selah/issues/131)] CI 發布只含 Storybook 靜態檔的 image，供 dev 環境提供 ([#135](https://github.com/saltchang/selah/issues/135)) ([ea3698b](https://github.com/saltchang/selah/commit/ea3698b019a7c1b8d01bf1cf182767c6ddbb7c4c))
* **deploy:** [issue [#94](https://github.com/saltchang/selah/issues/94)] 發版分成 beta 與 stable 兩個 channel，教會只拿到在 beta 環境驗收過的 image ([#97](https://github.com/saltchang/selah/issues/97)) ([6fbb412](https://github.com/saltchang/selah/commit/6fbb4123f2b763f0870b4bdcb292abbb2e357983))
* **ui:** [issue [#101](https://github.com/saltchang/selah/issues/101)] 建立設計系統：@selah/tokens、@selah/ui、字型與 Storybook ([#134](https://github.com/saltchang/selah/issues/134)) ([1b457a2](https://github.com/saltchang/selah/commit/1b457a2b28220383df492be5ec49f95a6a23adca))
* **ui:** [issue [#103](https://github.com/saltchang/selah/issues/103)] 新增「動作與表單」的元件與它們的 story ([#141](https://github.com/saltchang/selah/issues/141)) ([7941954](https://github.com/saltchang/selah/commit/7941954ea9991820e1ccfd9c60d045e64c6bbe55))
* **ui:** [issue [#104](https://github.com/saltchang/selah/issues/104)] 浮層與回饋的元件：Dialog、Sheet、Popover、Menu、Toast、Banner 與 StateView ([#143](https://github.com/saltchang/selah/issues/143)) ([17976b0](https://github.com/saltchang/selah/commit/17976b0d181c13b77b5c6c280e8ecf16e0407ed1))
* **ui:** [issue [#105](https://github.com/saltchang/selah/issues/105)] 加入「導覽與資料顯示」的元件與它們的 story ([#142](https://github.com/saltchang/selah/issues/142)) ([2235c22](https://github.com/saltchang/selah/commit/2235c22431ed50592678f935967721f91281da37))
* **ui:** [issue [#107](https://github.com/saltchang/selah/issues/107)] 加入「歌單與服事模式」的元件與它們的 story ([#144](https://github.com/saltchang/selah/issues/144)) ([0995c12](https://github.com/saltchang/selah/commit/0995c1245a2224187a7ed98484b15c5c73db8720))
* **ui:** [issue [#108](https://github.com/saltchang/selah/issues/108)] 加入「管理與回饋」的元件與它們的 story ([#145](https://github.com/saltchang/selah/issues/145)) ([f2c1fb2](https://github.com/saltchang/selah/commit/f2c1fb269b2d3e0316e3480dac34fdd87804255e))
* **ui:** [issue [#132](https://github.com/saltchang/selah/issues/132)] 加入版面的元件 AppShell、PageBar 與 DetailLayout ([#146](https://github.com/saltchang/selah/issues/146)) ([377c308](https://github.com/saltchang/selah/commit/377c308d5b47656f5ad18cf18f61023e64a8740e))
* **web:** [issue [#106](https://github.com/saltchang/selah/issues/106)] 以 TanStack Router 定義 client 的 route，web client 與 Tauri App 共用 ([#147](https://github.com/saltchang/selah/issues/147)) ([a180f53](https://github.com/saltchang/selah/commit/a180f534816aae5a18b7a2d0e8022252cdb1821f))
* **web:** [issue [#109](https://github.com/saltchang/selah/issues/109)] 既有畫面改用設計系統的元件、design token 與自架字型 ([#148](https://github.com/saltchang/selah/issues/148)) ([89a92f7](https://github.com/saltchang/selah/commit/89a92f70b4e6414169fe21b8afebcc5d4f7f0064))


### Bug Fixes

* [issue [#133](https://github.com/saltchang/selah/issues/133)] 沒有登入的成員從 App 開啟登入頁時先看到登入方法 ([#149](https://github.com/saltchang/selah/issues/149)) ([3b4f494](https://github.com/saltchang/selah/commit/3b4f49402d6f43008ed5f781dc5159f6696c39a1))
* **app:** [issue [#93](https://github.com/saltchang/selah/issues/93)] Android 結束 App 的程序之後仍能完成登入，並讓 agent 不經 CI 在 Android 環境驗證 ([#95](https://github.com/saltchang/selah/issues/95)) ([31cded6](https://github.com/saltchang/selah/commit/31cded6de96cce20553bfb7f316b110e2839c5ba))

## [0.3.0](https://github.com/saltchang/selah/compare/v0.2.0...v0.3.0) (2026-12-11)


### Features

* [issue [#18](https://github.com/saltchang/selah/issues/18)] 新增 Tauri App 外殼，成員在 Linux 桌面與 Android 以系統瀏覽器登入並看到作品列表 ([#64](https://github.com/saltchang/selah/issues/64)) ([ebd2a63](https://github.com/saltchang/selah/commit/ebd2a63de4a9d71960f256e9774d9fb93bd6558c))
* [issue [#22](https://github.com/saltchang/selah/issues/22)] 新增備份與還原 script，CI 演練從上一個發行版升級、備份與還原 ([#78](https://github.com/saltchang/selah/issues/78)) ([3fb05dd](https://github.com/saltchang/selah/commit/3fb05ddce05cd00100b7b6e0c59384060fa8423a))


### Bug Fixes

* [issue [#8](https://github.com/saltchang/selah/issues/8)] 發版的重跑不重複簽署，release PR 改為核准 CI run ([#76](https://github.com/saltchang/selah/issues/76)) ([7d7ac4c](https://github.com/saltchang/selah/commit/7d7ac4c8669c25920079565af2684c84e9b4bfda))

## [0.2.0](https://github.com/saltchang/selah/releases/tag/v0.2.0) (2026-12-11)


### Features

* [issue [#13](https://github.com/saltchang/selah/issues/13)] 新增唯讀切片「作品列表」 ([#59](https://github.com/saltchang/selah/issues/59)) ([98f1920](https://github.com/saltchang/selah/commit/98f1920bcd0dbd05592c987f9a3b2c9e6e4ba113))
* [issue [#14](https://github.com/saltchang/selah/issues/14)] 新增登入切片：以設定連結設定密碼、密碼登入與登入工作階段 ([#61](https://github.com/saltchang/selah/issues/61)) ([c23a080](https://github.com/saltchang/selah/commit/c23a080245c644ddcc9a65538c01fa9d14670e0d))
* [issue [#15](https://github.com/saltchang/selah/issues/15)] 新增寫入切片：建立與修改作品 ([#63](https://github.com/saltchang/selah/issues/63)) ([4d25d33](https://github.com/saltchang/selah/commit/4d25d3329d066053e51ccfb178615426a21b37d8))
* [issue [#16](https://github.com/saltchang/selah/issues/16)] 新增寄信切片：以寄到 email 的登入連結登入 ([#62](https://github.com/saltchang/selah/issues/62)) ([64e1d0b](https://github.com/saltchang/selah/commit/64e1d0b3c3e32b9f0d87653e9545db06a5fb2948))
* [issue [#17](https://github.com/saltchang/selah/issues/17)] 新增 Google 登入切片：成員以 email 相同的 Google 帳號登入 ([#65](https://github.com/saltchang/selah/issues/65)) ([c7d9bc1](https://github.com/saltchang/selah/commit/c7d9bc1bfdbcf0a2e45ee1471701d676b9825527))
* [issue [#19](https://github.com/saltchang/selah/issues/19)] 新增樂譜檔切片：上傳 PDF 與以 PDF.js 閱讀 ([#66](https://github.com/saltchang/selah/issues/66)) ([a311991](https://github.com/saltchang/selah/commit/a31199123ada4dbcb9fe3eeb41cfc002238de56f))
* [issue [#21](https://github.com/saltchang/selah/issues/21)] 參考部署加上 Caddy 與設定範例，CI 以它經過 Caddy 執行 E2E ([#60](https://github.com/saltchang/selah/issues/60)) ([56cab93](https://github.com/saltchang/selah/commit/56cab93d0f6f813a6b138d9fd11d81b1983a1007))
* [issue [#4](https://github.com/saltchang/selah/issues/4)] 新增可部署的空骨架 ([#28](https://github.com/saltchang/selah/issues/28)) ([bddd94e](https://github.com/saltchang/selah/commit/bddd94e0d6ead5559e76c42dfc9ea8a26dac394d))
* [issue [#8](https://github.com/saltchang/selah/issues/8)] 以 release-please 發版，並簽署與驗證帶版本號的 image ([#73](https://github.com/saltchang/selah/issues/73)) ([df83f31](https://github.com/saltchang/selah/commit/df83f310bd31fe3ceb840e2244ff904c2a0d3cc0))
