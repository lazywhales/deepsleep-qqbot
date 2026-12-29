/**
 * QQ 语音消息兜底转写：下载语音 → ffmpeg 转 16k 单声道 WAV → DeepSeek ASR。
 * QQ 自带 asr_refer_text 时直接使用，不再调用。
 */
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { classifyContentType } from './attachment.js';
import { diag } from '../shared/diag.js';

const execFileAsync = promisify(execFile);
const MAX_BYTES = 8 * 1024 * 1024;
const ASR_URL = process.env.DEEPSEEK_ASR_URL || 'https://api.deepseek.com/v1/tools/asr';

async function downloadAudio(url) {
    if (!/^https:\/\//i.test(url))
        throw new Error('voice url is not https');
    const res = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(60000) });
    if (!res.ok)
        throw new Error(`voice download HTTP ${res.status}`);
    const declared = Number(res.headers.get('content-length') || 0);
    if (declared > MAX_BYTES)
        throw new Error(`voice too large (${declared} bytes)`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > MAX_BYTES)
        throw new Error(`voice too large (${buf.length} bytes)`);
    return buf;
}

async function toCanonicalWav(buf) {
    const dir = await mkdtemp(join(tmpdir(), 'qqvoice-'));
    try {
        const input = join(dir, 'input');
        const output = join(dir, 'output.wav');
        await writeFile(input, buf);
        await execFileAsync('ffmpeg', [
            '-y', '-loglevel', 'error', '-i', input,
            '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', '-f', 'wav', output,
        ], { timeout: 30000, maxBuffer: 1024 * 1024 });
        const wav = await readFile(output);
        if (wav.length > MAX_BYTES)
            throw new Error(`converted audio too large (${wav.length} bytes)`);
        return wav;
    }
    finally {
        await rm(dir, { recursive: true, force: true }).catch(() => { });
    }
}

async function deepseekTranscribe(wav) {
    const key = process.env.DEEPSEEK_API_KEY;
    if (!key)
        throw new Error('DEEPSEEK_API_KEY is not set');
    const boundary = `----deepsleep-asr-${Date.now()}`;
    const body = Buffer.concat([
        Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="recording.wav"\r\nContent-Type: audio/wav\r\n\r\n`),
        wav,
        Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);
    const res = await fetch(ASR_URL, {
        method: 'POST',
        headers: {
            'Authorization': `Bearer ${key}`,
            'Content-Type': `multipart/form-data; boundary=${boundary}`,
        },
        body,
        redirect: 'error',
        signal: AbortSignal.timeout(60000),
    });
    const text = await res.text();
    if (!res.ok)
        throw new Error(`DeepSeek ASR HTTP ${res.status}: ${text.slice(0, 200)}`);
    let data;
    try {
        data = JSON.parse(text);
    }
    catch {
        throw new Error(`DeepSeek ASR returned invalid JSON: ${text.slice(0, 200)}`);
    }
    if (typeof data.text !== 'string')
        throw new Error('DeepSeek ASR response has no text');
    return data.text.trim();
}

/** 给没有 ASR 文本的 QQ 语音附件补上转写（原地写入 asr_refer_text） */
export async function transcribeVoiceAttachments(msg, logger) {
    const voices = (msg.attachments ?? []).filter((att) => classifyContentType(att.content_type) === 'voice');
    if (voices.length === 0)
        return;
    for (const att of voices.slice(0, 4)) {
        if (typeof att.asr_refer_text === 'string' && att.asr_refer_text.trim())
            continue;
        const url = att.voice_wav_url || att.url;
        try {
            if (!url)
                throw new Error('no voice url');
            const buf = await downloadAudio(url);
            const wav = await toCanonicalWav(buf);
            const transcript = await deepseekTranscribe(wav);
            if (!transcript)
                throw new Error('empty transcript');
            att.asr_refer_text = transcript;
            diag(`voice-asr ok chars=${transcript.length}`);
            console.log(`im-qqbot: voice transcribed (${transcript.length} chars)`);
        }
        catch (err) {
            const msgText = err instanceof Error ? err.message : String(err);
            att.asr_refer_text = '（语音转写失败，请让对方重发或打字）';
            diag(`voice-asr failed: ${msgText}`);
            console.log(`im-qqbot: voice transcription failed: ${msgText}`);
            logger?.warn?.(`im-qqbot: voice transcription failed: ${msgText}`);
        }
    }
}
