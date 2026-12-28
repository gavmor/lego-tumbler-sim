# LEGO Tumbler Packing Solver

Browser-based 3D rigid-body physics simulator that pours, shakes, and stacks LEGO bricks inside a 16 oz (or custom-volume) tumbler and compares cost-per-brick against LEGO.com Pick a Brick (PaB).

Built entirely with permissively licensed FOSS:

- **Physics**: [`@dimforge/rapier3d-compat`](https://github.com/dimforge/rapier.js) (Apache-2.0)
- **3D Rendering**: [`three`](https://github.com/mrdoob/three.js) (MIT)
- **Toolchain**: `pnpm` · `vite` · `oxlint` / `oxfmt` · `typescript`

## How Pick a Brick (PaB) & Packing Math Work

- **Regional Pick a Brick (PaB) estimates (`CAD`, `USD`, `EUR`, `GBP`, `AUD`)**: Each brick counted inside the tumbler is priced using representative regional LEGO.com Pick a Brick averages (for example, Canada `LEGO.com CA` defaults to `2×4`: `CA$0.29`, `2×2`: `CA$0.16`, `1×2`: `CA$0.13`, `1×1`: `CA$0.09`, `2×2 Plate`: `CA$0.09`; actual LEGO.com prices vary slightly by color).
- **Small-order fees & configurable free-shipping threshold**: Standalone LEGO.com Pick a Brick orders apply each region's service fee (e.g. Canada `CA$9.50` under `CA$20`, US `$7.00` under `$14`) and standard shipping (e.g. Canada `CA$7.95`, US `$6.95`) whenever the parts subtotal is below the **Free Ship At** threshold (defaulting to each region's standard threshold, such as `CA$35` / `$35`, or slide to `0` to model free shipping). The in-app **How PaB works** receipt shows both the standalone total and parts-only comparison.
- **Arbitrary cup count**: Scale the simulated tumbler to any number of cups (`1`, `2`, `3`, `10`, …) to model combined multi-cup orders and see when your haul clears the PaB service-fee and free-shipping thresholds.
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
