import { readFileSync } from 'node:fs';

/** 回收检查周期(ms) */
const CHECK_INTERVAL_MS = 60_000;
/** 内存压力阈值：容器 / dsh 进程 RSS 超过它时，提前回收空闲会话 */
const PRESSURE_HIGH_MB = 400;
const PRESSURE_RSS_HIGH_MB = 320;
const PRESSURE_IDLE_MS = 120_000;

/** 容器总内存（包含 health 等兄弟进程），读不到时退回本进程 RSS */
function currentMemory() {
    try {
        const raw = readFileSync('/sys/fs/cgroup/memory.current', 'utf8').trim();
        const n = Number(raw);
        if (Number.isFinite(n) && n > 0)
            return { mb: n / 1048576, scope: 'container' };
    }
    catch { /* cgroup v1 或不可读 */ }
    return { mb: process.memoryUsage().rss / 1048576, scope: 'process' };
}

export class IdleEvictor {
    timer = null;
    sessions;
    timeoutMs;
    onEvict;
    constructor(sessions, timeoutMs, onEvict) {
        this.sessions = sessions;
        this.timeoutMs = timeoutMs;
        this.onEvict = onEvict;
        if (timeoutMs > 0) {
            this.timer = setInterval(() => this.check(), CHECK_INTERVAL_MS);
        }
    }
    /**
     * 执行一轮回收检查。
     * - 正在生成（running）的会话永不被回收，并刷新 lastActivity，避免长回复结束时被立刻回收。
     * - 正常情况：空闲超过 timeoutMs 才回收。
     * - 内存紧张：空闲超过 2 分钟的非运行会话提前回收，避免撞到 Render 内存上限。
     */
    check() {
        if (this.timeoutMs <= 0)
            return;
        const now = Date.now();
        const mem = currentMemory();
        const memMB = mem.mb;
        const pressure = memMB > (mem.scope === 'container' ? PRESSURE_HIGH_MB : PRESSURE_RSS_HIGH_MB);
        const threshold = pressure ? Math.min(this.timeoutMs, PRESSURE_IDLE_MS) : this.timeoutMs;
        const victims = [];
        for (const [key, record] of this.sessions) {
            if (record.agent?.status === 'running') {
                record.lastActivity = now;
                continue;
            }
            const last = typeof record.lastActivity === 'number' ? record.lastActivity : now;
            record.lastActivity = last;
            if (now - last > threshold) {
                victims.push([key, last]);
            }
        }
        if (victims.length === 0)
            return;
        victims.sort((a, b) => a[1] - b[1]);
        for (const [key] of victims) {
            const record = this.sessions.get(key);
            if (!record)
                continue;
            if (pressure)
                console.log(`im-qqbot: memory pressure (${Math.round(memMB)}MB), evicting idle session key=${key}`);
            this.onEvict(key, record);
        }
    }
    /** 停止回收定时器 */
    dispose() {
        if (this.timer) {
            clearInterval(this.timer);
            this.timer = null;
        }
    }
}
