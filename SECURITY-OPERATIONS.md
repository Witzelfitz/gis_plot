# Betrieb der Kartenanwendung

Die Hostpoint-Instanz läuft mit Node 24. Vor einer Freigabe die Abhängigkeiten sauber installieren und mit `npm test` sowie `npm audit --omit=dev` prüfen. GitHub Actions führt beide Prüfungen bei Änderungen und wöchentlich aus.

## Proxy und Exporte

Die App vertraut standardmässig nur der direkten Verbindung. Auf Hostpoint bindet der Dienst an 127.0.0.1 und Supervisor setzt für diesen Dienst `TRUST_PROXY="127.0.0.3"`. Nach Proxy-Änderungen beim ersten regulären öffentlichen Abruf die Meldung `Forwarding check` prüfen. Der Reverse-Proxy verbindet sich von 127.0.0.3 auf die lokale Listener-Adresse 127.0.0.1. Die Werte `trustedProxyPeer` und `nearestForwardedClient` sollen beide wahr sein. Die Diagnose protokolliert keine IP-Adressen. Bei geändertem Verbindungsweg die expliziten vertrauenswürdigen Adressen und die vom letzten Proxy gesetzten Header neu prüfen.

Ein Worker führt jeweils einen Export aus und holt höchstens zwei Kacheln gleichzeitig. Zwei weitere validierte Aufträge dürfen bis zu 20 Sekunden warten. Volle oder abgelaufene Warteschlangen liefern HTTP 503 mit Retry-After. Für eine einzelne Client-IP gilt zusätzlich das 20-Sekunden-Limit mit HTTP 429. Abgebrochene Anfragen geben Warteplatz oder Worker frei. Die Laufzeitgrenze pro Renderauftrag beträgt zwei Minuten, das Leerlaufzeitlimit beim Übertragen des Ergebnisses eine Minute.

## Kurzlinks sichern und wiederherstellen

Produktive Kurzlinks liegen als unveränderliche, private Dateien unter `~/.local/share/gis_plot/links` auf Hostpoint. Der unter macOS täglich eingeplante Aufruf von `/usr/bin/python3 scripts/backup-map-links.py` nutzt den SSH-Alias `hostpoint-oasg`. Manuelle Aufrufe ergänzen `~/Documents/Codex/Zivilschutz/Backups/gis_plot/links`. Der macOS-Hintergrunddienst schreibt über `MAP_BACKUP_ROOT` in seinen privaten Anwendungsspeicher, erreichbar über `Tägliche Sicherung/links` im selben Backupordner. Er ergänzt eine lokale Kopie und prüft den Hash jeder Datei. Eine serverseitig gelöschte Datei bleibt in dieser Kopie erhalten. Der Mac braucht für den Abruf eine aktive Benutzersitzung und SSH-Zugriff. Nach einem Wechsel des Datenverzeichnisses auch den Quellpfad im Sicherungsskript ändern.

Für eine Rücksicherungsprobe die gesicherten Dateien in ein privates Testverzeichnis kopieren und eine separate App mit diesem Verzeichnis als `MAP_LINK_DIR` starten. Einen bestehenden Kurzlink auf dem Testhost öffnen und die geladenen Einstellungen vergleichen. Im Ernstfall vor dem Zurückspielen den aktuellen Bestand sichern. Nur fehlende, hashgeprüfte Dateien im Linkverzeichnis mit Rechten 0600 ergänzen. Die Dateien enthalten Kartenausschnitt und Titel und gehören ausschliesslich in eine private Ablage.
