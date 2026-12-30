# Golden Age AI for macOS and Linux

This repository builds macOS and Linux installers from each release of the upstream [Golden Age AI](https://github.com/goldenage-interactive/goldenage-ai) Windows app. It packages the same app interface and version, with native platform binaries for the local AI and image engines.

## Downloads

Open [Releases](https://github.com/goldenage-interactive/goldenage-ai-macos-linux/releases/latest) and download the files for your system:

- **macOS Apple Silicon:** `Golden-Age-AI-macOS-arm64-<version>.dmg`
- **Linux x64 (recommended):** `Golden-Age-AI-Linux-x86_64-<version>.AppImage`
- **Linux x64 (Debian/Ubuntu):** `Golden-Age-AI-Linux-amd64-<version>.deb`

Open the macOS DMG and drag the app into Applications. The app is signed ad-hoc but not notarized by Apple, so macOS may block the first launch. If it does, run this once in Terminal:

```sh
xattr -cr "/Applications/Golden Age AI.app"
```

Image generation on macOS needs macOS 26 or later.

Make the Linux AppImage executable (`chmod +x`) and launch it. To add it to the desktop application menu, download `install-appimage.sh` and `golden-age-ai.png` from the same release alongside the AppImage, then run:

```sh
chmod +x install-appimage.sh
./install-appimage.sh Golden-Age-AI-Linux-x86_64-<version>.AppImage
```

## Updates

The app checks for updates after launch and every four hours, shows release notes and asks first. Linux AppImage builds download and install the update in the app. On macOS, confirming opens the release page so you can download the new DMG (in-app installation needs an Apple Developer certificate). Debian package users can install a newer `.deb` from Releases.

When a new Windows release appears in the upstream repository, the build workflow extracts that version, prepares the native macOS/Linux engines, builds the installers, and publishes the platform installers and updater feeds under the matching version tag. Each build is launched once on Linux and macOS to check that the main window opens. The workflow also runs when the packaging files change (publishing only from `main`) and can be started manually from GitHub Actions.
