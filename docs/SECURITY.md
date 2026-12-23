# 行笺 v0.4 安全边界

## 本机服务

开发服务只监听 127.0.0.1。浏览器地址和端口必须匹配配置。静态资源采用白名单；不提供 /seed、数据库、环境文件、源目录浏览或通配文件接口。账户数据在 private/accounts/travel.sqlite3，生产模式另用 private/production。SQLite 文件和浏览器存储都是明文数据，无法防御设备管理员或有目录读取权限的本地程序。

访客使用 sessionStorage，刷新保留，浏览器恢复标签页也可能恢复数据。共享电脑请使用独立浏览器配置或隐私窗口。旧 journeys1 本地存储和 private/trip.json 保留原样，不再自动读取。选择本机计划会在本地展示旧副本名称，确认选中后才复制进账户。在同一浏览器配置下任何使用者仍可能访问原有本机存档，不能把它视为账户隔离区。完整 JSON 含账本、备注和付款人，导出后撤权无法追回。定位和地图凭据不进账户模型。

## 认证及请求

- 开发注册以邮箱作登录名，统一返回 202。未验证邮箱归属，无验证码、找回、邮件推送或默认用户。相同邮箱不会覆盖密码。登录失败统一响应，未知邮箱也执行口令派生。密码 12–256 个字符，Python 标准库 scrypt，N=131072、r=8、p=1，24 字节随机盐、64 字节输出，常量时间比较。密码只经过请求体和受控子进程 stdin，禁止记录请求、Cookie、子进程输入及输出。
- 登录更新随机 32 字节会话，SQLite 仅留其 SHA-256 摘要。最长 12 小时，退出撤销本会话。Cookie 使用 HttpOnly、SameSite=Strict、Path=/，生产使用 Secure 和 __Host- 前缀。前端不读取 token。页面恢复和登录登出跨标签通知用于避免缓存错位，不能替代服务端每次查会话。
- API 只接受同源 POST、严格 Origin、Host、application/json 和 X-Journey 请求头，不启用跨域授权。请求体限 2 MiB。账号与来源 IP 登录注册合并计数，15 分钟 8 次/账号、30 次/IP；邀请每小时 20 次/所有者。每进程并发最多 4 个数据库操作。当前反代会共用源 IP 限额，不信任客户端转发头。
- NODE_ENV=production 必须提供精确 HTTPS PUBLIC_ORIGIN，默认关闭未验证注册。ALLOW_UNVERIFIED_REGISTRATION=yes 仅供隔离验收。现有 Node 服务仍只监听本机 HTTP，须由安全的同机 TLS 反向代理终止 HTTPS 并传递正确 Host，不能直接对外暴露。

## 授权矩阵

| 能力 | 无成员权限 | 查看者 | 编辑者 | 所有者 |
| --- | --- | --- | --- | --- |
| 读取与导出完整旅行、清单、账本 | 否 | 是 | 是 | 是 |
| 更新行程、天气缓存、清单和账本 | 否 | 否 | 是 | 是 |
| 查看成员、发邀请、改角色、撤销与移除 | 否 | 否 | 否 | 是 |
| 删除整趟旅行及关联记录 | 否 | 否 | 否 | 是 |

所有者由 trips.owner 唯一定义，无转移或自我降级接口。members 只允许 viewer 和 editor。每次受保护操作先核对会话，再在事务中通过旅行 ID 和当前身份查询成员。提交的 account 仅防止跨标签账号错位，授权身份来自会话。无权访问的旅行统一按缺失处理。更新必须带版本，冲突返回 409。邀请只按已注册账户的随机编号建立，须在 48 小时内由该账户接受。请私下核对完整编号和邀请末六位。无公开链接或邮件；不支持只分享行程不分享账本。

撤销后下一次服务端读取和修改会被拒绝。已加载页面和导出的文件可能仍持有旧内容，尚无实时强制清屏。账本、订单或地点涉敏时请勿邀请。系统无运营管理员，未来后台使用独立身份域、最小权限、理由和审计，禁止隐式浏览任意旅行。

## 发布门槛

升级并锁定受支持的运行时。启用邮箱验证和一次性重置、密码变更与撤销全部设备、身份重新验证、分布式防滥用与容量控制。落实安全头、权限审计、日志脱敏、数据删除与留存、加密备份恢复演练、漏洞复核、隐私告知和用户同意。消费者 OIDC 可选，使用授权码和 PKCE，校验 issuer、audience、state、nonce，以 issuer + sub 绑定，经再次认证确认。不得因邮箱相同直接合并。无消费端 CAS 依赖。

参考 [OWASP Password Storage](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)、[CSRF Prevention](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html) 和 [Session Management](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)。
