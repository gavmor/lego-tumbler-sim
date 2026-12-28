# LEGO Tumbler Packing Solver

Browser-based 3D rigid-body physics simulator that pours, shakes, and stacks LEGO bricks inside a 16 oz (or custom-volume) tumbler and compares cost-per-brick against LEGO.com Pick a Brick (PaB).

Built entirely with permissively licensed FOSS:

- **Physics**: [`@dimforge/rapier3d-compat`](https://github.com/dimforge/rapier.js) (Apache-2.0)
- **3D Rendering**: [`three`](https://github.com/mrdoob/three.js) (MIT)
- **Toolchain**: `pnpm` · `vite` · `oxlint` / `oxfmt` · `typescript`

## How Pick a Brick (PaB) & Packing Math Work

- **Pick a Brick (PaB) parts estimate (US LEGO.com)**: Each brick counted inside the tumbler is priced using representative US Pick a Brick averages (`2×4`: `$0.23`, `2×2`: `$0.13`, `1×2`: `$0.10`, `1×1`: `$0.07`, `2×2 Plate`: `$0.07`; actual LEGO.com prices vary slightly by color).
- **Small-order fees**: Standalone LEGO.com Pick a Brick orders in the US add a **`$7.00` service fee** when the PaB parts subtotal is under `$14.00` (waived at `$14+`) and **`$6.95` standard shipping** on orders under `$35.00` (free at `$35+`). The in-app **How PaB & math work** breakdown shows both the standalone total and the parts-only comparison (for orders already meeting free shipping).
- **Exact tumbler volume**: Inner height is solved analytically from the truncated cone volume formula `V = (π·h/3)·(r₀² + r₀·r₁ + r₁²)` (`1 US fl oz = 29.574 cm³`, so `16 oz = 473.2 cm³`).
- **Packing density**: Computed as `Σ(nominal interlocked brick pitch volume) ÷ tumbler volume`, where each brick's pitch envelope is `studsX × 8 mm × studsZ × 8 mm × 9.6 mm` (`3.2 mm` for plates).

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
