import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { version } from '../package.json';
import { buildTypes } from '../src/build';

const TEST_DIR = resolve(import.meta.dirname, '__fixtures_build__');

describe('类型生成', () => {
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

  it('应根据 iconfont.json 生成类型文件', async () => {
    const iconfontData = {
      id: '123',
      name: 'test',
      font_family: 'iconfont',
      css_prefix_text: 'icon-',
      description: '',
      glyphs: [
        {
          icon_id: '1',
          name: '首页',
          font_class: 'home',
          unicode: 'e001',
          unicode_decimal: 57345,
        },
        {
          icon_id: '2',
          name: '用户',
          font_class: 'user',
          unicode: 'e002',
          unicode_decimal: 57346,
        },
        {
          icon_id: '3',
          name: '设置',
          font_class: 'settings',
          unicode: 'e003',
          unicode_decimal: 57347,
        },
      ],
    };

    writeFileSync(resolve(TEST_DIR, 'iconfont.json'), JSON.stringify(iconfontData), 'utf-8');

    await buildTypes({
      cookie: 'test',
      projectId: '123',
      dest: TEST_DIR,
      typesFileName: 'types.ts',
      typesExportName: 'IconName',
    });

    const typesPath = resolve(TEST_DIR, 'types.ts');
    expect(existsSync(typesPath)).toBe(true);

    const content = readFileSync(typesPath, 'utf-8');
    expect(content).toBe(
      `/**\n * 此文件由 iconfont-sync@${version} 自动生成，请勿手动修改\n */\nexport const Icons = {\n  /** 首页 */\n  home: 'home',\n  /** 用户 */\n  user: 'user',\n  /** 设置 */\n  settings: 'settings',\n} as const;\n\nexport type IconName = (typeof Icons)[keyof typeof Icons];\n`,
    );
  });

  it('应将含短横线的 font_class 转为小驼峰 key', async () => {
    const iconfontData = {
      id: '111',
      name: 'camel',
      font_family: 'iconfont',
      css_prefix_text: 'icon-',
      description: '',
      glyphs: [
        {
          icon_id: '1',
          name: '左箭头',
          font_class: 'arrow-left',
          unicode: 'e001',
          unicode_decimal: 57345,
        },
        {
          icon_id: '2',
          name: '关闭',
          font_class: '2-close',
          unicode: 'e002',
          unicode_decimal: 57346,
        },
      ],
    };

    writeFileSync(resolve(TEST_DIR, 'iconfont.json'), JSON.stringify(iconfontData), 'utf-8');

    await buildTypes({
      cookie: 'test',
      projectId: '111',
      dest: TEST_DIR,
      typesFileName: 'types.ts',
      typesExportName: 'IconName',
    });

    const content = readFileSync(resolve(TEST_DIR, 'types.ts'), 'utf-8');
    expect(content).toBe(
      `/**\n * 此文件由 iconfont-sync@${version} 自动生成，请勿手动修改\n */\nexport const Icons = {\n  /** 左箭头 */\n  arrowLeft: 'arrow-left',\n  /** 关闭 */\n  '2Close': '2-close',\n} as const;\n\nexport type IconName = (typeof Icons)[keyof typeof Icons];\n`,
    );
  });

  it('应正确处理单个图标', async () => {
    const iconfontData = {
      id: '456',
      name: 'single',
      font_family: 'iconfont',
      css_prefix_text: 'icon-',
      description: '',
      glyphs: [
        {
          icon_id: '1',
          name: '唯一图标',
          font_class: 'only',
          unicode: 'e001',
          unicode_decimal: 57345,
        },
      ],
    };

    writeFileSync(resolve(TEST_DIR, 'iconfont.json'), JSON.stringify(iconfontData), 'utf-8');

    await buildTypes({
      cookie: 'test',
      projectId: '456',
      dest: TEST_DIR,
      typesFileName: 'icons.ts',
      typesExportName: 'MyIcons',
    });

    const content = readFileSync(resolve(TEST_DIR, 'icons.ts'), 'utf-8');
    expect(content).toBe(
      `/**\n * 此文件由 iconfont-sync@${version} 自动生成，请勿手动修改\n */\nexport const Icons = {\n  /** 唯一图标 */\n  only: 'only',\n} as const;\n\nexport type MyIcons = (typeof Icons)[keyof typeof Icons];\n`,
    );
  });

  it('应正确处理空图标列表', async () => {
    const iconfontData = {
      id: '789',
      name: 'empty',
      font_family: 'iconfont',
      css_prefix_text: 'icon-',
      description: '',
      glyphs: [],
    };

    writeFileSync(resolve(TEST_DIR, 'iconfont.json'), JSON.stringify(iconfontData), 'utf-8');

    await buildTypes({
      cookie: 'test',
      projectId: '789',
      dest: TEST_DIR,
      typesFileName: 'types.ts',
      typesExportName: 'IconName',
    });

    const content = readFileSync(resolve(TEST_DIR, 'types.ts'), 'utf-8');
    expect(content).toBe(
      `/**\n * 此文件由 iconfont-sync@${version} 自动生成，请勿手动修改\n */\nexport const Icons = {} as const;\n\nexport type IconName = never;\n`,
    );
  });

  it('iconfont.json 缺失时应抛出错误', async () => {
    const jsonPath = resolve(TEST_DIR, 'iconfont.json');
    if (existsSync(jsonPath)) {
      rmSync(jsonPath);
    }

    await expect(
      buildTypes({
        cookie: 'test',
        projectId: '999',
        dest: TEST_DIR,
        typesFileName: 'types.ts',
        typesExportName: 'IconName',
      }),
    ).rejects.toThrow('iconfont.json not found');
  });
});
