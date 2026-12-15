# Dev-Image: komplette Toolchain (Rust, Node/pnpm, Tauri-Build-Abhängigkeiten).
# Basis = Host-Release, damit das gebaute Paket auf dem Host läuft (ADR 0007).
FROM ubuntu:26.04

ARG UID=1000
ARG GID=1000
ENV DEBIAN_FRONTEND=noninteractive

RUN apt-get update && apt-get install -y --no-install-recommends \
        build-essential pkg-config curl ca-certificates git file xdg-utils tzdata locales \
        libwebkit2gtk-4.1-dev libgtk-3-dev librsvg2-dev libayatana-appindicator3-dev \
        libsecret-1-dev libdbus-1-dev libssl-dev libxdo-dev \
        nodejs npm \
    && rm -rf /var/lib/apt/lists/* \
    && locale-gen de_DE.UTF-8 en_US.UTF-8 en_GB.UTF-8

RUN npm install -g pnpm@12

# Container-User mit Host-UID/GID, damit keine root-eigenen Dateien im Repo entstehen
RUN (userdel -r ubuntu 2>/dev/null || true) && (groupdel ubuntu 2>/dev/null || true) \
    && groupadd -g "${GID}" dev && useradd -m -u "${UID}" -g "${GID}" -s /bin/bash dev \
    && mkdir -p "/run/user/${UID}" && chown dev:dev "/run/user/${UID}" && chmod 700 "/run/user/${UID}"

USER dev
ENV PATH=/home/dev/.cargo/bin:$PATH \
    npm_config_store_dir=/home/dev/.pnpm-store

RUN curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs \
        | sh -s -- -y --profile minimal --component clippy,rustfmt \
    && curl -L --proto '=https' --tlsv1.2 -sSf \
        https://raw.githubusercontent.com/cargo-bins/cargo-binstall/main/install-from-binstall-release.sh | bash \
    && cargo binstall -y cargo-nextest cargo-deny \
    && mkdir -p /home/dev/.cargo/registry /home/dev/.cargo/git /home/dev/.pnpm-store

# rsvg-convert für `make icons` (SVG → PNG) und Schriften für die Dev-App.
# Eigene Schicht am Ende, damit die Toolchain-Schichten im Cache bleiben.
USER root
RUN apt-get update && apt-get install -y --no-install-recommends \
        librsvg2-bin fonts-noto-core fonts-noto-color-emoji \
    && rm -rf /var/lib/apt/lists/*
USER dev

# Diktieren in der Dev-App (Spec 0022): Aufnahme, Erkennung und der Weg über die Grafikeinheit.
USER root
RUN apt-get update && apt-get install -y --no-install-recommends \
        pipewire-bin whisper.cpp libggml0-backend-vulkan mesa-vulkan-drivers \
    && rm -rf /var/lib/apt/lists/*
USER dev

WORKDIR /workspace
