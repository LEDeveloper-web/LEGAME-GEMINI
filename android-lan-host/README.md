# LEFPS Android Native Local LAN Host Component

## Why a Native Component Is Required on Android
Standard Android web browsers (Chrome / WebView / Firefox) cannot programmatically toggle Android Mobile Hotspot hardware, enumerate all raw Wi-Fi/hotspot interfaces (`ap0`, `swlan0`, `192.168.43.1`), or bind long-running TCP/UDP server sockets (`7777` / `7778`) when backgrounded.

## Included Components
- `LefpsLanServerService.kt`: Android Foreground Service listening on port `7777` (WebSocket) and UDP port `7778` (LAN discovery), detecting active Hotspot (`192.168.43.1` / `ap0` / `swlan0`) and Wi-Fi (`wlan0`) IPv4 addresses.
- `MainActivity.kt`: Hosts the LEFPS Web client with `MIXED_CONTENT_ALWAYS_ALLOW` and exposes `window.LEFPSNativeHost` so the LEFPS **Local Multiplayer -> CREATE LOCAL SERVER** UI starts and manages the native Android server automatically.
- `AndroidManifest.xml` & `build.gradle.kts`: Required network, multicast, and foreground-service configuration.

## Hotspot Hosting Steps (Host Phone)
1. Open Android **Settings -> Network & Internet -> Hotspot & tethering -> Wi-Fi hotspot** and turn it ON manually.
2. Open **LEFPS** inside the Android Host app (or local Termux/Node host via `npm run lan-host`).
3. Tap **Local Multiplayer -> CREATE LOCAL SERVER -> START HOSTING**.
4. Share the displayed **Local IP** and **Port** (e.g., `192.168.43.1:7777`).

## Client Connection Steps
1. Connect client phones/PCs to the host's Mobile Hotspot or same Wi-Fi router.
2. Open LEFPS -> **Local Multiplayer -> JOIN LOCAL SERVER**.
3. Enter `192.168.43.1` (defaults to port `7777`) or `192.168.43.1:7777`, then tap **CONNECT**.
