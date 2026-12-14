import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { cancel, confirm, intro, isCancel, log, outro, spinner, text } from '@clack/prompts';
import { uniqueString } from '@cloudcome/utils-core/unique';
import { getAuthPath, readAuth, writeAuth } from './auth';
import { buildTypes } from './build';
import type { OptionsStrict } from './config';
import { CONFIG_FILE_NAME, generateConfig, loadConfig } from './config';
import { VERSION } from './const';
import { diffIcons, formatIconDiff, readIconfontGlyphs } from './diff';
import type { IconfontGlyph } from './diff';
import { download } from './download';
import { SyncError, toErrorMessage } from './errors';
import { unzip } from './unzip';

/** iconfont 图标包下载地址 */
const ICONFONT_DOWNLOAD_URL = 'https://www.iconfont.cn/api/project/download.zip';

/** 一次运行里最多索取 Cookie 的次数 */
const MAX_COOKIE_ATTEMPTS = 2;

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
  const configPath = resolve(cwd, CONFIG_FILE_NAME);

  if (existsSync(configPath)) {
    log.warn(`${CONFIG_FILE_NAME} 已存在，跳过生成`);
    return;
  }

  generateConfig(cwd);
  log.success(`已生成配置文件: ${configPath}`);
}

/**
 * 索取 Cookie
 *
 * @param retry - 是否因凭据失效而重新索取
 * @returns Cookie 原文；用户取消时返回 undefined
 * @throws {SyncError} 非交互式终端时抛出
 */
async function promptCookie(retry: boolean): Promise<string | undefined> {
  if (!process.stdin.isTTY) {
    throw new SyncError(
      '当前不是交互式终端，无法输入 Cookie',
      'invalid-input',
      `请直接在终端中运行，或手动把凭据写入 ${getAuthPath()}`,
    );
  }

  const input = await text({
    message: retry ? 'Cookie 已失效，请重新输入 iconfont 登录 Cookie' : '请输入 iconfont 登录 Cookie',
    placeholder: '从浏览器开发者工具复制完整 Cookie',
    validate(value) {
      if (!value) return 'Cookie 不能为空';
    },
  });

  if (isCancel(input)) {
    return undefined;
  }

  return input;
}

/**
 * 索取项目 ID
 *
 * @returns 项目 ID；用户取消时返回 undefined
 */
async function promptProjectId(): Promise<string | undefined> {
  const input = await text({
    message: '请输入 iconfont 项目 ID',
    validate(value) {
      if (!value) return '项目 ID 不能为空';
    },
  });

  if (isCancel(input)) {
    return undefined;
  }

  return input;
}

/**
 * 获取图标包，必要时索取并保存 Cookie
 *
 * 只在"会话失效"时重试，且最多索取一次新 Cookie；
 * 新 Cookie 通过下载验证后才落盘，避免把无效凭据持久化。
 *
 * @param projectId - iconfont 项目 ID
 * @param forceLogin - 是否忽略已保存的凭据
 * @returns zip 内容；用户取消时返回 undefined
 * @throws {SyncError} 下载失败、凭据持续无效或无法输入 Cookie 时抛出
 */
async function acquirePackage(projectId: string, forceLogin: boolean): Promise<Buffer | undefined> {
  let auth = forceLogin ? undefined : readAuth();
  let pendingPersist = false;

  for (let attempt = 1; attempt <= MAX_COOKIE_ATTEMPTS; attempt += 1) {
    let cookie = auth?.cookie;

    if (!cookie) {
      const input = await promptCookie(attempt > 1);

      if (input === undefined) {
        return undefined;
      }

      cookie = input;
      pendingPersist = true;
    }

    const s = spinner();
    s.start('正在下载图标资源');

    try {
      const { buffer } = await download({
        url: `${ICONFONT_DOWNLOAD_URL}?pid=${projectId}`,
        headers: { Cookie: cookie },
      });
      s.stop('下载完成');

      if (pendingPersist) {
        writeAuth(cookie);
        log.success(`Cookie 已保存到 ${getAuthPath()}，后续同步无需再次输入`);
      }

      return buffer;
    } catch (error) {
      s.stop('下载失败');

      if (!(error instanceof SyncError) || error.kind !== 'session-expired') {
        throw error;
      }

      if (attempt >= MAX_COOKIE_ATTEMPTS) {
        throw new SyncError(
          '新提供的 Cookie 仍然无效',
          'session-expired',
          '请确认复制的是 iconfont.cn 处于登录状态时的完整 Cookie',
        );
      }

      log.warn('凭据已失效，需要重新提供 Cookie');
      auth = undefined;
    }
  }

  throw new SyncError('无法获取图标资源', 'invalid-package');
}

/**
 * 完整同步操作
 *
 * @param config - 已校验的配置
 * @param forceLogin - 是否忽略已保存的凭据
 */
async function handleFullSync(config: OptionsStrict, forceLogin: boolean): Promise<void> {
  const { dest, typesFileName, typesExportName } = config;
  const iconfontJsonPath = resolve(dest, 'iconfont.json');
  const previousGlyphs = readPreviousGlyphs(iconfontJsonPath);

  const projectId = config.projectId || (await promptProjectId());

  if (projectId === undefined) {
    cancel('操作已取消');
    return;
  }

  const zipBuffer = await acquirePackage(projectId, forceLogin);

  if (zipBuffer === undefined) {
    cancel('操作已取消');
    return;
  }

  const tempDir = join(tmpdir(), `iconfont-sync-${uniqueString()}`);
  const zipPath = join(tempDir, `iconfont-${projectId}.zip`);
  const s = spinner();

  try {
    mkdirSync(tempDir, { recursive: true });
    writeFileSync(zipPath, zipBuffer);

    s.start('正在解压图标资源');
    await unzip({ zipPath, outputDir: dest });
    s.stop('图标资源已更新');

    s.start('正在生成类型文件');
    await buildTypes({ dest, typesFileName, typesExportName });
    s.stop('类型文件已生成');
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }

  log.info(formatIconDiff(diffIcons(previousGlyphs, readIconfontGlyphs(iconfontJsonPath) ?? [])));
  log.success(`全部完成！图标已同步至: ${resolve(dest)}`);
}

/**
 * 执行一次命令
 *
 * @param argv - 命令行参数，不含 node 与脚本路径
 */
async function run(argv: string[]): Promise<void> {
  const cwd = process.cwd();
  const configPath = resolve(cwd, CONFIG_FILE_NAME);

  if (!existsSync(configPath)) {
    const shouldGenerate = await confirm({
      message: `未找到配置文件，是否生成默认的 ${CONFIG_FILE_NAME}？`,
    });

    if (isCancel(shouldGenerate)) {
      cancel('操作已取消');
      return;
    }

    if (shouldGenerate) {
      await handleGenerateConfig();
    }

    return;
  }

  const config = loadConfig(configPath, (message) => {
    log.warn(message);
  });

  await handleFullSync(config, argv.includes('--login'));
}

/**
 * 输出错误信息
 *
 * @param error - 任意抛出物
 */
function reportError(error: unknown): void {
  if (error instanceof SyncError) {
    log.error(error.message);

    if (error.hint) {
      log.info(error.hint);
    }

    return;
  }

  log.error(toErrorMessage(error));
}

/**
 * 运行命令行工具
 *
 * @param argv - 命令行参数，不含 node 与脚本路径，默认取 process.argv
 * @returns 是否成功完成，失败时由调用方设置退出码
 */
export async function runCommand(argv: string[] = process.argv.slice(2)): Promise<boolean> {
  intro(`iconfont-sync@${VERSION}`);

  try {
    await run(argv);
  } catch (error) {
    reportError(error);
    return false;
  }

  outro('感谢使用 iconfont-sync');

  return true;
}
