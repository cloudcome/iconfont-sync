import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { cp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { uniqueString } from '@cloudcome/utils-core/unique';
import extract from 'extract-zip';
import { SyncError, toErrorMessage } from './errors';

/** 图标包内的清单文件名 */
const MANIFEST_NAME = 'iconfont.json';

/**
 * 解压选项配置接口
 */
export interface UnzipOptions {
  /**
   * 要解压的 zip 文件路径
   */
  zipPath: string;
  /**
   * 解压输出目录路径
   */
  outputDir: string;
}

/**
 * 解压 zip 文件到指定目录
 *
 * 先解压到临时目录，校验清单存在且结构正常后才覆盖目标目录，避免半成品落到项目里。
 * 如果解压结果只有一个文件夹（多了一层嵌套），则自动扁平化。
 *
 * @param options - 解压配置选项
 * @returns 解压完成后的输出目录路径
 * @throws {SyncError} 解压失败、缺少清单或清单结构异常时抛出
 */
export async function unzip(options: UnzipOptions): Promise<string> {
  const { zipPath, outputDir } = options;

  const tmpDir = join(tmpdir(), `iconfont-sync-${uniqueString()}`);
  mkdirSync(tmpDir, { recursive: true });

  try {
    try {
      await extract(zipPath, { dir: tmpDir });
    } catch (error) {
      throw new SyncError('图标包解压失败：文件可能已损坏或不完整', 'invalid-package', toErrorMessage(error));
    }

    const entries = await readdir(tmpDir, { withFileTypes: true });
    const sourceDir = entries.length === 1 && entries[0].isDirectory() ? join(tmpDir, entries[0].name) : tmpDir;

    assertManifest(join(sourceDir, MANIFEST_NAME));

    if (!existsSync(outputDir)) {
      mkdirSync(outputDir, { recursive: true });
    }

    await cp(sourceDir, outputDir, { recursive: true });

    return outputDir;
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }
}

/**
 * 校验图标包清单
 *
 * `glyphs` 为空数组合法（项目可以没有图标），但缺失或不是数组说明包结构不对，
 * 此时若继续覆盖目标目录，会把旧的类型文件换成无意义的空产物。
 *
 * @param manifestPath - iconfont.json 路径
 * @throws {SyncError} 清单缺失、JSON 非法或没有图标列表时抛出
 */
function assertManifest(manifestPath: string): void {
  if (!existsSync(manifestPath)) {
    throw new SyncError(
      `图标包不完整：缺少 ${MANIFEST_NAME}`,
      'invalid-package',
      '请确认该项目是 iconfont 图标项目，或稍后重试',
    );
  }

  let data: unknown;
  try {
    data = JSON.parse(readFileSync(manifestPath, 'utf-8'));
  } catch (error) {
    throw new SyncError(`图标清单不是合法 JSON：${manifestPath}`, 'invalid-package', toErrorMessage(error));
  }

  const glyphs = (data as { glyphs?: unknown } | null)?.glyphs;

  if (!Array.isArray(glyphs)) {
    throw new SyncError(
      '图标清单结构异常：缺少 glyphs 数组',
      'invalid-package',
      '图标包可能来自非图标项目，未改动本地文件',
    );
  }
}
