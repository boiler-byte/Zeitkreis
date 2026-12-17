Zeitkreis – Timer PWA v5

Installation:
1. ZIP-Datei vollständig entpacken.
2. Alle Dateien zusammen auf einem HTTPS-Webserver bereitstellen.
3. Die URL im Browser öffnen und „App installieren“ wählen.

Lokaler Test mit Python 3:
Im entpackten Ordner: python -m http.server 8000
Im Browser: http://localhost:8000

Bedienung:
- Tippe auf die Timer-Karte, um sie pausiert zu öffnen.
- Der gesamte Countdown-Kreis startet und pausiert den Timer.
- +1 Minute und -1 Minute ändern ausschließlich den aktuellen Durchlauf.
  Die Restzeit kann nicht unter null sinken.
- Zurück pausiert den Timer und speichert den Fortschritt.
- Zurücksetzen erfordert eine Bestätigung, stellt danach die ursprüngliche
  Dauer wieder her und löscht verstrichene Zeit, Startdatum und alle
  Zeitänderungen. Die letzte Nutzung bleibt für die Sortierung gespeichert.
- Timer werden nach der letzten Nutzung (Play/Fortsetzen) sortiert.
  Ungenutzte Timer stehen dahinter; ältere Timer ohne Nutzungsverlauf
  werden anhand der vorhandenen Startdaten eingeordnet.
- „Neuen Timer erstellen“ im Bearbeiten-Dialog kopiert die bearbeiteten
  Einstellungen ohne Fortschritt.
- Signal-Intervall: 0 (Aus), 5 bis 300 Sekunden in 5er-Schritten.
  Nach Pause und Fortsetzen beginnt der Intervallrhythmus neu.
  Zeitänderungen verschieben den Rhythmus nicht. Der Abschlusston ist separat.
  Bei geschlossener App bzw. gedrosseltem Hintergrundbetrieb können Gongs ausfallen.
- Das Startdatum wird beim ersten tatsächlichen Start erfasst.
  Historische Startdaten von vor v3 sind nicht rückwirkend verfügbar.

Hinweis: PWA-Installation und Wake Lock benötigen HTTPS oder localhost
und einen unterstützten Browser.
