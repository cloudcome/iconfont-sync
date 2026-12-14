import type { IncomingMessage } from 'node:http';
import http from 'node:http';
import https from 'node:https';
import { SyncError } from './errors';

/** 请求超时时间（毫秒） */
const TIMEOUT = 30_000;

/** 最多跟随的重定向次数 */
const MAX_REDIRECTS = 5;

/** 需要跟随的重定向状态码 */
const REDIRECT_STATUS_CODES = new Set([301, 302, 303, 307, 308]);

/** 响应内容判定时读取的字节数 */
const SNIFF_SIZE = 1024;

/**
 * 下载选项
 *
 * @property url - 下载地址
 * @property headers - 附加请求头，用于携带 Cookie
 */
export interface DownloadOptions {
  url: string;
  headers?: Record<string, string>;
}

/**
 * 下载结果
 *
 * @property buffer - 响应体
 * @property statusCode - 最终响应状态码
 * @property contentType - 响应头的 content-type，缺失时为空字符串
 */
export interface DownloadResult {
  buffer: Buffer;
  statusCode: number;
  contentType: string;
}

/**
 * 下载图标包并校验响应内容
 *
 * 只接受 zip：状态码正常但返回登录页、HTML 或错误 JSON 时，
 * 分别抛出可识别的 {@link SyncError}，由调用方决定是否重新索取凭据。
 *
 * @param options - 下载选项
 * @returns 已通过首字节校验的响应内容
 * @throws {SyncError} 请求失败、超时、非 200、会话失效或内容不是 zip 时抛出
 */
export async function download(options: DownloadOptions): Promise<DownloadResult> {
  const result = await request(options.url, options.headers, MAX_REDIRECTS);

  assertZipPackage(result);

  return result;
}

/**
 * 判断内容是否为 zip
 *
 * 依据文件头魔数：普通 zip 为 `PK\x03\x04`，空包为 `PK\x05\x06`。
 *
 * @param buffer - 待判定的内容
 * @returns 是 zip 时返回 true
 */
export function isZipBuffer(buffer: Buffer): boolean {
  if (buffer.length < 4 || buffer[0] !== 0x50 || buffer[1] !== 0x4b) {
    return false;
  }

  return (buffer[2] === 0x03 && buffer[3] === 0x04) || (buffer[2] === 0x05 && buffer[3] === 0x06);
}

/**
 * 发起请求并读取响应体，按需跟随重定向
 *
 * @param url - 请求地址
 * @param headers - 附加请求头
 * @param redirectsLeft - 剩余可跟随的重定向次数
 * @returns 下载结果
 * @throws {SyncError} 请求失败、超时、状态码异常或重定向指向登录页时抛出
 */
function request(
  url: string,
  headers: Record<string, string> | undefined,
  redirectsLeft: number,
): Promise<DownloadResult> {
  const target = new URL(url);
  const client = target.protocol === 'http:' ? http : https;

  return new Promise<DownloadResult>((resolvePromise, rejectPromise) => {
    const req = client.get(
      url,
      {
        headers: {
          'User-Agent': 'iconfont-sync',
          ...headers,
        },
        timeout: TIMEOUT,
      },
      (response: IncomingMessage) => {
        const statusCode = response.statusCode ?? 0;
        const contentType = String(response.headers['content-type'] ?? '');

        if (REDIRECT_STATUS_CODES.has(statusCode)) {
          const location = response.headers.location;

          // 重定向响应体无需解析，释放连接给下一次请求
          response.resume();

          if (!location) {
            rejectPromise(
              new SyncError(
                `下载失败：重定向响应缺少 location（状态码 ${statusCode}）`,
                'invalid-package',
                '请确认项目 ID 是否正确',
              ),
            );
            return;
          }

          if (redirectsLeft <= 0) {
            rejectPromise(new SyncError('下载失败：重定向次数过多', 'invalid-package'));
            return;
          }

          if (/login/i.test(location)) {
            rejectPromise(sessionExpiredError());
            return;
          }

          resolvePromise(request(new URL(location, url).toString(), headers, redirectsLeft - 1));
          return;
        }

        if (statusCode === 401 || statusCode === 403) {
          rejectPromise(sessionExpiredError());
          return;
        }

        if (statusCode !== 200) {
          rejectPromise(new SyncError(`下载失败，状态码: ${statusCode}`, 'invalid-package', '请确认项目 ID 是否正确'));
          return;
        }

        const chunks: Buffer[] = [];

        response.on('data', (chunk: Buffer) => {
          chunks.push(chunk);
        });
        response.on('end', () => {
          resolvePromise({ buffer: Buffer.concat(chunks), statusCode, contentType });
        });
        response.on('error', (error: Error) => {
          rejectPromise(new SyncError(`读取响应失败: ${error.message}`, 'invalid-package'));
        });
      },
    );

    req.on('timeout', () => {
      req.destroy();
      rejectPromise(new SyncError('下载超时', 'invalid-package', '请检查网络后重试'));
    });

    req.on('error', (error: Error) => {
      rejectPromise(new SyncError(`请求失败: ${error.message}`, 'invalid-package', '请检查网络后重试'));
    });
  });
}

/**
 * 校验响应内容确实是图标包
 *
 * @param result - 下载结果
 * @throws {SyncError} 内容为空、是登录页、是错误 JSON 或不是 zip 时抛出
 */
function assertZipPackage(result: DownloadResult): void {
  const { buffer, contentType } = result;

  if (buffer.length === 0) {
    throw new SyncError('下载内容为空', 'invalid-package', '请确认 iconfont 项目中已有图标');
  }

  if (isZipBuffer(buffer)) {
    return;
  }

  const head = buffer.subarray(0, SNIFF_SIZE).toString('utf-8').trim();

  // 登录页常以 200 + HTML 返回，状态码不可靠，只能看内容
  if (contentType.includes('html') || head.startsWith('<')) {
    throw sessionExpiredError();
  }

  if (contentType.includes('json') || head.startsWith('{')) {
    const code = readJsonCode(buffer);

    if (code === 401 || code === 403) {
      throw sessionExpiredError();
    }

    throw new SyncError(`接口返回异常: ${head.slice(0, 200)}`, 'invalid-package', '请确认项目 ID 是否正确');
  }

  throw new SyncError('下载内容不是 zip 文件', 'invalid-package', '请确认项目 ID 是否正确');
}

/**
 * 尝试从响应体中读出错误码
 *
 * @param buffer - 响应体
 * @returns HTTP 语义的错误码；无法解析时返回 undefined
 */
function readJsonCode(buffer: Buffer): number | undefined {
  try {
    const data = JSON.parse(buffer.toString('utf-8')) as { code?: unknown; status?: unknown };
    const code = data.code ?? data.status;

    return typeof code === 'number' ? code : undefined;
  } catch {
    return undefined;
  }
}

/**
 * 构造会话失效错误
 *
 * @returns 分类为 session-expired 的错误
 */
function sessionExpiredError(): SyncError {
  return new SyncError(
    '会话已失效：服务端返回的是登录页，而不是图标包',
    'session-expired',
    '请重新提供 Cookie：在浏览器登录 iconfont.cn 后，从开发者工具复制完整 Cookie',
  );
}
