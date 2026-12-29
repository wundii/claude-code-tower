# Changelog

Was sich an Tower ändert, die neueste Version oben. Neues steht zuerst unter „Unreleased“.
Für ein Release bekommt der Abschnitt eine Versionsnummer und das Datum; sobald das auf `main`
liegt und es den Tag noch nicht gibt, baut GitHub das Release mit diesem Text.

## [Unreleased]

## [0.22.0] - 2026-12-29

- fix: Eine neue Session und eine Session nach /clear haben den Fokus gleich im Eingabefeld
- feat: Zeigt die Maus im Kontext-Dialog auf eine Kategorie, verlieren die anderen im Balken auch etwas Farbe
- fix: Der Hinweis im Namensfeld nach /clear ist ganz zu lesen, statt abgeschnitten zu sein
- feat: Der Editor unterstreicht Fehler und Warnungen des Sprachservers, F2 geht zum nächsten Problem
- feat: Strg+Umschalt+L im Editor legt die markierte Stelle mit Datei und Zeilen ins Eingabefeld
- feat: In einem Block aus Spalten rückt Tab alle Zeilen ein, Strg+Pfeil springt in jeder Zeile um ein Wort
- feat: Mit gehaltenem Strg zeigt der Editor Namen, die zur Definition führen, unterstrichen und mit der Hand als Mauszeiger
- feat!: Umschalt+Alt mit Pfeilen oder Maus markiert im Editor einen Block aus Spalten, Strg+Umschalt+Alt+Pfeile verschieben ihn; der Spaltenmodus mit Alt+Umschalt+Einfg entfällt
- fix: Der Editor markiert nur noch die Zeilen, die wirklich geändert wurden, statt auch die drumherum

## [0.21.0] - 2026-12-29

- fix: Der Editor zeigt den Inhalt einer Datei wieder neben den Zeilennummern, statt leer auszusehen
- fix: Das echte Terminal und Diagramme haben wieder ihre Farben
- fix: Linien und Kästen aus Zeichen erscheinen in der richtigen Schrift und Breite
- fix: Die Suche in der Unterhaltung markiert wieder die richtige Nachricht, auch wenn Claude vorher mehrere Agenten zusammen gestartet hat
- fix: Die Unterhaltung bleibt am Ende, auch nach einem Rechtsklick und während man in einer wartenden Nachricht klickt oder Text markiert
- fix: Tower beschäftigt den Prozessor viel weniger, wenn nichts passiert oder Claude nur arbeitet
- fix: Tower bleibt flüssig, während mehrere Sessions arbeiten und während eine lange Unterhaltung zum ersten Mal lädt
- feat: Im Kontext-Dialog hebt der Balken die Kategorie hervor, auf deren Zeile die Maus steht
- feat: Baut Claude Klänge, stehen sie als Miniplayer in der Antwort: mit Wellenform zum Springen, Lautstärke und bei mehreren einer Liste zum Vergleichen; auch eine geöffnete Klangdatei spielt Tower so ab, mit den anderen Klängen ihres Ordners zum Durchhören

## [0.20.0] - 2026-12-24

- feat: Der Befehl /claude:account öffnet dein Konto bei Claude im Browser, ohne dass eine Session ihn bekommt
- feat: Die Suche in der Unterhaltung steht als eigene Leiste unter den Reitern und blendet sie nicht mehr aus
- fix: Der Sprung zu einem Favoriten zeigt eine lange Antwort von ihrem Anfang an, statt ihn oben zu verdecken
- fix: Die Unterhaltung bleibt am Ende, während eine andere Session etwas ausgibt, kurz nach einem Klick außerhalb oder nach dem Senden, statt ein Stück nach oben zu springen und die letzten Zeilen zu verdecken
- feat: Die Plugins in den Einstellungen nennen oben, was ein Update hat, mit einem Knopf, der den Befehl kopiert; darunter stehen alle Plugins als ruhige Liste
- feat: Nennt eine Antwort eine Markdown-Datei, die es gibt, öffnet ein Klick auf ihren Namen sie im Datei-Betrachter
- feat: Die Rubriken der Einstellungen stehen in alphabetischer Reihenfolge
- fix: Eine neue Session zeigt unter dem Eingabefeld sofort das im Dialog gewählte Modell, statt bis zur ersten Antwort nur „Modell“
- feat: „PHP verstehen“ und „Rust verstehen“ zeigen in den Einstellungen mit einer Lampe, was ist, und bieten nur an, was gerade geht: „Installieren“ holt alles Fehlende in einem Zug, auch cargo, und den Schalter gibt es erst, wenn alles da ist
- feat: Im Push-Dialog öffnet ein Klick auf eine Datei ihren Diff oder ihr Bild in einem eigenen Bereich unter der Liste, der auch bei vielen Dateien sofort zu sehen ist; seine Höhe lässt sich ziehen, ein Kreuz schließt ihn
- feat: Der Reiter „Befehle“ zeigt bei einem laufenden Befehl, wie lange er schon läuft, und bei einem fertigen, wie lange er gebraucht hat
- fix: Ein Klick auf den Namen einer geänderten Datei markiert im Datei-Betrachter alle Stellen der Änderung, nicht nur die erste
- feat: Klick auf eine geänderte Datei in der Unterhaltung öffnet einen Editor, das Eingabefeld bleibt dabei stehen; auch „Öffnen“ unter „Dateien“ und im Git-Log führt dorthin; Getipptes speichert Tower von selbst, und ändert Claude dieselben Stellen, entscheidest du; er bearbeitet Spalten, schlägt beim Tippen vor, benennt mit Umschalt+F6 im ganzen Projekt um und markiert, was Claude inzwischen geändert hat
- feat: Die Einstellungen zeigen unter „Hooks“, welche Werkzeuge in den Hooks von Claude Code hängen, woran, in welcher Version und ob es eine neuere gibt
- feat: Beim Start füllt eine Wand aus Klappen das ganze Fenster: Der Schriftzug klappt sich groß zusammen, und die Klappen blättern durch andere Buchstaben, bis sie einrasten
- feat: In den Einstellungen lässt sich unter „Sessions“ das Modell wählen, das bei neuen Sessions vorgewählt ist; eine andere Wahl im Dialog gilt nur noch für diese eine Session
- feat: Die Startseite zeigt eine Abflugtafel mit den Sessions aller Projekte, die letzte zuerst: wann du dort zuletzt warst, was offen ist und wie sie steht; ein Klick öffnet die Session, darunter stehen die Meldungen
- feat: Eine neue Session zeigt eine Bordkarte mit Branch, Projekt, Modell und Account; mit der ersten Nachricht reißt der Abschnitt ab
- feat: Die Übersicht eines Projekts ist eine Abflugtafel: oben steht, was dich braucht, Sessions wie Merge Requests, mit dem Knopf, der es erledigt; darüber stehen Pull, Push, Stashes und Merge Requests, und viele ruhende Sessions sind eingeklappt
- feat: Fragen von Claude füllen die Unterhaltung, eine nach der anderen: links die Frage auf einer Farbfläche, rechts die Antworten mit ganzem Text, auch mit Pfeilen, Zahlen und Enter zu bedienen; „Unterhaltung lesen“ führt zurück und behält, was gewählt ist, und eine Vorschau zu einer Antwort klappt unter ihr auf
- feat: Beantwortete Fragen stehen als kleiner Block mit einer Zeile je Antwort in der Unterhaltung; ein Klick zeigt die ganze Frage und was sonst zur Wahl stand
- feat: Kurze Rückfragen und die Frage nach dem Namen nach /clear sehen aus wie die Fragen von Claude: links eine Farbfläche mit einem Stichwort, rechts die Frage
- fix: Unter „Dateien“ hält der Inhalt einer Datei Abstand zum Hinweis darüber, wie der Diff
- feat: Bittet man Claude um eine Skizze oder einen Grundriss, steht die Zeichnung direkt in der Antwort: groß ansehen, als Bild kopieren, als SVG oder PNG speichern und bei Bedarf auf hellen Grund legen
- feat: Diagramme lassen sich auch als PNG speichern

## [0.19.0] - 2026-12-22

- fix: Zwei Finger auf Touchpad oder Touchscreen vergrößern nicht mehr das ganze Fenster, bis nur noch ein Ausschnitt zu sehen ist
- feat: Ein zweiter Klick auf Branch oder Merge Requests im Kopf schiebt Git-Log bzw. Merge Requests wieder hinaus
- feat: Ein Knopf am Kopf der Projektliste klappt alle Projekte bis auf das aktive ein und wieder auf
- feat: Die Suche der Seitenleiste steht am Kopf der Projektliste: Die Lupe oder Strg+K blendet eine Linie zum Filtern ein
- fix: Der Knopf nach unten in der Unterhaltung gleitet kurz ans Ende, statt dorthin zu springen
- feat: Die Scrollleiste der Unterhaltung zeigt im Hintergrund, wo die eigenen Nachrichten stehen: leise immer, hell, solange man sie gedrückt hält
- feat: Das Menü eines Projekts öffnet seinen Ordner im Dateimanager oder in einem Terminal
- fix: Die Linie unter Workflows und Agenten zeigt bei 1 von 4 fertigen Agenten nur das erste Viertel ihres Farbverlaufs, statt den ganzen Verlauf zusammenzudrücken
- feat: Agenten und Workflows zeigen in der Unterhaltung, unter „Befehle“ und in der Liste „Im Hintergrund“, wie viele Tokens sie verbraucht haben, statt wie lange sie liefen
- feat: Ein Klick auf die Kontextanzeige unter dem Eingabefeld zeigt, was den Kontext füllt: Kategorien als Balken, MCP-Werkzeuge nach Server, Memory-Dateien und Skills zum Öffnen, Tabellen zum Sortieren, die Werkzeuge der Session mit Namen und was im Systemprompt steckt; „Zurück“ aus einer geöffneten Datei führt in den Dialog zurück; „Werkzeuge“ listet die Werkzeuge der Session, „Systemprompt“ sagt, was darin steckt; kann Claude Code ihn nicht nennen, steht der Grund darunter
- feat: „Rust verstehen“ sagt in den Einstellungen deutlich, dass rust-analyzer ohne cargo nicht läuft, und bietet „cargo installieren“ an: Tower lädt rustup und richtet cargo in ~/.cargo ein, mit Fortschritt und „Abbrechen“
- fix: rust-analyzer findet cargo in ~/.cargo auch, wenn Tower aus dem Startmenü ohne diesen Ordner im PATH gestartet wurde
- feat: Schrift hat überall dieselben sechs Größen und drei Stärken, statt je Stelle eine eigene
- feat: Abstände folgen überall einer Skala aus zehn Stufen, statt je Stelle einem eigenen Wert
- feat: Eigene Nachrichten stehen in der Unterhaltung so groß wie die Antworten und die Eingabe
- feat: Ecken sind überall in einer von fünf Stufen gerundet, statt je Stelle mit einem eigenen Radius
- feat: Abgetönte Farben für Maus, Auswahl, Rahmen und Leuchten sind überall gleich stark
- feat: Menüs und Dialoge werfen überall denselben Schatten, Zustände leuchten in zwei festen Stärken
- feat: Übergänge und Animationen laufen überall in denselben fünf Dauern und mit derselben Kurve
- feat: Abgeschaltetes und Zurückgenommenes ist überall gleich blass
- feat: Knöpfe sehen überall gleich aus: sieben Arten nach ihrer Bedeutung in drei Größen, statt je Stelle einem eigenen Knopf; Filter sind keine runden Pillen mehr, sondern Wörter: Bei einer Auswahl gleitet eine Linie zum Gewählten, ein Schalter hat einen kleinen Schieber, ein Filter-Menü nennt die Anzahl des Gewählten
- feat: Textfelder sehen überall gleich aus und werden pink, solange man darin schreibt; jede Suche ist eine Linie mit Lupe und lässt sich mit einem Klick leeren
- feat: Marken für Zustand, Art, Branch und Anzahl sehen überall gleich aus: ein Etikett mit farbigem Strich an der Kante und einem Grund in derselben Farbe, der zum Ende hin weicher wird
- feat: Alle Menüs sehen gleich aus und öffnen sich gleich: Sie hängen an einer pinken Linie und fallen von ihr herab; der Knopf, der ein Menü öffnet, steht auf derselben Linie
- feat: Zeilen in Listen sehen überall gleich aus: Unter der Maus läuft ein pinker Schimmer von links aus, die gewählte Zeile behält ihn; Bäume zeigen ihre Ebenen mit feinen Linien
- feat: Bilder einer Nachricht stehen im Verlauf und in wartenden Nachrichten als kleine Vorschaubilder; ein Klick zeigt sie groß mit Zoom, auch schon im Eingabefeld vor dem Senden
- feat: Die Suche in der Unterhaltung steht in der Kopfzeile neben den Reitern statt als schwebende Karte über den Nachrichten; ist die Zeile zu kurz, weichen die Reiter, solange gesucht wird
- feat: Der Dialog vor einem Push ist breiter und hat zwei Spalten: links die Commits mit Nummer, Autor und Zeit, rechts der gewählte mit ganzem Text, Dateien als Baum und dem Diff einer angeklickten Datei; die Breite der linken Spalte lässt sich ziehen
- feat: Ein Bild aus einer Bildgruppe der Unterhaltung blättert im Betrachter zuerst durch die Gruppe; eine Auswahl über dem Streifen wechselt zu den Bildern des Ordners
- feat: Beim Bearbeiten einer wartenden Nachricht stehen Vorlagen und frühere Eingaben nicht mehr neben „Abbrechen“ und „Übernehmen“; beides bleibt am Eingabefeld
- feat: Ein Mermaid-Diagramm lässt sich als Bild kopieren statt als SVG-Text, und ein zweiter Knopf kopiert seinen Quelltext; nimmt die Zwischenablage das Bild nicht, steht das unter dem Diagramm
- fix: Beim Wechsel in eine Session mit langen wartenden Nachrichten steht die Unterhaltung am Ende, und der Knopf nach unten erscheint nur noch, wenn man selbst hochscrollt
- feat: Beim Start steht eine Abflugtafel im Fenster und zeigt, was gelesen wird; drei Farbbahnen fegen sie weg, dahinter steht die fertige Oberfläche
- fix: Das Fenster zeigt beim Start nicht mehr erst Weiß und dann eine leere Fläche
- feat: Die Startseite fragt „Wohin soll es gehen?“ und zeigt eine Abflugtafel, deren Status meldet, was nach dem Start zählt: Plugin-Updates, ein Limit ab 80 %, wartende Merge Requests, eine neue Version von Tower
- feat: Die Liste der Plugins von Claude Code steht in den Einstellungen unter „Plugins“ statt auf der Startseite
- feat: Die Tafel der leeren Unterhaltung klappt ihre Buchstaben um wie die Tafel beim Start und trägt die Farben von Tower
- feat: Mit der ersten Nachricht fegen die drei Farbbahnen vom Start die Tafel der leeren Unterhaltung weg, hinter der letzten steht die Unterhaltung
- fix: Die Scrollleiste der Projektliste überdeckt die drei Punkte einer Zeile nicht mehr, und deren Menü öffnet nach oben, wenn unten der Platz fehlt
- feat: Die Startseite meldet ein neueres Claude Code und aktualisiert es auf Knopfdruck
- feat: Im Dateibaum öffnet das Menü einer HTML-Datei sie im Browser
- feat: Nennt eine Antwort eine HTML- oder PDF-Datei, die es gibt, öffnet ein Klick auf ihren Namen die Seite im Browser und das PDF im PDF-Betrachter
- feat: Der Dateibaum unter „Projekt“ zeigt neue, gelöschte und geänderte Dateien von selbst, ohne Wechsel der Session oder des Fensters; ein Knopf in „Dateien“ liest auf Wunsch neu
- feat: Die Übersicht eines Projekts zeigt zuerst, was dort auf dich wartet: Sessions mit Rückfrage, fertige Sessions mit ihrem Vorschlag zum Absenden und Merge Requests zum Reviewen; darunter, was arbeitet und ruht, daneben der Stand des Repositorys mit Pull, Push, Stashes und Merge Requests
- feat: Fragen und kurze Eingaben stehen überall im selben kleinen Dialog in der Mitte des Fensters

## [0.18.0] - 2026-12-19

- feat: Nach /clear fragt ein Popup nach dem Namen der Session; „Später“ oder Escape überlässt ihn Claude
- feat: In den Einstellungen unter „Code“ lassen sich „PHP verstehen“ und „Rust verstehen“ einschalten: Tower lädt PHPantom bzw. rust-analyzer herunter, färbt Klassen, Methoden und Variablen in PHP- und Rust-Dateien eines Projekts genauer, und Strg+Klick auf einen Namen öffnet seine Definition, auf einer Definition die Stellen, an denen sie verwendet wird, mit Alt+Pfeil zurück und vor
- feat: Strg+F sucht in der Datei, die der Betrachter zeigt; Enter und Umschalt+Enter springen zwischen den Treffern
- feat: Mermaid-Diagramme in der Unterhaltung erscheinen gezeichnet in den Farben von Tower auf einer Leinwand mit ihrer Art als Titel, ein Schalter zeigt ihren Code, ein hohes Diagramm lässt sich ganz ansehen, ein Klick öffnet es groß zum Zoomen und Verschieben, als SVG lässt es sich kopieren und speichern
- fix: Ein Klick auf eine Session in der Seitenleiste schiebt Dateiansicht, Git-Log und Merge Requests wieder hinaus

## [0.17.0] - 2026-12-18

- feat: In den Einstellungen unter „Merge Requests“ meldet sich Tower bei GitLab und GitHub der Projekte an, von selbst über SSH oder gh, sonst mit einem eingefügten Token
- feat: Knopf „MRs“ in der Titelleiste öffnet die Merge Requests des Projekts mit Suche und Filtern; was auf dich wartet, steht oben und zählt am Knopf
- feat: Ein Merge Request öffnet sich zum Review mit Übersicht, Commits und Änderungen als ganze Datei, nebeneinander oder untereinander, mit Einklappen, ohne Leerzeichen-Änderungen und mit Tasten N, J und K sowie Pfeil hoch und runter im Dateibaum; die Spalte mit Dateien und Commits neben der Übersicht lässt sich breiter ziehen
- feat: Im Review lassen sich Dateien als gesehen abhaken (auch mit G); kommen neue Commits, zeigt Tower „seit meinem Review“, markiert neue Zeilen gelb und öffnet einzelne Commits
- feat: Im Git-Log tragen Branches und Commits offener Merge Requests deren Nummer, gelb, wenn du Reviewer bist; eine Karte im Detail öffnet das Review
- feat: Nach „Alle holen“ sagt ein Toast, was es in Merge Requests Neues für dich gibt (neue Commits, Antworten, fehlgeschlagene Pipeline nach deinem Approve), mit „Ansehen“; neue Antworten in eigenen MRs warten auf dich, bis du sie öffnest
- feat: Im Review lassen sich Zeilen und Zeilenbereiche kommentieren, mit Vorschlag, gesammelt im Entwurf, der einen Neustart übersteht und auf einmal abgeht; Diskussionen stehen an ihren Zeilen und in der Übersicht, mit Antworten und „erledigt“
- feat: Im Review lassen sich Reviewer suchen, hinzufügen und entfernen, auch du selbst; „Approve …“ fragt nach einem Kommentar, schickt den Entwurf mit und lässt sich zurücknehmen
- feat: In Kommentaren eines Merge Requests schlägt Tower beim Tippen von „:“ Emoji vor, ein Knopf am Feld öffnet alle mit Suche, und Kurznamen wie :tada: erscheinen als Emoji
- feat: Im Dialog „Neue Session“ lassen sich für eine frische Session der Name und das Modell festlegen; ein Modell, dessen Wochenlimit aufgebraucht ist, ist ausgegraut, und die Wahl bleibt für das nächste Mal
- feat: Neben einem Link auf einen Merge Request eines Projekts, bei dessen GitLab oder GitHub Tower angemeldet ist, öffnet ein Knopf das Review in Tower
- feat: Auch ein einzelner Agent steht in der Unterhaltung als Tafel mit Status und aktuellem Schritt statt als einfache Zeile
- feat: Im Reiter „Dateien“ wandert die Markierung im Dateibaum mit Pfeil hoch und runter zur Datei darüber oder darunter

## [0.16.0] - 2026-12-17

- feat: Gesendete Nachrichten haben einen etwas helleren Hintergrund
- feat: Im Git-Log lässt sich ein Branch auschecken, auch einer vom Remote, ohne Änderungen zu überschreiben
- feat: Die Knöpfe für Pull und Push an einem Branch im Git-Log erscheinen nur, wenn es etwas zu pullen oder zu pushen gibt
- feat: Ein Workflow zeigt in der Unterhaltung seine Agenten nach Phase mit ihrem Stand; im Reiter „Befehle“ klappt ein Agent seine Schritte auf, und der Workflow lässt sich stoppen
- feat: Mehrere Agenten, die Claude zusammen startet, stehen in der Unterhaltung gemeinsam in einer Tafel mit ihrem Stand
- feat!: Die Schnellantworten über dem Eingabefeld und ihre Tasten Alt+1 bis Alt+3 gibt es nicht mehr
- feat: Was im Hintergrund läuft, zählt ein Knopf rechts neben „Claude arbeitet“ nach Shells, Agenten und Workflows; ein Klick listet jede Aufgabe mit Stand, Laufzeit und Stoppen
- fix: Diktieren setzt bei Geräusch ohne Sprache kein erfundenes „Vielen Dank.“ mehr ein; ein Klick oder Atemzug allein gilt als Stille
- feat: Legt Claude einen Worktree an, zeigt eine Karte an diesem Aufruf die darin geänderten Dateien mit Diff, nach jedem Schritt neu gelesen
- feat: Ist Claude fertig, läuft aber noch etwas im Hintergrund, steht über dem Eingabefeld leise „Claude arbeitet im Hintergrund“

## [0.15.0] - 2026-12-17

- feat: Neben dem Branch im Kopf zeigt Tower, wie viele Commits zu pullen und zu pushen sind; ein Klick pullt oder öffnet den Push
- feat: Ein Klick auf den Platzhalter eines eingefügten Textes in einer gesendeten Nachricht zeigt den ganzen Text
- fix: Beim Diktieren läuft die Welle erst los, wenn der Ton sagt, dass das Mikrofon zuhört
- fix: Beim Verschieben einer wartenden Nachricht zeigt die Linie gleich beim Anfassen, wo sie liegt, nicht erst über einer anderen
- feat: Gesendete Nachrichten haben einen neuen Rahmen mit Kante in Pink und Orange, darunter die Uhrzeit und einen Knopf zum Kopieren; wartende Nachrichten passen dazu
- feat: Die Rubriken der Einstellungen haben Icons, die gewählte leuchtet von der Farblinie des Dialogs aus; das Suchfeld ist eine Linie mit Lupe, die beim Schreiben pink wird

## [0.14.0] - 2026-12-17

- fix: Der Reiter „Quellen“ bleibt nicht mehr leer und blockiert Tower nicht mehr, wenn Claude Code einen Aufruf mehrfach festhält oder ein Befehl dieselbe Datei zweimal schreibt
- feat: Beim Diktieren sagt ein leiser Ton, dass das Mikrofon zuhört, und ein zweiter, dass die Aufnahme zu Ende ist
- feat: Beim Diktieren leuchtet das Eingabefeld mit der Stimme, unten läuft sie als Welle durch, mit Dauer und was die Tasten tun; „Nichts verstanden“ und das gleich folgende Senden stehen deutlich in derselben Zeile
- fix: Ein langer Favorit lässt sich im Favoriten-Dialog scrollen, statt unten abgeschnitten zu sein
- feat: Unter dem Stern neben einer Antwort kopiert ein Knopf die ganze Antwort als Markdown

## [0.13.0] - 2026-12-16

- feat: Am Reiter „Dateien“ steht klein, wie viele Dateien nicht committet sind
- fix: Ordner in den Dateibäumen von Git-Log und „Dateien“ gehen auch nach mehrmaligem Auf- und Zuklappen weiter auf und zu
- feat: Liest oder schreibt Claude ein PDF, steht es mit seinen ersten Seiten und den eingebetteten Dateien in der Unterhaltung
- feat: PDFs öffnen im Datei-Betrachter mit allen Seiten, Zoom, markierbarem Text und Links; darin gespeicherte Dateien wie die XML einer E-Rechnung lassen sich ansehen, speichern oder mit einem Programm öffnen
- feat: Wartende Nachrichten lassen sich bearbeiten wie im Eingabefeld: mit Bildern, großen eingefügten Texten als Platzhalter, Vorlagen, früheren Eingaben, Befehlen und Strg+Z; sie sind neu gestaltet und haben Symbole
- feat: Die Reiter der Session stehen in neuer Reihenfolge: Unterhaltung, Dateien, Befehle, Timeline, Favoriten
- fix: Meldet Claude Code nach einer fertigen Antwort einen Fehler, wiederholt Tower nicht mehr die ganze Antwort als Fehlermeldung, sondern nennt den Grund oder schweigt
- feat: Der Reiter „Quellen“ zeigt, was eine Session im Netz gesucht, abgerufen und heruntergeladen hat und welche Dateien daraus entstanden sind, mit Suche, Herkunft, Ansehen und Speichern
- feat: „Dateien“ zeigt unter „Projekt“ den ganzen Dateibaum mit dem Inhalt jeder Datei; Strg+F sucht dort nach Dateinamen und im Inhalt, mit Vorschau
- feat: Dialoge gleiten als Leiste vom rechten Rand herein, lassen sich breiter ziehen und über das ganze Fenster legen; das Fenster dahinter verliert dabei sanft seine Farbe; die Vorschau der Suche im Projekt steht unten oder rechts
- feat: Vor jeder Datei in den Dateibäumen, im Git-Log und in der Suche im Projekt steht ein Icon für ihre Art; die Zeichen M, N und D stehen ganz rechts und machen beim Darüberfahren den drei Punkten Platz, der Name steht in ihrer Farbe
- feat: Die Vorschau von Markdown-Dateien steht in Towers Farben, der Quelltext bleibt im Editor-Look
- fix: Breite Tabellen in der Vorschau von Markdown-Dateien bleiben im Fenster und lassen sich seitlich scrollen
- feat: In den Filtern der Dateien schaltet „Inhalt / Diff“ auf den Inhalt einer Datei um, Markdown als Vorschau
- feat: Wer in der Unterhaltung weiter oben liest, kommt über einen kleinen Pfeil unten rechts zurück ans Ende

## [0.12.0] - 2026-12-16

- feat: Branches und Tags lassen sich im Git-Log mit einem Stern als Favoriten markieren; sie stehen dann ganz oben im Baum
- feat!: Gemerkte Antworten lassen sich nicht mehr anpinnen; der zuletzt gemerkte Favorit steht wieder oben
- feat: Adressen von Dateien (file:///…) in einer Antwort sind Links; Strg und Klick öffnet sie mit dem Programm, das der Desktop dafür vorsieht
- fix: Diffs sind besser lesbar: dunklere Zeilen, und was sich darin geändert hat, steht weiß auf kräftigem Rot oder Grün; auch Stashes und Diffs in Antworten sehen so aus
- feat: „Dateien“ beginnt mit „Nicht committet“; ist alles committet, wie bisher mit „Geändert“
- fix: Verdichtet Claude Code die Unterhaltung, steht der neue Kontext gleich ausklappbar in der Meldung und nicht mehr nach dem Wiederöffnen als eigene Nachricht da
- feat: Mit Strg+V Eingefügtes verliert die Zeilenumbrüche am Ende
- fix: Stop an einer Arbeit im Hintergrund entfernt sie nach fünf Sekunden auch dann, wenn Claude Code sie nicht mehr kennt, etwa nach dem Verdichten

## [0.11.0] - 2026-12-16

- feat: Ein Klick auf die Versionsnummer oder „aktuell“ in der Fußzeile sucht nach einer neuen Version und zeigt gleich, was sie bringt
- feat: Endet ein Diktat mit dem Wort „senden“, geht die Nachricht nach zwei Sekunden ohne dieses Wort ab, auch wenn „Diktat sofort senden“ aus ist; Esc oder Weitertippen stoppt sie
- fix: Unter „Dateien“ steht bei „Geändert“ auch, was ein Bash-Befehl oder ein Skript geändert hat
- feat: Ein Stern neben einer Antwort merkt sie als Favorit; wiederzufinden im Reiter „Favoriten“ der Session und für alle Sessions im Menü, auch wenn der Verlauf nicht mehr da ist; angepinnte Favoriten stehen oben
- fix: Von Hand verschobene oder gelöschte Dateien stehen unter „Dateien“ nicht mehr am alten Ort; die Liste liest sich neu, sobald Tower wieder im Vordergrund ist
- feat: „Dateien“ zeigt mit „Branch ab …“ alles, was sich seit dem Abzweigen geändert hat; die Filter „Alle“ und „Nur laut Git“ entfallen
- feat: Die Suche in der Unterhaltung findet auch Dateien und Zeilen, die ein Bash-Befehl geändert hat
- feat: Für das Diktieren lässt sich Deutsch oder Englisch wählen, unabhängig von der Sprache von Tower
- feat: Ein Klick auf eine Datei oder eine Zeilenangabe in den Dateiänderungen von Bash springt zu den geänderten Zeilen
- feat!: „In PhpStorm öffnen“ entfällt überall
- feat: Links öffnen in einem bestimmten Browser und Profil, für einzelne Domains in einem anderen Profil; einzustellen in den Einstellungen unter „Links“
- feat: Ein Klick auf den Branch öffnet das Git-Log des Projekts: alle Branches und Tags, der Verlauf als Graph, jeder Commit mit seinen Dateien und Diffs (untereinander oder nebeneinander), dazu Suche und Filter nach Branch, Autor, Datum und Pfad
- fix: „Dateiänderungen von Bash zeigen“ lässt beim Umschalten die Stelle in der Unterhaltung stehen, statt nach oben zu springen
- feat: Im Git-Log lassen sich alle Remotes holen und Branches pullen und pushen; Tower pullt nur ohne Merge, überschreibt nie eigene Änderungen und zeigt vor jedem Push, welche Commits hinausgehen
- fix: Beim Wechseln der Fenster mit Alt+Tab steht unter Wayland das Icon von Tower statt des Wayland-Zeichens
- feat: In jedem Diff sind innerhalb einer geänderten Zeile die Stellen hervorgehoben, die sich unterscheiden
- feat: Unten in der Seitenleiste filtert ein Suchfeld nach Projekten und Sessions, auch in eingeklappten Projekten und in der schmalen Leiste
- feat: Ruft Claude einen Skill auf, steht sein Name hervorgehoben in der Zeile; auch in eigenen Nachrichten sticht der Befehl heraus
- fix: Eigene Aufrufe von Skills fehlen nach dem Fortsetzen einer Session nicht mehr in der Unterhaltung
- feat: Alle Einstellungen stehen in einem Dialog mit Rubriken und Suche: Zahnrad in der Titelleiste, Menü oder Strg+Komma; Schriftgröße, Bash-Änderungen, Diktieren, Links und Accounts stehen dafür nicht mehr einzeln im Menü
- feat: Das Menü von Tower ist in Gruppen geordnet und hat Icons; „Neue Session“ steht nicht mehr in der Titelleiste, sondern am Projekt und in seiner Übersicht

## [0.10.0] - 2026-12-15

- feat: „Diktat sofort senden“ unter „Diktieren“ im Menü schickt die Nachricht nach dem Diktieren gleich ab; voreingestellt ist es aus
- feat: Eine Nachricht, die wartet, bis Claude fertig ist, lässt sich bearbeiten; solange du sie änderst, geht sie nicht hinaus
- feat: Dateien, die ein Bash-Befehl anlegt, ändert oder löscht, stehen mit ihrem Diff direkt unter seiner Zeile in der Unterhaltung; abschalten lässt es sich im Menü mit „Dateiänderungen von Bash zeigen“
- feat: Strg+Z nimmt im Eingabefeld jede Änderung zurück, auch eingefügte Texte, Vorlagen und Diktate; Strg+Umschalt+Z oder Strg+Y holt sie wieder

## [0.9.0] - 2026-12-15

- feat: Nachrichten lassen sich diktieren: Strg+Leertaste (einstellbar) oder den Mikrofon-Knopf halten und sprechen, der Text steht an der Schreibmarke; erkannt wird auf dem Rechner, Aufnahmen verlassen ihn nicht; unter „Diktieren …“ im Menü stehen zwei Sprachmodelle zur Auswahl, die Tower einmal herunterlädt
- fix: Die Auswahl des Accounts im Dialog „Neue Session“ hat die Farben von Tower und bleibt lesbar
- feat: Warten mehrere Nachrichten, bis Claude fertig ist, lässt sich ihre Reihenfolge durch Ziehen oder mit den Pfeiltasten ändern
- fix: Beim Wechsel der Session erscheinen wartende Nachrichten erst zusammen mit der Unterhaltung, nicht schon neben den Platzhaltern
- feat: Bilder, die Claude liest, schreibt oder ändert, stehen in der Unterhaltung direkt unter der Werkzeugzeile, bei einem geänderten SVG vorher und nachher nebeneinander; ein Klick öffnet das Bild im Betrachter
- feat: In der Timeline und unter „Befehle“ brechen lange Zeilen von Befehl und Ausgabe um; ein Pfeil zeigt, wo eine Zeile weitergeht

## [0.8.1] - 2026-12-14

- feat: Der Zustand einer Session steht in der Seitenleiste ganz rechts; beim Darüberfahren treten die drei Punkte an seine Stelle
- feat: Die drei Punkte eines Menüs zeigen beim Darüberfahren keinen Hinweis mehr
- fix: Lädt die Unterhaltung einer Session, zeigt der Reiter „Befehle“ Platzhalter statt der Meldung, die Session habe noch keinen Befehl ausgeführt
- fix: Beim Wechsel zu einer langen Unterhaltung stehen ihre Platzhalter da, statt dass die Fläche leer bleibt, bis sie gezeichnet ist

## [0.8.0] - 2026-12-14

- feat: Projekte lassen sich in der Seitenleiste an ihrem Namen an eine andere Stelle ziehen, mit der Tastatur über Alt und Pfeiltaste
- fix: Der Knopf mit den drei Punkten einer Session bleibt beim Darüberfahren innerhalb ihres Rahmens
- feat: Die Timeline zeigt auch die Rückfragen von Claude mit den gegebenen Antworten, mit eigenem Filter
- feat: Eine Rückfrage steht unter den Befehlen und in der Timeline so da wie in der Unterhaltung, mit den gegebenen Antworten statt als JSON
- feat: Der Dateien-Reiter einer Session hat den Filter „Nicht committet“: Er zeigt nur, was sich noch vom letzten Commit unterscheidet
- fix: Eine Datei, die die Session gelöscht hat und die wieder da ist, steht unter „Dateien“ nicht mehr als gelöscht
- feat: Code-Blöcke haben die Farben von „One Dark“ wie die Dateiansicht
- feat: Ein Diff unter „Dateien“ und in der Timeline hat die Farben von „One Dark“, jede Zeile nach der Sprache der Datei eingefärbt
- fix: Ein Diff nennt über jedem Abschnitt alle Zeilen, die er umfasst, und bei einer neuen Datei „Neue Datei“ mit der Zahl ihrer Zeilen statt „Zeile 1“
- feat: Bei einem Bild zeigt die Vorschau unter „Dateien“ und in der Timeline das Bild selbst, statt „Binary files differ“ oder nur einen Hinweis, dass es keinen Diff gibt
- fix: Die Dateiansicht gleitet ruhig von rechts herein, mit ihrem Inhalt: Sie springt nicht mehr erst zu weit und kommt nicht mehr leer
- fix: Ein eingepasstes Bild in der Dateiansicht liegt auf ganzen Bildschirmpixeln und wirkt dadurch schärfer
- fix: Ist eine Datei außerhalb des Projekts nicht mehr da, sagt die Vorschau das, statt dass es für sie keinen Diff gibt
- feat: Das Detail eines Befehls unter „Befehle“ und in der Timeline zeigt den Aufruf als Ablauf: Aufgerufen mit Beschreibung, Ausgabe mit Zeilenzahl, Ergebnis mit Exit-Code und Dauer; lange Blöcke zeigen 30 Zeilen und klappen den Rest auf
- fix: Die Markierung der gewählten Session in der Seitenleiste gleitet ohne Stocken, auch während die Unterhaltung lädt
- feat: Lädt die Unterhaltung einer gewählten Session, stehen Platzhalter in ihrer Form da, statt dass die Fläche leer bleibt
- feat: Während die Plugins geprüft werden, steht auf der Startseite ihre Karte mit Platzhaltern statt nur einer Zeile Text
- fix: Dialog für eine neue Session bleibt bei vielen früheren Sessions im Fenster, statt darunter zu verschwinden
- feat: Hinter einer noch leeren Unterhaltung steht eine kleine Abflugtafel mit jedes Mal anderen lustigen Zielen und einer Zeile Wissenswertem; mit der ersten Nachricht hebt der Flug ab
- feat: Hat Claude eine HTML-Datei geschrieben oder geändert, öffnet ein Knopf neben der Zeile in der Unterhaltung sie im Browser

## [0.7.1] - 2026-12-14

- fix: Die Prüfung der Plugins bleibt nicht mehr hängen, wenn ein Marketplace nicht antwortet; er wird nach kurzer Zeit übersprungen und beim Ergebnis genannt
- feat: Ist Claude Code nicht mehr angemeldet, sagt die Unterhaltung das auf Deutsch und nennt den Befehl zum Anmelden zum Kopieren

## [0.7.0] - 2026-12-12

- feat: Eine neue Version von Tower steht als Marke in der Fußzeile statt als Meldung; ein Klick zeigt, was neu ist, den Befehl zur Installation zum Kopieren und einen Knopf, der das Paket lädt
- feat: Die drei Punkte an Projekten und Sessions der Seitenleiste zeigen sich erst unter dem Mauszeiger
- feat: Der Wechsel zwischen Unterhaltung, Timeline, Dateien und Befehlen gleitet zur Seite
- feat: Tower prüft beim Start, ob die Plugins von Claude Code aktuell sind, und zeigt sie mit möglichen Updates auf der Startseite

## [0.6.0] - 2026-12-12

- feat: Der Datei-Betrachter zeigt Bilder: groß mit Zoom und Verschieben, Maßen und Dateigröße, darunter die anderen Bilder des Ordners zum Durchblättern
- feat: Die Antworten auf Rückfragen von Claude stehen in der Unterhaltung hervorgehoben, mit Haken und farbigem Grund
- fix: Die Kästchen einer Rückfrage mit mehreren Antworten sind auch ohne Haken klar zu sehen

## [0.5.0] - 2026-12-12

- feat: Die Schriftgröße der gesamten Oberfläche lässt sich im Tower-Menü in drei Stufen einstellen: Standard, Groß und Sehr groß
- feat: Der Hinweis auf eine neue Version nennt, wie sie installiert wird
- feat: In der zugeklappten Seitenleiste sendet der Punkt einer arbeitenden Session Lichtringe aus
- feat: Timeline, Dateien und Befehle einer Session sind Reiter neben der Unterhaltung statt Dialoge, mit gleichem Aufbau: Liste links, Detail rechts, einheitlicher Diff mit Zeilennummern
- feat: Eine Nachricht, die wartet, bis Claude fertig ist, lässt sich mit „Nicht mehr senden“ zurücknehmen
- feat: Hat Git zu einer Datei keinen Diff, weil die Änderung schon committet ist oder die Datei außerhalb des Projekts liegt, zeigen Dateien und Timeline, was die Session selbst an ihr geändert hat
- feat: Der Dateibaum einer Session blendet Dateien aus, die Git ignoriert; der Schalter „Ignorierte“ zeigt sie wieder
- feat: Die Dateien einer Session zeigen auch, was laut Git geändert ist, ohne dass die Session es über ein Datei-Werkzeug angefasst hat, etwa weil ein Skript geschrieben hat
- feat: Die Session-Karten der Projektübersicht sind gleich hoch und zeigen ohne Vorschlag, wann die Session zuletzt aktiv war und wie viele Dateien sie geändert hat
- fix: Das Warnzeichen für Sessions, die dieselben Dateien bearbeiten, verschwindet, sobald diese Dateien committet oder zurückgesetzt sind

## [0.4.0] - 2026-12-12

- chore: serde_json auf 1.0.157 angehoben, drei gemeldete Sicherheitslücken sind damit behoben
- feat: Tower prüft beim Start, ob es eine neuere Version gibt, meldet sie mit einem Knopf zum Release und zeigt den Stand in der Fußzeile
- fix: Ein Listenpunkt einer einlaufenden Antwort erscheint erst mit seinem Text, statt zuerst als einzelner Punkt
- fix: Nach einem Modellwechsel über das Menü zeigt die Leiste sofort das neue Modell, nicht erst nach der nächsten Antwort
- feat: `/clear` steht in der Befehlsauswahl; die Session macht danach an ihrem Platz mit der neuen, leeren Unterhaltung weiter
- feat: Tabellen in einer Antwort dürfen breiter als der übrige Text werden, bis 85 % der Breite des Gesprächs
- feat: Fragen von Claude stehen als ruhiger, gut lesbarer Text im Fragenblock statt fett, kursiv und leuchtend; das Etikett steht in eigener Zeile darüber
- feat: In der eingeklappten Seitenleiste nennt der Tooltip eines Rings auch, wann das Limit neu beginnt, wie in der ausgeklappten
- feat: Der Schriftzug im Kopf erscheint beim Start aus dem Unscharfen, leuchtet kurz auf und ein Lichtstreifen läuft darüber, statt zu flackern
- chore: Strg+Klick auf einen Link öffnet den Browser auch aus dem mit `make dev` gestarteten Tower
- feat: Über einem Link zeigt der Zeiger bei gedrückter Strg-Taste die Hand
- feat: Projekte in der Seitenleiste lassen sich ein- und ausklappen; eingeklappt zeigt die Zeile je Session einen Punkt in der Farbe ihres Zustands, am Projekt stehen sein Branch und ein Plus für eine neue Session
- feat: Ein Klick auf den Namen eines Projekts zeigt rechts dessen Übersicht: Sessions als Karten, Branch, Stashes, letzte Änderungen und fortsetzbare Sessions
- fix: Die Titelleiste nennt immer das Projekt dessen, was rechts steht, statt eines getrennt angeklickten Projekts

## [0.3.0] - 2026-12-10

- chore: Screenshot-Tests bekommen im CI zwei weitere Versuche, wenn ein Bild einmal nicht passt
- feat: Unterhaltung ist breiter: eine Linie aus 96 Zeichen, wie Claude Code sie zieht, passt in eine Nachricht und in eine Antwort, ohne umzubrechen
- feat: Während einer Runde läuft kein Licht mehr über die Oberkante des Eingabefelds
- fix: Fehler einer Runde stehen auch nach dem Schließen und Wiederöffnen von Tower rot in der Unterhaltung
- feat: Strg+Klick auf einen Link in der Unterhaltung öffnet ihn im Browser

## [0.2.0] - 2026-12-07

- fix: Klick neben das Tower-Menü schließt es wieder, statt das Fenster zu sperren
- chore: README mit Überblick, Installation und Screenshots
- feat: Markdown-Dateien zeigen im Datei-Betrachter ihre Bilder
- feat: Klick auf einen Subagenten unter „Im Hintergrund“ zeigt, was er gerade macht; die Ansicht folgt seinem neuesten Schritt
- chore: Ein mit `make dev` gestartetes Tower trägt „dev.“ vor dem Namen im Kopf
- feat: Neues Icon, ein kantiges T im Farbverlauf der Wortmarke
- fix: Session zeigt „arbeitet im Hintergrund“, solange nach einer Runde noch Subagents oder Shells laufen, und „arbeitet“, wenn Claude Code danach von selbst weitermacht
- feat: Doppelklick auf den Namen der Session über der Unterhaltung benennt sie um, wie in der Seitenleiste

## [0.1.0] - 2026-12-06

- Init
