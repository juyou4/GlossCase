import type { Entry } from '../model'

// Reading guides and prompts prepared for this shelf. These are not article snapshots.
const shelf = [
  [
    'OpenAI',
    '智能体工程',
    'Symphony：编排 Codex 的开源规范',
    'An open-source spec for Codex orchestration: Symphony',
    'https://openai.com/index/open-source-codex-orchestration-symphony/',
    '当多个编码智能体同时运行，最稀缺的资源逐渐变成了人的注意力。Symphony 把任务看板和代码仓库接起来，让工程师能把精力放在定义任务与判断结果上。',
    '如果两个智能体都说完成了任务，我应该去哪里核对它们的验收证据？',
  ],
  [
    'Anthropic',
    '智能体工程',
    '如何让智能体在长任务中保持进度',
    'Effective harnesses for long-running agents',
    'https://www.anthropic.com/research/effective-harnesses-for-long-running-agents',
    '一次对话能装下的上下文有限，项目却经常要做上好几天。读这篇时，可以跟着一个任务从初始化、执行、测试，一直走到下一次交接。',
    '新会话如何确认上一轮真正完成了什么？哪些证据要留在代码库里？',
  ],
  [
    'Cursor',
    '智能体工程',
    '让自主编码智能体持续运行',
    'Scaling long-running autonomous coding',
    'https://cursor.com/blog/scaling-agents',
    '把一个大任务分给多个智能体后，谁来规划，谁来实现，谁来决定工作已经结束？这三个问题适合与 Symphony 对照阅读。',
    '规划者与工作者分别可以修改哪些状态？角色冲突如何解决？',
  ],
  [
    'Google Cloud',
    '工程实践',
    '设计更好的循环：多智能体编程的可靠护栏',
    'Designing Better Loops: How to Build Reliable Guardrails for Multi-Agent Coding',
    'https://cloud.google.com/blog/topics/developers-practitioners/designing-better-loops-how-to-build-reliable-guardrails-for-multi-agent-coding',
    '从一次验证失败开始，沿着反馈如何返回给执行者、谁能提出修改、怎样避免重复犯错这条线索阅读。',
    '自测和独立验收分别有哪些盲区？',
  ],
  [
    'OpenAI',
    '工程实践',
    'Harness Engineering：在智能体优先的世界里使用 Codex',
    'Harness engineering: leveraging Codex in an agent-first world',
    'https://openai.com/index/harness-engineering/',
    '如果人把更多编码工作交给智能体，工程团队应该如何建设可读的仓库和可重复的验证环境？',
    '哪些约束更适合写进文档，哪些应该由工具自动检查？',
  ],
  [
    'Simon Willison',
    '工程实践',
    '当编码智能体开始自己做手工测试',
    'Agentic manual testing',
    'https://simonwillison.net/guides/agentic-engineering-patterns/agentic-manual-testing/',
    '读这一篇时可以挑一个自己做过的小功能，比较测试用例通过与实际打开产品操作一遍，分别能发现什么。',
    '怎样给关闭窗口后还要运行的功能设计一次可复查的实际测试？',
  ],
  [
    'Anthropic',
    '研究观察',
    '多智能体治理中的政治经济学',
    'The political economy of multi-agent governance',
    'https://www.anthropic.com/research/multi-agent-governance',
    '当后来的智能体沿用前人的选择，局部决策也可能积累成一条长期规则。留意实验是怎样区分这些机制的。',
    '哪些发现有对照组支持？哪些仍然只是解释？',
  ],
  [
    'Addy Osmani',
    '研究观察',
    '编排的隐形成本',
    'The Orchestration Tax',
    'https://addyosmani.com/blog/orchestration-tax/',
    '从排队等待评审和合并的时间出发，重新衡量团队可以同时承担多少工作。',
    '当审核开始排队，再开一个智能体能缩短交付时间吗？',
  ],
  [
    'Google DORA',
    '工程实践',
    '限制同时进行的工作',
    'Work in process limits',
    'https://dora.dev/capabilities/wip-limits/',
    '把已经开工的任务和真正交付的变更对照，找出积压最严重的环节。',
    '如果评审很慢，在制品上限该设在哪一步？',
  ],
  [
    'Google Developers',
    '工程实践',
    'Conductor 的自动化审查',
    'Conductor Update: Introducing Automated Reviews',
    'https://developers.googleblog.com/conductor-update-introducing-automated-reviews/',
    '从审查所能看到的信息入手，思考在什么情况下仍然需要实际运行产品。',
    '审查者依据哪些材料给出反馈？',
  ],
  [
    'Anthropic',
    '研究观察',
    '从 Anthropic 的智能体扩展实践中寻找证据',
    'Evidence from scaling agents at Anthropic',
    'https://www.anthropic.com/institute/scaling-agents',
    '这篇适合带着指标问题来读。记录作者观察到了哪些变化，再检查这些现象能说明多大范围的问题。',
    '文章中实际测量了什么？它们足以支持生产效率提高的结论吗？',
  ],
  [
    'Mitchell Hashimoto',
    '研究观察',
    '我的 AI 使用之旅',
    'My AI Adoption Journey',
    'https://mitchellh.com/writing/my-ai-adoption-journey',
    '把作者的习惯放进一次真实的编程任务里，看看什么最值得带进自己的工作流。',
    '哪些做法可以从偶尔尝试变成可重复的工程习惯？',
  ],
  [
    'Google DORA',
    '工程实践',
    '以小批量交付软件',
    'Working in small batches',
    'https://dora.dev/capabilities/working-in-small-batches/',
    '以一个真实用户动作作为拆分工作的起点，检查每次变更能带来什么可以被看见或验证的结果。',
    '怎样把一个跨窗口保存设置的功能拆成可交付的小批次？',
  ],
]
export const starter: Entry[] = shelf
  .map(([site, folder, title, subtitle, url, summary, prompt]) => ({
    site,
    folder,
    title,
    subtitle,
    url,
    summary,
    prompt,
  }))
  .reverse()

export function guide(url: string) {
  if (url === shelf[0][4])
    return [
      '## 从对话到任务看板',
      '想象你手上有十个正在处理的问题。每切换一个聊天窗口，都要重新确认进度、补充背景、判断能不能继续。这些零碎的协调工作，很快会占满整个下午。',
      'Symphony 让任务本身成为协作的起点。符合条件的工单会被分配给智能体，在独立工作区中运行。人可以沿着工单查看产物，决定接受、打回或继续追问。',
      '## 阅读时可以关注的三个细节',
      '一个工单在什么条件下才会被执行？工作区如何隔离并在重试时保留必要的上下文？一旦执行者声称任务完成，验收者还能看到哪些独立证据？',
    ].join('\n\n')
  return ''
}
