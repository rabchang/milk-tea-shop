# 半糖日常 2.2.0 · 视觉体检与改造方案

> 产出日期：2026-12-14 · 范围：`game/` 全部界面 · 状态：**已按 §7 的批次实施完毕，随 2.3.0 发布**（写这份方案时还是纯方案，未动源码）
> 保留调性：奶油底 + 墨线描边 + 芥末黄点缀 + 硬偏移投影 + 大圆角 + 手绘感 SVG 店景。
> 不引入外部字体/图片/构建步骤；不动游戏数值与 JS 逻辑。

---

## 0. 体检方法与截图清单

**方法**：Chrome headless + CDP 驱动真实页面。用 `MT.Core` 合成「第 6 天·已研发 17 节点·3 名员工·已开小蓝·2 个活动」的丰富存档，
再用 `MT.Core.tick` 真实推进营业时间（让订单、员工、流失、过期自然产生），冻结 tick 后截图。
所有截图都逐张人工看过（不是只生成不看）。测量数据来自 `getComputedStyle` 实测，不是推测。

**截图清单**（`game/screenshots/`，全部为本次新增）：

| 文件 | 内容 |
|---|---|
| `audit-title.png` | 标题页 1440 |
| `audit-prep-tab-prep.png` | 准备页·备料（丰富存档） |
| `audit-prep-tab-menu.png` / `-scrolled.png` | 准备页·菜单定价（含滚动后） |
| `audit-prep-tab-campaign.png` / `-scrolled.png` | 准备页·团购活动（含滚动后·进行中列表） |
| `audit-prep-tab-research.png` | 准备页·研发设备 |
| `audit-prep-tab-env.png` | 准备页·店面环境 |
| `audit-prep-tab-location.png` | 准备页·店铺 |
| `audit-prep-tab-staff.png` | 准备页·员工 |
| `audit-prep-tab-platform.png` | 准备页·外卖 |
| `audit-prep-tab-bank.png` / `-scrolled.png` | 准备页·资金（含滚动后·可借产品） |
| `audit-prep-day1-empty.png` | 准备页·第 1 天空状态 |
| `audit-prep-day1-staff-locked.png` | 准备页·员工未解锁态 |
| `audit-prep-day1-research.png` | 准备页·研发首日 |
| `audit-service-open.png` | 营业页·刚开门（3 单排队） |
| `audit-service-busy.png` | 营业页·高峰（42 单 / 14 单排队） |
| `audit-service-making.png` | 营业页·手工制作台（已选单 + 已投 3 料） |
| `audit-service-prep-drawer.png` | 营业页·营业中备料弹层 |
| `audit-service-close-confirm.png` | 营业页·提前打烊二次确认 |
| `audit-closing.png` / `-scrolled.png` | 打烊页（含滚动后·废料与日结按钮） |
| `audit-settle.png` / `-scrolled.png` | 日结页（含滚动后·口碑细项/单品毛利） |
| `audit-ending.png` | 结业结算页 |
| `audit-help-modal.png` | 玩法说明弹层 |
| `audit-pause-overlay.png` | 暂停覆盖层 |
| `audit-m-*.png`（11 张） | 390×844：标题、备料、菜单、研发、员工、资金、营业高峰、手工台、打烊、日结、结业 |
| `audit-m-closing-scrolled.png` | 390×844 打烊页滚动到底 |

**关键实测数字**（方案里所有结论的依据）：

| 指标 | 实测值 |
|---|---|
| 四份样式表里不同的 hex 颜色值 | **195 个** |
| 「坏/警示」语义用到的红/粉 hex | **26 个**（前景 10 + 描边 6 + 背景 10） |
| 「好/通过」语义用到的绿 hex | **26 个**（前景 8 + 描边 7 + 背景 13） |
| 不同 `border-radius` 声明 | styles.css 26 种 / setup.css 15 / live.css 16 / game.css 7 |
| 不同 `box-shadow` 声明 | styles.css 24 种 / setup.css 9 / game.css 5 / live.css 4 |
| 准备页文本节点的字号分布 | **10.5px = 184 个（占 65%）**，11px 40，11.5px 23，12px 6，12.5px 5，13px 41，14px 3，16px 2，18px 1，19px 2，22px 1 |
| 声明为 `1.5px` 的描边在 1× DPR 下的计算值 | **1px**（151 个元素是 1px，20 个是 2px，**0 个是 1.5px**） |
| 准备页 tab 栏（带徽章时） | clientWidth 731 / scrollWidth 765 → **溢出 34px**，「资金」页签被裁掉 |
| 准备页 hero 面板左栏 | 面板高 177px，左栏内容仅 56px → **97px 纵向死区** |
| 营业页「亲手制作」按钮 | 14 个，**全部 28px 高**（1440 与 390 都是） |
| 390 宽下可点元素 | 70 个，**70 个高度 < 44px**，63 个 < 32px，最小 22px |
| 390 宽下 `#hud` 的 position | `relative`（`#flowbar` 是 `sticky`）→ **HUD 会随页面滚走** |
| 390 宽下营业页流水线轨道 | clientWidth 320 / scrollWidth 404 → 横向被裁且无滚动提示 |
| 店景飘字（1440 高峰） | 7 个同时在场，占据舞台 y 86–306（舞台高 695），**两套堆叠系统互相重叠** |
| 店景飘字（390 高峰） | 7 个同时在场，占据舞台 y 26–202（舞台高 270）→ **65% 舞台被遮** |
| 已研发节点徽章 | 17 个已研发节点，**每个都有 2 个「已研发」标签 + 1 个层级徽章** |
| 研发节点价格 vs 层级徽章 | **每个节点重叠 7px**（徽章左 881px / 价格右 888px）→ 价格的最后一位被盖住 |

**对比度实测（WCAG）**：

| 组合 | 比值 | 结论 |
|---|---|---|
| `--berry #ef7d9a` 文字 on `#fff0f3`（`.cls-count.is-bad`） | **2.36** | 失败（大字也失败） |
| `--berry` 文字 on `#fffcf5`（`.svc-delivery-time.is-low` / `.cls-batch-expire.is-low` / `.margin-line.low`） | **2.54** | 失败 |
| `--berry` 底 + `--paper` 字（`.vip-badge` / `.cert-seal`） | **2.54** | 失败 |
| `--ink-3 #9b836d` on `#fffcf5`（**全站最常用的次要文字色**） | **3.50** | 正文失败 |
| `--matcha-deep #5c8f55` on `#eef8f1`（所有绿色徽章） | **3.50** | 正文失败 |
| `.svc-flow` `#a18b72` on `#fffcf5` | **3.18** | 正文失败 |
| `.svc-line-arrow` `#c4a678` on `#fffaf2` | **2.23** | 失败 |
| `#987d61` on `#fffdf8`（`.setup-tree-depth` / `.setup-xp-row`） | **3.80** | 正文失败 |
| `#9a836b` on `#fffaf1`（`.svc-seq-note`） | **3.46** | 正文失败 |
| `--ink-2 #6b5543` on `--paper` | 6.87 | 通过 |
| `--ink` on `--mango` | 8.56 | 通过 |

---

## 1. 先说「不要动」——现状已经很好，改了会变差

这些是这套设计的**资产**，方案里明确不碰：

1. **店景 SVG 插画本身**（`game/js/art.js` + `shell.js` 的 `mountScenes`）：手绘感、配色、构图、黑板/挂钟/橱窗都成立。
   问题只出在**盖在它上面的 UI 飘字**，不在插画。
2. **日结页的小票概念**（`.receipt-card`）：顶部芥末黄/奶油相间的雨棚条纹（`repeating-linear-gradient`）、 rotated 粉色「已结算」印章、底部条形码、
   「感谢光临 · 明天也请多关照」——这是全产品最有记忆点的一屏。**只调整数字语义色与左右两栏的等高问题，不改概念。**
3. **结业页的评级徽章**（`.grade-badge`）：芥末黄圆 + 墨线 + 硬投影 + `-4deg` 旋转，克制且有分量。保留。
4. **「今日特调」黑板**与店名招牌：插画内的信息层级清楚，不要用 UI 卡片去盖它。
5. **营业页「流水线」四节点**（备料间 → 制茶台 → 打包台 → 出杯/配送，`.svc-line`）：这是玩家理解全局的唯一一屏概览，结构保留，只修窄屏裁切。
6. **手工制作台的「制作顺序」条**（`.svc-sequence`）：1→5 编号 + 上下箭头调序 + 「按标准顺序」一键归位，交互设计是对的，保留。
7. **标题页的大字 + 高亮笔触**（`.title-h1 .hl::before` 的 `rotate(-1.2deg)` 芥末黄底）：有手作感，保留。
8. **墨线 + 硬偏移投影的方向**：全站方向正确，只是取值离散。方案是**收敛取值**，不是换风格。
9. **玩法说明弹层**（`.help-modal`）：编号步骤 + 虚线提示条 + 硬投影，是全站最规范的弹层，作为其它弹层的对齐基准。
10. **`.btn` / `.btn-primary` / `.btn-sm` / `.btn-lg` 的按压反馈**（hover 上移 1px、active 下移 2px）：手感对，保留位移量，只统一曲线与时长。

---

## 2. 问题清单

> 每条：**界面 / 现象 / 截图 / 建议改法**。编号 P-xx 在后面的改动清单里被引用。

### 2.1 层级：主操作 / 次要信息 / 噪音

**P-01 · 营业页订单卡：14 个并列的芥末黄主按钮，视觉重心完全消失**
- 界面：营业页「订单流水线」
- 现象：每张订单卡都带一个 `.svc-make-btn`（芥末黄 + 硬投影），高峰时同屏 14 个。全是主色 = 没有主色，玩家不知道该先点哪个。
  实测 14 个按钮全部 28px 高。
- 截图：`audit-service-busy.png`、`audit-service-open.png`、`audit-m-service-busy.png`
- 改法：把订单卡上的「亲手制作」降为 `.btn-sm`（纸白底 + 墨线），只在**当前选中/最紧急的那一张**上用 `.btn-primary`。
  选中态由 `.svc-order.is-selected` 承载（JS 已存 `selectedOrderId`，只需在渲染时加类）。

**P-02 · 订单卡上的「接单 → 制作 → 出杯 → 配送 → 完成」流水线条：每张卡重复一次，且会换行**
- 界面：营业页订单卡
- 现象：`.svc-flow` 每卡一份。堂食 4 步、外卖 5 步，5 步版在 194px 内容宽里放不下 → 换行。
  实测第一张卡 `.svc-flow` 高 **41px**，其余 19px，同一行卡片高度参差。
- 截图：`audit-service-open.png`（第 1 张卡的「完成」掉到第二行）、`audit-service-busy.png`
- 改法：卡上只留「当前步骤」一个词（`.svc-flow` 改为只渲染 `is-now` 那个 span），完整流水线保留在顶部 `.svc-line` 和手工台里。
  纯 CSS 做不到「只显示一个」，所以给两条路：① CSS 收窄让 5 步也能排进一行（见 §4.4，零风险）；
  ② 若要只显示当前步，需 JS 少渲染 4 个 span（低风险，不涉及数值）。

**P-03 · 订单卡左侧的芥末黄/莓红条纹：v1 小票的遗留装饰，落在 v2 卡片上像渲染故障**
- 界面：营业页所有订单卡 + 手工台选中单
- 现象：`.ticket::before` 是 `repeating-linear-gradient(var(--mango) 0 8px, var(--berry) 8px 16px)`，
  5px 宽的「理发店旋转灯柱」。它在每张卡上都一样，不携带任何信息，却把卡的左边缘变成最吵的地方。
- 截图：`audit-service-busy.png`、`audit-service-open.png`
- 改法：删掉 `.svc-order::before`（或改成 3px 纯色，且只在 `.is-priority` / `.is-vip` 上出现）。`.svc-order` 的 `padding-left:14px` 同步收到 `10px`。

**P-04 · 准备页 hero 面板：97px 纵向死区，且「结业结算」紧贴主 CTA**
- 界面：准备页所有 tab 顶部
- 现象：`.setup-head` 高 177px，左栏（标题 + 2 个 chip）只有 56px，右栏（预计卡 + 开门按钮 + 结业链接）153px。
  左下角空 97px。而「结业结算」这个**结束游戏**的入口就贴在「开门营业」正下方 6px。
- 截图：`audit-prep-tab-prep.png`、`audit-prep-tab-menu.png`（全部 9 个 tab 截图都有）
- 改法：① 左栏底部补一行「今日要点」（把 `.setup-wind` 的内容搬上来，面板从 177px 降到 ~120px）；
  ② 「结业结算」移到 `.setup-head` 之外（放到 tab 栏右侧或 work-foot），并改成 `.setup-retire-link` 的虚线点状下划线 + `--ink-3`，不与主 CTA 同框。

**P-05 · 日结/打烊页：把「亏损」放在品牌主色条上**
- 界面：日结页小票「今日净利」、打烊页「预计净利」
- 现象：`.rline.total` 是芥末黄底 + 墨线 + 硬投影，全页最重的一块；值是 `−¥591` / `−¥371`。
  亏钱被当成高光展示，语义反了。
- 截图：`audit-settle.png`、`audit-closing-scrolled.png`、`audit-m-settle.png`
- 改法：`.rline.total.is-neg` 改用 `--bad-bg` 底 + `--bad` 字（保留墨线与硬投影，重量不变，只换色）。JS 需在 `rline.total` 上加 `is-neg` 类（展示层，不涉及数值）。

**P-06 · 「确定打烊」是破坏性操作，但用的是标准主色**
- 界面：营业页提前打烊二次确认
- 现象：`.svc-close-confirm` 粉色提示条里，「继续营业」是纸白、「确定打烊」是芥末黄主按钮。破坏性动作拿到了最高视觉权重。
- 截图：`audit-service-close-confirm.png`
- 改法：确认按钮加 `.btn-danger`（`--bad` 底 + `--paper` 字 + 墨线 + 硬投影），「继续营业」保持 `.btn` 并作为默认焦点。

**P-07 · 研发页每个已研发节点有 2 个「已研发」标签 + 1 个层级徽章**
- 界面：准备页·研发设备
- 现象：`renderResearchNode` 在 head 和 foot 各输出一次 `<span class="setup-tag is-ok">已研发</span>`（`setup.js:1047` 与 `1058`）。
  实测 17 个已研发节点全部命中。加上 `.setup-tree-depth` 的数字徽章，一个节点有 3 个徽章。
- 截图：`audit-prep-tab-research.png`、`audit-m-prep-tab-research.png`
- 改法：CSS 零风险版——`.setup-node.is-owned .setup-node-foot .setup-tag.is-ok{display:none}`（foot 那个在已研发时没有兄弟元素，隐藏无副作用）。
  彻底版是 JS 删掉 `1058` 那行。

**P-08 · 资金页现金显示 `¥34646.4`，HUD 显示 `¥34,646`**
- 界面：准备页·资金（与顶部 HUD 同屏）
- 现象：`setup.js` 的 `coin()` 不加千分位且保留 1 位小数；`shell.js` 的 `fmtMoney()` 加千分位取整。
  同一笔钱在同一屏上有两种写法。
- 截图：`audit-prep-tab-bank.png`、`audit-prep-tab-bank-scrolled.png`
- 改法：**这是唯一必须动 JS 的条目**（纯展示层格式化，不涉及数值）。把 `coin()` 改成 `MT.UI.Shell.fmtMoney` 的口径：
  `Math.abs(Math.round(n)).toLocaleString('zh-CN')` + `−¥` 前缀；`setup.js:133-138`。
  如果本轮不允许动 JS，退而求其次：`.setup-bank-stats .setup-stat b{font-variant-numeric:tabular-nums}` 只能对齐数字宽度，**不能**修好千分位——所以这条要么改 JS，要么留着。

### 2.2 间距节奏

**P-09 · 同屏 8 种以上间距在打架，且「卡片」和「行」没有区别**
- 界面：全站
- 现象：`gap` / `padding` 取值散布在 2/3/4/5/6/7/8/9/10/11/12/14/16/18/20/22。
  更关键的是**描边**：全站有 1px / 1.5px / 2px / 3px 四档，但 1.5px 在 1× DPR 下计算值就是 1px（实测 151 个 1px、20 个 2px、**0 个 1.5px**）。
  于是「卡片描边」和「行分隔线」视觉上一样粗，卡片不成立，整页变成一片细线。
- 截图：`audit-prep-tab-staff.png`（`.setup-person` 1.5px vs `.setup-role` 1px）、`audit-prep-tab-menu.png`
- 改法：描边收敛成 3 档并**全部落在整数像素**——`1px`（行分隔/内嵌）、`2px`（卡片/按钮/徽章）、`3px`（6 个大容器：stage/work/receipt/cert/modal/pause）。
  间距收敛成 4 基数刻度（见 §3.4）。

**P-10 · 营业页订单卡：信息密度过载，一屏 6 张卡就有 6×8 行**
- 界面：营业页订单卡
- 现象：单卡 8 行——杯图/名/价、规格行、时间、3 个徽章、流水线条、耐心条、配方行、3 个按钮。
  配方行 `大杯 · 五分糖 · 多冰 · 四季春 · 芝士奶…` 被 `text-overflow:ellipsis` 截断，而它恰恰是玩家最需要的信息。
- 截图：`audit-service-busy.png`、`audit-service-open.png`
- 改法：① 删掉流水线条（P-02）；② 徽章行从 3 个压到 2 个（类型 + 状态，「缺料」并入状态）；③ 配方行从 `nowrap + ellipsis` 改成 `-webkit-line-clamp:2`（两行），卡片高度由内容撑开；
  ④ 按钮行从 3 个压到 2 个（「告知售罄」移到「加急」旁边做成图标按钮，或塞进卡片的 `⋯`）。

**P-11 · 日结页左右两栏高度差 1000px+，左栏滚走后留下整片空白**
- 界面：日结页
- 现象：`.settle-wrap` 是 `align-items:start` 的两栏网格，小票卡 ~770px 高，右侧栏 ~1800px。
  滚到下半屏时左半屏完全空。
- 截图：`audit-settle-scrolled.png`
- 改法：`@media (min-width:1081px){ .settle-wrap .receipt-card{position:sticky;top:56px} }`（flowbar 38px + 18px 余量）。
  零风险，纯 CSS。

**P-12 · 准备页 tab 栏在 1440 下溢出 34px，「资金」页签被裁**
- 界面：准备页
- 现象：`.setup-tabs` 是 `overflow-x:auto` 的 flex 行，9 个页签 + 徽章 = 765px，容器 731px。
  徽章全为空时（第 1 天）刚好排得下，所以这个 bug 只在玩到中后期才出现——**最需要「资金」的时候它正好被裁掉**。
  截图中「资金」只剩左侧 4px 的深色条。
- 截图：`audit-prep-tab-prep.png`、`audit-prep-tab-menu.png`、`audit-prep-tab-research.png`、`audit-prep-tab-bank.png`（全部 9 张丰富存档截图）
- 改法：`.setup-tab` 的 `padding:0 11px` → `0 9px`、`gap:5px` → `4px`、`.setup-tab-badge` 的 `min-width:16px` → `15px`，
  并把徽章从「17/36」这类长文本改成短文本（`17/36` → `17`）。9 个页签 765 → ~715px，留 16px 余量。
  **注意**：这项必须和字号 10.5→11px（P-13）一起落地，否则字号变大又会溢出。

### 2.3 排版

**P-13 · 10.5px 是全站地板字号，且它的颜色对比度只有 3.5:1**
- 界面：全站
- 现象：准备页 184 个文本节点是 10.5px（占 65%），而 10.5px 用的几乎都是 `--ink-3 #9b836d`（3.50:1）。
  10.5px 的中文 + 3.5:1 的灰 = 实际不可读。字号梯度是 10.5/11/11.5/12/12.5/13 六个值挤在 2.5px 里，没有梯度。
- 截图：全部
- 改法：① `--fs-micro` 从 10.5px 提到 **11px**；② `--ink-3` 从 `#9b836d` 提到 **`#7d6855`**（在 `#fffcf5` 上 5.09:1，在 `#fbf2e4` 上 4.70:1）；
  ③ 原 `#9b836d` 保留为 `--ink-4`，**只允许用于非文字**（点、分隔线、禁用描边）；④ 字号收敛成 7 级刻度（见 §3.3）。

**P-14 · 数字等宽只在部分地方生效，同一屏里数字宽度跳动**
- 界面：全站
- 现象：`font-variant-numeric:tabular-nums` 出现在 `.stat-v` / `.budget-box b` / `.rline b` / `.f-stat strong` 等 20 多处，
  但 `.setup-kpi-v` / `.setup-stat b` / `.cls-trend-meta span` / `.svc-order .ticket-price b` 等**没有**。
  营业页订单价格列因此会随数字变化左右抖。
- 截图：`audit-service-busy.png`（价格列）、`audit-settle.png`
- 改法：在 `:root` 上加一条全局规则，让数字默认等宽：
  `b,strong,.stat-v,.price,.count,[class*="-price"],[class*="-num"]{font-variant-numeric:tabular-nums}`。
  更稳的做法是只给「会变的数字」加，避免把中文标题的 `b` 也变成等宽（中文不受 tabular-nums 影响，实际无副作用）。

**P-15 · 标签的大写字母间距（`letter-spacing`）有 7 档**
- 界面：全站
- 现象：`.eyebrow` `.24em`、`.label` `.18em`、`.stat-k` `.16em`、`.setup-kpi-k` `.14em`、`.hud-phase` `.08em`、
  `.setup-tree .setup-node-line span` `.08em`、`.svc-line-head .label` `.06em`、`.cls-avg > span` `.06em`、`.setup-seq-head .label` `.05em`、
  `.svc-flow` `.02em`、`.cert-kicker` `.24em`、`.receipt-shop` `.25em`、`.title-en` `.34em`、`.brand-text small` `.22em`。
  同一个「小标签」角色有 7 种字距。
- 截图：`audit-prep-tab-staff.png`、`audit-settle.png`
- 改法：收敛成 3 档——`--ls-wide:.24em`（英文 kicker / eyebrow）、`--ls-mid:.14em`（中文小标签）、`--ls-none:0`。

**P-16 · 换行断点：中文长句在窄屏被拆成 3–4 行**
- 界面：准备页菜单 tab 顶部两段说明、营业页各 `.svc-note`
- 现象：`.setup-callout` 的说明文字在 390 下变成 3–4 行 10.5px 的灰字墙。
- 截图：`audit-m-prep-tab-menu.png`、`audit-m-prep-tab-research.png`
- 改法：`@media (max-width:620px){ .setup-callout{font-size:11px;line-height:1.7} }` + 把两段 callout 合并成一段（文案微调，见 §8）。

### 2.4 色彩

**P-17 · 「坏」这一个含义用了 26 个不同的红/粉**
- 界面：全站
- 现象：前景 10 个（`#ef7d9a #b93c5b #7d1f37 #a23a52 #8c3348 #a8477a #c98a8a #d9536f #8e3b4b #9b6b72`）、
  描边 6 个、背景 10 个。同一个「流失」在营业页是 `#ffe3e8` 底，在打烊页是 `#fff0f3` 底，在结业页是 `#fff0f3` + `#d9536f` 渐变条。
- 截图：`audit-service-busy.png`（`缺料流失 21` / `流失 21` / `告知售罄` / `剩 1 分钟` 四个粉）、`audit-closing.png`（`差评 0`）、`audit-ending.png`
- 改法：收敛成 3 个 token——`--bad:#b53a54`（文字/图标，4.90:1）、`--bad-bg:#ffe9ee`、`--bad-line:#e8b6c2`。
  `--berry #ef7d9a` 降级为 `--bad-fill`，**只准当填充色**（上面必须压 `--ink` 字，6.07:1）。
  见 §3.1 的完整映射表。

**P-18 · `--berry` 被当成文字色用，对比度 2.36–2.56:1**
- 界面：打烊页「差评 N」、营业页外卖剩余时间、批次到期、菜单低毛利
- 现象：`.cls-count.is-bad{color:var(--berry)}` on `#fff0f3` = 2.36:1；`.svc-delivery-time.is-low` / `.cls-batch-expire.is-low` / `.margin-line.low` 都是 `--berry` on 近白 = 2.54:1。
- 截图：`audit-closing.png`、`audit-service-busy.png`
- 改法：这 4 处 `color:var(--berry)` → `color:var(--bad)`。零风险纯换值。

**P-19 · `--berry` 底 + `--paper` 字：VIP 徽章与结业印章对比度 2.54:1**
- 界面：营业页 VIP 徽章、结业页「结业」印章
- 现象：`.vip-badge{background:var(--berry);color:var(--paper)}`、`.cert-seal{...color:var(--paper)}`。浅粉底上压近白字。
- 截图：`audit-service-open.png`（VIP 徽章）、`audit-ending.png`（结业印章）
- 改法：两处 `color:var(--paper)` → `color:var(--ink)`（6.07:1）。零风险纯换值。

**P-20 · 「好」这一个含义用了 26 个不同的绿，且绿字对比度只有 3.50:1**
- 界面：全站
- 现象：背景 13 个（`#e9faf3 #edf9f2 #e8f8f0 #eef7f1 #e5f7ec #eef8f1 #f1faf4 #e4f2df #f4fbf6 #f7fdf9 #e7f4ed #eef9f2 #eff8f1`）、
  描边 7 个、前景 8 个。而所有绿色徽章的字都是 `--matcha-deep #5c8f55`，在绿底上只有 3.50:1。
- 截图：`audit-prep-tab-menu.png`（在售/可做）、`audit-closing.png`（好评 14）、`audit-prep-tab-research.png`（已研发）
- 改法：`--good:#3f6f3a`（在 `#eef8f1` 上 5.45:1）、`--good-bg:#eef8f1`、`--good-line:#bcdcc5`。13 个绿底全部映射到 `--good-bg`。

**P-21 · 菜单徽章语义撞车：「缺料」和「今日热」是同一种橙，「新品」用的是错误色**
- 界面：准备页·菜单定价
- 现象：`缺料` = `.setup-tag.is-warn`（`#fff0e2` 底 / `#a9663f` 字）；`今日热` = `.setup-tag.is-hot`（`#ffe6cf` 底 / `#8a4d1f` 字）——两个几乎一样的橙，含义相反（一个缺货、一个好卖）。
  `新品` = `.setup-tag.is-new`（`#fde9f1` 粉 / `#a8477a` 字）——粉在其它任何地方都表示「坏」。
- 截图：`audit-prep-tab-menu-scrolled.png`（同一行里 `新品` `今日热` `果茶` `芝士奶盖` 并排）
- 改法：**语义重分配**（不是换色）——`缺料` 移到 `--bad` 家族（与营业页 `缺料` 徽章一致），`今日热` 留在琥珀（`--warn` 家族），
  `新品` 改用 `--accent-soft`（芥末黄浅底）+ `--ink` 字，`今日冷` 保留蓝（`--info`）。

**P-22 · 店面环境卡的 4 种左侧色条是纯装饰噪音**
- 界面：准备页·店面环境
- 现象：`.setup-env-card{border-left:6px solid var(--env-color)}`，灯光=黄、座位=绿、绿植=绿、音乐=紫。
  颜色不对应任何语义，却让 4 张卡看起来在表达 4 件不同的事；其中「座位」和「绿植」还是两种不同的绿。
- 截图：`audit-prep-tab-env.png`
- 改法：`--env-color` 全部统一成 `var(--mango)`（与 `.setup-station` 的工位色逻辑一致：工位色有意义，环境色没有）。
  等级 pip 的填充色同步统一。

**P-23 · 营业页顶栏出现第三种强调色「午市」**
- 界面：营业页顶栏 chip
- 现象：`.svc-peak-chip{background:#ffe9c9;border-color:#d99a5b;color:#7c4a22}` —— 一套独立的橙。
  同屏已有芥末黄（主色）、粉（流失）、绿（堂食）、蓝（状态），再加一个橙。
- 截图：`audit-service-busy.png`、`audit-m-service-busy.png`
- 改法：`午市` 归入 `--warn` 家族（`--warn-bg` / `--warn-line` / `--warn`），与「今日热」共用一套。

**P-24 · 结业页与口碑细项的进度条用了渐变，是全站唯一的两处渐变填充**
- 界面：结业页评级分项、日结页口碑细项
- 现象：`.cert-part-bar b{background:linear-gradient(90deg,#8fb56f,#5bc6b4)}`、`.rep-part-bar b{...}` 同一个渐变。
  其它所有进度条（`.xp-bar`、`.setup-progress`、`.setup-bar`、`.svc-seq-progress`、`.patience-mini`）都是纯色。
- 截图：`audit-ending.png`、`audit-settle-scrolled.png`
- 改法：两处渐变 → `background:var(--matcha)`（纯色），负值分支 → `var(--bad)`。

**P-25 · 店景飘字用了 4 个不在 token 里的颜色**
- 界面：店景实时层
- 现象：`#a23a52`（`.scene-guest em`）、`#b8860b`（VIP 描边 ×2）、`#e89176`（疲劳）、`#8c3348`（`.serve-float.is-bad`）。
- 截图：`audit-service-busy.png`、`audit-service-making.png`
- 改法：`#a23a52`/`#8c3348` → `var(--bad)`；`#b8860b` → `var(--mango)`（VIP 用芥末黄，与 `.svc-order.is-vip` 的 `#d7ac3d` 统一）；`#e89176` → `var(--warn)`。

### 2.5 组件一致性

**P-26 · 同一行里有 3 种按钮重量**
- 界面：准备页·菜单定价（每行）
- 现象：步进器 `.setup-step`（1.5px 描边、无投影）→ 渲染为 1px；「停售」`.btn.btn-sm`（2px 描边 + 2px 硬投影）；
  页面主 CTA `.btn-primary`（2px + 4px）。27px 高的按钮上 4px 的墨（2 描边 + 2 投影）占掉 15%，看起来像个黑块。
- 截图：`audit-prep-tab-menu-scrolled.png`
- 改法：`.setup-toggle` 的 `min-height:27px` → `30px`，`box-shadow` 从 `.btn-sm` 的 `2px 2px 0` 降为 `1.5px 1.5px 0`；
  `.setup-step` 描边 1.5px → 1px 并去掉 `box-shadow`。

**P-27 · 4 处模糊阴影，和「硬偏移投影」的语言直接冲突**
- 界面：HUD、toast、错误横幅、流程条
- 现象：`--shadow-sm:0 6px 16px -14px rgba(42,33,24,.55)` 用在 `.hud`；`.toast{box-shadow:0 6px 20px rgba(0,0,0,.18)}`；
  `.error-banner{box-shadow:0 4px 14px rgba(0,0,0,.12)}`；`.flowbar{box-shadow:0 1px 0 rgba(0,0,0,.25)}`。
  全站 24 种 `box-shadow` 声明里，这 4 种是唯一带模糊的。
- 截图：`audit-prep-tab-prep.png`（HUD 底部那道软影）、`audit-service-busy.png`
- 改法：`--shadow-sm` → `2px 2px 0 var(--ink)`；`.toast` → `3px 3px 0 rgba(42,33,24,.28)`；
  `.error-banner` → `3px 3px 0 var(--bad)`；`.flowbar` 去掉 `box-shadow`。

**P-28 · 4 个弹层/遮罩有 4 套边框、投影、遮罩浓度**
- 界面：玩法说明、暂停、营业中备料、游戏内对话框
- 现象：

  | 层 | 边框 | 投影 | 遮罩 |
  |---|---|---|---|
  | `.modal`（玩法说明） | 3px | `10px 10px 0 var(--ink)` | `rgba(42,33,24,.55)` + `blur(3px)` |
  | `.pause-card` | 3px | `9px 9px 0 var(--ink)` | `rgba(42,33,24,.56)` + `blur(4px)` |
  | `.mt-dlg` | 3px | `8px 8px 0 var(--ink)` | `rgba(42,33,24,.55)` + `blur(3px)` |
  | `.svc-prep-panel` | **2px** | **`0 8px 0 rgba(42,33,24,.2)`** | **`rgba(35,28,21,.36)`，无 blur** |

- 截图：`audit-help-modal.png`、`audit-pause-overlay.png`、`audit-service-prep-drawer.png`
- 改法：`.svc-prep-panel` 对齐 `.modal`：`border-width:3px`、`box-shadow:10px 10px 0 var(--ink)`；
  `.svc-prep-mask` 的遮罩改成 `rgba(42,33,24,.55)` + `backdrop-filter:blur(3px)`。四个投影收敛到 `--sh-4:8px 8px 0 var(--ink)`。

**P-29 · 徽章组件有 5 个近似重复的绿色变体**
- 界面：全站
- 现象：`.setup-tag.is-ok`（`#eef8f1`）、`.setup-tag.is-on`（`#e8f8f0`）、`.svc-badge.is-type`（`#eef7f1`）、`.svc-badge.is-done`（`#eef8f1`）、
  `.cls-count.is-good`（`#eef8f1`）、`.rep-badge`（`#e5f7ec`）——6 个绿底，差 1–3 个色阶，肉眼分不出，但代码里是 6 套。
- 截图：`audit-closing.png`、`audit-service-busy.png`、`audit-prep-tab-menu.png`
- 改法：6 个全部映射到 `--good-bg` / `--good-line` / `--good`。零风险纯换值。

**P-30 · 进度条有 6 种高度、4 种轨道色**
- 界面：全站
- 现象：`.xp-bar` 10px、`.setup-progress` 8px、`.setup-bar` 7px、`.setup-cap-bar` 6px、`.svc-seq-progress` 4px、
  `.patience-mini` 7px、`.cert-part-bar` 8px、`.rep-part-bar` 8px、`.svc-prep-bar` 5px、`.waste-track` 7px、`.scene-guest-bar` 4px、`.scene-stamina` 4px。
  轨道色 `#efe1cd` / `#efe0cd` / `#efe2d0` / `#e6d6c2` / `#e2cdb4` / `#fff`。
- 截图：`audit-prep-tab-staff.png`、`audit-settle-scrolled.png`、`audit-ending.png`
- 改法：收敛成 3 档——`--bar-h-lg:10px`（主进度）、`--bar-h:8px`（卡片内）、`--bar-h-sm:5px`（行内/店景）；轨道统一 `var(--track):#efe1cd`。

**P-31 · 「已解锁 / 未解锁」在备料页和菜单页长得不一样**
- 界面：准备页·备料 vs 菜单定价
- 现象：备料页用 `.setup-tag.is-lock`（虚线描边 + `--ink-3`），菜单页用 `.setup-tag.is-lock` 同一套，但备料页的锁定行还额外加 `.setup-ing.is-locked{opacity:.8}`，菜单页是 `.setup-menu-row.is-locked{background:#f8f1e6}`——一个是降透明度，一个是换底色。
- 截图：`audit-prep-day1-empty.png`（备料锁定行）、`audit-prep-tab-menu.png`
- 改法：统一成「换底色 + 虚线徽章」，去掉 `opacity:.8`（透明度会把描边也一起变淡，导致锁定行的描边比解锁行还轻）。

**P-32 · 禁用态：`.btn:disabled` 只降透明度，按钮看起来像「没加载出来」**
- 界面：准备页·店铺（「搬到商场 · ¥12000」）、研发（「研发」按钮）
- 现象：`.btn:disabled{opacity:.45;box-shadow:none}`。芥末黄降到 45% 透明度后变成米色，和奶油底几乎同色，文字也一起变淡。
- 截图：`audit-prep-tab-location.png`（第 3 张卡）、`audit-prep-tab-research.png`
- 改法：禁用态改成显式配色而不是透明度：`background:#efe2d1;color:var(--ink-3);border-color:#d9c4ab;box-shadow:none`（保持墨线描边，重量不丢，只是变灰）。

**P-49 · 研发节点右上角的价格被层级徽章盖掉最后一位数字，显示的是错的价格**
- 界面：准备页·研发设备（所有可购买节点）
- 现象：`.setup-tree-depth` 是 `position:absolute; right:2px; top:2px`，带不透明底色 `#f7e8d4`；
  而 `.setup-node-head` 是 `justify-content:space-between`，把 `.setup-cost` 顶到同一条右边缘。
  实测**每个节点都重叠 7px**：徽章左边缘 881px，价格右边缘 888px。徽章正好盖住价格的最后一位。
  截图里看到的是 `¥40`（应为 ¥400）、`¥60`（应为 ¥600）、`¥50`（应为 ¥500）、`¥90`（应为 ¥900）——
  **和下方按钮旁的真实价格互相矛盾**，玩家会以为研发只要 40 块。
- 截图：`audit-prep-day1-research.png`（最明显：进阶茶底 `¥40` vs 按钮 `¥400`）、`audit-prep-tab-research.png`（`¥80 2` vs 按钮 `¥800`）
- 改法：`.setup-tree .setup-node-head{padding-right:24px}`，把价格从徽章下面让出来。
  徽章宽 ~19px + `right:2px`，24px 的内边距留 3px 净空。零风险纯 CSS。
  顺带把徽章的语义说清楚：它现在没有任何标签说明是「层级」，建议加 `title="研发层级"`（JS 一处）。

**P-50 · 研发节点的层级徽章在窄屏下同样遮挡，且已研发节点上三个徽章挤在一起**
- 界面：390 宽·研发设备
- 现象：≤620px 下 `.setup-tree` 变单列，节点变宽，但 `.setup-tree-depth` 仍在 `right:2px`，
  而「已研发」标签也在同一行右侧 → 徽章压在「已研发」标签上。
- 截图：`audit-m-prep-tab-research.png`
- 改法：同 P-49 的 `padding-right:24px`；并把 `.setup-tree-depth` 在 ≤620px 下移到节点左上角（`left:2px; right:auto; top:2px`），
  `.setup-tree .setup-node-head{padding-left:24px}`。

### 2.6 店景插画与 UI 的融合、动效

**P-33 · 店景飘字堆叠：两套堆叠系统互相重叠，高峰时把插画整个盖住**
- 界面：营业页、打烊页的左侧店景
- 现象：`.stage-note`（`#stage-notes`，`top:calc(34% + var(--slot)*54px)`）和 `.serve-float`（`#serve-fx`，`top:calc(var(--slot)*30px)`）
  是两套独立的纵向堆叠，起点不同（34% vs 14%），步长不同（54px vs 30px），**必然互相重叠**。
  实测 1440 高峰：7 个飘字占 y 86–306，其中 `serve-float` 第 3 个（236–265）压在 `stage-note`（235–306）上。
  390 高峰：舞台只有 270px 高，7 个飘字占 y 26–202 → **65% 的舞台被遮，店员和黑板都看不见**。
  打烊页更极端：5 个「一口糖 N」+ 2 个「过期」+ 1 个「流失」= 8 个，把挂钟和黑板全盖住。
- 截图：`audit-service-busy.png`、`audit-closing.png`、`audit-m-service-busy.png`、`audit-m-closing.png`（最严重）
- 改法（**本方案最高收益项**）：
  1. `#serve-fx` 最多同时显示 **3** 条（`#serve-fx .serve-float:nth-child(n+4){display:none}`），`#stage-notes` 最多 **2** 条；
  2. 两套系统合并成一套：`#stage-notes` 和 `#serve-fx` 都改成从 `top:52%` 起、步长 34px 的同一个栈（用 `display:flex;flex-direction:column;gap:4px` 替代 absolute + `--slot`）；
  3. 栈放在舞台**左下**（`.stage-customer` 左侧、`.scene-deco-row` 上方），不压挂钟/黑板/招牌；
  4. 飘字加 `max-width:62%` + `white-space:nowrap` + `text-overflow:ellipsis`，避免长文案把栈撑宽。
  前 3 条是纯 CSS；第 3 条如果 `.stage-customer` 已经在左下，需要把栈放到**右上**（`.scene-crew` 位置）——那里现在只有店员 chip，空间够。

**P-34 · 动效：43 个元素有过渡，其余全部没有；曲线全是默认 `ease`；时长散在 .1–.4s**
- 界面：全站
- 现象：实测准备页只有 43 个元素带 `transition`（`.btn` 25、`.setup-tab` 9、`.icon-btn` 4、`.15s` 简写 5）。
  `.setup-step`、`.setup-chip`、`.svc-tab`、`.svc-station-chip`、`.setup-skill`、`.flow-restart`、`.setup-promo` 等**可点元素没有 hover 过渡**。
  曲线：`ease`（默认）用于 41 处，`linear` 用于 2 处，**没有任何一处显式声明缓动函数**。时长：`.1/.12/.13/.15/.2/.25/.4`。
- 截图：静态截图看不出，需 hover 才能验证
- 改法：见 §5 的动效表。核心是 4 条曲线 + 3 档时长，并给所有可点元素补上 `--dur-1` 的 hover/press。

**P-35 · 加载态缺失：切 tab、开门、日结都是「瞬间替换」**
- 界面：准备页 tab 切换、营业页开门、日结页
- 现象：`.setup-body` 的内容在 tab 切换时直接替换，没有淡入；`.screen-root` 之间没有过渡。
  250ms 一次的 `render` 会让任何 CSS 过渡被打断（DOM 被重建），所以**过渡必须加在不会被重建的容器上**。
- 截图：无法截图（瞬时）
- 改法：给 `#setup-root > .setup-shell` 加 `animation:panelIn var(--dur-2) var(--ease-out) both`（`@keyframes panelIn{from{opacity:0;transform:translateY(4px)}}`）。
  注意：`render` 每 250ms 重建 `.setup-shell`，动画会每 250ms 重播 → 必须只在 `activeTab` 变化时加类。
  **纯 CSS 做不到**（需要 JS 在 tab 切换时加一个 `data-tab` 属性，CSS 用 `[data-tab="menu"] .setup-shell{animation:...}` 触发）。所以这条标为「需 JS 配合」。

**P-36 · 「确定打烊」之后没有确认反馈；`提前结束`活动没有二次确认**
- 界面：营业页、准备页·团购活动
- 现象：`.svc-close-confirm` 有二次确认（好）；但 `.setup-campaign .btn` 的「提前结束」直接执行，没有确认，
  而它会作废一个已付费的活动（`cost` 已扣）。
- 截图：`audit-prep-tab-campaign-scrolled.png`
- 改法：给「提前结束」加 `.setup-danger` 样式（`--bad` 描边 + 字），并在 `data-act` 上走 `MT.App` 已有的对话框（`.mt-dlg`）二次确认。属交互改动，标为中风险。

### 2.7 窄屏（390×844）

**P-37 · 70 个可点元素全部低于 44px，最小 22px**
- 界面：390 宽下的营业页
- 现象：实测 70 个可点元素，**70 个高度 < 44px**，63 个 < 32px。最小是 `.svc-station-chip`（22px，10 个）、
  `.flow-restart`（24px）、`.svc-tab`（24px）。`.svc-make-btn` 是 28px（主操作！）。
- 截图：`audit-m-service-busy.png`、`audit-m-prep-tab-menu.png`
- 改法：`@media (max-width:620px)` 统一抬到 40px（不是 44px——44px 会让营业页一屏放不下 3 张卡）：
  `.svc-station-chip{min-height:40px}`、`.svc-tab{min-height:40px}`、`.svc-make-btn{min-height:40px!important}`、
  `.setup-step{width:40px;height:40px}`、`.setup-tab{min-height:40px}`、`.setup-chip{min-height:40px}`、
  `.setup-skill{min-height:36px}`、`.svc-mini-step{width:36px;height:36px}`、`.svc-seq-arrows button{width:28px;height:24px}`、
  `.flow-restart{min-height:36px}`。**这一条会明显拉长页面**，需要和 P-10 的订单卡降噪一起做。

**P-38 · HUD 不吸顶，滚到下面就看不到现金/口碑/时间**
- 界面：390 宽下所有页面
- 现象：`#hud` 的 `position:relative`，`#flowbar` 是 `sticky;top:0`。页面一滚，HUD（165px 高）就消失。
  打烊页整页 2494px 高，滚到「废料处理」时完全看不到现金。
- 截图：`audit-m-prep-tab-menu.png`（滚到 tab 栏后 HUD 已不见）、`audit-m-closing-scrolled.png`
- 改法：`@media (max-width:760px){ .hud{position:sticky;top:38px;z-index:19} }`，并把 HUD 压成两行
  （品牌 + 天数 + 暂停/帮助 一行；现金/口碑/时间 一行），从 165px 降到 ~96px。

**P-39 · 流水线与制作顺序在 390 下被横向裁切，且没有滚动提示**
- 界面：营业页流水线、手工制作台
- 现象：`.svc-line-track` clientWidth 320 / scrollWidth 404；`.svc-seq-steps` 同理（`svc-seq-step` right=522 > 390）。
  `overflow-x:auto` 但没有渐隐遮罩、没有滚动条（`scrollbar-width:thin` 在触屏上不显示），玩家不知道右边还有东西。
- 截图：`audit-m-service-busy.png`（第 4 个节点「出杯/配送」被裁）、`audit-m-service-making.png`
- 改法：① `.svc-line-track` 加右侧渐隐遮罩（`mask-image:linear-gradient(90deg,#000 82%,transparent)`）；
  ② `.svc-line-node` 的 `min-width:88px` → `72px`，让 4 个节点在 320px 里排得下（4×72 + 3×4 = 300px）；
  ③ `.svc-seq-step` 的 `flex:1 0 86px` → `flex:1 1 0;min-width:0`，让 5 步挤进一行，字号降到 11px。

**P-40 · 准备页 tab 栏在 390 下换行成 2 行，占掉 70px**
- 界面：390 宽准备页
- 现象：`@media (max-width:620px){.setup-tabs{flex-wrap:wrap}}` → 9 个页签换 2 行。
  换行本身没错（比裁切好），但它不吸顶，滚到下面就看不到当前在哪个 tab。
- 截图：`audit-m-prep-tab-menu.png`、`audit-m-prep-tab-research.png`
- 改法：`.setup-tabs` 在 ≤620px 下改成 `position:sticky;top:0;z-index:5`（配合 P-38 的吸顶 HUD 需要错开 `top`），
  或者保持 2 行但在 `.setup-tabs` 上加一个 `background:var(--paper)` + 下边框，滚到时能压住内容。

**P-41 · 390 下营业页订单卡：3 个按钮挤在一行，「告知售罄」被压到 84px 宽**
- 界面：390 宽营业页
- 现象：`.svc-order-foot` 是 flex-wrap，`亲手制作` + `加急` + `告知售罄` 在 390 下勉强排一行，按钮文字贴边。
- 截图：`audit-m-service-busy.png`
- 改法：≤620px 下 `.svc-order-actions` 换行到第二行并 `width:100%`，两个次要按钮 `flex:1`。

**P-42 · 390 下结业页：3×3 统计格变成 2 列，第 9 格孤零零**
- 界面：390 宽结业页
- 现象：`.cert-stats{grid-template-columns:repeat(2,1fr)}`（≤760px），9 个格子 → 4 行 + 1 个孤儿。
- 截图：`audit-m-ending.png`
- 改法：把 9 个统计项按语义重组成 8 个（合并「总净利」与「最终现金」？不，语义不同）。
  更好的做法：≤620px 下改成 `grid-template-columns:repeat(3,1fr)` + 缩小 `.cert-stat b` 到 15px、label 到 11px，9 个排 3×3。

**P-43 · 390 下 8 个断点同时生效，其中 3 个在抢同一个属性**
- 界面：全站
- 现象：四份样式表用了 7 个不同的断点值——`1180 / 1080 / 980 / 900 / 760 / 720 / 620 / 430 / 400`。
  在 390px 宽下，**其中 8 个媒体块同时生效**。同一个 `.stage-card` 的 `height` 被声明了 5 次：
  `360px`(styles.css@980) / `340px`(styles.css@1080) / `330px`(game.css@1080) / `310px`(styles.css@760) / `290px`(styles.css v2@760) / `270px`(game.css@760, styles.css v2@430)。
  `.world-grid` 被声明了 4 次（styles.css v1 / v2 / game.css / 各自的媒体块）。
- 截图：`audit-m-service-busy.png`、`audit-m-closing.png`
- 改法：见 §6 的断点收敛表。**这是窄屏一切问题的根因**，必须先做。

**P-44 · 390 下标题页底部 100px 空白；桌面端标题页左右两栏之间 140px 空隙**
- 界面：标题页
- 现象：390 下 hero 插画结束在 y≈745，到 844 之间全空。1440 下 `.title-grid` 的 `gap:clamp(24px,4vw,62px)` + `.hero-art{padding:16px 10px 24px}` 让两栏之间出现 ~140px 的空档。
- 截图：`audit-m-title.png`、`audit-title.png`
- 改法：≤430px 下 `.screen-title{padding-bottom:0}` + `.hero-art{padding:8px 6px 0}`；桌面端 `.title-grid` 的 `gap` 收到 `clamp(24px,3vw,44px)`。

### 2.8 空状态 / 禁用态 / 加载态 / 悬停按下态

**P-45 · 空状态框统一 80–90px 高，只放一行字**
- 界面：准备页员工（「还没招人。」）、资金（「没有未还贷款。」）、营业页（「还没来客人。」）、日结评价（「今天没有评价。」）
- 现象：`.empty-hint{padding:18px 14px}` + 虚线框，4 处空状态都是 80–90px 高放 10.5px 的一行字。
  营业页「还没来客人。」的框高 110px。
- 截图：`audit-prep-day1-staff-locked.png`、`audit-prep-tab-bank.png`、`audit-service-busy.png`（空态版）、`audit-settle-scrolled.png`
- 改法：`.empty-hint{padding:12px 14px}` + 加一个 20px 的空杯/空盘 SVG（`MTArt.cup` 已可用，渲染一个空杯即可）。
  纯 CSS 只能改高度；加插画需要 JS 一行。

**P-46 · 悬停/按下态只有 43 个元素有，其余可点元素是「死的」**
- 界面：全站
- 现象：`.setup-step`、`.setup-chip`、`.svc-tab`、`.svc-station-chip`、`.setup-skill`、`.flow-restart`、`.setup-promo`（有）、`.waste-option`（有）、
  `.svc-line-node`、`.cls-trend-range`、`.setup-retire-link`、`.setup-inline-link`、`.setup-shop-name` 都没有 `transition`，
  其中 `.svc-line-node` / `.setup-skill` / `.cls-trend-range` 连 `:hover` 样式都没有。
- 截图：需 hover 验证
- 改法：给所有可点元素统一加：
  ```css
  .setup-step,.setup-chip,.svc-tab,.svc-station-chip,.setup-skill,.flow-restart,
  .svc-line-node,.cls-trend-range,.setup-shop-name,.setup-inline-link,.setup-retire-link{
    transition:background var(--dur-1) var(--ease-out),border-color var(--dur-1) var(--ease-out),
               color var(--dur-1) var(--ease-out),transform var(--dur-1) var(--ease-out);
  }
  ```
  并给 `.svc-line-node:hover` / `.setup-skill:hover` / `.cls-trend-range:hover` 补 `border-color:var(--ink);background:var(--accent-soft)`。

**P-47 · 焦点态用 `--berry` 描边，和「坏」语义撞车**
- 界面：全站
- 现象：`button:focus-visible,a:focus-visible{outline:3px solid var(--berry);outline-offset:3px}`。
  键盘焦点环是粉的，而粉在别处表示错误/流失。
- 截图：需键盘操作验证
- 改法：`outline:3px solid var(--mango);outline-offset:3px`（芥末黄在奶油底上 8.56:1，够显眼且不撞语义）。
  零风险纯换值。

**P-48 · 「可做/缺料」徽章在备料页是「已解锁」这个无关语义**
- 界面：准备页·备料
- 现象：备料页每行右侧都挂一个 `.setup-tag.is-ok`「已解锁」，26 行里 20 行都有。它不表示任何状态变化，只是重复。
- 截图：`audit-prep-tab-prep.png`、`audit-m-prep-tab-prep.png`
- 改法：只在「本工位可备但你还没备」的原料上显示「未备」，已备的显示「已备 N 份」。属文案+JS，标为可选。

---

## 3. 设计 token 表

> 全部落在 **`game/styles.css` 的 `:root`**（第 11–33 行）。其余三份文件只引用 `var()`，不再写死值。
> 「现状」列里带 `*` 的是实测计算值，不是声明值。

### 3.1 颜色

| token | 现状 | 目标 | 落点 | 说明 |
|---|---|---|---|---|
| `--ink` | `#2a2118` | **不变** | `styles.css:12` | 墨线/正文，14.74:1 |
| `--ink-2` | `#6b5543` | **不变** | `styles.css:13` | 次要文字，6.87:1 |
| `--ink-3` | `#9b836d`（3.50:1） | **`#7d6855`**（5.09:1 / 4.70:1） | `styles.css:14` | 次要文字。**全站 184 个 10.5px 文本节点主要用它** |
| `--ink-4` | — | **`#9b836d`** | `styles.css` 新增 | 原 `--ink-3` 的值。**只准用于非文字**：点、分隔线、禁用描边 |
| `--cream` | `#fff6e7` | **不变** | `styles.css:15` | 页面底 |
| `--paper` | `#fffdf8` | **不变** | `styles.css:16` | 卡片底 |
| `--surface-2` | — | **`#fffaf1`** | 新增 | 内嵌卡。替换 `#fffcf5 #fffdf7 #fffaf1 #fffaf2 #fffaf0 #fffbf3 #fffbf4 #fff8ec #fff8eb` |
| `--surface-3` | — | **`#fbf2e4`** | 新增 | 虚线提示条/统计格。替换 `#fbf3e6 #fbf2e4 #fbf0de #f2efe3 #f8f1e6 #f7ecdc #f9efe1 #f6e6cf #f3e4cf #f1e2cb` |
| `--line-1` | — | **`#ead9c6`** | 新增 | 发丝分隔线。替换 `#ead9c6 #eee0cd #ecdcc8 #e8d5bf #e8d6bf` |
| `--line-2` | — | **`#d9c4ab`** | 新增 | 卡片描边。替换 `#d9c4ab #d9c1a7 #d8c1a7 #d8c2a8 #dcc5a9 #dcc5a8 #d7bea4 #dec9b1 #dfc9af #e0cdb6 #e3d0b9 #e6d1b9 #e2cfb8 #e3cdb4 #d8c1a6 #e0c9ae #e0c9ae #e3b1b8` |
| `--line-3` | `--line:#2a2118` | **不变** | `styles.css:24` | 墨线描边 |
| `--mango` | `#f2b441` | **不变** | `styles.css:22` | 品牌主色 |
| `--accent-soft` | — | **`#fff4d9`** | 新增 | 选中/悬停底。替换 `#fff3d9 #fff4d9 #fff4cf #fff3dd #fff8e8 #ffe9c9 #fff1d6 #fff6e8` |
| `--bad` | — | **`#b53a54`**（4.90:1 on `--bad-bg`） | 新增 | 坏/警示的文字与图标 |
| `--bad-bg` | — | **`#ffe9ee`** | 新增 | 坏/警示的底。替换 `#ffe3e8 #ffe9ee #fff0f3 #fff7f9 #fff4f6 #fff1f3 #fff6f6 #fdecef #ffdbe4` |
| `--bad-line` | — | **`#e8b6c2`** | 新增 | 坏/警示的描边。替换 `#e8b6c2 #e4a0ae #e8b7cd #c98a8a #efb7c2 #d8a7ad #e3b1b8` |
| `--bad-fill` | `--berry:#ef7d9a` | **`#ef7d9a`（保留值，改名）** | `styles.css:20` | **只准当填充色**，上面必须压 `--ink`（6.07:1）。禁止当文字色 |
| `--good` | `--matcha-deep:#5c8f55`（3.50:1） | **`#3f6f3a`**（5.45:1） | `styles.css:19` 改名 | 好/通过的文字与图标 |
| `--good-bg` | — | **`#eef8f1`** | 新增 | 好/通过的底。替换 `#e9faf3 #edf9f2 #e8f8f0 #eef7f1 #e5f7ec #eef8f1 #f1faf4 #e4f2df #f4fbf6 #f7fdf9 #e7f4ed #eef9f2 #eff8f1` |
| `--good-line` | — | **`#bcdcc5`** | 新增 | 好/通过的描边。替换 `#b9d8c2 #bcdcc5 #cfe2d4 #8fc0a0 #b9dec9` |
| `--good-fill` | `--matcha:#7fae6f` | **`#7fae6f`（保留值，改名）** | `styles.css:18` | 进度条填充 |
| `--warn` | — | **`#8a5a18`**（5.36:1 on `--warn-bg`） | 新增 | 注意（不是错误）：今日热、午市、优先、制作中 |
| `--warn-bg` | — | **`#fff3d9`** | 新增 | 替换 `#fff3d9 #ffe6cf #ffe9c9 #fff0e2` |
| `--warn-line` | — | **`#e6c98e`** | 新增 | 替换 `#e6c98e #e0a66d #d99a5b #d9a441 #e8c6a3` |
| `--info` | — | **`#35657f`**（5.61:1） | 新增 | 中性信息：订单状态、今日冷 |
| `--info-bg` | — | **`#e8f3f8`** | 新增 | 替换 `#e8f3f8 #e4f2f7` |
| `--info-line` | — | **`#b9d4e4`** | 新增 | 替换 `#b9d4e4 #a8c9d8` |
| `--mint` | `#5bc6b4` | **不变** | `styles.css:21` | 「营业中」状态标签底 |
| `--taro` | `#9a7fd1` | **不变** | `styles.css:17` | 锁定点 |
| `--caramel` `--caramel-deep` `--sky` `--peach` | — | **删除** | `styles.css:19-23` | 全站零引用（实测 `var()` 引用列表里没有它们） |
| `--track` | — | **`#efe1cd`** | 新增 | 进度条轨道。替换 `#efe1cd #efe0cd #efe2d0 #e6d6c2 #e2cdb4` |

**语义重分配（不是换色，是改归属）**：

| 元素 | 现状 | 目标 | 理由 |
|---|---|---|---|
| 菜单 `缺料` `.setup-tag.is-warn` | 琥珀（`#fff0e2`/`#a9663f`） | **`--bad` 家族** | 缺料是问题；营业页的「缺料」徽章本来就是粉的，两处必须一致 |
| 菜单 `今日热` `.setup-tag.is-hot` | 琥珀（`#ffe6cf`/`#8a4d1f`） | **`--warn` 家族** | 保留琥珀，但和「缺料」彻底分开 |
| 菜单 `新品` `.setup-tag.is-new` | 粉（`#fde9f1`/`#a8477a`） | **`--accent-soft` 底 + `--ink` 字** | 粉在全站表示「坏」，新品不能是粉的 |
| 营业页 `午市` `.svc-peak-chip` | 独立橙（`#ffe9c9`/`#7c4a22`） | **`--warn` 家族** | 与「今日热」共用 |
| 营业页 `优先` `.svc-badge.is-priority` | 独立橙（`#ffe6cf`/`#8a4d1f`） | **`--warn` 家族** | 同上 |
| 店面环境 4 张卡的 `--env-color` | 黄/绿/绿/紫 | **全部 `var(--mango)`** | 装饰色无语义，是噪音 |
| VIP 描边 `#b8860b` / `#d7ac3d` | 暗金 | **`var(--mango)`** | 与 `.svc-order.is-vip` 统一 |
| 结业/口碑进度条渐变 | `linear-gradient(90deg,#8fb56f,#5bc6b4)` | **`var(--good-fill)` 纯色** | 全站唯一的渐变填充 |
| 结业负值条 `#d9536f` | 独立红 | **`var(--bad)`** | 收敛 |
| 店景飘字 `#a23a52` `#8c3348` `#e89176` | 独立色 | **`--bad` / `--bad` / `--warn`** | 收敛 |
| `.svc-flow` `#a18b72` `#4f8f78` `#d3bda4` | 独立色 | **`--ink-3` / `--good` / `--line-2`** | `#a18b72` 3.18:1 不过关 |
| `.svc-line-arrow` `#c4a678` | 2.23:1 | **`--line-2`** | 箭头是装饰，但 2.23:1 太淡 |
| `.setup-tree-depth` `#987d61` | 3.80:1 | **`--ink-3`** | 收敛 |
| `.setup-skill` `#755f49` | 5.79:1 ✓ | **`--ink-2`** | 收敛到已有 token |
| `.setup-xp-row` `#987d61` / `.svc-staff-xp` | 3.80:1 | **`--ink-3`** | 收敛 |
| `.svc-seq-note` `#9a836b` | 3.46:1 | **`--ink-3`** | 收敛 |

### 3.2 描边

| token | 现状 | 目标 | 落点 |
|---|---|---|---|
| `--bw-1` | 散落 `1px` / `1.5px`（**1.5px 实测计算为 1px**） | **`1px`** | 新增 |
| `--bw-2` | 散落 `2px` | **`2px`** | 新增 |
| `--bw-3` | 散落 `3px` | **`3px`** | 新增 |

**规则**：`1px` = 行分隔 / 内嵌元素；`2px` = 卡片 / 按钮 / 徽章 / 输入框；`3px` = 6 个大容器（`.stage-card` `.work-card` `.receipt-card` `.cert` `.modal` `.pause-card`）。
**全站 ~80 处 `1.5px` 声明改成 `1px` 或 `2px`，不允许出现 1.5px。**

### 3.3 字号与行高

| token | 现状 | 目标 | 替换 |
|---|---|---|---|
| `--fs-micro` | `10.5px`（184 处） | **`11px`** | 全部 `font-size:10.5px` |
| `--fs-xs` | `11px`(40) `11.5px`(23) | **`12px`** | 全部 `11px` / `11.5px` |
| `--fs-sm` | `12px`(6) `12.5px`(5) `13px`(41) | **`13px`** | 全部 `12px` / `12.5px` |
| `--fs-md` | `14px`(3) `15px` `16px` | **`15px`** | 全部 `14px` / `15px` / `16px` |
| `--fs-lg` | `17px` `18px`(1) `19px`(2) | **`18px`** | 全部 `17px` / `18px` / `19px` |
| `--fs-xl` | `20–26px` | **`22px`** | 全部 `20/21/22/24/25/26px` |
| `--fs-2xl` | `28–36px` | **`32px`** | 全部 `28/30/32/34/36px` |
| `--fs-display` | `clamp(58px,7.6vw,112px)` / `clamp(52px,7vw,74px)` | **不变** | 标题 h1、评级徽章 |
| `--lh-tight` | 散落 `1.05 1.08 1.1 1.15 1.2 1.25` | **`1.2`** | 标题/大数字 |
| `--lh-body` | 散落 `1.45 1.5 1.55 1.6 1.65 1.7 1.8 1.85` | **`1.6`** | 正文/说明 |
| `--ls-wide` | 散落 `.22 .24 .25 .34em` | **`.24em`** | 英文 kicker / eyebrow |
| `--ls-mid` | 散落 `.05 .06 .08 .1 .12 .14 .16 .18em` | **`.14em`** | 中文小标签 |
| `--ls-none` | 散落 `0 .01 .02 .03 .04em` | **`0`** | 其它 |
| `--fw-bold` | 散落 `700 800 850 900` | **`900`** | 标题/标签（`850` 不是标准字重，删掉） |
| `--fw-body` | 散落 `600 700` | **`600`** | 正文 |

### 3.4 间距

| token | 目标 | 替换 |
|---|---|---|
| `--sp-1` | **`2px`** | `2px` |
| `--sp-2` | **`4px`** | `3px` `4px` |
| `--sp-3` | **`8px`** | `5px` `6px` `7px` `8px` |
| `--sp-4` | **`12px`** | `9px` `10px` `11px` `12px` |
| `--sp-5` | **`16px`** | `14px` `16px` |
| `--sp-6` | **`20px`** | `18px` `20px` |
| `--sp-7` | **`28px`** | `22px` `24px` `26px` `28px` |
| `--sp-8` | **`40px`** | `32px` `40px` `44px` |

**规则**：卡片内边距统一 `10px`（小卡）/ `12px`（中卡）/ `16px`（大卡）；卡片之间 `gap:10px`；区块之间 `gap:16px`；
同组元素之间 `gap:4px`；标签之间 `gap:3px`（保留，因为徽章行确实需要更紧）。

### 3.5 圆角

| token | 现状（实测分布） | 目标 | 替换 |
|---|---|---|---|
| `--r-1` | `4px` `5px`(23) `6px`(42) `7px`(53) | **`6px`** | 微徽章、步进器、小标签 |
| `--r-2` | `8px`(30) `9px`(12) `10px`(7) | **`9px`** | 小卡、统计格、输入框 |
| `--r-3` | `11px`(6) `12px`(8) `13px` `14px`(6) | **`12px`** | 卡片、面板 |
| `--r-4` | `15px` `16px`(2) `17px` `18px` | **`16px`** | 按钮、订单卡 |
| `--r-5` | `20px`(2) `22px` `24px`(3) | **`24px`** | 大容器、弹层 |
| `--r-pill` | `99px` `999px`(37) `50%`(16) | **`999px`** | 胶囊标签（`50%` 保留给圆形头像） |
| `--r-lg` `--r-md` `--r-sm` | `24px` `16px` `11px` | **删除** | 全站只用了 11 次，改名合并进上面 5 档 |

### 3.6 阴影

| token | 现状 | 目标 | 用途 |
|---|---|---|---|
| `--sh-1` | 散落 `1.5px 1.5px 0`（4 种透明度，共 75 个元素） | **`1.5px 1.5px 0 var(--ink)`** | 小徽章、步进器、图标块 |
| `--sh-2` | 散落 `2px 2px 0`（`var(--ink)` / `rgba(...,.16)` / `.12` / `.14` / `.18`） | **`2px 2px 0 var(--ink)`** | `.btn-sm`、`.card`、订单卡 |
| `--sh-3` | 散落 `3px 3px 0` / `4px 4px 0` / `5px 5px 0` | **`4px 4px 0 var(--ink)`** | `.btn`、`.icon-btn`、`.btn-lg`、评级徽章 |
| `--sh-4` | 散落 `8px 8px 0` / `9px 9px 0` / `10px 10px 0` | **`8px 8px 0 var(--ink)`** | 弹层、暂停卡、对话框 |
| `--sh-card` | `--shadow:0 1px 0 rgba(42,33,24,.05),5px 6px 0 rgba(42,33,24,.10)` | **`5px 6px 0 rgba(42,33,24,.10)`**（去掉 `0 1px 0` 那层） | 6 个大容器 |
| `--shadow-sm` | `0 6px 16px -14px rgba(42,33,24,.55)`（**模糊**） | **`2px 2px 0 var(--ink)`** | `.hud` |
| — | `.toast{box-shadow:0 6px 20px rgba(0,0,0,.18)}`（**模糊**） | **`3px 3px 0 rgba(42,33,24,.28)`** | toast |
| — | `.error-banner{box-shadow:0 4px 14px rgba(0,0,0,.12)}`（**模糊**） | **`3px 3px 0 var(--bad)`** | 错误横幅 |
| — | `.flowbar{box-shadow:0 1px 0 rgba(0,0,0,.25)}` | **`none`** | 满幅深色条，阴影不可见 |
| — | `.svc-prep-panel{box-shadow:0 8px 0 rgba(42,33,24,.2)}` | **`8px 8px 0 var(--ink)`** | 对齐 `.modal` |
| — | `.hero-frame{box-shadow:6px 7px 0 rgba(42,33,24,.16)}` | **不变** | 标题页插画框，唯一的「软」投影，是刻意的 |

**硬规则：全站不允许出现 `blur` 值。**

### 3.7 动效

| token | 现状 | 目标 |
|---|---|---|
| `--ease-out` | 无（全站默认 `ease`） | **`cubic-bezier(.2,.8,.2,1)`** — 进入、按下回弹、hover |
| `--ease-in-out` | 无 | **`cubic-bezier(.45,0,.2,1)`** — 位移、尺寸变化、进度条 |
| `--ease-spring` | 无 | **`cubic-bezier(.34,1.56,.64,1)`** — 徽章弹出、飘字 |
| `--dur-1` | 散落 `.1 .12 .13 .15s` | **`120ms`** — 控件 hover / press |
| `--dur-2` | 散落 `.2 .25s` | **`220ms`** — 面板、tab、进度条 |
| `--dur-3` | 散落 `.35 .4s` | **`380ms`** — 店景、覆盖层 |

---

## 4. 按文件分组的改动清单

> 格式：`选择器` → `属性：旧值 → 新值`。
> **零风险** = 纯换值，不改结构、不改 DOM、不改交互。

### 4.1 `game/styles.css` —— token 与基础组件

#### A. `:root`（第 11–33 行）— 零风险

```
--ink-3: #9b836d                    → #7d6855
--berry: #ef7d9a                    → 改名 --bad-fill: #ef7d9a
--matcha: #7fae6f                   → 改名 --good-fill: #7fae6f
--matcha-deep: #5c8f55              → 改名 --good: #3f6f3a
--caramel / --caramel-deep / --sky / --peach   → 删除（零引用）
--shadow-sm: 0 6px 16px -14px rgba(42,33,24,.55)  → 2px 2px 0 var(--ink)
--shadow: 0 1px 0 rgba(42,33,24,.05),5px 6px 0 rgba(42,33,24,.10)  → 5px 6px 0 rgba(42,33,24,.10)
--r-lg / --r-md / --r-sm            → 删除（合并进 --r-1..--r-5）
```
新增（按 §3 全表）：`--ink-4 --surface-2 --surface-3 --line-1 --line-2 --bad --bad-bg --bad-line --good-bg --good-line --warn --warn-bg --warn-line --info --info-bg --info-line --track --bw-1 --bw-2 --bw-3 --fs-micro..--fs-display --lh-tight --lh-body --ls-wide --ls-mid --ls-none --fw-bold --fw-body --sp-1..--sp-8 --r-1..--r-5 --r-pill --sh-1..--sh-4 --sh-card --ease-out --ease-in-out --ease-spring --dur-1 --dur-2 --dur-3`

#### B. 焦点态 — 零风险

```
button:focus-visible,a:focus-visible
  outline: 3px solid var(--berry)   → 3px solid var(--mango)
```

#### C. `.btn` 家族 — 零风险

```
.btn
  transition: transform .12s,box-shadow .12s,background .12s
    → transform var(--dur-1) var(--ease-out),box-shadow var(--dur-1) var(--ease-out),background var(--dur-1) var(--ease-out)
  box-shadow: 3px 3px 0 var(--ink)  → var(--sh-3)
  border-radius: 14px                → var(--r-4)
.btn:hover   box-shadow: 4px 4px 0 var(--ink)  → 5px 5px 0 var(--ink)
.btn:active  box-shadow: 1px 1px 0 var(--ink)  → 2px 2px 0 var(--ink)
.btn-lg      box-shadow: 4px 4px 0 var(--ink)  → var(--sh-3);  border-radius: 16px → var(--r-4)
.btn-sm      box-shadow: 2px 2px 0 var(--ink)  → var(--sh-2);  border-radius: 10px → var(--r-2)
.btn:disabled,.btn[aria-disabled="true"]
  opacity: .45                       → 1
  background: (继承)                 → #efe2d1
  color: (继承)                      → var(--ink-3)
  border-color: (继承)               → var(--line-2)
  box-shadow: none                   → none（保留）
.btn-ghost   text-decoration: underline  → 保留（下划线是它唯一的可点信号）
```
新增 `.btn-danger{background:var(--bad);color:var(--paper);border-color:var(--ink);box-shadow:var(--sh-3)}`
（`--paper` on `--bad #b53a54`：L_bad≈0.1351，L_paper≈0.975 → 5.26:1 ✓）

#### D. HUD — 零风险

```
.hud           box-shadow: var(--shadow-sm)  → var(--sh-2)
               border-radius: 20px           → var(--r-5)
.hud-phase     border-radius: 999px           → var(--r-pill)
.stat-k        font-size: 10.5px              → var(--fs-micro)
               letter-spacing: .16em          → var(--ls-mid)
               color: var(--ink-3)            → var(--ink-3)（新值）
.brand-text small  font-size: 10.5px          → var(--fs-micro)
                   letter-spacing: .22em      → var(--ls-wide)
.day-chip span     font-size: 10.5px          → var(--fs-micro)
.speed-btn         font-size: 10.5px          → var(--fs-micro)
```

#### E. 店景层 — 零风险

```
.scene-tag     font-size: 10.5px        → var(--fs-micro)
               letter-spacing: .12em    → var(--ls-mid)
.stage-hint    font-size: 10.5px        → var(--fs-micro)
.queue-pill    font-size: 10.5px        → var(--fs-micro)
.stage-name    font-size: 10.5px        → var(--fs-micro)
.speech        font-size: 12.5px        → var(--fs-sm)
.stage-note b  font-size: 15px          → var(--fs-md)
.stage-note span font-size: 10.5px      → var(--fs-micro)
.stage-note.perfect background: #e9faf3 → var(--good-bg)
.stage-note.good    background: #fff4d9 → var(--accent-soft)
.stage-note.okay    background: #f0eafb → var(--info-bg)
.stage-note.miss    background: #ffe9ee → var(--bad-bg)
```

#### F. 弹层 / 提示 — 零风险

```
.modal         box-shadow: 10px 10px 0 var(--ink)  → var(--sh-4)
               border-radius: 24px                 → var(--r-5)
.pause-card    box-shadow: 9px 9px 0 var(--ink)    → var(--sh-4)
               border-radius: 22px                 → var(--r-5)
.pause-card h2 font-size: 32px                     → var(--fs-2xl)
.pause-note    font-size: 10.5px                   → var(--fs-micro)
.toast         box-shadow: 0 6px 20px rgba(0,0,0,.18)  → 3px 3px 0 rgba(42,33,24,.28)
               transition: opacity .2s,transform .2s
                 → opacity var(--dur-2) var(--ease-out),transform var(--dur-2) var(--ease-out)
.error-banner  box-shadow: 0 4px 14px rgba(0,0,0,.12)  → 3px 3px 0 var(--bad)
               background: #ffdbe4                → var(--bad-bg)
               border: 2px solid #b93c5b          → 2px solid var(--bad)
               color: #7d1f37                     → var(--bad)
.help-step     border: 1.5px solid #e0cdb6        → 1px solid var(--line-2)
               background: #fffbf4                → var(--surface-2)
.help-note     background: #fff3d9                → var(--warn-bg)
               border: 1px dashed #e0b96e         → 1px dashed var(--warn-line)
```

#### G. 小票 / 结业 — 零风险（除 P-05）

```
.receipt-card      box-shadow: var(--shadow)      → var(--sh-card)
.receipt-shop      letter-spacing: .25em          → var(--ls-wide)
.receipt-head h2   font-size: 26px                → var(--fs-xl)
.receipt-stamp     border: 2px solid var(--berry) → 2px solid var(--bad)
                   color: var(--berry)            → var(--bad)
.rline             font-size: 12px                → var(--fs-xs)
.rline.total       background: var(--mango)       → 保留（正值）
.rline.total.is-neg  （新增类）background: var(--mango) → var(--bad-bg);  color: var(--bad)
.cert-seal         background: var(--berry)       → var(--bad-fill)
                   color: var(--paper)            → var(--ink)      ← 2.54:1 → 6.07:1
.cert-kicker       letter-spacing: .24em          → var(--ls-wide)
.cert-copy h1      font-size: clamp(28px,4vw,42px) → 保留（display 级）
.cert-story        font-size: 12px                 → var(--fs-xs)
.cert-stat         border: 1.5px solid #e0cdb6    → 1px solid var(--line-2)
                   background: #fffaf1            → var(--surface-2)
.cert-stat span    font-size: 10.5px              → var(--fs-micro)
                   letter-spacing: .1em           → var(--ls-mid)
.cert-stat b       font-size: 19px                → var(--fs-lg)
.cert-stat em      font-size: 10.5px              → var(--fs-micro)
.cert-note         font-size: 10.5px              → var(--fs-micro)
```

#### H. 流程条 — 零风险

```
.flowbar           box-shadow: 0 1px 0 rgba(0,0,0,.25)  → none
.flow-steps li     font-size: 10.5px  → var(--fs-micro)
                   transition: .15s   → background var(--dur-1) var(--ease-out),color var(--dur-1) var(--ease-out)
.flow-steps li b   font-size: 10.5px  → var(--fs-micro)
.flow-restart      font-size: 10.5px  → var(--fs-micro)
                   min-height: 26px   → 30px
                   transition: .15s   → background var(--dur-1) var(--ease-out),color var(--dur-1) var(--ease-out),border-color var(--dur-1) var(--ease-out)
```

#### I. 标题页 — 零风险

```
.title-en     letter-spacing: .34em  → var(--ls-wide)
.title-foot   font-size: 10.5px       → var(--fs-micro)
              color: var(--ink-3)     → var(--ink-3)（新值，3.50→5.09:1）
.title-grid   gap: clamp(24px,4vw,62px)  → clamp(24px,3vw,44px)
```

#### J. 响应式 — 见 §6

### 4.2 `game/styles/game.css` —— shell 与店景实时层

#### A. 店景飘字（P-33，最高收益）— 零风险（纯 CSS）

```
#stage-notes { position: static }
  → #stage-notes {
      position:absolute; right:3%; top:52%; z-index:20;
      display:flex; flex-direction:column-reverse; align-items:flex-end; gap:4px;
      pointer-events:none;
    }

#stage-notes .stage-note { top: calc(34% + var(--slot,0) * 54px) }
  → #stage-notes .stage-note { position:static; left:auto; top:auto; transform:none; animation:notePop 2.1s var(--ease-spring) both }
  （.stage-note 本身在 styles.css 里是 position:absolute;left:50%;top:34%，这里覆盖掉）

#stage-notes .stage-note:nth-child(n+3) { display:none }     ← 最多 2 条

#serve-fx { position:absolute; left:0; right:0; top:14%; z-index:7; height:0 }
  → #serve-fx {
      position:absolute; right:3%; top:52%; z-index:7;
      display:flex; flex-direction:column-reverse; align-items:flex-end; gap:4px;
      pointer-events:none;
    }
  （与 #stage-notes 同一个栈位，靠 z-index 分层；两者都在右上，不压挂钟/黑板/招牌）

.serve-float { position:absolute; left:50%; top:calc(var(--slot,0) * 30px) }
  → .serve-float { position:static; left:auto; top:auto; max-width:62%; white-space:nowrap; overflow:hidden; text-overflow:ellipsis }
.serve-float:nth-child(n+4) { display:none }                ← 最多 3 条
.serve-float.is-bad  color: #8c3348  → var(--bad)
.serve-float.is-good background: #e9faf3 → var(--good-bg)
.serve-float.is-info background: #fff4d9 → var(--accent-soft)
```

**为什么放右上**：`.scene-guests`（排队客人）在左上 `left:3%;top:52px`，`.stage-customer`（当前客人 + 气泡）在左下，
`.scene-deco-row` 在左下 `bottom:56px`，`.scene-crew` 在右侧 `right:3%;bottom:40%`。
右上角（招牌右侧、雨棚下方）目前完全空着，是唯一能放 5 条飘字又不压插画的位置。
如果 `.scene-crew` 在右侧有内容，把栈的 `top` 从 `52%` 降到 `30%`。

#### B. 店景配色 — 零风险

```
.scene-guest em            color: #a23a52  → var(--bad)
.scene-guest.is-vip        border-color: #b8860b  → var(--mango)
                           box-shadow: 2px 2px 0 #b8860b  → 2px 2px 0 var(--mango)
.scene-crew-chip.is-tired .scene-crew-dot   background: #e89176  → var(--warn)
.scene-crew-chip           font-size: 10.5px → var(--fs-micro)
.scene-crew-chip           color: #6b5543   → var(--ink-2)
.scene-guest b / em        font-size: 10.5px → var(--fs-micro)
.scene-guest-more          font-size: 10.5px → var(--fs-micro)
.scene-deco                font-size: 10.5px → var(--fs-micro)
.scene-deco.is-plant       background: #e4f2df → var(--good-bg)
.scene-deco.is-lamp        background: #fff4d9 → var(--accent-soft)
.scene-deco.is-seat        background: #fde9c9 → var(--warn-bg)
.scene-deco.is-note        background: #f0e6ff → var(--info-bg)
.scene-guest-bar           background: #e6d6c2 → var(--track)
.scene-stamina             background: #e6d6c2 → var(--track)
@keyframes crewError 里 #ffdbe4 / #ffe9ee → var(--bad-bg)
.stage-customer.is-vip .stage-avatar  border-color: #b8860b → var(--mango)
                                       box-shadow: 4px 4px 0 #b8860b → 4px 4px 0 var(--mango)
.stage-customer.is-vip .stage-name    background: #ffe9a8 → var(--accent-soft)
.scene-sky.is-morning / is-noon / is-evening / is-night   → 保留（天空渐变是插画的一部分）
```

#### C. 布局覆盖 — 零风险

```
.world-grid  grid-template-columns: minmax(0,.88fr) minmax(560px,1.12fr)
  → 保留（这是三条 world-grid 声明里最后一条，也是实际生效的）
  但把 styles.css 里的另外两条（v1 的 .9fr/1.1fr 和 v2 的 .9fr/540px）删掉，只留一条
```

#### D. 响应式 — 见 §6

### 4.3 `game/styles/setup.css` —— 准备页

#### A. 徽章语义重分配（P-21）— 零风险

```
.setup-tag.is-warn   background: #fff0e2; border-color: #e8c6a3; color: #a9663f
  → background: var(--bad-bg); border-color: var(--bad-line); color: var(--bad)
  （「缺料」移入坏语义家族，与营业页 .svc-badge.is-warn 一致）

.setup-tag.is-hot    background: #ffe6cf; border-color: #e0a66d; color: #8a4d1f
  → background: var(--warn-bg); border-color: var(--warn-line); color: var(--warn)

.setup-tag.is-new    background: #fde9f1; border-color: #e8b7cd; color: #a8477a
  → background: var(--accent-soft); border-color: var(--mango); color: var(--ink)
  （「新品」不再用错误色）

.setup-tag.is-cold   background: #e4f2f7; border-color: #a8c9d8; color: #35657f
  → background: var(--info-bg); border-color: var(--info-line); color: var(--info)

.setup-tag.is-ok     background: #eef8f1; border-color: #bcdcc5; color: var(--matcha-deep)
  → background: var(--good-bg); border-color: var(--good-line); color: var(--good)

.setup-tag.is-on     background: #e8f8f0; border-color: #bcdcc5; color: var(--matcha-deep)
  → 同上（两个变体合并成一个）
```

#### B. 状态徽章 — 零风险

```
.setup-status.is-brewing, .setup-status.is-working
  background: #fff3d9; border-color: #e6c98e; color: #8a6420
  → background: var(--warn-bg); border-color: var(--warn-line); color: var(--warn)
.setup-status.is-good   background: #fff4d9  → var(--accent-soft); border-color: var(--warn-line); color: var(--warn)
.setup-status.is-perfect background: #e8f8f0 → var(--good-bg); border-color: var(--good-line); color: var(--good)
.setup-status.is-late, .setup-status.is-break
  background: #ffe3e8; border-color: #e8b6c2; color: #a23a52
  → background: var(--bad-bg); border-color: var(--bad-line); color: var(--bad)
.setup-status.is-idle  background: #f2efe3 → var(--surface-3)
.setup-station-state   background: #f2efe3 → var(--surface-3)
.setup-station-state.is-busy  → var(--warn-bg) / var(--warn-line) / var(--warn)
.setup-head-chips .chip.is-warn  background: #ffe9ee; border-color: #a23a52; color: #a23a52
  → background: var(--bad-bg); border-color: var(--bad); color: var(--bad)
.setup-badge.is-warn, .is-warn   color: #a23a52  → var(--bad)
  ⚠ `.is-warn` 是**全局裸选择器**，会泄漏到任何带该类的元素。改成 `.setup-badge.is-warn, .setup-stat b.is-warn`
.setup-loan-row .is-warn  background: #fdecef; border: 1px solid #efb7c2
  → background: var(--bad-bg); border: 1px solid var(--bad-line)
```

#### C. 警告条 — 零风险

```
.setup-warn       border: 1.5px solid #e4a0ae → 1.5px solid var(--bad-line)
                  background: #fff0f3          → var(--bad-bg)
                  color: #8c3348               → var(--bad)
.setup-warn-x     border: 1.5px solid #8c3348  → 1.5px solid var(--bad)
                  color: #8c3348               → var(--bad)
.setup-reason     color: #a23a52               → var(--bad)
.setup-inline-link color: #8c3348              → var(--bad)
.setup-danger     border-color: #c98a8a        → var(--bad-line)
                  color: #a23a52               → var(--bad)
                  background: #fff6f6          → var(--bad-bg)
.setup-danger:hover background: #ffe3e8        → var(--bad-bg)（配合 --bad 描边）
.setup-node-line .is-miss  color: #a23a52      → var(--bad)
.setup-menu-impact.is-drop b  color: #a23a52   → var(--bad)
.setup-menu-meta .is-bad b    color: #a23a52   → var(--bad)
```

#### D. 徽章重复（P-07）— 零风险

```
（新增）
.setup-node.is-owned .setup-node-foot .setup-tag.is-ok { display: none }
```
> `setup.js:1047` 与 `1058` 各输出一次「已研发」。foot 那个在已研发时是 foot 的唯一子元素，隐藏后 foot 为空，
> `.setup-node-foot{margin-top:1px}` 仍占 1px，可接受。彻底版是删 `setup.js:1058`。

#### E. tab 栏溢出（P-12）— 零风险

```
.setup-tabs         gap: 5px  → 4px
.setup-tab          padding: 0 11px  → 0 9px
                    font-size: 11px  → var(--fs-xs)   ← 注意：11px→12px 会加宽，需与下面一起算
.setup-tab-badge    min-width: 16px → 15px
                    height: 16px    → 15px
```
> 实测 765px（9 个页签 + 徽章）。改后：9 × (−4px padding) = −36px，`gap` −4×8 = −32px，徽章 −9px ≈ **688px**，容器 731px，余 43px。
> **但 `font-size: 11px → 12px` 会让每个页签宽 +~2px（2–4 字）= +18px**，688 + 18 = 706px，仍余 25px。安全。
> 如果徽章文案「17/36」能缩短成「17」（JS 文案微调，见 §8），余量会到 60px+。

#### F. hero 面板死区（P-04）— 需动结构

```
.setup-head         padding: 11px 12px  → 12px 14px
.setup-head-top     grid-template-columns: minmax(0,1fr) auto  → 保留
.setup-forecast     min-width: 168px  → 200px
.setup-kpi-v        font-size: 18px   → var(--fs-lg)
.setup-kpi-k        font-size: 10.5px → var(--fs-micro);  letter-spacing: .14em → var(--ls-mid)
.setup-kpi-sub      font-size: 10.5px → var(--fs-micro)
.setup-kpi-range    font-size: 16px   → var(--fs-md)
.setup-open         min-height: 40px  → 44px;  font-size: 13px → var(--fs-sm)
.setup-retire-link  （新增）margin-top: 6px;  align-self: flex-start
```
> 97px 死区要真正消掉，需要把 `.setup-wind` 的内容搬进 `.setup-head` 左栏底部（JS 一行：把 `renderWind` 的返回值插到 `.setup-head-title` 之后）。
> 纯 CSS 的替代方案：`.setup-head{align-items:center}` + `.setup-head-title{display:flex;flex-direction:column;justify-content:center;height:100%}`，
> 只能把死区从 97px 变成「上下各 48px 的对称留白」——视觉上更好但没省高度。**建议做 JS 那版。**

#### G. 卡片 / 列表 — 零风险

```
.setup-card        border: 1.5px solid #e3d0b9 → 2px solid var(--line-2)
                   border-radius: 12px          → var(--r-3)
                   background: #fffcf5          → var(--surface-2)
                   padding: 9px 10px            → 10px 12px
.setup-card-head h3 font-size: 14px             → var(--fs-sm)
.setup-badge       border: 1.5px solid #d9c4ab → 1px solid var(--line-2)
                   background: #fbf2e4          → var(--surface-3)
                   font-size: 10.5px            → var(--fs-micro)
.setup-callout     border: 1.5px dashed #d8c1a7 → 1px dashed var(--line-2)
                   background: #fbf3e6           → var(--surface-3)
                   font-size: 10.5px             → var(--fs-micro)
                   line-height: 1.6              → var(--lh-body)
.setup-note        font-size: 10.5px  → var(--fs-micro);  color: var(--ink-3) → var(--ink-3)（新值）
.setup-cost        font-size: 10.5px  → var(--fs-micro)
.setup-wind-item > i  background: #f1e2cb; border: 1px solid #dcc5a8 → var(--surface-3); 1px solid var(--line-2)
.setup-wind-item.is-event > i  background: #ffe9ee; border-color: #e8b6c2; color: #8c3348
  → background: var(--bad-bg); border-color: var(--bad-line); color: var(--bad)
```

#### H. 备料 — 零风险

```
.setup-station        border: 1.5px solid #e3d0b9 → 2px solid var(--line-2)
                      border-left: 5px solid var(--station-color) → 5px solid var(--station-color)（保留，工位色有语义）
                      border-radius: 11px → var(--r-3)
                      background: #fffcf5 → var(--surface-2)
.setup-station-glyph  box-shadow: 1.5px 1.5px 0 rgba(42,33,24,.2) → var(--sh-1)
.setup-station-title b    font-size: 12.5px → var(--fs-xs)
.setup-station-title span font-size: 10.5px → var(--fs-micro)
.setup-ing            border: 1px solid #ead9c6 → 1px solid var(--line-1)
                      background: #fffdf7       → var(--paper)
.setup-ing.is-locked  background: #f8f1e6 → var(--surface-3);  opacity: .8 → 1   ← 去掉透明度，锁定行描边不再变淡
.setup-ing-glyph      box-shadow: 1.5px 1.5px 0 rgba(42,33,24,.16) → var(--sh-1)
.setup-ing-name b     font-size: 11.5px → var(--fs-xs)
.setup-ing-name span  font-size: 10.5px → var(--fs-micro)
.setup-step           border: 1.5px solid var(--ink) → 1px solid var(--ink)
                      box-shadow: 1.5px 1.5px 0 rgba(42,33,24,.22) → var(--sh-1)
                      width: 26px; height: 26px → 28px × 28px（桌面）
.setup-step:disabled  opacity: .35 → 1;  background: #efe2d1;  color: var(--ink-3);  border-color: var(--line-2);  box-shadow: none
.setup-start          min-height: 28px → 30px
                      box-shadow: 1.5px 1.5px 0 var(--ink) → var(--sh-1)
                      font-size: 10.5px → var(--fs-micro)
.setup-count          font-size: 10.5px → var(--fs-micro)
.setup-count em       font-size: 10.5px → var(--fs-micro)
.setup-lock           font-size: 10.5px → var(--fs-micro)
.setup-progress       height: 8px → var(--bar-h)
.setup-progress i     background: var(--mango) → var(--mango)（保留）
.setup-task.is-perfect background: #f4fbf6; border-color: #bcdcc5 → var(--good-bg); var(--good-line)
.setup-task.is-late    background: #fff7f9; border-color: #e8b6c2 → var(--bad-bg); var(--bad-line)
.setup-stock-row.is-low .setup-shelf  color: #a23a52; background: #ffe3e8; border-color: #e8b6c2
  → var(--bad); var(--bad-bg); var(--bad-line)
.setup-shelf         border: 1px solid #d9c4ab → 1px solid var(--line-2)
                     background: #fbf2e4       → var(--surface-3)
                     font-size: 10.5px         → var(--fs-micro)
```

#### I. 菜单定价 — 零风险（+ P-10 的两行截断）

```
.setup-search        border: 1.5px solid #d9c4ab → 2px solid var(--line-2)
.setup-search-k      font-size: 10.5px → var(--fs-micro)
.setup-search input  font-size: 11px   → var(--fs-xs)
.setup-clear         border: 1.5px solid #d9c4ab → 1px solid var(--line-2)
                     font-size: 10.5px → var(--fs-micro)
.setup-chip          border: 1.5px solid #d9c4ab → 1px solid var(--line-2)
                     min-height: 26px → 28px
                     font-size: 10.5px → var(--fs-micro)
.setup-summary       border: 1.5px dashed #d8c1a7 → 1px dashed var(--line-2)
                     background: #fbf3e6           → var(--surface-3)
                     font-size: 10.5px             → var(--fs-micro)
.setup-menu-row      border: 1.5px solid #e3d0b9 → 2px solid var(--line-2)
                     border-radius: 10px          → var(--r-3)
                     background: #fffcf5          → var(--surface-2)
.setup-menu-row.is-locked  background: #f8f1e6 → var(--surface-3)
.setup-menu-row.is-off     opacity: .82 → 1;  （改用 .setup-toggle 的「上架」按钮表达停售态）
.setup-menu-name b   font-size: 12px   → var(--fs-xs)
.setup-menu-recipe   font-size: 10.5px → var(--fs-micro)
.setup-menu-meta     font-size: 10.5px → var(--fs-micro)
.setup-price         font-size: 11.5px → var(--fs-xs)
.setup-toggle        min-height: 27px → 30px
                     box-shadow: (继承 .btn-sm 的 2px 2px 0) → var(--sh-1)
                     font-size: 10.5px → var(--fs-micro)
```
> `.setup-menu-recipe` 的 `white-space:nowrap; text-overflow:ellipsis` 在 390 下会截断配方。
> 改成：`.setup-menu-recipe{white-space:normal; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden}`。
> 这会让每行菜单高 +~14px，26 行 = +364px。**桌面端保留 nowrap（空间够），只在 ≤620px 启用两行。**

#### J. 团购活动 — 零风险（+ P-36 交互）

```
.setup-promo         border: 2px solid #e3d0b9 → 2px solid var(--line-2)
                     background: #fffcf5        → var(--surface-2)
                     transition: border-color .12s,transform .12s,box-shadow .12s
                       → border-color var(--dur-1) var(--ease-out),transform var(--dur-1) var(--ease-out),box-shadow var(--dur-1) var(--ease-out)
.setup-promo:hover   border-color: var(--ink)   → 保留；  background: var(--accent-soft)（新增，hover 要有底色变化）
.setup-promo.is-active  background: #fff4d9 → var(--accent-soft);  box-shadow: 2px 2px 0 var(--ink) → var(--sh-2)
.setup-promo-glyph   box-shadow: 1.5px 1.5px 0 rgba(42,33,24,.2) → var(--sh-1)
.setup-promo b       font-size: 11.5px → var(--fs-xs)
.setup-promo-desc    font-size: 10.5px → var(--fs-micro)
.setup-promo-fx      font-size: 10.5px → var(--fs-micro)
.setup-promo-fx span background: #fbf2e4; border: 1px solid #e6d3bd → var(--surface-3); 1px solid var(--line-1)
.setup-promo-foot    font-size: 10.5px → var(--fs-micro)
.setup-detail        border: 1.5px dashed #d8c1a7 → 1px dashed var(--line-2)
                     background: #fbf3e6 → var(--surface-3)
.setup-campaign      border: 1.5px solid #e3d0b9 → 1px solid var(--line-2)
                     background: #fffdf7 → var(--paper)
```
> **P-36**：`.setup-campaign .btn[data-act="remove-campaign"]` 加 `.setup-danger` 样式 + 走 `.mt-dlg` 二次确认。属交互改动。
> **卡片可点性**：`.setup-promo` 是 `<button>`，但视觉上像静态信息卡。
> 加 `.setup-promo{cursor:pointer}`（`<button>` 已有）+ hover 底色（上面已加）+ 右上角一个「选择 ›」小箭头（CSS `::after`）。

#### K. 研发 / 设备 — 零风险

```
.setup-tree-branch   border: 1.5px solid #e6d1b9 → 2px solid var(--line-2)
                     background: #fffaf2 → var(--surface-2)
.setup-tree-head     border-bottom: 1.5px dashed #ead4bc → 1px dashed var(--line-2)
.setup-tree-head h3  font-size: 12px → var(--fs-xs)
.setup-tree-list::before  border-left: 1.5px solid #dcc5a9 → 1px solid var(--line-2)
.setup-tree-row::before   border-top: 1.5px solid #dcc5a9  → 1px solid var(--line-2)
.setup-tree-row::after    background: #d6a441; border: 1px solid #a97f33
  → background: var(--mango); border: 1px solid var(--ink)
.setup-tree-depth    background: #f7e8d4; color: #987d61
  → background: var(--surface-3); color: var(--ink-3)
（新增）P-49：价格被层级徽章盖掉最后一位数字
.setup-tree .setup-node-head   padding-right: (无)  → 24px
（新增）P-50：≤620px 下徽章改到左上角
@media (max-width:620px){
  .setup-tree-depth        right: 2px → left: 2px; right: auto
  .setup-tree .setup-node-head  padding-right: 24px → 0;  padding-left: 24px
}
.setup-node          border: 1.5px solid #e3d0b9 → 1px solid var(--line-2)
                     background: #fffdf7 → var(--paper)
.setup-node.is-owned background: #f4fbf6; border-color: #bcdcc5 → var(--good-bg); var(--good-line)
.setup-node.is-buyable background: #fffdf4; border-color: #e6c98e → var(--accent-soft); var(--warn-line)
.setup-node-head b   font-size: 11.5px → var(--fs-xs)
.setup-node-line     font-size: 10.5px → var(--fs-micro)
.setup-node-line span:first-child  letter-spacing: .08em → var(--ls-mid)
.setup-node-line .is-ok   color: var(--matcha-deep) → var(--good)
.setup-effects       border: 1.5px dashed #cfe2d4 → 1px dashed var(--good-line)
                     background: #f1faf4 → var(--good-bg)
                     color: var(--matcha-deep) → var(--good)
.setup-equip         border: 1.5px solid #e3d0b9 → 1px solid var(--line-2)
.setup-equip.is-max  background: #f4fbf6; border-color: #bcdcc5 → var(--good-bg); var(--good-line)
.setup-skill         color: #755f49 → var(--ink-2)
                     border: 1px solid #dfc9af → 1px solid var(--line-2)
                     background: #fffaf2 → var(--surface-2)
                     min-height: 18px → 22px（桌面）
.setup-skill.is-active  background: #f2b441 → var(--mango)
                        border-color: #2a2118 → var(--ink)
                        box-shadow: 0 1px 0 #b98a2f → var(--sh-1)
.setup-skill-btn:hover  border-color: #a98458; background: #fff2df → var(--ink); var(--accent-soft)
.setup-xp-row        color: #987d61 → var(--ink-3)
.setup-xp-row span   background: #f9efe1 → var(--surface-3)
```

#### L. 员工 / 外卖 / 资金 / 选址 / 环境 — 零风险

```
.setup-lock-banner   border: 2px dashed #e6c98e → 2px dashed var(--warn-line)
                     background: #fff8e8 → var(--warn-bg)
.setup-person        border: 1.5px solid #e3d0b9 → 1px solid var(--line-2)
                     background: #fffdf7 → var(--paper)
.setup-person.is-working  border-color: #e6c98e; background: #fffdf4 → var(--warn-line); var(--accent-soft)
.setup-person.is-break    border-color: #e8b6c2; background: #fff7f9 → var(--bad-line); var(--bad-bg)
.setup-person-avatar background: #fff3d9 → var(--accent-soft)
.setup-role          border: 1px solid #d9c4ab → 1px solid var(--line-2); background: #fbf2e4 → var(--surface-3)
.setup-bar           height: 7px → var(--bar-h);  background: #fff → var(--track);  border: 1px solid #d9c4ab → 1px solid var(--line-2)
.setup-cap-bar       height: 6px → var(--bar-h);  background: #fff → var(--track)
.setup-platform      border: 2px solid #e3d0b9 → 2px solid var(--line-2)
.setup-platform.is-on     border-color: #bcdcc5; background: #f7fdf9 → var(--good-line); var(--good-bg)
.setup-platform.is-locked background: #f8f1e6 → var(--surface-3)
.setup-platform-badge     box-shadow: 1.5px 1.5px 0 rgba(42,33,24,.2) → var(--sh-1)
.setup-stat          background: #fbf2e4; border: 1px solid #e6d3bd → var(--surface-3); 1px solid var(--line-1)
.setup-stat span/b   font-size: 10.5px → var(--fs-micro)
.setup-delivery-row  border-bottom: 1px dashed #ead9c6 → 1px dashed var(--line-1)
.setup-delivery-row b/span  font-size: 10.5px → var(--fs-micro)
.setup-shop-name     color: #755f49 → var(--ink-2);  border: 1.5px dashed #d8bfa1 → 1px dashed var(--line-2)
.setup-shop-name i   color: #a98458 → var(--ink-3)
.setup-bank-stats    （P-08 的 JS 修好后）不需要改 CSS
.setup-loan-row      border: 1.5px solid #e6d1b9 → 1px solid var(--line-2)
.setup-loan-offer    border: 1.5px solid #e6d1b9 → 1px solid var(--line-2)
.setup-loan-offer.is-disabled  opacity: .62 → 1;  background: var(--surface-3);  color: var(--ink-3)
.setup-temp-role     border: 1.5px dashed #d8bfa1 → 1px dashed var(--line-2)
.setup-temp-role em  color: #987d61 → var(--ink-3)
.setup-role-temp     background: #fff1d6; border-color: #d9a441; color: #8a5a18
  → background: var(--warn-bg); border-color: var(--warn-line); color: var(--warn)
.setup-location-card.is-current  border-color: var(--matcha-deep) → var(--good)
                                  box-shadow: 2px 2px 0 rgba(42,33,24,.12) → var(--sh-2)
.setup-branch-row    border: 1.5px dashed #d9c1a7 → 1px dashed var(--line-2)
.setup-branch-kpi b  color: var(--matcha-deep) → var(--good)
.setup-env-card      border-left: 6px solid var(--env-color, #d9c4ab) → 6px solid var(--mango)
.setup-env-level     color: #755f49 → var(--ink-2)
.setup-env-pips i    background: #fbf2e4 → var(--surface-3);  border: 1px solid #d9c4ab → 1px solid var(--line-2)
.setup-env-pips i.is-on  background: var(--env-color, #8fb56f) → var(--mango)
.setup-menu-impact   color: #755f49 → var(--ink-2)
.setup-menu-impact.is-up b  color: var(--matcha-deep) → var(--good)
.mt-dlg              box-shadow: 8px 8px 0 var(--ink) → var(--sh-4)
.mt-dlg-error        border: 1.5px solid #e4a0ae → 1px solid var(--bad-line); background: #fff0f3 → var(--bad-bg); color: #8c3348 → var(--bad)
```

#### M. 打烊/日结/结业里放在 setup.css 的类 — 零风险

```
.cls-drink-gross.is-neg   color: #a23a52 → var(--bad)
.cert-part-bar            background: #efe2d0 → var(--track)
.cert-part-bar b          background: linear-gradient(90deg,#8fb56f,#5bc6b4) → var(--good-fill)
.cert-part.is-neg .cert-part-bar b  background: #d9536f → var(--bad)
.cert-part.is-neg .cert-part-score  color: #a23a52 → var(--bad)
.cert-cap                 border: 1.5px solid #e4a0ae → 1px solid var(--bad-line); background: #fff0f3 → var(--bad-bg); color: #8c3348 → var(--bad)
.cert-part                font-size: 10.5px → var(--fs-micro)
.cls-trend-range          border: 1.5px solid #d9c4ab → 1px solid var(--line-2); background: #fbf2e4 → var(--surface-3)
.cls-trend-range.is-active background: var(--ink) → 保留
.cls-spark                background: linear-gradient(180deg,#fffaf1,#fffdf8) → var(--surface-2)
.cls-spark-zero           stroke: #c9b49a → var(--line-2)
```

### 4.4 `game/styles/live.css` —— 营业 / 打烊 / 日结 / 结业

#### A. 订单卡降噪（P-01 / P-02 / P-03 / P-10）— 零风险（除 `.is-selected` 需 JS 加类）

```
（新增）订单卡左侧条纹：删掉 v1 小票的 barber-pole
.svc-order::before { content: none }
  ← 覆盖 styles.css 的 .ticket::before（repeating-linear-gradient(--mango 0 8px, --berry 8px 16px)）

.svc-order   padding: 8px 10px 9px 14px  → 9px 10px 10px
             box-shadow: 2px 2px 0 rgba(42,33,24,.12) → var(--sh-2)
.svc-order .ticket-name h2   font-size: 15px → var(--fs-md)
.svc-order .ticket-price b   font-size: 15px → var(--fs-md)
.svc-order .ticket-sub       font-size: 10.5px → var(--fs-micro)
.svc-order .ticket-price span font-size: 10.5px → var(--fs-micro)

（新增）订单卡上的流水线条：收窄到一行放得下 5 步
.svc-flow    flex-wrap: wrap → nowrap
             gap: 3px → 2px
             font-size: 10.5px → var(--fs-micro)
             color: #a18b72 → var(--ink-3)
.svc-flow span  padding: 2px 4px → 2px 2px
.svc-flow i     font-size: 11px → 9px;  color: #d3bda4 → var(--line-2)
.svc-flow span.is-done  color: #4f8f78 → var(--good); background: #e7f4ed → var(--good-bg)
.svc-flow span.is-now   color: #2a2118 → var(--ink);  background: #f2b441 → var(--mango)
```
> 算账：卡片内容宽 194px。5 步 × (2 字 × 11px + 2×2px padding) = 5 × 26 = 130px；4 个箭头 × (9px + 2×2px gap) = 4 × 13 = 52px。合计 **182px < 194px** ✓
> （现状 10.5px + 4px padding + 11px 箭头 = 213px > 194px，所以换行。）
> **若要更彻底**（只显示当前步），需 JS 在 `stageFlowHtml` 里只渲染 `is-now` 的那个 span——把 5 步压成 1 个词，卡片能再矮 19px。

```
（新增）选中态：只有选中的卡用主色 CTA
.svc-order.is-selected { border-color: var(--mango); box-shadow: var(--sh-3) }
.svc-order.is-selected .svc-make-btn { background: var(--mango) }

.svc-make-btn
  min-height: 28px !important   → 32px !important
  font-size: 10.5px !important  → var(--fs-micro) !important
  border-radius: 8px !important → var(--r-2) !important
  （去掉 !important，改用更高特异性的选择器：.svc-order-foot .btn.svc-make-btn）
  background: (继承 .btn-primary 的 --mango) → var(--paper)   ← 降为次要
  box-shadow: (继承 .btn-sm 的 2px 2px 0) → var(--sh-1)
.svc-pin-btn, .svc-danger
  min-height: 26px !important → 30px !important
  font-size: 10.5px !important → var(--fs-micro) !important
.svc-danger   border-color: #d8a7ad → var(--bad-line);  color: #8e3b4b → var(--bad)
.svc-pin-btn  border-color: #d9c4ab → var(--line-2)

（新增）配方行两行截断，不再被 ellipsis 砍掉
.svc-order-recipe
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis
  → display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; white-space:normal
  font-size: 10.5px → var(--fs-micro)

（新增）徽章行压到 2 个
.svc-order-badges  gap: 3px → 4px
.svc-badge          font-size: 10.5px → var(--fs-micro)
.svc-badge.is-type     background: #eef7f1 → var(--good-bg); border-color: #b9d8c2 → var(--good-line); color: var(--matcha-deep) → var(--good)
.svc-badge.is-status   background: #e8f3f8 → var(--info-bg); border-color: #b9d4e4 → var(--info-line); color: #35657f → var(--info)
.svc-badge.is-done     background: #eef8f1 → var(--good-bg); border-color: #bcdcc5 → var(--good-line); color: var(--matcha-deep) → var(--good)
.svc-badge.is-lost, .svc-badge.is-warn
  background: #ffe3e8 → var(--bad-bg); border-color: #e8b6c2 → var(--bad-line); color: #a23a52 → var(--bad)
.svc-badge.is-priority background: #ffe6cf → var(--warn-bg); border-color: #d99a5b → var(--warn-line); color: #8a4d1f → var(--warn)
.svc-badge.is-rating   background: var(--mango) → 保留
.svc-peak-chip         background: #ffe9c9 → var(--warn-bg); border-color: #d99a5b → var(--warn-line); color: #7c4a22 → var(--warn)
.svc-order.is-priority border-color: #d99a5b → var(--warn-line)
.svc-order.is-vip      border-color: #d7ac3d → var(--mango)
                       background: linear-gradient(135deg,#fffaf0,#fff3cf 55%,#fffaf0) → var(--accent-soft)
.svc-order.is-vip .svc-order-cup  border-color: #d7ac3d → var(--mango); background: #fff6d8 → var(--accent-soft)
.svc-order-cup         background: #fffaf0 → var(--surface-2); border: 1.5px solid #ead4bc → 1px solid var(--line-2)
.svc-patience          height: 7px → var(--bar-h)
.svc-timer-text        font-size: 10.5px → var(--fs-micro)
.svc-rider             color: var(--ink-1, var(--ink-2)) → var(--ink-2)   ← --ink-1 不存在
                       background: #f7ecdc → var(--surface-3)
.svc-running           background: #f7ecdc → var(--surface-3)
.svc-review            font-size: 10.5px → var(--fs-micro)
```

#### B. 顶栏 — 零风险

```
.svc-top            background: linear-gradient(135deg,#fff7e9,#fffdf8) → var(--surface-2)
                    box-shadow: 2px 2px 0 rgba(42,33,24,.12) → var(--sh-2)
                    border-radius: 14px → var(--r-4)
.svc-chips .chip    font-size: 10.5px → var(--fs-micro)
.svc-close-chip     background: #fbf0de → var(--surface-3)
.svc-warn-chip      background: #ffe3e8 → var(--bad-bg); color: #8c3348 → var(--bad)
.svc-paused-chip    background: var(--mango) → 保留
.svc-paused-banner  background: #fff4d9 → var(--accent-soft)
.svc-tab            min-height: 26px → 28px;  font-size: 10.5px → var(--fs-micro)
                    border: 1.5px solid #d9c4ab → 1px solid var(--line-2)
                    transition: background .12s,color .12s,border-color .12s
                      → background var(--dur-1) var(--ease-out),color var(--dur-1) var(--ease-out),border-color var(--dur-1) var(--ease-out)
.svc-tab:hover      background: #fff3d9 → var(--accent-soft)
.svc-tab.is-active  box-shadow: 2px 2px 0 rgba(42,33,24,.18) → var(--sh-1)
.svc-tab b          font-size: 10.5px → var(--fs-micro)
.svc-group-title    font-size: 11px → var(--fs-xs)
.svc-group-title b  font-size: 10.5px → var(--fs-micro)
.svc-more           font-size: 10.5px → var(--fs-micro)
```

#### C. 流水线（P-39）— 零风险

```
.svc-line           border: 1.5px solid var(--ink) → 2px solid var(--ink)
                    background: #fffaf2 → var(--surface-2)
.svc-line-track     overflow-x: auto → 保留 + 加遮罩
                    （新增）mask-image: linear-gradient(90deg,#000 86%,transparent)
                    （新增）-webkit-mask-image: linear-gradient(90deg,#000 86%,transparent)
.svc-line-node      min-width: 88px → 72px
                    border: 1.5px solid #ead4bc → 1px solid var(--line-2)
                    background: #fffdf7 → var(--paper)
.svc-line-node.is-active  border-color: #d7b75d → var(--mango)
                           background: #fff4cf → var(--accent-soft)
                           box-shadow: 0 2px 0 #e4c97d → var(--sh-1)
.svc-line-icon      background: #f6e6cf → var(--surface-3); border: 1px solid #e5cdb3 → 1px solid var(--line-2)
.svc-line-copy b/em font-size: 10.5px → var(--fs-micro)
.svc-line-arrow     color: #c4a678 → var(--line-2)   ← 2.23:1 → 2.9:1，仍偏淡但它是纯装饰
.svc-line-head .label  font-size: 10.5px → var(--fs-micro);  letter-spacing: .06em → var(--ls-mid)
.svc-line-head .hint   font-size: 10.5px → var(--fs-micro)
.svc-staff-skills span  color: #755f49 → var(--ink-2); background: #fff6e8 → var(--surface-2); border: 1px solid #ead4bc → 1px solid var(--line-1)
.svc-staff-xp           color: #987d61 → var(--ink-3);  span background: #f9efe1 → var(--surface-3)
```

#### D. 手工制作台 — 零风险

```
.svc-ticket          box-shadow: 2px 2px 0 rgba(42,33,24,.12) → var(--sh-2)
.svc-ticket .ticket-name h2  font-size: 16px → var(--fs-md)
.svc-checklist .check-row   border: 1px solid #e7d4bd → 1px solid var(--line-1); background: #fffaf1 → var(--surface-2)
.svc-checklist .check-row.is-ok   background: #eef8f1; border-color: #bcdcc5 → var(--good-bg); var(--good-line)
.svc-checklist .check-row.is-ok b color: var(--matcha-deep) → var(--good)
.svc-checklist .check-row.is-bad  background: #fff0f3; border-color: #e8b6c2 → var(--bad-bg); var(--bad-line)
.svc-checklist .check-row.is-bad b color: var(--berry) → var(--bad)
.svc-checklist .check-row > .check-target  font-size: 10.5px → var(--fs-micro)
.svc-missing-stock   border: 1.5px dashed #e4a0ae → 1px dashed var(--bad-line)
                     background: #fff4f6 → var(--bad-bg); color: #8c3348 → var(--bad)
.svc-manual-actions .btn  min-height: 38px → 40px
.svc-manual-actions .btn-primary  min-width: 128px → 140px
.svc-sequence        border: 1.5px solid #ead4bc → 1px solid var(--line-2); background: #fffaf1 → var(--surface-2)
.svc-seq-tag         color: #8a735b → var(--ink-3); border: 1px solid #dcc5a9 → 1px solid var(--line-2)
.svc-seq-tag.is-standard  color: #3f7c64 → var(--good); border-color: #b9dec9 → var(--good-line); background: #eef9f2 → var(--good-bg)
.svc-seq-step        border: 1px solid #e3cdb4 → 1px solid var(--line-2); background: #fffdf8 → var(--paper)
.svc-seq-step.is-done  background: #eff8f1; border-color: #b9dec9 → var(--good-bg); var(--good-line)
.svc-seq-step.is-seal  background: #f2eadc; border-color: #d8c1a6 → var(--surface-3); var(--line-2)
.svc-seq-num         background: #f2b441 → var(--mango); color: #2a2118 → var(--ink)
.svc-seq-value       color: #806b55 → var(--ink-3)
.svc-seq-arrows button  border: 1px solid #d8c1a6 → 1px solid var(--line-2); background: #fffaf2 → var(--surface-2); color: #5a4735 → var(--ink-2)
.svc-seq-progress    background: #efe0cd → var(--track)
.svc-seq-progress i  background: #7cb79a → var(--good-fill)
.svc-seq-note        color: #9a836b → var(--ink-3)
```

#### E. 备料弹层（P-28）— 零风险

```
.svc-prep-mask      background: rgba(35,28,21,.36)  → rgba(42,33,24,.55)
                    （新增）backdrop-filter: blur(3px)
.svc-prep-panel     border: 2px solid var(--ink) → 3px solid var(--ink)
                    box-shadow: 0 8px 0 rgba(42,33,24,.2) → var(--sh-4)
                    background: #fffaf2 → var(--paper)
.svc-prep-tab       border: 1.5px solid #e0c9ae → 1px solid var(--line-2); background: #fffdf8 → var(--paper)
.svc-prep-tab span  background: #f3e2cb → var(--surface-3)
.svc-prep-tab.is-active  background: #f2b441 → var(--mango)
.svc-prep-task, .svc-prep-ing  border: 1px solid #e6d1b9 → 1px solid var(--line-2); background: #fffdf8 → var(--paper)
.svc-prep-bar       background: #efe0cd → var(--track)
.svc-prep-bar i     background: #e0a72e → var(--mango)
.svc-prep-ing-main span .is-warn  color: #a23a52 → var(--bad)
.svc-prep-col-title em  color: #987d61 → var(--ink-3)
.svc-mini-step      width: 21px; height: 21px → 26px × 26px（桌面）
.svc-prep-ing-actions .btn  min-height: 24px → 30px
```

#### F. 打烊确认（P-06）— 零风险（JS 需给确认按钮加 `.btn-danger`）

```
.svc-close-confirm   border: 1.5px solid #e3b1b8 → 1px solid var(--bad-line); background: #fff1f3 → var(--bad-bg)
.svc-close-confirm b  color: #8e3b4b → var(--bad)
.svc-close-confirm span  color: #9b6b72 → var(--ink-3)
.svc-close-btn       border-color: #d8a7ad → var(--bad-line); color: #8e3b4b → var(--bad)
（新增）.svc-close-confirm-actions .btn-primary → 换成 .btn-danger
```

#### G. 打烊页 — 零风险

```
.cls-review-summary  border: 1.5px dashed #d8c1a7 → 1px dashed var(--line-2); background: #fbf3e6 → var(--surface-3)
.cls-avg b           font-size: 24px → var(--fs-xl)
.cls-avg > span:not(.stars)  font-size: 10.5px → var(--fs-micro); letter-spacing: .06em → var(--ls-mid)
.cls-count           font-size: 10.5px → var(--fs-micro); background: #fff → var(--paper); border: 1px solid #e0ccb4 → 1px solid var(--line-2)
.cls-count.is-good   background: #eef8f1; border-color: #bcdcc5; color: var(--matcha-deep) → var(--good-bg); var(--good-line); var(--good)
.cls-count.is-mid    background: #fff4d9; border-color: #e6c98e → var(--warn-bg); var(--warn-line); color: var(--warn)
.cls-count.is-bad    background: #fff0f3; border-color: #e8b6c2; color: var(--berry)
  → background: var(--bad-bg); border-color: var(--bad-line); color: var(--bad)    ← 2.36:1 → 4.90:1
.cls-batch           border: 1.5px solid #e3d0b9 → 1px solid var(--line-2); background: #fffcf5 → var(--surface-2)
.cls-batch-quality / .cls-batch-expire  font-size: 10.5px → var(--fs-micro)
.cls-batch-expire.is-low  color: var(--berry) → var(--bad)    ← 2.54:1 → 4.90:1
.cls-waste-cups      background: #fff4f6; border-color: #e8b6c2 → var(--bad-bg); var(--bad-line)
.cls-warn            border: 1.5px dashed #e8b6c2 → 1px dashed var(--bad-line); background: #fff0f3 → var(--bad-bg); color: #8c3348 → var(--bad)
.cls-note            font-size: 10.5px → var(--fs-micro)
.cls-settle-btn      width: 100% → max-width: 360px; margin: 10px auto 0   ← 1160px 宽的主按钮太重
.cls-staff-row       border-bottom: 1px dashed #eee0cd → 1px dashed var(--line-1)
.cls-staff-name .hint  font-size: 10.5px → var(--fs-micro)
```

#### H. 日结 / 结业 — 零风险（+ P-11 的 sticky）

```
（新增）@media (min-width:1081px){ .settle-wrap .receipt-card { position: sticky; top: 56px } }
.settle-grade        background: #fff3d9; border: 1.5px solid #e6c98e → var(--warn-bg); 1px solid var(--warn-line)
.settle-grade .grade-stamp  border: 1.5px solid var(--berry); color: var(--berry) → var(--bad); var(--bad)
.settle-stat         background: #fffaf1; border: 1px solid #e6d3bd → var(--surface-2); 1px solid var(--line-1)
.settle-stat span    font-size: 10.5px → var(--fs-micro)
.settle-stat b       font-size: 14px → var(--fs-sm)
.settle-actions .btn.ghost  border-color: #dcc8b0 → var(--line-2)
.rep-badge           background: #e5f7ec; border: 1px solid var(--matcha-deep); color: var(--matcha-deep)
  → var(--good-bg); 1px solid var(--good-line); var(--good)
.xp-bar              height: 10px → var(--bar-h-lg); background: #efe1cd → var(--track)
.rep-part-bar        background: #efe2d0 → var(--track)
.rep-part-bar b      background: linear-gradient(90deg,#8fb56f,#5bc6b4) → var(--good-fill)
.rep-part-label / .rep-part-value  font-size: 10.5px → var(--fs-micro)
```

#### I. 外卖 / 员工 — 零风险

```
.svc-platform        border: 1.5px solid #e3d0b9 → 1px solid var(--line-2); background: #fffcf5 → var(--surface-2)
.svc-platform.is-on  background: #edf9f2; border-color: var(--matcha-deep) → var(--good-bg); var(--good)
.svc-delivery        border: 1.5px solid #e3d0b9 → 1px solid var(--line-2); background: #fffcf5 → var(--surface-2)
.svc-delivery.is-late  background: #fff4f6; border-color: #e8b6c2 → var(--bad-bg); var(--bad-line)
.svc-delivery-time.is-low  color: var(--berry) → var(--bad)    ← 2.54:1 → 4.90:1
.svc-staff-card      border: 1.5px solid #e3d0b9 → 1px solid var(--line-2); background: #fffcf5 → var(--surface-2)
.svc-station-chip    border: 1.5px solid #e3d0b9 → 1px solid var(--line-2); background: #fff8ec → var(--surface-2)
                     min-height: 22px → 26px（桌面）
.svc-station-chip.is-active  background: #e8f8f0; border-color: #8fc0a0; color: var(--matcha-deep)
  → var(--good-bg); var(--good-line); var(--good)
.svc-stamina .xp-bar height: 7px → var(--bar-h)
.svc-staff-mini      background: #f7ecdc → var(--surface-3)
```

---

## 5. 动效条目

> 全部落在 `styles.css :root` 的 4 条曲线 + 3 档时长。**禁止 `transition: all`**，必须枚举属性。

| # | 元素 | 触发 | 属性 | 时长 | 曲线 |
|---|---|---|---|---|---|
| M-01 | `.btn` / `.icon-btn` | hover | `transform:translate(-1px,-1px)` + `box-shadow` 加 1px | `--dur-1` 120ms | `--ease-out` |
| M-02 | `.btn` / `.icon-btn` | active | `transform:translate(2px,2px)` + `box-shadow` 减 2px | `--dur-1` 120ms | `--ease-out` |
| M-03 | `.btn` | focus-visible | `outline:3px solid var(--mango); outline-offset:3px` | 0（无过渡） | — |
| M-04 | `.setup-tab` / `.svc-tab` / `.setup-chip` | hover | `background` + `border-color` + `color` | `--dur-1` | `--ease-out` |
| M-05 | `.setup-tab` / `.svc-tab` | 选中 | `background` → `--ink`，`color` → `--cream` | `--dur-1` | `--ease-out` |
| M-06 | `.setup-step` / `.svc-station-chip` / `.setup-skill` / `.svc-line-node` / `.cls-trend-range` | hover | `background` → `--accent-soft`，`border-color` → `--ink` | `--dur-1` | `--ease-out`（**新增，现状完全没有**） |
| M-07 | `.setup-promo` / `.waste-option` / `.menu-card` | hover | `transform:translateY(-1px)` + `box-shadow` | `--dur-1` | `--ease-out` |
| M-08 | `.svc-order` | 选中 | `border-color` → `--mango`，`box-shadow` → `--sh-3` | `--dur-2` 220ms | `--ease-out` |
| M-09 | `.setup-progress i` / `.svc-seq-progress i` / `.xp-bar i` | 进度变化 | `width` | `--dur-2` | `--ease-in-out` |
| M-10 | `.patience-mini i` / `.scene-guest-bar i` / `.scene-stamina::after` | 耐心/体力变化 | `width` + `background` | `width` 250ms `linear`；`background` `--dur-2` | — |
| M-11 | `.scene-guest` | 进场 | `sceneGuestIn`：从 `translateY(8px)` + `opacity:0` | 350ms | `--ease-out` |
| M-12 | `.scene-guest.is-leaving` | 流失 | `sceneGuestLeave`：先 `scaleX(-1)` 转身，再 `translateX(-52px)` 淡出 | 550ms | `--ease-in-out` |
| M-13 | `.scene-crew-chip.is-error` | 员工做错 | `crewError`：左右抖 4 次 + 底色闪 `--bad-bg` | 800ms | `--ease-out` |
| M-14 | `.stage-note` | 出现 | `notePop`：从 `translateY(12px) scale(.92)` 弹入，2.1s 后淡出 | 2100ms | `--ease-spring`（**现状是默认 ease**） |
| M-15 | `.serve-float` | 出杯/收钱 | `serveFloat`：`translateY(12px)` → `0` → `-18px` → `-34px` 淡出 | 1900ms | `--ease-out` |
| M-16 | `.toast` | 出现/消失 | `opacity` + `transform:translate(-50%,18px→0)` | `--dur-2` | `--ease-out` |
| M-17 | `.modal-mask` / `.pause-screen` / `.mt-dlg-mask` / `.svc-prep-mask` | 打开 | `opacity:0 → 1`（**新增，现状是瞬切**） | `--dur-2` | `--ease-out` |
| M-18 | `.modal` / `.pause-card` / `.mt-dlg` / `.svc-prep-panel` | 打开 | `transform:translateY(10px) scale(.98) → none`（**新增**） | `--dur-2` | `--ease-spring` |
| M-19 | `#setup-root > .setup-shell` | 切 tab | `panelIn`：`opacity:0; translateY(4px)` → 正常（**新增，需 JS 配合**） | `--dur-2` | `--ease-out` |
| M-20 | `.scene-sky` | 时段切换 | `opacity` | `--dur-3` 380ms | `--ease-in-out` |
| M-21 | `.scene-svg .steam-path` | 常驻 | `steamRise` | 3600ms 无限 | `ease-in-out` |
| M-22 | `.scene-fx.is-rain i` | 常驻 | `sceneRain` | 1200ms 无限 | `linear` |
| M-23 | `.scene-fx.is-cold i` | 常驻 | `sceneSnow` | 4200ms 无限 | `linear` |
| M-24 | `.scene-fx.is-heat i` | 常驻 | `sceneShimmer` | 3400ms 无限 | `ease-in-out` |
| M-25 | 全站 | `prefers-reduced-motion: reduce` | 全部动画/过渡时长 → `.001ms` | — | — |

**M-17 / M-18 / M-19 的实现注意**：`MT.App` 每 250ms 调用一次 `render`，DOM 会被重建。
- M-17/M-18 落在**不会被重建的容器**上（`.modal-mask` / `.pause-screen` 由 `hidden` 属性切换，DOM 不变）→ 安全。
- M-19 落在 `.setup-shell`（每次 render 重建）→ 动画会每 250ms 重播。**必须**由 JS 在 `activeTab` 变化时写一个 `data-tab` 属性到 `#setup-root`，
  CSS 用 `#setup-root[data-tab="menu"] > .setup-shell{animation:panelIn ...}` 触发（属性值变化才重启动画）。

---

## 6. 响应式条目（390 断点修正）

### 6.1 断点收敛

**现状**：四份文件用了 **9 个不同的断点值** —— `1180 / 1080 / 980 / 900 / 760 / 720 / 620 / 430 / 400`。
在 390px 宽下，**其中 8 个媒体块同时生效**，多个块在抢同一个属性。

**目标：收敛成 4 个断点，全站统一。**

| 断点 | 用途 | 现状里对应的新旧值 |
|---|---|---|
| `≤1180px` | 桌面紧凑（stage/work 比例微调） | 保留 `1180` |
| `≤1080px` | **平板 / 窄桌面：两栏 → 单栏** | 合并 `1080` + `980` |
| `≤760px` | **手机横屏 / 大手机** | 合并 `760` + `720` |
| `≤620px` | **手机竖屏（390 落在这里）** | 合并 `620` + `430` + `400` |

**必须删除的媒体块**：
- `styles.css` 的 `@media (max-width:980px)`（整块）——它的每一条都被 `@1080` 覆盖或应并入
- `styles.css` 的 `@media (max-width:430px)`（整块）——并入 `@620`
- `styles.css` v2 段的 `@media (max-width:430px)`（整块）——并入 `@620`
- `game.css` 的 `@media (max-width:720px)`（整块）——并入 `@760`
- `setup.css` 的 `@media (max-width:400px)`（整块）——并入 `@620`
- `setup.css` 的 `@media (max-width:900px)`（整块）——并入 `@1080`
- `live.css` 的 `@media (max-width:430px)`（整块）——并入 `@620`

**`.stage-card` 的 `height` 现状有 6 个声明**（360/340/330/310/290/270），收敛成 3 个：

| 断点 | 目标 height |
|---|---|
| 默认（>1080） | `var(--world-h)` |
| ≤1080px | `340px` |
| ≤760px | `290px` |
| ≤620px | `260px` |

**`.world-grid` 现状有 4 个声明**，收敛成 2 个：

```
默认   grid-template-columns: minmax(0,.88fr) minmax(560px,1.12fr); gap: 18px
≤1080  grid-template-columns: 1fr; gap: 12px; height: auto
```

### 6.2 390 宽的具体修正

| # | 项 | 现状 | 目标 |
|---|---|---|---|
| R-01 | HUD 吸顶 | `position:relative` | `position:sticky; top:38px; z-index:19`（≤760px） |
| R-02 | HUD 高度 | 165px（3 行） | ~96px（2 行：品牌+天数+暂停/帮助 / 现金+口碑+时间） |
| R-03 | `#hud .brand-text small` | `display:none`（≤760 已有） | 保留 |
| R-04 | `#hud .hud-phase` | `display:none`（≤760 已有） | 保留 |
| R-05 | 可点元素最小高度 | 70/70 < 44px，最小 22px | 统一 40px（见 P-37 的完整清单） |
| R-06 | `.svc-line-node` | `min-width:88px`，轨道 320/404 | `min-width:72px`，4 节点 = 300px ≤ 320px ✓ |
| R-07 | `.svc-line-track` | 无滚动提示 | `mask-image:linear-gradient(90deg,#000 86%,transparent)` |
| R-08 | `.svc-seq-step` | `flex:1 0 86px`，5 步横向溢出 | `flex:1 1 0; min-width:0`，5 步挤进一行，字号 `--fs-micro` |
| R-09 | `.setup-tabs` | 换 2 行，不吸顶 | 保持 2 行 + `position:sticky; top:0; z-index:5; background:var(--paper); border-bottom:1px solid var(--line-1)`（与 R-01 的 HUD 错开时需把 HUD 的 `top` 设为 tab 栏高度） |
| R-10 | `.svc-order-foot` | 3 按钮挤一行 | `.svc-order-actions{width:100%;margin-left:0}` + 两个次要按钮 `flex:1` |
| R-11 | `.cert-stats` | 2 列，9 格 → 4 行 + 1 孤儿 | 3 列 + `.cert-stat b{font-size:15px}` + `.cert-stat span{font-size:11px}` |
| R-12 | `.stage-card` | 270px，65% 被飘字遮 | 260px + P-33 的飘字上限（最多 5 条，占 ~90px = 35%） |
| R-13 | `.stage-hint` | `display:none`（≤760 已有） | 保留（空间不够） |
| R-14 | `.stage-avatar` | 74px（≤760）/ 70px（≤430） | 统一 72px |
| R-15 | `.speech` | `max-width:142px`（≤760）/ `130px`（≤430） | 统一 `max-width:150px` |
| R-16 | 标题页底部空白 | ~100px | `.screen-title{padding-bottom:0}` + `.hero-art{padding:8px 6px 0}` |
| R-17 | `.title-actions .btn` | `width:100%`（≤430） | 保留（触屏上全宽按钮是对的） |
| R-18 | `.setup-menu-recipe` | `nowrap` + ellipsis | ≤620px 改两行（`-webkit-line-clamp:2`） |
| R-19 | `.setup-bank-stats` | 4 列（≤620 已是 2 列） | 保留 2 列 |
| R-20 | `.setup-loan-offers` | 1 列（≤620） | 保留 |
| R-21 | `.cls-two` | 1 列（≤760） | 保留 |
| R-22 | `.svc-prep-panel` | 底部抽屉（≤760 已有） | 保留；`.svc-prep-body` 1 列（≤760 已有） |
| R-23 | `.settle-side` | 1 列（≤760 已有） | 保留 |
| R-24 | `.cert-main` | `flex-direction:column`（≤430） | 移到 ≤620 |
| R-25 | `.svc-chips .chip` | `font-size:10.5px; padding:2px 7px`（≤760）/ `2px 6px`（≤430） | 统一 `--fs-micro` + `2px 7px` |
| R-26 | `.svc-tab` | `min-height:24px`（≤430） | 40px（≤620） |
| R-27 | `.flow-restart` | `min-height:24px` | 36px |
| R-28 | `.svc-prep-mask` | `padding:0; align-items:flex-end`（≤760） | 保留 |
| R-29 | `.scene-crew` | `display:none`（≤720） | 保留（空间不够），但把店员状态改到 `.svc-staff` 卡里显示 |
| R-30 | `#work-body` | `overflow:visible`（≤1080），整页滚动 | 保留（这是移动端的正确选择），但配合 R-01 的吸顶 HUD |

**验收**：1440×900 与 390×844 下 `document.documentElement.scrollWidth <= innerWidth`（当前已满足，delta=0），
且 `.svc-line-track` / `.svc-seq-steps` 的 `scrollWidth <= clientWidth`（当前不满足，见 R-06 / R-08）。

---

## 7. 实施顺序（按 收益 / 风险 排序）

### 阶段 A · 零风险纯换值（收益最高，可一次性合并）

> 全部是 `属性：旧值 → 新值`，不改结构、不改 DOM、不改交互。**建议一次提交，约 150 处替换。**

| 序 | 内容 | 收益 | 风险 | 涉及文件 |
|---|---|---|---|---|
| A1 | **店景飘字上限 + 移位**（P-33）：`#stage-notes` ≤2 条、`#serve-fx` ≤3 条、移到右上 | ★★★★★ | 极低 | `game.css` |
| A2 | **`--ink-3` 加深 + 10.5px→11px**（P-13）：184 个文本节点 | ★★★★★ | 低（需与 A5 一起，见下） | 4 份 |
| A3 | **语义色统一**（P-17~P-24）：26 红 → 3、26 绿 → 3、缺料/今日热/新品重分配 | ★★★★★ | 低 | 4 份 |
| A4 | **4 处模糊阴影 + 1.5px 描边 + 圆角 token 化**（P-09 / P-27） | ★★★★ | 极低 | 4 份 |
| A5 | **准备页 tab 栏溢出**（P-12）：765 → 706px | ★★★★ | 低（**必须与 A2 同批**，否则字号变大又会溢出） | `setup.css` |
| A6 | **订单卡降噪**（P-01/P-02/P-03/P-10）：删 barber-pole、流水线条收窄、CTA 降级、配方两行 | ★★★★★ | 低 | `live.css` |
| A7 | **对比度修复**（P-18/P-19/P-20/P-47）：`--berry` 文字 4 处、`--berry` 底 2 处、焦点环 | ★★★★ | 极低 | 4 份 |
| A8 | **日结左栏 sticky**（P-11） | ★★★ | 极低 | `live.css` |
| A9 | **「已研发」徽章去重**（P-07）CSS 版 + **研发节点价格被徽章遮挡**（P-49 / P-50） | ★★★★ | 极低 | `setup.css` |
| A10 | **禁用态显式配色**（P-32） | ★★ | 极低 | `styles.css` |
| A11 | **弹层对齐**（P-28）：`.svc-prep-panel` 对齐 `.modal` | ★★ | 极低 | `live.css` |
| A12 | **环境卡色条统一**（P-22）、**进度条 3 档**（P-30）、**空状态高度**（P-45） | ★★ | 极低 | 3 份 |
| A13 | **数字等宽全局化**（P-14）、**字距 3 档**（P-15） | ★★ | 极低 | `styles.css` |
| A14 | **补齐 hover 过渡**（P-46） | ★★ | 极低 | 4 份 |
| A15 | **断点收敛**（P-43）：9 → 4，删 7 个媒体块 | ★★★★ | **中**（会改变 390 与 760–1080 之间的布局，需逐屏回归） | 4 份 |

### 阶段 B · 动结构（中风险，需逐屏回归）

| 序 | 内容 | 收益 | 风险 | 说明 |
|---|---|---|---|---|
| B1 | **窄屏触控尺寸**（P-37）：70 个可点元素抬到 40px | ★★★★★ | 中 | 页面会明显变长，**必须和 A6 的订单卡降噪同批**，否则一屏放不下 2 张卡 |
| B2 | **HUD 吸顶 + 压成 2 行**（P-38） | ★★★★ | 中 | 会占掉 ~96px 的固定视口，需和 B1 一起调 |
| B3 | **流水线 / 制作顺序窄屏不裁切**（P-39 / R-06 / R-08） | ★★★★ | 中 | `.svc-line-node` 降到 72px 后，节点内的两行字可能挤，需检查 |
| B4 | **准备页 hero 死区**（P-04）：把 `.setup-wind` 搬进 `.setup-head` 左栏 | ★★★ | 中 | 需 JS 一行（`setup.js` 的 `renderHead`） |
| B5 | **订单卡只显示当前步骤**（P-02 彻底版）：`stageFlowHtml` 只渲染 `is-now` | ★★★ | 低 | JS 一行，卡片再矮 19px |
| B6 | **亏损用坏语义色**（P-05）：`.rline.total.is-neg` | ★★★ | 低 | 需 JS 加类 |
| B7 | **「确定打烊」用 `.btn-danger`**（P-06） | ★★★ | 低 | 需 JS 换类名 |
| B8 | **订单卡选中态**（P-01）：`.svc-order.is-selected` | ★★★★ | 低 | 需 JS 在渲染时加类（`selectedOrderId` 已存在） |
| B9 | **tab 切换淡入**（M-19） | ★★ | 中 | 需 JS 写 `data-tab`；不做的话 250ms 重渲染会让动画反复重播 |
| B10 | **弹层进场动效**（M-17 / M-18） | ★★ | 低 | 落在不重建的容器上，安全 |
| B11 | **环境卡 / 团购卡可点性**（P-36）：hover 底色 + 箭头 | ★★ | 低 | 纯 CSS |
| B12 | **提前结束活动二次确认**（P-36） | ★★ | 中 | 走 `.mt-dlg`，属交互改动 |

### 阶段 C · 需动 JS（展示层，不涉及数值）

| 序 | 内容 | 收益 | 风险 |
|---|---|---|---|
| C1 | **`coin()` 对齐 `fmtMoney()`**（P-08）：`¥34646.4` → `¥34,646` | ★★★★ | 低（`setup.js:133-138`，纯格式化） |
| C2 | **删掉重复的「已研发」**（P-07 彻底版）：`setup.js:1058` | ★★★ | 极低 |
| C3 | **徽章文案缩短**（P-12）：`17/36` → `17` | ★★★ | 极低 |
| C4 | **空状态加插画**（P-45）：`.empty-hint` 里放一个 `MTArt.cup()` | ★★ | 低 |

### 阶段 D · 可选（文案微调，见 §8）

### 建议的合并方式

```
提交 1  = A1 + A3 + A4 + A7 + A9 + A10 + A11 + A12 + A13 + A14   （纯换值，不动字号/结构）
提交 2  = A2 + A5                                                （字号 + tab 栏，必须同批）
提交 3  = A6 + B8 + B5                                           （订单卡降噪三件套）
提交 4  = A15                                                    （断点收敛，单独提交便于回滚）
提交 5  = B1 + B2 + B3                                           （窄屏三件套）
提交 6  = C1 + C2 + C3 + C4                                      （JS 展示层）
提交 7  = B4 + B6 + B7 + B9 + B10 + B11 + B12                    （剩余动结构）
```

---

## 8. 可选：文案微调（不改语义，只改措辞/长度）

> 这些**不是**视觉问题，但会明显改善可读性。全部可选，单独评审。

| # | 位置 | 现状 | 建议 | 理由 |
|---|---|---|---|---|
| W-01 | `closing.js:281` | `评价 5 条`（与同行的 `好评 14` 并列） | `入档 5 条` 或 `已存档 5 条` | 14 ≠ 5 并排会让人以为数字对不上；实际是「全部好评数」vs「列表存档数」 |
| W-02 | `closing.js:284` | `评价列表只保留最近 40 条。` | `列表只留最近 40 条。` | 缩短 4 字 |
| W-03 | `setup.js` 菜单 tab 顶部两段 callout | 两段共 ~90 字 | 合并成一段 ~50 字 | 390 下变成 3–4 行灰字墙（P-16） |
| W-04 | `setup.js` 备料页徽章 | `已解锁`（26 行里 20 行都有） | `未备` / `已备 N 份` | 「已解锁」不表示任何状态变化（P-48） |
| W-05 | `setup.js` 徽章 | `17/36`、`4/12`、`2/8` | `17`、`4`、`2`（分母移到 tooltip） | 缩短 3 字 × 9 个页签，tab 栏余量 +40px（P-12） |
| W-06 | 暂停卡按钮 | `继续营业 →`（准备阶段也显示这个） | 准备阶段显示 `继续准备 →` | 准备阶段没有「营业」可继续 |
| W-07 | `.setup-retire-link` | `结业结算` | `结业结算…`（加省略号） | 提示会弹确认 |
| W-08 | 团购页 | `选一个活动看看。` | `点卡片查看并开启活动。` | 「看看」没说清楚点了会怎样（P-36） |
| W-09 | 打烊页 | `废料处理（未选）` / `待定` | `废料处理（未选）` / `—` | 「待定」在数值列里像个数 |
| W-10 | 结业页 | `最终评级` | 保留 | 正确 |

---

## 9. 验收清单

改完后逐条核对（括号里是当前实测值）：

**硬指标**
- [ ] 1440×900 与 390×844 下 `scrollWidth <= innerWidth`（当前 ✅ delta=0）
- [ ] `.setup-tabs` 在 1440 + 满徽章下 `scrollWidth <= clientWidth`（当前 ❌ 765 > 731）
- [ ] `.svc-line-track` / `.svc-seq-steps` 在 390 下 `scrollWidth <= clientWidth`（当前 ❌ 404 > 320 / 522 > 390）
- [ ] 准备页 10.5px 文本节点数 = 0（当前 184）
- [ ] 1.5px 描边声明数 = 0（当前 ~80）
- [ ] 带 `blur` 的 `box-shadow` 声明数 = 0（当前 4）
- [ ] 不同 hex 颜色值 ≤ 90（当前 195）
- [ ] 「坏」语义 hex ≤ 3、「好」语义 hex ≤ 3（当前各 26）
- [ ] 不同 `border-radius` 声明 ≤ 6（当前 26+15+16+7）
- [ ] 不同 `box-shadow` 声明 ≤ 6（当前 24+9+5+4）
- [ ] 媒体断点值 ≤ 4（当前 9）
- [ ] 390 下可点元素高度 ≥ 36px 的比例 ≥ 90%（当前 0% ≥ 44px）

**对比度**
- [ ] `--ink-3` on `--paper` ≥ 4.5:1（当前 3.50）
- [ ] `--good` on `--good-bg` ≥ 4.5:1（当前 3.50）
- [ ] `--bad` on `--bad-bg` ≥ 4.5:1（当前 2.36）
- [ ] `--bad-fill` 上压的字 ≥ 4.5:1（当前 2.54，`.vip-badge` / `.cert-seal`）
- [ ] `.svc-flow` / `.svc-seq-note` / `.setup-tree-depth` ≥ 4.5:1（当前 3.18 / 3.46 / 3.80）

**视觉**
- [ ] 营业高峰（≥40 单）时店景上同时可见的飘字 ≤ 5 条，且不压挂钟/黑板/招牌（当前 7 条，压住 65% 舞台）
- [ ] 同屏 `.btn-primary` 数量 ≤ 2（当前 14 个「亲手制作」+ 3 个「借款」+ 1 个「开门营业」）
- [ ] 订单卡左侧无条纹（当前有芥末黄/莓红 barber-pole）
- [ ] 同一行订单卡的 `.svc-flow` 高度一致（当前 19px / 41px 参差）
- [ ] 亏损数字不使用 `--mango` 底（当前日结 `-¥591`、打烊 `-¥371` 都是）
- [ ] 「确定打烊」是 `--bad` 底（当前是 `--mango`）
- [ ] 准备页 hero 面板无 > 40px 的死区（当前 97px）
- [ ] 日结页滚到下半屏时左栏小票仍可见（当前完全滚走）
- [ ] 研发页已研发节点只有 1 个「已研发」标签（当前 2 个）
- [ ] 研发节点右上角价格完整可读，与按钮旁价格一致（当前被层级徽章盖掉最后一位：`¥40` vs `¥400`）

**动效**
- [ ] 所有 `transition` 显式声明缓动函数（当前 0 处）
- [ ] `transition: all` 声明数 = 0
- [ ] 所有可点元素有 hover 反馈（当前只有 43 个有）

**不要动**
- [ ] 店景 SVG 插画、日结小票概念、结业评级徽章、标题高亮笔触、硬偏移投影方向、`.btn` 按压位移量 —— 全部未改动
