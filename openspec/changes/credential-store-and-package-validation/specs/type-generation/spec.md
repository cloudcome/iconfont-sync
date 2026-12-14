# Spec Delta

## Purpose

定义依据 `iconfont.json` 生成类型文件的内容约定，包括键值映射方式、空图标集合的产物形态，以及生成结果必须可被 TypeScript 解析这一底线。

## ADDED Requirements

### Requirement: 类型文件由图标清单决定

系统 SHALL 依据 `iconfont.json` 的图标清单生成类型文件：对象键为 `font_class` 的小驼峰形式，值为原始 `font_class`，每个键附带图标名称的文档注释。

#### Scenario: 含短横线的图标名

- **WHEN** 图标清单中存在 `font_class` 为 `arrow-left` 的图标
- **THEN** 生成的对象包含键 `arrowLeft`，其值为 `'arrow-left'`

#### Scenario: 小驼峰结果不是合法标识符

- **WHEN** `font_class` 转换后不是合法标识符，例如以数字开头
- **THEN** 该键以引号包裹的形式写入对象字面量，保证生成结果可解析

### Requirement: 空图标集合生成可用的空类型

当图标清单为空数组时，系统 SHALL 生成空对象与对应的 `never` 联合类型，MUST NOT 因无图标而失败。

#### Scenario: 图标被全部删除

- **WHEN** 图标清单为空数组
- **THEN** 生成的类型文件包含空对象与 `never` 联合类型，且文件可被 TypeScript 解析

### Requirement: 生成结果必须可被 TypeScript 解析

系统 MUST 对写入类型文件的外部文本做安全处理，使任意图标名称与 `font_class` 都不会破坏生成文件的语法。

#### Scenario: 图标名称包含注释终结符

- **WHEN** 图标名称中包含会提前闭合块注释的字符序列
- **THEN** 生成文件仍能被 TypeScript 解析，注释不会提前闭合

#### Scenario: 图标名称包含换行

- **WHEN** 图标名称中包含换行符
- **THEN** 文档注释保持单行形式，生成文件结构不被破坏

#### Scenario: 生成结果的自检

- **WHEN** 运行类型生成相关测试
- **THEN** 对生成内容做语法解析并断言不存在解析诊断
