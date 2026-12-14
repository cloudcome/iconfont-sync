# Spec Delta

## Purpose

定义项目配置文件的位置查找范围、字段集合与取值校验规则，使配置错误在读取阶段就被指出，而不是延迟到生成产物或下游构建时才暴露。

## ADDED Requirements

### Requirement: 配置文件只在当前工作目录查找

系统 SHALL 只读取当前工作目录下的 `.iconfont-sync.json`，MUST NOT 向父目录搜索；未找到时 MUST 说明本工具不会向父目录查找。

#### Scenario: 当前目录没有配置

- **WHEN** 当前工作目录下不存在 `.iconfont-sync.json`
- **THEN** 系统提示未找到配置文件，并说明不会向父目录查找

#### Scenario: 父目录存在配置

- **WHEN** 当前工作目录没有配置文件而父目录有
- **THEN** 系统不读取父目录的配置，仍按未找到处理

### Requirement: 配置内容不可解析时指出文件

当配置文件不是合法 JSON 时，系统 MUST 在错误信息中包含该配置文件的路径。

#### Scenario: JSON 语法错误

- **WHEN** 配置文件存在但内容不是合法 JSON
- **THEN** 系统报错，错误信息包含配置文件路径与解析失败原因

### Requirement: 配置字段类型必须匹配

系统 SHALL 校验各字段的类型，类型不符时 MUST 报错并指明字段名与期望类型。

#### Scenario: 项目 ID 写成数字

- **WHEN** `projectId` 的值是数字而非字符串
- **THEN** 系统报错说明该字段应为字符串，并给出改正示例

#### Scenario: 输出目录写成非字符串

- **WHEN** `dest` 的值不是字符串
- **THEN** 系统报错说明该字段应为字符串，而不是延迟到路径解析时报错

### Requirement: 类型导出名必须是合法标识符

系统 MUST 校验 `typesExportName` 是合法的 TypeScript 标识符；不合法时 MUST 报错终止，MUST NOT 生成无法解析的类型文件。

#### Scenario: 类型名含空格

- **WHEN** `typesExportName` 的值包含空格或其它非标识符字符
- **THEN** 系统报错说明该字段必须是合法的 TypeScript 标识符，且不生成类型文件

### Requirement: 残留的凭据字段被忽略

配置文件中出现 `cookie` 字段时，系统 SHALL 忽略该字段并提示它已废弃、凭据的保存位置已改变。

#### Scenario: 从旧版本升级

- **WHEN** 配置文件仍包含 `cookie` 字段
- **THEN** 系统忽略该字段，提示凭据已改存到用户主目录下的凭据文件，并继续执行

### Requirement: 配置字段集合与 schema 一致

配置文件的字段集合 MUST 与 `schema.json` 声明的属性集合保持一致，避免编辑器的提示与实际行为不符。

#### Scenario: 字段集合漂移

- **WHEN** 新增或删除配置字段
- **THEN** `schema.json` 的属性集合与默认配置的字段集合同时更新，并有自动化断言覆盖两者相等
