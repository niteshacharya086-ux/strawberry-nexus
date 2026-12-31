# Tactical Map

## Architecture

The Rust domain owns serialized boards, layers, groups, normalized geometry, affine transforms, image metadata, immutable version snapshots and phase references. Validation checks IDs, references, dimensions, numeric ranges and invertibility. The map engine enforces locked-layer and locked-object edits. Commands pass through the normal revision-checked project save path.

React owns editor state, selection, tool and viewport. Canvas 2D renders visible objects. A spatial index serves hit tests and viewport queries. A cached canvas layer avoids repainting the entire scene on each drag event. Transient transformations are committed once at gesture completion. Object lists are paginated.

## Editing

Create maps from the library, duplicate maps, or save templates. Import PNG, JPEG or WebP images up to 32 MiB and 16384 pixels per side. Images are stored locally in IndexedDB. Marker libraries include linked project players, teams and imported icons. Use the drawing tools for lines, arrows, rectangles, ellipses, freehand strokes and text.

Select by clicking or dragging a selection rectangle. Shift-click adds to the selection. Drag selected objects to move them. The selection handles resize and rotate. Toolbar controls provide additional transformations. Grouped objects select together. Layers can be reordered, hidden or locked, and individual objects can be locked from the object list.

Keyboard shortcuts include Ctrl/Cmd+C, V, D, G, Shift+G, Z, Shift+Z and Y. Delete removes selected unlocked objects, R rotates, and arrow keys nudge. Shift+arrow increases the nudge. Escape clears selection. Pan with the pan tool or middle button. Use the wheel or viewport controls to zoom.

Undo and redo are session-local and bounded to 20 edits per map, with an approximate 32 MiB budget per stack. The latest edit is retained even if one snapshot exceeds the budget. Saving a named version creates an immutable snapshot. Restore creates a separate map. Phase configurations reference either a current map or a specific version. Comparison displays maps side by side.

## Storage and limits

JSON contains map references and metadata, not image bytes. Preserve original images separately and relink them when needed. Relinking checks type, dimensions and byte length. PNG export is capped at 4096 pixels per side and 16 million pixels. Export is disabled while referenced images are unavailable.

## Measurement

Run `pnpm bench:map` from `apps/web` with Node 24. The benchmark measures index construction, 1,000 spatial queries with hit detection, and bulk affine multiplication on deterministic synthetic rectangles. It does not measure browser rendering or guarantee frame rates. Browser performance depends on visible object count, image size and device.
