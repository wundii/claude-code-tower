# Tower

**Tower behält deine Claude-Code-Sessions im Blick.** Ein Desktop-Programm für Linux, das viele Sessions von [Claude Code](https://claude.com/claude-code) nebeneinander führt: Es zeigt, welche gerade arbeitet, welche auf dich wartet und welche dich braucht, und lässt dich in jeder davon schreiben, ohne zwischen Terminals zu wechseln.

Tower ersetzt Claude Code nicht. Es startet und steuert das Claude Code, das auf deinem Rechner installiert und angemeldet ist.

![Tower mit einer Session, in der du dran bist: links die Projekte mit ihren Sessions, rechts die Unterhaltung mit einem Vorschlag im Eingabefeld](assets/readme/session.png)

## Was Tower kann

- **Projekte und Sessions in einer Seitenleiste.** Ein Projekt ist ein Ordner, darunter stehen seine Sessions mit ihrem Zustand: arbeitet, du bist dran, braucht dich, ruht. Sessions lassen sich umbenennen, anpinnen und stummschalten, ein Suchfeld filtert beides. Projekte lassen sich einzeln oder alle auf einmal einklappen, ihr Menü öffnet den Ordner im Dateimanager oder in einem Terminal. Nach `/clear` fragt Tower nach einem neuen Namen.
- **Neue Session oder eine frühere fortsetzen.** Eine neue Session bekommt auf Wunsch gleich ihren Namen und ihr Modell; ein Modell, dessen Wochenlimit aufgebraucht ist, ist ausgegraut. Welches Modell vorgewählt ist, legst du in den Einstellungen fest. Der Dialog zeigt dazu die fortsetzbaren Sessions des Ordners mit Titel, letzter Aktivität und letzter Nachricht.
- **Übersicht je Projekt.** Ein Klick auf den Namen eines Projekts zeigt eine Abflugtafel, oben das, was dort auf dich wartet: Sessions mit Rückfrage, fertige Sessions mit ihrem Vorschlag zum Absenden und Merge Requests zum Reviewen. Darunter stehen die Sessions, die arbeiten und ruhen, und die fortsetzbaren; daneben, was zu pullen und zu pushen ist, Stashes, Merge Requests und die letzten Änderungen.
- **Die Unterhaltung, sauber gezeichnet.** Antworten laufen sichtbar ein, Markdown und Code stehen als Blöcke mit Kopier-Knopf, Werkzeugaufrufe als eine Zeile, deren Einzelheiten ein Klick zeigt. Jede Antwort lässt sich als Markdown kopieren, jede eigene Nachricht ebenso, und ein langer eingefügter Text klappt dort per Klick wieder auf. Mermaid-Diagramme stehen gezeichnet in den Farben von Tower da, ein Klick öffnet sie groß zum Zoomen, sie lassen sich als Bild oder Quelltext kopieren und als SVG oder PNG speichern. Bittest du Claude um eine Skizze oder einen Grundriss, steht die Zeichnung ebenso direkt in der Antwort. Baut Claude Klänge, spielt sie dort ein kleiner Player mit Wellenform, mehrere stehen als Liste zum Vergleichen. Nennt eine Antwort eine HTML- oder PDF-Datei, öffnet ein Klick auf ihren Namen sie im Browser oder im PDF-Betrachter, eine Markdown-Datei im Datei-Betrachter. Die Scrollleiste zeigt, wo deine eigenen Nachrichten stehen.
- **Bilder direkt in der Unterhaltung.** Liest, schreibt oder ändert Claude ein Bild, steht es unter der Zeile des Aufrufs, ein geändertes SVG vorher und nachher nebeneinander. Ein Klick öffnet es im Betrachter. Bilder, die du selbst schickst, stehen als Vorschaubilder an deiner Nachricht.
- **PDFs samt Inhalt.** Liest Claude ein PDF, steht es mit seinen ersten Seiten in der Unterhaltung. Der Betrachter zeigt alle Seiten mit Zoom und markierbarem Text, dazu die Dateien, die im PDF stecken, etwa die XML einer E-Rechnung: zum Ansehen, Speichern oder Öffnen.
- **Was Bash geändert hat.** Legt ein Befehl Dateien an, ändert oder löscht er welche, hängt ihr Diff direkt unter seiner Zeile. In den Einstellungen lässt sich das abschalten. Legt Claude einen Worktree an, zeigt eine Karte an diesem Aufruf, was sich darin geändert hat, nach jedem Schritt neu gelesen.
- **Agenten, Workflows und Hintergrund.** Startet Claude Agenten oder einen Workflow, stehen sie in einer Tafel, jeder mit Stand und letztem Schritt. Was im Hintergrund weiterläuft, zählt ein Knopf über dem Eingabefeld nach Shells, Agenten und Workflows; ein Klick listet jede Aufgabe zum Stoppen, Agenten und Workflows mit ihren verbrauchten Tokens.
- **Rückfragen zum Anklicken.** Berechtigungen erlaubst oder lehnst du mit einem Klick ab, Fragen mit Optionen füllen die Unterhaltung, eine nach der anderen, und lassen sich mit der Maus oder mit Pfeilen, Zahlen und Enter beantworten. „Unterhaltung lesen“ führt zurück, ohne die Auswahl zu verlieren. Beantwortete Fragen bleiben als kleiner Block stehen.
- **Ein Eingabefeld, das mitdenkt.** Was Claude Code als nächste Nachricht vorschlägt, steht grau im leeren Feld (Tab übernimmt). Dazu frühere Eingaben mit den Pfeiltasten, eigene Vorlagen, Bilder aus der Zwischenablage und Dateien per Drag-and-drop. Was du schreibst, während Claude arbeitet, wartet; die wartenden Nachrichten lassen sich umstellen und samt Bildern und eingefügten Texten bearbeiten.
- **Diktieren.** Strg+Leertaste halten und sprechen, der Text steht im Eingabefeld oder geht auf Wunsch gleich an Claude. Ein leiser Ton sagt, wann Tower zuhört, und das Eingabefeld zeigt die Stimme als Welle. Erkannt wird auf deinem Rechner, Aufnahmen verlassen ihn nicht.
- **Favoriten.** Ein Stern merkt eine Antwort, auch über das Ende der Session hinaus. Wiederzufinden in der Session und für alle Sessions im Menü.
- **Editor neben der Unterhaltung.** Ein Klick auf eine geänderte Datei öffnet sie zum Bearbeiten, das Eingabefeld bleibt dabei stehen. Tower speichert von selbst, schlägt beim Tippen vor, unterstreicht Fehler und Warnungen, benennt im ganzen Projekt um und markiert, was Claude inzwischen geändert hat. Eine markierte Stelle legst du mit einem Tastendruck ins Eingabefeld. Ändert ihr dieselben Stellen, entscheidest du.
- **Dateien einer Session.** Was nicht committet ist, was die Session angelegt, bearbeitet, gelöscht oder gelesen hat und was sich seit dem Abzweigen des Branches geändert hat, als Baum, mit Diff und „Änderung verwerfen“.
- **Git-Log.** Branches, Tags und der Verlauf als Graph, jeder Commit mit seinen Dateien und Diffs, dazu Suche und Filter. Holen, pullen, pushen und Branches auschecken geht auch, auch vom Remote und ohne Änderungen zu überschreiben; Tower pullt nur ohne Merge und zeigt vor jedem Push, was hinausgeht. Neben dem Branch im Kopf steht, wie viele Commits zu pullen und zu pushen sind.
- **Merge Requests.** Tower meldet sich bei GitLab und GitHub der Projekte an und listet die offenen Merge Requests, was auf dich wartet zuerst. Im Review stehen Übersicht, Commits und Änderungen als Diff mit Dateibaum; Zeilen lassen sich kommentieren, Dateien als gesehen abhaken, Reviewer ändern und Merge Requests approven. Links auf einen Merge Request in der Unterhaltung öffnen ihn per Knopf direkt in Tower.
- **Datei-Betrachter.** Zeigt Code in Farbe, Markdown mit seinen Bildern, PDFs und Bilder groß mit Zoom. Klangdateien spielt er ab, mit den anderen Klängen ihres Ordners. HTML-Dateien, die Claude geschrieben hat, öffnet ein Knopf im Browser. Strg+F sucht in der Datei. PHP und Rust versteht Tower auf Wunsch genauer: Klassen, Methoden und Variablen in eigenen Farben, Strg+Klick springt zur Definition oder zu den Stellen, die sie verwenden. Fehlt für Rust `cargo`, richtet Tower es auf Wunsch ein.
- **Timeline.** Dateien, Branches, Commits, Pushes und Stashes in der Reihenfolge, in der sie passiert sind: für eine Session, ein Projekt oder alle Projekte.
- **Verbrauch und Kontext.** 5-Stunden- und Wochenlimit des Accounts, dazu je Session Modell, Kontext-Füllstand und Kosten. Ab 80 % bietet Tower `/compact` an. Ein Klick auf die Kontextanzeige zeigt, was den Kontext füllt.
- **Echtes Terminal bei Bedarf.** Jede Session lässt sich an ein Terminal übergeben, für alles, was die eigene Darstellung nicht abbildet.
- **Suche** in einer Session (Strg+F) und über alle Sessions.
- **Hooks im Blick.** Die Einstellungen zeigen, welche Werkzeuge in den Hooks von Claude Code hängen, in welcher Version und ob es eine neuere gibt.
- **Links, wo du sie willst.** Links öffnen auf Wunsch in einem bestimmten Browser und Profil, einzelne Domains in einem anderen.
- **Hinweise auf Updates.** Tower prüft beim Start und bei einem Klick auf die Versionsnummer, ob es eine neue Version von Tower oder neue Stände deiner Claude-Code-Plugins gibt. Die Startseite zeigt eine Abflugtafel mit den Sessions aller Projekte und darunter diese Meldungen, dazu ein Limit ab 80 %, wartende Merge Requests und ein neueres Claude Code, das sich dort auf Knopfdruck aktualisiert.

![Bilder in der Unterhaltung: zwei gelesene als Streifen, ein geändertes SVG vorher und nachher nebeneinander](assets/readme/pictures.png)

![Ein PDF im Betrachter: links die Seiten klein, in der Mitte die Rechnung, rechts die eingebetteten Dateien](assets/readme/pdf.png)

![Diktieren: Der Rahmen des Eingabefelds leuchtet, unten im Feld läuft die Stimme als Welle, daneben die Dauer der Aufnahme](assets/readme/dictation.png)

![Eine Frage von Claude: links die Frage auf einer Farbfläche, rechts die Antworten, eine davon gewählt](assets/readme/question.png)

![Die Dateien einer Session als Baum, daneben der Diff der ausgewählten Datei](assets/readme/files.png)

![Das Git-Log: links Branches und Tags, in der Mitte der Verlauf als Graph, rechts der gewählte Commit mit seinen Dateien](assets/readme/git-log.png)

![Die Timeline aller Projekte: Branches, Dateien, Stashes, Commits und Pushes in ihrer Reihenfolge](assets/readme/timeline.png)

## Voraussetzungen

- Linux mit KDE oder GNOME, gebaut und getestet auf Ubuntu 26.04 (`amd64`). macOS und Windows werden nicht unterstützt.
- Claude Code, installiert und angemeldet. `claude` muss im `PATH` liegen.
- Nur zum Diktieren: whisper.cpp und `pw-record` aus den Paketen `whisper.cpp` und `pipewire-bin`, dazu ein Sprachmodell (574 oder 874 MB). `apt` installiert die Pakete normalerweise mit Tower zusammen, das Modell lädst du in Tower in den Einstellungen unter „Diktieren“. Eine Grafikeinheit macht die Erkennung deutlich schneller.

## Installation

Das `.deb` hängt am [neuesten Release](https://github.com/wundii/claude-code-tower/releases/latest):

```sh
sudo apt install ./Tower_<version>_amd64.deb
```

Danach steht „Tower“ im Startmenü. Tower lädt und installiert keine Updates selbst.

## Entwicklung

Alles läuft im Dev-Container, auf dem Host ist nur Docker nötig. Die Befehle stehen im `Makefile`:

| Befehl | Zweck |
| --- | --- |
| `make dev` | App mit Hot-Reload starten, das Fenster erscheint auf dem Desktop |
| `make ui` | Nur die Oberfläche im Browser, mit Beispieldaten und ohne Kern |
| `make check` | Format, Lint, Typen, erzeugte Dateien aktuell |
| `make test` | Tests von Kern, Brücke und Oberfläche |
| `make e2e` | Screenshot-Tests der Oberfläche |
| `make readme-shots` | Bilder dieser README neu aufnehmen |
| `make audit` | Abhängigkeiten auf Sicherheitslücken und Lizenzen prüfen |
| `make build` | `.deb` bauen, es liegt danach unter `target/release/bundle/deb/` |

`make help` zeigt alle.

### Aufbau

Tower besteht aus drei Schichten, die Abhängigkeiten zeigen nur in eine Richtung:

```
Oberfläche  →  Brücke  →  Kern
(Svelte 5)     (Tauri 2)   (Rust, ohne UI)
```

| Schicht | Ordner | Aufgabe |
| --- | --- | --- |
| Kern | `crates/tower-core` | Alles, was Tower tut und weiß: Sessions, Steuerung von Claude Code, Git, Verbrauch, Suche, Timeline, Texte, Themes |
| Brücke | `crates/tower-app` | Reicht Befehle der Oberfläche an den Kern und Ereignisse des Kerns an die Oberfläche |
| Oberfläche | `ui/` | Zeichnet, was der Kern meldet, und schickt, was der Benutzer will |

Der Kern kennt weder Tauri noch den Browser und wird ohne Fenster getestet. Die TypeScript-Typen der Oberfläche entstehen aus den Rust-Typen des Kerns (`make bindings`).

Die Bilder in dieser Datei zeigen Beispieldaten. `make readme-shots` nimmt sie neu auf (`assets/readme/`).

### Releases

Was sich ändert, steht in [`CHANGELOG.md`](CHANGELOG.md). Ein Release entsteht aus dem Changelog: Liegt auf `main` eine Version, zu der es noch keinen Tag gibt, laufen die Prüfungen, dann baut GitHub das `.deb` und veröffentlicht es mit dem Text aus dem Changelog.

## Lizenz

MIT
