# Villa Adria

A shared to-do list for two. Static site on GitHub Pages, no build step.

The list is `list.json` in the private repo `Doma16/nerobi_i_neloren_data`. The page reads and writes it
through the GitHub API with a fine-grained token limited to that repo (Contents: read and write).
The token is never in this repo: it is stored in each browser and passed on by the invite link.

Run locally: `python3 -m http.server`. Test: `node test.mjs`.
