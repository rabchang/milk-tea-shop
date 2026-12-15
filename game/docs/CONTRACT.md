# 半糖日常 2.3 · 核心契约（Core/UI）

正式游戏文件：`game/`。数据文件 `game/js/data.js`（`MT.Data`），统合模拟 `game/js/core.js`（`MT.Core`）。
此契约面向实现者：状态字段和函数签名不得随意改名；如必须改，先改契约并通知集成者。

## 1. GameState 形状

```js
{
  v: 2,
  seed: 1234, rngCursor: 0,
  day: 1, phase: 'prep',                 // prep | service | closing | settle | ending
  locationId: 'alley',
  chain: { branches: [], max: 2, nextId: 1 },
  cash: 3000, debt: 0, rep: 60,
  repParts: { taste: 60, speed: 60, service: 60, value: 60 }, // 口碑细项（口味/速度/服务/性价比），会真的影响需求，见 §3
  weatherId: 'sunny', eventId: null,
  clock: { minute: 480, paused: false }, // 游戏分钟：08:00=480，10:00=600，20:00=1200
  research: {
    nodes: ['...'],                      // 已购买节点 id
    ingredients: ['jasmine', ...],       // 已解锁原料 id
    drinks: ['grape', ...],              // 已解锁饮品 id
    newDrinkDay: { grape: 3 },           // 新品上架日（3 天新品加成）
    env: { lighting:0, seating:0, plants:0, music:0 }, // 店面环境等级 0–3（来自研发节点）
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
    started: false, paused: false, elapsed: 0, plan: [], planIndex: 0,
    // 开门时掷出的实际需求；旧档缺失时 sanitize 会从 service.plan 反推。
    planStats: {
      variance: 0.16, factor: 1.02, walkins: 32, walkinOrders: 28,
      platformOrders: { blue: 6, yellow: 0 }, deliveryOrders: 6,
      groupBuyOrders: 2, total: 36
    } | null
  },
  closing: { wasteChoice: null, wages: 0, wasteCost: 0, loan: 0 },
  stats: {
    served: 0, lost: 0, cancelled: 0, revenue: 0, tips: 0, perfect: 0, good: 0, bad: 0,
    reviews: [], totalWait: 0, byDrink: {}, deliveries: 0, lateDeliveries: 0,
    // 保质期统计：营业中/准备阶段过期的批次数与份数（tick 里自动累加）。
    expiredBatches: 0, expiredServings: 0
  },
  totals: { served: 0, revenue: 0, profit: 0, losses: 0, days: 0 },
  // 每日汇总历史：settleDay 时 push 一条，sanitize 只保留最近 120 天；旧档缺字段时给 []。
  dayHistory: [{
    day: 1, revenue: 0, profit: 0, served: 0, lost: 0, rep: 60,
    cash: 3000, debt: 0, grade: 'C', weatherId: 'sunny', eventId: null
  }],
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
  customer: { id, name, avatar, vip }, patience: 150, patienceMax: 150,
  deadline: 740, createdAt: 620,
  staffId: null, madeBy: 'player' | 'staff' | null,
  priority: false,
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
- **订单不因当下库存被丢弃**：缺料饮品照样下单、排队等备料（营业中也能补料），堂食按 `patience` 倒计时，外卖按 `deadline`；耐心结束前没能备料+制作（+配送）才算流失。`lostReason` 为 `patience|late|closed|stockout`，其中 `stockout` 是流失里“当时仍做不出来”的子集，单独计入 `stats.stockoutLost/stockoutRevenue`。

## 2. Core API

全部同步，除 `tick` 外不推进时间。返回 `{ok, error?, ...}` 或结果对象；失败不修改关键字段。

### 基础/时间
- `newGame(seed?)` → GameState（初始 4 款饮品、starter 原料、3,000 现金、day1 prep，clock=480）。
- `tick(state, dtRealSeconds)` → `{events:[...]}`：按 `gameMinutesPerSecond` 推进时间；处理备料任务、订单耐心、员工制作、打包、骑手、外卖、顾客生成、批次过期。**打烊前 `lastOrderBeforeClose`（默认 10）分钟停止进新客**；20:00 起进入「收尾」，等队列清空或超过 `closeGraceMin`（默认 60 分钟）才进入 closing。`state.clock.paused` 时只返回空。

#### tick 事件（UI 的唯一实时反馈通路）

App 每 tick 把 `events` 分发给 `MT.UI.Shell.onEvents` 与 `MT.UI.Service.onEvents`（两者都可以不实现，App 用 `typeof === 'function'` 守卫）。**事件只用于「发生了什么」的播报和动画，不要拿它改写 state**——state 已经由 Core 改完了。

| type | 字段 | 触发 |
|---|---|---|
| `order_arrive` | `order` | 新订单进入队列 |
| `order_done` | `order` | 订单完成（出杯/送达） |
| `order_lost` | `order`, `reason`('patience'\|'late'\|'closed'\|'stockout') | 订单流失 |
| `stockout` | `order`, `missing[]` | 因缺料流失（`order_lost` 的子集，额外播报） |
| `staff_error` | `staffId`, `order`, `errors[]` | 员工做错一杯 |
| `delivery_done` | `order`, `platform`, `late` | 外卖送达 |
| `platform_rating` | `platform`, `from`, `to`, `delta`, `reason` | 平台评分变化 |
| `prep_ready` | `task`, `batch` | 备料可以起锅（perfect 窗口） |
| `batch_expired` | `ingredientId`, `servings` | 营业中/准备中批次过期 |
| `phase` | `phase`('closing') | 自动进入打烊收尾 |
| `toast` | `message` | 需要给玩家一句提示（例如自动打烊失败原因） |

新增事件类型时，必须同时在 `app.js` 的 `dispatchEvents` / `collectNotice` 里确认它有落点（要么被明确处理，要么降级成一条通知），否则玩家看不到。
- `forecast(state)` → `{ walkins, walkinOrders, deliveryOrders, groupBuyOrders, conversion, expectedOrders, byDrink:[...], mix:[...], demandRange:{low,high,variance}, walkinRange, deliveryRange, orderCap, actual, window, menuBreadth, novelty:[], noveltyTraffic, avgMargin, avgPrice, expectedRevenue, expectedGross }`。**纯函数**：不调用 `rand`，同一 state 连续调用结果一致。
- `openShop(state)` → 校验菜单/至少 1 杯可做/未过最后点单时间（最后点单前至少留 10 分钟营业）；**掷一次实际需求**写入 `state.service.planStats`，按日内曲线排单；设 phase=service、clock.minute=开当前分钟、service.started=true；最后一单早于 `CLOSE_MIN - lastOrderBeforeClose`。返回 `{ok, plan, forecast, actual}`。
- `closeDay(state, wasteChoice?)` → 进入 closing/计算打烊数据（工资、废料、水电）；`wasteChoice` 为 `recycle|discard|null`。
- `settleDay(state)` → 计算日结、应用工资/房租/借款、phase=settle、返回 `{summary}`；summary 含 `income, variableCosts, grossProfit, grossMargin, fixedCosts, profit, campaignCost, bankInterest, wageGross, wageDiscount, drinkSales:[{drinkId,cups,revenue,cost,gross,marginPct}], expiredBatches, expiredServings`。活动成本计入变动成本，已付贷款利息计入固定成本（本金还款另见 `bankRepaid`）。同时往 `state.dayHistory` push 一条当日汇总（保留最近 120 天）。
- `nextDay(state)` → day++、phase=prep、clock=480、刷新天气/事件/候选、保留研发/设备/员工（打烊后剩余批次不保留）、口碑按 `BALANCE.review.repDecayPerDay` 自然衰减。**不再有「第 15 天强制结局」**：任何天数都照常进入下一天。
- `retire(state)` → 玩家主动结业。**只能在 `phase==='prep'` 调用**（其它阶段返回 `{ok:false, reason}`，不改状态）；成功时 `phase='ending'`、`flags.endingSeen=true`，返回 `{ok, grade, day, score, parts}`。结业后仍可用 `nextDay()` 继续无尽经营。
- `grade(state)` → `'S'|'A'|'B'|'C'`；`gradeScore(state)` → `{score, parts:{stars, rep, margin, loss, scale, platform, netWorth, debt}, grade, capped, stars, margin, lossRate, dailyProfit, debt, days}`，全部用 `totals` 累计值（无尽模式下天数不固定，单日数字没有可比性）。公式见 §3。

### 位置 / 连锁
- `locationOf(state)` / `locationRent(state)` / `relocationOptions(state)`。
- `canRelocate(state, locationId)` / `relocateShop(state, locationId)` → 准备阶段、口碑/天数/现金校验；只改位置，不改菜单/员工/研发。
- `branchManagerCandidates(state)` → 管理熟练度 ≥3 的正式店员。
- `canOpenBranch(state, locationId, managerId)` / `openBranch(state, locationId, managerId)` → 最多 2 家；店长从总店花名册转到分店；分店菜单取当前在售快照。
- `branchForecast(state, branch)` → `{cups, revenue, ingredientCost, wages, rent, cost, profit}`；`settleBranches(state)` 在日结时把分店净利加入现金并返回明细。

### 需求/天气/事件
- `demandVariance(state)` → 当日需求波动率（口碑越高越窄）。
- `drinkAffinity(state, drinkId)` → 天气/事件对某款饮品的偏好倍率（0.5–1.6）。
- `prepBatchCost(state, ingredientId, batches=1)` → 受「原料促销」等事件影响的备料成本；`startPrepTask` 与 UI 共用。
- `distributePlanTimes(plan, firstAt, lastAt, curve)` → 按日内曲线把 `at` 铺到 `[firstAt,lastAt]`，并保证开门后第一单立刻到店。
- `currentDemandWindow(state)` → 当前时段 `{start,end,weight,label}` 或 null。

### 研发/设备
- `canBuyResearch(state, nodeId)` → `{ok, reason}`。
- `buyResearch(state, nodeId)` → 扣现金、加入 nodes/ingredients/drinks、设置 flags；新解锁饮品写入 `research.newDrinkDay[drinkId] = day`（新品加成用）。
- `canUpgradeEquipment(state,line)` / `upgradeEquipment(state,line)` → 扣除现金、等级 +1、立即生效。
- `equipmentEffects(state)` → 汇总派生值：`teaSlots, brewSpeed, pearlBonus, pearlSpeed, foamBonus, foamSpeed, sealSpeed, errorReduce, shelfMult, stations, bagCapacity, deliverySpeed`。
- `envLevel(state, id)` / `envEffects(state)` → 店面环境等级与加成：`{levels, score, demandMult, patienceMult, priceTolerance, repGain, staffSpeed}`；等级来自 `unlocks.env`，最高 3 级。

### 备料
- `startPrepTask(state, {station, ingredientId, batches})` → `{ok, task}`：检查解锁/工位/资金；扣 `cost*yield*batches`；创建 prepTasks。
- `collectPrepTask(state, taskId, timing?)` → `{ok, batch, quality}`：在 perfect 窗口内为 100，窗口外 80，自动 60；生成 batches；未解锁/未到期/重复拒绝。
- `availableServings(state, ingredientId)` → 可用批次的份数总和（pantry 原料返回 Infinity 或很大值）。
- `consumeIngredient(state, ingredientId, n=1)` → 按先到期先消耗；pantry 只扣成本（由调用方从现金扣）。
- `expireBatches(state)` → 移除过期批次并累加 `stats.expiredBatches / stats.expiredServings`，返回本次过期的批次数。**`tick` 在 prep 与 service 阶段都会调用**（不再只在打烊时清一次）；`batchList` / `availableServings` / `canConsumeCup` 也按 `expiresAt > clock.minute` 过滤，所以营业中备多了是真的会报废，冷柜（`shelfMult`）才有意义。`consumeCup` 仍按 `expiresAt` 升序取最早批次。

### 定价/团购/宣传
- `setPrice(state, drinkId, {price?, deliveryPrice?})` → 价格必须在 `[1, 建议价 × BALANCE.pricing.maxPriceMult(1.35)]` 之间，超出返回 `{ok:false, reason}`。
- `toggleMenuDrink(state, drinkId, active)`。
- `addCampaign(state, spec)` / `removeCampaign(state,id)`：扣固定成本；校验折扣/限额；同渠道最多 2 个。
- `forecast` 已列。
- `foodCost(drinkId)` / `drinkCost(drinkId, delivery?)`：按配方原料成本 + 杯/包装。
- `priceImpact(state, drinkId)` → `{price, suggested, ratio, cups, suggestedCups, delta, margin, dailyGross, position}`：当前价 vs 建议价的预计日销、销量变化、日毛利与定价档位（菜单展示用）。

### 手工制作/出杯/评价
- `createOrder(state, spec)`（内部/测试用）。
- `serveManual(state, orderId, cup)` → 校验订单仍为 queued/making、玩家有库存；扣库存、记录 orders、调用评价、返回 `{ok, review, revenue, tip}`。**cup 与 target 不一致仍可出杯。**
- `discardCup(state, cup)` → 记录废杯、扣已选原料，不服务。
- `reviewOrder(state, order)` → `{score, rating, tip, revenue, reasons[], text}`；员工错误也走此函数。
- `spawnOrder` 内部；导出便于测试。

### 营业中操作
- `setOrderPriority(state, orderId, on)` → 只允许 `queued` 加急；最多 `BALANCE.service.maxPriority` 单；返回 `{ok, order?, reason?}`。
- 单日排单上限由 `BALANCE.service.maxPlan`（默认 200）控制；`sanitize` 的 `service.plan` 与 `orders` 裁剪也使用这个上限。
- `settleDay` 的应急借款在 `maxDebtLoans=0` 时按缺口一直借到现金转正（每笔 `loanAmount`，利息 `loanInterest`）。
- `cancelOrder(state, orderId)` → 只允许 `queued`；调用 `loseOrder(...,'cancelled')`，`stats.cancelled++`，返回 `{ok, order}`。

### 员工
- `refreshCandidates(state)` → 生成 3 名候选（同一天只一次）。
- `hireStaff(state, candidateIndex)` / `fireStaff(state,id)`。
- `assignStaff(state, staffId, station)`：`prep|maker|packer|rider|manager|none`；校验角色/容量。
- `payWages(state)` 内部/导出；店长在岗时工资按管理折扣实付，`closing.wageGross/wageDiscount` 记录原价与折扣。
- Tick 中：员工自动完成任务；maker 自动领取并制作订单（错误率按准确度）；packer 打包；rider 配送。
- 玩家亲自制作时调用 `serveManual`；同一订单被员工占用则拒绝。

### 店长（管理岗）
- `managerEffects(state)` → `{skill, errorCut, staminaDrain, staminaRecover, wageDiscount, wasteDiscount, repShield, platformRecover}`；`skill` = 管理岗店长的最高「管理」熟练度（0–5），不在管理岗不加成。
- 每级（`skill`）：员工出错率 −0.8 个百分点（最高 −4）；体力消耗 −8%、恢复 +8%（最高 ±40%）；日结工资 −2%（最高 −10%）；废料处理费 −2%（最高 −10%）；口碑/评分惩罚 −10%（最高 −50%）；成功配送的平台评分向 5 分恢复 +1 个百分点。
- 应用位置：`applyStaffErrors`（出错率）、`drainStamina/recoverStamina`（备料/出杯/配送耗体与休息恢复）、`payWages`（工资）、`wasteOptions`（废料费）、`reviewOrder`+`loseOrder`（差评/流失口碑与平台扣分）、`completeDelivery`（平台评分恢复）。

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
- 店铺 `rep` 0–100（**口碑惯性**）：每单按「本单评分折算值与当前口碑的落差」拉动，而不是直接向 `rating/5*100` 收敛：
  - `target = rating/5*100`，`gap = target - rep`，`rep = clamp(rep + gap*w, 0, 100)`；
  - `w = BALANCE.review.repNew(.035) * (1 + repGapBoost(.6)*|gap|/100) * 方向系数`；
  - 方向系数：`gap<0`（掉口碑）= `repDownMult(1.6) * (1 - 店长 repShield)`；`gap>=0` = `(1 + 环境 repGain) * 事件 repMult`。
  - 另有每日自然衰减：`nextDay` 里 `rep` 与四个细项各减 `BALANCE.review.repDecayPerDay(.4)`。
  - 星级 `starsForRep`。
- 口碑细项 `repParts`（口味/速度/服务/性价比，各 0–100，每单按 `part*0.9 + 本单分*0.1` 滑动）：
  - 口味 `100 - 不符项*18 + (品质-60)*.12`；速度 `100*(1-等待比例)`；
  - 服务 `100 - 做错项*12 - (顺序不对?6:0)`；性价比 `60 + (1-实收/建议价)*55 + (品质-80)*.25`（只看贵不贵、料好不好，不混入总评）。
  - 流失会额外拉低速度 −6、服务 −4。
- **四细项会真的改变经营**（系数在 `BALANCE.reputation`，`offset = (细项 - partBase(60))/100`）：
  - `value` → `conversion()`：`+ valueConversionWeight(.45) * offset`（定价贵了真的掉客流）；
  - `taste` → `baseWalkIns()`：`× clamp(1 + tasteTrafficWeight(.35) * offset, .5, 1.5)`；
  - `speed` → 顾客耐心：`× clamp(1 + speedPatienceWeight(.45) * offset, .5, 1.5)`；
  - `service` → 堂食小费 `× clamp(1 + serviceTipWeight(.5) * offset, 0, 2)`，以及外卖平台评分恢复 `+ servicePlatformRecover(.1) * offset`。
- 小费：rating ≥4.5 → 3，≥3.5 → 2，≥2.5 → 1，否则 0；VIP ×2；错误低评不给小费；再乘上面的 service 系数（手作 +1 在乘完之后加）。
- 需求：
  - `demandVariance = 0.16 * clamp(1 - (stars-3)*.05, .7, 1.2)`；`forecast` 给 `demandRange`（预计 ±方差），开门时 `factor = 1 + (rand*2-1)*variance` 生成实际堂食；外卖用一半方差独立掷骰。实际值写入 `service.planStats`。
  - 日内曲线：`BALANCE.demand.curve` 五段（早市/午市/午后/下午茶/晚市），按「段权重 × 时长」的 CDF 做分层分位排单；开门后第一单固定在 `firstAt`，避免开门干等。
  - `menuBreadth = 1 + min(.25, max(0, 在售款数 - 4) * .03)`；`noveltyTraffic = 1 + min(.10, 新品数 * .02)`（新品 = 上架 3 天内的饮品）；`envDemand = 1 + 座位等级*.03`。
  - 天气/事件偏好：`drinkAffinity = clamp(Π weather.tagBias × event.tagBias for drink.tags, .5, 1.6)`，参与 `chooseDrink`、`forecast.byDrink` 与 `priceImpact`；`conversion` 的价格指数除以事件 `budgetMult`；备料成本乘 `costMult`；外卖基础单量乘 `platformMult`；好评口碑权重乘 `repMult`。
  - `baseWalkIns = round((BALANCE.demand.walkinBase(19) + day*BALANCE.demand.walkinPerDay(2.1) + (stars-3)*4 + campaignTraffic + eventAdd) * weather.demandMult * weekendMult * lateMult * menuBreadth * noveltyTraffic * envDemand * 口味细项倍率 * location.demandMult)`。
  - `priceIndex = 在售均价 / 在售建议均价`，高于 1 时按环境 `priceTolerance` 收窄惩罚；`conversion = clamp(1.15 - BALANCE.pricing.conversionPriceWeight(.75)*(tolerantIndex-1) + (stars-3)*.04 + 性价比细项偏移*valueConversionWeight + min(.15, max(0,(activeCount-4))*.02), .25, 1.35)`。
  - 堂食订单 = round(baseWalkIns * conversion)；团购按活动 `orderBoost`/quota 加；外卖按平台基础量 × 平台评分/5 × 菜单吸引力 × menuBreadth × noveltyTraffic × envDemand；每天从 10 点起按节奏生成，最后点单时间后不再生成。
  - 点单：`chooseDrink` 按 `priceAttract(售价, 建议价)` 加权，新品期内权重 ×1.6。
  - 顾客耐心 = `round(random(BALANCE.patience.walkin[26,46]) * env.patienceMult * 速度细项倍率)` 游戏分钟；VIP 区间 `BALANCE.patience.vip[20,34]` 分钟。`tick` 中按 `dt * gameMinutesPerSecond` 扣减。外卖交付窗口 = 60 游戏分钟（`BALANCE.patience.deliveryMinutes`），`waitedRatio` 按该窗口归一化。
  - 所有订单价格取 menu 价；团购/外卖应用渠道价和折扣。
  - 员工选单：`priority` 单优先，再按 `createdAt` 最早；营业页排队列表也把加急单排在最前。
  - 退单：`loseOrder(...,'cancelled')` 口碑 −1.5、速度 −2、服务 −2，外卖平台评分 −0.1，不计 `lateDeliveries`；仍计入 `lost`，缺料时也计入 `stockoutLost`。
  - 手作：`scoreCup` 对 `madeBy==='player'` 且核心配方全对的杯 +2 分，堂食小费 +1；错误杯无加成。
  - 位置：`baseWalkIns` 乘 `location.demandMult`；`conversion` 的价格容忍加 `location.priceTolerance`；日结房租使用 `locationRent`。
  - 分店：`cups = round((45 + 30*demandMult) * menuFactor * managerFactor * repFactor)`，`menuFactor = 1 + min(.25, max(0, menuCount-4)*.03)`，`managerFactor = .8 + 管理熟练度*.06`，`repFactor = .8 + 口碑/100*.2`；收入 = 杯数 × 开盘均价；成本 = 收入×32% + 店员×160 + 店长日薪 + 分店租金；分店净利在日结进入现金与 `summary.branchProfit`。
  - 菜单/日结展示：`foodCost(drinkId)`（配方成本）、`drinkCost(drinkId, delivery?)`（再加外卖包装）、`priceImpact`（价格→预计销量/日毛利）、`forecast.expectedGross`（按点单权重分摊的预计毛利）。
- 员工制作：`cupWorkload = 1.1 + 茶1.5 + 奶1.0 + 奶盖2.0 + 水果2.6 + 小料*1.0 + 糖浆0.7 + 大杯0.5`；`makeSeconds = max(BALANCE.staff.makeMinSeconds, cupWorkload * BALANCE.staff.makeWorkloadSeconds / (0.55 + makerSkill*.09) / 封口机速度 / 环境Music / 疲劳系数)`（体力<40 ×1.15，<20 ×1.3）；默认系数 0.6、下限 1.2 秒，3 级制茶师约 3–6 秒一杯。
- 员工体力：每杯按 `1.1 + cupWorkload*.12` 扣，上班每秒 −.055，待命每秒 +.6，休息每秒 +5；体力 ≤8 自动休息，回到 45 回岗。出错率 `clamp(.2 - accuracy*.035 - 封口机*.05 - 店长errorCut + 疲劳(体力<40 +.015 / <20 +.03), .01, .20)`。
- 外卖：平台抽成 15/18%，平台骑手 3 元/单，自聘骑手日薪；超时评分 −0.2/单，错误 −0.3；平台评分 1–5，影响次日订单；店长在岗时每次成功配送向 5 分恢复更多。
- 打烊：`wasteOptions(state).recycle.cost = round((8 + ceil(servings*.4)) * (1 - 店长wasteDiscount))`；`payWages` 实付 = 原工资 × (1 - 店长wageDiscount)。

### 评级公式（`gradeScore(state)`，系数在 `BALANCE.grade`）

全部用 `totals` 累计值，适配任意天数（无尽模式）：

| 项 | 公式 | 满分 |
|---|---|---|
| `stars` | `starsForRep(rep) × starWeight(3)` | 15 |
| `rep` | `clamp(rep/100,0,1) × repWeight(3)` | 3 |
| `margin` | `clamp(累计净利率 / marginTarget(.6), -1, 1) × marginWeight(8)`，净利率 = `totals.profit / totals.revenue` | 8 |
| `loss` | `clamp(1 - 流失率 / lossTarget(.15), -1, 1) × lossWeight(10)`，流失率 = `totals.losses / (served + losses)` | 10 |
| `scale` | `clamp(日均净利 / 日目标, -1, 1) × dailyProfitWeight(53)`，日均净利 = `totals.profit / max(1, totals.days)`；**日目标 = `dailyProfitTarget(1300) × gradeDayScale(state)`** | 53 |
| `platform` | 已开通平台平均评分：`clamp((rating-3) × platformWeight(3), ±6)`；没开平台不加不减 | 6 |
| `netWorth` | `clamp((cash - 应急借款 - 银行贷款) / netWorthTarget(3000), -1, 1) × netWorthWeight(8)` | 8 |
| `debt` | 有未还债务时 `-debtPenalty(15)` | 0 |

**`gradeDayScale(state)`**（系数 `BALANCE.grade.dayScaleFrom/dayScaleExp`）：
`(walkinBase + walkinPerDay × day) / (walkinBase + walkinPerDay × dayScaleFrom)`，取 `dayScaleExp(0.75)` 次幂，下限 1。
只算客流基数随天数的增长（不含口碑/天气/活动），目的是让评级**不随天数漂移**：取消 15 天上限后，营收会随客流线性增长，若日目标固定，第 30 天躺平也能自动升 S；若 1:1 跟着客流放大，每单毛利被工资与废料摊薄，30 天后谁都拿不到 S。`dayScaleExp < 1` 是两者之间。

- 字母：`score ≥ sMin(83)` → S，`≥ aMin(75)` → A，`≥ bMin(52)` → B，否则 C。
- **硬性封顶**：累计净利 ≤ 0（亏钱）或有未还债务时，最高只能拿 A（`capped=true`）。
- 5 星不再是 S 的充分条件：星级 + 口碑最多 18 分，S 主要看「规模」（日均净利）与健康的净利率/流失率 —— 零投资的店规模上不去。
- 净资产只看「有没有周转余地」，不奖励囤钱不投资。

## 4. UI 契约（供 UI 模块使用）

- `MT.UI.Shell.render(state, screen)`：HUD/流程条/标题。
- `MT.UI.Setup.init(root)`（可选）、`MT.UI.Setup.render(state, root)`：准备页，root 为 `#setup-root`。
- `MT.UI.Service.init(root)`（可选）、`MT.UI.Service.render(state, root)`：营业页，root 为 `#service-root`。
- `MT.UI.Closing.init(root)`（可选）、`MT.UI.Closing.render(state, root)`：打烊页，root 为 `#closing-root`。
- `MT.UI.Closing.renderSettle(state, root)`：日结/结局页，root 为 `#settle-root`。
- App 每 250ms 调用当前阶段的 render；因此 render 必须幂等。请把“当前标签页/选中的订单/手工杯草稿”放在模块闭包里，不要每次 render 清空。
- 事件用 root 上的事件委托绑定一次（`init` 或首次 render 的 `root._bound` 标记），不要给每次 render 生成的按钮重复绑监听器。
- 营业页新增动作：`data-act="staff-station"`（换岗）、`data-act="pin-order"`（加急/取消）、`data-act="cancel-order"`（缺料退单，二次确认）；分别调用 `toggleStaffStation`、`setOrderPriority`、`cancelOrder`。
- 准备页新增「店铺」标签：`data-act="relocate"`（搬迁）、`data-act="open-branch"`（开分店，带 `data-location` / `data-manager`）；分别调用 `relocateShop`、`openBranch`。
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
