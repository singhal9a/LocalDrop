# Preserve native WebRTC entry points and callback signatures used across JNI.
-keepattributes Signature,*Annotation*,InnerClasses,EnclosingMethod
-keep class org.webrtc.** { *; }

# Kotlin serialization generates serializers for the small set of API DTOs.
# Keep their generated companion serializers available to Ktor's JSON converter.
-keepclassmembers class app.localdrop.** {
    *** Companion;
}
-keep class app.localdrop.**$$serializer { *; }
-keepclassmembers class app.localdrop.** {
    kotlinx.serialization.KSerializer serializer(...);
}

# Ktor's optional IntelliJ debugger detector references desktop-JVM
# management APIs that Android does not provide. The detector is not used
# for normal embedded-server operation on Android.
-dontwarn java.lang.management.ManagementFactory
-dontwarn java.lang.management.RuntimeMXBean
