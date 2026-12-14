# iconfont-sync

[![code-review](https://github.com/cloudcome/iconfont-sync/actions/workflows/code-review.yml/badge.svg)](https://github.com/cloudcome/iconfont-sync/actions/workflows/code-review.yml)
[![dependency-review](https://github.com/cloudcome/iconfont-sync/actions/workflows/dependency-review.yml/badge.svg)](https://github.com/cloudcome/iconfont-sync/actions/workflows/dependency-review.yml)
[![Codacy Badge](https://app.codacy.com/project/badge/Grade/4fa1acaeb717469caddfe21a84c50bb2)](https://app.codacy.com/gh/cloudcome/iconfont-sync/dashboard?utm_source=gh&utm_medium=referral&utm_content=&utm_campaign=Badge_grade)
[![Codacy Badge](https://app.codacy.com/project/badge/Coverage/4fa1acaeb717469caddfe21a84c50bb2)](https://app.codacy.com/gh/cloudcome/iconfont-sync/dashboard?utm_source=gh&utm_medium=referral&utm_content=&utm_campaign=Badge_coverage)
[![npm version](https://badge.fury.io/js/iconfont-sync.svg)](https://npmjs.com/package/iconfont-sync)

从 [iconfont.cn](https://www.iconfont.cn) 同步图标资源到本地项目，并自动生成 TypeScript 类型定义。

## 特性

- 一键下载 iconfont 项目图标资源（字体文件、CSS、JSON 等）
- 下载前后都做校验：不是 zip、会话失效、包内缺清单都会明确报错，不会写坏本地文件
- 自动解压并扁平化目录结构
- 根据 `iconfont.json` 自动生成 TypeScript 联合类型，享受 IDE 智能提示
- 同步后输出图标变更摘要（新增、删除、更新）
- 凭据保存在用户主目录，项目配置文件里不留任何密钥

## 安装

```bash
pnpm add -D iconfont-sync
```

## 快速开始

在项目根目录运行：

```bash
npx iconfont-sync
```

首次运行会自动生成 `.iconfont-sync.json` 配置文件，按提示编辑后再次运行即可同步图标。同步时若还没有凭据，会提示粘贴一次 Cookie，验证通过后保存到用户主目录。

换了 iconfont 账号、或想重新输入 Cookie 时：

```bash
npx iconfont-sync --login
```

## 配置文件

`.iconfont-sync.json`：

```json
{
  "$schema": "node_modules/iconfont-sync/schema.json",
  "projectId": ""
}
```

| 字段              | 类型     | 必填 | 默认值                  | 说明                                   |
| ----------------- | -------- | ---- | ----------------------- | -------------------------------------- |
| `projectId`       | `string` | 否   | `""`                    | iconfont 项目 ID，留空则运行时交互输入 |
| `dest`            | `string` | 否   | `"src/assets/iconfont"` | 图标资源输出目录                       |
| `typesFileName`   | `string` | 否   | `"types.ts"`            | 生成的类型文件名                       |
| `typesExportName` | `string` | 否   | `"IconName"`            | 生成的类型导出名称                     |

配置文件只在**当前工作目录**读取，不会向父目录查找。

字段取值不合法时会直接报错并指出字段名与文件路径，例如把 `projectId` 写成数字：

```
■  配置字段 projectId 应为字符串，实际是 number（/path/to/.iconfont-sync.json）
●  数字也要写成字符串，例如 "projectId": "1234567"
```

## 凭据

Cookie 保存在用户主目录，与项目无关：

```
~/.iconfont-sync/auth.json    # 目录 0700、文件 0600
```

- 只有用新 Cookie **成功下载过一次**之后才会写入，不会持久化无效凭据
- 同一个账号下的多个项目共用这份凭据，无需重复输入
- 凭据失效时会自动再要一次 Cookie；连续两次失败则明确报错退出
- 非交互式环境（如 CI 脚本）没有凭据时直接报错，不会静默卡住

从 1.4.0 及更早版本升级时：旧配置里的 `cookie` 字段会被忽略并给出警告，请手动删除它，然后按提示重新输入一次 Cookie。

### 获取 Cookie

1. 浏览器登录 [iconfont.cn](https://www.iconfont.cn)
2. 打开开发者工具 → Application → Cookies
3. 复制完整的 Cookie 字符串，粘贴到命令行提示里

### 获取项目 ID

进入 iconfont 项目页面，URL 中 `pid=` 后面的数字即为项目 ID。

## 工作流程

```
加载配置 → 取凭据 → 下载 ZIP（校验） → 解压（校验） → 生成类型文件 → 输出图标变更摘要
```

下载内容不是 zip（例如返回登录页、401/403、错误 JSON）时会识别为会话失效并重新索取 Cookie；解压后若缺少 `iconfont.json` 或 `glyphs` 不是数组，会直接报错，**不会改动目标目录里的任何文件**。

图标变更摘要以列表形式分组输出，便于在提交前确认差异：

```
图标变更：新增 2 / 删除 1 / 更新 1 / 未变 12

新增（2）
  + home（首页）
  + user（用户）

删除（1）
  - chart（图表）

更新（1）
  ~ settings（系统设置）
    · 名称：设置 → 系统设置
```

图标以 `font_class` 作为唯一标识，仅当名称或 Unicode 编码变化时记为“更新”；首次同步（目标目录尚无 `iconfont.json`）只输出同步总数。

执行完成后，目标目录结构示例：

```
src/assets/iconfont/
├── iconfont.css
├── iconfont.json
├── iconfont.ttf
├── iconfont.woff
├── iconfont.woff2
└── types.ts        # 自动生成的类型文件
```

生成的类型文件内容：

```ts
/**
 * 此文件由 iconfont-sync@1.0.0 自动生成，请勿手动修改
 */
export const Icons = {
  /** 首页 */
  home: 'home',
  /** 用户 */
  user: 'user',
  /** 左箭头 */
  arrowLeft: 'arrow-left',
} as const;

export type IconName = (typeof Icons)[keyof typeof Icons];
```

- 对象 key 为 `font_class` 的小驼峰形式（如 `arrow-left` → `arrowLeft`），非合法标识符会加引号（如 `2-close` → `'2Close'`）
- value 仍是原始 `font_class`，可直接用于拼接 CSS 类名
- `IconName` 由 `Icons` 的 value 推导而来，与 `font_class` 保持一致
- 项目里没有图标时生成 `export const Icons = {} as const` 与 `export type IconName = never`
- 图标名称里的 `*/`、换行、单引号等特殊字符会被转义，保证产物一定能被 TypeScript 解析

在代码中使用：

```ts
import { Icons, type IconName } from '@/assets/iconfont/types'

const icon: IconName = Icons.home // IDE 自动补全
const className = `iconfont icon-${Icons.arrowLeft}` // 拼接 CSS 类名
```

## 编程接口

```ts
import { loadConfig, generateConfig, download, unzip, buildTypes } from 'iconfont-sync'

// 加载配置（只在当前工作目录查找）
const config = loadConfig()

// 下载，返回已通过 zip 校验的响应内容
const { buffer } = await download({
  url: 'https://www.iconfont.cn/api/project/download.zip?pid=123456',
  headers: { Cookie: 'xxx' },
})

// 解压（会校验 iconfont.json）
await unzip({ zipPath, outputDir: './src/assets/iconfont' })

// 生成类型
await buildTypes({
  dest: config.dest,
  typesFileName: config.typesFileName,
  typesExportName: config.typesExportName,
})
```

## 许可证

[MIT](LICENSE)
