# Tag Your Life – Spezifikation

## Idee
Das eigene Leben in kurzen, völlig freien Texten festhalten – `good`, `schlecht`,
`Schulter Training gemacht`, egal was. Die App merkt sich Datum und Uhrzeit und macht
daraus Reports: **was, wann, wie oft**.

## Grundsätze
1. **Ein Schritt:** Text tippen, Enter, fertig. Bekannte Tags: ein Tipp.
2. **Keine Vorgaben:** keine Kategorien, keine Pflichtfelder, keine Bewertung durch die App.
3. **Privat:** alles bleibt auf dem Gerät. Kein Konto, kein Server, offline nutzbar.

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

## Technik
- Expo / React Native, TypeScript; iOS, Android und Web aus einem Code. Heller und dunkler Modus.
- AsyncStorage, ein Schlüssel pro Monat (`entries:2026-12`): Speichern schreibt nur den
  betroffenen Monat, und kein Datensatz stößt an die Größengrenze von Android.
- Sind gespeicherte Daten nicht lesbar, zeigt die App einen Fehler und schreibt nichts, statt etwas zu überschreiben.
- Die Auswertung (`src/model.ts`) ist frei von UI und durch Tests abgedeckt.

## Bewusst nicht in Version 1
Konto und Synchronisierung, Export/Backup, Erinnerungen, Zahlenwerte im Text (`5 km`),
automatische Stimmungsanalyse. Ohne Export gilt: App löschen heißt Daten löschen –
Export ist deshalb der sinnvollste nächste Schritt.
