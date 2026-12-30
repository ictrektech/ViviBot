# ViviBot

[中文使用说明](ictrek.app/src/README.zh-CN.md) · [English guide](ictrek.app/src/README.en.md) · [VOS API](server/guide.html)

On iOS select Token Mesh → Settings → sign in with Console or import an API key → Load chat models → Save. Direct credentials use device-only Keychain storage. To reuse a NAS connection, select VOS and enter the HTTPS origin and the paired device token. OpenBot uses its own service credentials. OpenCode is a separate free Q&A option when VOS is unavailable.

Desktop integrations embed the chat in the active workspace. Local execution uses the host adapter where supported. Direct credentials use Electron safeStorage. Use the same key on multiple devices or create a separate key for each. Quoting the active conversation adds an editable excerpt to the draft. Review before sending.

Use sync.py DESTINATION to copy the shared desktop adapter into a host, then sync.py DESTINATION --check to verify. The VOS service runs on Node 24 with /data mounted. Run node --test tests/*.test.mjs and set CHROMIUM to a Chromium executable for the Playwright tests in tests/*.cjs.

On iPhone, iPhone Duo and iPad, tap a suggestion to edit it before sending. In VOS connection settings, open Console to check linked devices. This opens the web directory. Native registration and presence require the proposed Console API in ictrek-monorepo issue 13.

Desktop users can choose OpenBot even without Console or a NAS. Create an organization key in OpenBot Settings → API keys, enter the origin, organization ID and key, then load conversations. Select a conversation and save. This reads names and IDs for the picker. It does not import chat history or send a draft automatically. Changing services never forwards a failed request.

Tap **Offline demo** beside the suggested prompts to preview a plan, email draft or notes without connecting an account. These examples remain local.

Open Settings → Console to list your account's devices (iOS read-only during setup). Desktop registration is optional. Under OpenBot, refresh personal services to read connection and revocation status for the current organization. The Bot still needs its own permissions. No mailbox credentials are exported. On VOS, save OpenBot first. GET /app/com.ictrek.vivibot/api/services requires the VOS user bearer, no parameters, and returns {items:[{appId,revoked}]}. Paired tokens cannot access it. In Devices, enable or remove registration through the VOS proxy. Missing Console endpoints do not disable direct connections.

设置 → Console 可查看同账号设备。iOS 在设置期间只读，桌面按需登记。OpenBot 设置可刷新本人在组织内的服务和撤销状态，使用时仍由 OpenBot 检查权限。VOS 先保存连接，再刷新。设备管理可经平台代理登记或移除本服务，独立配对不受影响。
