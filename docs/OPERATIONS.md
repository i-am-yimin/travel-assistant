# 上线前操作与验收

## 本地回归

在项目根目录执行 npm ci，npm start 保持本机 4173 服务，另开终端逐项执行 npm test、npm run test:accounts、npm run test:security。测试需 Edge、Python 和 Node。账户测试使用 4274，安全测试使用 4275，新建隔离 UUID 目录。CI 只读仓库，手动或 PR 触发，不部署、不传截图。勿在生产运行测试。

## 部署模板

Dockerfile 仅复制白名单文件，使用非 root 运行。compose.yaml 把数据卷挂在 /srv/journey/private/production，后端仅映射宿主机回环端口 4180。PUBLIC_ORIGIN 必须是精确 HTTPS 来源，不带路径或结尾斜杠。用 docker compose config 先检查展开配置，在独立预发布环境验证构建与卷权限。Caddyfile.example 只展示宿主机代理及 Host 透传方式，不含真实域名。若使用其他代理也须只对外提供 HTTPS，并在边界实施限流、请求大小和超时。生产禁用注册和邮件，在接通受控注册前仅用于验收匿名体验。不要把现有开发库当作生产库。

GET /healthz 检查数据库可连接和迁移版本，返回 200 或 503，不作全面健康审计。首次访问可执行迁移，升级前先对旧库留冷备。生产结构日志仅保留事件类别、响应码、耗时，禁止记录请求体、查询参数、邮箱、位置、Cookie 和密钥。代理日志同样脱敏。注意 503、429、超时和磁盘空间。应用仅支持单节点 SQLite，反向代理下源 IP 限流会共用额度，部署前解决。

## 备份恢复

以下命令仅针对隔离测试 v2 库示例，路径替换为本次测试目录。目标文件必须不存在。工具走 SQLite backup，校验完整性、外键和版本。失败时隔离不完整目标，不据此切换服务。

    python backup.py backup private/tests/RUN/travel.sqlite3 private/tests/RUN/copy.sqlite3
    python backup.py restore private/tests/RUN/copy.sqlite3 private/tests/RUN/restored.sqlite3

恢复清除会话、邮件码和待接受邀请，需重新登录。原始备份含敏感资料，应离线加密、隔离访问、明确过期销毁。正式恢复必须停写、留回退副本、恢复到新卷、复核用户数与权限及删除记录、验证业务后再人工切换。旧版 v1 升级前停服保存完整数据库及关联日志文件。v2 自动迁移不可直接降级。未演练真实生产卷或灾备切换。

## 上线验收清单

- [x] 本机测试覆盖访客、权限矩阵、资料、密码、其他设备、一次性代码、过期重放、注销及隔离库备份恢复。
- [ ] 邮件供应商、发件域名和安全投递队列。验证可达性、防枚举与反滥用后再开注册和找回。
- [ ] 购买或获取正式地图许可、JS Key 和安全代理，实测路线和位置转换。天气商业使用需独立确认。
- [ ] 用户确认域名、托管区域、证书和代理。验收真实 HTTPS、Cookie、HSTS、跨域拒绝和安全头。
- [ ] 在受控环境实际构建容器、启动健康检查、确认只读权限与卷持久化，执行 CI、负载和安全评估。
- [ ] 隐私告知、同意、共享边界、注销保留期限、日志权限、审计和备份策略由运营及合规负责人确认。
- [ ] 真机验证 iOS 和 Android 的授权拒绝、弱网、切后台、导航应用接管、键盘、字体放大和单手操作。

## v0.7 出行与自托管

**默认无 Key。** 开始出行后点当前站、选中站或时间轴的导航按钮。确认页可复制地点，剪贴板权限被拒时可手动选取。点外链才会把地名或已核对的高德标记交给高德，浏览器也会发送 IP 等正常请求信息。App 唤起取决于浏览器与安装状态，可改选网页版。出发地和交通方式在高德内设置。没有核对的坐标只做名称搜索。参见[地点搜索](https://lbs.amap.com/api/uri-api/guide/search/search)、[单点标注](https://lbs.amap.com/api/uri-api/guide/mobile-web/point)与[路线规划](https://lbs.amap.com/api/uri-api/guide/travel/route)。[嵌入地点](https://lbs.amap.com/api/uri-api/guide/embedded-map/embedding-location)及[嵌入路线](https://lbs.amap.com/api/uri-api/guide/embedded-map/embedded-route)需要可靠标识或坐标，当前不自动嵌入或推断。没有实时路况、道路 ETA 或偏航判断。

**可选道路图。** 在本机选择道路图 → 配置高德，用开发者自己的 Web 端（JS API）Key，配套安全密钥仅限回环地址调试。保存将加载 JS API 2.0 并发送当天站名，逐个检查首个结果，点标记确认后才用 GCJ-02 交接。同意跟随后才会向高德发送定位用于 GPS 坐标转换。禁止用真实私人数据做调试。测试只使用拦截的脚本、示例坐标与虚构行程。

**个人设备离线。** 出行 → 离线出行卡 → 保存图片，提前在本机打开检查。浏览器不支持下载时可截图。图片含站名、计划和时限，可能被设备相册同步，请自行管理。退出、撤销权限或改计划不能收回已保存文件。断网可继续查看已加载页面，刷新需要网络。无 Service Worker 或共享 API 缓存，不支持离线提交账户修改。

**自托管验收示例。** 不接外部付费服务即可保留简图、Q 版、手工天气和离线卡。已有主机可参考以下 PowerShell 配置，仅在授权环境执行。域名为占位符。

    $env:PUBLIC_ORIGIN = 'https://travel.example.invalid'
    docker compose config
    docker compose up -d --build

同步替换 Caddyfile.example 中的主机名，使用可信证书，保持 4180 只对回环开放。禁止代理缓存账户和行程。手机上的 localhost 指向手机自身，局域网明文地址通常无法定位；在已授权 HTTPS 测试站验收 Safari 与 Android 浏览器的权限、下载、唤起、断网和账户切换。

正式道路图需先确认[商业许可与配额](https://lbs.amap.com/commercial)，配置域名限制和[安全代理](https://lbs.amap.com/api/javascript-api-v2/guide/abc/jscode)。前端只填允许公开的 JS Key。代理入口为同源 /_AMapService，安全码从服务端秘密存储注入。当前 Caddy 示例只代理行笺，未提供地图转发。按官方规则固定上游、允许的服务路径和 Key，限制请求量，去掉上游无关 Cookie 和认证头，禁止日志记录查询串。隔离 iframe 使用不透明来源，需联调实际 SDK、CSP、代理跨域和域名校验，不能放宽为任意来源可用的开放代理。未完成授权及联调前保留无 Key 模式。
