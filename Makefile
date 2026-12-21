# Alle Befehle laufen im Dev-Container (ADR 0007). Auf dem Host ist nur Docker nötig.
UID := $(shell id -u)
GID := $(shell id -g)
RENDER_GID := $(shell getent group render | cut -d: -f3)
VIDEO_GID := $(shell getent group video | cut -d: -f3)
TZ ?= $(shell timedatectl show -p Timezone --value 2>/dev/null || cat /etc/timezone)
export UID GID RENDER_GID VIDEO_GID TZ

RUN := docker compose run --rm tools
E2E := docker compose run --rm e2e
# tauri::generate_context! erwartet, dass frontendDist existiert, auch bei reinen Rust-Läufen
DIST := mkdir -p ui/dist &&
INSTALL := pnpm install --frozen-lockfile

.PHONY: help image install dev ui build check test test-claude e2e e2e-update readme-shots fmt bindings audit version icons desktop-entry shell clean

help: ## Diese Übersicht
	@grep -E '^[a-z0-9-]+:.*## ' $(MAKEFILE_LIST) | awk -F':.*## ' '{printf "  make %-11s %s\n", $$1, $$2}'

image: ## Dev-Image bauen
	docker compose build tools

install: ## Node-Abhängigkeiten installieren (aktualisiert pnpm-lock.yaml)
	$(RUN) "pnpm install"

dev: ## App mit Hot-Reload starten (Fenster auf dem Desktop)
	@scripts/host-browsers.sh
	docker compose up dev

ui: ## Nur die Oberfläche auf http://localhost:5173 (Beispieldaten, ohne Kern)
	docker compose up ui

build: ## .deb bauen → target/release/bundle/deb/
	$(RUN) "$(INSTALL) && pnpm tauri build --bundles deb"

check: ## Format, Lint, Typen, erzeugte Dateien aktuell
	$(RUN) "$(DIST) $(INSTALL) && cargo fmt --all --check && cargo clippy --workspace --all-targets -- -D warnings && pnpm lint && pnpm typecheck"

test: ## Tests von Kern, Brücke und Oberfläche
	$(RUN) "$(DIST) $(INSTALL) && cargo nextest run --workspace && pnpm test"

test-claude: ## Test gegen das echte Claude Code des Hosts (braucht Anmeldung, kostet etwas Kontingent)
	docker compose run --rm dev sh -c "mkdir -p ui/dist && cargo nextest run -p tower-core --run-ignored ignored-only --no-capture"

e2e: ## Screenshot-Tests der Oberfläche (Beispieldaten)
	$(E2E) "npx playwright test"

e2e-update: ## Referenzbilder der Screenshot-Tests neu aufnehmen
	$(E2E) "npx playwright test --update-snapshots"

readme-shots: ## Bilder der README neu aufnehmen (Beispieldaten) → assets/readme/
	$(E2E) "npx playwright test --config playwright.readme.config.ts"

fmt: ## Alles formatieren
	$(RUN) "cargo fmt --all && pnpm format"

bindings: ## Aus dem Kern erzeugte Dateien der Oberfläche neu schreiben (Typen, Beispieldaten)
	$(RUN) "$(DIST) TOWER_WRITE_GENERATED=1 cargo nextest run -p tower-app generated"

audit: ## Abhängigkeiten prüfen (Sicherheitslücken, Lizenzen)
	$(RUN) "cargo deny check && pnpm audit --prod"

version: ## Version setzen, z. B. make version V=1.2.3 (ADR 0014)
	@scripts/set-version.sh "$(V)"

icons: ## App-Icons aus assets/icons/tower.svg erzeugen
	$(RUN) "rsvg-convert -w 1024 -h 1024 assets/icons/tower.svg -o assets/icons/source.png && pnpm tauri icon assets/icons/source.png -o assets/icons && cd assets/icons && rm -rf android ios Square*.png StoreLogo.png icon.ico icon.icns"

# Eintrag „Tower (dev)“ im Startmenü, der `make dev` startet. Läuft auf dem Host, nicht im
# Container. Das Fenster-Icon kommt unter Wayland aus dem Starter-Eintrag, der genauso heißt wie
# die App-ID des Fensters: `tower-dev` für die Dev-App, `Tower` für das installierte .deb.
# Eigener Dateiname: `tower.desktop` würde den Eintrag des installierten Pakets überdecken,
# und „Tower“ im Startmenü würde die Dev-App starten.
DESKTOP_ENTRY := $(HOME)/.local/share/applications/tower-dev.desktop
desktop-entry: ## Eintrag „Tower (dev)“ im Startmenü anlegen, der `make dev` startet
	@mkdir -p $(dir $(DESKTOP_ENTRY))
	@printf '%s\n' '[Desktop Entry]' 'Type=Application' 'Name=Tower (dev)' \
		'Comment=Behält deine Claude-Code-Sessions im Blick' \
		'Exec=make -C $(CURDIR) dev' 'Icon=$(CURDIR)/assets/icons/tower-dev.svg' \
		'Categories=Development;' 'Terminal=false' > $(DESKTOP_ENTRY)
	@# Die Taskleiste von KDE liest den Eintrag aus ihrem Zwischenspeicher, nicht aus der Datei.
	@if command -v kbuildsycoca6 >/dev/null; then kbuildsycoca6 >/dev/null 2>&1 || true; fi
	@echo "$(DESKTOP_ENTRY) geschrieben: „Tower (dev)“ steht jetzt im Startmenü."

shell: ## Shell im Dev-Container
	docker compose run --rm --entrypoint bash tools

clean: ## Build-Artefakte löschen (Caches bleiben)
	$(RUN) "rm -rf target ui/dist"
