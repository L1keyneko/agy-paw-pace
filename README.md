# `agy-paw-pace`

面向 **Google Antigravity 2.0** 的零侵入式**额度配速进度条**插件，和极其猫一起轻松把握工作节奏~

<!-- 预览截图预留位（拍摄后放入 assets/screenshots/ 并取消注释）
![简洁态与详情态预览](assets/screenshots/overview.png)
![原生 Settings 面板预览](assets/screenshots/settings.png)
-->

## 可以不看的关于项目

> 明明是我订阅的额度，到了最后却没有消耗完，我绝不允许这种事情发生！

“粒粒皆辛苦”的中华民族传统美德，我也一直是光盘行动的坚定践行者，再加上开发的激情总是不规律的心血来潮，我原本坚信 api 按量付费才是最正确的选择。

但是黑五给得实在是太多了，你知道的，我一直是订阅制的拥护者，按量付费哪来的路边。

不过花不完预算的阴影又笼罩在了我的头上，而我这人搞起浪费来又天赋异禀，导致这订阅的额度总是要么精打细算要么大水漫灌，第三天开始枯坐等周末和周配额只剩 90% 而五小时足足还有 99% 不过还差一小时这周就结束了的情况屡见不鲜。

所以我制作了这个插件，它可以标记出优等生 Gemini 用户在现在应该使用到的用量位置，宛如手术般精确；也会显示你和优等生之间的差距，宛如傲娇般毒舌。

> 优等生 Gemini 用户会精准地在周限额的最后一秒用完所有配额，而他的每一分钟都在平均消耗。

此外，我和那些敲骨吸髓的资本家不同，贴心地设计了睡眠时间，优等生也不会在睡眠的时候工作，大概吧。

并且，我和那些茹毛饮血的工作狂相同，贴心地设计了加班按键，用来跳过当前的睡眠时间，在设置的睡眠时间里也会正确计算优等生用量和你自己的用量，你这个年纪怎么睡得着的。

> 我为什么要用茹毛饮血？对了，真正的工作狂是没有加班的，所以你也可以直接关掉睡眠时间。

现在唯一的问题是，这些标记并不能增加我的用量，我还是没法完美利用掉我所购买的全部 token。

更可怕的是，它也没有事实上减少我的用量。

## 功能概述

- **用量显示和桌宠**：让对话输入框上方变成跑道了！Gemini 极其猫会跑在你实际用量的位置，实时提醒你当前的用量。
  - **简洁态**：不进行任何操作时，保持在简洁状态。仅显示细进度条描边样式的用量跑道，减少视觉侵入。
  - **详情态**：`光标悬浮` 在极其猫上时展开详情态。展示当前跑道标题（周限额 / 5 小时额度）和用量百分比，以及当前状态标签。
  - **跑道切换**：`双击桌宠` 切换周限额和 5 小时限额跑道。猫猫会跑到对应的位置，同时移动配速标记。
- **配速标记**：优等生的配速标记！猫爪会标记出刚好用尽周额度的当前配速位置，只要保持在这个消耗附近，就不需要担心产生太多浪费，也不会早早没有猫猫可撸！
  - **配速换算**：Antigravity 的周限额与 5 小时限额没有固定的换算倍率，因此这里的配速使用了动态公式进行换算。
    - **普通模式**：将当前的 5 小时限额视为独立块，猫爪配速简单标记在 5 小时耗尽限额的位置。
    - **智能换算**（总之它就是很智能就对了，非开发请不用在意这里）：如果周限额重置前还能新开的 5h 窗口足够耗尽周限额时（用量瓶颈为周限额），会采用智能换算模式，猫爪配速标记位置以周限额量为准也显示在 5 小时限额跑道上。
  - 配速换算模式可以进行设置选择，智能换算会在不满足智能换算条件时回落到普通模式，也可以一直保持为普通模式标记，采用双击切换跑道来查看自己的周限额配速。
- **状态标签**：可以查看当前状态了！在用量详情态中显示在标题附近的状态标签，会根据用量、配速、时间等进行切换。
  - 可以在设置中关闭标签或仅显示关键标签。
- **睡眠时间**：可以进行睡眠了（我在讲什么）！在睡眠时间内的猫猫将直接罢工不再移动计算用量，配速的计算也会扣除睡眠时间，保证工作时配速节奏正确。
  - 睡眠时间可以进行自定义设置，也可以直接关闭；
  - 配速计算时不会包括睡眠时间。因此，在还剩 1h 进入睡眠时，即便 5 小时限额刚刚激活，也会以 1h 为基准来计算配速，提醒你在睡觉之前用到足够的配额。
- **加班**：`4 连击罢工桌宠` 可以在睡眠时间也强制工作了（是人？）！
  - 只有设置了睡眠时间才能触发加班；
  - 加班激活后会扣除本轮所有睡眠时间，重新刷新额度并计算配速；
  - 可以手动结束加班，返还剩余的睡眠时间，重新刷新额度并计算配速；
  - 下一个睡眠周期会自动恢复正常。
  - **加班时间计算**：可以在设置中切换计算方式。
    - **激活计算**：默认从当前时间开始计算到本轮睡眠结束，即在睡着后 1h 爬起来加班，那么这 1h 会被计入睡眠，后面的时间才视为加班。
    - **重算本轮**：将本轮睡眠全部视为加班时间，加班前进入的睡眠时间也重新并入清醒时间。
- **打卡**：限额重置时需要打卡才能上班，提醒你已经工作很久了！当 Antigravity 开启时经过了限额重置的时间，会触发打卡提醒，将猫猫 `拖拽` 到目标位置后才会继续进行计算。
  - 任意限额重置后，均会触发待打卡状态，可以在任意跑道上进行打卡；
  - 待打卡状态中，猫爪配速标记不会移动，猫猫会做准备来等待上班。

## 一些核心说明

- **零侵入安全架构**：未修改宿主 `resources/app.asar`，未读写宿主在线 SQLite 或 `config.json`；本地控制面仅绑定 `127.0.0.1` 并校验 `Host`、`Origin` 与随机 Token；CDP 仅使用最小必要白名单域（`Page.*` / `Runtime.*` / `Target.*`）。
- **原生 Settings 面板 & 双模式更新器**：
  - 在 Antigravity 的原生 Settings 挂载了独立 `Paw Pace` 设置区，希望其他需要设置的插件项目也能这么干；
  - 支持 Git 仓库模式（`pull --ff-only`）与 GitHub Releases 模式（强制 SHA-256 校验）更新，更新过程严格保留 `data/` 用户数据。

## 环境要求与平台支持

- **运行环境**：`Node.js >= 22.0.0`、`Google Antigravity 2.0`
- **零第三方依赖**：纯标准 Node.js 与原生浏览器脚本，无需执行 `npm install`
- **平台支持**：
  - **Windows**：完整支持（含 `.lnk` 快捷方式 `--remote-debugging-port=0` 守护与还原）
  - **Linux**：理论上支持插件运行与 `.desktop` 快捷方式守护（未实测）
  - **macOS**：理论上支持插件运行，但暂未实现快捷方式自动修补，需手动带 `--remote-debugging-port=0` 启动 Antigravity

## 快速开始

### 方式一：下载 GitHub Releases 压缩包（非开发者推荐）

1. 前往 [GitHub Releases](https://github.com/L1keyneko/agy-paw-pace/releases) 下载最新版本的 `agy-paw-pace-vX.Y.Z.zip`。
2. 解压后进入目录，执行部署与快捷方式守护：

```powershell
# 1. 部署插件到 ~/.gemini/config/plugins/agy-paw-pace/
node scripts/setup.mjs --install

# 2. 为 Antigravity 快捷方式添加 --remote-debugging-port=0（仅开放本地回环调试端口供插件注入 UI）
node scripts/setup.mjs --guard-shortcuts
```

3. 重启 Antigravity 即可在对话框上方看到跑道和极其猫猫，并在原生 Settings 或右上角下拉栏的 Plugins 中找到 `Paw Pace` 设置页。

> 记得完全退出 Antigravity 再启动，系统托盘中那个也要关掉。

### 方式二：从 Git 仓库 clone 部署

```powershell
git clone https://github.com/L1keyneko/agy-paw-pace.git
cd agy-paw-pace

# 1. 部署/同步插件到 ~/.gemini/config/plugins/agy-paw-pace/
npm run deploy

# 2. 快捷方式 --remote-debugging-port=0 守护检查与修补
node scripts/setup.mjs --guard-shortcuts --dry-run
node scripts/setup.mjs --guard-shortcuts

# 3. 离线契约自检 / 实机只读联调（检测 Language Server、额度解析、CDP 与快捷方式）
npm run doctor
npm run doctor:live
```

### 卸载与恢复

你可以在 Antigravity 原生 Settings 的 `Paw Pace` 面板中直接卸载，或使用命令行：

```powershell
# 还原快捷方式（移除 --remote-debugging-port=0）
node scripts/setup.mjs --restore-shortcuts

# 卸载插件代码（默认会保留 data/ 的用户配置与校准记录）
node scripts/setup.mjs --uninstall

# 如需连同用户数据一起清理
node scripts/setup.mjs --uninstall --purge-data
```

> 原生面板中的卸载是完全清理，不会保留用户数据。

### 本地开发与测试

```powershell
# 1. 运行全量单元测试
npm test

# 2. 生成独立单文件交互预览页（输出至系统临时目录）
npm run preview:build
```

## 目录结构

```text
agy-paw-pace/
├── plugin.json                 # Antigravity 原生插件清单
├── package.json
├── assets/logo.svg             # logo
├── sidecars/paw-pace/          # Sidecar 清单与入口 (main.mjs)
├── src/
│   ├── engine/                 # ECMAScript 配速与校准算法引擎
│   ├── quota/                  # Language Server RPC 采集与 60s 硬冷却守卫
│   ├── cdp/                    # DevToolsActivePort 发现、最小白名单 CDP 注入与打包器
│   ├── daemon/                 # 本地回环 HTTP 控制面与守护进程编排
│   ├── store/                  # 独立 data/ 数据持久化
│   └── updater/                # 快捷方式 CDP 参数守护与 GitHub 更新器
├── renderer/                   # 前端渲染部分
├── scripts/                    # 安装部署 (setup.mjs) 与运行自检 (doctor.mjs)
├── dev/                        # 本地开发调试工具 (build-preview.mjs)
└── tests/                      # 单元测试和端到端共存测试
```

## 自定义约定

### 桌宠自定义 7×4 像素精灵表约定

在 Settings 的「宠物台词 → 精灵表路径/URL」填入自定义 PNG/WebP 时，图片按 **7 行 × 4 列** 均分裁剪，从上到下 7 行依次对应：

1. `idle`（折叠落座 / 待机）
2. `running`（超支努力奔跑）
3. `slacking`（富裕摸鱼）
4. `transition`（双击 / 打卡转场奔跑）
5. `strike`（睡眠罢工）
6. `overtime`（加班奔跑）
7. `checkin_drag`（打卡拖拽）

外部精灵图加载失败时会自动回退内置像素极其猫。

## 开源协议

本项目基于 [MIT License](LICENSE) 开源。
