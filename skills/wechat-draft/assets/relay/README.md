# WeChat Draft Relay 部署指南

一个零第三方依赖的 Python 单文件中转服务，部署在拥有**固定公网 IP** 的服务器上，解决本地动态 IP 无法稳定通过微信公众号 IP 白名单的问题。

- 只开放草稿箱读写与图片/素材库接口，**不开放删除、发布、群发接口**。
- `WECHAT_APPSECRET` 只保存在服务器 `.env` 中，本地仅使用 `RELAY_TOKEN` 调用。

## 3 步部署

### 1. 复制文件并准备 `.env`
将本目录（`relay.py`、`docker-compose.yml`、`.env.example`）传到服务器的某个目录（如 `/opt/wechat-draft-relay`）：

```bash
cp .env.example .env
chmod 600 .env
# 生成一个随机 RELAY_TOKEN
python3 -c 'import secrets; print(secrets.token_urlsafe(32))'
```

编辑 `.env`，填入你的 `WECHAT_APPID`、`WECHAT_APPSECRET` 和刚生成的 `RELAY_TOKEN`。

### 2. 启动容器并验证本地健康检查

```bash
docker compose up -d
curl -s http://127.0.0.1:8787/health
# 期望返回: {"ok": true, "configured": true}
```

### 3. 配置微信 IP 白名单 + 暴露 HTTPS

1. 查看服务器公网 IP：`curl -s https://ifconfig.me`
2. 登录 [微信公众平台](https://mp.weixin.qq.com/) → **设置与开发 → 基本配置 → IP 白名单**，填入该固定 IP。
3. 把 `127.0.0.1:8787` 通过以下任一方式暴露为 HTTPS（切勿直接裸露 HTTP 公网端口）：
   - **Caddy**：
     ```caddyfile
     wechat-relay.example.com {
         reverse_proxy 127.0.0.1:8787
     }
     ```
   - **Nginx**：标准 HTTPS `proxy_pass http://127.0.0.1:8787;`，注意放宽 `client_max_body_size 30m;`。
   - **Cloudflare Tunnel（无域名/不想配证书时）**：在该固定 IP 服务器上运行 `cloudflared tunnel --url http://127.0.0.1:8787`（或绑定命名 Tunnel）。入站走 Cloudflare，出站调微信 API 依然走服务器固定 IP。

## 本地接入配置

写入 `~/.config/wechat-draft/config.env`（权限 `600`）：

```env
WECHAT_MODE=relay
WECHAT_RELAY_URL=https://wechat-relay.example.com
WECHAT_RELAY_TOKEN=你生成的随机token
WECHAT_DEFAULT_THEME=qinghe-note
```
