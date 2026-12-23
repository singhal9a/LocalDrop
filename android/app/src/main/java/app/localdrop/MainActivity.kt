package app.localdrop

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import kotlinx.coroutines.flow.collectLatest

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent { LocalDropScreen(
            onStart = { ContextCompat.startForegroundService(this, Intent(this, LocalDropService::class.java)) },
            onStop = { stopService(Intent(this, LocalDropService::class.java)) }
        ) }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun LocalDropScreen(onStart: () -> Unit, onStop: () -> Unit) {
    val snapshot by LocalDropServer.snapshot.collectAsState()
    MaterialTheme(colorScheme = darkColorScheme()) {
        Scaffold(containerColor = MaterialTheme.colorScheme.background) { padding ->
            Column(
                modifier = Modifier.fillMaxSize().padding(padding).padding(24.dp),
                verticalArrangement = Arrangement.spacedBy(18.dp)
            ) {
                Text("LocalDrop", style = MaterialTheme.typography.headlineLarge)
                Text("Private file transfer on your local network", style = MaterialTheme.typography.bodyMedium)
                if (snapshot == null) {
                    Card {
                        Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                            Text("Start a nearby session", style = MaterialTheme.typography.titleLarge)
                            Text("Your phone will host a temporary pairing session on the current Wi-Fi network.")
                            Button(onClick = onStart, modifier = Modifier.fillMaxWidth()) { Text("Start hosting") }
                        }
                    }
                } else {
                    Card {
                        Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            Text("Session is running", style = MaterialTheme.typography.titleLarge)
                            Text("Open this address on a device using the same Wi-Fi:")
                            Text("http://${snapshot!!.address}:8765", style = MaterialTheme.typography.bodyLarge)
                            Text("Session ID", style = MaterialTheme.typography.labelMedium)
                            Text(snapshot!!.sessionId)
                            Text("Pairing code", style = MaterialTheme.typography.labelMedium)
                            Text(snapshot!!.pairingCode, style = MaterialTheme.typography.headlineMedium)
                            Text("This development session expires in 10 minutes.")
                            OutlinedButton(onClick = onStop, modifier = Modifier.fillMaxWidth()) { Text("Stop session") }
                        }
                    }
                    Text("Nearby devices", style = MaterialTheme.typography.titleLarge)
                    if (snapshot!!.peers.isEmpty()) Text("No pairing requests yet.")
                    LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        items(snapshot!!.peers, key = { it.peerId }) { peer ->
                            Card {
                                Row(
                                    Modifier.fillMaxWidth().padding(14.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.SpaceBetween
                                ) {
                                    Column(Modifier.weight(1f)) {
                                        Text(peer.deviceName, style = MaterialTheme.typography.titleMedium)
                                        Text(if (peer.approved) "Approved" else "Waiting for approval")
                                        peer.safetyNumber?.let { number ->
                                            Text("Compare safety number", style = MaterialTheme.typography.labelMedium)
                                            Text(number, style = MaterialTheme.typography.headlineSmall)
                                        }
                                    }
                                    if (!peer.approved) {
                                        Button(onClick = { LocalDropServer.approve(peer.peerId) }) { Text("Approve") }
                                    }
                                }
                            }
                        }
                    }
                }
                Spacer(Modifier.weight(1f))
                Text("Development preview: file transfer is not enabled yet. Use only on a trusted LAN.", style = MaterialTheme.typography.bodySmall)
            }
        }
    }
}
