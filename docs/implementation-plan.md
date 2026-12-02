# DSH 技能管理插件实施规划

## 范围和验收

评审从 GitHub 安装插件后，可在 DSH WebUI 的设置中搜索、安装、查看、更新和卸载 Skills.sh 技能。搜索结果展示名称、简介、来源、安装量和详情页链接。评审还应能从 DSH 自身的技能入口找到新安装的技能。

管理范围先采用插件自身安装并记录来源的用户级技能。使用 DSH 运行时解析的技能根目录，技能文件、管理记录和替换过程中的暂存内容都写在该目录内。覆盖、更新和卸载由用户确认。取消或更新失败时，原有安装保持可用。

## 实施顺序

| 阶段 | 工作 | 验收 |
| --- | --- | --- |
| 1. 启动与接口验证 | 安装 Matt Pocock Skills，配置 GitHub Issues。验证 Skills.sh 搜索与文件快照、DSH 插件打包及设置扩展点。 | 固定测试用的 DSH 版本。可以用命令重现在线接口验证，并在 DSH 中看到最小设置页。 |
| 2. 搜索与预览 | 在设置页提供搜索、结果展示及详情。由 Host 访问 Skills.sh，从快照读取技能简介。 | 分别验证加载、无结果、网络异常和快照不可用。旧搜索请求的结果不会覆盖新搜索。 |
| 3. 安装与列表 | 校验快照，写入完整技能目录并记录 Skills.sh 标识和内容版本。加入本机列表与覆盖确认。 | 真实 DSH 找得到已安装技能。重复安装、同名技能和已有手动安装均按明确规则处理。 |
| 4. 更新与卸载 | 按来源重新读取快照并比较内容版本。确认后更新或卸载，保留更新失败时的旧版本。 | 测试无更新、有更新、取消确认、来源失效、写入失败及文件路径边界。 |
| 5. 打包与交付 | 从干净 DSH 环境执行 GitHub 安装，验证全流程，补齐 README、公开 Issue、PR 和演示。 | 构建、类型检查和测试通过。评审可用 README 首页命令复现，视频覆盖题面的演示项。 |

每个功能用 GitHub Issue 记录验收标准和关键决定，经分支和关联 PR 提交。PR 记录测试结果、AI 工具及模型、人工判断。当前以阶段划分草拟 Issue，正式编号以目标仓库为准。

## 接口验证

- npm 的 `latest` 标签目前为 DSH `0.2.2-rc.5`。以此作为首轮验收基线，后续使用实际测试版本记录兼容性。
- 匿名直连 Skills.sh 的 `/api/v1/skills/search` 和 v1 详情接口均返回 `401 authentication_required`。同站的 `/api/search` 和 `/api/download` 可匿名访问，首轮实现将其隔离在 Skills.sh 客户端。实测无匹配的查询返回 `200` 和空列表，缺失快照返回 `404`。两个可用快照分别返回 1 个和 76 个文件。
- 首次安装以技能快照为单位，包括 `SKILL.md` 和同目录资源。准备新文件并校验成功后，再提交到最终目录。更新以实际安装快照的内容版本比较，同一技能的本机操作需要串行。
- DSH 设置页采用宿主的 `settings.section` 扩展点，浏览器负责交互，Host 负责网络访问和文件操作。最小探针通过 `dsh plugin --profile web add` 安装后，DSH 配置识别该插件，实际启动页声明了插件模块且该模块返回 `200`。设置页点击及安装后的技能目录刷新仍需在浏览器验证。
- 已在本地按项目安装 Matt Pocock Skills，使用上游提交 `fe3b143d813e0d9f0b22531e4e4c5f239745d643`，选择 GitHub Issues 作为跟踪器。

## 资料

- [Noumena 公开题面](https://github.com/Noumena-Marketing-AI/interview-exams/blob/main/exams/intern-dsh-skill-plugin.md)
- [DSH 插件打包](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/user/develop/basic/publish.md)
- [DSH 设置扩展点](https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/client/ui-settings/README.zh.md)
- [Skills.sh API 文档](https://www.skills.sh/docs/api)
- [Skills CLI 搜索](https://github.com/vercel-labs/skills/blob/main/src/find.ts)和[快照下载实现](https://github.com/vercel-labs/skills/blob/main/src/blob.ts)
