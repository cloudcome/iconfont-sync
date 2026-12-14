import { existsSync, readFileSync } from 'node:fs';
import { arrayDiff } from '@cloudcome/utils-core/array';
import { SyncError, toErrorMessage } from './errors';

/**
 * iconfont.json 中的单个图标信息
 *
 * @property icon_id - 图标 ID
 * @property name - 图标名称
 * @property font_class - 图标 CSS 类名，作为图标唯一标识
 * @property unicode - Unicode 码位（十六进制）
 * @property unicode_decimal - Unicode 码位（十进制）
 */
export interface IconfontGlyph {
  icon_id: string;
  name: string;
  font_class: string;
  unicode: string;
  unicode_decimal: number;
}

/**
 * iconfont 项目 JSON 的数据结构
 *
 * @property id - iconfont 项目 ID
 * @property name - 项目名称
 * @property font_family - CSS 字体名称
 * @property css_prefix_text - CSS 类名前缀
 * @property description - 项目描述
 * @property glyphs - 图标列表
 */
export interface IconfontJSON {
  id: string;
  name: string;
  font_family: string;
  css_prefix_text: string;
  description: string;
  glyphs: IconfontGlyph[];
}

/**
 * 图标变更类型
 *
 * @property added - 新增
 * @property removed - 删除
 * @property updated - 更新
 */
export type IconChangeType = 'added' | 'removed' | 'updated';

/**
 * 单个图标的变更记录
 *
 * @property type - 变更类型
 * @property fontClass - 图标 font_class，即图标唯一标识
 * @property before - 变更前的图标信息，新增时为空
 * @property after - 变更后的图标信息，删除时为空
 * @property details - 发生变化字段的描述，如 `名称：设置 → 系统设置`
 */
export interface IconChange {
  type: IconChangeType;
  fontClass: string;
  before?: IconfontGlyph;
  after?: IconfontGlyph;
  details: string[];
}

/**
 * 图标差异计算结果
 *
 * @property isFirstSync - 是否首次同步，即没有历史 iconfont.json 可供对比
 * @property total - 同步后的图标总数
 * @property unchanged - 未发生变化的图标数量
 * @property added - 新增的图标
 * @property removed - 删除的图标
 * @property updated - 更新的图标
 */
export interface IconDiff {
  isFirstSync: boolean;
  total: number;
  unchanged: number;
  added: IconChange[];
  removed: IconChange[];
  updated: IconChange[];
}

/**
 * 读取 iconfont.json 中的图标列表
 *
 * 区分三种状态，避免把“文件损坏”当成“首次同步”而静默丢掉变更摘要。
 *
 * @param jsonPath - iconfont.json 文件路径
 * @returns 图标列表；文件不存在时返回 undefined
 * @throws {SyncError} 文件存在但 JSON 非法或缺少 glyphs 数组时抛出
 */
export function readIconfontGlyphs(jsonPath: string): IconfontGlyph[] | undefined {
  if (!existsSync(jsonPath)) {
    return undefined;
  }

  let data: unknown;
  try {
    data = JSON.parse(readFileSync(jsonPath, 'utf-8'));
  } catch (error) {
    throw new SyncError(
      `图标清单不是合法 JSON：${jsonPath}`,
      'invalid-input',
      `${toErrorMessage(error)}；删除该文件即可重新建立比对基线`,
    );
  }

  const glyphs = (data as { glyphs?: unknown } | null)?.glyphs;

  if (!Array.isArray(glyphs)) {
    throw new SyncError(
      `图标清单结构异常：${jsonPath} 缺少 glyphs 数组`,
      'invalid-input',
      '删除该文件即可重新建立比对基线',
    );
  }

  return glyphs as IconfontGlyph[];
}

/**
 * 对比前后两次 iconfont.json 的图标差异
 *
 * 以 font_class 作为图标唯一标识，借助 `arrayDiff` 找出新增与删除的图标，
 * 再对相同的图标比较 name 与 unicode，仅字段变化时记为更新；
 * 仅 icon_id 变化不视为更新，避免图标重新上传产生的噪声。
 *
 * @param previousGlyphs - 变更前的图标列表，首次同步时传入 undefined
 * @param currentGlyphs - 变更后的图标列表
 * @returns 差异结果
 */
export function diffIcons(previousGlyphs: IconfontGlyph[] | undefined, currentGlyphs: IconfontGlyph[]): IconDiff {
  const diff: IconDiff = {
    isFirstSync: previousGlyphs === undefined,
    total: currentGlyphs.length,
    unchanged: 0,
    added: [],
    removed: [],
    updated: [],
  };

  if (previousGlyphs === undefined) {
    return diff;
  }

  const diffs = arrayDiff(previousGlyphs, currentGlyphs, {
    getItemKey: (glyph) => glyph.font_class,
  });

  for (const { refValues } of diffs.deletes) {
    for (const previous of refValues) {
      diff.removed.push({ type: 'removed', fontClass: previous.font_class, before: previous, details: [] });
    }
  }

  for (const { curValues } of diffs.adds) {
    for (const current of curValues) {
      diff.added.push({ type: 'added', fontClass: current.font_class, after: current, details: [] });
    }
  }

  for (const { refValues, curValues } of diffs.equals) {
    refValues.forEach((previous, index) => {
      const current = curValues[index];
      const details: string[] = [];

      if (previous.name !== current.name) {
        details.push(`名称：${previous.name} → ${current.name}`);
      }
      if (previous.unicode !== current.unicode) {
        details.push(`编码：${previous.unicode} → ${current.unicode}`);
      }

      if (details.length > 0) {
        diff.updated.push({
          type: 'updated',
          fontClass: current.font_class,
          before: previous,
          after: current,
          details,
        });
      } else {
        diff.unchanged += 1;
      }
    });
  }

  return diff;
}

/**
 * 将图标差异结果格式化为结构化的多行文本
 *
 * @param diff - 差异结果
 * @returns 可直接输出的多行文本
 */
export function formatIconDiff(diff: IconDiff): string {
  if (diff.isFirstSync) {
    return `首次同步，共 ${diff.total} 个图标`;
  }

  if (diff.added.length + diff.removed.length + diff.updated.length === 0) {
    return `图标无变化，共 ${diff.total} 个图标`;
  }

  const lines = [
    `图标变更：新增 ${diff.added.length} / 删除 ${diff.removed.length} / 更新 ${diff.updated.length} / 未变 ${diff.unchanged}`,
  ];

  if (diff.added.length > 0) {
    lines.push('', `新增（${diff.added.length}）`);
    for (const change of diff.added) {
      lines.push(`  + ${formatIconLabel(change.fontClass, change.after?.name)}`);
    }
  }

  if (diff.removed.length > 0) {
    lines.push('', `删除（${diff.removed.length}）`);
    for (const change of diff.removed) {
      lines.push(`  - ${formatIconLabel(change.fontClass, change.before?.name)}`);
    }
  }

  if (diff.updated.length > 0) {
    lines.push('', `更新（${diff.updated.length}）`);
    for (const change of diff.updated) {
      lines.push(`  ~ ${formatIconLabel(change.fontClass, change.after?.name)}`);
      for (const detail of change.details) {
        lines.push(`    · ${detail}`);
      }
    }
  }

  return lines.join('\n');
}

/**
 * 拼接图标展示文本
 *
 * @param fontClass - 图标 font_class
 * @param name - 图标名称，为空时仅展示 font_class
 * @returns 形如 `home（首页）` 的文本
 */
function formatIconLabel(fontClass: string, name?: string): string {
  return name ? `${fontClass}（${name}）` : fontClass;
}
