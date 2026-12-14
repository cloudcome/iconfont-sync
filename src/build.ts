import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { stringCamelCase } from '@cloudcome/utils-core/string';
import type { OptionsStrict } from './config';
import { VERSION } from './const';
import type { IconfontJSON } from './diff';

/**
 * 生成类型文件所需的配置项
 */
export type BuildOptions = Pick<OptionsStrict, 'dest' | 'typesFileName' | 'typesExportName'>;

/**
 * 根据 iconfont.json 生成 TypeScript 类型文件
 *
 * 读取 dest 目录下的 iconfont.json，提取所有图标的 font_class 和 name，
 * 生成 `as const` 对象（每个 key 带 JSDoc 图标名称）及派生联合类型。
 * 对象 key 为 font_class 的小驼峰形式，value 保持原始 font_class。
 *
 * @param options - 需包含 dest、typesFileName、typesExportName
 */
export async function buildTypes(options: BuildOptions) {
  const { dest, typesFileName, typesExportName } = options;

  const jsonPath = resolve(dest, 'iconfont.json');

  if (!existsSync(jsonPath)) {
    throw new Error('iconfont.json not found');
  }

  const jsonContent = await readFile(jsonPath, 'utf-8');
  const iconfontData: IconfontJSON = JSON.parse(jsonContent);

  const glyphs = iconfontData.glyphs;
  let iconObjectContent: string;

  if (glyphs.length > 0) {
    const entries = glyphs
      .map(
        (g) =>
          `  /** ${formatDocComment(g.name)} */\n  ${formatIconKey(g.font_class)}: ${formatStringLiteral(g.font_class)},`,
      )
      .join('\n');
    iconObjectContent = [
      'export const Icons = {',
      entries,
      '} as const;',
      '',
      `export type ${typesExportName} = (typeof Icons)[keyof typeof Icons];`,
    ].join('\n');
  } else {
    iconObjectContent = ['export const Icons = {} as const;', '', `export type ${typesExportName} = never;`].join('\n');
  }

  const typeContent = [
    '/**',
    ` * 此文件由 iconfont-sync@${VERSION} 自动生成，请勿手动修改`,
    ' */',
    iconObjectContent,
    '',
  ].join('\n');

  const typesPath = resolve(dest, typesFileName);
  await writeFile(typesPath, typeContent, 'utf-8');
}

/**
 * 将 font_class 转换为对象 key
 *
 * 含短横线、下划线或空格的 font_class 会整体转为小驼峰；
 * 转换结果不是合法标识符时（如以数字开头）用引号包裹，保证生成的代码可解析。
 *
 * @param fontClass - 图标 font_class
 * @returns 可直接写入对象字面量的 key
 */
function formatIconKey(fontClass: string): string {
  const key = stringCamelCase(fontClass);
  return /^[A-Za-z_$][\w$]*$/.test(key) ? key : formatStringLiteral(key);
}

/**
 * 将图标名称转为单行 JSDoc 文本
 *
 * 注释没有转义语义，名称里的 `*\/` 会直接结束注释，必须拆开；
 * 换行同理，会把后面的代码变成注释内容。
 *
 * @param name - 图标名称
 * @returns 可安全放入 `/** ... *\/` 的文本
 */
function formatDocComment(name: string): string {
  return name.replace(/[\r\n]+/g, ' ').replace(/\*\//g, '*\\/');
}

/**
 * 将字符串转为单引号字面量
 *
 * 只处理字面量里会破坏语法的字符，避免手写引号拼出无法解析的代码。
 *
 * @param value - 原始字符串
 * @returns 可直接写入代码的单引号字面量
 */
function formatStringLiteral(value: string): string {
  const escaped = value
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');

  return `'${escaped}'`;
}
