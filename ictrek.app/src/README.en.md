# ViviBot

Open ViviBot from the VOS app drawer. Select **Token Mesh** and open settings at the top right. Sign in with Console at [Key management](https://token.ictrek.com/#/console/keys) to create a key or import an existing API key. Choose **Load models**, select an enabled chat model and save. Only active openai.chat models appear. If the list is empty, check model access, expiry and connectivity. Calls can incur charges. Chat includes up to five previous completed exchanges with the selected provider.

For OpenBot, enter the approved HTTPS origin, organization, conversation, Bot ID and service key. Groups may omit Bot ID. Administrators set VIVIBOT_ORIGINS to comma-separated trusted origins, default https://api.open.bot. OpenCode requires a personal key and only offers chat with zero input and output prices verified before sending. Messages never switch providers automatically.

Use Devices at the top left to authorize a phone or desktop. In its VOS settings enter the NAS HTTPS origin, the device token displayed once and the configured service. Paired devices can view this account’s tasks and use its connections without receiving model keys. Pair only trusted devices. Grants expire after 90 days and can be revoked. Changing the connection clears the associated tasks. Protect the app’s SQLite database and backups, which contain credentials and conversations. Direct connections require importing a key per device. Browser login does not synchronize keys.

Open **Guide and API** in settings for request formats and troubleshooting.

Choose OpenChamber or V-Scheduler under Service and pick a Model. OpenChamber uses the selected project's tools and permissions. V-Scheduler offers chat only. Retry failed connections or explicitly switch services. Go to Connectors → Connect, grant access on the provider page, then return to verify and refresh. Reconnect revoked accounts. Ask your administrator about organization-only apps.
