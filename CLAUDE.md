# Glyria.js

Framework TypeScript pour créer des bots Discord (`@glyria/bot`). La branche `v2` est une réécriture sans `discord.js`.

## Avant de commencer

**Lis [PROJECT.md](./PROJECT.md) avant toute tâche.** Il définit l'architecture, les règles à respecter et les étapes.

- Le code v2 vit dans `packages/` (TypeScript) et `go/` (modules Go). Le code de la v1 reste dans l'historique git : `git show 9640cbd:src/<fichier>`.
- En cas de conflit, `PROJECT.md` l'emporte sur le code existant.
- Ne tranche pas seul un point de la section « À trancher » : demande.
- Quand une décision est prise ou change, mets `PROJECT.md` à jour dans le même changement.

## Priorités

1. **DX** : une API agréable, fluide et rapide à écrire. Peu de code pour les cas courants, types déduits automatiquement, bonne autocomplétion, erreurs qui disent quoi corriger.
2. **AI friendly** : une IA doit pouvoir écrire un bot correct à partir des types et de la doc. Noms explicites et cohérents, une seule façon évidente de faire chaque chose, exemples complets avec leurs imports.
3. **Performance** : pas de travail inutile sur le chemin des événements et des interactions, démarrage rapide, peu de dépendances. Mesure avant de complexifier le code pour l'optimiser.

## Organisation du code

- Range par domaine (`gateway/`, `rest/`, `cache/`, `commands/`…), pas dans des dossiers fourre-tout.
- Vise une dizaine de fichiers par dossier. Au-delà d'une quinzaine, découpe en sous-dossiers qui ont un sens.
- Un fichier a une seule responsabilité. S'il devient long ou en mélange plusieurs, découpe-le.
- L'API publique d'un paquet passe uniquement par son `src/index.ts`. Le reste est interne.
- Un paquet importe un autre par son nom (`@glyria/core`), jamais par un chemin. Les dépendances permises sont dans `eslint.config.ts` et `PROJECT.md`.
- Pas de code mort, de doublon ni d'abstraction « au cas où ».
- Range les tests de `packages/<nom>/test/` selon la même structure que son `src/`.

## Documentation (`docs/`)

`docs/` contient le site public ([js.glyria.app](https://js.glyria.app)), en **HTML et CSS statiques**, lisible sans JavaScript. Seule la recherche en utilise.

**Tout changement de l'API publique met à jour la doc dans le même changement.** Ne documente que ce qui existe dans le code, jamais une fonctionnalité prévue. Exception : les pages actuelles sont des exemples fictifs qui montrent le design, signalés par un bandeau. Remplace-les au fur et à mesure, puis retire `preview` de `site.config.ts`.

### Deux sources, tout le reste est généré

| Contenu | Source |
|---|---|
| Guide, modules, configuration, CLI | Markdown dans `docs/content/<langue>/` |
| Référence (classes, fonctions, enums, interfaces, types, variables) | Types et commentaires TSDoc du code |

`npm run docs:build` génère dans `docs/dist/` les pages HTML, leur version Markdown pour les IA (`page.html.md`), `llms.txt`, `llms-full.txt` et l'index de recherche. **Ne modifie jamais `docs/dist/` à la main** et ne le commite pas.

```
docs/
  site.config.ts     langues, sections, textes de l'interface, entrée de la référence
  content/landing.ts texte de la page d'accueil, à la racine du site
  content/<langue>/  guide/  modules/  configuration/  cli/
  sample/            API fictive, à supprimer quand la vraie existe
  theme/             CSS et script de recherche
  generator/         Markdown vers HTML, .md et llms*.txt
    reference/       TypeScript vers pages de référence
  dist/              généré, ignoré par git
```

- Une page Markdown commence par un frontmatter `title`, `description` et `order` (facultatif).
- Les liens internes sont relatifs et visent le fichier `.md`. Un lien vers une page inexistante fait échouer le build.
- Un symbole entre backticks (`` `GlyriaClient` ``, `` `GlyriaClient.login()` ``) devient un lien vers sa page.

### Référence

Elle suit le modèle de la doc de discord.js : déclaration, sommaire, constructeurs, propriétés, méthodes, événements, avec badges `readonly`, `static`, `optional`, `deprecated` et types cliquables. **N'écris jamais une page de référence à la main** : corrige le type ou le commentaire TSDoc.

- `referenceEntry` dans `site.config.ts` désigne le fichier dont les exports sont documentés. Il vise `docs/sample/` pour l'instant. Passe-le à `packages/bot/src/index.ts` et supprime `docs/sample/` dès que l'API v2 existe.
- Tags pris en compte : `@param`, `@returns`, `@throws`, `@example`, `@deprecated`, `@internal` (masque le symbole) et `{@link Symbole}`.
- `@events NomDeLInterface` sur une classe affiche les événements décrits par cette interface.
- Écris les types explicitement dans l'API publique : la doc reprend ce texte et en fait des liens.
- Reste sobre et dense : la référence comptera des centaines de symboles.

### Langues

- L'anglais (`en`) est la langue de référence, le français (`fr`) est la première traduction. Toute page existe d'abord en anglais.
- La référence n'est pas traduite : ses descriptions viennent du TSDoc, en anglais. Seuls ses titres le sont.
- Une page non traduite s'affiche en anglais avec un avertissement, et le build la liste.
- Quand tu modifies une page déjà traduite, mets à jour sa traduction dans le même changement.
- Pour ajouter une langue : `languages` et `strings` dans `site.config.ts`, `content/landing.ts`, puis `content/<langue>/`.

### Publication

`.github/workflows/docs.yml` publie `docs/dist/` sur GitHub Pages à chaque push sur `v2` qui touche `docs/` ou `packages/`. L'adresse du site vient des réglages Pages du dépôt, via `SITE_URL`.

## Code

- TypeScript strict, ESM : les imports relatifs finissent par `.js`.
- Style Prettier du repo : pas de point-virgule, guillemets doubles, 100 colonnes.
- Tout export public a un commentaire TSDoc en anglais, avec un `@example` quand l'usage n'est pas évident.
- Go : `gofmt`, bibliothèque standard par défaut. Le protocole du socket existe en double, dans `go/internal/socket` et `packages/socket` : modifie toujours les deux.

## Vérifier

```bash
npm test            # vitest
npm run test:go     # go vet et go test, si `go/` ou `packages/socket` change
npm run lint        # eslint
npm run build       # types et compilation
npm run docs:build  # doc, liens internes compris
```

Lance ces commandes avant d'annoncer qu'un changement est terminé. Publication et branches : [VERSIONING.md](./VERSIONING.md).
