# Hegu website

Open `index.html` directly on a Mac to preview the site. All type and artwork are local.

Scroll to peel through the five notes or put them back. The right-hand links and left/right arrow keys select a section. The beta and overview buttons form a single column below the notes. Support and Privacy Policy sit at the bottom of the homepage. Reduced Motion switches notes without the peel. With JavaScript disabled, all five remain readable in order and the overview link opens YouTube directly.

To preview embedded playback, serve the directory over HTTP (for example, `python3 -m http.server --bind 127.0.0.1`) and open the localhost URL. The player loads when the overview opens and is removed when it closes.

The paper colors, raised lower edge and ink follow Hegu’s native stationery. The notes request Noteworthy Light, then Bradley Hand. Browsers without those fonts use the bundled [Caveat](assets/Caveat-OFL.txt). The first sheet explains the Japanese verb [剥ぐ (へぐ, hegu)](https://kotobank.jp/word/%E5%89%9D%E3%81%90-600055). The second lets visitors choose a paper color.

## iPhone Duo credit

The folded-screen layout uses the viewport technique from [DuoWide](https://github.com/hyungchulc/duowide) by [@hyungchulc](https://github.com/hyungchulc). Hegu gives the coastline the full outer screen while keeping notes and controls clear of Safari’s right and bottom bars. The site includes [DuoWide’s MIT license and copyright notice](assets/DuoWide-MIT.txt).
