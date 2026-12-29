# 鹊助手 · 微信小程序版

把 Flutter 桌面版「鹊助手」（学习通 + 雨课堂）的全部功能，重写成一个原生微信小程序工程，不依赖任何后端服务，原始请求直接打到学习通与雨课堂。

## 上游项目与致谢

本工程**不是原创**，是对以下开源项目的功能移植与重写：

| 项目 | 作者 | 地址 | 说明 |
|---|---|---|---|
| course_helper | AeryCoft | https://github.com/AeryCoft/course_helper | Flutter 桌面版原始实现 |
| course_helper_auto | Bernie-Tancang | https://github.com/Bernie-Tancang/course_helper_auto | 在 AeryCoft 版本上维护的分支，新增免扫码一键签到、接入 API 自动答题、手动位置选点、调试界面与设置界面 |

本小程序的界面结构、接口路径、请求参数、凭证与签名机制，均以上述项目为实现基准逐项对齐：雨课堂课堂的鉴权（`lessonToken` 作 `hello.auth`）、学习通签到与滑块验证码流程、位置签到的中心点与抖动策略，均直接沿用上游做法。

谨向 **AeryCoft**、**Bernie-Tancang** 及两个项目的全部贡献者致谢。

本工程与上游一致，依 **GPL-3.0** 许可发布（见 [LICENSE](LICENSE)）；修改与再分发须继续遵循 GPL-3.0，并保留原作者署名与许可声明。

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


### 取码失败先看这三行
扫码页现在会把失败原因原样摊在二维码下面（可点「复制」）：

- `request:fail url not in domain list` → 域名没放行。开发者工具的校验开关存在 `project.private.config.json`，它会覆盖 `project.config.json`，本仓库已经把它设成 `urlCheck: false`；如果你的工程里这个文件被旧值占着，删掉它重新打开项目，或手动点「详情 → 本地设置 → 不校验合法域名」。开发者工具要勾上面的「不校验合法域名」；真机要到小程序后台 → 开发管理 → 服务器域名，把 `www.yuketang.cn`、`changjiang.yuketang.cn`、`pro.yuketang.cn`、`huanghe.yuketang.cn` 加进 **request 合法域名**，`mp.weixin.qq.com` 加进 **downloadFile 合法域名**（二维码图就在这个域名上）。
- `status=0` 且没有 url 关键字 → 没连上，多半是网络或证书。
- `status=404/405` → 选错了服务器，回第一步换一台。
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

## 雨课堂登录（当前只有一个入口：扫码）

```
GET  /api/v3/user/login/pre-info   → qrImage（公众号码）+ token
POST /api/v3/user/login {token}    → 长轮询约 31 秒，扫码确认后返回 code:0 并下发 sessionid
GET  /v/course_meta/user_info      → 用上面下发的会话取用户资料
```

要点：

- 这是**公众号带参码**，相册识别是允许的；微信开放平台的授权码（`qrconnect`）只能被摄像头拍，单机不可用，相关实现已删除。
- 超时（`50001`）**不换码**：换码会让用户手里那张立刻作废，公众号会回"登录失败"。
- 进入扫码页**复用未过期的码**，取码有并发锁，避免重复取码互相作废。
- 密码 / 短信验证码通道受腾讯防水墙 ticket 限制，小程序内不可用。

## 怎么验证移植的功能没写错

三道闸门，全在 `scripts/` 下，随时可跑：

| 命令 | 查什么 | 失败意味着 |
|---|---|---|
| `node scripts/check.js` | 页面四件套、模板语法、JS 语法 | 项目直接跑不起来 |
| `node scripts/smoke.js` | mock 掉 wx 后跑 7 条主链路 | 业务逻辑断了 |
| `node scripts/verify.js` | 事件绑定、setData 字段、接口地址、Cookie 通道、原生组件配色、与原版接口对拍 | 会出现"点了没反应""值不显示"这类隐形 bug |

`verify.js` 专门抓这一类问题：

- wxml 里 `bindtap="xxx"` 但 js 里没有 `xxx` → 按钮点了没反应
- `setData({foo})` 但 `data` 里没声明 `foo` → 界面不刷新、读取时 undefined
- 接口地址是裸路径或 `http://` → 请求必失败
- 绕过 `utils/http` 直接 `wx.request` → Cookie 丢失
- `.field` 没写显式 `color` → 微信深色模式下原生 input 黑字黑底看不见
- 与原版 Flutter 工程的接口清单对拍，列出"原版有我们没有""我们有原版没有"

进入流程（和参考图一致的三屏顺序）：

1. 选服务器：四个雨课堂服务器，默认不选中，选了才亮「下一步：扫码登录」
2. 扫码登录：二维码 / 保存到相册 / 刷新、或「使用手机号 / 密码登录」、可「更换」服务器
3. 首页：课程网格、最近更新、课堂高亮卡

两屏底部都有「先不登录，随便看看」→ 直接进首页游客态（不请求任何接口，只显示界面与更新记录）。
已登录用户启动时直接 `reLaunch` 到首页；首页无上一页时返回键进账号管理。

真机回归清单（改完登录相关一定走一遍）：

0. 不登录点「先随便看看」→ 首页正常显示、没有接口报错；点「去登录」能回到服务器选择
1. 扫码 → 保存到相册 → 微信扫一扫相册 → 公众号确认 → 30 秒内自动进课程列表
2. 课程列表能拉到课程；点进课程有活动列表
3. 设置页「测试 AI 连通」有返回
4. 输入手机号时**肉眼能看到字**（深色/浅色模式各试一次）

## 许可

源码以 GPL-3.0 许可公开。你可以读、改、自己构建；改动后的版本请不要冒充官方发布，也不要塞广告或收集用户数据后再用「鹊助手」这个名字分发。

## 说明文档

小程序内有《隐私权政策》和《服务条款》两个页面，内容逐条对应代码的实际行为（`pages/privacy/privacy.js`、`pages/terms/terms.js`）。改了行为记得同步改这两处。
