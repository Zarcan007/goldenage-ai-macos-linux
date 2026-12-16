#!/usr/bin/env bash
set -euo pipefail

if [[ $# -ne 1 || ! -f "$1" ]]; then
  echo "Usage: $0 /path/to/Golden-Age-AI-Linux-<arch>-<version>.AppImage" >&2
  exit 2
fi

appimage=$(realpath "$1")
install_dir="${HOME}/.local/opt/golden-age-ai"
applications_dir="${XDG_DATA_HOME:-${HOME}/.local/share}/applications"
icons_dir="${XDG_DATA_HOME:-${HOME}/.local/share}/icons/hicolor/512x512/apps"
installed_app="${install_dir}/Golden-Age-AI.AppImage"

mkdir -p "$install_dir" "$applications_dir"
install -m 755 "$appimage" "$installed_app"

icon_name=applications-office
script_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
if [[ -f "${script_dir}/golden-age-ai.png" ]]; then
  mkdir -p "$icons_dir"
  install -m 644 "${script_dir}/golden-age-ai.png" "${icons_dir}/golden-age-ai.png"
  icon_name=golden-age-ai
fi

cat >"${applications_dir}/golden-age-ai.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=Golden Age AI
Comment=Offline AI assistant
Exec=${installed_app}
Icon=${icon_name}
Terminal=false
Categories=Utility;
EOF

echo "Installed Golden Age AI to ${installed_app}"
echo "The app is available in your application menu."
