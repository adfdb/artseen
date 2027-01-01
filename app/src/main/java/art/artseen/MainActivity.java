package art.artseen;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.content.UriPermission;
import android.database.Cursor;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.graphics.Rect;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.DocumentsContract;
import android.provider.DocumentsContract.Document;
import android.provider.MediaStore;
import android.util.Base64;
import android.util.Log;
import android.webkit.GeolocationPermissions;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;
import android.window.OnBackInvokedDispatcher;

import androidx.core.content.FileProvider;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.webkit.WebViewAssetLoader;

import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.Text;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.IOException;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;

public final class MainActivity extends Activity {
    private static final String ORIGIN = "https://appassets.androidplatform.net";
    private static final String PAGE = ORIGIN + "/assets/artseen.html";
    private static final String PREFS = "artseen";
    // The only hosts the WebView may reach: OpenStreetMap map tiles and place search.
    private static final java.util.Set<String> NETWORK_HOSTS =
            java.util.Set.of("tile.openstreetmap.org", "nominatim.openstreetmap.org");
    private static final int PICK_IMAGES = 100;
    private static final int TAKE_PHOTO = 101;
    private static final int SAVE_EXPORT = 102;
    private static final int PICK_BACKUP = 103;
    private static final int EDIT_PHOTO = 104;
    private static final int PICK_FOLDER = 105;
    private static final int PICK_RESTORE_FOLDER = 106;
    // Back up to folder: the only names artseen reads or writes there, all at most one level deep:
    // artseen.json, artseen-new.json, README.txt, photos/<id>.jpg, notes/<id>.png and the like.
    private static final Pattern FOLDER_PATH = Pattern.compile("^(?:(?:photos|notes)/)?[\\w-]{1,100}\\.[a-z]{2,5}$");
    private static final int ASK_LOCATION = 200;
    private static final int ASK_MEDIA_LOCATION = 201;
    private static final long CAPTURE_RETENTION_MS = 24 * 60 * 60 * 1000L;
    // Images linked in a note are downloaded when it is saved; larger files are refused.
    private static final int MAX_DOWNLOAD_BYTES = 15 * 1024 * 1024;
    // A photo edited in another app, read back into the archive.
    private static final int MAX_EDITED_BYTES = 80 * 1024 * 1024;
    // A photo shared in from another app; anything larger is refused rather than filling the phone.
    private static final long MAX_SHARED_BYTES = 200L * 1024 * 1024;
    private static final int MAX_SHARE_TEXT = 20000;
    // Images Android converts for the page are decoded at most this large (sampled down if bigger);
    // images the page shows as they are may have at most MAX_IMAGE_PIXELS.
    private static final long MAX_DECODE_PIXELS = 24_000_000L;
    private static final long MAX_IMAGE_PIXELS = 260_000_000L;
    private static final int URI_FLAGS = Intent.FLAG_GRANT_READ_URI_PERMISSION
            | Intent.FLAG_GRANT_WRITE_URI_PERMISSION;

    private FrameLayout content;
    private WebView web;
    private ValueCallback<Uri[]> pending;
    private boolean pickMultiple;
    private boolean pickFromApps;
    // Set by the page just before it opens the picker; applies to that one request.
    private volatile boolean appChooserRequested;
    // Names of shared photos copied into sharedDirectory(), waiting for the page to take them.
    private final List<String> sharedWaiting = new ArrayList<>();
    // Set by the page's Cancel while shared photos are still being copied.
    private volatile boolean shareCancelled;
    /** Photos written for a multi-photo share, waiting for {@code sharePhotos}. */
    private final ArrayList<Uri> shareQueue = new ArrayList<>();
    // The backup file being written (Export archive); the page streams it in pieces.
    private Uri exportUri;
    private OutputStream exportStream;
    // Set instead of exportUri when the backup is written to the cache to be shared with an app.
    private File exportFile;
    private File cameraFile;
    private Uri cameraUri;
    // A photo handed to another app for editing (Edit in another app…), and what it was before.
    private File editFile;
    private OutputStream editStream;
    private Uri editUri;
    private String editKey;
    private byte[] editDigest;
    // Back up to folder. The folder whose files are listed (the backup folder, or one picked to
    // restore from) and its files by path ("photos/<id>.jpg"); reads and writes go only to these.
    private volatile Uri folderTree;
    private final Map<String, Uri> folderFiles = new ConcurrentHashMap<>();
    private final Map<String, String> folderDirs = new ConcurrentHashMap<>();
    // The file being written; the page sends it in pieces, like Export archive.
    private OutputStream folderStream;
    private String folderPath;
    private TextRecognizer recognizer;
    private ClipboardManager clipboard;
    private String geoOrigin;
    private GeolocationPermissions.Callback geoCallback;

    @Override
    public void onCreate(Bundle state) {
        super.onCreate(state);
        removeOldCaptures();
        clipboard = getSystemService(ClipboardManager.class);

        WebViewAssetLoader assets = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .addPathHandler("/shared/", new WebViewAssetLoader.InternalStoragePathHandler(this, sharedDirectory()))
                .build();
        web = new WebView(this);
        web.setBackgroundColor(Color.rgb(247, 243, 232));
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setAllowFileAccess(false);
        web.getSettings().setAllowContentAccess(true); // System picker and camera results.
        web.getSettings().setGeolocationEnabled(true);
        // The OpenStreetMap tile policy asks apps to identify themselves.
        web.getSettings().setUserAgentString(web.getSettings().getUserAgentString() + " artseen-android");
        web.addJavascriptInterface(new NativeBridge(), "ArtseenNative");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                if (PAGE.equals(url.toString())) return false;
                String scheme = url.getScheme();
                // Links in notes open in the browser; nothing else leaves the app (no intent:, file:, javascript:).
                if ("geo".equals(scheme) || "https".equals(scheme) || "http".equals(scheme)) openExternally(url);
                return true;
            }

            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                if (url.toString().startsWith(ORIGIN + "/folder/") && "GET".equals(request.getMethod())) {
                    WebResourceResponse file = folderResponse(url.getPath());
                    if (file != null) return file;
                } else if (url.toString().startsWith(ORIGIN + "/assets/") || url.toString().startsWith(ORIGIN + "/shared/")) {
                    WebResourceResponse response = assets.shouldInterceptRequest(url);
                    if (response != null) return response;
                } else if ("https".equals(url.getScheme()) && NETWORK_HOSTS.contains(url.getHost())
                        && "GET".equals(request.getMethod())) {
                    return null; // Load from the network (and the WebView cache).
                }
                return new WebResourceResponse("text/plain", "UTF-8", 404, "Not found",
                        null, new ByteArrayInputStream(new byte[0]));
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                             FileChooserParams params) {
                boolean fromApps = appChooserRequested;
                appChooserRequested = false;
                if (!PAGE.equals(view.getUrl()) || pending != null) {
                    callback.onReceiveValue(null);
                    return true;
                }
                pending = callback;
                pickFromApps = fromApps;
                if (acceptsBackup(params.getAcceptTypes())) pickBackup();
                else if (params.isCaptureEnabled()) takePhoto();
                else pickImages(params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
                return true;
            }

            // navigator.geolocation in the page: ask for the Android permission the first time.
            @Override
            public void onGeolocationPermissionsShowPrompt(String origin,
                                                           GeolocationPermissions.Callback callback) {
                if (!isOwnOrigin(origin) || geoCallback != null) {
                    callback.invoke(origin, false, false);
                } else if (hasLocationPermission()) {
                    callback.invoke(origin, true, false);
                } else {
                    geoOrigin = origin;
                    geoCallback = callback;
                    requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION,
                            Manifest.permission.ACCESS_COARSE_LOCATION}, ASK_LOCATION);
                }
            }
        });

        content = new FrameLayout(this);
        content.addView(web, new FrameLayout.LayoutParams(-1, -1));
        setContentView(content);
        ViewCompat.setOnApplyWindowInsetsListener(content, (view, windowInsets) -> {
            Insets insets = windowInsets.getInsets(WindowInsetsCompat.Type.systemBars()
                    | WindowInsetsCompat.Type.displayCutout() | WindowInsetsCompat.Type.ime());
            view.setPadding(insets.left, insets.top, insets.right, insets.bottom);
            return WindowInsetsCompat.CONSUMED;
        });
        ViewCompat.requestApplyInsets(content);
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::handleBack);
        }
        web.loadUrl(PAGE);
        receiveShared(getIntent());
    }

    // Exactly the page's own origin: a prefix test would also pass https://appassets.androidplatform.net.example.
    private static boolean isOwnOrigin(String origin) {
        if (origin == null) return false;
        Uri uri = Uri.parse(origin);
        return "https".equals(uri.getScheme()) && "appassets.androidplatform.net".equals(uri.getHost())
                && uri.getPort() == -1;
    }

    // With launchMode singleTask, sharing into a running artseen arrives here.
    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        receiveShared(intent);
    }

    private File sharedDirectory() {
        File directory = new File(getCacheDir(), "shared");
        if (!directory.isDirectory()) directory.mkdirs();
        return directory;
    }

    // Copies photos shared from another app at once (the read permission is short-lived),
    // then tells the page, which loads them from /shared/<name>.
    @SuppressWarnings("deprecation")
    private void receiveShared(Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        if (!Intent.ACTION_SEND.equals(action) && !Intent.ACTION_SEND_MULTIPLE.equals(action)) return;
        List<Uri> uris = new ArrayList<>();
        // Any app can send to artseen: extras of the wrong type, or that cannot be unpacked, are ignored
        // rather than crashing the app.
        try {
            if (Intent.ACTION_SEND.equals(action)) {
                Object stream = intent.getParcelableExtra(Intent.EXTRA_STREAM);
                if (stream instanceof Uri) addContentUri(uris, (Uri) stream);
            } else {
                ArrayList<?> list = intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
                if (list != null) for (Object item : list) if (item instanceof Uri) addContentUri(uris, (Uri) item);
            }
            ClipData clips = intent.getClipData();
            if (uris.isEmpty() && clips != null) {
                for (int i = 0; i < clips.getItemCount(); i++) addContentUri(uris, clips.getItemAt(i).getUri());
            }
        } catch (RuntimeException failure) {
            Log.w("artseen", "Ignoring a share that could not be read", failure);
        }
        intent.setAction(null); // Handle each share once, also after a rotation.
        if (uris.isEmpty()) return;
        new Thread(() -> {
            List<String> names = new ArrayList<>();
            int count = uris.size(), done = 0;
            shareCancelled = false;
            reportShare(0, count);
            for (Uri uri : uris) {
                if (shareCancelled) break;
                String type = getContentResolver().getType(uri);
                String extension = type != null && type.endsWith("png") ? ".png"
                        : type != null && type.endsWith("webp") ? ".webp" : ".jpg";
                String name = UUID.randomUUID() + extension;
                File target = new File(sharedDirectory(), name);
                try (InputStream in = getContentResolver().openInputStream(uri);
                     OutputStream out = new FileOutputStream(target)) {
                    if (in == null) throw new IOException("No data");
                    byte[] buffer = new byte[64 * 1024];
                    long total = 0;
                    for (int read; (read = in.read(buffer)) > 0; ) {
                        total += read;
                        if (total > MAX_SHARED_BYTES) throw new IOException("Shared file too large");
                        out.write(buffer, 0, read);
                    }
                    names.add(name);
                } catch (IOException | RuntimeException failure) {
                    Log.w("artseen", "Could not copy a shared photo", failure);
                    if (target.exists() && !target.delete()) Log.w("artseen", "Could not delete " + target);
                }
                reportShare(++done, count);
            }
            if (shareCancelled) {
                for (String name : names) {
                    File copied = new File(sharedDirectory(), name);
                    if (copied.exists() && !copied.delete()) Log.w("artseen", "Could not delete " + copied);
                }
                reportShare(-1, count);
                return;
            }
            runOnUiThread(() -> {
                if (names.size() < uris.size()) {
                    Toast.makeText(this, "Some shared photos could not be opened.", Toast.LENGTH_LONG).show();
                }
                if (names.isEmpty() || web == null) return;
                synchronized (sharedWaiting) {
                    sharedWaiting.addAll(names);
                }
                web.evaluateJavascript("window.artseenShared && artseenShared()", null);
            });
        }, "artseen-share").start();
    }

    // How far copying shared photos has got (done -1: stopped after Cancel), for the page's progress window.
    private void reportShare(int done, int total) {
        runOnUiThread(() -> {
            if (web != null) web.evaluateJavascript("window.artseenReceiving && artseenReceiving(" + done + "," + total + ")", null);
        });
    }

    private boolean granted(String permission) {
        return checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED;
    }

    private boolean hasLocationPermission() {
        return granted(Manifest.permission.ACCESS_FINE_LOCATION)
                || granted(Manifest.permission.ACCESS_COARSE_LOCATION);
    }

    private File captureDirectory() {
        return new File(getCacheDir(), "camera");
    }

    private File shareDirectory() {
        return new File(getCacheDir(), "share");
    }

    private File editDirectory() {
        return new File(getCacheDir(), "edit");
    }

    // Camera captures and photos shared for a web search are only needed briefly.
    private void removeOldCaptures() {
        long cutoff = System.currentTimeMillis() - CAPTURE_RETENTION_MS;
        for (File directory : new File[]{captureDirectory(), shareDirectory(), sharedDirectory(), editDirectory()}) {
            File[] expired = directory.listFiles(file -> file.lastModified() < cutoff);
            if (expired == null) continue;
            for (File file : expired) file.delete();
        }
    }

    // Hands a photo to another app through the share sheet: Google Lens for a web search,
    // or WhatsApp, mail and the like. text becomes the caption where the app supports one.
    private Uri writeShareFile(byte[] jpeg) throws IOException {
        File directory = shareDirectory();
        if (!directory.isDirectory() && !directory.mkdirs()) throw new IOException("Cannot create share cache");
        File file = File.createTempFile("artwork-", ".jpg", directory);
        try (FileOutputStream out = new FileOutputStream(file)) {
            out.write(jpeg);
        }
        return FileProvider.getUriForFile(this, getPackageName() + ".capture", file);
    }

    private void shareImage(byte[] jpeg, String title, String text) {
        Uri uri;
        try {
            uri = writeShareFile(jpeg);
        } catch (IOException | IllegalArgumentException failure) {
            Log.w("artseen", "Could not prepare photo for sharing", failure);
            runOnUiThread(() -> Toast.makeText(this, "Could not prepare the photo.", Toast.LENGTH_LONG).show());
            return;
        }
        ArrayList<Uri> uris = new ArrayList<>();
        uris.add(uri);
        startShare(uris, "image/jpeg", title, text);
    }

    /** Opens Android's share sheet for one or several photos already in the share cache. */
    private void startShare(ArrayList<Uri> uris, String type, String title, String text) {
        if (uris.isEmpty()) return;
        Intent send = uris.size() == 1
                ? new Intent(Intent.ACTION_SEND).putExtra(Intent.EXTRA_STREAM, uris.get(0))
                : new Intent(Intent.ACTION_SEND_MULTIPLE).putParcelableArrayListExtra(Intent.EXTRA_STREAM, uris);
        send.setType(type).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        if (text != null && !text.isEmpty()) send.putExtra(Intent.EXTRA_TEXT, text);
        ClipData clip = ClipData.newRawUri("artseen", uris.get(0));
        for (int index = 1; index < uris.size(); index++) clip.addItem(new ClipData.Item(uris.get(index)));
        send.setClipData(clip);
        Intent chooser = Intent.createChooser(send, title)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        runOnUiThread(() -> {
            try {
                startActivity(chooser);
            } catch (ActivityNotFoundException failure) {
                Toast.makeText(this, "No app can take this photo.", Toast.LENGTH_LONG).show();
            }
        });
    }

    @SuppressWarnings("deprecation") // The activity owns a single request and its WebView callback.
    private void takePhoto() {
        try {
            File directory = captureDirectory();
            if (!directory.isDirectory() && !directory.mkdirs()) {
                throw new IOException("Cannot create camera cache");
            }
            cameraFile = File.createTempFile("photo-", ".jpg", directory);
            cameraUri = FileProvider.getUriForFile(this, getPackageName() + ".capture", cameraFile);
            Intent intent = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
            intent.putExtra(MediaStore.EXTRA_OUTPUT, cameraUri);
            intent.setClipData(ClipData.newRawUri("artseen camera image", cameraUri));
            intent.addFlags(URI_FLAGS);
            startActivityForResult(intent, TAKE_PHOTO);
        } catch (IOException | ActivityNotFoundException | SecurityException failure) {
            clearCapture(false);
            finishSelection(null);
            Toast.makeText(this, "Camera unavailable. Try importing a photo.", Toast.LENGTH_LONG).show();
        }
    }

    // Without ACCESS_MEDIA_LOCATION, Android strips the GPS position from picked photos.
    // Ask once, before the first import; the picker opens whatever the answer.
    private void pickImages(boolean multiple) {
        pickMultiple = multiple;
        String permission = Manifest.permission.ACCESS_MEDIA_LOCATION;
        if (Build.VERSION.SDK_INT >= 29 && !granted(permission)
                && !getSharedPreferences(PREFS, MODE_PRIVATE).getBoolean("askedMediaLocation", false)) {
            getSharedPreferences(PREFS, MODE_PRIVATE).edit().putBoolean("askedMediaLocation", true).apply();
            requestPermissions(new String[]{permission}, ASK_MEDIA_LOCATION);
            return;
        }
        openPicker();
    }

    // The system file picker keeps photo locations. GET_CONTENT lets you choose an app instead
    // (Google Photos, a gallery, Files); whether it keeps locations depends on that app.
    private static boolean acceptsBackup(String[] types) {
        if (types == null) return false;
        for (String type : types) if (type != null && type.contains("zip")) return true;
        return false;
    }

    // Restore: any file picker that can open a ZIP file (Drive, Downloads, Files).
    @SuppressWarnings("deprecation")
    private void pickBackup() {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT)
                .addCategory(Intent.CATEGORY_OPENABLE)
                .setType("*/*")
                .putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"application/zip",
                        "application/x-zip-compressed", "application/octet-stream"});
        try {
            startActivityForResult(intent, PICK_BACKUP);
        } catch (ActivityNotFoundException failure) {
            finishSelection(null);
            Toast.makeText(this, "No app can open files.", Toast.LENGTH_LONG).show();
        }
    }

    @SuppressWarnings("deprecation")
    private void openPicker() {
        Intent intent = new Intent(pickFromApps ? Intent.ACTION_GET_CONTENT : Intent.ACTION_OPEN_DOCUMENT)
                .addCategory(Intent.CATEGORY_OPENABLE)
                .setType("image/*")
                .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, pickMultiple);
        if (pickFromApps) intent = Intent.createChooser(intent, "Choose photos with");
        try {
            startActivityForResult(intent, PICK_IMAGES);
        } catch (ActivityNotFoundException failure) {
            finishSelection(null);
            Toast.makeText(this, "Image picker unavailable.", Toast.LENGTH_LONG).show();
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(requestCode, permissions, results);
        if (requestCode == ASK_MEDIA_LOCATION) {
            if (pending != null) openPicker();
        } else if (requestCode == ASK_LOCATION) {
            GeolocationPermissions.Callback callback = geoCallback;
            geoCallback = null;
            if (callback != null) callback.invoke(geoOrigin, hasLocationPermission(), false);
        }
    }

    @Override
    @SuppressWarnings("deprecation")
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == TAKE_PHOTO) {
            boolean captured = pending != null && resultCode == RESULT_OK && cameraUri != null
                    && cameraFile != null && cameraFile.length() > 0;
            Uri result = cameraUri;
            clearCapture(captured);
            finishSelection(captured ? new Uri[]{result} : null);
        } else if (requestCode == PICK_IMAGES) {
            Uri[] picked = resultCode == RESULT_OK ? selectedImages(data) : null;
            // The page gets the photos only after the WebView has looked each one up, which takes a while
            // for hundreds: tell it how many are coming, so it can say so at once.
            if (picked != null && picked.length > 1 && web != null) {
                web.evaluateJavascript("window.artseenPicked && artseenPicked(" + picked.length + ")", null);
            }
            finishSelection(picked);
        } else if (requestCode == EDIT_PHOTO) {
            String key = editKey;
            File file = editFile;
            Uri sent = editUri;
            byte[] before = editDigest;
            editKey = null;
            editFile = null;
            editUri = null;
            editDigest = null;
            // Editors rarely say RESULT_OK; what counts is whether they returned or wrote a photo.
            Uri returned = data != null ? data.getData() : null;
            new Thread(() -> readEdited(key, file, sent, returned, before), "artseen-edit").start();
        } else if (requestCode == PICK_BACKUP) {
            Uri uri = resultCode == RESULT_OK && data != null ? data.getData() : null;
            finishSelection(uri != null ? new Uri[]{uri} : null);
        } else if (requestCode == PICK_FOLDER) {
            Uri tree = resultCode == RESULT_OK && data != null ? data.getData() : null;
            String chosen = tree != null ? keepBackupFolder(tree) : null;
            if (web != null) web.evaluateJavascript("artseenFolderChosen(" + (chosen == null ? "null" : JSONObject.quote(chosen)) + ")", null);
        } else if (requestCode == PICK_RESTORE_FOLDER) {
            Uri tree = resultCode == RESULT_OK && data != null ? data.getData() : null;
            new Thread(() -> {
                String listing = null;
                if (tree != null) {
                    try {
                        listing = new JSONObject().put("name", folderName(tree)).put("files", indexFolder(tree)).toString();
                    } catch (Exception failure) {
                        Log.w("artseen", "Cannot read the folder", failure);
                    }
                }
                String reply = listing == null ? "null" : JSONObject.quote(listing);
                runOnUiThread(() -> { if (web != null) web.evaluateJavascript("artseenRestoreFolder(" + reply + ")", null); });
            }, "artseen-folder").start();
        } else if (requestCode == SAVE_EXPORT) {
            boolean ready = false;
            if (resultCode == RESULT_OK && data != null && data.getData() != null) {
                try {
                    exportUri = data.getData();
                    exportStream = getContentResolver().openOutputStream(exportUri, "w");
                    ready = exportStream != null;
                } catch (IOException | SecurityException failure) {
                    Log.w("artseen", "Cannot write the backup file", failure);
                }
            }
            if (web != null) web.evaluateJavascript("artseenExportReady(" + ready + ")", null);
        }
    }

    private Uri[] selectedImages(Intent data) {
        if (data == null) return null;
        List<Uri> uris = new ArrayList<>();
        ClipData clips = data.getClipData();
        if (clips == null) {
            addContentUri(uris, data.getData());
        } else {
            for (int i = 0; i < clips.getItemCount(); i++) {
                addContentUri(uris, clips.getItemAt(i).getUri());
            }
        }
        return uris.isEmpty() ? null : uris.toArray(new Uri[0]);
    }

    // Only content from other apps: never a file path, and never artseen's own provider, through which
    // another app could otherwise get artseen to read its private cache files for it.
    private void addContentUri(List<Uri> uris, Uri uri) {
        if (isForeignContent(uri)) uris.add(uri);
    }

    private boolean isForeignContent(Uri uri) {
        return uri != null && "content".equals(uri.getScheme())
                && !(getPackageName() + ".capture").equals(uri.getAuthority());
    }

    private void clearCapture(boolean keepFile) {
        if (cameraUri != null) revokeUriPermission(cameraUri, URI_FLAGS);
        if (!keepFile && cameraFile != null) cameraFile.delete();
        cameraFile = null;
        cameraUri = null;
    }

    // Closes the backup file; a cancelled or failed export removes the half-written file.
    private synchronized boolean closeExport(boolean discard) {
        boolean ok = exportStream != null;
        try {
            if (exportStream != null) exportStream.close();
        } catch (IOException failure) {
            ok = false;
        }
        if (discard && exportUri != null) {
            try {
                DocumentsContract.deleteDocument(getContentResolver(), exportUri);
            } catch (Exception ignored) {
                // The file stays; the page reports that the export did not finish.
            }
        }
        if (discard && exportFile != null && !exportFile.delete()) Log.w("artseen", "Could not delete " + exportFile);
        exportStream = null;
        exportUri = null;
        exportFile = null;
        return ok && !discard;
    }


    // ---------- Back up to folder ----------
    // You pick a folder once (say Documents/artseen); artseen keeps permission to write there, so it
    // survives updates and needs no storage permission. The folder holds what a backup ZIP holds:
    // artseen.json, README.txt, photos/ and notes/. The page decides what to write; this lists,
    // writes, renames and (for restoring) reads files by path, and nothing outside that folder.

    // The backup folder, while artseen may still read and write it (you can take that away in settings).
    private Uri savedFolder() {
        String saved = getSharedPreferences(PREFS, MODE_PRIVATE).getString("backupFolder", null);
        if (saved == null) return null;
        Uri tree = Uri.parse(saved);
        for (UriPermission permission : getContentResolver().getPersistedUriPermissions()) {
            if (permission.getUri().equals(tree) && permission.isReadPermission() && permission.isWritePermission()) return tree;
        }
        return null;
    }

    // Keeps the folder picked for backups; lets go of the one before. Returns its name, or null.
    private String keepBackupFolder(Uri tree) {
        try {
            getContentResolver().takePersistableUriPermission(tree, URI_FLAGS);
            Uri before = savedFolder();
            if (before != null && !before.equals(tree)) {
                getContentResolver().releasePersistableUriPermission(before, URI_FLAGS);
            }
            getSharedPreferences(PREFS, MODE_PRIVATE).edit().putString("backupFolder", tree.toString()).apply();
            return folderName(tree);
        } catch (Exception failure) {
            Log.w("artseen", "Cannot keep the backup folder", failure);
            return null;
        }
    }

    private String folderName(Uri tree) {
        Uri root = DocumentsContract.buildDocumentUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree));
        try (Cursor cursor = getContentResolver().query(root, new String[]{Document.COLUMN_DISPLAY_NAME}, null, null, null)) {
            if (cursor != null && cursor.moveToFirst() && cursor.getString(0) != null) return cursor.getString(0);
        } catch (Exception failure) {
            Log.w("artseen", "No folder name", failure);
        }
        return "backup folder";
    }

    // Lists the folder and its photos/ and notes/ folders: {"photos/<id>.jpg": size, …} (size -1 if unknown).
    private synchronized JSONObject indexFolder(Uri tree) throws Exception {
        closeFolderFile(true);
        folderTree = null;
        folderFiles.clear();
        folderDirs.clear();
        JSONObject files = new JSONObject();
        String root = DocumentsContract.getTreeDocumentId(tree);
        folderDirs.put("", root);
        listFolder(tree, root, "", files);
        for (String sub : new String[]{"photos", "notes"}) {
            String id = folderDirs.get(sub);
            if (id != null) listFolder(tree, id, sub + "/", files);
        }
        folderTree = tree;
        return files;
    }

    private void listFolder(Uri tree, String dirId, String prefix, JSONObject files) throws Exception {
        Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, dirId);
        String[] columns = {Document.COLUMN_DOCUMENT_ID, Document.COLUMN_DISPLAY_NAME, Document.COLUMN_MIME_TYPE, Document.COLUMN_SIZE};
        try (Cursor cursor = getContentResolver().query(children, columns, null, null, null)) {
            if (cursor == null) throw new IOException("Cannot list the folder");
            while (cursor.moveToNext()) {
                String id = cursor.getString(0), name = cursor.getString(1), type = cursor.getString(2);
                if (id == null || name == null) continue;
                if (Document.MIME_TYPE_DIR.equals(type)) {
                    if (prefix.isEmpty() && ("photos".equals(name) || "notes".equals(name))) folderDirs.put(name, id);
                    continue;
                }
                String path = prefix + name;
                if (!FOLDER_PATH.matcher(path).matches()) continue;
                folderFiles.put(path, DocumentsContract.buildDocumentUriUsingTree(tree, id));
                files.put(path, cursor.isNull(3) ? -1 : cursor.getLong(3));
            }
        }
    }

    private static String mimeOf(String name) {
        String lower = name.toLowerCase(java.util.Locale.ROOT);
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".webp")) return "image/webp";
        if (lower.endsWith(".gif")) return "image/gif";
        if (lower.endsWith(".avif")) return "image/avif";
        if (lower.endsWith(".json")) return "application/json";
        if (lower.endsWith(".txt")) return "text/plain";
        return "application/octet-stream";
    }

    // A file the page asked for while restoring from a folder: only one listed in that folder.
    private WebResourceResponse folderResponse(String urlPath) {
        if (urlPath == null || !urlPath.startsWith("/folder/")) return null;
        Uri file = folderFiles.get(urlPath.substring("/folder/".length()));
        if (file == null) return null;
        try {
            InputStream in = getContentResolver().openInputStream(file);
            return in == null ? null : new WebResourceResponse("application/octet-stream", null, in);
        } catch (Exception failure) {
            Log.w("artseen", "Cannot read from the folder", failure);
            return null;
        }
    }

    // Closes the file being written; a failed one is removed, so it is not taken for a finished one.
    private synchronized boolean closeFolderFile(boolean discard) {
        boolean ok = folderStream != null;
        try {
            if (folderStream != null) folderStream.close();
        } catch (IOException failure) {
            ok = false;
        }
        if ((discard || !ok) && folderPath != null) {
            Uri file = folderFiles.remove(folderPath);
            try {
                if (file != null) DocumentsContract.deleteDocument(getContentResolver(), file);
            } catch (Exception ignored) {
                // Left behind; its size will not match, so the next backup writes it again.
            }
        }
        folderStream = null;
        folderPath = null;
        return ok && !discard;
    }

    private void finishSelection(Uri[] uris) {
        ValueCallback<Uri[]> callback = pending;
        pending = null;
        if (callback != null) callback.onReceiveValue(uris);
    }

    private void openExternally(Uri url) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, url));
        } catch (ActivityNotFoundException failure) {
            Toast.makeText(this, "No app can open this link.", Toast.LENGTH_LONG).show();
        }
    }

    private void deliverDownload(String key, String name, String type, String failure) {
        runOnUiThread(() -> {
            if (web == null) return;
            web.evaluateJavascript("artseenDownloaded(" + JSONObject.quote(key) + ","
                    + (name == null ? "null" : JSONObject.quote(name)) + ","
                    + (type == null ? "null" : JSONObject.quote(type)) + ","
                    + (failure == null ? "null" : JSONObject.quote(failure)) + ")", null);
        });
    }

    /**
     * Downloads one image for a note into sharedDirectory(), where the page reads it from
     * /shared/<name>. Only https, at most MAX_DOWNLOAD_BYTES, and only data Android can decode
     * as an image. Returns {name, MIME type}. Runs on a background thread.
     */
    private String[] downloadImage(String address) throws IOException {
        URL url = new URL(address);
        // Redirects are followed here, one at a time, so that each address is checked like the first.
        for (int hop = 0; ; hop++) {
            if (!"https".equals(url.getProtocol())) throw new IOException("Only https images are downloaded");
            requirePublicHost(url.getHost());
            HttpURLConnection connection = (HttpURLConnection) url.openConnection();
            try {
                connection.setConnectTimeout(15000);
                connection.setReadTimeout(30000);
                connection.setInstanceFollowRedirects(false);
                connection.setRequestProperty("Accept", "image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8");
                connection.setRequestProperty("User-Agent", "artseen-android");
                int status = connection.getResponseCode();
                if (status >= 300 && status < 400) {
                    String location = connection.getHeaderField("Location");
                    if (location == null || hop >= 5) throw new IOException("Too many redirects");
                    url = new URL(url, location);
                    continue;
                }
                return readDownload(connection, status);
            } finally {
                connection.disconnect();
            }
        }
    }

    /**
     * Note images come from addresses in the note's text, which may be pasted from anywhere or come
     * with a restored backup. Only public internet hosts are contacted, never the phone itself or
     * the local network (a router's or printer's web page, say).
     */
    private static void requirePublicHost(String host) throws IOException {
        if (host == null || host.isEmpty()) throw new IOException("No host");
        for (java.net.InetAddress address : java.net.InetAddress.getAllByName(host)) {
            byte[] raw = address.getAddress();
            boolean uniqueLocal = raw.length == 16 && (raw[0] & 0xfe) == 0xfc; // fc00::/7
            boolean sharedSpace = raw.length == 4 && (raw[0] & 0xff) == 100 && (raw[1] & 0xc0) == 64; // 100.64/10
            if (address.isLoopbackAddress() || address.isAnyLocalAddress() || address.isLinkLocalAddress()
                    || address.isSiteLocalAddress() || address.isMulticastAddress() || uniqueLocal || sharedSpace) {
                throw new IOException("Only images on the public internet are downloaded");
            }
        }
    }

    private String[] readDownload(HttpURLConnection connection, int status) throws IOException {
        if (status != HttpURLConnection.HTTP_OK) throw new IOException("HTTP " + status);
        if (connection.getContentLengthLong() > MAX_DOWNLOAD_BYTES) throw new IOException("Image too large");
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        try (InputStream in = connection.getInputStream()) {
            byte[] buffer = new byte[64 * 1024];
            for (int read; (read = in.read(buffer)) > 0; ) {
                bytes.write(buffer, 0, read);
                if (bytes.size() > MAX_DOWNLOAD_BYTES) throw new IOException("Image too large");
            }
        }
        return storeImage("note-", bytes.toByteArray());
    }

    /**
     * Saves image data into sharedDirectory() for the page, as prefix + a random name. Only data
     * Android can decode as an image; formats the WebView cannot show (HEIC, say) become JPEG.
     * Returns {name, MIME type}.
     */
    private String[] storeImage(String prefix, byte[] data) throws IOException {
        BitmapFactory.Options bounds = new BitmapFactory.Options();
        bounds.inJustDecodeBounds = true;
        BitmapFactory.decodeByteArray(data, 0, data.length, bounds);
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0 || bounds.outMimeType == null) throw new IOException("Not an image");
        // A small file can claim an enormous picture; one the page cannot decode would crash it.
        long pixels = (long) bounds.outWidth * bounds.outHeight;
        if (pixels > MAX_IMAGE_PIXELS) throw new IOException("Image too large");
        String type = bounds.outMimeType;
        if (!java.util.Set.of("image/jpeg", "image/png", "image/webp", "image/gif", "image/avif").contains(type)) {
            Bitmap bitmap = decodeSampled(data, pixels);
            if (bitmap == null) throw new IOException("Cannot decode " + type);
            ByteArrayOutputStream jpeg = new ByteArrayOutputStream();
            bitmap.compress(Bitmap.CompressFormat.JPEG, 92, jpeg);
            bitmap.recycle();
            data = jpeg.toByteArray();
            type = "image/jpeg";
        }
        String extension = type.endsWith("png") ? ".png" : type.endsWith("webp") ? ".webp"
                : type.endsWith("gif") ? ".gif" : type.endsWith("avif") ? ".avif" : ".jpg";
        String name = prefix + UUID.randomUUID() + extension;
        try (OutputStream out = new FileOutputStream(new File(sharedDirectory(), name))) {
            out.write(data);
        }
        return new String[]{name, type};
    }

    // Decodes image data at the largest power-of-two reduction that stays within MAX_DECODE_PIXELS.
    private static Bitmap decodeSampled(byte[] data, long pixels) throws IOException {
        BitmapFactory.Options options = new BitmapFactory.Options();
        options.inSampleSize = 1;
        while (pixels / ((long) options.inSampleSize * options.inSampleSize) > MAX_DECODE_PIXELS) options.inSampleSize *= 2;
        try {
            return BitmapFactory.decodeByteArray(data, 0, data.length, options);
        } catch (OutOfMemoryError failure) {
            throw new IOException("Image too large to decode");
        }
    }

    private static byte[] readAll(InputStream in, int limit) throws IOException {
        if (in == null) throw new IOException("No data");
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        byte[] buffer = new byte[64 * 1024];
        for (int read; (read = in.read(buffer)) > 0; ) {
            bytes.write(buffer, 0, read);
            if (bytes.size() > limit) throw new IOException("Image too large");
        }
        return bytes.toByteArray();
    }

    private static byte[] digest(File file) throws IOException {
        try (InputStream in = new java.io.FileInputStream(file)) {
            java.security.MessageDigest sha = java.security.MessageDigest.getInstance("SHA-256");
            byte[] buffer = new byte[64 * 1024];
            for (int read; (read = in.read(buffer)) > 0; ) sha.update(buffer, 0, read);
            return sha.digest();
        } catch (java.security.NoSuchAlgorithmException failure) {
            throw new IOException(failure);
        }
    }

    private synchronized void closeEditFile(boolean discard) {
        try {
            if (editStream != null) editStream.close();
        } catch (IOException failure) {
            Log.w("artseen", "Could not close the photo for editing", failure);
        }
        editStream = null;
        if (discard && editFile != null && !editFile.delete()) Log.w("artseen", "Could not delete " + editFile);
        if (discard) editFile = null;
    }

    /**
     * Opens the photo written by beginEditFile/writeEditFile in an editor (Snapseed, Google Photos…)
     * through Android's Edit action, with permission to write over it. Without an app that takes
     * Edit, it goes through the share sheet instead, and the page explains how to bring the
     * edited copy back. Runs on the UI thread.
     */
    @SuppressWarnings("deprecation")
    private void launchEditor(String key, String type, byte[] before) {
        File file = editFile;
        if (file == null || !file.isFile() || before == null) {
            deliverEdit(key, null, null, "error");
            return;
        }
        Uri uri;
        try {
            uri = FileProvider.getUriForFile(this, getPackageName() + ".capture", file);
        } catch (IllegalArgumentException failure) {
            deliverEdit(key, null, null, "error");
            return;
        }
        Intent edit = new Intent(Intent.ACTION_EDIT)
                .setDataAndType(uri, type)
                .putExtra(MediaStore.EXTRA_OUTPUT, uri)
                .addFlags(URI_FLAGS);
        edit.setClipData(ClipData.newRawUri("artseen photo", uri));
        if (!getPackageManager().queryIntentActivities(edit, 0).isEmpty()) {
            editKey = key;
            editUri = uri;
            editDigest = before;
            try {
                startActivityForResult(edit, EDIT_PHOTO);
                return;
            } catch (ActivityNotFoundException | SecurityException failure) {
                Log.w("artseen", "Could not open a photo editor", failure);
                editKey = null;
                editUri = null;
                editDigest = null;
            }
        }
        // The file stays in the cache for the app to read; the daily clean-up removes it.
        editFile = null;
        ArrayList<Uri> uris = new ArrayList<>();
        uris.add(uri);
        startShare(uris, type, "Edit with", null);
        deliverEdit(key, null, null, "shared");
    }

    /** After the editor: the photo it returned, or the file it wrote over. Background thread. */
    private void readEdited(String key, File file, Uri sent, Uri returned, byte[] before) {
        if (sent != null) revokeUriPermission(sent, URI_FLAGS);
        try {
            if (key == null) return; // The activity was recreated meanwhile; the page has moved on.
            byte[] data = null;
            if (returned != null && !returned.equals(sent) && isForeignContent(returned)) {
                try (InputStream in = getContentResolver().openInputStream(returned)) {
                    data = readAll(in, MAX_EDITED_BYTES);
                } catch (IOException | SecurityException failure) {
                    Log.w("artseen", "Could not read the edited photo", failure);
                }
            }
            if (data == null && file != null && file.isFile() && file.length() > 0
                    && !java.util.Arrays.equals(digest(file), before)) {
                try (InputStream in = new java.io.FileInputStream(file)) {
                    data = readAll(in, MAX_EDITED_BYTES);
                }
            }
            if (data == null) {
                deliverEdit(key, null, null, "unchanged");
                return;
            }
            String[] saved = storeImage("edit-", data);
            deliverEdit(key, saved[0], saved[1], null);
        } catch (IOException | RuntimeException failure) {
            Log.w("artseen", "Could not take back the edited photo", failure);
            deliverEdit(key, null, null, "error");
        } finally {
            if (file != null && !file.delete()) Log.w("artseen", "Could not delete " + file);
        }
    }

    private void deliverEdit(String key, String name, String type, String failure) {
        if (key == null) return;
        runOnUiThread(() -> {
            if (web == null) return;
            web.evaluateJavascript("artseenEdited(" + JSONObject.quote(key) + ","
                    + (name == null ? "null" : JSONObject.quote(name)) + ","
                    + (type == null ? "null" : JSONObject.quote(type)) + ","
                    + (failure == null ? "null" : JSONObject.quote(failure)) + ")", null);
        });
    }

    private void deliverText(String key, String text, String failure) {
        deliverText(key, text, null, failure);
    }

    private void deliverText(String key, String text, String layout, String failure) {
        runOnUiThread(() -> {
            if (web == null) return;
            web.evaluateJavascript("artseenText(" + JSONObject.quote(key) + ","
                    + JSONObject.quote(text == null ? "" : text) + ","
                    + (failure == null ? "null" : JSONObject.quote(failure)) + ","
                    + (layout == null ? "null" : JSONObject.quote(layout)) + ")", null);
        });
    }

    /**
     * The recognised lines with their corner points, grouped in ML Kit's blocks, as JSON:
     * {"blocks":[{"lines":[{"text":"…","corners":[x0,y0,x1,y1,x2,y2,x3,y3]}]}]}. The page
     * rebuilds paragraphs from the line positions (see layoutText in artseen.js).
     */
    static String layout(Text result) {
        JSONArray blocks = new JSONArray();
        try {
            for (Text.TextBlock block : result.getTextBlocks()) {
                JSONArray lines = new JSONArray();
                for (Text.Line line : block.getLines()) {
                    JSONObject item = new JSONObject().put("text", line.getText());
                    android.graphics.Point[] points = line.getCornerPoints();
                    Rect box = line.getBoundingBox();
                    JSONArray corners = new JSONArray();
                    if (points != null && points.length == 4) {
                        for (android.graphics.Point point : points) corners.put(point.x).put(point.y);
                    } else if (box != null) {
                        corners.put(box.left).put(box.top).put(box.right).put(box.top)
                                .put(box.right).put(box.bottom).put(box.left).put(box.bottom);
                    }
                    if (corners.length() == 8) item.put("corners", corners);
                    lines.put(item);
                }
                blocks.put(new JSONObject().put("lines", lines));
            }
            return new JSONObject().put("blocks", blocks).toString();
        } catch (org.json.JSONException failure) {
            return null;
        }
    }

    /** Methods the page calls as {@code ArtseenNative.*}. They run on a WebView background thread. */
    private final class NativeBridge {
        @JavascriptInterface
        public void searchImage(String jpegBase64) {
            share(jpegBase64, "Search the web with", null);
        }

        @JavascriptInterface
        public void sharePhoto(String jpegBase64, String caption) {
            share(jpegBase64, "Share with", caption);
        }

        private void share(String jpegBase64, String title, String text) {
            // The page keeps the message (caption and any notes) under 20,000 characters; an Intent cannot carry much more.
            if (text != null && text.length() > MAX_SHARE_TEXT) text = text.substring(0, MAX_SHARE_TEXT);
            try {
                shareImage(Base64.decode(jpegBase64, Base64.DEFAULT), title, text);
            } catch (IllegalArgumentException failure) {
                runOnUiThread(() -> Toast.makeText(MainActivity.this, "Could not read the photo.",
                        Toast.LENGTH_LONG).show());
            }
        }

        /** Several photos: the page adds them one at a time, then sends them together. */
        @JavascriptInterface
        public boolean addSharePhoto(String jpegBase64) {
            try {
                Uri uri = writeShareFile(Base64.decode(jpegBase64, Base64.DEFAULT));
                synchronized (shareQueue) {
                    shareQueue.add(uri);
                }
                return true;
            } catch (IOException | IllegalArgumentException failure) {
                Log.w("artseen", "Could not prepare photo for sharing", failure);
                return false;
            }
        }

        @JavascriptInterface
        public void sharePhotos(String caption) {
            ArrayList<Uri> uris;
            synchronized (shareQueue) {
                uris = new ArrayList<>(shareQueue);
                shareQueue.clear();
            }
            startShare(uris, "image/jpeg", "Share with", caption);
        }

        @JavascriptInterface
        public void clearSharePhotos() {
            synchronized (shareQueue) {
                shareQueue.clear();
            }
        }

        @JavascriptInterface
        public void cancelShared() {
            shareCancelled = true;
        }

        @JavascriptInterface
        public String takeShared() {
            synchronized (sharedWaiting) {
                JSONArray names = new JSONArray(sharedWaiting);
                sharedWaiting.clear();
                return names.toString();
            }
        }


        // Back up to folder: {"name": …} of the backup folder, or "" if there is none (or no permission).
        @JavascriptInterface
        public String backupFolder() {
            Uri tree = savedFolder();
            if (tree == null) return "";
            try {
                return new JSONObject().put("name", folderName(tree)).toString();
            } catch (Exception failure) {
                return "";
            }
        }

        // Opens Android's folder picker: for backups (kept, with permission to write) or to restore from.
        @JavascriptInterface
        public void chooseFolder(boolean forBackup) {
            runOnUiThread(() -> {
                Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE)
                        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | (forBackup ? Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                                | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION | Intent.FLAG_GRANT_PREFIX_URI_PERMISSION : 0));
                Uri saved = savedFolder();
                // Starts in the backup folder, or in Documents, where a new folder "artseen" can be made.
                intent.putExtra(DocumentsContract.EXTRA_INITIAL_URI, saved != null
                        ? DocumentsContract.buildDocumentUriUsingTree(saved, DocumentsContract.getTreeDocumentId(saved))
                        : DocumentsContract.buildDocumentUri("com.android.externalstorage.documents", "primary:Documents"));
                try {
                    startActivityForResult(intent, forBackup ? PICK_FOLDER : PICK_RESTORE_FOLDER);
                } catch (ActivityNotFoundException failure) {
                    web.evaluateJavascript(forBackup ? "artseenFolderChosen(null)" : "artseenRestoreFolder(null)", null);
                }
            });
        }

        // Lists the backup folder before a backup: JSON {path: size}, or "" if it cannot be reached.
        @JavascriptInterface
        public String folderList() {
            Uri tree = savedFolder();
            if (tree == null) return "";
            try {
                return indexFolder(tree).toString();
            } catch (Exception failure) {
                Log.w("artseen", "Cannot list the backup folder", failure);
                return "";
            }
        }

        // Starts writing one file of the backup folder (replacing it if there); then writeFolder, finishFolderFile.
        @JavascriptInterface
        public boolean beginFolderFile(String path) {
            synchronized (MainActivity.this) {
                closeFolderFile(true);
                Uri tree = folderTree;
                if (tree == null || path == null || !FOLDER_PATH.matcher(path).matches()) return false;
                try {
                    int slash = path.indexOf('/');
                    String dir = slash < 0 ? "" : path.substring(0, slash), name = path.substring(slash + 1);
                    String dirId = folderDirs.get(dir);
                    if (dirId == null) {
                        Uri made = DocumentsContract.createDocument(getContentResolver(),
                                DocumentsContract.buildDocumentUriUsingTree(tree, folderDirs.get("")), Document.MIME_TYPE_DIR, dir);
                        if (made == null) return false;
                        dirId = DocumentsContract.getDocumentId(made);
                        folderDirs.put(dir, dirId);
                    }
                    // Replaced by a new file rather than overwritten: not every storage shortens a file it overwrites.
                    Uri old = folderFiles.remove(path);
                    if (old != null) DocumentsContract.deleteDocument(getContentResolver(), old);
                    Uri file = DocumentsContract.createDocument(getContentResolver(),
                            DocumentsContract.buildDocumentUriUsingTree(tree, dirId), mimeOf(name), name);
                    if (file == null) return false;
                    folderFiles.put(path, file);
                    folderPath = path;
                    folderStream = getContentResolver().openOutputStream(file, "w");
                    return folderStream != null;
                } catch (Exception failure) {
                    Log.w("artseen", "Cannot write to the backup folder", failure);
                    closeFolderFile(true);
                    return false;
                }
            }
        }

        @JavascriptInterface
        public boolean writeFolder(String base64) {
            synchronized (MainActivity.this) {
                if (folderStream == null) return false;
                try {
                    folderStream.write(Base64.decode(base64, Base64.DEFAULT));
                    return true;
                } catch (IOException | IllegalArgumentException failure) {
                    Log.w("artseen", "Backup folder write failed", failure);
                    return false;
                }
            }
        }

        @JavascriptInterface
        public boolean finishFolderFile() {
            return closeFolderFile(false);
        }

        @JavascriptInterface
        public void cancelFolderFile() {
            closeFolderFile(true);
        }

        // A photo's earlier file, when its name changed (an edited PNG is saved as JPEG): only in photos/.
        @JavascriptInterface
        public boolean deleteFolderFile(String path) {
            synchronized (MainActivity.this) {
                if (path == null || !path.startsWith("photos/") || !FOLDER_PATH.matcher(path).matches()) return false;
                Uri file = folderFiles.remove(path);
                try {
                    return file != null && DocumentsContract.deleteDocument(getContentResolver(), file);
                } catch (Exception failure) {
                    Log.w("artseen", "Cannot delete in the backup folder", failure);
                    return false;
                }
            }
        }

        // artseen-new.json becomes artseen.json once it is complete, so the folder always has a whole one.
        @JavascriptInterface
        public boolean replaceFolderFile(String from, String to) {
            synchronized (MainActivity.this) {
                if (from == null || to == null || !FOLDER_PATH.matcher(from).matches() || !FOLDER_PATH.matcher(to).matches()
                        || from.contains("/") || to.contains("/")) return false;
                Uri source = folderFiles.get(from);
                if (source == null) return false;
                try {
                    Uri old = folderFiles.remove(to);
                    if (old != null) DocumentsContract.deleteDocument(getContentResolver(), old);
                    Uri renamed = DocumentsContract.renameDocument(getContentResolver(), source, to);
                    if (renamed == null) return false;
                    folderFiles.remove(from);
                    folderFiles.put(to, renamed);
                    return true;
                } catch (Exception failure) {
                    Log.w("artseen", "Cannot rename in the backup folder", failure);
                    return false;
                }
            }
        }

        // Export archive: ask where to save, then the page calls writeExport repeatedly and finishExport.
        @JavascriptInterface
        public void beginExport(String fileName) {
            runOnUiThread(() -> {
                closeExport(true);
                Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT)
                        .addCategory(Intent.CATEGORY_OPENABLE)
                        .setType("application/zip")
                        .putExtra(Intent.EXTRA_TITLE, fileName);
                try {
                    startActivityForResult(intent, SAVE_EXPORT);
                } catch (ActivityNotFoundException failure) {
                    web.evaluateJavascript("artseenExportReady(false)", null);
                }
            });
        }

        @JavascriptInterface
        public boolean writeExport(String base64) {
            synchronized (MainActivity.this) {
                if (exportStream == null) return false;
                try {
                    exportStream.write(Base64.decode(base64, Base64.DEFAULT));
                    return true;
                } catch (IOException | IllegalArgumentException failure) {
                    Log.w("artseen", "Backup write failed", failure);
                    return false;
                }
            }
        }

        /**
         * Export archive → Share to an app: the backup is written to the app's cache, then offered to
         * the app you pick. Returns "ok", "space" (not enough free space) or "error".
         */
        @JavascriptInterface
        public String beginShareExport(String fileName, double expectedBytes) {
            synchronized (MainActivity.this) {
                closeExport(true);
                File directory = shareDirectory();
                if (!directory.isDirectory() && !directory.mkdirs()) return "error";
                // An earlier shared backup is no longer needed and may be large.
                File[] old = directory.listFiles(file -> file.getName().endsWith(".zip"));
                if (old != null) for (File file : old) if (!file.delete()) Log.w("artseen", "Could not delete " + file);
                if (directory.getUsableSpace() < expectedBytes + 50L * 1024 * 1024) return "space";
                String safe = fileName.replaceAll("[^A-Za-z0-9._-]", "_");
                try {
                    exportFile = new File(directory, safe.isEmpty() ? "artseen-backup.zip" : safe);
                    exportStream = new FileOutputStream(exportFile);
                    return "ok";
                } catch (IOException failure) {
                    Log.w("artseen", "Could not create backup for sharing", failure);
                    closeExport(true);
                    return "error";
                }
            }
        }

        @JavascriptInterface
        public boolean finishExport() {
            File shared;
            boolean ok;
            synchronized (MainActivity.this) {
                shared = exportFile;
                ok = closeExport(false);
            }
            if (ok && shared != null) {
                try {
                    Uri uri = FileProvider.getUriForFile(MainActivity.this, getPackageName() + ".capture", shared);
                    ArrayList<Uri> uris = new ArrayList<>();
                    uris.add(uri);
                    startShare(uris, "application/zip", "Send backup to", null);
                } catch (IllegalArgumentException failure) {
                    Log.w("artseen", "Could not share backup", failure);
                    return false;
                }
            }
            return ok;
        }

        @JavascriptInterface
        public void cancelExport() {
            closeExport(true);
        }

        // Saving a note: downloads one image it links to; the answer comes back as artseenDownloaded(...).
        @JavascriptInterface
        public void downloadImage(String key, String address) {
            new Thread(() -> {
                try {
                    String[] saved = MainActivity.this.downloadImage(address);
                    deliverDownload(key, saved[0], saved[1], null);
                } catch (IOException | RuntimeException failure) {
                    Log.w("artseen", "Could not download a note image", failure);
                    deliverDownload(key, null, null, String.valueOf(failure.getMessage()));
                }
            }, "artseen-download").start();
        }

        // Edit in another app: the page writes the photo in pieces, then calls editPhoto.
        @JavascriptInterface
        public boolean beginEditFile(String extension) {
            synchronized (MainActivity.this) {
                closeEditFile(true);
                File directory = editDirectory();
                if (!directory.isDirectory() && !directory.mkdirs()) return false;
                String suffix = ".png".equals(extension) || ".webp".equals(extension) ? extension : ".jpg";
                try {
                    editFile = File.createTempFile("photo-", suffix, directory);
                    editStream = new FileOutputStream(editFile);
                    return true;
                } catch (IOException failure) {
                    Log.w("artseen", "Could not prepare the photo for editing", failure);
                    closeEditFile(true);
                    return false;
                }
            }
        }

        @JavascriptInterface
        public boolean writeEditFile(String base64) {
            synchronized (MainActivity.this) {
                if (editStream == null) return false;
                try {
                    editStream.write(Base64.decode(base64, Base64.DEFAULT));
                    return true;
                } catch (IOException | IllegalArgumentException failure) {
                    Log.w("artseen", "Could not write the photo for editing", failure);
                    return false;
                }
            }
        }

        /** The answer comes back as artseenEdited(key, name, type, failure). */
        @JavascriptInterface
        public void editPhoto(String key, String type) {
            byte[] before = null;
            synchronized (MainActivity.this) {
                closeEditFile(false);
                try {
                    if (editFile != null) before = digest(editFile);
                } catch (IOException failure) {
                    Log.w("artseen", "Could not read the photo for editing", failure);
                }
            }
            String mime = "image/png".equals(type) || "image/webp".equals(type) ? type : "image/jpeg";
            byte[] original = before;
            runOnUiThread(() -> launchEditor(key, mime, original));
        }

        // A downloaded or edited image the page has stored; the daily clean-up would remove it too.
        @JavascriptInterface
        public void deleteShared(String name) {
            if (name != null && name.matches("(note|edit)-[0-9a-f-]+\\.(jpg|png|webp|gif|avif)")) {
                new File(sharedDirectory(), name).delete();
            }
        }

        // The Paste button in a note. Android lets the app in front read the clipboard.
        @JavascriptInterface
        public String clipboardText() {
            ClipData clip = clipboard == null ? null : clipboard.getPrimaryClip();
            if (clip == null || clip.getItemCount() == 0) return "";
            CharSequence text = clip.getItemAt(0).coerceToText(MainActivity.this);
            return text == null ? "" : text.toString();
        }

        // About artseen: the installed version, and what a problem report needs (Android, WebView, phone).
        // Shown only on the page; it leaves the phone only if the user copies it somewhere.
        @JavascriptInterface
        public String appInfo() {
            JSONObject info = new JSONObject();
            try {
                PackageInfo app = getPackageManager().getPackageInfo(getPackageName(), 0);
                info.put("version", app.versionName);
                info.put("code", Build.VERSION.SDK_INT >= 28 ? app.getLongVersionCode() : app.versionCode);
                info.put("installed", app.firstInstallTime);
                info.put("updated", app.lastUpdateTime);
                if (!BuildConfig.GIT_COMMIT.isEmpty()) info.put("commit", BuildConfig.GIT_COMMIT);
            } catch (PackageManager.NameNotFoundException | JSONException failure) {
                Log.w("artseen", "No package info", failure);
            }
            try {
                info.put("android", Build.VERSION.RELEASE);
                info.put("sdk", Build.VERSION.SDK_INT);
                info.put("device", Build.MANUFACTURER + " " + Build.MODEL);
                PackageInfo webView = WebView.getCurrentWebViewPackage();
                if (webView != null) info.put("webview", webView.packageName + " " + webView.versionName);
            } catch (JSONException failure) {
                Log.w("artseen", "No device info", failure);
            }
            return info.toString();
        }

        // Copy details in About artseen. Plain text only, and short.
        @JavascriptInterface
        public boolean copyText(String text) {
            if (clipboard == null || text == null || text.length() > 4000) return false;
            clipboard.setPrimaryClip(ClipData.newPlainText("artseen", text));
            return true;
        }

        @JavascriptInterface
        public void useAppChooser() {
            appChooserRequested = true;
        }

        @JavascriptInterface
        public void recognizeText(String key, String jpegBase64) {
            Bitmap decoded;
            try {
                byte[] bytes = Base64.decode(jpegBase64, Base64.DEFAULT);
                BitmapFactory.Options bounds = new BitmapFactory.Options();
                bounds.inJustDecodeBounds = true;
                BitmapFactory.decodeByteArray(bytes, 0, bytes.length, bounds);
                decoded = bounds.outWidth > 0 && bounds.outHeight > 0
                        ? decodeSampled(bytes, (long) bounds.outWidth * bounds.outHeight) : null;
            } catch (IllegalArgumentException | IOException failure) {
                decoded = null;
            }
            if (decoded == null) {
                deliverText(key, null, "Unreadable image");
                return;
            }
            Bitmap image = decoded;
            runOnUiThread(() -> {
                if (web == null) return;
                if (recognizer == null) {
                    // Bundled Latin model: works offline, no Play Services download.
                    recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS);
                }
                recognizer.process(InputImage.fromBitmap(image, 0))
                        .addOnSuccessListener(result -> deliverText(key, result.getText(), layout(result), null))
                        .addOnFailureListener(failure -> {
                            Log.w("artseen", "Text recognition failed", failure);
                            deliverText(key, null, String.valueOf(failure.getMessage()));
                        })
                        .addOnCompleteListener(done -> image.recycle());
            });
        }
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        handleBack();
    }

    // Closes the top dialog, then leaves the current visit or section, then exits.
    private void handleBack() {
        web.evaluateJavascript("""
                (() => {
                    const open = document.querySelectorAll('dialog[open]');
                    if (!open.length) return !!(window.artseenBack && window.artseenBack());
                    const dialog = open[open.length - 1];
                    if (dialog.dispatchEvent(new Event('cancel', {cancelable: true}))) dialog.close();
                    return true;
                })()
                """, handled -> {
            if (!"true".equals(handled)) finish();
        });
    }

    @Override
    protected void onDestroy() {
        finishSelection(null);
        clearCapture(false);
        if (geoCallback != null) geoCallback.invoke(geoOrigin, false, false);
        geoCallback = null;
        if (recognizer != null) recognizer.close();
        recognizer = null;
        closeExport(true);
        // An editor still open on the photo may yet save over it; the daily clean-up removes it.
        closeEditFile(editKey == null);
        content.removeView(web);
        web.destroy();
        web = null;
        super.onDestroy();
    }
}
