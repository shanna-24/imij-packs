# Filter packs

Filter packs add filters to Imij's Filter and Adjust menus. They run in a sandbox: a filter sees only the pixels it is
given and can't read your files or reach the internet. Install one by double-clicking its `.imijpack` file, or in
**Settings › Plugins › Install Pack…**.

## From Imij

| Pack | What it adds | Get it |
|---|---|---|
| Retro & Glitch | Eight filters: chromatic aberration, RGB split, scanlines, pixel sort and more | [imij.app/packs](https://imij.app/packs#retro-glitch) |

Imij's packs are signed, show **From Imij** when installed, and are updated through **Check for Updates**.

## From other people

Packs here are listed by their developers. They show **From an unknown developer** in Imij and need approving once.
Imij hasn't checked what they do; the sandbox is what keeps them from reaching anything else.

| Pack | Developer | What it adds | Link |
|---|---|---|---|
| | | | |

## Adding your pack

Make it with the [plugin kit](plugin-kit/README.md), check it with `node plugin-kit/tools/validate.mjs`, and open a
pull request that adds one row to the table above: the pack's name, your name, one line on what it adds, and where to
download it. Keep the link working; a pack whose link breaks is taken off the list.
