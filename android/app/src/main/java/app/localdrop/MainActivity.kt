package app.localdrop

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import androidx.core.view.WindowInsetsControllerCompat
import kotlinx.coroutines.delay

private object LocalDropPalette {
    val canvas = Color(0xFFF6F7F1)
    val surface = Color(0xFFFFFFFF)
    val surfaceSoft = Color(0xFFEDF2E9)
    val sage = Color(0xFF8FA991)
    val sageLight = Color(0xFFDDE9DC)
    val forest = Color(0xFF466A50)
    val forestDeep = Color(0xFF2E4937)
    val sunshine = Color(0xFFF1D77B)
    val sunshineSoft = Color(0xFFFBF3D9)
    val ink = Color(0xFF26382D)
    val muted = Color(0xFF68776C)
    val line = Color(0xFFDDE5D9)
    val warning = Color(0xFF9A6635)
}

private val LocalDropColorScheme = lightColorScheme(
    primary = LocalDropPalette.forest,
    onPrimary = Color.White,
    primaryContainer = LocalDropPalette.sageLight,
    onPrimaryContainer = LocalDropPalette.forestDeep,
    secondary = LocalDropPalette.sage,
    onSecondary = LocalDropPalette.forestDeep,
    secondaryContainer = LocalDropPalette.surfaceSoft,
    onSecondaryContainer = LocalDropPalette.ink,
    tertiary = LocalDropPalette.sunshine,
    onTertiary = LocalDropPalette.ink,
    background = LocalDropPalette.canvas,
    onBackground = LocalDropPalette.ink,
    surface = LocalDropPalette.surface,
    onSurface = LocalDropPalette.ink,
    surfaceVariant = LocalDropPalette.surfaceSoft,
    onSurfaceVariant = LocalDropPalette.muted,
    outline = LocalDropPalette.line
)

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor = android.graphics.Color.rgb(246, 247, 241)
        window.navigationBarColor = android.graphics.Color.rgb(246, 247, 241)
        WindowInsetsControllerCompat(window, window.decorView).apply {
            isAppearanceLightStatusBars = true
            isAppearanceLightNavigationBars = true
        }
        setContent {
            MaterialTheme(colorScheme = LocalDropColorScheme) {
                LocalDropApp(
                    startWithSplash = savedInstanceState == null && android.animation.ValueAnimator.areAnimatorsEnabled(),
                    onStart = {
                        ContextCompat.startForegroundService(this, Intent(this, LocalDropService::class.java))
                    },
                    onStop = { stopService(Intent(this, LocalDropService::class.java)) }
                )
            }
        }
    }
}

@Composable
private fun LocalDropApp(
    startWithSplash: Boolean,
    onStart: () -> Unit,
    onStop: () -> Unit
) {
    var showSplash by remember { mutableStateOf(startWithSplash) }

    if (showSplash) {
        LocalDropSplash(onFinished = { showSplash = false })
    } else {
        LocalDropScreen(onStart = onStart, onStop = onStop)
    }
}

@Composable
private fun LocalDropMark(modifier: Modifier = Modifier, size: androidx.compose.ui.unit.Dp = 44.dp) {
    Box(
        modifier = modifier
            .size(size)
            .clip(RoundedCornerShape(size * 0.32f))
            .background(LocalDropPalette.sageLight),
        contentAlignment = Alignment.Center
    ) {
        Text(
            "L",
            color = LocalDropPalette.forestDeep,
            fontSize = (size.value * 0.58f).sp,
            fontWeight = FontWeight.ExtraBold
        )
        Box(
            Modifier
                .align(Alignment.TopEnd)
                .padding(size * 0.16f)
                .size(size * 0.17f)
                .background(LocalDropPalette.sunshine, CircleShape)
        )
    }
}

@Composable
private fun LocalDropSplash(onFinished: () -> Unit) {
    var entered by remember { mutableStateOf(false) }
    var leaving by remember { mutableStateOf(false) }
    val splashAlpha by animateFloatAsState(
        targetValue = if (leaving) 0f else 1f,
        animationSpec = tween(350),
        label = "splash-alpha"
    )
    val logoScale by animateFloatAsState(
        targetValue = if (entered) 1f else 0.78f,
        animationSpec = tween(700, easing = FastOutSlowInEasing),
        label = "logo-scale"
    )
    val textAlpha by animateFloatAsState(
        targetValue = if (entered) 1f else 0f,
        animationSpec = tween(650, delayMillis = 180, easing = FastOutSlowInEasing),
        label = "text-alpha"
    )
    val pulse = rememberInfiniteTransition(label = "splash-pulse")
    val haloScale by pulse.animateFloat(
        initialValue = 0.92f,
        targetValue = 1.16f,
        animationSpec = infiniteRepeatable(
            animation = tween(1300, easing = FastOutSlowInEasing),
            repeatMode = RepeatMode.Reverse
        ),
        label = "halo-scale"
    )

    LaunchedEffect(Unit) {
        entered = true
        delay(1700)
        leaving = true
        delay(350)
        onFinished()
    }

    Box(
        Modifier.fillMaxSize().background(LocalDropPalette.canvas).graphicsLayer { alpha = splashAlpha },
        contentAlignment = Alignment.Center
    ) {
        Box(contentAlignment = Alignment.Center) {
            Box(
                Modifier
                    .size(142.dp)
                    .graphicsLayer {
                        scaleX = haloScale
                        scaleY = haloScale
                        alpha = 0.38f
                    }
                    .border(1.dp, LocalDropPalette.sage.copy(alpha = 0.42f), CircleShape)
            )
            Box(
                Modifier
                    .size(116.dp)
                    .background(LocalDropPalette.sageLight, CircleShape)
                    .graphicsLayer { scaleX = logoScale; scaleY = logoScale },
                contentAlignment = Alignment.Center
            ) {
                LocalDropMark(size = 82.dp)
            }
        }
        Column(
            Modifier.align(Alignment.Center).padding(top = 205.dp).graphicsLayer { alpha = textAlpha },
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Text(
                "LOCALDROP",
                color = LocalDropPalette.forestDeep,
                fontSize = 25.sp,
                fontWeight = FontWeight.ExtraBold,
                letterSpacing = 3.sp
            )
            Spacer(Modifier.height(8.dp))
            Text(
                "A little closer. A little simpler.",
                color = LocalDropPalette.muted,
                fontSize = 13.sp
            )
        }
        Column(
            Modifier.align(Alignment.BottomCenter).padding(bottom = 36.dp).graphicsLayer { alpha = textAlpha },
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Text("CREATED BY", color = LocalDropPalette.muted, fontSize = 9.sp, letterSpacing = 2.sp)
            Spacer(Modifier.height(5.dp))
            Text("Ankit Singhal", color = LocalDropPalette.ink, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
        }
    }
}

@Composable
private fun LocalDropScreen(onStart: () -> Unit, onStop: () -> Unit) {
    val snapshot by LocalDropServer.snapshot.collectAsState()

    Surface(modifier = Modifier.fillMaxSize(), color = LocalDropPalette.canvas) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 22.dp, vertical = 20.dp),
            verticalArrangement = Arrangement.spacedBy(18.dp)
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                LocalDropMark(size = 46.dp)
                Spacer(Modifier.width(12.dp))
                Column(Modifier.weight(1f)) {
                    Text("LocalDrop", color = LocalDropPalette.forestDeep, fontSize = 21.sp, fontWeight = FontWeight.Bold)
                    Text("LOCAL NETWORK TRANSFER", color = LocalDropPalette.muted, fontSize = 9.sp, letterSpacing = 1.5.sp)
                }
                Surface(color = LocalDropPalette.sunshineSoft, shape = CircleShape) {
                    Text(
                        "PREVIEW",
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 7.dp),
                        color = LocalDropPalette.warning,
                        fontSize = 9.sp,
                        fontWeight = FontWeight.Bold,
                        letterSpacing = 1.sp
                    )
                }
            }

            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(
                    "Share nearby.\nStay in control.",
                    color = LocalDropPalette.ink,
                    fontSize = 34.sp,
                    lineHeight = 39.sp,
                    fontWeight = FontWeight.Bold
                )
                Text(
                    "Choose what you want to do. Connect over your local Wi-Fi.",
                    color = LocalDropPalette.muted,
                    fontSize = 14.sp,
                    lineHeight = 21.sp
                )
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Card(
                    modifier = Modifier.weight(1f),
                    shape = RoundedCornerShape(22.dp),
                    colors = CardDefaults.cardColors(containerColor = LocalDropPalette.surface),
                    elevation = CardDefaults.cardElevation(defaultElevation = 1.dp)
                ) {
                    Column(
                        Modifier.fillMaxWidth().heightIn(min = 168.dp).padding(15.dp),
                        verticalArrangement = Arrangement.spacedBy(9.dp)
                    ) {
                        Text("↑", color = LocalDropPalette.forest, fontSize = 28.sp, fontWeight = FontWeight.Bold)
                        Text("Send", color = LocalDropPalette.ink, fontSize = 20.sp, fontWeight = FontWeight.Bold)
                        Text("Send files from this phone to a nearby device.", color = LocalDropPalette.muted, fontSize = 11.sp, lineHeight = 16.sp)
                        Spacer(Modifier.weight(1f))
                        Surface(color = LocalDropPalette.sunshineSoft, shape = CircleShape) {
                            Text("COMING SOON", modifier = Modifier.padding(horizontal = 9.dp, vertical = 6.dp), color = LocalDropPalette.warning, fontSize = 8.sp, fontWeight = FontWeight.Bold, letterSpacing = 0.8.sp)
                        }
                    }
                }
                Card(
                    modifier = Modifier.weight(1f),
                    shape = RoundedCornerShape(22.dp),
                    colors = CardDefaults.cardColors(containerColor = LocalDropPalette.sageLight),
                    elevation = CardDefaults.cardElevation(defaultElevation = 1.dp)
                ) {
                    Column(
                        Modifier.fillMaxWidth().heightIn(min = 168.dp).padding(15.dp),
                        verticalArrangement = Arrangement.spacedBy(9.dp)
                    ) {
                        Text("↓", color = LocalDropPalette.forestDeep, fontSize = 28.sp, fontWeight = FontWeight.Bold)
                        Text("Receive", color = LocalDropPalette.forestDeep, fontSize = 20.sp, fontWeight = FontWeight.Bold)
                        Text("Let a nearby device connect to this phone.", color = LocalDropPalette.forestDeep, fontSize = 11.sp, lineHeight = 16.sp)
                        Spacer(Modifier.weight(1f))
                        Button(
                            onClick = onStart,
                            enabled = snapshot == null,
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(12.dp),
                            colors = ButtonDefaults.buttonColors(containerColor = LocalDropPalette.forest, contentColor = Color.White)
                        ) {
                            Text(if (snapshot == null) "Start receiving" else "Session active", fontSize = 11.sp)
                        }
                    }
                }
            }

            if (snapshot == null) {
                Text(
                    "Receive mode starts a temporary local session and displays the address and pairing code for your computer browser.",
                    color = LocalDropPalette.muted,
                    fontSize = 12.sp,
                    lineHeight = 18.sp
                )
            } else {
                Card(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(24.dp),
                    colors = CardDefaults.cardColors(containerColor = LocalDropPalette.surface),
                    elevation = CardDefaults.cardElevation(defaultElevation = 1.dp)
                ) {
                    Column(
                        Modifier.padding(20.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        Surface(color = LocalDropPalette.sageLight, shape = RoundedCornerShape(12.dp)) {
                            Text(
                                "RECEIVE SESSION",
                                modifier = Modifier.padding(horizontal = 11.dp, vertical = 7.dp),
                                color = LocalDropPalette.forestDeep,
                                fontSize = 9.sp,
                                fontWeight = FontWeight.Bold,
                                letterSpacing = 1.sp
                            )
                        }
                        Text("Start a nearby session", color = LocalDropPalette.ink, fontSize = 20.sp, fontWeight = FontWeight.SemiBold)
                        Text(
                            "Your phone will host a temporary connection on the current Wi-Fi network.",
                            color = LocalDropPalette.muted,
                            fontSize = 13.sp,
                            lineHeight = 19.sp
                        )
                        Button(
                            onClick = onStart,
                            modifier = Modifier.fillMaxWidth().height(52.dp),
                            shape = RoundedCornerShape(15.dp),
                            colors = ButtonDefaults.buttonColors(
                                containerColor = LocalDropPalette.forest,
                                contentColor = Color.White
                            )
                        ) {
                            Text("Start hosting", fontWeight = FontWeight.SemiBold)
                        }
                    }
                }
            } else {
                val session = snapshot!!
                Card(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(24.dp),
                    colors = CardDefaults.cardColors(containerColor = LocalDropPalette.surface),
                    elevation = CardDefaults.cardElevation(defaultElevation = 1.dp)
                ) {
                    Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text("Session is running", modifier = Modifier.weight(1f), color = LocalDropPalette.ink, fontSize = 19.sp, fontWeight = FontWeight.SemiBold)
                            Surface(color = LocalDropPalette.sageLight, shape = CircleShape) {
                                Text("ACTIVE", modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp), color = LocalDropPalette.forestDeep, fontSize = 9.sp, fontWeight = FontWeight.Bold)
                            }
                        }
                        Text("Open this address on a device using the same Wi-Fi:", color = LocalDropPalette.muted, fontSize = 13.sp)
                        Text("http://${session.address}:8765", color = LocalDropPalette.forest, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                        Text("Open this exact address on your computer. The browser page is bundled in LocalDrop; no separate web server is needed.", color = LocalDropPalette.muted, fontSize = 11.sp, lineHeight = 16.sp)
                        Text("SESSION ID", color = LocalDropPalette.muted, fontSize = 9.sp, letterSpacing = 1.3.sp)
                        Text(session.sessionId, color = LocalDropPalette.ink, fontSize = 12.sp)
                        Surface(color = LocalDropPalette.sunshineSoft, shape = RoundedCornerShape(16.dp)) {
                            Column(Modifier.fillMaxWidth().padding(14.dp)) {
                                Text("PAIRING CODE", color = LocalDropPalette.warning, fontSize = 9.sp, letterSpacing = 1.3.sp)
                                Text(session.pairingCode, color = LocalDropPalette.ink, fontSize = 30.sp, fontWeight = FontWeight.Bold, letterSpacing = 4.sp)
                            }
                        }
                        Text("This development session expires in 10 minutes.", color = LocalDropPalette.muted, fontSize = 12.sp)
                        OutlinedButton(
                            onClick = onStop,
                            modifier = Modifier.fillMaxWidth().height(48.dp),
                            shape = RoundedCornerShape(14.dp),
                            colors = ButtonDefaults.outlinedButtonColors(contentColor = LocalDropPalette.forest)
                        ) { Text("Stop session") }
                    }
                }

                Text("Nearby devices", color = LocalDropPalette.ink, fontSize = 19.sp, fontWeight = FontWeight.SemiBold)
                if (session.peers.isEmpty()) {
                    Text("No pairing requests yet.", color = LocalDropPalette.muted, fontSize = 13.sp)
                }
                session.peers.forEach { peer ->
                    Card(
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(18.dp),
                        colors = CardDefaults.cardColors(containerColor = LocalDropPalette.surface)
                    ) {
                        Row(
                            Modifier.fillMaxWidth().padding(15.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(12.dp)
                        ) {
                            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(5.dp)) {
                                Text(peer.deviceName, color = LocalDropPalette.ink, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                                Text(if (peer.approved) "Approved" else "Waiting for approval", color = LocalDropPalette.muted, fontSize = 12.sp)
                                peer.safetyNumber?.let { number ->
                                    Text("Compare safety number", color = LocalDropPalette.muted, fontSize = 10.sp)
                                    Text(number, color = LocalDropPalette.forestDeep, fontSize = 20.sp, fontWeight = FontWeight.Bold, letterSpacing = 2.sp)
                                }
                            }
                            if (!peer.approved) {
                                Button(
                                    onClick = { LocalDropServer.approve(peer.peerId) },
                                    shape = RoundedCornerShape(12.dp)
                                ) { Text("Approve") }
                            }
                        }
                    }
                }
            }

            Surface(color = LocalDropPalette.sunshineSoft, shape = RoundedCornerShape(16.dp)) {
                Text(
                    "Preview only: file transfer is not enabled yet. Use this build only on a trusted local network.",
                    modifier = Modifier.padding(14.dp),
                    color = LocalDropPalette.warning,
                    fontSize = 11.sp,
                    lineHeight = 16.sp
                )
            }
            Text(
                "Made by Ankit Singhal",
                modifier = Modifier.fillMaxWidth(),
                color = LocalDropPalette.muted,
                fontSize = 10.sp,
                textAlign = TextAlign.Center
            )
        }
    }
}
