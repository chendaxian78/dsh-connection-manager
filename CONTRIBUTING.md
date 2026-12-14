# 贡献指南

## 环境

- Node.js `>= 24.9`（开发验证用 24.23.0）
- DSH `0.2.2-rc.5`
- 不需要数据库、外部服务或构建工具

## 开发与测试

```bash
git clone https://github.com/chendaxian78/dsh-connection-manager.git
cd dsh-connection-manager
npm test
```

测试使用 Node 内置 `node:test`，当前 28 个用例。新增行为请同时补测试，不要只改 UI。

## 本地装载

```bash
npm pack
npx -y @deepseek-ai/dsh@0.2.2-rc.5 plugin --profile <profile> add ./dsh-connection-manager-0.6.0.tgz
npx -y @deepseek-ai/dsh@0.2.2-rc.5 --profile <profile> --port 3099 --no-open
```

行 id 固定为 `plugin-console`，不要改成 `plugin-manager`；`dsh-base` 已占用后者，重复会导致 profile 起不来。

## 提交

- 从 `main` 切分支：`feat/<简述>`、`fix/<简述>`、`docs/<简述>`、`chore/<简述>`。
- 提交信息用 Conventional Commits：`feat(ui): add grid layout`。
- 一个提交只做一件事；不要提交 `*.tgz`、`.opensource/`、日志和本地 profile。
- UI 改动请附「列表」与「网格」两张截图，注明 DSH 与 Node 版本。

## PR

- 描述写清：动机、改动、验证命令与结果。
- 需要跑 `npm test`，28/28 通过。
- 不新增运行时依赖，除非先在 Issue 里说明必要性。
- 不接管官方 Plugins 页的安装/发现流程；本插件只做已安装对象的管理。

## 行为边界

- 用户层与系统层必须分开，系统对象默认只读。
- 插件写操作走官方 `PluginManager`；技能停用是目录移动，不是官方 API。
- 不伪造市场数据、下载量或兼容性声明。
