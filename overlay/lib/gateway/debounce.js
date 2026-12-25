/**
 * 入站消息防抖聚合中间件。
 *
 * 同会话在 debounceMs 静默窗口内的多条消息合并为一条交给下游；
 * 每来一条新消息就重置计时，直到窗口内没有新消息再统一处理。
 */
export function debounceMessages(config, logger) {
    const delayMs = Number(config.debounceMs ?? 0);
    if (!Number.isFinite(delayMs) || delayMs <= 0)
        return async (_ctx, next) => next();
    const batches = new Map();

    const keyOf = (ctx) => {
        const m = ctx.message;
        const scope = m.kind === 'group' ? 'group' : 'c2c';
        const peerId = scope === 'group' ? (m.groupOpenid ?? m.senderId) : m.senderId;
        if (!scope || !peerId)
            return undefined;
        // 群聊按发送者分桶：不同人同时说话不合并，避免把 A 的话和 B 的话混成一条、
        // 引用也错到别人头上。
        if (scope === 'group' && m.senderId)
            return `${scope}:${peerId}:${m.senderId}`;
        return `${scope}:${peerId}`;
    };

    const flush = (key) => {
        const batch = batches.get(key);
        if (!batch)
            return;
        batches.delete(key);
        clearTimeout(batch.timer);
        try {
            mergeBatch(batch.items);
        }
        catch (err) {
            logger.warn(`im-qqbot: debounce merge failed: ${err instanceof Error ? err.message : String(err)}`);
        }
        batch.resolve();
    };

    return async (ctx, next) => {
        const key = keyOf(ctx);
        if (!key)
            return next();
        const existing = batches.get(key);
        if (existing) {
            // 后来的消息并入当前批，不单独往下走
            existing.items.push(ctx);
            clearTimeout(existing.timer);
            existing.timer = setTimeout(() => flush(key), delayMs);
            return;
        }
        let resolve;
        const promise = new Promise((r) => { resolve = r; });
        const timer = setTimeout(() => flush(key), delayMs);
        batches.set(key, { items: [ctx], timer, resolve });
        await promise;
        return next();
    };
}

function senderLabel(m) {
    if (m.senderName)
        return m.senderName;
    if (m.senderId)
        return String(m.senderId).slice(0, 8);
    return '群友';
}

/** 把同一批消息合并到第一条 ctx（下游只处理这一条）。 */
function mergeBatch(items) {
    if (items.length < 2)
        return;
    const base = items[0];
    const last = items[items.length - 1];
    const lines = [];
    const attachments = [];
    let anyMention = false;
    for (const item of items) {
        const m = item.message;
        const mentioned = item.state?.mention?.wasMentioned === true;
        if (mentioned)
            anyMention = true;
        const content = (m.content ?? '').trim();
        const tag = m.kind === 'group' ? `[${senderLabel(m)}] ` : '';
        lines.push(`${tag}${content}${mentioned ? ' (@you)' : ''}`.trim());
        if (Array.isArray(m.attachments) && m.attachments.length > 0)
            attachments.push(...m.attachments);
    }
    base.message.content = lines.join('\n');
    if (attachments.length > 0)
        base.message.attachments = attachments;
    // 被动回复锚点取最后一条，引用/回复额度以它为准
    base.message.messageId = last.message.messageId;
    if (last.message.msgIdx !== undefined)
        base.message.msgIdx = last.message.msgIdx;
    if (last.message.timestamp !== undefined)
        base.message.timestamp = last.message.timestamp;
    if (last.message.senderId !== undefined)
        base.message.senderId = last.message.senderId;
    if (last.message.senderName !== undefined)
        base.message.senderName = last.message.senderName;
    if (base.state) {
        base.state.mention = { ...(base.state.mention ?? {}), wasMentioned: anyMention };
    }
    if (base.replyTarget && last.message.messageId) {
        base.replyTarget.msgId = last.message.messageId;
    }
}
