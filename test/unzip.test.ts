import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { mockExtract } = vi.hoisted(() => ({
  mockExtract: vi.fn<(zipPath: string, options: { dir: string }) => Promise<void>>(),
}));

vi.mock('extract-zip', () => ({
  default: mockExtract,
}));

import { SyncError } from '../src/errors';
import { unzip } from '../src/unzip';

let workDir: string;
let outputDir: string;
let zipPath: string;

/**
 * 在解压目录中造出图标包内容
 *
 * @param entries - 文件名到内容的映射，相对解压目录
 */
function fakePackage(entries: Record<string, string>): void {
  mockExtract.mockImplementation(async (_zipPath, options) => {
    for (const [name, content] of Object.entries(entries)) {
      const filePath = join(options.dir, name);
      mkdirSync(join(filePath, '..'), { recursive: true });
      writeFileSync(filePath, content, 'utf-8');
    }
  });
}

/**
 * 构造合法清单
 *
 * @param glyphs - 图标列表
 * @returns 清单 JSON 字符串
 */
function manifest(glyphs: unknown[]): string {
  return JSON.stringify({ id: '1', name: 'demo', font_family: 'iconfont', css_prefix_text: 'icon-', glyphs });
}

describe('解压模块', () => {
  beforeEach(() => {
    workDir = mkdtempSync(join(process.env.TMPDIR ?? '/tmp', 'iconfont-sync-unzip-'));
    outputDir = join(workDir, 'output');
    zipPath = join(workDir, 'iconfont.zip');
    writeFileSync(zipPath, 'fake-zip-content', 'utf-8');
  });

  afterEach(() => {
    mockExtract.mockReset();
    if (existsSync(workDir)) {
      rmSync(workDir, { recursive: true, force: true });
    }
  });

  it('应将文件复制到输出目录', async () => {
    fakePackage({
      'iconfont.json': manifest([]),
      'iconfont.woff2': 'font-data',
    });

    const result = await unzip({ zipPath, outputDir });

    expect(result).toBe(outputDir);
    expect(existsSync(join(outputDir, 'iconfont.json'))).toBe(true);
    expect(existsSync(join(outputDir, 'iconfont.woff2'))).toBe(true);
  });

  it('解压结果只有一个文件夹时应扁平化', async () => {
    fakePackage({
      'font_123456/iconfont.json': manifest([]),
      'font_123456/iconfont.woff2': 'font-data',
    });

    await unzip({ zipPath, outputDir });

    expect(existsSync(join(outputDir, 'iconfont.json'))).toBe(true);
    expect(existsSync(join(outputDir, 'font_123456'))).toBe(false);
  });

  it('空图标列表应被视为合法', async () => {
    fakePackage({ 'iconfont.json': manifest([]) });

    await unzip({ zipPath, outputDir });

    expect(existsSync(join(outputDir, 'iconfont.json'))).toBe(true);
  });

  it('缺少 iconfont.json 时应报错且不创建输出目录', async () => {
    fakePackage({ 'iconfont.woff2': 'font-data' });

    let error: unknown;
    try {
      await unzip({ zipPath, outputDir });
    } catch (caught) {
      error = caught;
    }

    expect(error).toBeInstanceOf(SyncError);
    expect((error as SyncError).message).toContain('图标包不完整');
    expect((error as SyncError).kind).toBe('invalid-package');
    expect(existsSync(outputDir)).toBe(false);
  });

  it('glyphs 不是数组时应报错且不改动已有文件', async () => {
    mkdirSync(outputDir, { recursive: true });
    writeFileSync(join(outputDir, 'types.ts'), 'old-content', 'utf-8');
    fakePackage({ 'iconfont.json': JSON.stringify({ id: '1', glyphs: 'oops' }) });

    await expect(unzip({ zipPath, outputDir })).rejects.toThrow('图标清单结构异常');

    expect(readFileSync(join(outputDir, 'types.ts'), 'utf-8')).toBe('old-content');
  });

  it('清单 JSON 非法时应报错', async () => {
    fakePackage({ 'iconfont.json': '{ glyphs: ' });

    await expect(unzip({ zipPath, outputDir })).rejects.toThrow('图标清单不是合法 JSON');
  });

  it('解压失败时应报错', async () => {
    mockExtract.mockRejectedValueOnce(new Error('extract failed'));

    let error: unknown;
    try {
      await unzip({ zipPath, outputDir });
    } catch (caught) {
      error = caught;
    }

    expect(error).toBeInstanceOf(SyncError);
    expect((error as SyncError).message).toContain('图标包解压失败');
    expect((error as SyncError).hint).toBe('extract failed');
  });
});
