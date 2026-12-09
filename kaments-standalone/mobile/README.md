# Kaments for Android

The Android project packages the React app in `../frontend` and connects to
the existing Kaments API. Its application ID is `com.kaments.app`. Confirm
this ID before creating the Google Play listing.

## Build and run

Install Node.js 22 or newer, Yarn Classic, and Android Studio with the Android
SDK for API 36. Set the build URL to your deployed Kaments HTTPS origin.
Use the site URL without a path or `/api`.

From the repository root:

```bash
yarn --cwd frontend install --frozen-lockfile
npm --prefix mobile ci
REACT_APP_BACKEND_URL=https://your-kaments-host.example npm --prefix mobile run sync
npm --prefix mobile run open
```

If your backend sets an explicit `CORS_ORIGINS` list, append
`https://localhost` to that comma-separated list so the Android WebView can
call the API. This is the app's local origin. The API and shared post URLs
use the configured HTTPS host.

In Android Studio, run the `app` configuration on an emulator or connected
device. Check sign-in and email verification, opening and sharing a post,
uploading an attachment, and using the Android Back button.

## Release

Run the sync command after frontend changes. In Android Studio, use
**Build → Generate Signed App Bundle or APK → Android App Bundle** to produce
a signed `.aab`. Keep the signing keystore outside the repository. Increment
`versionCode` in `android/app/build.gradle` before uploading each new release
to Google Play.

Deploy the web build through the existing Render workflow. Publish the Android
bundle through Google Play for the same frontend changes to reach installed apps.
