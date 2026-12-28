# artseen for Android

artseen (pronounced “art scene”) is an offline personal art archive for Android. The bundled HTML contains the UI, gallery, search, collection and session logic, and IndexedDB storage. The Java activity handles the WebView, camera, Android document picker, system navigation, location permissions, and on-device text recognition (ML Kit, with the Latin model bundled in the APK) for label photos.

The app requests no camera or broad storage permissions. Its network access is for maps: OpenStreetMap tiles from tile.openstreetmap.org, and place search on nominatim.openstreetmap.org, which receives only the text you search for; and for the images in notes: when you save a note (or tap **Download images** in it), the app downloads the images the note links to, over https only, up to 15 MB each and only files that are images, so the note can be reread offline. The WebView itself blocks every other host, and the archive itself never leaves the device. **Share** and **Search** (in an artwork view; **Search the web** in an enlarged photo) are the exceptions, and only when you tap them: they hand a copy of that photo (at most 3000 px for Share, with the title, artist, place and date as caption; 2048 px for a search) to the app you pick in Android’s share sheet, such as WhatsApp or Google Lens. Photos shared *into* artseen from other apps are copied into the archive like imported photos. **Notes** keep what you want to remember about an artwork, its artist or a visit: tap **Note** in an artwork view, or **＋ → Add note** in a visit, and paste a reply copied from ChatGPT or another assistant (or write your own). The text keeps its Markdown formatting (headings, lists, bold, links, which open in your browser), the images it links to are saved into the archive, and notes are searchable. A note about the artist shows with every artwork by that artist. Leaflet 1.9.4 (BSD-2-Clause, `app/src/main/assets/leaflet/`) draws the map. It asks for location the first time it needs your current position (to place an artwork you have just photographed), and for media location before the first import so picked photos keep their GPS position. It delegates capture to the installed camera app and lets you choose images through Android's system picker. Archive data lives in the app's WebView storage. Browser archives are separate. Uninstalling or clearing app data removes the app archive, and photos taken or imported in artseen are full copies, so they may be the only ones left. **Export archive** (footer) either saves everything as one ZIP file in a folder you choose, or shares it with an app you pick (Drive, Nextcloud, email; it is first written to the app cache, which is cleared after a day): `artseen.json` with all details and a `photos/` folder with every photo, readable without artseen. **Restore from backup** adds a backup’s contents back; it replaces items that exist in both and deletes nothing. The app asks the system to keep its storage, shows the last backup date, and reminds you in the archive when something has changed since the last backup: after a week, or after a day if 30 or more photos were added (never backed up: once there are 3 artworks or 10 photos). **Later** hides the reminder for three days.

## Build and run

Use Android Studio with Android SDK Platform 36 and a JDK supported by Gradle 8.13 (JDK 17 works). Open this directory as a project, select Gradle 8.13 if Studio asks for a distribution, sync, then run the `app` configuration on a connected device or emulator. The first build needs access to Gradle, Google Maven, and Maven Central.

On Ubuntu, with Android SDK Platform 36 configured via `ANDROID_HOME` and Gradle 8.13 on your PATH:

```sh
gradle :app:assembleDebug
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

The APK contains text recognition only for 64-bit ARM phones (almost every phone since about 2017), which keeps it near 17 MB instead of 47 MB; to run it in an x86 emulator or on an old 32-bit phone, add `x86_64` or `armeabi-v7a` to `abiFilters` in `app/build.gradle`. Release builds (`assembleRelease`, with your own signing) are also shrunk with R8.

With `keystore.properties` in place (see Release), debug builds are signed with the release key, so they install over a released artseen and back again as the same app, keeping its archive.

With a USB-connected Pixel, enable USB debugging and accept its authorization prompt. Update Android System WebView if the device has an old version. The minimum Android SDK is 26.

## Release

Releases are signed APKs attached to a GitHub release; the web page (`docs/`, published with GitHub Pages) links to `releases/latest/download/artseen.apk`, so the asset must always be named `artseen.apk`.

1. Once: create a signing key and keep it, with its password, backed up for good. Every update must be signed with the same key, or phones refuse to install it over the old version (and uninstalling deletes the archive).
   `keytool -genkeypair -v -keystore ~/keys/artseen-release.jks -alias artseen -keyalg RSA -keysize 4096 -validity 36500`
2. Once: copy `keystore.properties.example` to `keystore.properties` (git-ignored) and fill in the path and passwords.
3. Raise `versionCode` (by one) and `versionName` in `app/build.gradle`, and commit.
4. `gradle :app:assembleRelease`, then copy `app/build/outputs/apk/release/app-release.apk` to `artseen.apk`. Check it installs over the previous release on a phone.
5. On GitHub, Releases → Draft a new release: tag `v<versionName>`, a few lines of notes, attach `artseen.apk`, publish.

## Maintain

Edit `app/src/main/assets/artseen.html` for screens, metadata, or archive behavior. Open that same file in a desktop browser for quick feedback. Rebuild the app to test native camera/picker behavior. Keep the application ID, WebView asset URL, and IndexedDB name stable across updates so an existing archive remains accessible.

Edit `app/src/main/java/art/artseen/MainActivity.java` for Android-specific integration. The project is MIT-licensed. There is no Node build step or JavaScript framework.

## First device check

1. Tap **＋** (bottom right on a phone, **Add** on a wider screen) and choose **Take photo**. Photograph an artwork, then its label; tap the tag button under the label photo and check that its text fills the description and that a location appears. With a label set in capitals, the artist and title arrive in normal case (“Vincent van Gogh”, “The red room”) while the description keeps the text as read; type a title in capitals and tap **Aa** beside it to fix it, again to undo. Before saving, set **Gallery visit** to **＋ New visit**: saving creates a visit named after the place (or the date), opens it, and the next artwork you add goes into it. Go back to the Archive and add another artwork there: the form picks that visit for you (same day, within 300 m), and says so under the field; an artwork from elsewhere stays out. Then try **Add artwork → From another app…**: a list of photo apps opens, and photos picked in Google Photos or the gallery arrive in the form.
2. Tap **＋ → New gallery visit** and start one with Place set to a gallery name; check that a map position is found, and that the pin on its card and **show on map** after the date on its page open the Map there. Inside it, tap **＋** (the menu now reads “Add to” the visit) → **Choose photos** and pick about six photos of artworks and labels at once; they arrive under Photos to sort. Check that labels get a Label badge and the photos split into groups; move one photo into a new group, merge two groups, delete one group with its bin button, then Save all. Labelled groups get a title from the label; the rest stay untitled.
   Then try it backwards: Add artwork → Choose photos, pick several older photos of different artworks and save them as one artwork. Open it, tap **Edit**, then **Several artworks in these photos? Split them…**, check the suggested boxes (tap a photo to split or join, mark the label), choose a visit at the bottom, and split. Each box becomes its own artwork; a labelled box is named from its label.
   Add two artworks outside any visit with photos taken at the same place on the same day: the archive suggests making them a gallery visit. Accept once, and choose Not now once on another pair. A single artwork outside a visit, seen on the day and near an existing visit, gets an **Add to visit** suggestion.
   Make a second visit on the same day, open its Edit form and choose **Merge into another visit…**: the first visit is listed as Same day, and after confirming, all artworks and photos to sort end up there. In an artwork view, use **Change** next to Gallery visit to move it to another visit or to No visit.
   In Google Photos, select three photos, tap Share and choose **artseen**: it opens and asks for **New artwork** or **Into a gallery visit…**. Try both, once with artseen closed and once with it already open.
   Copy a ChatGPT reply that has several images, open an artwork, tap **Add note → Paste** and Save note: the images download (the note shows “saving images…”), then the note opens with its headings, lists and images; tap an image to enlarge it. Turn on airplane mode and add another note with images: they show as “not saved yet”, and **Download images** saves them once you are back online. Search the archive for a word from the note.
   Tap **Export archive → Save as a file…**, save to Downloads, then **Export archive → Share to an app…** and send it to Drive. Open the ZIP on a computer: the photos folder should show every photo. Then tap **Restore from backup**, pick that file, and check that nothing is lost or duplicated.
3. Open the Map tab: the visit appears as a pin. Edit an artwork outside a visit, tap Set on map, move the pin and save; check its pin on the map and that tapping it opens the artwork. Tap a photo in an artwork view and pinch, drag and double-tap to zoom.
   In the archive, open the sliders button beside the search field and tap **Not in a visit** and **Needs details**: a dot on the button shows filters are on, and the count reads “X of Y artworks”. Sort by **Artist A–Z** and **Date seen** and check the headings.
   Long-press an artwork (or tap the tick button beside the search field), tap two more, and try **Artist…**, **Collection… → New collection**, **Visit…**, **Share** (several photos go to one app, e.g. WhatsApp) and **Delete**. Back ends selecting.
4. Tap a saved artwork: it opens for viewing. Tap Edit, change the Place, save, and check that you return to the updated view.
5. Edit the artwork, import two images in one selection, and tap the star under another photo: it gets the Cover badge, the other star turns off, the photos stay in place, and after saving the artwork view opens on that photo. A label photo can be the cover too.
6. Add a title and notes. Force-stop and reopen the app, then search for a word from the notes and enlarge the photos.
7. Cancel the picker and camera once each. Reopen each action and check that it still accepts a selection.
8. Turn on airplane mode and verify that the archive and imported photos still open.

This package contains source. The build and device checks require a local Android SDK.
