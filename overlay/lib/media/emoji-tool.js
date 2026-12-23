/**
 * 内置 qqbot_send_emoji 工具 — 发送一张本地表情图（QQ 群/单聊不支持文本内嵌系统表情）。
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { PLUGIN_HOME } from '../shared/dirs.js';

export const SEND_EMOJI_TOOL_NAME = 'qqbot_send_emoji';
const EMOJI_DIR = join(PLUGIN_HOME, 'media', 'emoji');
const EMOJI = {
    happy: '开心',
    angry: '生气',
    sleepy: '困了',
    confused: '疑惑',
    speechless: '无语',
    cry: '哭了',
    ok: '好的',
    love: '喜欢',
};

function currentTarget(agent, manager, targets) {
    const agentId = agent?.id;
    if (targets !== undefined && typeof agentId === 'string' && agentId !== '') {
        return targets.targetFor(agentId);
    }
    return manager.findByAgent(agent)?.replyTarget;
}

export function registerSendEmojiTool(ctx, bot, manager, config, logger, targets) {
    let tools;
    try {
        tools = ctx.get('tools');
    }
    catch {
        tools = undefined;
    }
    if (!tools?.register) {
        logger.warn('im-qqbot: tools 服务不可用，qqbot_send_emoji 工具未注册');
        return;
    }
    const names = Object.keys(EMOJI);
    const definition = {
        name: SEND_EMOJI_TOOL_NAME,
        description: 'Send one built-in sticker/emoji image to the current QQ conversation. '
            + `Available names: ${names.join(', ')}. Use sparingly when a reaction fits.`,
        parameters: {
            type: 'object',
            properties: {
                name: {
                    type: 'string',
                    enum: names,
                    description: 'Sticker name.',
                },
            },
            required: ['name'],
            additionalProperties: false,
        },
        output: {
            schema: {
                type: 'object',
                properties: {
                    name: { type: 'string' },
                    target: { type: 'string' },
                    messageId: { type: 'string' },
                },
                required: ['name', 'target'],
                additionalProperties: false,
            },
            render: (_args, value) => [{ type: 'text', text: `已发送表情：${value.name}` }],
        },
        async execute(args, exec) {
            const name = args?.name;
            if (typeof name !== 'string' || typeof EMOJI[name] === 'undefined') {
                throw new Error(`qqbot_send_emoji: unknown name ${String(name)}`);
            }
            const file = join(EMOJI_DIR, `${name}.png`);
            if (!existsSync(file)) {
                throw new Error(`qqbot_send_emoji: sticker file missing: ${name}.png`);
            }
            const target = exec.agent !== undefined ? currentTarget(exec.agent, manager, targets) : undefined;
            if (target === undefined) {
                throw new Error('qqbot_send_emoji: 无法确定发送目标');
            }
            const result = await bot.sendImage(target, { localPath: file });
            const messageId = result?.message?.id;
            logger.info(`im-qqbot: qqbot_send_emoji ${name} → ${target.scope}:${target.targetId}`);
            return {
                name,
                target: `${target.scope}:${target.targetId}`,
                ...(messageId !== undefined ? { messageId } : {}),
            };
        },
    };
    tools.register(definition);
    logger.info('im-qqbot: qqbot_send_emoji 工具已注册');
}
