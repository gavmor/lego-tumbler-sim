# LEGO Tumbler Packing Solver

Browser-based 3D rigid-body physics simulator that pours, shakes, and stacks LEGO bricks inside a 16 oz (or custom-volume) tumbler and compares cost-per-brick against LEGO.com Pick a Brick.

Built entirely with permissively licensed FOSS:

- **Physics**: [`@dimforge/rapier3d-compat`](https://github.com/dimforge/rapier.js) (Apache-2.0)
- **3D Rendering**: [`three`](https://github.com/mrdoob/three.js) (MIT)
- **Toolchain**: `pnpm` · `vite` · `oxlint` / `oxfmt` · `typescript`

## Development

```bash
pnpm install
pnpm dev
```

## Checks & Builds

```bash
pnpm check        # oxlint + tsc --noEmit + vite build
pnpm build:single # single self-contained offline HTML in dist-single/
```
