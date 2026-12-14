import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const {
  mockConfirm,
  mockIntro,
  mockOutro,
  mockCancel,
  mockLog,
  mockSpinner,
  mockText,
  mockIsCancel,
  mockReadAuth,
  mockWriteAuth,
  mockGetAuthPath,
  mockDownload,
  mockUnzip,
  mockBuildTypes,
} = vi.hoisted(() => ({
  mockConfirm: vi.fn<() => Promise<unknown>>(),
  mockIntro: vi.fn<() => void>(),
  mockOutro: vi.fn<() => void>(),
  mockCancel: vi.fn<(message: string) => void>(),
  mockLog: {
    warn: vi.fn<(message: string) => void>(),
    success: vi.fn<(message: string) => void>(),
    step: vi.fn<(message: string) => void>(),
    error: vi.fn<(message: string) => void>(),
    info: vi.fn<(message: string) => void>(),
  },
  mockSpinner: vi.fn<() => { start: () => void; stop: () => void }>(() => ({
    start: vi.fn<() => void>(),
    stop: vi.fn<() => void>(),
  })),
  mockText: vi.fn<() => Promise<unknown>>(),
  mockIsCancel: vi.fn<(value: unknown) => boolean>(() => false),
  mockReadAuth: vi.fn<() => { cookie: string; updatedAt: string } | undefined>(),
  mockWriteAuth: vi.fn<(cookie: string) => void>(),
  mockGetAuthPath: vi.fn<() => string>(() => '/fake/home/.iconfont-sync/auth.json'),
  mockDownload: vi.fn<() => Promise<{ buffer: Buffer; statusCode: number; contentType: string }>>(),
  mockUnzip: vi.fn<() => Promise<string>>(),
  mockBuildTypes: vi.fn<() => Promise<void>>(),
}));

vi.mock('@clack/prompts', () => ({
  intro: mockIntro,
  outro: mockOutro,
  confirm: mockConfirm,
  cancel: mockCancel,
  log: mockLog,
  spinner: mockSpinner,
  text: mockText,
  isCancel: mockIsCancel,
}));

vi.mock('../src/auth', () => ({
  getAuthPath: mockGetAuthPath,
  readAuth: mockReadAuth,
  writeAuth: mockWriteAuth,
}));

vi.mock('../src/download', () => ({
  download: mockDownload,
}));

vi.mock('../src/unzip', () => ({
  unzip: mockUnzip,
}));

vi.mock('../src/build', () => ({
  buildTypes: mockBuildTypes,
}));

import { SyncError } from '../src/errors';
import { runCommand } from '../src/cli';

const TEST_DIR = resolve(import.meta.dirname, '__fixtures_cli__');
const CONFIG_PATH = resolve(TEST_DIR, '.iconfont-sync.json');
const ICONFONT_JSON_PATH = resolve(TEST_DIR, 'iconfont.json');

const originalCwd = process.cwd;

/**
 * 写入配置文件
 *
 * @param extra - 追加字段
 */
function writeConfig(extra: Record<string, unknown> = {}): void {
  writeFileSync(
    CONFIG_PATH,
    JSON.stringify({
      projectId: '123',
      dest: TEST_DIR,
      typesFileName: 'types.ts',
      typesExportName: 'IconName',
      ...extra,
    }),
    'utf-8',
  );
}

/**
 * 标记当前为标准输入终端
 */
function stubTty(): void {
  Object.defineProperty(process.stdin, 'isTTY', { value: true, configurable: true });
}

describe('命令行模块', () => {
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

  beforeEach(() => {
    process.cwd = () => TEST_DIR;
    mockIsCancel.mockReturnValue(false);
    mockReadAuth.mockReturnValue({ cookie: 'saved-cookie', updatedAt: '' });
    mockDownload.mockResolvedValue({
      buffer: Buffer.from([0x50, 0x4b, 0x03, 0x04]),
      statusCode: 200,
      contentType: 'application/zip',
    });
    mockUnzip.mockResolvedValue(TEST_DIR);
    mockBuildTypes.mockResolvedValue(undefined);
  });

  afterEach(() => {
    process.cwd = originalCwd;
    Reflect.deleteProperty(process.stdin, 'isTTY');
    for (const file of [CONFIG_PATH, ICONFONT_JSON_PATH]) {
      if (existsSync(file)) {
        rmSync(file);
      }
    }
    vi.clearAllMocks();
  });

  describe('配置文件缺失', () => {
    it('确认后应生成默认配置', async () => {
      mockConfirm.mockResolvedValue(true);

      expect(await runCommand()).toBe(true);

      expect(mockConfirm).toHaveBeenCalledWith({
        message: '未找到配置文件，是否生成默认的 .iconfont-sync.json？',
      });
      expect(existsSync(CONFIG_PATH)).toBe(true);
      expect(mockDownload).not.toHaveBeenCalled();
    });

    it('拒绝时不应生成配置', async () => {
      mockConfirm.mockResolvedValue(false);

      expect(await runCommand()).toBe(true);

      expect(existsSync(CONFIG_PATH)).toBe(false);
    });

    it('取消时应终止操作', async () => {
      mockConfirm.mockResolvedValue(Symbol.for('clack.cancel'));
      mockIsCancel.mockReturnValue(true);

      expect(await runCommand()).toBe(true);

      expect(mockCancel).toHaveBeenCalledWith('操作已取消');
    });
  });

  describe('全量同步', () => {
    it('已有凭据时不应再次索取 Cookie', async () => {
      writeConfig();

      expect(await runCommand()).toBe(true);

      expect(mockText).not.toHaveBeenCalled();
      expect(mockDownload).toHaveBeenCalledTimes(1);
      expect(mockWriteAuth).not.toHaveBeenCalled();
      expect(mockUnzip).toHaveBeenCalledTimes(1);
      expect(mockBuildTypes).toHaveBeenCalledTimes(1);
      expect(mockOutro).toHaveBeenCalled();
    });

    it('缺少凭据时应索取并在下载成功后保存', async () => {
      writeConfig();
      mockReadAuth.mockReturnValue(undefined);
      stubTty();
      mockText.mockResolvedValue('typed-cookie');

      expect(await runCommand()).toBe(true);

      expect(mockText).toHaveBeenCalledTimes(1);
      expect(mockDownload).toHaveBeenCalledWith(expect.objectContaining({ headers: { Cookie: 'typed-cookie' } }));
      expect(mockWriteAuth).toHaveBeenCalledWith('typed-cookie');
      expect(mockLog.success).toHaveBeenCalledWith(expect.stringContaining('/fake/home/.iconfont-sync/auth.json'));
    });

    it('非交互式终端缺少凭据时应报错退出', async () => {
      writeConfig();
      mockReadAuth.mockReturnValue(undefined);

      expect(await runCommand()).toBe(false);

      expect(mockLog.error).toHaveBeenCalledWith('当前不是交互式终端，无法输入 Cookie');
      expect(mockDownload).not.toHaveBeenCalled();
    });

    it('取消输入 Cookie 时应终止且不下载', async () => {
      writeConfig();
      mockReadAuth.mockReturnValue(undefined);
      stubTty();
      mockText.mockResolvedValue(Symbol.for('clack.cancel'));
      mockIsCancel.mockReturnValue(true);

      expect(await runCommand()).toBe(true);

      expect(mockCancel).toHaveBeenCalledWith('操作已取消');
      expect(mockDownload).not.toHaveBeenCalled();
    });

    it('--login 应忽略已保存的凭据', async () => {
      writeConfig();
      stubTty();
      mockText.mockResolvedValue('fresh-cookie');

      expect(await runCommand(['--login'])).toBe(true);

      expect(mockText).toHaveBeenCalledTimes(1);
      expect(mockWriteAuth).toHaveBeenCalledWith('fresh-cookie');
    });

    it('配置中残留 cookie 字段时应提示并忽略', async () => {
      writeConfig({ cookie: 'legacy-cookie' });

      expect(await runCommand()).toBe(true);

      expect(mockLog.warn).toHaveBeenCalledWith(expect.stringContaining('cookie 字段已废弃'));
    });

    it('本地图标清单损坏时应降级为首次同步', async () => {
      writeConfig();
      writeFileSync(ICONFONT_JSON_PATH, 'not a json', 'utf-8');
      mockUnzip.mockImplementation(async () => {
        writeFileSync(ICONFONT_JSON_PATH, JSON.stringify({ glyphs: [] }), 'utf-8');
        return TEST_DIR;
      });

      expect(await runCommand()).toBe(true);

      expect(mockLog.warn).toHaveBeenCalledWith(expect.stringContaining('图标清单不是合法 JSON'));
      expect(mockLog.info).toHaveBeenCalledWith('首次同步，共 0 个图标');
    });
  });

  describe('凭据失效重试', () => {
    it('已保存凭据失效时应重新索取一次', async () => {
      writeConfig();
      stubTty();
      mockText.mockResolvedValue('new-cookie');
      mockDownload
        .mockRejectedValueOnce(new SyncError('会话已失效', 'session-expired'))
        .mockResolvedValueOnce({ buffer: Buffer.from([0x50, 0x4b, 0x03, 0x04]), statusCode: 200, contentType: '' });

      expect(await runCommand()).toBe(true);

      expect(mockDownload).toHaveBeenCalledTimes(2);
      expect(mockText).toHaveBeenCalledTimes(1);
      expect(mockWriteAuth).toHaveBeenCalledWith('new-cookie');
      expect(mockLog.warn).toHaveBeenCalledWith('凭据已失效，需要重新提供 Cookie');
    });

    it('新凭据仍然失效时应报错且不保存', async () => {
      writeConfig();
      stubTty();
      mockText.mockResolvedValue('new-cookie');
      mockDownload.mockRejectedValue(new SyncError('会话已失效', 'session-expired'));

      expect(await runCommand()).toBe(false);

      expect(mockDownload).toHaveBeenCalledTimes(2);
      expect(mockText).toHaveBeenCalledTimes(1);
      expect(mockWriteAuth).not.toHaveBeenCalled();
      expect(mockLog.error).toHaveBeenCalledWith('新提供的 Cookie 仍然无效');
      expect(mockUnzip).not.toHaveBeenCalled();
    });

    it('非会话失效的错误不应重试', async () => {
      writeConfig();
      mockDownload.mockRejectedValue(new SyncError('下载失败，状态码: 500', 'invalid-package'));

      expect(await runCommand()).toBe(false);

      expect(mockDownload).toHaveBeenCalledTimes(1);
      expect(mockText).not.toHaveBeenCalled();
      expect(mockLog.error).toHaveBeenCalledWith('下载失败，状态码: 500');
    });
  });
});
