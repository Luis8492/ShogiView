# Contributing

Bug reports and suggestions are welcome in [Issues](https://github.com/Luis8492/ShogiView/issues). For a problem with a record, please include the KIF, SFEN, BOD or CSA text that shows it, and your Obsidian version.

## Pull requests

1. Install the dependencies with `npm install`. Node.js 20.19 or later is required.
2. Make your change. See the Development section of the [README](README.md#development) for the build commands and the preview without Obsidian.
3. Run the checks:

   ```bash
   npm run build
   npm run lint
   npm test
   ```

4. Try the change in Obsidian: copy `main.js`, `manifest.json` and `styles.css` to `.obsidian/plugins/shogi-kif-viewer/` in a test vault, then reload the plugin.

`npm run lint` applies the same rules as the automated review of the Obsidian community directory. Do not commit `main.js`; it is built for each release.
