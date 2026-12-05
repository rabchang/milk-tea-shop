# 半糖日常 2.0 · 核心契约（Core/UI）

正式游戏文件：`game/`。数据文件 `game/js/data.js`（`MT.Data`），统合模拟 `game/js/core.js`（`MT.Core`）。
此契约面向实现者：状态字段和函数签名不得随意改名；如必须改，先改契约并通知集成者。

## 1. GameState 形状

```js
{
  v: 2,
  seed: 1234, rngCursor: 0,
  day: 1, phase: 'prep',                 // prep | service | closing | settle | ending
  cash: 3000, debt: 0, rep: 60,
  weatherId: 'sunny', eventId: null,
  clock: { minute: 480, paused: false }, // 游戏分钟：08:00=480，10:00=600，20:00=1200
  research: {
    nodes: ['...'],                      // 已购买节点 id
    ingredients: ['jasmine', ...],       // 已解锁原料 id
    drinks: ['grape', ...],              // 已解锁饮品 id
    equipment: { brew:0, pearl:0, foam:0, sealer:0, fridge:0, station:0, bag:0 }
  },
  batches: [{
    id: 'b1', ingredientId: 'grape', servings: 5, quality: 88,
    readyAt: 500, expiresAt: 980, station: 'fruit'
  }],
  prepTasks: [{
    id: 't1', station: 'fruit', ingredientId: 'grape', batches: 1,
    startedAt: 490, readyAt: 500, perfectStart: 508, perfectEnd: 514, autoQuality: 60
  }],
  menu: [{ drinkId: 'grape', price: 22, deliveryPrice: 24, active: true }],
  campaigns: [{
    id: 'c1', templateId: 'second_half', channel: 'walkin', discount: .5,
    quota: 20, remaining: 20, daysLeft: 3, orderBoost: .25, avgPriceMult: .88,
    platformFee: 3, cost: 0, label: '第二杯半价'
  }],
  staff: {
    roster: [{
      id: 's1', name: '小满', role: 'maker', speed: 3, accuracy: 4, wage: 150,
      stamina: 100, station: 'maker', status: 'idle' // idle|working|break
    }],
    candidates: [], max: 6, lastRefreshDay: 0
  },
  platforms: {
    blue: { enabled: false, rating: 5.0 },
    yellow: { enabled: false, rating: 5.0 }
  },
  orders: [],
  nextOrderId: 1,
  service: {
    started: false, paused: false, elapsed: 0, spawned: 0,
    runtime: { nextOrderAt: 0, nextDeliveryAt: 0 }
  },
  closing: { wasteChoice: null, wages: 0, wasteCost: 0, loan: 0 },
  stats: {
    served: 0, lost: 0, revenue: 0, tips: 0, perfect: 0, good: 0, bad: 0,
    reviews: [], totalWait: 0, byDrink: {}, deliveries: 0, lateDeliveries: 0
  },
  flags: { tutorialDone: false, endingSeen: false, staffHiring: false },
  settings: { sound: true, motion: true }
}
```

### 订单

```js
order = {
  id: 'o1', type: 'walkin' | 'delivery' | 'groupbuy',
  drinkId: 'grape',
  cup: { size:'大杯', sugar:7, ice:'less', milk:null, foam:null, fruit:null,
         toppings:[], syrup:null, extraTopping:null },
  price: 22, deliveryFee: 0, platform: null,
  status: 'queued' | 'making' | 'packing' | 'ready' | 'delivering' | 'done' | 'lost',
  customer: { id, name, avatar, vip }, patience: 100, patienceMax: 100,
  deadline: 740, createdAt: 620,
  staffId: null, madeBy: 'player' | 'staff' | null,
  quality: 100, errors: [], review: null,
  createdAt: 620, readyAt: null, packedAt: null, riderId: null,
  reviewAt: null
}
```

`cup` 是“实际做出来的内容”（玩家或员工）。订单自身另存 `targetCup`（由配方+顾客定制生成）：

```js
targetCup = { size, sugar, ice, milk, foam, fruit, toppings:[], syrup, extraTopping:null }
```
- `milk`：`fresh|thick|coconut|oat|null`；`foam`：`cheese|milkfoam|cream|null`；`fruit`：id/null；`syrup`：id/array/null。
- 饮品默认配方来自 `Data.DRINKS`；顾客可改 size/sugar/ice、奶基（若有 milk）和额外一种小料。
- 员工/玩家做错时，`cup` 与 `targetCup` 不同，仍可出杯，进入评价。

## 2. Core API

全部同步，除 `tick` 外不推进时间。返回 `{ok, error?, ...}` 或结果对象；失败不修改关键字段。

### 基础/时间
- `newGame(seed?)` → GameState（初始 4 款饮品、starter 原料、3,000 现金、day1 prep，clock=480）。
- `tick(state, dtRealSeconds)` → `{events:[...]}`：按 `gameMinutesPerSecond` 推进时间；处理备料任务、订单耐心、员工制作、打包、骑手、外卖、顾客生成；phase=service 且 clock≥1200 时进入 closing。`state.clock.paused` 时只返回空。
- `forecast(state)` → `{ walkins, walkinOrders, deliveryOrders, groupBuyOrders, conversion, expectedOrders, byDrink:[...] }`。
- `openShop(state)` → 校验菜单/至少 1 杯可做，扣当日固定房租？不：房租打烊结算；设 phase=service、clock.minute=600、service.started=true、生成员工候选? 不。返回 `{ok}`。
- `closeDay(state, wasteChoice?)` → 进入 closing/计算打烊数据（工资、废料、水电）；`wasteChoice` 为 `recycle|discard|null`。
- `settleDay(state)` → 计算日结、应用工资/房租/借款、phase=settle、返回 `{summary}`；`nextDay(state)` → day++、phase=prep、clock=480、刷新天气/事件/候选、保留研发/设备/员工/存料？（打烊后剩余批次过期，不保留）。
- `grade(state)` → `'S'|'A'|'B'|'C'`。

### 研发/设备
- `canBuyResearch(state, nodeId)` → `{ok, reason}`。
- `buyResearch(state, nodeId)` → 扣现金、加入 nodes/ingredients/drinks、设置 flags。
- `canUpgradeEquipment(state,line)` / `upgradeEquipment(state,line)` → 扣除现金、等级 +1、立即生效。
- `equipmentEffects(state)` → 汇总派生值：`teaSlots, brewSpeed, foamYield, sealSpeed, shelfMult, stations, bagCapacity`。

### 备料
- `startPrepTask(state, {station, ingredientId, batches})` → `{ok, task}`：检查解锁/工位/资金；扣 `cost*yield*batches`；创建 prepTasks。
- `collectPrepTask(state, taskId, timing?)` → `{ok, batch, quality}`：在 perfect 窗口内为 100，窗口外 80，自动 60；生成 batches；未解锁/未到期/重复拒绝。
- `availableServings(state, ingredientId)` → 可用批次的份数总和（pantry 原料返回 Infinity 或很大值）。
- `consumeIngredient(state, ingredientId, n=1)` → 按先到期先消耗；pantry 只扣成本（由调用方从现金扣）。
- `expireBatches(state)` → 移除过期批次；打烊时调用。

### 定价/团购/宣传
- `setPrice(state, drinkId, {price?, deliveryPrice?})`。
- `toggleMenuDrink(state, drinkId, active)`。
- `addCampaign(state, spec)` / `removeCampaign(state,id)`：扣固定成本；校验折扣/限额；同渠道最多 2 个。
- `forecast` 已列。
- `foodCost(drinkId)` 可导出：按配方原料成本 + 杯/包装。

### 手工制作/出杯/评价
- `createOrder(state, spec)`（内部/测试用）。
- `serveManual(state, orderId, cup)` → 校验订单仍为 queued/making、玩家有库存；扣库存、记录 orders、调用评价、返回 `{ok, review, revenue, tip}`。**cup 与 target 不一致仍可出杯。**
- `discardCup(state, cup)` → 记录废杯、扣已选原料，不服务。
- `reviewOrder(state, order)` → `{score, rating, tip, revenue, reasons[], text}`；员工错误也走此函数。
- `spawnOrder` 内部；导出便于测试。

### 员工
- `refreshCandidates(state)` → 生成 3 名候选（同一天只一次）。
- `hireStaff(state, candidateIndex)` / `fireStaff(state,id)`。
- `assignStaff(state, staffId, station)`：`prep|maker|packer|rider|manager|none`；校验角色/容量。
- `payWages(state)` 内部/导出。
- Tick 中：员工自动完成任务；maker 自动领取并制作订单（错误率按准确度）；packer 打包；rider 配送。
- 玩家亲自制作时调用 `serveManual`；同一订单被员工占用则拒绝。

### 外卖
- `setPlatform(state, id, enabled)` / `platformRating(state,id)`。
- 平台订单由 tick 生成；`deliveryOrders` 计入。
- `packOrder(state, orderId)` / `assignRider(state, order)` 内部/导出。
- 超时/错误影响平台 rating。

### 保存
- `serialize(state)` / `sanitize(raw)` / `save(state)` / `load()`。
- v2；localStorage 键 `bansugar.save.v2`；读取后 `phase` 保持但 `paused=true`。
- 自动保存由 App 负责节流。

## 3. 评分与需求公式（core.js 内实现）

- `scoreCup(order, cup)`：
  - 核心：茶底/奶基/奶盖/水果/小料/糖浆各匹配 = 55 分的均分；多/少小料扣分。
  - 杯型 5、糖度 8、冰量 7。
  - 等待 15：`15 * clamp(1 - waited/patience, 0, 1)`。
  - 品质 10：`avg(batch quality)/100*10`（pantry 按 100）。
  - 总分 100；核心项错时总评上限 3.5 星。
  - `rating = clamp(1 + 4*score/100, 1, 5)`。
- 店铺 `rep` 0–100：每单按 `rep = clamp(rep*0.92 + rating/5*100*0.08, 0,100)`；星级 `starsForRep`.
- 小费：rating ≥4.5 → 3，≥3.5 → 2，≥2.5 → 1，否则 0；VIP ×2；错误低评不给小费。
- 需求：
  - `baseWalkIns = round((8 + day*1.1 + (stars-3)*4 + campaignTraffic) * weather.demandMult * weekendMult * lateMult)`。
  - `priceIndex = 在售均价 / 在售建议均价`；`conversion = clamp(1.15 - .45*(priceIndex-1) + (stars-3)*.04 + min(.08, max(0,(activeCount-4))*.01), .25, 1.20)`。
  - 堂食订单 = round(baseWalkIns * conversion)；团购按活动 `orderBoost`/quota 加；外卖按平台基础量 × 平台评分/5 × 菜单吸引力；每天从 10 点起按节奏生成。
  - 所有订单价格取 menu 价；团购/外卖应用渠道价和折扣。
- 员工自动制作：`makeSeconds = 30 / speed * complexity * sealMult`；complexity 0.8–1.3；错误率 `clamp(.2 - accuracy*.035, .01, .20)`；体力 −2/单。
- 外卖：平台抽成 15/18%，平台骑手 3 元/单，自聘骑手日薪；超时评分 −0.2/单，错误 −0.3；平台评分 1–5，影响次日订单。

## 4. UI 契约（供 UI 模块使用）

- `MT.UI.Shell.render(state, screen)`：HUD/流程条/标题。
- `MT.UI.Setup.init(root)`（可选）、`MT.UI.Setup.render(state, root)`：准备页，root 为 `#setup-root`。
- `MT.UI.Service.init(root)`（可选）、`MT.UI.Service.render(state, root)`：营业页，root 为 `#service-root`。
- `MT.UI.Closing.init(root)`（可选）、`MT.UI.Closing.render(state, root)`：打烊页，root 为 `#closing-root`。
- `MT.UI.Closing.renderSettle(state, root)`：日结/结局页，root 为 `#settle-root`。
- App 每 250ms 调用当前阶段的 render；因此 render 必须幂等。请把“当前标签页/选中的订单/手工杯草稿”放在模块闭包里，不要每次 render 清空。
- 事件用 root 上的事件委托绑定一次（`init` 或首次 render 的 `root._bound` 标记），不要给每次 render 生成的按钮重复绑监听器。
- UI 只读 state 并调用 `MT.Core`；动作后调用 `MT.App.refresh()` 和（需要时）`MT.App.save()`；反馈用 `MT.App.toast()`。不要复制评分/需求/库存规则。
- 主要 DOM 容器 id：`screen-title`, `screen-world`, `screen-settle`, `hud`, `flowbar`, `setup-root`, `service-root`, `closing-root`, `settle-root`。
- UI 文件：`game/js/ui/setup.js` + `game/styles/setup.css`；`game/js/ui/service.js` + `game/js/ui/closing.js` + `game/styles/live.css`。**不得改 index.html/app.js/styles.css/shell.js**。
- 视觉：复用 `.btn`, `.panel`, `.eyebrow`, `.work-body`, `.chip`, `.stat` 等已有类；新类放自己的 CSS。使用 `MTArt.avatar()` 和 `MTArt.cup(cup, size)`（注意是 `MTArt` 不是 `MT.Art`）。

## 5. 验收最小集

- `node --test game/tests/`：数据、核心、集成、平衡全绿。
- 初始一局：备料 → 开门 → 手工做一杯正确答案 → 做一杯错误答案（可出杯、低评）→ 打烊 → 日结 → 第二天。
- 研发买一个节点后菜单/原料变化；设备升级生效。
- 招聘 1 名制茶师后订单可自动完成，工资在日结扣除。
- 开启小蓝平台后出现外卖订单，超时/评分变化。
- 营业中保存刷新后继续，队列不重复、不丢单。
