import type { CapacitorConfig } from '@capacitor/cli';

// PRODUCTION native config: the App Store app.
//
// appId com.apneamate.app is the App Store record's bundle id and can never
// change once submitted. Staging ships as com.apneamate.stg from the staging
// repo, so the two apps install side by side. This file is environment-
// specific: a staging-to-prod overlay must NOT copy staging's version over it.
//
// There is intentionally no `server` block. A `server.url` here would make the
// native app a remote webview of a Lovable preview: rejected by Apple (4.2 /
// 2.5.2), broken offline, and dead as soon as that preview URL rotates.
// For live-reload during development use: npx cap run ios --live-reload
const config: CapacitorConfig = {
  appId: 'com.apneamate.app',
  appName: 'Apnea Mate',
  webDir: 'dist',
  ios: {
    // 'never', not 'always'. With 'always' WKWebView insets its scroll view by the
    // safe area, so the notch clearance becomes a scroll offset that vanishes on
    // relaunch or on scrollTo(0, 0). With 'never' the insets come from
    // env(safe-area-inset-*) (see index.css .app-container and .safe-area-top)
    // and padding cannot be scrolled away.
    contentInset: 'never',
  },
  android: {
    allowMixedContent: false,
  },
  plugins: {
    SplashScreen: {
      launchAutoHide: false,
      backgroundColor: '#0b1a24',
      showSpinner: false,
    },
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#0b1a24',
      overlaysWebView: true,
    },
    Keyboard: {
      resize: 'native',
      resizeOnFullScreen: true,
    },
  },
};

export default config;
