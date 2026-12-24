import { errorHandler, messageFilter, accessPolicy, mentionGate, contentSanitizer, rateLimiter, slashCommand, typingIndicator, quoteRef, historyBuffer, envelopeFormatter, } from '@tencent-connect/qqbot-nodejs';
import { buildCommandList } from "../commands/index.js";
import { attachmentProcessor } from "../middleware/attachment.js";
import { questionAnswer } from "../middleware/question-answer.js";
import { createMessageHandlingMiddleware } from "../middleware/message-handling.js";
import { getHistoryStore, historyGroupKey } from "../features/history-store.js";
import { messageSenderName } from "../shared/message-sender-name.js";
import { debounceMessages } from "./debounce.js";
export function setupMiddlewares(bot, config, manager, logger) {
    // 1. 错误兜底（最外层洋葱皮）
    bot.use(errorHandler());
    // 2. 消息过滤：bot 回声 + 消息去重
    bot.use(messageFilter({ skipSelfEcho: false }));
    const mention = mentionGate({ requireMentionInGroup: config.requireMention });
    const limit = rateLimiter();
    // 有效网页邀请是加白入口，必须先于访问控制；普通消息仍走下方策略。
    bot.use(async (ctx, next) => {
        const service = manager.accountAccess;
        const content = ctx.message.content
            .replaceAll(`<@!${config.appId}>`, '').replaceAll(`<@${config.appId}>`, '').trim();
        if (!service || !content || content.length > 32 || !service.isActivePairCode(content)) {
            await next();
            return;
        }
        await mention(ctx, async () => limit(ctx, async () => {
            try {
                const result = service.beginClaimFromMessage(ctx.replyTarget.scope, ctx.replyTarget.targetId, content, ctx.message.senderId, messageSenderName(ctx.message));
                await ctx.bot.sendText(ctx.replyTarget, result.message);
            }
            catch (err) {
                logger.error(`im-qqbot: 认领处理失败: ${err instanceof Error ? err.message : String(err)}`);
                try {
                    await ctx.bot.sendText(ctx.replyTarget, '⚠️ 认领处理失败，请稍后重试。');
                }
                catch { /* reply best-effort */ }
            }
            ctx.stop('claim-result');
        }));
    });
    // 3. 访问控制（空名单 = 拒绝所有人，fail-closed）
    bot.use((ctx, next) => {
        const access = manager.accountAccess?.currentAccess() ?? config.access;
        return accessPolicy({
            c2c: { mode: access.c2cMode, allow: access.c2cAllow },
            group: { mode: access.groupMode, allow: access.groupAllow },
            onBlock: (_ctx, reason) => { if (config.debug)
                logger.debug('Access blocked: ' + reason); },
        })(ctx, next);
    });
    // 4. 群历史缓冲 — 放在门控之前，确保所有消息（含未 @bot）都计入上下文
    //    store 走共享单例（getHistoryStore），groupKey 带 appId 前缀，供回复后清空
    bot.use(historyBuffer({
        limit: config.historyLimit,
        store: getHistoryStore(),
        recordOnSkip: true,
        groupKey: (ctx) => {
            const gid = ctx.message.groupOpenid;
            if (ctx.message.kind !== 'group' || !gid)
                return undefined;
            return historyGroupKey(config.appId, gid);
        },
    }));
    // 5. 群聊 @bot 门控
    bot.use(mention);
    // 6. 内容清洗（去 @marker、表情标签、多余空白）
    bot.use(contentSanitizer({
        parseFaceTags: true,
    }));
    // 7. 三层限流（sender / group / global）
    bot.use(limit);
    // 8. 斜杠命令（在 concurrencyGuard 之前，命令匹配后不排队直接响应）
    const commandList = buildCommandList({ manager, config, logger });
    const commandNames = new Set();
    for (const command of commandList) {
        const names = Array.isArray(command.name) ? command.name : [command.name];
        for (const n of names)
            if (n)
                commandNames.add(String(n).toLowerCase());
    }
    // 8.0 可配置指令前缀（默认英文句点）：手表没有 / 键，用前缀等价改写为斜杠命令；
    //     同一前缀下也接受审批文本指令（仅当该会话确有 pending 审批时）。
    const prefix = String(config.commandPrefix ?? '.').trim() || '.';
    if (prefix !== '/') {
        bot.use(async (ctx, next) => {
            const raw = (ctx.message.content ?? '').trim();
            if (!raw.startsWith(prefix) || raw === prefix) {
                await next();
                return;
            }
            const rest = raw.slice(prefix.length).trim();
            if (!rest) {
                await next();
                return;
            }
            const approval = manager.approvalChannel;
            if (approval && typeof approval.handleTextCommand === 'function' && approval.handleTextCommand(ctx, rest)) {
                ctx.stop('approval-text');
                return;
            }
            const word = rest.split(/\s+/)[0].toLowerCase();
            if (!commandNames.has(word)) {
                // 不是指令（例如以省略号开头的普通消息），按普通消息处理
                await next();
                return;
            }
            // SDK 的 slashCommand 在群聊里强制要求 @bot（不看 requireMention 配置）。
            // 点前缀本来就是明确的指令写法，这里补上标记，让手表/无 @ 场景也能用。
            if (ctx.message.kind === 'group') {
                ctx.message.rawEventType = 'GROUP_AT_MESSAGE_CREATE';
                const mentions = Array.isArray(ctx.message.mentions) ? ctx.message.mentions : [];
                if (!mentions.some((m) => m && m.is_you)) {
                    ctx.message.mentions = [...mentions, { is_you: true }];
                }
            }
            // 等价改写成斜杠命令，交给下面的 slashCommand 处理
            ctx.message.content = '/' + rest;
            await next();
        });
    }
    const slash = slashCommand({
        // 关闭 autoHelp：help 命令由 qqbot 注册为 /bot-help，
        // 避免 SDK 再自动注册一个无前缀的 /help 造成重复
        autoHelp: false,
        commands: commandList,
    });
    bot.use(slash.middleware);
    bot.use(async (ctx, next) => {
        if (ctx.message.content.trim().startsWith('/')) {
            const service = manager.accountAccess;
            const error = service ? service.commandAccessError(ctx.message.senderId) : '斜杠命令服务尚未就绪。';
            await ctx.bot.sendText(ctx.replyTarget, error ?? '未知命令，请发送 /bot-help 查看可用命令。');
            ctx.stop(error ? 'slash-command-access-denied' : 'unknown-command');
            return;
        }
        await next();
    });
    // 8.5. 待答问题截获（在 concurrencyGuard 之前，答案消息不排队直接作答）
    bot.use(questionAnswer(manager));
    // 8.6. 入站消息防抖聚合：窗口内多条消息合并，最后一条后静默 debounceMs 才继续
    bot.use(debounceMessages(config, logger));
    // 9. 消息处理方式：排队（同 peer 串行 + 忙时缓冲合并）／插话（不串行直通）
    //    斜杠命令与待答问题在上方，不受影响。插话模式不挂守卫，消息直接抵达
    //    handleInbound 后由 agent.steer() 补充到当前任务。
    const handling = createMessageHandlingMiddleware(config);
    if (handling)
        bot.use(handling);
    // 10. C2C 输入状态指示
    bot.use(typingIndicator());
    // 11. 引用消息解析（记录 + 解析被引用原文）
    bot.use(quoteRef({
        maxSize: 500,
        preferMsgElements: true,
    }));
    // 11.5. 附件下载（file 附件下载到本地，供 @提及 / 工具访问）
    bot.use(attachmentProcessor(config, logger));
    // 12. 上下文组装（将 history + quote + sender 组成 envelope）
    bot.use(envelopeFormatter({
        historyLimit: config.historyLimit,
        includeQuote: true,
        includeSender: true,
    }));
}
//# sourceMappingURL=middleware-setup.js.map
