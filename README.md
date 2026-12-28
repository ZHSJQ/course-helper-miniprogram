# 课程助手 · 微信小程序版

把 Flutter 桌面版「课程助手」（学习通 + 雨课堂）的全部功能，重写成一个原生微信小程序工程，不依赖任何后端服务，原始请求直接打到学习通与雨课堂。

## 这是什么

- 一套可以直接用「微信开发者工具」打开、编译、真机运行的小程序源码。
- 功能对齐 Flutter 版：多账号管理、学习通课程与活动、雨课堂课堂、五种签到、选人、主题讨论、评分、投票、问卷、随堂练习、PPT 实时课堂与 AI 自动答题。
- 全部逻辑在小程序端完成：Cookie 由小程序自己维护（`utils/http.js`），签名与加密在 `utils/crypto.js`，没有中间服务器，账号密码不会离开你的手机。

## 目录结构

```
course-helper-miniprogram/
├── app.js / app.json / app.wxss     # 入口、页面注册、全局样式
├── project.config.json              # 已关闭合法域名校验（urlCheck: false）
├── sitemap.json
├── utils/
│   ├── crypto.js                    # MD5 / AES-CBC / AES-ECB / RSA / Base64 / UUID
│   ├── http.js                      # wx.request 封装 + 手动 Cookie + 上传/下载
│   ├── store.js                     # 账号、Cookie、设备号、雨课堂 token 持久化
│   ├── const.js                     # 端点、请求头、活动类型、签到类型等常量
│   ├── settings.js                  # 全局设置与课程设置
│   ├── coord.js                     # gcj02 → bd09 坐标转换
│   └── log.js                       # 本地运行日志（设置页可查看/复制）
├── api/
│   ├── chaoxing-login.js            # 账号密码登录 + 扫码登录 + 登录态校验
│   ├── chaoxing-course.js           # 课程列表、活动列表（Web + App 双接口合并）
│   ├── chaoxing-active.js           # 活动详情、PPT 活动信息
│   ├── chaoxing-activity.js         # 选人、主题讨论（发帖/回复）
│   ├── chaoxing-quiz.js             # 随堂练习、投票、问卷、评分
│   ├── chaoxing-signin.js           # 五种签到、验证码、签到详情、群聊签到
│   ├── chaoxing-image.js            # 学习通图片上传（含人脸照片）
│   ├── yuketang.js                  # 雨课堂登录、课程、签到、PPT、答题
│   └── ai.js                        # OpenAI 兼容接口答题（单选/多选/填空/主观）
├── pages/
│   ├── index/                       # 账号列表、学习通账号密码/扫码登录、雨课堂登录、自检
│   ├── courses/                     # 学习通课程 / 雨课堂「正在上课」
│   ├── courseSettings/              # 单门课设置：签到位置、预存签到照片
│   ├── actives/                     # 活动列表，按类型分发
│   ├── signIn/                      # 学习通签到（普通/二维码/手势/位置/签到码）
│   ├── activity/                    # 选人 / 主题讨论 / 评分 / 投票 / 问卷
│   ├── quiz/                        # 随堂练习（解析页面题目 + 标准答案填充）
│   ├── ppt/                         # 雨课堂 PPT 课堂（WS 同步 + 题目 + AI 自动答）
│   ├── rcSign/                      # 雨课堂扫码签到 / 位置签到
│   └── settings/                    # AI 配置（含连通测试）、服务器、漂移、日志、清数据
└── scripts/
    ├── check.js                     # 静态自检：JS 可加载、WXML 事件都有对应方法
    └── smoke.js                     # 冒烟测试：用假网络跑通 7 条主链路
```

## 怎么跑起来

1. 打开「微信开发者工具」→ 导入项目 → 选择本目录。
2. AppID 可先用「测试号」（工程里是 `touristappid`）。
3. 详情 → 本地设置 → 勾选 **不校验合法域名、web-view（业务域名）、TLS 版本以及 HTTPS 证书**。学习通和雨课堂的域名没有 ICP 备案，不勾选会直接请求失败。
4. 首页添加账号：学习通填手机号/学号 + 密码（或扫码），雨课堂填手机号 + 密码（部分账号需要验证码）。
5. 进课程 → 选课程 → 活动列表里点活动，按类型进入对应页面。
6. 真机调试时，位置签到需要在小程序后台配置 `getLocation`、`chooseLocation` 的隐私接口权限，并在手机上授予定位权限。

自检（可选，本地有 Node 即可）：

```bash
node scripts/check.js   # 静态检查，9 个页面全部通过
node scripts/smoke.js   # 冒烟测试，模拟接口应答跑通主要链路
```

## 和 Flutter 版的差异（重要）

小程序运行在微信的沙箱里，有几件事**做不到**，这不是遗漏，是平台限制：

| 限制 | 影响 | 现状 |
| --- | --- | --- |
| 不能自定义 `User-Agent` | 学习通 `schild` 签名强依赖 UA；雨课堂 App 接口要求 `user-agent: Android` | 已尽量在 `utils/const.js` 里拼出接近 App 的 UA，但微信会覆盖，部分接口可能被风控 |
| 不能设置 `Referer` | 学习通部分签到接口校验来源 | 依赖 Cookie 与签名，失败时请查看日志里的响应 |
| 域名未备案 | 正式环境请求被拦 | 开发阶段必须关闭域名校验；上线需要自建已备案的代理域名 |
| 滑块验证码无法渲染 | 登录命中滑块验证即失败 | 会明确提示「请到网页/Flutter 版完成一次登录」 |
| 雨课堂登录缺防水墙 `ticket` | 新设备首次登录可能被要求验证 | 可先在雨课堂 App 登录一次，再回到小程序 |
| 小程序无后台长驻 | WS 断线不会自动重连 | PPT 页提供「重新连接」按钮 |
| 图片/二维码域名 | 部分 CDN 图片可能加载失败 | 已关闭域名校验，真机仍可能受网络影响 |

其余业务逻辑（签名算法、加密参数、多账号并发、签到策略、题目解析、AI 答题延时）与原工程保持一致。

## 扫码登录排查（学习通）

登录页「学习通 → 扫码登录」里有三个东西，按顺序用：

1. **保存二维码到相册**：二维码先用带 Cookie 的 `wx.downloadFile` 抓到本地再显示（`<image>` 直接取远程图不带 Cookie，容易白块）。存到相册后用学习通 App「扫一扫 → 相册」选图。
2. **诊断这张码**：依次跑「拿码 → 下图 → 查状态」三步，每一步的真实返回写进日志：
   - 第 1 步没 uuid → 网络/域名/风控问题，不是扫码问题；
   - 第 2 步下载失败 → 域名没放行（真机调试要开「不校验合法域名」）；
   - 第 3 步 `raw` 里能看到服务端到底回的是什么状态。
3. **复制**（日志区右上角）：把日志复制成纯文本发出来，别再截图。

雨课堂扫码走的是**微信开放平台授权**，与浏览器里能登录的那条链路一致：

1. `POST /api/v3/user/login/wechat-auth-param` 拿 `appId / state`；
2. `GET open.weixin.qq.com/connect/qrconnect?...&f=xml` 拿 `uuid`；
3. 二维码图 `https://open.weixin.qq.com/connect/qrcode/{uuid}`（JPEG）；
4. 长轮询 `https://lp.open.weixin.qq.com/connect/l/qrconnect?uuid=`，返回 `wx_errcode`（408 未扫 / 404 待确认 / 405 已确认 / 402 取消）；
5. 拿到 `wx_code` 后 `GET /api/v3/user/login/wechat-web-callback?code&state` 换会话（302 下发 Cookie）。

原来的 `pre-info` 二维码是**公众号 H5 的码**，扫完还要在微信里再登一次，而且那条会话不会绑到轮询的 token 上（实测一直 `50001 SCAN_QR_CODE_TIMEOUT`），已弃用。

## 安全提醒

- 账号密码只保存在本机 `wx.storage`，用于换取 Cookie，不会上传到任何第三方服务器。
- AI 答题会把题干发给你配置的模型接口，请自行确认该接口可信。
- 签到、答题属于对教学平台的操作，请遵守学校与平台的使用规定。
