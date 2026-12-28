# Default sandbox home page

A Vue app that `server.py` serves from `dist/`.

`/home/agent/home-ui-default/` is the original. It is read-only and is replaced
when the sandbox is recreated, so edit a copy in a worktree. After changing the
source, run `npm run build` in the copy.

## The comments are the documentation
Everything is documented in the source, next to the code it describes. There is
no other copy, so do not remove comments when you change the code. When a change
makes a comment wrong, correct it.

Good places to start:

- `src/api.js`: the sandbox service APIs, including ones this page does not call.
- `src/store.js`: the page state, and how a chat reply streams in.
- `src/avatar.js`: how to draw the same agent avatars as the console.

## If you lose code or comments
Compare your copy with the original, or copy files back from it. After the
sandbox is recreated, the original may also have new features to add to your
copy.
