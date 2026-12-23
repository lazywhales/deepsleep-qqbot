/** 出站文本脱敏：把本进程已知的密钥值与常见 token 形态替换掉，防止模型说漏嘴。 */
const REF_NAMES = [
    'GITHUB_TOKEN',
    'DEEPSEEK_API_KEY',
    'QQBOT_APP_SECRET',
    'QQBOT_SECRET',
    'HF_TOKEN',
];

export function redactSecrets(text) {
    if (typeof text !== 'string' || text.length === 0)
        return text;
    let out = text;
    for (const name of REF_NAMES) {
        const value = process.env[name];
        if (typeof value === 'string' && value.trim().length >= 8) {
            out = out.split(value).join('[已隐藏]');
        }
    }
    return out.replace(/(?:sk-|ghp_|github_pat_|hf_)[A-Za-z0-9_-]{16,}/g, '[已隐藏]');
}
