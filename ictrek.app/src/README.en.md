# ViviBot

Open ViviBot from the VOS app drawer. Select **Token Mesh** and open settings at the top right. Sign in with Console at [Key management](https://token.ictrek.com/#/console/keys) to create a key or import an existing API key. Choose **Load models**, select an enabled chat model and save. Only active openai.chat models appear. If the list is empty, check model access, expiry and connectivity. Calls can incur charges. Chat includes up to five previous completed exchanges with the selected provider.

For OpenBot, enter the approved HTTPS origin, organization, conversation, Bot ID and service key. Groups may omit Bot ID. Administrators set VIVIBOT_ORIGINS to comma-separated trusted origins, default https://api.open.bot. OpenCode requires a personal key and only offers chat with zero input and output prices verified before sending. Messages never switch providers automatically.

Use Devices at the top left to authorize a phone or desktop. In its VOS settings enter the NAS HTTPS origin, the device token displayed once and the configured service. Paired devices can view this account’s tasks and use its connections without receiving model keys. Pair only trusted devices. Grants expire after 90 days and can be revoked. Changing the connection clears the associated tasks. Protect the app’s SQLite database and backups, which contain credentials and conversations. Direct connections require importing a key per device. Browser login does not synchronize keys.

Open **Guide and API** in settings for request formats and troubleshooting.

Choose OpenChamber or V-Scheduler under Service and pick a Model. OpenChamber uses the selected project's tools and permissions. V-Scheduler offers chat only. Retry failed connections or explicitly switch services. Go to Connectors → Connect, grant access on the provider page, then return to verify and refresh. Reconnect revoked accounts. Ask your administrator about organization-only apps.

Butler mode: before each turn ViviBot reads read-only facts about the connected VOS host (host name, address, signed-in account, installed applications, available chat models) and passes them to the model, so you can ask "what is installed on this VOS" directly. If the host is unreachable or access is denied it says plainly that it cannot read the host state instead of guessing. It applies after you pick a host under VOS hosts on the desktop, and covers this machine only on the VOS page. Facts refresh once a minute. They are read-only, with no install, start, stop or uninstall.

## VAI Space · ViviBot

VAI Space requires OpenChamber and ViviBot. The store installs them or reuses compatible installations. V-Scheduler is optional: the store installs it alongside or reuses a compatible installation. Once authorized, choose an available model under Models and compute. It is not needed when you only use the OpenChamber service.

Click the seal to open ViviBot alongside your work. Drag it to reposition it. Drop a task, selected text or text files on it and review the draft before sending. Tasks include only the title, source, status and time. Quote project adds the project name, notes and reference titles. The attachment button also accepts files. Non-text attachments use OpenChamber, up to eight files totaling 8 MiB. Click × to remove one. File support depends on the model and tools. Use file transfer for unsupported items. Hiding the panel keeps the draft on this page. Save your work before switching accounts or projects.

Click Send to VAI Space below an answer, edit it and append it to the current project notes (4,000 characters total) or transfer a Markdown file. OpenChamber and V-Scheduler render Markdown and display partial replies when available. Otherwise the final reply appears on completion. The workspace adds no public API.

Open ViviBot → Apps → Connectors. For a direct connection select a service, enter an account label and a service access token with read permission, then verify and add. Preview shows recent repository or file names, mail labels or folders, calendar names, channels, teams, page links, assigned issues or companies. Choose Insert into draft to review what will be sent. For remote tools, search MCP Registry or enter a trusted HTTPS Streamable HTTP URL. Only enter a Bearer token for the intended server. Preview lists tools. Review the schema, enter a JSON object and confirm the exact server, tool and arguments. A call can change data or incur fees. Check the service before retrying a timeout.

Sync connection to Console shares the label, provider and MCP address where applicable. Never include secrets in labels or URLs. Other devices need a working Console connections service and a short-lived grant or fresh authorization. Disconnect separately on the device and in Console. Revoke provider access at the provider. Direct connections work independently of OpenBot. In OpenBot, open All connectors to search the organization’s available directory and add an app with permission. An API key option there still uses the organization's integration provider.

VOS · Service → Direct chat only → Provider → Token Mesh or OpenCode Zen. Load models in Settings. Each provider has its own draft and chat. The public API is unchanged.


### ViviBot · VOS

On desktop, select a saved VOS host under Run on. In ViviBot on VOS or in VAI Space, choose OpenChamber or V-Scheduler. Open Host apps to check installed apps, compute nodes, scheduled tasks, V-Office files, Image Studio jobs and outputs, or HybRAG knowledge bases as the current user. In a connected chat, try “List compute nodes” or “What is installed on this VOS?”. Direct lists bypass model processing. Ordinary model conversations still include host context. Choose New document, review the host, filename and body, then Confirm creation. Only new .md or .txt files are allowed. Check the host account if access is denied. If the outcome is unknown, check Office files before retrying. Uses existing app APIs with the VOS user bearer, without paired device access. Up to 100 rows are shown. Tasks use the service default page. The UTF-8 binary body is limited to 64,000 characters. Name and byte count are checked against the response.

GET /v1000/app/list?page=0&page_size=100 · GET /api/com.ictrek.v-scheduler/scheduler/api/v1/{nodes,tasks} · GET /api/com.ictrek.v-office/api/v1/files · GET /api/com.ictrek.image-studio/api/v1/{jobs,outputs} · GET /app/com.ictrek.hybrag/api/v1/knowledge-bases · PUT /api/com.ictrek.v-office/api/v1/files/{name}?if-match-token=new


Ask V-Office to rename a file, for example “V-Office rename "Draft A.txt" to "Final B.txt"”. Review both names before confirming. ViviBot checks the file list for the new name and the absence of the old name. If verification fails, check V-Office before retrying. For duplicate parameter names, use path.name for the source and body.name for the destination.

Search Host apps → Discover actions for an app and its required parameters. Ask “List Image Studio templates” or specify an operation with name=value arguments. Check the target, path and contents before approving a change. Cancel to skip it. Check the source app if no compatible API is visible or access is denied. In VAI Space, drop a task on the seal or panel. Check the reference above the composer or remove it with ×. Send “What is this?” to look up the exact task and its visible outputs. Open ViviBot → Chats → Chat history on VOS or in VAI Space. Saved turns are shared on the same host, account and service. Select a chat to restore its model and project. If either is unavailable, the chat is read-only. OpenChamber also lists retained older sessions titled ViviBot · … . Old in-memory chats that no service retained cannot be recovered.

After you drop a task in VAI Space and send a question, the Following up chip stays above the composer. Open the same chat in ViviBot and ask “What about the result?” Each follow-up checks the original task with your current permissions. To change topics, click × on the chip or start a new chat. Removing the reference leaves the task and saved messages intact.
