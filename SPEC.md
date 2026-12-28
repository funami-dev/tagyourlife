# Tag Your Life – Spezifikation

## Idee
Das eigene Leben in kurzen, völlig freien Texten festhalten – `good`, `schlecht`,
`Schulter Training gemacht`, egal was. Die App merkt sich Datum und Uhrzeit und macht
daraus Reports: **was, wann, wie oft**.

## Grundsätze
1. **Ein Schritt:** Text tippen, Enter, fertig. Bekannte Tags: ein Tipp.
2. **Keine Vorgaben:** keine Kategorien, keine Pflichtfelder, keine Bewertung durch die App.
3. **Privat:** Ohne Konto bleibt alles auf dem Gerät. Mit Konto liegen die Einträge zusätzlich auf dem Server;
   Admins sehen in der App nur Konten, nie Einträge.
4. **Gerät zuerst:** Schreiben und Auswerten gehen immer sofort, auch offline. Synchronisiert wird im Hintergrund.

## Begriffe
| Begriff | Bedeutung |
|---|---|
| Eintrag | `{ id, text, at }` – freier Text plus Zeitpunkt (ms seit 1970) |
| Tag | Alle Einträge mit gleichem Text. Groß-/Kleinschreibung und überzählige Leerzeichen sind egal: `Good` = `good`. Angezeigt wird die zuletzt benutzte Schreibweise. |

Der ganze Text ist *ein* Tag; er wird nicht in Wörter oder an Kommas zerlegt.

## Ansicht „Jetzt“
- Eingabefeld (max. 200 Zeichen). Enter oder „+“ speichert mit aktueller Zeit. Leere Texte werden ignoriert.
- Darunter bis zu 12 Vorschläge: die häufigsten Tags der letzten 90 Tage. Beim Tippen
  werden stattdessen alle bisherigen Tags durchsucht. Antippen speichert sofort.
- Verlauf, neueste zuerst, nach Tagen gruppiert, mit Uhrzeit.
- Eintrag antippen: Text, Datum und Uhrzeit ändern oder löschen. Zeitpunkte in der Zukunft sind nicht erlaubt.
- Nach Speichern und Löschen gibt es 5 Sekunden lang „Rückgängig“.

## Ansicht „Report“
- **Zeitraum:** 7 Tage, 30 Tage, 12 Wochen, 12 Monate, Alles.
- **Filter:** Freitextsuche (`schulter` findet jeden Text, der das enthält) oder genau ein Tag (in der Rangliste antippen).
- **Menge:** Anzahl Einträge und Anzahl Tage mit Eintrag.
- **Datum:** Säulen je Tag, Woche (Mo–So) oder Monat. „Alles“ zeigt Monate, ab mehr als 24 Monaten Jahre.
- **Uhrzeit:** Säulen je Stunde (0–23 Uhr).
- **Häufigste Tags:** Rangliste mit Anzahl (max. 20).
- Säule antippen zeigt den genauen Wert. Datum und Uhrzeit gelten in der Zeitzone des Geräts.

## Ansicht „Konto“
- **Freiwillig:** Die App funktioniert auch ohne Konto.
- **Nur mit Einladung:** Zum Registrieren braucht man einen Code von einem Admin (7 Tage gültig, einmal verwendbar).
- **Registrieren und Anmelden** mit E-Mail und Passwort (ab 10 Zeichen). Beim ersten Anmelden auf einem Gerät
  werden dessen Einträge ins Konto übernommen.
- **Passwort vergessen:** Ein Admin erstellt einen Code (24 Stunden gültig, einmal verwendbar), das Mitglied
  setzt damit ein neues Passwort. Die App verschickt keine E-Mails, Adressen werden daher nicht bestätigt.
- **Abmelden** entfernt die Einträge vom Gerät. Fehlt dem Server noch etwas, warnt die App vorher.
- **Passwort ändern** meldet alle anderen Geräte ab. **Konto löschen** entfernt sofort alle Daten.
- Läuft die Sitzung ab (90 Tage ohne Nutzung) oder wird das Konto gesperrt, bleiben die Einträge auf dem Gerät.
  Ein anderes Konto kann sich dort erst anmelden, wenn sie entfernt wurden.

### Mitgliederverwaltung (nur Admins)
- Einladungen erstellen, offene Einladungen ansehen und zurückziehen.
- Mitglieder auflisten und nach E-Mail suchen, mit letzter Aktivität (auf den Tag genau).
- Sperren und entsperren, Adminrechte geben und entziehen, Passwort-Code erstellen, löschen.
- Das eigene Konto ist hier geschützt, damit sich kein Admin selbst aussperrt.
- Der erste Admin registriert sich mit einem Code, der direkt in der Datenbank erzeugt wird (siehe README).

## Sicherung (Reiter „Konto“, ohne Server „Daten“)
- **Speichern:** alle Einträge als eine JSON-Datei, am Handy über das Teilen-Menü, am Computer als Download.
- **Einlesen:** fehlende Einträge kommen dazu, auch inzwischen gelöschte. Vorhandene bleiben unverändert,
  doppeltes Einlesen erzeugt keine Doppelten. Eine beschädigte oder fremde Datei wird ganz abgelehnt.
- Die Datei ist nicht verschlüsselt.

## Synchronisierung
- Bei Änderungen, beim Öffnen und jede Minute, in Paketen zu 500 Einträgen.
- Wurde derselbe Eintrag auf zwei Geräten geändert, gilt die spätere Änderung.
- Gelöschte Einträge bleiben auf dem Server als leere Markierung ohne Text, damit andere Geräte davon erfahren.

## Technik
- **App:** Expo / React Native, TypeScript; iOS, Android und Webapp aus einem Code. Heller und dunkler Modus.
- **Webapp:** im Browser nutzbar und auf dem Startbildschirm installierbar. Mehrere Tabs bleiben auf gleichem Stand.
  Zum Öffnen braucht sie Internet; einmal geöffnet, geht Schreiben auch offline.
- **Gerätespeicher:** AsyncStorage, ein Schlüssel pro Monat (`entries:2026-12`). Sind Daten nicht lesbar, zeigt die
  App einen Fehler und schreibt nichts, statt etwas zu überschreiben.
- **Server** (`server/`): ein Cloudflare Worker mit der API (`/api`). Datenbank ist D1 (SQLite), Speicherort EU.
  Die Webapp liegt auf Vercel; der Worker kann sie auch selbst ausliefern.
- **Sicherheit:** Passwörter mit scrypt, Sitzungen und Passwort-Codes nur als Hash gespeichert, Anmeldeversuche begrenzt.
  Der Sitzungsschlüssel liegt auf dem Handy im sicheren Speicher des Systems, im Browser im localStorage.
  Einträge sind auf dem Server nicht Ende-zu-Ende-verschlüsselt: Wer Zugriff auf die Datenbank hat, kann sie lesen.

## Noch nicht enthalten
E-Mail-Versand (Adresse bestätigen, Passwort selbst zurücksetzen), Erinnerungen, Zahlenwerte im Text (`5 km`),
automatische Stimmungsanalyse, Datenschutzerklärung und Impressum.
