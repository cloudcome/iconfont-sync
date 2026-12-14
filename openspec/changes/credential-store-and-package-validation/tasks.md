# Tasks

## 1. 凭据存储模块

- [ ] 1.1 新增 `src/auth.ts`，提供 `getAuthPath(homeDir = homedir())`、读取、写入、清除能力，写入时创建 `~/.iconfont-sync/` 并设置目录 0700、文件 0600，内容为 `{ cookie, updatedAt }`；验证：`test/auth.test.ts` 断言路径为 `<home>/.iconfont-sync/auth.json`、写入后可读回、文件权限为 600
- [ ] 1.2 让读取在凭据文件内容损坏或缺少 `cookie` 时按"没有凭据"处理，而不是抛错；验证：单测断言损坏内容与缺字段内容均返回空
- [ ] 1.3 主目录不可写时抛出包含凭据路径与原因的错误；验证：单测以只读目录断言错误信息含路径

## 2. 配置层：移除凭据字段并校验取值

- [ ] 2.1 从 `Options`、`defaultOptions`、`generateConfig` 移除 `cookie`，并同步 `schema.json`（删 `cookie`、`required` 改为 `["projectId"]`）；验证：`test/config.test.ts` 断言生成的配置不含 `cookie`、schema 的 `required` 只含 `projectId`
- [ ] 2.2 在 `loadConfig` 中加校验：JSON 解析失败包上文件路径、各字段类型必须是字符串、`typesExportName` 必须是合法标识符、`projectId` 严格为字符串（不做宽容转换）、`$schema` 跳过；验证：单测覆盖上述四种失败，断言错误信息同时包含字段名与文件路径
- [ ] 2.3 配置中残留 `cookie` 字段时警告并忽略，不中断执行；验证：单测断言返回的配置不含 `cookie` 且产生了警告
- [ ] 2.4 新增"`schema.json` 属性集合等于 `defaultOptions` 键集合"的断言；验证：测试通过，且临时增删一侧字段时该断言失败（手动确认一次即可）

## 3. 下载响应与压缩包校验

- [ ] 3.1 重构 `src/download.ts`：返回响应缓冲与判定所需的元信息（状态码、content-type、首字节），删除函数内部直接 `console.log` 的输出；验证：单测以本地 `http` 服务分别返回 HTML 与 zip，断言判定结果与"无 stdout 输出"
- [ ] 3.2 实现三层校验：非 zip + 内容为 HTML 或重定向到登录页判为会话失效、非 zip 其它情形报"不是图标包"、解压失败或缺 `iconfont.json` 报"图标包不完整"；验证：单测覆盖三种响应并断言错误类型区分
- [ ] 3.3 将 `readIconfontGlyphs` 改为三态（不存在 / 正常 / 损坏抛错），使损坏文件不再被当作首次同步；验证：`test/diff.test.ts` 覆盖三种状态
- [ ] 3.4 保证校验全部通过后才写入目标目录；验证：单测在目标目录预置旧文件，令校验失败后断言目录内容逐字节未变

## 4. 类型生成：字符安全与空清单

- [ ] 4.1 生成时把注释内的 `*/` 拆开、换行压平为空格，`font_class` 字面量改用 `JSON.stringify` 输出；验证：`test/build.test.ts` 新增含 `*/`、含换行、含单引号三组用例
- [ ] 4.2 空图标清单生成空对象与 `never` 联合类型；验证：单测断言产物包含空对象与 `never`
- [ ] 4.3 用 `ts.createSourceFile` 解析生成内容并断言 `parseDiagnostics` 为空；验证：新增解析断言测试通过

## 5. 主流程：凭据获取、重试与 `--login`

- [ ] 5.1 重写 `runCommand` 的同步流程为固定顺序：取凭据 → 下载并校验 → 解压 → 生成类型 → 输出变更摘要；验证：以本地 mock 服务器跑通一次完整同步，断言目标目录产物齐备
- [ ] 5.2 实现索取上限两次、只对会话失效重试、非 `TTY` 直接报错、以及"成功后才写盘"；验证：单测或脚本断言各分支的索取次数与凭据文件状态
- [ ] 5.3 在 `bin/index.cjs` 透传 `--login`，使已有凭据时仍强制索取且取消时不清空凭据；验证：`node bin/index.cjs --login` 在有凭据的情况下仍进入输入分支
- [ ] 5.4 更新 `README.md`：凭据存放位置与权限、`--login` 用法、从旧版本升级的提示、空图标清单会生成 `never` 类型；验证：按 README 描述逐步实跑一遍，行为与文字一致

## 6. 集成验证

- [ ] 6.1 `pnpm lint` 与 `pnpm test` 全部通过，覆盖率不低于改动前
- [ ] 6.2 在真实项目中删除本地凭据后完整跑一次同步，确认只索取一次 Cookie、变更摘要正常、二次运行不再询问

## Workflow follow-up

- 每完成一个任务组并通过静态门禁后，按 Conventional Commits 提交一次，代码、测试、文档分开成 commit。
- 全部任务完成后归档该 change，再按 minor 版本发布（1.4.0 → 1.5.0）。
