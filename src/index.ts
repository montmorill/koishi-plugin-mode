import type { Context, Session } from 'koishi'
import { Argv, h, Schema } from 'koishi'
import enUS from './locales/en-US.yml'
import zhCN from './locales/zh-CN.yml'

export const name = 'mode'

export const inject = ['koishi']

export interface Config {
  exitWords: string[]
}

export const Config: Schema<Config> = Schema.object({
  exitWords: Schema.array(Schema.string()).description('退出模式的指令名。').default(['exit', 'off']),
})

export function apply(ctx: Context, config: Config) {
  ctx.i18n.define('en-US', enUS)
  ctx.i18n.define('zh-CN', zhCN)

  // 每个用户（按平台 + 频道 + 用户区分）所处的模式，值为指令模板。
  const modes = new Map<string, string>()

  // 与 attach 阶段一致地去掉命令前缀。
  function stripPrefix(session: Session) {
    let content = session.stripped.content
    const value = session.resolve(ctx.koishi.config.prefix)
    const prefixes = (Array.isArray(value) ? value : [value || ''])
      .map(source => h.escape(source))
      .sort()
      .reverse()
    for (const prefix of prefixes) {
      if (!content.startsWith(prefix)) continue
      content = content.slice(prefix.length)
      break
    }
    return content
  }

  ctx.command('mode [template:rawtext]')
    .option('exit', '-x, --exit')
    .action(({ session, options = {} }, template) => {
      if (!session)
        return
      const key = session.fid

      if (options.exit) {
        modes.delete(key)
        return session.text('.exited')
      }

      const content = template?.trim()
      if (!content) {
        const current = modes.get(key)
        return current
          ? session.text('.current', { target: current })
          : session.text('.inactive')
      }

      if (config.exitWords.includes(content.toLowerCase())) {
        modes.delete(key)
        return session.text('.exited')
      }

      const name = Argv.parse(content).tokens?.[0]?.content
      const command = name && ctx.$commander.resolve(name, session)
      if (!command)
        return session.text('.not-found', { name: name || content })
      if (command.name === 'mode')
        return session.text('.invalid')

      modes.set(key, content)
      return session.text('.entered', { target: content })
    })

  ctx.middleware(async (session, next) => {
    const template = modes.get(session.fid)
    if (!template || !session.content)
      return next()

    // 允许随时通过 mode 指令退出或切换模式。
    const content = stripPrefix(session)
    const first = Argv.parse(content).tokens?.[0]?.content
    if (first === 'mode')
      return next()

    return session.execute(`${template} ${content}`, true)
  }, true)
}
