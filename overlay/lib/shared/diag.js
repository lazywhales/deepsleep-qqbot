import { appendFileSync, mkdirSync, renameSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { PLUGIN_HOME } from './dirs.js';

const FILE = join(PLUGIN_HOME, 'diag.log');

/** 轻量诊断日志：只写事件/会话 ID，不写消息内容或密钥 */
export function diag(line) {
    try {
        mkdirSync(PLUGIN_HOME, { recursive: true });
        appendFileSync(FILE, `${new Date().toISOString()} ${line}\n`);
        if (statSync(FILE).size > 300_000)
            renameSync(FILE, `${FILE}.1`);
    }
    catch { /* diagnostics must never break messaging */ }
}
