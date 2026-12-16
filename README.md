# Golden Age AI for macOS and Linux

This repository builds macOS and Linux installers from each release of the upstream [Golden Age AI](https://github.com/goldenage-interactive/goldenage-ai) Windows app. It packages the same app interface and version, with native platform binaries for the local AI and image engines.

## Downloads

Open [Releases](https://github.com/Zarcan007/goldenage-ai-macos-linux/releases/latest) and download the files for your system:

- **macOS Apple Silicon:** `Golden-Age-AI-macOS-arm64-<version>.dmg`
- **Linux x64 (recommended):** `Golden-Age-AI-Linux-x86_64-<version>.AppImage`
- **Linux x64 (Debian/Ubuntu):** `Golden-Age-AI-Linux-amd64-<version>.deb`

The macOS DMG can be opened and the app dragged into Applications. Linux AppImage can be launched directly. To add it to the desktop application menu, download `install-appimage.sh` and `golden-age-ai.png` from the same release alongside the AppImage, then run:

```sh
chmod +x install-appimage.sh
./install-appimage.sh Golden-Age-AI-Linux-x86_64-<version>.AppImage
```

## Updates

The app checks for updates after launch and every four hours. It shows release notes and asks before downloading; after confirmation, it installs the matching macOS or Linux build and restarts. Linux AppImage and macOS app updates are delivered through the GitHub release feeds. Debian package users can install a newer `.deb` from Releases.

When a new Windows release appears in the upstream repository, the build workflow extracts that version, prepares the native macOS/Linux engines, builds the installers, and publishes the platform installers and updater feeds under the matching version tag. The workflow also runs when its release pipeline changes and can be started manually from GitHub Actions.
