# deepsleep QQ bot

A tiny QQ official-bot bridge running DeepSeek Harness (`dsh --profile qqbot`) with the
`@tencent-connect/dsh-qqbot` adapter. Persona: a lazy group-mate named deepsleep.

## Environment variables

| Name | Required | Description |
|---|---|---|
| `DEEPSEEK_API_KEY` | yes | DeepSeek API key |
| `QQBOT_APP_SECRET` | yes | QQ bot AppSecret (AppID is in `profile/cordis.patch.yml`) |

## Run

```
docker build -t deepsleep-qqbot .
docker run -p 7860:7860 -e DEEPSEEK_API_KEY=... -e QQBOT_APP_SECRET=... deepsleep-qqbot
```

The container exposes `GET /` on `$PORT` (default 7860) as a health check.
