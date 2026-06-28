# FlexCrew Browser Bridge Extension

Connects your real Chromium browser (Chrome, Arc, Brave, Edge, Vivaldi) to FlexCrew Desktop and CLI via Chrome Native Messaging.

## Setup
1. Open `chrome://extensions` in your Chromium browser and enable **Developer mode**.
2. Click **Load unpacked** and select this `native/chrome-extension` folder.
3. Copy the generated **Extension ID** from `chrome://extensions`.
4. In FlexCrew Desktop, open **Settings → Browser & network → Connected Chrome**, paste the Extension ID, and click **Install Native Host**.
5. Click **Reconnect to Desktop** in the extension popup. Your active tabs and logged-in sessions are now available to FlexCrew when you switch the browser backend to **Connected Chrome**.
