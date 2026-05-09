# Pixel PNG Generator

A small static browser app for turning palette-indexed pixel JSON into a crisp PNG.

Open `index.html` in a browser, paste or edit a spec, validate it, then download the PNG at the selected export scale.

## Pixel JSON shape

```json
{
  "name": "potion_bottle",
  "width": 16,
  "height": 16,
  "palette": {
    "0": "#00000000",
    "1": "#202124ff",
    "2": "#6ad7c3ff"
  },
  "rows": [
    "0001110000000000",
    "0012221000000000"
  ]
}
```

- `width` and `height` must be integers from 1 to 1024.
- Total source pixels must be 1,048,576 or fewer.
- The preview scales to fit by default; fixed zoom levels are also available.
- PNG export is capped at 16,777,216 output pixels to avoid browser canvas failures.
- `palette` can be an object of one-character symbols to hex colors.
- Hex colors can be `#RGB`, `#RGBA`, `#RRGGBB`, or `#RRGGBBAA`.
- `rows` must contain exactly `height` strings, and every row must be exactly `width` characters.
