// Each line defines one subsection, its source selector and its teaching note.
export const catalog=[
['Schach-Grundlagen',`
Das Schachbrett|g:k:move|Das Brett hat acht Reihen und acht Linien. Die weiße Ecke liegt rechts.
Koordinaten|g:n:move|Ein Feldname besteht aus einer Linie von a bis h und einer Reihe von 1 bis 8.
Weiße und schwarze Figuren|g:r:move|Beide Seiten ziehen abwechselnd. Weiß beginnt eine normale Partie.
Der König|g:k:move|Der König zieht ein Feld weit und darf kein angegriffenes Feld betreten.
Die Dame|g:q:move|Die Dame zieht gerade oder diagonal über freie Felder.
Der Turm|g:r:move|Der Turm bewegt sich entlang einer Reihe oder Linie.
Der Läufer|g:b:move|Der Läufer zieht diagonal und bleibt auf derselben Feldfarbe.
Der Springer|g:n:move|Der Springer zieht in einer L-Form und kann Figuren überspringen.
Der Bauer|g:p:move|Bauern ziehen vorwärts und schlagen schräg.
Figuren schlagen|g:r:capture|Beim Schlagen ersetzt die ziehende Figur die gegnerische Figur auf ihrem Feld.
`],
['Figuren beherrschen',`
König im Zentrum|g:k:move|Ein zentraler König hat meist mehr erreichbare Felder.
Damen auf Diagonalen|g:q:diag|Die Dame kombiniert die Zugarten von Turm und Läufer.
Turm auf offenen Linien|g:r:move|Ein Turm kann freie Linien und Reihen nutzen.
Läufer auf langen Diagonalen|g:b:long|Ein Läufer kann auf einer freien Diagonale mehrere Felder ziehen.
Springergabeln|fork|Ein Springer kann mehrere Ziele gleichzeitig angreifen.
Bauern schlagen|g:p:capture|Bauern schlagen ein Feld diagonal vorwärts.
Bauernumwandlung|promotion|Auf der letzten Reihe wird ein Bauer umgewandelt.
Unterverwandlung|underPromotion|Manchmal ist ein Springer oder Turm stärker als eine Dame.
En passant|enPassant|Ein gerade doppelt gezogener Bauer kann unter bestimmten Bedingungen sofort geschlagen werden.
Rochade|castling|Bei der Rochade ziehen König und Turm gemeinsam, wenn alle Bedingungen erfüllt sind.
`],
['Schachtaktiken',`
Gabel|fork|Ein Zug kann zwei wertvolle Ziele gleichzeitig angreifen.
Fesselung|pin|Eine gefesselte Figur kann wegen eines Ziels hinter ihr oft nicht ziehen.
Spieß|skewer|Ein wertvolles Ziel muss weichen und gibt ein zweites Ziel frei.
Abzugsangriff|discoveredAttack|Das Wegziehen einer Figur öffnet die Linie einer anderen.
Abzugsschach|discoveredCheck|Ein Abzug öffnet eine Angriffslinie auf den König.
Doppelschach|doubleCheck|Zwei Figuren geben dem König gleichzeitig Schach.
Ungedeckte Figur|hangingPiece|Prüfe, welche gegnerischen Figuren unzureichend gedeckt sind.
Überlastung|deflection|Ein Verteidiger wird von seiner wichtigen Aufgabe abgelenkt.
Anziehung|attraction|Locke eine gegnerische Figur auf ein ungünstiges Feld.
Opfer|sacrifice|Ein Materialangebot kann eine stärkere Fortsetzung ermöglichen.
`],
['Angriff und Verteidigung',`
Königsflügelangriff|kingsideAttack|Suche offene Linien und schwache Felder am Königsflügel.
Damenflügelangriff|queensideAttack|Am Damenflügel kann ein Angriff Gegenspiel schaffen.
Offener König|exposedKing|Ein exponierter König benötigt besondere Aufmerksamkeit.
Verteidigungszug|defensiveMove|Suche einen Zug, der eine konkrete Drohung abwehrt.
Matt in eins|mateIn1|Prüfe Schachs und die Fluchtfelder des Königs.
Matt in zwei|mateIn2|Berechne die gegnerische Antwort bis zum Matt.
Matt in drei|mateIn3|Berücksichtige alle erzwungenen Antworten.
Grundreihenmatt|backRankMate|Ein König kann durch eigene Bauern auf der Grundreihe eingeschlossen sein.
Ersticktes Matt|smotheredMate|Ein Springer kann einen von eigenen Figuren eingeschlossenen König mattsetzen.
Verteidiger schlagen|capturingDefender|Das Entfernen eines Verteidigers kann ein taktisches Ziel freilegen.
`],
['Eröffnungen',`
Italienische Partie|o:Italian Game|Der Läufer auf c4 richtet sich auf f7 und unterstützt die Entwicklung.
Spanische Partie|o:Ruy Lopez|Der Läufer auf b5 setzt den Springer c6 unter Druck.
Sizilianische Verteidigung|o:Sicilian Defense|Mit …c5 greift Schwarz das Zentrum asymmetrisch an.
Französische Verteidigung|o:French Defense|…e6 bereitet den Gegenstoß …d5 vor.
Damengambit|o:Queen's Gambit|Mit c4 greift Weiß den Bauern d5 an.
Königsindisch|o:King's Indian Defense|Schwarz entwickelt den Läufer nach g7 und plant Gegenspiel im Zentrum.
London-System|o:London System|Der Läufer wird häufig früh nach f4 entwickelt.
Caro-Kann|o:Caro-Kann Defense|…c6 bereitet …d5 vor und unterstützt ein stabiles Zentrum.
Englische Eröffnung|o:English Opening|Mit c4 kontrolliert Weiß das Feld d5.
Skandinavisch|o:Scandinavian Defense|…d5 greift den weißen Bauern e4 unmittelbar an.
`],
['Mittelspiel',`
Taktik im Mittelspiel|middlegame|Verbinde deinen Plan mit den konkreten taktischen Möglichkeiten.
Figurenaktivität|middlegame&fork|Aktive Figuren können mehrere Ziele gleichzeitig bedrohen.
Schwache Figuren|middlegame&hangingPiece|Prüfe die Deckung beider Seiten vor jedem Plan.
Linien öffnen|middlegame&clearance|Das Räumen eines Feldes kann einer anderen Figur den Weg öffnen.
Diagonalen nutzen|middlegame&discoveredAttack|Achte auf Linien, die durch einen Zug frei werden.
Verteidigung überlasten|middlegame&deflection|Ein Verteidiger kann nicht immer zwei Aufgaben erfüllen.
Ruhige Züge|middlegame&quietMove|Nicht jeder starke Zug gibt Schach oder schlägt.
Gegenspiel|middlegame&defensiveMove|Suche nach aktiven Möglichkeiten gegen eine Drohung.
Königsangriff|middlegame&kingsideAttack|Beziehe mehrere Figuren in den Angriff ein.
Damenflügelpläne|middlegame&queensideAttack|Prüfe, welche Linien am Damenflügel geöffnet werden können.
`],
['Schachkombinationen',`
Kurze Kombinationen|short&fork|Berechne die unmittelbare taktische Folge vollständig.
Lange Kombinationen|long|Verfolge die Zugfolge über mehrere Antworten hinweg.
Sehr lange Kombinationen|veryLong|Notiere gedanklich die erzwungenen Antworten.
Zwischenzug|intermezzo|Ein Zwischenzug kann eine erwartete Antwort verändern.
Räumungsopfer|clearance& sacrifice|Ein freies Feld kann für die Kombination entscheidend sein.
Röntgenangriff|xRayAttack|Eine Angriffslinie kann durch eine andere Figur hindurch relevant werden.
Abwehr unterbrechen|interference|Unterbrich die Verbindung zwischen zwei gegnerischen Figuren.
Mattkombination|mateIn4|Berechne die forcierte Mattfolge über mehrere Züge.
Tiefe Mattfolge|mateIn5|Prüfe die Antworten bis zum Ende der langen Mattfolge.
Ruhiger Zwischenzug|quietMove&long|Suche auch nach stillen Zügen innerhalb einer Kombination.
`],
['Endspiele',`
Endspielgrundlagen|endgame|Im Endspiel wird der aktive König besonders wichtig.
Bauernendspiel|pawnEndgame|Beachte Opposition, Freibauern und Umwandlungsfelder.
Turmendspiel|rookEndgame|Aktive Türme und Schachs von der Seite sind oft entscheidend.
Läuferendspiel|bishopEndgame|Die Feldfarbe des Läufers bestimmt seine Reichweite.
Springerendspiel|knightEndgame|Springer benötigen kurze Wege zu wichtigen Feldern.
Damenendspiel|queenEndgame|Achte auf Dauerschach und die Sicherheit des Königs.
Dame gegen Turm|queenRookEndgame|Die Dame kann den König und den Turm zugleich angreifen.
Vorrückender Bauer|advancedPawn|Ein weit vorgerückter Bauer kann zur Dame werden.
Umwandlung im Endspiel|endgame&promotion|Plane den Weg eines Bauern zur letzten Reihe.
Zugzwang|zugzwang|Manchmal verschlechtert jeder mögliche Zug die eigene Stellung.
`],
['Fortgeschrittene Strategien',`
Positionelle Entscheidungen|master&quietMove|Bewerte auch ruhige Verbesserungen der Figurenstellung.
Felderschwächen|master&quietMove|Ein dauerhaft gedecktes Feld kann einer Figur als Stützpunkt dienen.
Figuren einschränken|trappedPiece|Prüfe die Fluchtfelder einer gegnerischen Figur.
Präzise Verteidigung|master&defensiveMove|Suche die aktivste Antwort auf die gegnerische Drohung.
Gleichgewicht halten|equality|Manchmal ist der beste Zug derjenige, der Gleichgewicht sichert.
Königssicherheit|master&exposedKing|Bewerte den Schutz beider Könige.
Schwächen schaffen|master&deflection|Eine Ablenkung kann langfristige und taktische Folgen haben.
Linienkontrolle|master&discoveredAttack|Prüfe die Wirkung von Läufern, Türmen und Damen auf offenen Linien.
Aktive Endspieltechnik|master&endgame|Aktivität und Tempo können den Ausschlag geben.
Tiefe Varianten|master&long|Vergleiche die entstehenden Stellungen nach mehreren Zügen.
`],
['Meistertraining',`
Meisterliche Kombinationen|superGM|Berechne die gesamte forcierte Fortsetzung sorgfältig.
Meisterpartien|masterVsMaster|Nutze die Stellung aus einer Partie auf Meisterniveau.
Schwierige Mattfolge|mateIn5|Suche eine forcierte Folge mit mehreren Antworten.
Komplexe Verteidigung|defensiveMove&veryLong|Vergleiche mehrere defensive Ressourcen.
Opfer im Mittelspiel|sacrifice&middlegame|Prüfe den Gegenwert eines Materialangebots.
Tiefe Ablenkung|deflection&long|Verfolge die Folgen der Ablenkung über mehrere Züge.
Königsjagd|kingsideAttack&long|Berechne die Fluchtfelder des Königs.
Technisches Endspiel|master&rookEndgame|Achte auf aktive Türme und die Reihenfolge der Züge.
Mehrzügige Mattnetze|mateIn4|Verfolge die Deckung aller Fluchtfelder.
Abschlusstest|crushing&veryLong|Fasse deine Berechnung in einer vollständigen Zugfolge zusammen.
`]
].map(([name,lines])=>({name,topics:lines.trim().split('\n').map(line=>{
  const [name,selector,text]=line.split('|');return {name,selector:selector.startsWith('o:')?selector:selector.replaceAll(' ',''),text};
})}));
