package com.legame.lefps.lanhost

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Intent
import android.os.Binder
import android.os.Build
import android.os.IBinder
import fi.iki.elonen.NanoHTTPD
import org.java_websocket.WebSocket
import org.java_websocket.handshake.ClientHandshake
import org.java_websocket.server.WebSocketServer
import org.json.JSONArray
import org.json.JSONObject
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.Inet4Address
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.NetworkInterface
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import kotlin.concurrent.thread

/**
 * Native Android Foreground Service hosting the authoritative LEFPS Local LAN Server
 * on Wi-Fi or Android Mobile Hotspot (default TCP/WS port 7777 + UDP discovery port 7778).
 */
class LefpsLanServerService : Service() {

    private val binder = LocalBinder()
    private var wsServer: LanWebSocketServer? = null
    private var infoHttpServer: LanInfoHttpServer? = null
    private var udpThread: Thread? = null
    private var udpSocket: DatagramSocket? = null
    @Volatile private var running = false

    private val clients = ConcurrentHashMap<WebSocket, ClientSession>()
    private var roomConfig = RoomConfig()
    private val hostToken = UUID.randomUUID().toString()

    data class RoomConfig(
        var serverId: String = "android_lan_${UUID.randomUUID().toString().take(8)}",
        var serverName: String = "LEFPS Android Hotspot",
        var hostNickname: String = "AndroidHost",
        var localIp: String = "192.168.43.1",
        var networkType: String = "hotspot",
        var port: Int = 7777,
        var mapId: String = "desert_base",
        var mode: String = "tdm",
        var maxPlayers: Int = 10,
        var passcode: String = "",
        var locked: Boolean = false,
        var status: String = "lobby"
    )

    data class ClientSession(
        val id: String,
        var nickname: String,
        var team: String,
        var isHost: Boolean,
        var pingMs: Int = 1,
        var weaponId: String = "vx47"
    )

    inner class LocalBinder : Binder() {
        fun getService(): LefpsLanServerService = this@LefpsLanServerService
    }

    override fun onBind(intent: Intent?): IBinder = binder

    override fun onCreate() {
        super.onCreate()
        startForegroundNotification()
    }

    override fun onDestroy() {
        stopHosting()
        super.onDestroy()
    }

    fun startHosting(configJson: String): JSONObject {
        if (running) stopHosting()
        val input = JSONObject(configJson)
        val detected = detectLocalLanInterface()
        val port = input.optInt("port", 7777).coerceIn(1024, 65535)

        roomConfig = RoomConfig(
            serverName = input.optString("serverName", "LEFPS Android Hotspot").take(36),
            hostNickname = input.optString("hostNickname", "AndroidHost").take(24),
            localIp = detected.first,
            networkType = detected.second,
            port = port,
            mapId = input.optString("mapId", "desert_base"),
            mode = input.optString("mode", "tdm"),
            maxPlayers = input.optInt("maxPlayers", 10).coerceIn(2, 16),
            passcode = input.optString("passcode", ""),
            locked = false,
            status = "lobby"
        )

        wsServer = LanWebSocketServer(InetSocketAddress("0.0.0.0", port)).apply {
            isReuseAddr = true
            start()
        }
        startUdpDiscoveryResponder(port + 1)
        running = true

        return JSONObject().apply {
            put("ok", true)
            put("hostToken", hostToken)
            put("room", buildRoomJson())
        }
    }

    fun stopHosting() {
        running = false
        val endMsg = JSONObject().apply {
            put("type", "host_disconnected")
            put("reason", "HOST DISCONNECTED")
        }.toString()
        clients.keys.forEach { conn ->
            runCatching {
                conn.send(endMsg)
                conn.close(1000, "HOST DISCONNECTED")
            }
        }
        clients.clear()
        runCatching { wsServer?.stop(500) }
        wsServer = null
        runCatching { infoHttpServer?.stop() }
        infoHttpServer = null
        runCatching { udpSocket?.close() }
        udpSocket = null
        udpThread?.interrupt()
        udpThread = null
    }

    fun getNetworkInfoJson(): JSONObject {
        val (ip, netType, allIps) = detectLocalLanInterface()
        return JSONObject().apply {
            put("primaryIp", ip)
            put("networkType", netType)
            put("allIps", JSONArray(allIps))
            put("defaultPort", 7777)
            put("active", running)
            if (running) put("room", buildRoomJson())
        }
    }

    private fun detectLocalLanInterface(): Triple<String, String, List<String>> {
        val found = mutableListOf<Pair<Int, Pair<String, String>>>()
        val interfaces = NetworkInterface.getNetworkInterfaces()
        while (interfaces != null && interfaces.hasMoreElements()) {
            val iface = interfaces.nextElement()
            if (!iface.isUp || iface.isLoopback) continue
            val name = iface.name.lowercase()
            val addrs = iface.inetAddresses
            while (addrs.hasMoreElements()) {
                val addr = addrs.nextElement()
                if (addr is Inet4Address && !addr.isLoopbackAddress) {
                    val hostAddr = addr.hostAddress ?: continue
                    val isHotspot = name.startsWith("ap") || name.startsWith("swlan") ||
                        name.startsWith("rndis") || hostAddr.startsWith("192.168.43.") ||
                        hostAddr.startsWith("192.168.49.")
                    val type = if (isHotspot) "hotspot" else if (name.startsWith("wlan")) "wifi" else "ethernet"
                    val priority = if (isHotspot) 100 else if (type == "wifi") 90 else 50
                    found.add(priority to (hostAddr to type))
                }
            }
        }
        found.sortByDescending { it.first }
        val primary = found.firstOrNull()?.second ?: ("127.0.0.1" to "unknown")
        val all = found.map { it.second.first }.ifEmpty { listOf("127.0.0.1") }
        return Triple(primary.first, primary.second, all)
    }

    private fun startUdpDiscoveryResponder(discoveryPort: Int) {
        udpThread = thread(start = true, name = "lefps-udp-discovery") {
            runCatching {
                val sock = DatagramSocket(discoveryPort, InetAddress.getByName("0.0.0.0"))
                sock.broadcast = true
                udpSocket = sock
                val buf = ByteArray(1024)
                while (running && !sock.isClosed) {
                    val packet = DatagramPacket(buf, buf.size)
                    sock.receive(packet)
                    val text = String(packet.data, 0, packet.length, Charsets.UTF_8)
                    if (text.contains("LEFPS_DISCOVER_V1")) {
                        val reply = JSONObject().apply {
                            put("magic", "LEFPS_ANNOUNCE_V1")
                            put("serverId", roomConfig.serverId)
                            put("serverName", roomConfig.serverName)
                            put("hostNickname", roomConfig.hostNickname)
                            put("localIp", roomConfig.localIp)
                            put("port", roomConfig.port)
                            put("networkType", roomConfig.networkType)
                            put("mapId", roomConfig.mapId)
                            put("mode", roomConfig.mode)
                            put("playerCount", clients.size)
                            put("maxPlayers", roomConfig.maxPlayers)
                            put("hasPasscode", roomConfig.passcode.isNotEmpty())
                            put("locked", roomConfig.locked)
                            put("status", roomConfig.status)
                            put("gameVersion", "LEFPS-1.0")
                        }.toString().toByteArray(Charsets.UTF_8)
                        sock.send(DatagramPacket(reply, reply.size, packet.address, packet.port))
                    }
                }
            }
        }
    }

    private fun buildRoomJson(): JSONObject {
        val playersArr = JSONArray()
        clients.values.forEach { c ->
            playersArr.put(JSONObject().apply {
                put("id", c.id)
                put("nickname", c.nickname)
                put("leid", JSONObject.NULL)
                put("team", c.team)
                put("isHost", c.isHost)
                put("isBot", false)
                put("pingMs", c.pingMs)
                put("weaponId", c.weaponId)
            })
        }
        return JSONObject().apply {
            put("serverId", roomConfig.serverId)
            put("serverName", roomConfig.serverName)
            put("hostNickname", roomConfig.hostNickname)
            put("localIp", roomConfig.localIp)
            put("allLocalIps", JSONArray(listOf(roomConfig.localIp)))
            put("port", roomConfig.port)
            put("address", "${roomConfig.localIp}:${roomConfig.port}")
            put("networkType", roomConfig.networkType)
            put("status", roomConfig.status)
            put("mapId", roomConfig.mapId)
            put("mode", roomConfig.mode)
            put("maxPlayers", roomConfig.maxPlayers)
            put("playerCount", clients.size)
            put("allowBots", false)
            put("botCount", 0)
            put("botDifficulty", "Medium")
            put("matchDurationSec", 300)
            put("visibility", if (roomConfig.passcode.isNotEmpty()) "private" else "public")
            put("hasPasscode", roomConfig.passcode.isNotEmpty())
            put("locked", roomConfig.locked)
            put("gameVersion", "LEFPS-1.0")
            put("players", playersArr)
        }
    }

    private inner class LanWebSocketServer(address: InetSocketAddress) : WebSocketServer(address) {
        override fun onStart() {}

        override fun onOpen(conn: WebSocket, handshake: ClientHandshake?) {
            conn.send(JSONObject().apply {
                put("type", "lan_welcome")
                put("serverId", roomConfig.serverId)
                put("gameVersion", "LEFPS-1.0")
            }.toString())
        }

        override fun onMessage(conn: WebSocket, message: String) {
            val msg = runCatching { JSONObject(message) }.getOrNull() ?: return
            when (msg.optString("type")) {
                "ping" -> {
                    clients[conn]?.let { it.pingMs = msg.optInt("lastPingMs", it.pingMs) }
                    conn.send(JSONObject().apply {
                        put("type", "pong")
                        put("ts", msg.optLong("ts"))
                    }.toString())
                }
                "hello" -> {
                    val isHost = msg.optString("hostToken") == hostToken
                    if (!isHost && roomConfig.locked) {
                        conn.send(JSONObject().put("type", "join_error").put("code", "ROOM_LOCKED").put("error", "Room is locked by host.").toString())
                        conn.close()
                        return
                    }
                    if (!isHost && clients.size >= roomConfig.maxPlayers) {
                        conn.send(JSONObject().put("type", "join_error").put("code", "SERVER_FULL").put("error", "Server full.").toString())
                        conn.close()
                        return
                    }
                    if (!isHost && roomConfig.passcode.isNotEmpty() && msg.optString("passcode") != roomConfig.passcode) {
                        conn.send(JSONObject().put("type", "join_error").put("code", "WRONG_PASSCODE").put("error", "Wrong passcode.").toString())
                        conn.close()
                        return
                    }
                    val id = "lan_${UUID.randomUUID().toString().take(8)}"
                    val team = if (roomConfig.mode == "dm" || roomConfig.mode == "arms_race") "ffa" else if (clients.size % 2 == 0) "alpha" else "bravo"
                    clients[conn] = ClientSession(id, msg.optString("nickname", "Player"), team, isHost)
                    conn.send(JSONObject().apply {
                        put("type", "lobby_joined")
                        put("playerId", id)
                        put("isHost", isHost)
                        put("room", buildRoomJson())
                    }.toString())
                    broadcast(JSONObject().put("type", "lobby_update").put("room", buildRoomJson()).toString())
                }
                "host_update_settings" -> {
                    if (clients[conn]?.isHost != true) return
                    if (msg.has("mapId")) roomConfig.mapId = msg.optString("mapId", roomConfig.mapId)
                    if (msg.has("mode")) roomConfig.mode = msg.optString("mode", roomConfig.mode)
                    if (msg.has("maxPlayers")) roomConfig.maxPlayers = msg.optInt("maxPlayers", roomConfig.maxPlayers).coerceIn(2, 16)
                    if (msg.has("locked")) roomConfig.locked = msg.optBoolean("locked", roomConfig.locked)
                    if (msg.has("passcode")) roomConfig.passcode = msg.optString("passcode", "")
                    broadcast(JSONObject().put("type", "lobby_update").put("room", buildRoomJson()).toString())
                }
                "host_kick_player" -> {
                    if (clients[conn]?.isHost != true) return
                    val targetId = msg.optString("targetPlayerId")
                    clients.entries.firstOrNull { it.value.id == targetId && !it.value.isHost }?.let { (ws, _) ->
                        ws.send(JSONObject().put("type", "kicked").put("reason", "You were kicked by the host.").toString())
                        ws.close(4001, "Kicked by host")
                        clients.remove(ws)
                    }
                    broadcast(JSONObject().put("type", "lobby_update").put("room", buildRoomJson()).toString())
                }
                "host_end_server" -> {
                    if (clients[conn]?.isHost == true) stopHosting()
                }
            }
        }

        override fun onClose(conn: WebSocket, code: Int, reason: String?, remote: Boolean) {
            val left = clients.remove(conn)
            if (left?.isHost == true && running) {
                stopHosting()
            } else {
                broadcast(JSONObject().put("type", "lobby_update").put("room", buildRoomJson()).toString())
            }
        }

        override fun onError(conn: WebSocket?, ex: Exception?) {}
    }

    private inner class LanInfoHttpServer(port: Int) : NanoHTTPD(port)

    private fun startForegroundNotification() {
        val channelId = "lefps_lan_host"
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val chan = NotificationChannel(channelId, "LEFPS Local LAN Host", NotificationManager.IMPORTANCE_LOW)
            getSystemService(NotificationManager::class.java).createNotificationChannel(chan)
        }
        val notif = Notification.Builder(this, channelId)
            .setContentTitle("LEFPS Local Server Active")
            .setContentText("Hosting LAN match on ${roomConfig.localIp}:${roomConfig.port}")
            .setSmallIcon(android.R.drawable.stat_sys_data_bluetooth)
            .build()
        startForeground(7777, notif)
    }
}
