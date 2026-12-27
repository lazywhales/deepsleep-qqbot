FROM node:24.22.3-bookworm-slim

ENV HOME=/home/dsh \
    DSH_HOME=/home/dsh/.dsh \
    NODE_ENV=production

RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 python3-pip python3-pil python3-numpy fonts-dejavu-core ffmpeg \
 && rm -rf /var/lib/apt/lists/* \
 && useradd -m -u 1001 dsh \
 && npm i -g @deepseek-ai/dsh@0.3.0-rc.2 --no-audit --no-fund

COPY profile /home/dsh/profile-template/qqbot
RUN cd /home/dsh/profile-template/qqbot \
 && npm install --omit=dev --no-audit --no-fund

COPY overlay/lib /home/dsh/profile-template/qqbot/node_modules/@tencent-connect/dsh-qqbot/lib
COPY AGENTS.md /home/dsh/AGENTS.md
COPY AGENTS.md /home/dsh/.dsh/AGENTS.md
COPY AGENTS.md /home/dsh/.dsh-qqbot/workspace/AGENTS.md
COPY health.mjs start.sh make_emoji.py /app/
RUN chmod +x /app/start.sh \
 && mkdir -p /home/dsh/.dsh-qqbot/media/emoji \
 && python3 /app/make_emoji.py /home/dsh/.dsh-qqbot/media/emoji \
 && chown -R dsh:dsh /home/dsh /app

WORKDIR /home/dsh
EXPOSE 7860
CMD ["/app/start.sh"]
