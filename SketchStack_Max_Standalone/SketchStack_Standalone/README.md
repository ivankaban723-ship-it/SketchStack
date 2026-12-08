# SketchStack — Standalone Edition

A local-first visual architecture editor and starter-code generator. This edition is deliberately built with plain HTML, CSS and JavaScript: **it does not need Node.js, npm, a web server, or third-party libraries to open the editor**.

## Start

1. Extract the ZIP archive to any folder.
2. Double-click `START_HERE.bat`, or open `index.html` in Chrome or Edge.
3. Add components from the left panel, move them on the canvas, and use **Connect** to link two components.
4. Click **Generate code** to browse the generated starter files.
5. Click **Export project ZIP** to save the generated Next.js project scaffold.

## Included features

- Dark, responsive workspace with component palette and properties inspector.
- Page, UI component, API route, service, authentication, database, queue and Docker nodes.
- Drag-and-drop canvas, connections, zoom, fit-to-content and pan (hold Space while dragging).
- Undo and redo, keyboard shortcuts, component duplication and deletion.
- Automatic local browser save, diagram JSON export and validated JSON import.
- Generated Next.js App Router scaffold, health endpoint, architecture manifest, Docker files, and optional Prisma 7 starter when a database node exists.
- Dependency-free ZIP export built into the browser app.

## Data and privacy

The editor keeps its autosave in the browser's local storage on this device. It does not send your diagram to a server. Use **Save diagram** to make a portable JSON backup. Clearing browser data can remove the local autosave.

## Generated project note

The exported Next.js project is a **starter scaffold**, not a finished production system. It includes an architecture overview and a health endpoint; real business logic, authentication, database operations, validation, secrets, monitoring and deployment configuration still need to be implemented and tested. The generated Next.js dependencies are pinned to current stable versions checked on 8 December 2026 (Next.js 16.5.1 and React 19.3.1). A database node adds a Prisma ORM 7.10.1 schema/config starter.

To run an exported Next.js scaffold, use Node.js 20.9 or newer, then run `npm install` and `npm run dev` in that exported project's folder. The SketchStack editor itself does not use Node.js.

## Keyboard shortcuts

| Shortcut | Action |
|---|---|
| `V` | Select mode |
| `C` | Connect mode |
| `Space` + drag | Pan canvas |
| `Ctrl + Z` | Undo |
| `Ctrl + Y` | Redo |
| `Delete` | Remove selected component |
| `Ctrl + S` | Export diagram JSON |
| `Esc` | Exit connect mode and clear selection |

## Browser support

Designed for current desktop versions of Google Chrome and Microsoft Edge. The app uses browser local storage and the standard Blob/Download APIs. ZIP files are written without compression so the export stays dependency-free and compatible.
