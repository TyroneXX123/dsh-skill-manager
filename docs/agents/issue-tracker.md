# GitHub Issues 工作流

本仓库的任务和规格使用 GitHub Issues。发布 Issue 或 PR 前，在本地运行 `gh repo view --json nameWithOwner` 验证目标为 `TyroneXX123/dsh-skill-manager`。

- 创建任务时，用验收条件说明评审如何验证交付结果。有依赖时，用 GitHub 的原生依赖关系记录。规格与任务使用 GitHub 子 Issue 关联。
- 每项功能从 `main` 开分支，经 PR 合入。PR 描述记录相关 Issue、实测结果、使用的 AI 工具和模型，以及关键人工判断。
- 在以默认分支为目标的 PR 中，用 `Closes #编号` 关联已完成的任务。
- GitHub Issues 是需求入口。PR 用于评审实现。
