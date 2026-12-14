import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { diffIcons, formatIconDiff, readIconfontGlyphs } from '../src/diff';
import type { IconfontGlyph } from '../src/diff';

const TEST_DIR = resolve(import.meta.dirname, '__fixtures_diff__');

/**
 * 构造图标信息
 */
function glyph(fontClass: string, name: string, unicode = 'e001', iconId = '1'): IconfontGlyph {
  return {
    icon_id: iconId,
    name,
    font_class: fontClass,
    unicode,
    unicode_decimal: Number.parseInt(unicode, 16),
  };
}

describe('图标差异', () => {
  beforeAll(() => {
    if (!existsSync(TEST_DIR)) {
      mkdirSync(TEST_DIR, { recursive: true });
    }
  });

  afterAll(() => {
    if (existsSync(TEST_DIR)) {
      rmSync(TEST_DIR, { recursive: true, force: true });
    }
  });

  describe('diffIcons', () => {
    it('首次同步时不做逐个对比', () => {
      const diff = diffIcons(undefined, [glyph('home', '首页')]);

      expect(diff.isFirstSync).toBe(true);
      expect(diff.total).toBe(1);
      expect(diff.added).toHaveLength(0);
      expect(diff.removed).toHaveLength(0);
      expect(diff.updated).toHaveLength(0);
    });

    it('应识别新增的图标', () => {
      const diff = diffIcons([glyph('home', '首页')], [glyph('home', '首页'), glyph('user', '用户')]);

      expect(diff.isFirstSync).toBe(false);
      expect(diff.added.map((change) => change.fontClass)).toEqual(['user']);
      expect(diff.removed).toHaveLength(0);
      expect(diff.updated).toHaveLength(0);
      expect(diff.unchanged).toBe(1);
      expect(diff.total).toBe(2);
    });

    it('应识别删除的图标', () => {
      const diff = diffIcons([glyph('home', '首页'), glyph('chart', '图表')], [glyph('home', '首页')]);

      expect(diff.removed.map((change) => change.fontClass)).toEqual(['chart']);
      expect(diff.removed[0].before?.name).toBe('图表');
      expect(diff.unchanged).toBe(1);
    });

    it('应识别名称与编码变化的图标', () => {
      const diff = diffIcons([glyph('settings', '设置', 'e001')], [glyph('settings', '系统设置', 'e002')]);

      expect(diff.updated).toHaveLength(1);
      expect(diff.updated[0].details).toEqual(['名称：设置 → 系统设置', '编码：e001 → e002']);
    });

    it('仅 icon_id 变化时不视为更新', () => {
      const diff = diffIcons([glyph('home', '首页', 'e001', '1')], [glyph('home', '首页', 'e001', '2')]);

      expect(diff.updated).toHaveLength(0);
      expect(diff.unchanged).toBe(1);
    });

    it('图标完全未变化时应返回零变更', () => {
      const diff = diffIcons([glyph('home', '首页')], [glyph('home', '首页')]);

      expect(diff.added).toHaveLength(0);
      expect(diff.removed).toHaveLength(0);
      expect(diff.updated).toHaveLength(0);
      expect(diff.unchanged).toBe(1);
    });
  });

  describe('formatIconDiff', () => {
    it('首次同步时应输出总数', () => {
      expect(formatIconDiff(diffIcons(undefined, [glyph('home', '首页')]))).toBe('首次同步，共 1 个图标');
    });

    it('无变化时应输出提示', () => {
      expect(formatIconDiff(diffIcons([glyph('home', '首页')], [glyph('home', '首页')]))).toBe(
        '图标无变化，共 1 个图标',
      );
    });

    it('应按新增、删除、更新分组输出', () => {
      const diff = diffIcons(
        [glyph('home', '首页'), glyph('chart', '图表'), glyph('settings', '设置')],
        [glyph('home', '首页'), glyph('settings', '系统设置'), glyph('user', '用户')],
      );

      expect(formatIconDiff(diff)).toBe(
        [
          '图标变更：新增 1 / 删除 1 / 更新 1 / 未变 1',
          '',
          '新增（1）',
          '  + user（用户）',
          '',
          '删除（1）',
          '  - chart（图表）',
          '',
          '更新（1）',
          '  ~ settings（系统设置）',
          '    · 名称：设置 → 系统设置',
        ].join('\n'),
      );
    });
  });

  describe('readIconfontGlyphs', () => {
    it('文件不存在时应返回 undefined', () => {
      expect(readIconfontGlyphs(resolve(TEST_DIR, 'not-exists.json'))).toBeUndefined();
    });

    it('内容非法时应抛出错误', () => {
      const jsonPath = resolve(TEST_DIR, 'invalid.json');
      writeFileSync(jsonPath, 'not a json', 'utf-8');

      expect(() => readIconfontGlyphs(jsonPath)).toThrow('图标清单不是合法 JSON');
    });

    it('缺少图标列表时应抛出错误', () => {
      const jsonPath = resolve(TEST_DIR, 'no-glyphs.json');
      writeFileSync(jsonPath, JSON.stringify({ id: '1' }), 'utf-8');

      expect(() => readIconfontGlyphs(jsonPath)).toThrow('图标清单结构异常');
    });

    it('应读取图标列表', () => {
      const jsonPath = resolve(TEST_DIR, 'iconfont.json');
      writeFileSync(jsonPath, JSON.stringify({ glyphs: [glyph('home', '首页')] }), 'utf-8');

      expect(readIconfontGlyphs(jsonPath)).toHaveLength(1);
    });
  });
});
