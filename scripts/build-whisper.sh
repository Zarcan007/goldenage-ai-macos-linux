#!/usr/bin/env bash
# whisper.cpp macOS için hazır komut satırı programı yayınlamıyor: kaynaktan derlenir.
set -euo pipefail
git clone -q --depth 1 --branch v1.9.6 https://github.com/ggml-org/whisper.cpp native/whisper
cmake -S native/whisper -B native/whisper/build -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=OFF -DGGML_NATIVE=OFF -DGGML_OPENMP=OFF
cmake --build native/whisper/build --target whisper-cli -j 4
mkdir -p vendor/whisper/cpu
cp native/whisper/build/bin/whisper-cli vendor/whisper/cpu/
