import { chunkMarkdownText } from "../transport/chunker.js";
/**
 * 分块发送纯文本（命令回复也走纯文本，手表端能看）
 */
export async function sendMarkdownChunked(cmdCtx, content, chunkLimit) {
    const bot = cmdCtx.bot;
    const replyTarget = cmdCtx.replyTarget;
    const chunks = chunkMarkdownText(content, chunkLimit);
    for (const chunk of chunks) {
        await bot.sendText(replyTarget, chunk);
    }
}
//# sourceMappingURL=send-helper.js.map
