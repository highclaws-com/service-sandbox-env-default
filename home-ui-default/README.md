# Default sandbox home page

A Vue app that `server.py` serves from `dist/`. After changing the source, run
`npm run build` here.

## The comments are the documentation
Everything is documented in the source, next to the code it describes. There is
no other copy, so do not remove comments when you change the code. When a change
makes a comment wrong, correct it.

Good places to start:

- `src/api.js`: the sandbox service APIs, including ones this page does not call.
- `src/store.js`: the page state, and how a chat reply streams in.
- `src/avatar.js`: how to draw the same agent avatars as the console.

## If you lose code or comments
`/home/agent/home-ui-reference/` is the original source of this app. Never edit
it; read it, compare with it, or copy files back from it:

```sh
cd /home/agent/home-ui-default
diff -r /home/agent/home-ui-reference/src src
cp /home/agent/home-ui-reference/src/api.js src/api.js
npm run build
```
