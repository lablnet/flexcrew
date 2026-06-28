# FlexCrew Browser Bridge Extension

Connects your real Chromium browser (Chrome, Arc, Brave, Edge, Vivaldi) to FlexCrew Desktop and CLI via Chrome Native Messaging.

## Setup
1. Add **FlexCrew Browser Bridge** from the [Chrome Web Store](https://chromewebstore.google.com/detail/hjbdconmpggikfplejakokjodfehngkb).
2. In FlexCrew Desktop, open **Settings → Browser & network → Connected Chrome** and click **Install Native Host**. It registers the host for the store extension's ID (`hjbdconmpggikfplejakokjodfehngkb`), which is the same for every user.
3. Click **Reconnect to Desktop** in the extension popup. Your active tabs and logged-in sessions are now available to FlexCrew when you switch the browser backend to **Connected Chrome**.

## Developing with an unpacked copy
An unpacked extension gets a different ID, derived from its folder path. To test one:
1. Open `chrome://extensions`, enable **Developer mode**, click **Load unpacked** and select this folder.
2. Start FlexCrew with that ID allowed, then click **Install Native Host**:
   `FLEXCREW_CHROME_EXTENSION_IDS=<your unpacked id> pnpm dev:desktop` (comma-separate several IDs).

Alternatively, copy the store item's public key (Developer Dashboard → Package → View public key) into a local, uncommitted `"key"` field in `manifest.json`; the unpacked copy then gets the store ID.

## Store assets
`assets/store/` holds the Chrome Web Store screenshots and promo tile. Leave `assets/`, `native-host.mjs` and `native-host-endpoint.mjs` out of the store zip.
