import http from 'node:http';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const port = Number(process.env.PORT || 7860);
const publicUrl = process.env.PUBLIC_URL || 'https://deepsleep-qqbot.onrender.com';
const startedAt = new Date();
const diagSecrets = [process.env.DEEPSEEK_API_KEY, process.env.GITHUB_TOKEN, process.env.QQBOT_APP_SECRET]
  .filter((v) => typeof v === 'string' && v.length > 0);
const diagKeys = new Set(diagSecrets.map((v) => createHash('sha256').update(v).digest('hex').slice(0, 16)));
function containerMemoryMB() {
  try {
    const n = Number(readFileSync('/sys/fs/cgroup/memory.current', 'utf8').trim());
    if (Number.isFinite(n) && n > 0) return Math.round(n / 1048576);
  } catch { /* ignore */ }
  return null;
}

http.createServer((req, res) => {
  const path = (req.url ?? '').split('?')[0];
  if (path === '/status') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({
      ok: true,
      uptimeSec: Math.round(process.uptime()),
      startedAt: startedAt.toISOString(),
      rssMB: Math.round(process.memoryUsage().rss / 1048576),
      containerMB: containerMemoryMB(),
      now: new Date().toISOString(),
    }) + '\n');
    return;
  }
  const diagMatch = /^\/diag\/([0-9a-f]{16})$/.exec(path);
  if (diagMatch && diagKeys.has(diagMatch[1])) {
    let text = '';
    try {
      const file = join(process.env.HOME || '/home/dsh', '.dsh-qqbot', 'diag.log');
      text = readFileSync(file, 'utf8').slice(-12000);
    } catch {
      text = '(empty)\n';
    }
    res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
    res.end(text || '(empty)\n');
    return;
  }
  res.writeHead(200, { 'content-type': 'text/plain' });
  res.end('ok\n');
}).listen(port, '0.0.0.0', () => console.log('health listening on ' + port));

// 每 10 分钟访问一次自己的公网地址，让 Render 的免费实例不因“15 分钟无入站流量”休眠。
// 注意：实例一旦真的睡了，这个进程也停了，没法自己唤醒自己——那时还得靠外部（电视保活）来叫醒。
const SELF_PING_MS = 10 * 60 * 1000;
setInterval(async () => {
  try {
    const r = await fetch(publicUrl + '/', { signal: AbortSignal.timeout(120000) });
    console.log('self-ping', r.status, new Date().toISOString());
  } catch (e) {
    console.log('self-ping failed', String(e && e.message || e));
  }
}, SELF_PING_MS);
