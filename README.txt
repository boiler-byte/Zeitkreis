Zeitkreis – Timer (PWA)

Installation:
1. ZIP-Datei vollständig entpacken.
2. Alle Dateien zusammen auf einem HTTPS-Webserver bereitstellen.
3. Die URL im Browser öffnen und „App installieren“ wählen.

Lokaler Test mit Python 3:
Im entpackten Ordner: python -m http.server 8000
Im Browser: http://localhost:8000

Hinweis: Die direkte Öffnung der index.html als file:// unterstützt
Service Worker und PWA-Installation nicht zuverlässig. Die Wake-Lock-
Funktion benötigt einen unterstützten Browser und einen sicheren Kontext.
