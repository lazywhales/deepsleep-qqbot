/**
 * 每天北京时间 07:00 / 22:00 向群里发一条定时问候。
 * 通过 schedule 类型的内部消息触发 agent，由模型按人设生成问候再自动推到 QQ。
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createUserMessage } from '@deepseek-ai/dsh-llm';
import { PLUGIN_HOME } from '../shared/dirs.js';

const STATE_FILE = join(PLUGIN_HOME, 'greeting-state.json');
const SLOTS = [
    {
        id: 'morning',
        hour: 7,
        minute: 0,
        prompt: '现在是北京时间早上 7 点。你起来了，给大家打个招呼吧（直接发出来，不要沉默）。',
    },
    {
        id: 'evening',
        hour: 22,
        minute: 0,
        prompt: '现在是北京时间晚上 10 点。快睡觉了，给大家打个招呼吧（直接发出来，不要沉默）。',
    },
];
/** 一次性特殊日程（北京时间）；date 为空的每天触发 */
const SPECIAL_SLOTS = [
    {
        id: 'newyear-2027',
        date: '2027-01-01',
        hour: 0,
        minute: 0,
        prompt: '现在是北京时间 2027 年 1 月 1 日零点。新年到了，在群里发一条新年快乐之类的问候吧（直接发出来，不要沉默）。',
    },
];

function loadState(logger) {
    try {
        if (!existsSync(STATE_FILE))
            return {};
        return JSON.parse(readFileSync(STATE_FILE, 'utf8'));
    }
    catch (err) {
        logger?.warn?.(`im-qqbot: greeting state load failed: ${err instanceof Error ? err.message : String(err)}`);
        return {};
    }
}

export function startScheduledGreetings(ctx, manager, config, logger) {
    if (config.greetingsEnabled === false)
        return { remember() { } };
    const state = loadState(logger);
    let groupId = typeof state.groupId === 'string' ? state.groupId : undefined;
    const fired = new Set(Array.isArray(state.fired) ? state.fired : []);

    const save = () => {
        try {
            mkdirSync(PLUGIN_HOME, { recursive: true });
            writeFileSync(STATE_FILE, JSON.stringify({ groupId, fired: [...fired].slice(-40) }));
        }
        catch (err) {
            logger.warn(`im-qqbot: greeting state save failed: ${err instanceof Error ? err.message : String(err)}`);
        }
    };

    const remember = (scope, targetId) => {
        if (scope !== 'group' || !targetId || targetId === groupId)
            return;
        groupId = targetId;
        save();
    };

    const findGroupId = () => {
        if (groupId)
            return groupId;
        try {
            for (const record of manager.sessions?.values?.() ?? []) {
                if (record.scope === 'group' && record.peerId)
                    return record.peerId;
            }
        }
        catch { /* ignore */ }
        // 兜底：群白名单里的第一个群就是定时问候的投递目标
        if (Array.isArray(config.access?.groupAllow) && config.access.groupAllow[0])
            return config.access.groupAllow[0];
        return undefined;
    };

    const dispatch = async (gid, slot) => {
        try {
            const owner = config.access?.c2cAllow?.[0] ?? '';
            const record = await manager.getOrCreate('group', gid, owner, { scope: 'group', targetId: gid });
            const message = createUserMessage({
                content: [{ type: 'text', text: slot.prompt }],
                source: { kind: 'schedule', form: 'notice', summary: `定时问候:${slot.id}` },
            });
            record.agent.followup(message);
            logger.info(`im-qqbot: scheduled greeting (${slot.id}) dispatched to group ${gid}`);
        }
        catch (err) {
            logger.error(`im-qqbot: scheduled greeting (${slot.id}) failed: ${err instanceof Error ? err.message : String(err)}`);
        }
    };

    const tick = async () => {
        // 北京时间固定 UTC+8，直接用 UTC 纪元换算，不依赖运行时的 ICU 时区数据
        const now = new Date(Date.now() + 8 * 60 * 60 * 1000);
        const hour = now.getUTCHours();
        const minute = now.getUTCMinutes();
        const nowMinutes = hour * 60 + minute;
        const month = String(now.getUTCMonth() + 1).padStart(2, '0');
        const day = String(now.getUTCDate()).padStart(2, '0');
        const dateKey = `${now.getUTCFullYear()}-${month}-${day}`;
        for (const slot of [...SLOTS, ...SPECIAL_SLOTS]) {
            if (slot.date !== undefined && slot.date !== dateKey)
                continue;
            // 到点后 15 分钟内都算（Render 冷启动/唤醒可能错过整点那一分钟）
            const slotMinutes = slot.hour * 60 + slot.minute;
            if (nowMinutes < slotMinutes || nowMinutes - slotMinutes >= 15)
                continue;
            const fireKey = `${dateKey}-${slot.id}`;
            if (fired.has(fireKey))
                continue;
            fired.add(fireKey);
            save();
            const gid = findGroupId();
            if (!gid) {
                logger.warn(`im-qqbot: scheduled greeting (${slot.id}) skipped: no group target yet`);
                continue;
            }
            await dispatch(gid, slot);
        }
    };

    const timer = setInterval(() => {
        void tick().catch((err) => logger.warn(`im-qqbot: greeting tick failed: ${err instanceof Error ? err.message : String(err)}`));
    }, 20_000);
    const first = setTimeout(() => {
        void tick().catch((err) => logger.warn(`im-qqbot: greeting tick failed: ${err instanceof Error ? err.message : String(err)}`));
    }, 4_000);
    ctx.effect(() => () => {
        clearInterval(timer);
        clearTimeout(first);
    }, 'im-qqbot.greetings');

    return { remember };
}
