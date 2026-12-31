# ViviBot

[中文使用说明](ictrek.app/src/README.zh-CN.md) · [English guide](ictrek.app/src/README.en.md) · [VOS API](server/guide.html)

On iOS, open VOS → Settings → Load models with saved session to change the model on the same NAS. If your session expired, sign in again. Changing the address clears the password and the model list. On V-Scheduler QUEUE_TIMEOUT, the task did not run. Retry manually. The app restores your message if the composer is empty.

在 iOS 打开 VOS → 设置 → 使用已保存的登录加载模型，即可在同一台 NAS 上切换模型。会话过期后请重新登录。修改主机地址会清空待提交的密码和模型列表。V-Scheduler 报告 QUEUE_TIMEOUT 时任务尚未执行，输入框为空时会恢复原文，请手动重试。

On iOS select Token Mesh → Settings → sign in with Console or import an API key → Load chat models → Save. Direct credentials use device-only Keychain storage. To reuse a NAS connection, select VOS and enter the HTTPS origin and the paired device token. OpenBot uses its own service credentials. OpenCode is a separate free Q&A option when VOS is unavailable.

Desktop integrations embed the chat in the active workspace. Local execution uses the host adapter where supported. Direct credentials use Electron safeStorage. Use the same key on multiple devices or create a separate key for each. Quoting the active conversation adds an editable excerpt to the draft. Review before sending.

Use sync.py DESTINATION to copy the shared desktop adapter into a host, then sync.py DESTINATION --check to verify. The VOS service runs on Node 24 with /data mounted. Run node --test tests/*.test.mjs and set CHROMIUM to a Chromium executable for the Playwright tests in tests/*.cjs.

On iPhone, iPhone Duo and iPad, tap a suggestion to edit it before sending. In VOS connection settings, open Console to check linked devices. This opens the web directory. Native registration and presence require the proposed Console API in ictrek-monorepo issue 13.

Desktop users can choose OpenBot even without Console or a NAS. Create an organization key in OpenBot Settings → API keys, enter the origin, organization ID and key, then load conversations. Select a conversation and save. This reads names and IDs for the picker. It does not import chat history or send a draft automatically. Changing services never forwards a failed request.

Tap **Offline demo** beside the suggested prompts to preview a plan, email draft or notes without connecting an account. These examples remain local.

Open Settings → Console to list your account's devices (iOS read-only during setup). Desktop registration is optional. Under OpenBot, refresh personal services to read connection and revocation status for the current organization. The Bot still needs its own permissions. No mailbox credentials are exported. On VOS, save OpenBot first. GET /app/com.ictrek.vivibot/api/services requires the VOS user bearer, no parameters, and returns {items:[{appId,revoked}]}. Paired tokens cannot access it. In Devices, enable or remove registration through the VOS proxy. Missing Console endpoints do not disable direct connections.

设置 → Console 可查看同账号设备。iOS 在设置期间只读，桌面按需登记。OpenBot 设置可刷新本人在组织内的服务和撤销状态，使用时仍由 OpenBot 检查权限。VOS 先保存连接，再刷新。设备管理可经平台代理登记或移除本服务，独立配对不受影响。

## VOS · OpenChamber / V-Scheduler

在 VOS 应用抽屉打开 ViviBot。默认选择 OpenChamber，按 VOS 提示授权，选择项目和模型。没有项目时可确认创建 ViviBot 工作区。发送后在 OpenChamber 同名会话查看工具请求并审批。只想问答时切换到 V-Scheduler，选择有权使用的对话模型。切换项目、模型或重新连接会重置页面对话。模型可能收费，服务不可用时不会自动转发。

Open ViviBot in the VOS App Drawer. Authorize OpenChamber (default), then select a project and model. If needed, confirm creation of a ViviBot workspace. Review tool requests in the corresponding OpenChamber session. For chat only, choose V-Scheduler and an authorized chat model. Changing project or model or reconnecting resets the visible chat. Models may incur charges. Failures never trigger automatic forwarding.

These page-only routes require the current VOS identity. The paired-device API is unchanged. See [Guide and API](server/guide.html).

## Accounts and models

Choose OpenChamber or V-Scheduler under Service and pick a Model. OpenChamber uses the selected project's tools and permissions. V-Scheduler offers chat only. Retry failed connections or explicitly switch services. Go to Connectors → Connect, grant access on the provider page, then return to verify and refresh. Reconnect revoked accounts. Ask your administrator about organization-only apps.

Desktop **Run on** lists saved VOS hosts by account. Manage hosts uses the existing VOS login. Choose a model after selecting the host.

The butler reads the selected host before it answers. Each turn starts with the host name, address, signed-in account, installed applications and available chat models, passed to the model as context, so "what is installed on this VOS" is answered from the machine instead of from general knowledge. On the VOS page the same context covers the local machine through GET /app/com.ictrek.vivibot/api/host/apps, which requires the VOS user bearer; paired device tokens get 403. Facts are read-only, cached for a minute, and an unreachable host degrades to a plain statement instead of blocking the conversation.

桌面端「运行位置」在每轮对话前读取所选主机的只读事实：主机名、地址、登录账号、已安装应用清单和可用对话模型，作为上下文交给模型，因此「这台 VOS 上装了什么」由本机事实回答。VOS 页面通过 GET /app/com.ictrek.vivibot/api/host/apps 对本机做同样的事，需 VOS 本人令牌，配对设备令牌返回 403。事实只读，缓存一分钟，主机不可达时降级为明确说明，不阻断对话。 On iOS use the HTTPS origin with a trusted certificate, VOS username and password, then load models and save a choice. Only the session credential is kept in Keychain. Sign in again on expiry. Advanced pairing can only use saved ViviBot services. Console discovery depends on the platform API.

在「服务」中选择 OpenChamber 或 V-Scheduler，在「模型」中明确选择要使用的模型。前者可按项目权限使用工具，后者仅对话。连接失败时点击重试或主动切换服务。选择「连接器」→ 连接，在服务商页面授权，返回后验证并刷新。已撤销的授权需重新连接。组织专用应用请联系组织管理员。

桌面端「运行位置」直接列出侧边栏已保存的 VOS 主机和账号。「管理主机」沿用 VOS 登录。iOS 填写证书受信任的 NAS HTTPS 地址和 VOS 账号密码，登录并加载模型，选择后保存。钥匙串仅保存会话凭据，过期后重新登录。高级配对仅使用已配置的 ViviBot 服务。Console 设备发现依赖平台接口。

## OpenBot 源码与更新 / Upstream source

[CopilotKit/OpenBot](https://github.com/CopilotKit/OpenBot) 的完整源码位于 [upstream/openbot](upstream/openbot)，随 ViviBot 普通检出，无需初始化第二层子模块。[锁文件](upstream/openbot.lock) 记录提交和 Git 树哈希。保留 [MIT 许可证](upstream/openbot/LICENSE)，CopilotKit Intelligence 单独授权。快照只用作源码基线，VOS 镜像不打包整个上游服务。

Keep the snapshot pristine. Adapt the embedded client in desktop/, the VOS integration in server/ and the native SwiftUI client in ios/. Check the [v2 API](upstream/openbot/api/openapi/) against all clients, including hosted and self-hosted conversations, connectors and bot selection. Preserve the seal, inline navigation, VOS host sessions and Console account flow.

Run from the ViviBot root. The weekly read-only **OpenBot upstream** workflow flags a changed main branch with a comparison link. Exit code 2 means review is needed. No automatic deployment occurs.

```sh
bash scripts/openbot.sh verify
bash scripts/openbot.sh check
# After reviewing the comparison and licensing, use the full SHA printed above.
bash scripts/openbot.sh update <reviewed-40-character-sha>
git diff --cached --stat
```

更新前检查上游许可证、接口和客户端差异。脚本只暂存快照和锁文件变更，拒绝嵌套子模块。验证三端后提交并推送 ViviBot，再更新 VAI 中的 ViviBot 引用。

### OpenBot in ViviAgent and iOS / 连接 OpenBot

In ViviAgent, open ViviBot → OpenBot → connection settings. Load conversations and search their names. Pinned conversations come first. Load more pages to widen the search. Leave the key empty to reuse it only for the same HTTPS origin and organization. No new public ViviBot API is required.

在 ViviAgent 侧栏打开 ViviBot，选择 OpenBot，在连接设置中加载对话。置顶对话排在前面，可按名称搜索已加载的对话。切换同一服务器、同一组织的对话时可留空复用已保存的密钥。换服务器或组织需重新提供密钥。

On iOS, select OpenBot, enter the hosted or self-hosted HTTPS origin, organization ID and API key, then choose a conversation and save. Refresh shows the latest page of completed text messages. For a single Bot it also checks the caller's computer status. Group chats omit botId. A failed status check does not prevent chat. This check neither provisions a computer nor grants desktop control.

iOS 选择 OpenBot，填写托管或自建服务的 HTTPS 根地址、组织 ID 和 API Key，选择对话并保存。点击顶部刷新可读取最近一页已完成的文字消息。单 Bot 对话同时查询云电脑状态，群聊不指定 Bot。状态不可用时仍可对话。查询不会启动机器，也不会授予远程桌面权限。

The Swift client reads GET /api/v2/organizations/{organizationId}/conversations/{conversationId}/messages and GET /api/v2/organizations/{organizationId}/computers/{botId} using the saved Bearer credential. See [conversations](upstream/openbot/api/openapi/conversations.yaml) and [computers](upstream/openbot/api/openapi/computers.yaml). These are upstream routes, not new VOS endpoints.

After updating upstream, run `python3 scripts/import-sidebar.py` and review the generated desktop functions and license. Run `python3 sync.py <destination>` for each embedded desktop copy. CI checks the imported functions against the pinned TypeScript source.

VOS uses the same OpenBot conversation picker. In OpenBot settings, choose an approved server and supply the organization ID and API key. Search loaded names and load more pages before saving. The VOS-user-only POST conversations endpoint and matching-origin key reuse for POST links are documented in [Guide and API](server/guide.html). Paired device tokens cannot read the directory.

### VOS workspace

The VOS build compiles the original OpenBot Strip, StripItem, SidebarProvider, SectionPanel and icon sources in upstream/openbot with the ViviBot adapter in workspace/. The local chat, model picker and connection dialogs still run on the VOS controller. This is a partial port. The adapter displays pending approvals, bot pins and read-only artifact previews. It does not include the full bot editor or native artifact editors.

On a Linux build host, run `bash scripts/build-workspace.sh "$HOME/dev/build/vai/vivibot/web"` and set `VIVIBOT_WORKSPACE_DIR=$HOME/dev/build/vai/vivibot/web` for server/main.ts and tests/routing.cjs. The image build includes the assets directly. Refresh the pinned source using scripts/openbot.sh and rebuild the adapter after upstream changes.

在 VOS 或 VAI 空间打开 ViviBot → 对话 → 对话记录。相同主机、账号和服务共享已保存的问答。选中记录恢复原模型和项目，原模型或项目不可用时只读。切换到 OpenChamber 还能查找其保留的、标题以 ViviBot · 开头的旧会话。未保存到任何服务的旧临时记录无法恢复。首次使用 OpenChamber 且没有项目时，确认后在 fs/home 返回的 chatsRoot 下创建 ViviBot 文件夹并登记项目。若被拒绝，请在 OpenChamber 中创建项目后重试。VOS 本地服务无需 OpenBot 账号。

Open ViviBot → Chats → Chat history on VOS or in VAI Space. Saved turns are shared on the same host, account and service. Select a chat to restore its model and project. If either is unavailable, the chat is read-only. OpenChamber also lists retained older sessions titled ViviBot · … . Old in-memory chats that no service retained cannot be recovered. If OpenChamber has no project, confirmation creates and registers ViviBot under chatsRoot from fs/home. If denied, create a project in OpenChamber and retry. Local VOS services need no OpenBot account.

GET /app/com.ictrek.vivibot/api/computer · Authorization: Bearer &lt;VOS_ACCESS_TOKEN&gt; · 200 application/json {"state":"ready"}

云电脑 → 查看状态。仅查询当前账号已授权的 OpenBot Bot，不创建或唤醒云电脑。需要时点连接设置，指定组织、Bot 和已授权的对话。无参数、无请求体，超时 10 秒。absent 未运行，starting 启动中，ready 就绪，unreachable 不可达，failed 失败，unknown 未知。错误返回 {}。401 重新登录，403 设备令牌或无权限，404 未连接，409 缺少 Bot ID，503 上游失败或响应不匹配，请检查授权并重试。

Cloud PC → Check status reads the signed-in user's configured OpenBot computer without creating or waking it. Use Connection settings to select the organization, bot and authorized conversation. No parameters or body. Timeout 10 seconds. States are absent (not running), starting, ready, unreachable, failed or unknown. Errors return {}. Sign in again on 401. A device token or denied access returns 403. Connect OpenBot on 404, specify Bot ID on 409, and check authorization and retry on 503 (upstream failure or mismatched response).

### OpenBot workspace

In ViviBot, open Connectors. Search for an app, connect it and verify consent after sign-in. Use Bots to pin or unpin a bot, Needs you to inspect a pending request, and Artifacts to preview content as text. Check the tool, account, target and scope before confirming. Always allow saves a rule. These actions require an authorized OpenBot connection. Local VOS chats do not.

在 ViviBot 中打开「连接器」，搜索应用并连接，登录后返回验证。进入「机器人」置顶或取消置顶，在「待审批」查看请求，在「成果」预览文本。确认前核对工具、账号、目标和授权范围。「始终允许」会保存规则。这些操作需要已授权的 OpenBot 连接，本地 VOS 对话无需绑定。

On VOS open Apps in the sidebar. On iOS open the grid in a connected OpenBot chat. Clearing or switching the OpenBot connection invalidates previously loaded actions. Read the in-app API guide before integrating with POST connectors. Request a fresh directory listing and send its binding with each operation.

### Release numbering

Use MAJOR.MINOR.PATCH. Increment PATCH for each release unless the request explicitly names a minor or major release. Track the iOS marketing version in ios/project.yml separately from the monotonically increasing internal upload number.

### Desktop workspace

Open ViviBot in the agent sidebar. Chats searches recent conversations for the selected connection. New chat keeps the previous conversation under that connection. The encrypted local archive is limited to 39 previous conversations and roughly 8 million characters, always retaining the last one. Changing a saved endpoint or disconnecting clears its local conversation store. Services lists the host app, saved VOS accounts and remote providers. Apps opens the OpenBot connector, bot, approval and artifact directory. Cloud PC opens optional OpenBot setup. Devices opens the host manager. On narrow windows these controls move below the composer.

Regenerate desktop/vivi.js and desktop/vivi.css on the Linux build host using `VIVI_DESKTOP=1 bash scripts/build-workspace.sh "$HOME/dev/build/vai/vivibot/desktop-web"`. Copy both generated resources back to desktop/ and run sync.py for each host. The desktop and VOS bundles use the same pinned upstream components.

## VAI Space · ViviBot

安装 VAI 空间时，商店会一并安装 OpenChamber 和 ViviBot，或复用兼容版本。V-Scheduler 可选，安装并授权后可在「模型与算力」选择可用模型。

点海豹在当前页面旁打开 ViviBot，拖动海豹可移位。将任务、选中文字或文本文件拖到海豹上，先核对草稿再发送。任务仅引用标题、来源、状态和时间。「引用项目」加入项目名、笔记和引用标题。附件按钮也可选文件，非文本附件使用 OpenChamber，最多 8 个、合计 8 MiB，点 × 可移除。文件解析取决于模型与工具。无法添加时可选择文件传递。收起后本页保留输入，切换项目或账号前请自行保存。

在回答下点「传递到空间」，可编辑后追加到当前项目笔记（合计最多 4000 字符），或作为 Markdown 文件传递。V-Scheduler 和 OpenChamber 支持增量显示及 Markdown 排版，上游未提供增量时显示最终回答。空间交互未新增公共 API。

VAI Space requires OpenChamber and ViviBot. The store installs them or reuses compatible installations. V-Scheduler is optional. Once authorized, choose an available model under Models and compute.

Click the seal to open ViviBot alongside your work. Drag it to reposition it. Drop a task, selected text or text files on it and review the draft before sending. Tasks include only the title, source, status and time. Quote project adds the project name, notes and reference titles. The attachment button also accepts files. Non-text attachments use OpenChamber, up to eight files totaling 8 MiB. Click × to remove one. File support depends on the model and tools. Use file transfer for unsupported items. Hiding the panel keeps the draft on this page. Save your work before switching accounts or projects.

Click Send to VAI Space below an answer, edit it and append it to the current project notes (4,000 characters total) or transfer a Markdown file. OpenChamber and V-Scheduler render Markdown and display partial replies when available. Otherwise the final reply appears on completion. The workspace adds no public API.

Desktop keeps unsent drafts separate by connection and conversation. Only local hosts and direct model connections can start isolated chats. A NAS bot with a fixed remote conversation follows that conversation. Saving identical model settings preserves chat history. Changing the provider key or model requires confirmation before clearing that provider’s saved conversations.

## Direct connections and organization apps

Open ViviBot → Apps → Connectors. For a direct connection select a service, enter an account label and a service access token with read permission, then verify and add. Preview shows recent repository or file names, mail labels or folders, calendar names, channels, teams, page links, assigned issues or companies. Choose Insert into draft to review what will be sent. For remote tools, search MCP Registry or enter a trusted HTTPS Streamable HTTP URL. Only enter a Bearer token for the intended server. Preview lists tools. Review the schema, enter a JSON object and confirm the exact server, tool and arguments. A call can change data or incur fees. Check the service before retrying a timeout.

Sync connection to Console shares the label, provider and MCP address where applicable. Never include secrets in labels or URLs. Other devices need a working Console connections service and a short-lived grant or fresh authorization. Disconnect separately on the device and in Console. Revoke provider access at the provider. Direct connections work independently of OpenBot. In OpenBot, open All connectors to search the organization’s available directory and add an app with permission. An API key option there still uses the organization's integration provider.

On desktop, use + Gmail or + Outlook to sign in. Successful sign-in adds the mailbox to sidebar Mail. Gmail requires the Google desktop OAuth client in ~/.config/viviagent/google-desktop.json or an app password through Mail. VOS has no Mail sidebar.

进入 ViviBot → 应用 → 连接器。选择本机直连的服务，填写账号备注和有读取权限的服务访问令牌，验证并添加。预览可查看仓库、文件、邮件标签或文件夹、日历、频道、团队、页面链接、分配的问题或公司。点「插入草稿」后核对再发送。远程工具可在 MCP Registry 搜索，或直接填写可信的 HTTPS Streamable HTTP 地址。只向对应服务器提供 Bearer 令牌。点「预览」查看工具，按输入格式填写 JSON 对象，核对服务器、工具和参数后再确认。调用可能修改数据或计费，超时后请先检查服务端执行结果。

「同步连接到 Console」会共享备注、服务类型及适用的 MCP 地址。不要把密钥写入备注或地址。其他设备需要 Console 连接接口可用并取得短期授权，或由用户重新授权。本机与 Console 需分别断开，彻底撤销授权请到服务商的设置中操作。直连无需登录 OpenBot。在 OpenBot 的全部连接器目录可按组织权限查找并添加应用。这里的 API Key 选项仍由组织的集成服务提供。

桌面端点 + Gmail 或 + Outlook 登录，成功后邮箱自动出现在侧栏 Mail。Gmail 需配置 Google 桌面 OAuth 客户端或在 Mail 使用应用专用密码。VOS 不添加 Mail 侧栏。

VOS · Services shows the active local model and external connection settings. Apps → Connectors → Public tools offers Microsoft Learn, DeepWiki, Context7, Cloudflare Docs and grep.app without OpenBot. Verify the HTTPS destination, preview a tool, fill required text fields or edit JSON, then confirm the data sent. Service tokens and Console sharing are separate. Public API unchanged.

In desktop ViviBot → Apps → Connectors → Public tools, choose Microsoft Learn, DeepWiki, Context7, Cloudflare Docs or grep.app. Check the HTTPS address, verify, then preview tools and confirm your query. No OpenBot account or token is required. Only these exact public URLs can use synthetic proxy DNS without a token. Custom servers still require a public address. Removing a local connection stops further calls through it. The public API is unchanged.

在桌面版 ViviBot → 应用 → 连接器 → 免登录工具，选择 Microsoft Learn、DeepWiki、Context7、Cloudflare Docs 或 grep.app。核对 HTTPS 地址并验证，预览工具后确认要发送的查询。无需 OpenBot 账户或令牌。仅这五个固定地址在不带令牌时允许使用代理合成的地址。自定义服务器仍需公网地址。断开本机连接后无法再通过该连接调用。公共 API 不变。

### ViviBot · Streaming replies / 流式回复

ViviBot displays incoming answer text while a supported chat model is generating. Tool calls and reasoning can delay the first words. When a service provides only finished messages, ViviBot shows the final answer when available. Check the original conversation before resending interrupted work.

支持流式输出的模型会在 ViviBot 对话中逐段显示正文。思考或调用工具期间可能暂时没有正文。仅提供完整消息的服务会在生成结束后显示结果。连接中断时请先检查原会话，避免重复发送。

### ViviBot · Direct chat / 仅模型对话

On desktop, choose **Run on → Direct chat only**, select Token Mesh or OpenCode Zen under **Provider**, then open settings to load models with your API key. These providers also appear in the local model picker. Selecting one switches to a separate chat without local agent tools. Return to the local agent to resume its draft. The public API is unchanged.

在桌面版选择「运行位置 → 仅模型对话」，在「模型服务」中选择 Token Mesh 或 OpenCode Zen，然后打开设置，用自己的 API 密钥加载模型。也可从本机模型列表选择这两项。直连会打开独立对话，无法调用本机工具。切回本机助手可恢复原草稿。公开 API 没有变化。

VOS · 服务 → 仅模型对话 → 模型服务 → Token Mesh 或 OpenCode Zen。在设置中加载模型。两者的草稿和对话独立，公开 API 不变。

VOS · Service → Direct chat only → Provider → Token Mesh or OpenCode Zen. Load models in Settings. Each provider has its own draft and chat. The public API is unchanged.


### ViviBot · VOS

在桌面端选择「运行位置」中的具体 VOS 主机，或在 VOS 和 VAI 空间的 ViviBot 中选择 OpenChamber 或 V-Scheduler，点击「主机应用」。当前账号可直接查已安装应用、算力节点、调度任务、V-Office 文件、Image Studio 任务和结果、HybRAG 知识库。也可以在已连接的对话中输入「查看算力节点」或「这台 VOS 上安装了什么」。列表不交给模型整理。普通模型对话仍会附带主机信息。写入时选「新建文档」，核对主机、文件名和正文后点「确认创建」。仅新建 .md 或 .txt 文件，不覆盖同名文件。没有权限请检查当前主机账号。未确认保存时，请先查询文件，避免重复提交。 沿用各应用现有 VOS Bearer 接口，配对令牌不可用。列表显示最多 100 条，任务按服务默认页返回。正文最多 64000 字符，UTF-8 二进制传输，校验返回的名称和字节数。

On desktop, select a saved VOS host under Run on. In ViviBot on VOS or in VAI Space, choose OpenChamber or V-Scheduler. Open Host apps to check installed apps, compute nodes, scheduled tasks, V-Office files, Image Studio jobs and outputs, or HybRAG knowledge bases as the current user. In a connected chat, try “List compute nodes” or “What is installed on this VOS?”. Direct lists bypass model processing. Ordinary model conversations still include host context. Choose New document, review the host, filename and body, then Confirm creation. Only new .md or .txt files are allowed. Check the host account if access is denied. If the outcome is unknown, check Office files before retrying. Uses existing app APIs with the VOS user bearer, without paired device access. Up to 100 rows are shown. Tasks use the service default page. The UTF-8 binary body is limited to 64,000 characters. Name and byte count are checked against the response.

GET /v1000/app/list?page=0&page_size=100 · GET /api/com.ictrek.v-scheduler/scheduler/api/v1/{nodes,tasks} · GET /api/com.ictrek.v-office/api/v1/files · GET /api/com.ictrek.image-studio/api/v1/{jobs,outputs} · GET /app/com.ictrek.hybrag/api/v1/knowledge-bases · PUT /api/com.ictrek.v-office/api/v1/files/{name}?if-match-token=new

Packaging resolves the optional V-Scheduler minimum from the verified stable catalog. A missing publication stops packaging. An absent scheduler does not prevent installation.


## Host actions and history / 主机操作与历史

在 V-Office 中，可说「把“初稿 A.txt”改名为“终稿 B.txt”」。核对原名和新名后确认。助手重新读取文件列表，核实新文件名存在且原名已消失。未能核实时先打开 V-Office 查看，避免重复操作。接口中有同名参数时，用 path.name 指定原名、body.name 指定新名。

从「主机应用 → 发现应用操作」搜索应用，查看操作和必填参数。可以问「Image Studio 有哪些模板」，指明操作时可用 name=value 补充参数。提交写操作前核对主机、路径和内容，取消不会提交。接口不可见、参数类型不兼容或权限不足时请在来源应用检查。VAI 空间里把任务拖到海豹或面板，检查输入框上方的引用，点 × 可移除。发送「这是啥」时按 ID 读取当前账号可见的任务和产物。

Ask V-Office to rename a file, for example “V-Office rename "Draft A.txt" to "Final B.txt"”. Review both names before confirming. ViviBot checks the file list for the new name and the absence of the old name. If verification fails, check V-Office before retrying. For duplicate parameter names, use path.name for the source and body.name for the destination.

Search Host apps → Discover actions for an app and its required parameters. Ask “List Image Studio templates” or specify an operation with name=value arguments. Check the target, path and contents before approving a change. Cancel to skip it. Check the source app if no compatible API is visible or access is denied. In VAI Space, drop a task on the seal or panel. Check the reference above the composer or remove it with ×. Send “What is this?” to look up the exact task and its visible outputs.

POST /app/com.ictrek.vivibot/api/history · application/json · Authorization: Bearer &lt;VOS access token&gt; · {"engine":"OpenChamber"} / {"engine":"V-Scheduler"} → {"chats":[{id,title,model,project,session,created}]} · + chat → {"turns":[{question,answer,local}]} · + turn,model,question,answer[,project,session,local] → {"saved":true}.

GET /v1000/app/routes?page=0&amp;page_size=100 → data.apps[].{app_id,name,state,version} · GET /{api|app}/{app_id}/{openapi.json|api/openapi.json|api/v1/openapi.json} → OpenAPI 3 · GET /api/com.ictrek.v-scheduler/scheduler/api/v1/tasks/{task_id} → data.{task_id,status,app_id,app_task_id,result}

仅当前 VOS 用户可用。配对设备禁止访问。chat 和 turn 为 1–120 位英数字、下划线或短横线，分别指定会话和轮次，重复轮次不再写入。model、question、answer 是非空字符串，长度上限依次为 512、64000、128000。project 默认空字符串，最长 2048。session 默认空字符串，非空时为 ses_ 开头的会话 ID，最长 120。local 默认 false，true 表示只在主机显示，读取为 1 或 0。列表按更新时间 created（毫秒）倒序取 100 项，标题取最新问题前 80 个字符，id 对应 chat。每个会话返回最近 100 轮，按发送顺序排列。无记录返回空数组。400 检查字段，401 重新授权，403 检查用户身份，413 请求超过 400000 字符，415 请使用 JSON。保存失败不会重发操作。应用目录从第 0 页开始，最多读取 50 页。操作限当前应用路径下声明的 GET、POST、PATCH、PUT、DELETE 和简单标量参数，最终权限和返回值由来源应用决定。

Only the signed-in VOS user has access. Paired devices are excluded. chat and turn identify a conversation and an idempotent turn (1–120 letters, digits, underscores or hyphens). model, question and answer are nonempty strings limited to 512, 64000 and 128000 characters respectively. project (max 2048) and session (ses_ ID, max 120) default to empty strings. local defaults to false and marks host-only results when true, returned as 0 or 1. Lists contain up to 100 chats by descending created time (milliseconds). id is chat, title is the latest question truncated to 80 characters. The last 100 turns appear in chronological order. Empty results return empty arrays. Check fields on 400, sign in on 401, check permissions on 403, reduce requests over 400000 characters on 413 and use JSON on 415. Save failures never replay actions. Directory pages start at zero, up to 50 pages. Only declared GET, POST, PATCH, PUT and DELETE operations under the app mount with simple scalar parameters are supported. The source app controls access and response formats.

在 VAI 空间拖入任务，发送后输入框上方会显示「继续引用」。在独立 ViviBot 中打开同一对话，也可以直接问「结果呢？」。引用保留期间，每次发送都会按当前账户权限重新查询原任务。要切换话题，请点卡片上的 × 或新建对话。移除引用不会删除原任务或已保存的记录。

After you drop a task in VAI Space and send a question, the Following up chip stays above the composer. Open the same chat in ViviBot and ask “What about the result?” Each follow-up checks the original task with your current permissions. To change topics, click × on the chip or start a new chat. Removing the reference leaves the task and saved messages intact.

拖入任务后可直接问「这是啥？请核对任务和输出文件。」ViviBot 先按当前账户权限读取任务。调度成功不代表当前账户能打开来源应用的作业。查不到产物时，请在 Image Studio 中核对登录账户和作业。要进一步分析，可继续问「分析耗时原因」，已查到的任务信息会先显示。此操作沿用原有接口。

After dropping a task, ask “Check the task and its output files.” ViviBot reads the record with your account permissions. A successful scheduler status does not grant access to the source job. If outputs are unavailable, check the account and job in Image Studio. For further analysis, ask “Why did it take so long?” The verified task details appear first. The API is unchanged.
