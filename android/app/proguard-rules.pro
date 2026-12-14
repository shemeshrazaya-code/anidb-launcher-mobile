# Add project specific ProGuard rules here.
# By default, the flags in this file are appended to flags specified
# in /usr/local/Cellar/android-sdk/24.3.3/tools/proguard/proguard-android.txt
# You can edit the include path and order by changing the proguardFiles
# directive in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# react-native-reanimated
-keep class com.swmansion.reanimated.** { *; }
-keep class com.facebook.react.turbomodule.** { *; }

# JS looks up ShieldedBrowser by name. GeckoView's own consumer rules keep
# org.mozilla.geckoview and its JNI entry points.
-keep class com.anonymous.anidblaunchermobile.ShieldedBrowserModule { *; }
-keep class com.anonymous.anidblaunchermobile.ShieldedBrowserPackage { *; }
-keep class com.anonymous.anidblaunchermobile.ShieldedBrowserActivity { *; }

# SnakeYAML (pulled in by GeckoView) references desktop java.beans, which
# Android does not ship. GeckoView already dontwarns the related scanner.
-dontwarn java.beans.BeanInfo
-dontwarn java.beans.FeatureDescriptor
-dontwarn java.beans.IntrospectionException
-dontwarn java.beans.Introspector
-dontwarn java.beans.PropertyDescriptor
