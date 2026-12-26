# Tag Your Life

Kurze freie Texte festhalten, Reports nach Datum, Uhrzeit und Menge ansehen.
Was die App kann und warum: [SPEC.md](SPEC.md).

## Entwickeln

```sh
npm install && (cd server && npm install)
npm run build:web            # einmalig, der Server erwartet den Ordner dist/
(cd server && npm run dev)   # Server mit lokaler Datenbank auf http://localhost:8787
npm run web                  # App im Browser
npm start                    # App auf dem Handy mit Expo Go
```

Auf dem Handy zeigt `localhost` auf das Handy selbst. Dafür den Server mit
`npm run dev -- --ip 0.0.0.0` starten und die App mit
`EXPO_PUBLIC_API_URL=http://<IP-des-Rechners>:8787 npm start`.

Prüfen: `npm test`, `npm run typecheck`, beides auch in `server/`.

## Veröffentlichen (Cloudflare)

Einmalig, in `server/`:

```sh
npx wrangler login
npx wrangler d1 create tagyourlife   # ausgegebene database_id in wrangler.jsonc eintragen
```

Bei jeder neuen Version:

```sh
npm run build:web
cd server && npm run migrate && npm run deploy
```

Danach ist die Webapp unter der ausgegebenen Adresse erreichbar. Für die iOS- und Android-App
diese Adresse in `.env` eintragen (Vorlage: `.env.example`). Ohne Adresse läuft sie ohne Konto.

Das Prüfen eines Passworts braucht mehr als die 10 ms Rechenzeit des kostenlosen Workers-Tarifs.
Für den echten Betrieb ist deshalb Workers Paid nötig.

Registrieren geht nur mit Einladung. Den Code für den ersten Admin erzeugst du in `server/`,
er wird im Ergebnis angezeigt und gilt 7 Tage:

```sh
npx wrangler d1 execute DB --remote --command "INSERT INTO invites (code, role) VALUES (hex(randomblob(8)), 'admin') RETURNING code"
```

Alle weiteren Einladungen erstellt der Admin in der App unter „Konto“.
Zum lokalen Entwickeln denselben Befehl mit `--local` statt `--remote` ausführen.

## Testversion auf Vercel

`vercel.json` baut nur die Webapp, ohne Server und ohne Konto. Einträge bleiben im jeweiligen Browser.

Auf [vercel.com/new](https://vercel.com/new) dieses Repo importieren und „Deploy“ drücken, alle Einstellungen kommen
aus `vercel.json`. Danach wird jeder Push automatisch veröffentlicht.
