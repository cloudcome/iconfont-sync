# Spec Delta

## Purpose

定义 iconfont 账号凭据在本机的存放位置、写入时机与失效后的处理方式，使凭据既不进入代码仓库，也不会因一次失败运行而被错误持久化。

## ADDED Requirements

### Requirement: 凭据存储在用户主目录

系统 SHALL 将 iconfont 账号凭据保存在当前用户主目录下的 `.iconfont-sync/auth.json`，文件内容 MUST 是包含 `cookie` 与 `updatedAt` 的 JSON 对象，文件权限 MUST 仅允许当前用户读写。

#### Scenario: 首次成功同步后创建凭据文件

- **WHEN** 用户提供了有效 Cookie 且下载成功，而主目录下不存在 `.iconfont-sync` 目录
- **THEN** 系统创建该目录与 `auth.json`，写入 Cookie 与写入时间，并使目录与文件仅当前用户可访问

#### Scenario: 凭据不随项目目录变化

- **WHEN** 同步在任意项目目录下执行
- **THEN** 凭据文件路径始终是当前用户主目录下的 `.iconfont-sync/auth.json`，不与项目配置文件同目录

### Requirement: 凭据仅在验证成功后写入

系统 MUST 仅在"使用该凭据成功完成一次图标包下载"之后写入凭据文件；下载失败时 MUST NOT 创建或修改凭据文件。

#### Scenario: 提供的 Cookie 无效

- **WHEN** 用户输入的 Cookie 无法通过下载校验
- **THEN** 凭据文件不被创建或修改，系统提示该 Cookie 无效

#### Scenario: 已有有效凭据时的非凭据类失败

- **WHEN** 凭据文件中已有可用 Cookie，而本次运行因网络错误或服务端错误失败
- **THEN** 凭据文件保持原样，不被清空或覆盖

### Requirement: 缺少凭据时索取

当凭据文件不存在或内容无法提供 Cookie 时，系统 SHALL 在交互界面要求用户粘贴 Cookie，并在保存后告知凭据的保存位置。

#### Scenario: 首次使用

- **WHEN** 凭据文件不存在且用户执行同步
- **THEN** 系统请求输入 iconfont 登录后的 Cookie，成功保存后显示凭据文件路径

### Requirement: 凭据失效时重新索取

当下载响应被判定为会话失效时，系统 SHALL 提示当前凭据已失效并重新索取 Cookie；单次运行最多索取两次，第二次仍失效时 MUST 报错退出。

#### Scenario: 凭据已过期

- **WHEN** 使用已保存的凭据下载时响应被判定为会话失效
- **THEN** 系统提示凭据已失效并重新索取 Cookie，取得新凭据后重试一次下载

#### Scenario: 新凭据仍然无效

- **WHEN** 重新提供的凭据再次导致会话失效
- **THEN** 系统报错退出并说明新凭据仍然无效，不再继续索取

#### Scenario: 不重试非会话失效的错误

- **WHEN** 下载因网络错误或服务端 5xx 而失败
- **THEN** 系统报错退出，不要求用户重新提供 Cookie

### Requirement: --login 强制重新索取

系统 SHALL 支持 `--login` 选项，跳过已保存的凭据并直接索取新 Cookie，取得新凭据后继续执行本次同步。

#### Scenario: 主动更换账号

- **WHEN** 用户带 `--login` 执行且凭据文件中已有凭据
- **THEN** 系统忽略已保存的凭据并索取新 Cookie，成功后覆盖凭据文件并继续同步

#### Scenario: 在输入环节取消

- **WHEN** 用户带 `--login` 执行但在输入提示中取消
- **THEN** 系统退出，且凭据文件保持原样

### Requirement: 非交互环境不等待输入

当标准输入不是终端时，系统 MUST 不发起交互输入，而是直接报错说明需要在交互环境中提供凭据。

#### Scenario: 被脚本或管道调用

- **WHEN** 需要索取凭据而标准输入不是终端
- **THEN** 系统立即报错退出，不阻塞等待标准输入
