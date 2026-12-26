<img src="assets/logo.svg" alt="Quartz logo" width="96" height="96">

# Quartz

Quartz is a skin for the Steam desktop client that gives it a clean, flat Windows 11 look. It restyles the title bar, library, game pages, downloads, menus, dialogs, the settings window, Friends & Chat, notifications, the in-game overlay, the sign-in window, and the store and community pages. It is plain CSS plus two small scripts. One runs the menu button of the navigation pane and remembers whether the pane is open. The other recolors store pages by reading their style rules. Neither sends anything anywhere, and no script runs in the sign-in window. Sign-in, account and checkout pages are left as Steam ships them.

![The Steam library home with Quartz](assets/library.jpg)

![A game page with Quartz](assets/game-page.jpg)

## Install

Quartz needs Millennium 3.7 or newer and is tested on 3.10.0.

1. Download [Quartz.zip](https://github.com/Kkthnx/Quartz/releases/latest/download/Quartz.zip) from the latest release. The green Code button gives you the source instead.
2. Unpack it into `Steam/millennium/themes`, so that you get `themes/Quartz/skin.json`.
3. Restart Steam. Then open the Millennium settings, go to Themes and select Quartz.

To update, delete the `Quartz` folder and unpack the new release. To remove it, delete the folder and restart Steam.

### With the script

[install.ps1](https://github.com/Kkthnx/Quartz/releases/latest/download/install.ps1) does the same steps for you. Download it, open PowerShell and run this.

```powershell
powershell -ExecutionPolicy Bypass -File "$HOME\Downloads\install.ps1"
```

Windows blocks downloaded scripts by default, and this allows just this one, for one run. Run it again to update, or add `-Uninstall` to remove it. Copies installed from GitHub do not update by themselves.

## Options

Quartz adds these options to its page in the Millennium theme settings.

Look tab
- Base picks the color set, Graphite, Slate or OLED
- Font picks Segoe UI Variable or the Steam default
- Density picks Comfortable or Compact
- Store colors makes the store match Quartz, or leaves the parts Steam keeps renaming as they are

Library tab
- Game page header makes the header art Full or Short
- What's New shelf can be shown or hidden
- Add Shelf button can be shown or hidden
- Play button takes the theme color or your Windows accent color

Window tab
- Navigation pane has a menu button by default. It can also follow the window width, or stay compact or expanded. Only the menu button uses its script
- Wallet balance can be shown or hidden
- Page footer on store and community pages can be shown or hidden

The Play button and status colors can be changed in the theme color settings.

## Startup picture

Steam draws its startup window before any theme loads, so this step is separate and optional. Close Steam, open PowerShell in `Steam/millennium/themes/Quartz` and run this.

```powershell
powershell -ExecutionPolicy Bypass -File tools\splash.ps1
```

It swaps one picture in the Steam folder and keeps the original beside it. Add `-Restore` to undo it. A Steam update can bring the old picture back, and then you can run it again.

## Compatibility

Built for Steam client changelist 11362878. Steam renames its internal class names with most updates. Quartz ships the long lasting names and Millennium translates them, so most updates need no change. When Steam rebuilds a window from scratch, that part can lose its styling until Quartz is updated.

## Development

The CSS files in the main folder are built, so edit `src/` instead. It needs Node 22 and an installed Steam, and no packages.

- `npm run build` checks every class name against the installed Steam and writes the CSS files
- `npm test` runs the tests
- `npm run contrast` checks the text contrast of every color set
- `tools/link.ps1` links this folder into Millennium with a junction
- `sh tools/package.sh` packs `Quartz.zip`. Pushing a tag such as `v0.1.1` does the same on GitHub and publishes the release

## Credits

The colored icons are from Microsoft's Fluent UI System Icons, under the MIT license in `src/icons/LICENSE`.

## License

Free to use. All rights reserved. You may not sell Quartz, bundle it with something you sell, publish copies of it or reuse its code in another project without written permission. See LICENSE.
