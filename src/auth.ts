import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { SyncError, toErrorMessage } from './errors';

/** 凭据目录名，位于用户主目录下 */
const AUTH_DIR_NAME = '.iconfont-sync';

/** 凭据文件名 */
const AUTH_FILE_NAME = 'auth.json';

/** 目录权限：仅当前用户可访问 */
const DIR_MODE = 0o700;

/** 文件权限：仅当前用户可读写 */
const FILE_MODE = 0o600;

/**
 * 已保存的凭据
 *
 * @property cookie - iconfont 登录后的 Cookie 原文
 * @property updatedAt - 凭据写入时间，ISO 8601 格式，来源不可靠时为空字符串
 */
export interface Auth {
  cookie: string;
  updatedAt: string;
}

/**
 * 计算凭据文件路径
 *
 * 默认落在用户主目录下的 `.iconfont-sync/auth.json`，与项目目录无关。
 *
 * @param homeDir - 用户主目录，测试时可注入临时目录
 * @returns 凭据文件的绝对路径
 */
export function getAuthPath(homeDir: string = homedir()): string {
  return join(homeDir, AUTH_DIR_NAME, AUTH_FILE_NAME);
}

/**
 * 读取已保存的凭据
 *
 * 文件不存在、内容无法解析或缺少 cookie 时一律返回 undefined，
 * 等同"没有凭据"，后续会用新输入的 Cookie 覆盖。
 *
 * @param homeDir - 用户主目录，测试时可注入临时目录
 * @returns 凭据对象；不可用时返回 undefined
 */
export function readAuth(homeDir: string = homedir()): Auth | undefined {
  const filePath = getAuthPath(homeDir);

  if (!existsSync(filePath)) {
    return undefined;
  }

  try {
    const data = JSON.parse(readFileSync(filePath, 'utf-8')) as Partial<Auth> | null;

    if (!data || typeof data.cookie !== 'string' || data.cookie.length === 0) {
      return undefined;
    }

    return {
      cookie: data.cookie,
      updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : '',
    };
  } catch {
    return undefined;
  }
}

/**
 * 写入凭据
 *
 * 调用方应在"用该 Cookie 成功下载过一次"之后再调用，避免把无效凭据持久化。
 *
 * @param cookie - iconfont 登录后的 Cookie 原文
 * @param homeDir - 用户主目录，测试时可注入临时目录
 * @returns 写入的凭据对象
 * @throws {SyncError} 目录或文件无法写入时抛出，错误信息中包含路径
 */
export function writeAuth(cookie: string, homeDir: string = homedir()): Auth {
  const filePath = getAuthPath(homeDir);
  const dirPath = dirname(filePath);

  try {
    mkdirSync(dirPath, { recursive: true, mode: DIR_MODE });
  } catch (error) {
    throw new SyncError(
      `无法创建凭据目录：${dirPath}`,
      'invalid-input',
      `请检查该路径的写入权限（${toErrorMessage(error)}）`,
    );
  }

  const auth: Auth = { cookie, updatedAt: new Date().toISOString() };

  try {
    writeFileSync(filePath, `${JSON.stringify(auth, null, 2)}\n`, { encoding: 'utf-8', mode: FILE_MODE });
    // 文件已存在时 mode 参数不生效，需要显式收紧权限
    chmodSync(filePath, FILE_MODE);
  } catch (error) {
    throw new SyncError(
      `无法写入凭据文件：${filePath}`,
      'invalid-input',
      `请检查该路径的写入权限（${toErrorMessage(error)}）`,
    );
  }

  return auth;
}
