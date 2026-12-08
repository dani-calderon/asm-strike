# ASM-STRIKE 3D

Team-based 3D browser FPS powered by a **9.6 KB pure x86_64 Linux Assembly** multiplayer server (zero libc, direct Linux syscalls, port `7777`).

## Features
- **Pure x86_64 Assembly Server (`server.s`)**: Direct syscalls (`socket`, `setsockopt`, `bind`, `listen`, `accept`, `read`, `write`, `open`, `clock_gettime`, `rt_sigaction`), static fixed-RAM player table (up to 32 concurrent players), 2-second `SO_RCVTIMEO` protection.
- **3D Team Shooter Client (`public/`)**: Three.js PBR lighting & shadows, procedural textures, Web Audio SFX, AI bots (Red vs Blue), headshots, hitmarkers, killfeed, and live ASM server telemetry.
- **Extensible Map Registry (`public/maps.js`)**: Includes *Almacén Táctico* (Industrial), *Arena Cyberpunk* (Sci-Fi Neon), and *Puesto Desierto* (Sunlit Outpost). Add new maps via `registerMap(...)`.

## Build & Run
```bash
make
./asm-strike
```
Open `http://localhost:7777`.
