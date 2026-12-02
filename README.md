# dsh-skill-manager

在 DeepSeek Harness（DSH）的 WebUI 设置中搜索并管理 Skills.sh 技能。

当前阶段为项目启动与接口验证。实现顺序、边界和验收条件见[实施规划](docs/implementation-plan.md)。

## 接口验证

在 PowerShell 中运行以下只读探针。它验证 Skills.sh 能返回关键词搜索结果，并能下载技能文件快照。

```powershell
.\scripts\probe-skills-sh.ps1
```
