# Proposal

## Why

`.iconfont-sync.json` 目前同时承担两件事：项目配置，以及 iconfont 账号的 Cookie。Cookie 是凭据，却和 `projectId` 一起放在一个天然会被提交进 Git 的文件里 —— 而 `init` 还会主动生成 `"cookie": ""` 引导用户填写。这让"把凭据提交进仓库"变成默认路径，而不是需要刻意避免的失误。

下载与解压链路上同样没有任何内容校验。Cookie 失效时 iconfont 返回的登录页 HTML 会被当作 zip 写入磁盘，用户最终看到的是 `extract-zip` 的 `End of central directory record signature not found`，无法定位到真正的原因是凭据过期。

## What Changes

**凭据与配置分离**

- **BREAKING** 移除配置文件中的 `cookie` 字段；凭据改存 `~/.iconfont-sync/auth.json`（目录 0700、文件 0600，内容为 `{ cookie, updatedAt }`）
- 新增 `--login`：跳过已保存的凭据，强制重新询问并覆盖
- 凭据仅在"用该凭据成功完成过一次下载"后写入磁盘；单次运行最多询问两次
- 配置文件中残留 `cookie` 字段时警告并忽略，使本次变更可按 minor 版本升级

**下载与包校验**

- 响应首字节不是 `PK\x03\x04`、或响应体为 HTML 时，判定为会话失效，进入重新询问流程
- zip 无法解压或缺少 `iconfont.json` 时报错退出，且不覆盖任何现有文件
- 区分"图标列表为空"（合法，照常生成空类型）与"图标列表结构缺失"（异常，报错终止）

**配置校验**

- 读取配置时校验字段类型与取值合法性，错误信息包含文件路径、字段名、期望值
- 配置文件只在当前工作目录查找，不向父目录搜索

**类型生成**

- 生成类型文件时，对图标名称里的注释终结符、以及 `font_class` 里的引号做安全处理

## Capabilities

### New Capabilities

- `credential-store`：凭据的存放位置、读写权限、获取时机（何时询问、何时落盘、何时覆盖）与失效后的重试行为。
- `sync-package-validation`：下载响应与图标压缩包的三层校验，以及每层失败时的处置（可重试 / 终止）。
- `configuration`：配置文件的位置查找、字段集合与取值校验、废弃字段的处理。
- `type-generation`：依据 `iconfont.json` 生成类型文件的内容约定，包括空图标集合与字符安全处理。

### Modified Capabilities

- 无。项目此前没有任何 capability。

## Impact

- 新增 `src/auth.ts`
- 修改 `src/config.ts`、`src/cli.ts`、`src/download.ts`、`src/unzip.ts`、`src/diff.ts`、`src/build.ts`、`bin/index.cjs`
- 修改 `schema.json`：移除 `cookie`，`required` 收窄为 `["projectId"]`
- 修改 `README.md`：凭据位置、`--login`、空图标集合的行为
- 测试：新增凭据与校验用例，补充"生成结果可被 TypeScript 解析"的断言
- 无新增运行时依赖
