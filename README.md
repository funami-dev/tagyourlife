# Tag Your Life

Kurze freie Texte festhalten, Reports nach Datum, Uhrzeit und Menge ansehen.
Was die App kann und warum: [SPEC.md](SPEC.md).

## Entwickeln

```sh
npm install && (cd server && npm install)
npm run build:web            # einmalig, der lokale Server liefert auch die Webapp aus
(cd server && npm run dev)   # Server mit lokaler Datenbank auf http://localhost:8787
npm run web                  # App im Browser
npm start                    # App auf dem Handy mit Expo Go
```

Auf dem Handy zeigt `localhost` auf das Handy selbst. Dafür den Server mit
`npm run dev -- --ip 0.0.0.0` starten und die App mit
`EXPO_PUBLIC_API_URL=http://<IP-des-Rechners>:8787 npm start`.

Prüfen: `npm test`, `npm run typecheck`, beides auch in `server/`.

## Veröffentlichen

- **Webapp:** Vercel baut sie bei jedem Push nach den Angaben in `vercel.json`. Beim Import des Repos muss
  „Root Directory“ auf dem obersten Ordner stehen, nicht auf `server`.
- **Server:** Cloudflare Worker `tagyourlife` mit der D1-Datenbank `tagyourlife` (Speicherort EU). Neue Version, in `server/`:

```sh
npx wrangler login          # einmalig
npm run migrate && npm run deploy
```

Ändert sich die Adresse des Servers, muss sie in `vercel.json` an beiden Stellen angepasst werden, für die iOS- und
Android-App in `.env` (Vorlage: `.env.example`). Mit `EXPO_PUBLIC_API_URL=off` entsteht eine App ohne Konto.

Alternativ liefert der Worker auch die Webapp aus, dann läuft alles unter einer Adresse:
`npm run build:web`, danach in `server/` `npm run deploy:all`.

Für ein anderes Cloudflare-Konto: `npx wrangler d1 create tagyourlife --jurisdiction eu` und die ausgegebene ID in
`wrangler.jsonc` eintragen.

Das Prüfen eines Passworts braucht mehr als die 10 ms Rechenzeit des kostenlosen Workers-Tarifs.
Für den echten Betrieb ist deshalb Workers Paid nötig.

Registrieren geht nur mit Einladung. Den Code für den ersten Admin erzeugst du in `server/`,
er wird im Ergebnis angezeigt und gilt 7 Tage:

```sh
npx wrangler d1 execute DB --remote --command "INSERT INTO invites (code, role) VALUES (hex(randomblob(8)), 'admin') RETURNING code"
```

Alle weiteren Einladungen erstellt der Admin in der App unter „Konto“.
Zum lokalen Entwickeln denselben Befehl mit `--local` statt `--remote` ausführen.
