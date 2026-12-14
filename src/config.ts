import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { getAuthPath } from './auth';
import { SyncError, toErrorMessage } from './errors';

/** 配置文件名称 */
export const CONFIG_FILE_NAME = '.iconfont-sync.json';

/** 配置文件内指向 JSON Schema 的元数据字段 */
const SCHEMA_FIELD = '$schema';

/** schema.json 在包内的相对路径 */
const SCHEMA_PATH = 'node_modules/iconfont-sync/schema.json';

/** 合法的 TypeScript 标识符 */
const IDENTIFIER_PATTERN = /^[A-Za-z_$][\w$]*$/;

/**
 * iconfont-sync 配置选项
 *
 * 不含凭据：Cookie 保存在用户主目录下，见 {@link getAuthPath}。
 */
export type Options = {
  /**
   * iconfont 项目 ID
   */
  projectId: string;
  /**
   * 图标文件输出目标目录，默认 "src/assets/iconfont"
   */
  dest?: string;
  /**
   * 生成的 TypeScript 类型文件名，默认 "types.ts"
   */
  typesFileName?: string;
  /**
   * 生成的类型导出名称，默认 "IconName"
   */
  typesExportName?: string;
};

/**
 * 所有字段均为必填的 Options 版本
 * 由 Required<Options> 推导而来，用于内部处理时确保所有字段已填充默认值
 */
export type OptionsStrict = Required<Options>;

/**
 * 默认配置项
 *
 * 当配置文件中缺失某字段时，以此默认值填充。
 * projectId 默认为空字符串，运行时会再向用户索取。
 */
export const defaultOptions: OptionsStrict = {
  projectId: '',
  dest: 'src/assets/iconfont',
  typesFileName: 'types.ts',
  typesExportName: 'IconName',
};

/**
 * 加载并解析 .iconfont-sync.json 配置文件
 *
 * 只在指定路径（或当前工作目录）读取，不向父目录查找；
 * 缺失的字段用 defaultOptions 中的默认值填充。
 *
 * @param configPath - 配置文件路径，不传则默认读取当前目录下的 .iconfont-sync.json
 * @param warn - 非致命问题的回调，例如配置里残留了已废弃的 cookie 字段
 * @returns 填充默认值后的完整配置对象
 * @throws {SyncError} 文件不存在、JSON 非法、字段类型不符或 typesExportName 不是合法标识符时抛出
 */
export function loadConfig(configPath?: string, warn?: (message: string) => void): OptionsStrict {
  const filePath = configPath || resolve(process.cwd(), CONFIG_FILE_NAME);

  if (!existsSync(filePath)) {
    throw new SyncError(
      `未找到配置文件：${filePath}`,
      'invalid-input',
      '本工具只在当前工作目录查找配置，不会向父目录搜索',
    );
  }

  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(filePath, 'utf-8'));
  } catch (error) {
    throw new SyncError(`解析配置文件失败：${filePath}`, 'invalid-input', toErrorMessage(error));
  }

  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new SyncError(`配置文件内容必须是 JSON 对象：${filePath}`, 'invalid-input');
  }

  const data = raw as Record<string, unknown>;

  if ('cookie' in data) {
    warn?.(`配置中的 cookie 字段已废弃，本工具会忽略它；凭据现在保存在 ${getAuthPath()}`);
  }

  const projectId = readString(data, 'projectId', filePath) ?? defaultOptions.projectId;
  const dest = readString(data, 'dest', filePath) || defaultOptions.dest;
  const typesFileName = readString(data, 'typesFileName', filePath) || defaultOptions.typesFileName;
  const typesExportName = readString(data, 'typesExportName', filePath) || defaultOptions.typesExportName;

  if (!IDENTIFIER_PATTERN.test(typesExportName)) {
    throw new SyncError(
      `配置字段 typesExportName 不是合法的 TypeScript 标识符：「${typesExportName}」（${filePath}）`,
      'invalid-input',
      '请改为以字母、下划线或 $ 开头，且只包含字母、数字、下划线或 $ 的名称',
    );
  }

  return { projectId, dest, typesFileName, typesExportName };
}

/**
 * 生成 .iconfont-sync.json 配置文件
 *
 * 只写入 schema 指引与 projectId 占位，不生成任何凭据字段。
 *
 * @param dirname - 配置文件写入目录
 */
export function generateConfig(dirname: string): void {
  const filePath = resolve(dirname, CONFIG_FILE_NAME);
  writeFileSync(
    filePath,
    `${JSON.stringify(
      {
        [SCHEMA_FIELD]: SCHEMA_PATH,
        projectId: defaultOptions.projectId,
      },
      null,
      2,
    )}\n`,
    'utf-8',
  );
}

/**
 * 读取字符串字段
 *
 * 缺失与 null 视为"未配置"，交由默认值处理；其他类型直接报错，
 * 避免数字 projectId 之类的值一路传到 URL 拼接或路径解析里。
 *
 * @param data - 解析后的配置对象
 * @param field - 字段名
 * @param filePath - 配置文件路径，用于错误提示
 * @returns 字段值；未配置时返回 undefined
 * @throws {SyncError} 字段存在但不是字符串时抛出
 */
function readString(data: Record<string, unknown>, field: keyof Options, filePath: string): string | undefined {
  const value = data[field];

  if (value === undefined || value === null) {
    return undefined;
  }

  if (typeof value !== 'string') {
    throw new SyncError(
      `配置字段 ${field} 应为字符串，实际是 ${typeof value}（${filePath}）`,
      'invalid-input',
      field === 'projectId' ? '数字也要写成字符串，例如 "projectId": "1234567"' : `请把 ${field} 改成字符串`,
    );
  }

  return value;
}
