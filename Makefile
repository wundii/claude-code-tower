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

.PHONY: help image install dev ui build check test test-claude e2e e2e-update fmt bindings audit version icons desktop-entry shell clean

help: ## Diese Übersicht
	@grep -E '^[a-z0-9-]+:.*## ' $(MAKEFILE_LIST) | awk -F':.*## ' '{printf "  make %-11s %s\n", $$1, $$2}'

image: ## Dev-Image bauen
	docker compose build tools

install: ## Node-Abhängigkeiten installieren (aktualisiert pnpm-lock.yaml)
	$(RUN) "pnpm install"

dev: ## App mit Hot-Reload starten (Fenster auf dem Desktop)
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

# Unter Wayland kommt das Fenster-Icon nicht aus der App, sondern aus dem Starter-Eintrag, der
# zur App-ID des Fensters ("tower", der Name des Programms) passt. Das .deb bringt ihn mit; für
# `make dev` legt dieses Ziel einen an. Läuft auf dem Host, nicht im Container.
DESKTOP_ENTRY := $(HOME)/.local/share/applications/tower.desktop
desktop-entry: ## Starter-Eintrag für `make dev` anlegen (Fenster-Icon unter Wayland)
	@mkdir -p $(dir $(DESKTOP_ENTRY))
	@printf '%s\n' '[Desktop Entry]' 'Type=Application' 'Name=Tower (dev)' \
		'Comment=Behält deine Claude-Code-Sessions im Blick' \
		'Exec=make -C $(CURDIR) dev' 'Icon=$(CURDIR)/assets/icons/tower.svg' \
		'Categories=Development;' 'StartupWMClass=tower' > $(DESKTOP_ENTRY)
	@echo "$(DESKTOP_ENTRY) geschrieben. Tower neu starten, damit das Icon erscheint."

shell: ## Shell im Dev-Container
	docker compose run --rm --entrypoint bash tools

clean: ## Build-Artefakte löschen (Caches bleiben)
	$(RUN) "rm -rf target ui/dist"
