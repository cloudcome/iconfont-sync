import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { cancel, confirm, intro, isCancel, log, outro, spinner, text } from '@clack/prompts';
import { uniqueString } from '@cloudcome/utils-core/unique';
import { getAuthPath, readAuth, writeAuth } from './auth';
import { buildTypes } from './build';
import { generateConfig, loadConfig } from './config';
import { VERSION } from './const';
import { diffIcons, formatIconDiff, readIconfontGlyphs } from './diff';
import type { IconfontGlyph } from './diff';
import { download } from './download';
import { toErrorMessage } from './errors';
import { unzip } from './unzip';

const ICONFONT_DOWNLOAD_URL = 'https://www.iconfont.cn/api/project/download.zip';

/**
 * 读取上一次同步留下的图标快照
 *
 * 快照只用于生成变更摘要，损坏时降级为首次同步并提示，不阻断同步本身。
 *
 * @param jsonPath - iconfont.json 路径
 * @returns 图标列表；没有快照或快照不可用时返回 undefined
 */
function readPreviousGlyphs(jsonPath: string): IconfontGlyph[] | undefined {
  try {
    return readIconfontGlyphs(jsonPath);
  } catch (error) {
    log.warn(`${toErrorMessage(error)}，本次按首次同步展示变更摘要`);
    return undefined;
  }
}

/**
 * 生成默认配置文件
 */
async function handleGenerateConfig(): Promise<void> {
  const cwd = process.cwd();

  if (existsSync(resolve(cwd, '.iconfont-sync.json'))) {
    log.warn('.iconfont-sync.json 已存在，跳过生成');
    return;
  }

  generateConfig(cwd);
  log.success(`已生成配置文件: ${resolve(cwd, '.iconfont-sync.json')}`);
}

/**
 * 完整同步操作
 */
async function handleFullSync(): Promise<void> {
  const cwd = process.cwd();
  const configPath = resolve(cwd, '.iconfont-sync.json');

  if (!existsSync(configPath)) {
    log.warn('未找到 .iconfont-sync.json 配置文件');
    generateConfig(cwd);
    log.success(`已生成默认配置文件: ${configPath}`);
    log.step('请编辑配置文件后重新运行');
    return;
  }

  const config = loadConfig();

  const { dest, typesFileName, typesExportName } = config;
  const iconfontJsonPath = resolve(dest, 'iconfont.json');
  const previousGlyphs = readPreviousGlyphs(iconfontJsonPath);

  const auth = readAuth();
  let cookie = auth?.cookie;
  let shouldPersistAuth = false;

  if (!cookie) {
    const input = await text({
      message: '请输入 iconfont 登录 Cookie',
      placeholder: '从浏览器开发者工具复制完整 Cookie',
      validate(value) {
        if (!value) return 'Cookie 不能为空';
      },
    });

    if (isCancel(input)) {
      cancel('操作已取消');
      return;
    }

    cookie = input;
    shouldPersistAuth = true;
  }

  const projectId =
    config.projectId ||
    (await text({
      message: '请输入 iconfont 项目 ID',
      validate(value) {
        if (!value) return '项目 ID 不能为空';
      },
    }));

  if (isCancel(projectId)) {
    cancel('操作已取消');
    return;
  }

  const downloadUrl = `${ICONFONT_DOWNLOAD_URL}?pid=${projectId}`;
  const tempDir = join(tmpdir(), `iconfont-sync-${uniqueString()}`);
  const zipPath = join(tempDir, `iconfont-${projectId}.zip`);

  const s = spinner();

  s.start('正在下载图标资源');
  const { buffer } = await download({ url: downloadUrl, headers: { Cookie: cookie } });
  mkdirSync(tempDir, { recursive: true });
  writeFileSync(zipPath, buffer);
  s.stop('下载完成');

  if (shouldPersistAuth) {
    writeAuth(cookie);
    log.success(`Cookie 已保存到 ${getAuthPath()}，后续同步无需再次输入`);
  }

  s.start('正在解压文件');
  await unzip({ zipPath, outputDir: dest });
  rmSync(tempDir, { recursive: true, force: true });
  s.stop('解压完成');

  s.start('正在生成类型文件');
  await buildTypes({
    dest,
    typesFileName,
    typesExportName,
  });
  s.stop('类型文件生成完成');

  log.info(formatIconDiff(diffIcons(previousGlyphs, readIconfontGlyphs(iconfontJsonPath) ?? [])));

  log.success(`全部完成！图标已同步至: ${resolve(dest)}`);
}

/**
 * 运行命令行工具
 */
export async function runCommand(): Promise<void> {
  intro(`iconfont-sync@${VERSION}`);

  const cwd = process.cwd();
  const configPath = resolve(cwd, '.iconfont-sync.json');

  if (existsSync(configPath)) {
    await handleFullSync();
  } else {
    const shouldGenerate = await confirm({
      message: '未找到配置文件，是否生成默认的 .iconfont-sync.json？',
    });

    if (isCancel(shouldGenerate)) {
      cancel('操作已取消');
      return;
    }

    if (shouldGenerate) {
      await handleGenerateConfig();
    }
  }

  outro('感谢使用 iconfont-sync');
}
