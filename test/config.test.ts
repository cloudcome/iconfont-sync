import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { defaultOptions, generateConfig, loadConfig } from '../src/config';
import { SyncError } from '../src/errors';

const TEST_DIR = resolve(import.meta.dirname, '__fixtures_config__');
const CONFIG_FILE = resolve(TEST_DIR, '.iconfont-sync.json');
const SCHEMA_FILE = resolve(import.meta.dirname, '../schema.json');

describe('配置模块', () => {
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

  describe('默认配置项', () => {
    it('应包含所有可配置字段', () => {
      expect(defaultOptions).toHaveProperty('projectId');
      expect(defaultOptions).toHaveProperty('dest');
      expect(defaultOptions).toHaveProperty('typesFileName');
      expect(defaultOptions).toHaveProperty('typesExportName');
    });

    it('不应包含凭据字段', () => {
      expect(defaultOptions).not.toHaveProperty('cookie');
    });

    it('projectId 默认为空字符串', () => {
      expect(defaultOptions.projectId).toBe('');
    });
  });

  describe('生成配置文件', () => {
    it('应生成只含 schema 与 projectId 的文件', () => {
      generateConfig(TEST_DIR);

      expect(existsSync(CONFIG_FILE)).toBe(true);

      const parsed = JSON.parse(readFileSync(CONFIG_FILE, 'utf-8'));

      expect(parsed.$schema).toBe('node_modules/iconfont-sync/schema.json');
      expect(parsed.projectId).toBe(defaultOptions.projectId);
      expect(parsed).not.toHaveProperty('cookie');
    });

    it('应覆盖已存在的配置文件', () => {
      writeFileSync(CONFIG_FILE, JSON.stringify({ cookie: 'old' }), 'utf-8');

      generateConfig(TEST_DIR);

      const parsed = JSON.parse(readFileSync(CONFIG_FILE, 'utf-8'));

      expect(parsed).not.toHaveProperty('cookie');
    });
  });

  describe('加载配置文件', () => {
    it('应加载配置并与默认值合并', () => {
      writeFileSync(CONFIG_FILE, JSON.stringify({ projectId: '123' }), 'utf-8');

      const config = loadConfig(CONFIG_FILE);

      expect(config.projectId).toBe('123');
      expect(config.dest).toBe(defaultOptions.dest);
      expect(config.typesFileName).toBe(defaultOptions.typesFileName);
      expect(config.typesExportName).toBe(defaultOptions.typesExportName);
    });

    it('空字段应使用默认值', () => {
      writeFileSync(CONFIG_FILE, JSON.stringify({ dest: '', typesFileName: '' }), 'utf-8');

      const config = loadConfig(CONFIG_FILE);

      expect(config.projectId).toBe(defaultOptions.projectId);
      expect(config.dest).toBe(defaultOptions.dest);
      expect(config.typesFileName).toBe(defaultOptions.typesFileName);
    });

    it('配置文件不存在时应抛出包含路径的错误', () => {
      if (existsSync(CONFIG_FILE)) {
        rmSync(CONFIG_FILE);
      }

      let error: unknown;
      try {
        loadConfig(CONFIG_FILE);
      } catch (caught) {
        error = caught;
      }

      expect(error).toBeInstanceOf(SyncError);
      expect((error as SyncError).message).toBe(`未找到配置文件：${CONFIG_FILE}`);
      expect((error as SyncError).hint).toContain('不会向父目录搜索');
    });

    it('JSON 非法时应指出文件路径', () => {
      writeFileSync(CONFIG_FILE, '{ "projectId": ', 'utf-8');

      expect(() => loadConfig(CONFIG_FILE)).toThrow(`解析配置文件失败：${CONFIG_FILE}`);
    });

    it('内容不是对象时应报错', () => {
      writeFileSync(CONFIG_FILE, '[]', 'utf-8');

      expect(() => loadConfig(CONFIG_FILE)).toThrow('必须是 JSON 对象');
    });

    it('字段类型不符时应指明字段名与路径', () => {
      writeFileSync(CONFIG_FILE, JSON.stringify({ projectId: 123 }), 'utf-8');

      expect(() => loadConfig(CONFIG_FILE)).toThrow(`配置字段 projectId 应为字符串，实际是 number（${CONFIG_FILE}）`);
    });

    it('projectId 为数字时应提示加引号', () => {
      writeFileSync(CONFIG_FILE, JSON.stringify({ projectId: 123 }), 'utf-8');

      let error: unknown;
      try {
        loadConfig(CONFIG_FILE);
      } catch (caught) {
        error = caught;
      }

      expect((error as SyncError).hint).toContain('"projectId": "1234567"');
    });

    it('typesExportName 不是合法标识符时应报错', () => {
      writeFileSync(CONFIG_FILE, JSON.stringify({ projectId: '1', typesExportName: '2Icons' }), 'utf-8');

      expect(() => loadConfig(CONFIG_FILE)).toThrow('typesExportName 不是合法的 TypeScript 标识符');
    });

    it('残留 cookie 字段时应忽略并给出提示', () => {
      writeFileSync(CONFIG_FILE, JSON.stringify({ projectId: '1', cookie: 'cna=abc' }), 'utf-8');
      const warn = vi.fn<(message: string) => void>();

      const config = loadConfig(CONFIG_FILE, warn);

      expect(config).not.toHaveProperty('cookie');
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn.mock.calls[0][0]).toContain('.iconfont-sync/auth.json');
    });
  });

  describe('schema 与默认配置', () => {
    it('字段列表应与 defaultOptions 保持一致', () => {
      interface SchemaProperty {
        deprecated?: boolean;
      }
      const schema = JSON.parse(readFileSync(SCHEMA_FILE, 'utf-8')) as {
        properties: Record<string, SchemaProperty>;
        required: string[];
      };

      const configuredKeys = Object.entries(schema.properties)
        // $schema 是编辑器指引，cookie 是保留的废弃字段
        .filter(([key, value]) => key !== '$schema' && !value.deprecated)
        .map(([key]) => key)
        .sort();

      expect(configuredKeys).toEqual(Object.keys(defaultOptions).sort());
      expect(schema.required).toEqual(['projectId']);
    });
  });
});
