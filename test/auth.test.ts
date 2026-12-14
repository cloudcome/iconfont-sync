import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getAuthPath, readAuth, writeAuth } from '../src/auth';
import { SyncError } from '../src/errors';

/** 仅 POSIX 平台有可用的权限位 */
const SUPPORTS_MODE = process.platform !== 'win32';

let homeDir: string;

describe('凭据存储', () => {
  beforeEach(() => {
    homeDir = mkdtempSync(join(tmpdir(), 'iconfont-sync-auth-'));
  });

  afterEach(() => {
    if (existsSync(homeDir)) {
      // 用例可能把目录改成只读，清理前先恢复
      chmodSync(homeDir, 0o700);
      rmSync(homeDir, { recursive: true, force: true });
    }
  });

  describe('凭据路径', () => {
    it('应位于用户主目录下的 .iconfont-sync/auth.json', () => {
      expect(getAuthPath(homeDir)).toBe(join(homeDir, '.iconfont-sync', 'auth.json'));
    });
  });

  describe('写入凭据', () => {
    it('应创建目录与文件，并写入 cookie 与写入时间', () => {
      const cookie = 'cna=abc; ctoken=def';
      const auth = writeAuth(cookie, homeDir);

      const filePath = getAuthPath(homeDir);
      expect(existsSync(filePath)).toBe(true);
      expect(auth.cookie).toBe(cookie);
      expect(auth.updatedAt).not.toBe('');

      const parsed = JSON.parse(readFileSync(filePath, 'utf-8'));
      expect(parsed.cookie).toBe(cookie);
      expect(parsed.updatedAt).toBe(auth.updatedAt);
    });

    it.skipIf(!SUPPORTS_MODE)('目录权限应为 700，文件权限应为 600', () => {
      writeAuth('cookie', homeDir);

      const dirMode = statSync(join(homeDir, '.iconfont-sync')).mode & 0o777;
      const fileMode = statSync(getAuthPath(homeDir)).mode & 0o777;

      expect(dirMode).toBe(0o700);
      expect(fileMode).toBe(0o600);
    });

    it.skipIf(!SUPPORTS_MODE)('覆盖已有凭据后权限仍为 600', () => {
      const filePath = getAuthPath(homeDir);
      writeAuth('first', homeDir);
      chmodSync(filePath, 0o644);

      writeAuth('second', homeDir);

      expect(statSync(filePath).mode & 0o777).toBe(0o600);
      expect(readAuth(homeDir)?.cookie).toBe('second');
    });

    it('目录不可写时应抛出包含路径的错误', () => {
      chmodSync(homeDir, 0o500);

      let error: unknown;
      try {
        writeAuth('cookie', homeDir);
      } catch (caught) {
        error = caught;
      }

      expect(error).toBeInstanceOf(SyncError);
      expect((error as SyncError).message).toContain(homeDir);
      expect((error as SyncError).hint).toContain('写入权限');
    });
  });

  describe('读取凭据', () => {
    it('文件不存在时应返回 undefined', () => {
      expect(readAuth(homeDir)).toBeUndefined();
    });

    it('文件内容损坏时应返回 undefined', () => {
      writeAuth('cookie', homeDir);
      writeFileSync(getAuthPath(homeDir), 'not a json', 'utf-8');

      expect(readAuth(homeDir)).toBeUndefined();
    });

    it('缺少 cookie 字段时应返回 undefined', () => {
      const filePath = getAuthPath(homeDir);
      writeAuth('cookie', homeDir);
      writeFileSync(filePath, JSON.stringify({ updatedAt: '2026-01-01T00:00:00.000Z' }), 'utf-8');

      expect(readAuth(homeDir)).toBeUndefined();
    });

    it('应读回已写入的凭据', () => {
      writeAuth('cna=abc', homeDir);

      expect(readAuth(homeDir)).toEqual({ cookie: 'cna=abc', updatedAt: expect.any(String) });
    });
  });
});
