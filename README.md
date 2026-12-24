# RUBOUT — Offline Chalkboard Game (Chrome Extension)

Replaces Chrome's offline error screen with the 40-level **RUBOUT** chalkboard demon platformer.

## 1. Test Locally in Chrome
1. Open `chrome://extensions` in Chrome.
2. Turn ON **Developer mode** (top right).
3. Click **Load unpacked** and select this `rubout-chrome-extension` folder.
4. Click the extension icon in your toolbar to play anytime — or disconnect Wi-Fi and open any website to launch it automatically!

## 2. Publish & Auto-Update for Everyone (Chrome Web Store + GitHub)
1. Push this folder to a GitHub repository.
2. Zip the contents of `rubout-chrome-extension/` (`manifest.json`, `background.js`, `game.html`, `icons/`).
3. Upload the `.zip` to the [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole).
4. Whenever you update the game:
   - Bump `"version"` in `manifest.json` (e.g. `"1.0.1"`).
   - Upload the new `.zip` (or automate it with GitHub Actions on `git push`).
   - **Chrome automatically updates every user who already installed the extension.**

## 3. Host on Your Personal Website (Offline PWA)
You can also upload `game.html` to your personal website or GitHub Pages. With a Service Worker (`sw.js`), visitors can play offline and automatically receive your latest updates whenever they are online.
