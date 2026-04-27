# External Tile Textures

Optional texture overrides for terrain tiles:
- tiles_atlas_color.png
- tiles_atlas_normal.png

These files are loaded from `/textures/*` at runtime if present.
If they are missing, the engine uses built-in procedural fallback textures.

Suggested starting specs:
- `tiles_atlas_color.png`: 1024x1024, sRGB, atlas layout with 4 or more tile variants.
- `tiles_atlas_normal.png`: 1024x1024, linear color, tangent-space normal map.
