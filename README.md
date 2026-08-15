# 胡祖杰个人官网

## 启动

要求 Node.js 20.6 或更高版本，无需安装第三方依赖。

```powershell
npm start
```

浏览器访问 `http://127.0.0.1:4174`。

密钥从官网目录外的 `../请在这里填写生图密钥.txt` 读取，不会进入前端文件。

## 生图接口

- 模型：`nano_banana_2`
- 提交：`POST https://xiaoji.baziapi.site/v1/videos`
- 查询：`GET https://xiaoji.baziapi.site/v1/videos/:taskId`
- 轮询：每 3 秒一次，前端最多等待 3 分钟
- 密钥：仅由服务端读取 `XIAOJI_API_KEY`，不会下发到浏览器
- 限流：默认每 IP 每小时 5 次，可用 `IMAGE_RATE_LIMIT_PER_HOUR` 调整

`TRUST_PROXY=1` 只应在可信反向代理之后开启。

## 视频生成接口

- 默认模型：`omni_flash-10s`
- 提交：`POST https://xiaoji.baziapi.site/v1/videos`
- 查询：`GET https://xiaoji.baziapi.site/v1/videos/:taskId`
- 轮询：每 5 秒一次，前端最多等待 6 分钟
- 限流：默认每 IP 每天成功创建 2 条，失败请求不计数
- 密钥：优先读取 `XIAOJI_VIDEO_API_KEY`，未配置时复用 `XIAOJI_API_KEY`
