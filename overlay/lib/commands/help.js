import { chunkMarkdownText } from "../transport/chunker.js";
import { PLUGIN_VERSION } from "../shared/index.js";
/**
 * /bot-help — 纯文本指令清单（按配置的前缀显示，默认点）
 */
export function helpCommand({ config }, allCommands) {
    return {
        name: 'bot-help',
        category: 'qqbot',
        scope: 'all',
        description: '查看所有指令',
        handler: async (cmdCtx) => {
            const prefix = String(config.commandPrefix ?? '.').trim() || '.';
            const lines = [`QQ 机器人指令（前缀 ${prefix}）`, ''];
            const render = (command) => {
                const names = Array.isArray(command.name) ? command.name : [command.name];
                const primary = `${prefix}${names[0]}`;
                const aliases = names.length > 1
                    ? ` (${names.slice(1).map((n) => `${prefix}${n}`).join(', ')})`
                    : '';
                const scope = command.scope === 'c2c' ? ' [私聊]' : command.scope === 'group' ? ' [群聊]' : '';
                return `${primary}${aliases}${scope} - ${command.description ?? ''}`;
            };
            const list = allCommands();
            const agent = list.filter((c) => c.category === 'agent');
            const qqbot = list.filter((c) => c.category !== 'agent');
            if (agent.length > 0) {
                lines.push('通用能力：', ...agent.map(render), '');
            }
            if (qqbot.length > 0) {
                lines.push('插件内置：', ...qqbot.map(render), '');
            }
            lines.push('审批回复：', `${prefix}允许 / ${prefix}拒绝`);
            lines.push('', `dsh-qqbot v${PLUGIN_VERSION}`);
            for (const chunk of chunkMarkdownText(lines.join('\n'), config.textChunkLimit ?? 4500)) {
                await cmdCtx.bot.sendText(cmdCtx.replyTarget, chunk);
            }
            return { kind: 'noop' };
        },
    };
}
