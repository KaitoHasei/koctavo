# Koctavo

A quiet desktop app for markdown notes. Your notes are plain `.md` files in a folder you choose. No account, no server.

[Tiếng Việt](README.vi.md)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="media/dark.png">
  <img src="media/light.png" alt="A note in Koctavo, with links, a task list and a table">
</picture>

## What it does

- **Writes markdown as you read it**: headings, tasks, tables, pictures and code are shown formatted, and the file stays plain markdown. You can view the source at any time.
- **Links notes** with `[[`, updates the links when you rename a note, and draws them as a graph.
- **Finds** a note by its name or its content.
- **Tabs, and two notes side by side.**
- **Light and dark**, in Vietnamese and English, with any font of your computer.
- **Works offline.** Koctavo does not collect anything and does not send your notes anywhere. A web link opens in your browser, when you click it.

## Install

For Windows 10 and 11, 64-bit.

1. Download `Koctavo-Setup-<version>.exe` from the Releases page of this repository, and from nowhere else.
2. Run it. It installs for you alone and needs no administrator rights.
3. Choose the folder that holds your notes, or create a new one.

The setup file is not signed, so Windows may show "Windows protected your PC". To check that your download is the published file, compare its SHA-256 with the one in the release notes:

```powershell
Get-FileHash .\Koctavo-Setup-0.1.0.exe
```

The app starts in Vietnamese. To change it, open the settings (the gear, at the bottom of the sidebar), then **Ngôn ngữ**.

Removing Koctavo also removes its settings and its list of vaults. Your notes stay where they are.

## Before you use it

Koctavo is an early version of a personal project, given for free and as is, without any warranty. It reads and writes the files of the folder you choose, so **keep a backup of the notes that matter to you**.

It has only been run on Windows 11. The code is prepared for macOS, but nobody has tried it there.

I work on it in my free time: I may not answer every issue or add every feature.

## Build it yourself

You need Node.js 22.12 or later and pnpm.

```sh
pnpm install
pnpm --filter @app/desktop exec install-electron
pnpm dev
```

| Command | What it does |
| :-- | :-- |
| `pnpm dev` | Runs the app and reloads it as you edit |
| `pnpm lint`, `pnpm typecheck` | Checks the code |
| `pnpm test` | Runs the unit tests |
| `pnpm test:app` | Builds the app and tests it for real |
| `pnpm run package` | Makes the Windows setup file, in `apps/desktop/dist/installer` |

## Security

Please report a security problem in private: see [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE) © 2026 Kai. The installed app carries the licenses of the libraries and the font it uses, in `THIRD-PARTY-LICENSES.md`, and those of Electron and Chromium.

Koctavo is an independent project. It is not affiliated with Obsidian, or with other products named Octavo.
