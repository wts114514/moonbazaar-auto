# MoonBazaar Helper — R8/ProGuard 规则
# 目标：全量混淆 + 保留 Compose / OkHttp / WebView JS 桥 / Android Keystore / org.json 运行时契约

# WebView @JavascriptInterface：方法名必须与 assets/mb_ai_inject.js 一致，禁止混淆
-keepclassmembers,allowobfuscation class * {
    @android.webkit.JavascriptInterface <methods>;
}
-keepattributes JavascriptInterface, Annotation, Signature, InnerClasses, EnclosingMethod, Exceptions, SourceFile, LineNumberTable

# Compose / Kotlin 运行时
-keep class androidx.compose.** { *; }
-keep class kotlinx.coroutines.** { *; }
-dontwarn androidx.compose.**
-dontwarn kotlinx.coroutines.**

# OkHttp / Okio
-dontwarn okhttp3.**
-dontwarn okio.**
-keep class okhttp3.** { *; }
-keep interface okhttp3.** { *; }

# org.json（Android 框架实现 + JVM 单测依赖）
-keep class org.json.** { *; }

# Android Keystore / crypto
-keep class android.security.keystore.** { *; }

# 数据模型（Gson/反射场景兜底；本项目使用 org.json，保留数据类避免 R8 误删）
-keep class com.moonbazaar.helper.data.** { *; }
-keep class com.moonbazaar.helper.ui.MainViewModel { *; }

# 移除 Log.d / Log.v / Log.i（保留 w/e 以便关键告警可观测；日志中不得打印凭据）
-assumenosideeffects class android.util.Log {
    public static int v(...);
    public static int d(...);
    public static int i(...);
}
