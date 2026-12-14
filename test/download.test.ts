import { createServer } from 'node:http';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { download, isZipBuffer } from '../src/download';
import { SyncError } from '../src/errors';

/** 一个合法的 zip 文件头 */
const ZIP_BUFFER = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from('fake-zip-body')]);

/** 空 zip 的文件头 */
const EMPTY_ZIP_BUFFER = Buffer.from([0x50, 0x4b, 0x05, 0x06]);

/** 记录最后一次请求携带的请求头 */
let lastHeaders: IncomingMessage['headers'] = {};

let server: Server;
let baseUrl = '';

/**
 * 向本地服务发起下载
 *
 * @param path - 请求路径
 * @param headers - 附加请求头
 * @returns 下载结果
 */
function fetchPath(path: string, headers?: Record<string, string>) {
  return download({ url: `${baseUrl}${path}`, headers });
}

/**
 * 断言抛出 SyncError 并返回它
 *
 * @param promise - 待断言的操作
 * @returns 捕获到的错误
 */
async function catchSyncError(promise: Promise<unknown>): Promise<SyncError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof SyncError) {
      return error;
    }

    // 不是 SyncError 说明错误分类丢失，直接抛出由用例失败暴露
    throw error;
  }

  throw new Error('预期抛出 SyncError，实际成功返回');
}

/**
 * 处理测试路由
 */
function handle(request: IncomingMessage, response: ServerResponse): void {
  lastHeaders = request.headers;
  const path = new URL(request.url ?? '/', 'http://localhost').pathname;

  switch (path) {
    case '/zip': {
      response.writeHead(200, { 'content-type': 'application/zip' });
      response.end(ZIP_BUFFER);
      return;
    }

    case '/empty-zip': {
      response.writeHead(200, { 'content-type': 'application/zip' });
      response.end(EMPTY_ZIP_BUFFER);
      return;
    }

    case '/login-page': {
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      response.end('<!DOCTYPE html><html><body>请先登录</body></html>');
      return;
    }

    case '/login-as-zip': {
      // 状态码与 content-type 都正常，只有内容能暴露问题
      response.writeHead(200, { 'content-type': 'application/zip' });
      response.end('<!DOCTYPE html><html><body>请先登录</body></html>');
      return;
    }

    case '/unauthorized': {
      response.writeHead(401);
      response.end();
      return;
    }

    case '/json-session': {
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ code: 403, message: '未登录' }));
      return;
    }

    case '/json-error': {
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ code: 500, message: '项目不存在' }));
      return;
    }

    case '/server-error': {
      response.writeHead(500);
      response.end('boom');
      return;
    }

    case '/plain': {
      response.writeHead(200, { 'content-type': 'text/plain' });
      response.end('not a zip');
      return;
    }

    case '/empty': {
      response.writeHead(200, { 'content-type': 'application/zip' });
      response.end();
      return;
    }

    case '/redirect': {
      response.writeHead(302, { location: '/zip' });
      response.end();
      return;
    }

    case '/redirect-login': {
      response.writeHead(302, { location: 'https://www.iconfont.cn/login' });
      response.end();
      return;
    }

    default: {
      response.writeHead(404);
      response.end();
    }
  }
}

describe('下载模块', () => {
  beforeAll(async () => {
    server = createServer(handle);
    await new Promise<void>((done) => {
      server.listen(0, '127.0.0.1', done);
    });
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await new Promise<void>((done) => {
      server.close(() => {
        done();
      });
    });
  });

  describe('isZipBuffer', () => {
    it('应识别普通 zip 与空 zip', () => {
      expect(isZipBuffer(ZIP_BUFFER)).toBe(true);
      expect(isZipBuffer(EMPTY_ZIP_BUFFER)).toBe(true);
    });

    it('应拒绝 HTML、过短内容与其它格式', () => {
      expect(isZipBuffer(Buffer.from('<!DOCTYPE html>'))).toBe(false);
      expect(isZipBuffer(Buffer.from([0x50, 0x4b]))).toBe(false);
      expect(isZipBuffer(Buffer.alloc(0))).toBe(false);
    });
  });

  describe('下载成功', () => {
    it('应返回 zip 内容', async () => {
      const result = await fetchPath('/zip');

      expect(result.statusCode).toBe(200);
      expect(result.buffer.equals(ZIP_BUFFER)).toBe(true);
    });

    it('空 zip 也应被视为合法内容', async () => {
      const result = await fetchPath('/empty-zip');

      expect(result.buffer.equals(EMPTY_ZIP_BUFFER)).toBe(true);
    });

    it('应透传 Cookie 请求头', async () => {
      await fetchPath('/zip', { Cookie: 'cna=abc' });

      expect(lastHeaders.cookie).toBe('cna=abc');
    });

    it('应跟随重定向', async () => {
      const result = await fetchPath('/redirect');

      expect(result.buffer.equals(ZIP_BUFFER)).toBe(true);
    });
  });

  describe('会话失效', () => {
    it('重定向到登录页时应识别为会话失效', async () => {
      const error = await catchSyncError(fetchPath('/redirect-login'));

      expect(error.kind).toBe('session-expired');
    });

    it('200 返回 HTML 时应识别为会话失效', async () => {
      const error = await catchSyncError(fetchPath('/login-page'));

      expect(error.kind).toBe('session-expired');
    });

    it('content-type 是 zip 但内容是 HTML 时也应识别', async () => {
      const error = await catchSyncError(fetchPath('/login-as-zip'));

      expect(error.kind).toBe('session-expired');
    });

    it('401 应识别为会话失效', async () => {
      const error = await catchSyncError(fetchPath('/unauthorized'));

      expect(error.kind).toBe('session-expired');
    });

    it('JSON 中 code 为 403 时应识别为会话失效', async () => {
      const error = await catchSyncError(fetchPath('/json-session'));

      expect(error.kind).toBe('session-expired');
    });
  });

  describe('无效响应', () => {
    it('非 200 状态码应报错', async () => {
      await expect(fetchPath('/server-error')).rejects.toThrow('下载失败，状态码: 500');
    });

    it('空内容应报错', async () => {
      const error = await catchSyncError(fetchPath('/empty'));

      expect(error.kind).toBe('invalid-package');
      expect(error.message).toContain('下载内容为空');
    });

    it('非 zip 内容应报错', async () => {
      const error = await catchSyncError(fetchPath('/plain'));

      expect(error.kind).toBe('invalid-package');
      expect(error.message).toContain('不是 zip 文件');
    });

    it('JSON 错误码应原样带出', async () => {
      const error = await catchSyncError(fetchPath('/json-error'));

      expect(error.kind).toBe('invalid-package');
      expect(error.message).toContain('项目不存在');
    });
  });
});
