# Golden Age AI for macOS and Linux

This repository packages the original [Golden Age AI](https://github.com/goldenage-interactive/goldenage-ai) app for macOS and Linux. The interface and app version match the upstream Windows release.

The current installers are in [`downloads/v0.1.9/`](downloads/v0.1.9/):

- macOS Apple Silicon: `Golden-Age-AI-macOS-arm64-0.1.9.dmg`
- Linux x64: `Golden-Age-AI-Linux-amd64-0.1.9.deb`
- Linux x64: `Golden-Age-AI-Linux-x86_64-0.1.9.AppImage`

To install the AppImage from a terminal, download the AppImage and `install-appimage.sh` into the same directory, then run:

```sh
chmod +x install-appimage.sh
./install-appimage.sh Golden-Age-AI-Linux-x86_64-0.1.9.AppImage
```

The script installs the AppImage under `~/.local/opt` and adds an application-menu entry. Every six hours, this repository checks for a new upstream Windows release, extracts the app, and builds matching macOS/Linux installers into a new `downloads/<version>/` directory.
