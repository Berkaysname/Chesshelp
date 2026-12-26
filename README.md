# ChessMaster

Eine deutschsprachige Schach-Trainingsplattform mit React, Tailwind CSS, chess.js, Node.js, SQLite, WebSockets und Stockfish.

## Start

Node.js 24 oder neuer wird benötigt. Unter Windows startet `start.cmd` die Anwendung. Falls die Abhängigkeiten fehlen, wird dazu npm benötigt.

Alternativ im Projektordner

```sh
npm ci
npm run build
npm start
```

Danach im Browser [http://localhost:5173](http://localhost:5173) öffnen. Für die Entwicklung steht `npm run dev` zur Verfügung. Die Datenbank liegt unter `data/chessmaster.sqlite`. Gastfortschritt wird beim Registrieren übernommen.

## Funktionen

- 34.869 aus dem offiziellen Lichess-Datensatz übernommene Rätsel mit auf Legalität geprüften Zugfolgen. Die erste UCI-Zugfolge aus dem Datensatz wird vor der Aufgabe ausgeführt.
- Zufallsauswahl mit Elo-Nähe, letzter Erfolgsquote und gelegentlichen Empfehlungen aus gespeicherten Analysen. Puzzle-Elo beginnt bei 400 und verwendet eine Elo-Erwartungsrechnung mit K = 32. Hinweise halbieren positive Punkte. Tagesrätsel verändern die Elo nicht.
- Themenfilter, mehrzügige Aufgaben, Tagesrätsel, zeitlich begrenzter Puzzle Rush, gemeinsame Puzzle Battles, Endspiel- und Blindschachtraining.
- Konten, dauerhaft gespeicherte Statistiken und getrennte Puzzle-, Online- und Computerwertungen. Ranglisten enthalten echte registrierte Konten.
- Private Räume und Gegnersuche, Live-Züge über WebSockets, serverseitige Zugprüfung, Uhren, Remis und Aufgabe. Raumcodes dienen zum Einladen von Freunden.
- Stockfish 17.1 als Computergegner und für PGN-Analysen. Die Ziel-Elo niedriger Spielstufen ist eine Näherung. Die tatsächliche Spielstärke wurde nicht statistisch kalibriert.
- Chess.com-Import über die öffentliche API für bis zu 30 Partien des jüngsten verfügbaren Monats. Einzel- und Stapelanalysen sowie PGN-Dateiimport sind möglich.
- Analyse mit Bewertungsverlauf, Varianten, Zugklassifikation und Trainingshinweisen. Genauigkeit und Brillanz-Kandidaten beruhen auf dokumentierten Näherungsregeln. Themenhinweise sind heuristisch und können sich auf beide Seiten der Partie beziehen.
- Durchsuchbare Lichess-Eröffnungsdatenbank mit interaktivem Brett. Ausführliche Erklärungen sind für sieben verbreitete Eröffnungsfamilien enthalten.

## Lichess

Die Lichess-Seite bietet eine Ausweichfunktion zum Erstellen einer Partie in einem neuen Tab. OAuth/PKCE und das Lichess Board API sind in dieser Version nicht integriert. Partien auf Lichess werden vollständig dort gespielt. ChessMaster zeigt währenddessen keine Analyse für diese Partien an.

## Betrieb

Standardmäßig lauscht der Server nur auf dem lokalen Rechner. Für einen separat bereitgestellten Server können `HOST` und `PORT` gesetzt werden. Bei Betrieb hinter HTTPS ist `HTTPS=1` für das Sitzungs-Cookie vorgesehen. Öffentlicher Mehrbenutzerbetrieb erfordert eine geeignete Hosting-Umgebung mit HTTPS und WebSocket-Unterstützung sowie Betriebsüberwachung und Backups. Die Anwendung ist für eine einzelne Serverinstanz ausgelegt. Warteschlangen liegen im Arbeitsspeicher.

## Tests

```sh
npm test
```

Die Tests verwenden eine SQLite-Datenbank im Arbeitsspeicher und einen kurzlebigen lokalen HTTP-Server. Sie prüfen Rätsel, Elo, Konten, Räume, Battle, Stockfish und gespeicherte Analysen.

## Daten aktualisieren

Die öffentliche [Lichess-Datenbank](https://database.lichess.org/#puzzles) stellt CSV-Zst-Dateien bereit. Nach dem Download kann der Bestand neu importiert werden.

```sh
node scripts/import-puzzles.mjs lichess_db_puzzle.csv.zst
node scripts/index-themes.mjs
```

Die Importauswahl begrenzt die Anzahl pro Themen- und Bewertungsgruppe. Ein vollständiger Import kann viel Zeit und Arbeitsspeicher benötigen.

## Quellen und Lizenzen

- Rätsel und Eröffnungsdaten von Lichess, [CC0](https://creativecommons.org/publicdomain/zero/1.0/). [Eröffnungsdatenbank](https://github.com/lichess-org/chess-openings).
- Figuren von Colin M. L. Burnett, unverändert aus dem [Lichess-Cburnett-Satz](https://github.com/lichess-org/lila/tree/master/public/piece/cburnett). Nutzung unter [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/).
- [Stockfish](https://stockfishchess.org/) und [Stockfish.js](https://github.com/nmrugg/stockfish.js) stehen unter GPL. Lizenz- und Quelldateien sind im installierten Paket enthalten.
- Weitere Bibliotheken und ihre Lizenzen befinden sich in den jeweiligen npm-Paketen.
