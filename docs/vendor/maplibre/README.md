# MapLibre GL JS 6.21.0 (vendored)

Copied unchanged from the npm package `maplibre-gl@6.21.0`. The registry integrity was checked against the downloaded tarball: `sha512-mjMFzw99R1kvuWo3xj6XKcFFbVpwTPhO7g2TeyJyT5DdM1E6zKIC/uWG17WpXO6dnRFZ/3un9k44+KtDNjD2Hw==`.

Licence: BSD-3-Clause ([LICENSE.txt](LICENSE.txt)).

The `.mjs` files were renamed to `.js` so that every static server sends them with a JavaScript content type. Their contents are byte-for-byte the package's. The trailing `sourceMappingURL` comment still points to the package's `.map` files, which are not copied; this only affects browser developer tools.

| File here | File in the package | SHA-256 |
| --- | --- | --- |
| maplibre-gl.js | dist/maplibre-gl.mjs | `4e2ae64b895d3e7830fafb50b17a3ef4a11ccd648e5ddcc7c35d6263a4e4b8f1` |
| maplibre-gl-worker.js | dist/maplibre-gl-worker.mjs | `ca8f8620e73ccfbb761624c9a54773630c7e2cff6ce1d2db52839a801aaddba8` |
| maplibre-gl.css | dist/maplibre-gl.css | `a90798a1953017790e590f7e1bd35ff103a8a4263972cb47290b78adf86f8c20` |
| LICENSE.txt | LICENSE.txt | `ee5fc05a0677eaf69601d2c7db0d9ecd6cc27c3abc1d0733bc9ed34707cf8ef2` |

`tests/streets.test.js` recomputes these hashes, so an accidental change to these files fails the tests.

## Updating
1. `npm pack maplibre-gl@<version>` and compare the tarball's SHA-512 with `npm view maplibre-gl@<version> dist.integrity`.
2. Copy the same four files, renaming `.mjs` to `.js`.
3. Update this table and the version in this file's title.
4. Run the tests.
