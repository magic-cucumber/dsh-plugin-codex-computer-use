import { randomUUID } from 'node:crypto'

export const name = 'computer-use-command'
export const inject = ['commands', 'chatgptComputerUse']

export function apply(ctx) {
  ctx.commands.register({
    name: 'computer-use',
    description: 'Use this computer for one task / 仅本轮操控电脑',
    input: { hint: '<task>', attachments: true },
    async handler(invocation) {
      const task = invocation.rawInput.trim()
      const attachments = invocation.attachments ?? []
      if (!task) return {
        kind: attachments.length ? 'error' : 'success',
        text: '用法 / Usage: /computer-use <任务 task>\n例如 /computer-use 查看日历里今天的安排',
      }
      try {
        await ctx.chatgptComputerUse.submit(invocation, {
          id: randomUUID(),
          role: 'user',
          source: { kind: 'user' },
          content: [...attachments, { type: 'text', text: '/computer-use ' + task }],
        })
        return { kind: 'success', text: '已提交本轮电脑操控任务。' }
      } catch (error) {
        return { kind: 'error', text: 'Computer use: ' + (error?.message ?? String(error)) }
      }
    },
  })
}
