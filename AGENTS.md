- [全局规范](~/.config/agents/AGENTS.md)
- [用户文档](./README.md)
- [开发规范](./CONTRIBUTING.md)

## 提交要求

- 及时提交：每完成一个可独立验证的小节（一个功能点、一处修复、一份文档修订），并在 `pnpm lint`、`pnpm test` 通过后，立即按 Conventional Commits 规范提交，不要攒到任务末尾一次性提交。
- 分开提交：代码、测试、文档等不同类型的改动分别提交，保证每个 commit 只做一件事。
- 提交前核对 `git status`，不要把与本任务无关的工作区改动或临时产物带入提交。
- 未经明确要求不要 `git push`；不使用 `--no-verify` 跳过校验；不对主分支强推。
