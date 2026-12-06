# 半糖日常 2.0 · 数据规格（data.js）

目标文件：`game/js/data.js`。UMD：浏览器挂 `window.MT.Data`，Node 用 `module.exports = {...}`。

## 导出结构

```js
{
  INGREDIENTS,          // 41
  DRINKS,               // 105
  RESEARCH,             // 27 nodes
  EQUIPMENT,            // 7 lines x 3 levels
  STAFF_ROLES,          // 5
  CAMPAIGNS,            // 5 templates
  WEATHERS,             // >= 5
  EVENTS,               // >= 8
  BALANCE,              // economy/timing/demand constants
  INITIAL,              // starting unlocks, cash, menu, equipment
  LABELS,               // sugar/ice/size labels, research node names
  tagName(id),          // 或 TAGS
}
```

## INGREDIENTS（41）

字段：`id, name, category, cost, prepMin, yield, shelfMin, unlock, pantry, glyph, color, tags[]`。
- `category`: `tea | milk | foam | syrup | topping | fruit`
- `prepMin=0` 且 `pantry=true` 表示常备免备料；否则需要备料工位任务。
- `shelfMin` 是游戏分钟；`yield` 是每批份数；`cost` 是每份成本（备料时按 `cost*yield` 扣费）。
- 未解锁的原料不能用；`unlock` 指向 RESEARCH 节点 id。

| id | 名称 | category | cost | prepMin | yield | shelfMin | unlock | pantry |
|---|---|---|---|---|---|---|---|---|
| jasmine | 茉莉雪芽 | tea | 1.2 | 20 | 6 | 240 | starter | false |
| four | 四季春 | tea | 1.1 | 18 | 6 | 240 | starter | false |
| dahongpao | 大红袍 | tea | 1.5 | 25 | 6 | 240 | starter | false |
| duck | 鸭屎香 | tea | 1.6 | 22 | 6 | 240 | tea_adv | false |
| ceylon | 锡兰红茶 | tea | 1.2 | 20 | 6 | 240 | tea_adv | false |
| tieguanyin | 铁观音 | tea | 1.5 | 20 | 6 | 240 | tea_special | false |
| matcha | 宇治抹茶 | tea | 2.0 | 12 | 5 | 120 | tea_special | false |
| fresh | 鲜奶 | milk | 1.2 | 0 | 1 | 0 | starter | true |
| thick | 厚乳 | milk | 2.0 | 0 | 1 | 0 | milk_dairy | true |
| coconut | 生椰乳 | milk | 1.8 | 0 | 1 | 0 | milk_dairy | true |
| oat | 燕麦奶 | milk | 2.2 | 0 | 1 | 0 | milk_plant | true |
| cheese | 芝士奶盖 | foam | 1.8 | 8 | 5 | 180 | starter | false |
| milkfoam | 奶霜 | foam | 1.4 | 6 | 6 | 120 | foam_tech | false |
| cream | 奶油雪顶 | foam | 2.2 | 8 | 4 | 120 | foam_tech | false |
| brownsugar | 黑糖 | syrup | 0.6 | 0 | 1 | 0 | syrup_flavor | true |
| osmanthus | 桂花 | syrup | 0.8 | 0 | 1 | 0 | syrup_flavor | true |
| caramel | 焦糖 | syrup | 0.7 | 0 | 1 | 0 | syrup_flavor | true |
| peach | 白桃 | syrup | 0.8 | 0 | 1 | 0 | syrup_flavor | true |
| vanilla | 香草 | syrup | 0.7 | 0 | 1 | 0 | syrup_flavor | true |
| cocoa | 可可 | syrup | 0.9 | 0 | 1 | 0 | syrup_flavor | true |
| fermented | 酒酿 | syrup | 0.9 | 0 | 1 | 0 | syrup_flavor | true |
| blackpearl | 黑糖珍珠 | topping | 1.2 | 25 | 6 | 240 | starter | false |
| boba | 波霸 | topping | 1.3 | 30 | 6 | 240 | topping_craft | false |
| coconutjelly | 椰果 | topping | 0.7 | 0 | 1 | 0 | topping_classic | true |
| grassjelly | 仙草 | topping | 0.7 | 0 | 1 | 0 | topping_classic | true |
| taro | 芋泥 | topping | 1.8 | 20 | 5 | 180 | topping_craft | false |
| mochi | 麻薯 | topping | 1.6 | 15 | 5 | 180 | topping_craft | false |
| pudding | 布丁 | topping | 0.9 | 0 | 1 | 0 | topping_classic | true |
| redbean | 红豆 | topping | 0.8 | 0 | 1 | 0 | topping_classic | true |
| barley | 青稞 | topping | 1.2 | 20 | 5 | 180 | topping_craft | false |
| agar | 寒天 | topping | 0.8 | 0 | 1 | 0 | topping_classic | true |
| popping | 爆爆珠 | topping | 1.0 | 0 | 1 | 0 | topping_craft | true |
| icecream | 冰淇淋 | topping | 1.2 | 0 | 1 | 0 | topping_classic | true |
| grape | 葡萄 | fruit | 1.5 | 8 | 5 | 480 | starter | false |
| strawberry | 草莓 | fruit | 1.5 | 8 | 5 | 480 | starter | false |
| mango | 芒果 | fruit | 1.4 | 10 | 5 | 480 | fruit_tropical | false |
| orange | 橙子 | fruit | 1.0 | 8 | 5 | 480 | fruit_tropical | false |
| grapefruit | 西柚 | fruit | 1.2 | 10 | 5 | 480 | fruit_tropical | false |
| lemon | 柠檬 | fruit | 0.8 | 6 | 6 | 480 | fruit_tropical | false |
| greengrape | 青提 | fruit | 1.6 | 8 | 5 | 480 | fruit_premium | false |
| peachfruit | 桃子 | fruit | 1.3 | 8 | 5 | 480 | fruit_premium | false |

常备成本（不进 INGREDIENTS）：`CUP_COST=0.6`、`PACKAGING_COST=0.8`。

## DRINKS（105）

字段：`id, name, brand, price, recipe:{tea,milk,foam,fruit,toppings[],syrup}, unlock, tags[], palette:{base,liquid,accent}`。
- `milk/foam/fruit/syrup` 可为 null；`toppings` 0–2 个 id。
- `unlock`：`starter` 或研发节点 id。
- `price` 是默认售价，后续由玩家改价。
- `palette` 供 art.js 生成杯子；三个十六进制颜色。

| id | 名称 | 品牌 | 配方（茶/奶/奶盖/水果/小料/糖浆） | price | unlock |
|---|---|---|---|---|---|
| grape | 多肉葡萄 | 喜茶 | four / null / cheese / grape / [] / null | 22 | starter |
| strawberry | 霸气芝士草莓 | 奈雪 | jasmine / null / cheese / strawberry / [] / null | 24 | starter |
| boba | 波霸奶茶 | 1点点 | dahongpao / fresh / null / null / [blackpearl] / null | 19 | starter |
| boya | 伯牙绝弦 | 霸王茶姬 | jasmine / fresh / null / null / [] / null | 18 | starter |
| mango | 芝芝芒芒 | 喜茶 | four / null / cheese / mango / [] / null | 24 | pack_heytea1 |
| greengrape | 多肉青提 | 喜茶 | jasmine / null / cheese / greengrape / [] / null | 26 | pack_heytea1 |
| grapefruit | 满杯红柚 | 喜茶 | duck / null / null / grapefruit / [] / null | 22 | pack_heytea1 |
| brownsugar_boba | 烤黑糖波波牛乳 | 喜茶 | dahongpao / thick / null / null / [boba] / brownsugar | 24 | pack_heytea2 |
| taro_boba | 芋泥波波牛乳 | 喜茶 | ceylon / fresh / null / null / [taro,boba] / brownsugar | 26 | pack_heytea2 |
| orange | 霸气橙子 | 奈雪 | four / null / null / orange / [] / null | 22 | pack_nayuki1 |
| grape_cheese | 霸气葡萄 | 奈雪 | duck / null / cheese / grape / [] / null | 25 | pack_nayuki1 |
| duck_treasure | 鸭屎香宝藏茶 | 奈雪 | duck / null / milkfoam / null / [blackpearl] / null | 23 | pack_nayuki1 |
| osmanthus_milk | 桂花乌龙奶茶 | 奈雪 | duck / fresh / null / null / [] / osmanthus | 22 | pack_nayuki2 |
| cocoa_treasure | 可可宝藏茶 | 奈雪 | ceylon / fresh / null / null / [pudding,redbean] / cocoa | 26 | pack_nayuki2 |
| four_marquise | 四季春玛奇朵 | 1点点 | four / null / milkfoam / null / [] / null | 18 | pack_yidiandian |
| icecream_blacktea | 冰淇淋红茶 | 1点点 | ceylon / fresh / null / null / [icecream] / null | 20 | pack_yidiandian |
| ovaltine | 阿华田 | 1点点 | ceylon / fresh / null / null / [pudding] / cocoa | 22 | pack_yidiandian |
| caramel_milk | 焦糖奶茶 | 1点点 | ceylon / fresh / null / null / [blackpearl] / caramel | 20 | pack_yidiandian |
| lemon_tea | 柠檬蜜茶 | 1点点 | four / null / null / lemon / [] / peach | 17 | pack_yidiandian |
| osmanthus_oolong | 桂馥兰香 | 霸王茶姬 | duck / fresh / null / null / [] / osmanthus | 21 | pack_chagee |
| peach_oolong | 花田乌龙 | 霸王茶姬 | duck / fresh / null / peachfruit / [] / null | 22 | pack_chagee |
| white_fog | 白雾红尘 | 霸王茶姬 | dahongpao / fresh / null / null / [] / null | 19 | pack_chagee |
| green_guanyin | 青沫观音 | 霸王茶姬 | tieguanyin / fresh / null / null / [] / null | 22 | pack_chagee |
| magnolia | 万里木兰 | 霸王茶姬 | ceylon / fresh / null / null / [] / vanilla | 21 | pack_chagee |
| matcha_snow | 抹茶雪顶 | 本店特调 | matcha / null / cream / null / [redbean] / null | 26 | pack_original |
| coconut_taro | 生椰芋泥 | 本店特调 | jasmine / coconut / null / null / [taro] / null | 24 | pack_original |
| oat_oolong | 燕麦乌龙 | 本店特调 | duck / oat / null / null / [] / null | 22 | pack_original |
| jelly_milk | 椰果仙草奶茶 | 本店特调 | ceylon / fresh / null / null / [coconutjelly,grassjelly] / null | 20 | pack_original |
| mochi_redbean | 麻薯红豆奶茶 | 本店特调 | ceylon / fresh / null / null / [mochi,redbean] / null | 23 | pack_original |
| fermented_osmanthus | 酒酿桂花奶茶 | 本店特调 | duck / fresh / null / null / [] / fermented+osmanthus | 24 | pack_original |

> 最后一行糖浆是双糖浆（酒酿+桂花）：实现时 `syrup` 可为字符串数组；其余为单个 id/null。请在类型定义里支持 `string|string[]|null`。

## RESEARCH（20）

字段：`id, branch:'ingredient'|'menu'|'business', name, cost, prereq[], unlocks:{ingredients[],drinks[],flags[]}`。

| id | branch | 名称 | 费用 | 前置 | 解锁 |
|---|---|---|---|---|---|
| tea_adv | ingredient | 进阶茶底 | 400 | [] | duck, ceylon |
| tea_special | ingredient | 特种茶底 | 900 | [tea_adv] | tieguanyin, matcha |
| milk_dairy | ingredient | 厚乳与生椰 | 500 | [] | thick, coconut |
| milk_plant | ingredient | 燕麦奶 | 650 | [milk_dairy] | oat |
| foam_tech | ingredient | 奶盖工艺 | 600 | [milk_dairy] | milkfoam, cream |
| topping_classic | ingredient | 经典小料 | 400 | [] | coconutjelly, grassjelly, pudding, redbean, agar, icecream |
| topping_craft | ingredient | 手作小料 | 800 | [topping_classic] | boba, taro, mochi, barley, popping |
| fruit_tropical | ingredient | 热带水果 | 450 | [] | mango, orange, grapefruit, lemon |
| fruit_premium | ingredient | 时令水果 | 600 | [fruit_tropical] | greengrape, peachfruit |
| syrup_flavor | ingredient | 风味糖浆 | 500 | [] | brownsugar, osmanthus, caramel, peach, vanilla, cocoa, fermented |
| pack_heytea1 | menu | 喜茶经典 | 600 | [tea_adv,fruit_tropical] | mango, greengrape, grapefruit |
| pack_heytea2 | menu | 喜茶进阶 | 900 | [milk_dairy,topping_craft,syrup_flavor] | brownsugar_boba, taro_boba |
| pack_nayuki1 | menu | 奈雪经典 | 650 | [tea_adv,foam_tech,fruit_tropical] | orange, grape_cheese, duck_treasure |
| pack_nayuki2 | menu | 奈雪进阶 | 800 | [syrup_flavor,topping_classic] | osmanthus_milk, cocoa_treasure |
| pack_yidiandian | menu | 1点点经典 | 750 | [milk_plant,foam_tech,topping_classic,syrup_flavor] | four_marquise, icecream_blacktea, ovaltine, caramel_milk, lemon_tea |
| pack_chagee | menu | 霸王茶姬进阶 | 850 | [tea_special,syrup_flavor] | osmanthus_oolong, peach_oolong, white_fog, green_guanyin, magnolia |
| pack_original | menu | 本店特调 | 1200 | [tea_special,milk_plant,foam_tech,topping_craft,fruit_premium,syrup_flavor] | matcha_snow, coconut_taro, oat_oolong, jelly_milk, mochi_redbean, fermented_osmanthus |
| pack_starbucks | menu | 星巴克菜单 | 1600 | [milk_plant,foam_tech,syrup_flavor] | 星巴克 12 款 |
| pack_coco | menu | CoCo都可菜单 | 1000 | [tea_adv,topping_classic,fruit_tropical] | CoCo都可 12 款 |
| pack_hushang | menu | 沪上阿姨菜单 | 1300 | [milk_dairy,fruit_premium,topping_craft] | 沪上阿姨 12 款 |
| pack_mixue | menu | 蜜雪冰城菜单 | 900 | [fruit_tropical,milk_plant] | 蜜雪冰城 12 款 |
| pack_chabaidao | menu | 茶百道菜单 | 1400 | [foam_tech,fruit_premium,topping_classic] | 茶百道 12 款 |
| permit_staff | business | 招聘许可 | 500 | [] | flags: staffHiring |
| staff_cap1 | business | 扩招许可 | 700 | [permit_staff] | flags: staffCap1；员工上限 +2 |
| staff_cap2 | business | 员工宿舍 | 1100 | [staff_cap1] | flags: staffCap2；员工上限 +2 |
| platform_blue | business | 小蓝外卖 | 900 | [] | flags: platformBlue |
| platform_yellow | business | 小黄外卖 | 1400 | [platform_blue] | flags: platformYellow |

## EQUIPMENT

```js
EQUIPMENT = [
 { id:'brew', name:'萃茶机', levels:[{cost:800,effects:{teaSlots:1,brewSpeed:.10,teaQuality:3}}, {cost:1800,effects:{teaSlots:1,brewSpeed:.10,teaQuality:3}}, {cost:3500,effects:{teaSlots:1,brewSpeed:.10,teaQuality:4}}] },
 { id:'pearl', name:'珍珠锅', levels:[...] },
 { id:'foam', name:'奶盖机', levels:[...] },
 { id:'sealer', name:'封口机', levels:[...] },
 { id:'fridge', name:'冷柜', levels:[...] },
 { id:'station', name:'制作工位', levels:[...] },
 { id:'bag', name:'外卖保温箱', levels:[...] }
]
```
- 具体数值按计划 3.4：brew/pearl/foam/sealer/fridge/station/bag；每级成本与效果在 data.js 写清楚。
- 设备等级 0=未购，最高 3；`station` 从 0 购到 1/2/3 表示额外工位（基础工位=1）。

## STAFF_ROLES / CAMPAIGNS / WEATHERS / EVENTS

- `STAFF_ROLES`: 5 个角色，含 `id,name,station,baseWage,statKeys,glyph,color`。工资范围：prep 100–180、maker 120–220、packer 90–150、rider 100–180、manager 250–400。
- `CAMPAIGNS`: 5 个模板，字段 `id,name,desc,channel,orderBoost,avgPriceMult,platformFee,quota,days,cost,fixedTraffic`；对应 2.5。
- `WEATHERS`: >=5（晴/多云/小雨/热浪/降温），含 `demandMult, tagBias[]`。
- `EVENTS`: >=8（发薪日/校园庆典/探店博主/隔壁新店/原料促销/平台团购/周末市集/气温骤变），含 `demandAdd,budgetMult,type`。
- `BALANCE`: 起始 `cash:3000, rent:150, gameMinutesPerSecond:2, prepStart:480, openMinute:600, closeMinute:1200, prepLatePenalty:0.03 per 10min max .30, serviceSeconds:300, maxDebtLoans:4, loanAmount:500, loanInterest:.05`；需求/评价/员工/外卖公式系数；`bank` 为三档贷款、授信与逾期参数；`staff.xp` 为岗位经验与升级门槛；`staff.tempWageMult` 控制兼职日薪，`staff.autoPrepBelow=3` 控制备料自动补料阈值。
- `LABELS`: SUGAR（0/3/5/7/10）、ICE（none/less/normal/more）、SIZE、各 category 中文名。

## 测试要求（`game/tests/data.test.js`）

- 41 原料、105 饮品、27 研发、7 设备线（每线 3 级）、5 员工角色、>=5 活动、>=5 天气、>=8 事件。
- 所有饮品 `recipe` 里的原料/糖浆存在；toppings 长度为 0–2；研发解锁的 drink/ingredient 存在；研发 DAG 无环。
- 初始 4 款饮品、其配方所需原料全部在 `INITIAL.ingredients` 中；`INITIAL.menu` 是这 4 款。
- 每个未解锁原料/饮品都有可达研发节点；所有成本 > 0；设备成本递增。
- 双糖浆（酒酿桂花）数据可表达。
