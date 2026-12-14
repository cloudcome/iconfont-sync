/**
 * 同步过程中的可预期错误
 *
 * 与编程错误区分：`message` 面向用户，`hint` 给出下一步动作，
 * `kind` 供调用方决定是否重试。
 */
export type SyncErrorKind =
  /** 凭据失效，重新索取 Cookie 后可重试 */
  | 'session-expired'
  /** 图标包无法使用：不是 zip、解压失败、结构异常 */
  | 'invalid-package'
  /** 配置或本地文件不合法 */
  | 'invalid-input';

/**
 * 带处置提示的错误
 */
export class SyncError extends Error {
  /** 错误分类，决定调用方能否重试 */
  readonly kind: SyncErrorKind;

  /** 面向用户的下一步提示 */
  readonly hint: string | undefined;

  constructor(message: string, kind: SyncErrorKind = 'invalid-input', hint?: string) {
    super(message);
    this.name = 'SyncError';
    this.kind = kind;
    this.hint = hint;
  }
}

/**
 * 取出错误的可读描述
 *
 * @param error - 任意抛出物
 * @returns 错误消息
 */
export function toErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
