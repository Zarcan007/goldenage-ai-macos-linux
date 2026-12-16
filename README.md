# Golden Age AI for macOS and Linux

This repository packages the original [Golden Age AI](https://github.com/goldenage-interactive/goldenage-ai) app for macOS and Linux. The interface and app version match the upstream Windows release.

Download installers from **Releases**:

- macOS Apple Silicon: `.dmg`
- Linux x64: `.deb` or `.AppImage`

To install the AppImage from a terminal, download the AppImage and `install-appimage.sh` into the same directory, then run:

```sh
chmod +x install-appimage.sh
./install-appimage.sh Golden-Age-AI-Linux-x86_64-<version>.AppImage
```

The script installs the AppImage under `~/.local/opt` and adds an application-menu entry. The app checks this repository for platform-compatible releases. Upstream Windows releases are downloaded, unpacked, and rebuilt here.
