import http from 'node:http';

const port = Number(process.env.PORT || 7860);
const publicUrl = process.env.PUBLIC_URL || 'https://deepsleep-qqbot.onrender.com';
const startedAt = new Date();

http.createServer((req, res) => {
  if ((req.url ?? '').split('?')[0] === '/status') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({
      ok: true,
      uptimeSec: Math.round(process.uptime()),
      startedAt: startedAt.toISOString(),
      rssMB: Math.round(process.memoryUsage().rss / 1048576),
      now: new Date().toISOString(),
    }) + '\n');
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
