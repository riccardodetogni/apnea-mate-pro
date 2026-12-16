import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import { isNative } from "@/lib/platform";

// Native app only: cap the WKWebView zoom at 1. iOS zooms the whole page in when a
// field with a font under 16px gets focus, and Capacitor only turns off the pinch
// gesture, so the user could not zoom back out: the page stayed at 16/14 and
// panned sideways, fixed bottom nav included (tester report, Dec 2026). Not on the
// website, where maximum-scale would also block pinch-zoom on Android browsers.
if (isNative) {
  document
    .querySelector('meta[name="viewport"]')
    ?.setAttribute(
      "content",
      "width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover",
    );
}

createRoot(document.getElementById("root")!).render(<App />);
