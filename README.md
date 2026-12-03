# dsh-skill-manager

在 DeepSeek Harness（DSH）的 WebUI 设置中搜索并管理 Skills.sh 技能。

在 WebUI 设置中搜索、预览和安装 Skills.sh 技能，并检查、应用更新或卸载由插件管理的本机技能。实现顺序、边界和验收条件见[实施规划](docs/implementation-plan.md)。

## 安装

在 DSH `0.2.2-rc.5` 环境中执行以下命令，随后启动或重启 `dsh web`，在 **设置 → 技能管理** 搜索技能。

```shell
dsh plugin --profile web add github:TyroneXX123/dsh-skill-manager
```

插件写入 DSH 用户目录下的 `skills/`。安装后可在 DSH 输入框的 `/` 菜单使用技能。已有会话如果仍显示缓存目录，可以刷新页面或在新会话查找。

## 开发

使用 Node.js 24 和 npm。GitHub 安装读取已构建的插件产物。修改源码后运行构建并提交更新后的 `dist/`。

```shell
npm ci
npm run build
npm run typecheck
npm test
```

实测环境、端到端结果和演示流程见[验收记录](docs/verification.md)。

功能演示为 3 分 05 秒，包含 GitHub 安装、WebUI 搜索、本机安装、DSH 技能发现、更新、卸载和测试结果。 [下载演示视频](https://github.com/TyroneXX123/dsh-skill-manager/releases/download/v0.1.0/dsh-skill-manager-demo.mp4)

## 接口验证

在 PowerShell 中运行以下只读探针。它验证 Skills.sh 能返回关键词搜索结果，并能下载技能文件快照。

```powershell
.\scripts\probe-skills-sh.ps1
```
