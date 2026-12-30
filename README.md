# Locus

Locus is a small tool for writing and publishing sites from Markdown and MDX on a Skeleton theme.

This public repository contains the build code, the theme, and fictional sample posts. The default build reads `samples/` only.

## Build the demo

```bash
pnpm install
pnpm test
pnpm build:demo
```

`pnpm build:demo` writes sample-only output to `dist-demo/`. The default `pnpm build` also reads `samples/` when `pages/` and `prose/` are absent.

## Demo

The sample demo URL is https://locusonx.com/demo/.

## Skeleton

The default theme is based on [Skeleton](https://github.com/dhg/Skeleton) by Dave Gamache, with additions from the [coach-punk/skeleton-framework](https://github.com/coach-punk/skeleton-framework) fork.

## License

Locus is released under the MIT License. See `LICENSE` and `THIRD-PARTY-NOTICES.txt`.
