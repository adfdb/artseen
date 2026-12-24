# The page calls these through window.ArtseenNative; R8 must not rename or remove them.
-keepclassmembers class art.artseen.MainActivity$NativeBridge {
    @android.webkit.JavascriptInterface <methods>;
}
-keepattributes JavascriptInterface
