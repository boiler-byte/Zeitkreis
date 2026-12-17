Zeitkreis – Timer PWA v2

Installation:
1. ZIP-Datei vollständig entpacken.
2. Alle Dateien zusammen auf einem HTTPS-Webserver bereitstellen.
3. Die URL im Browser öffnen und „App installieren“ wählen.

Lokaler Test mit Python 3:
Im entpackten Ordner: python -m http.server 8000
Im Browser: http://localhost:8000

Bedienung:
- Tippe auf einen Timer in der Liste, um ihn pausiert zu öffnen.
- Play startet oder setzt den Timer fort. Zurück speichert den Fortschritt und pausiert.
- Ein abgelaufener Timer bleibt auf null. Nur Zurücksetzen löscht den Fortschritt.
- Bestehende lokal gespeicherte Timer der v1 werden beim Update übernommen.
- Die große Ansicht benötigt keinen HTML-Fullscreen-Modus.

Hinweis: PWA-Installation und Wake Lock benötigen HTTPS oder localhost
und einen unterstützten Browser.
