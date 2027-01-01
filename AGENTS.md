# Dev note
- test build `npm run build` and run `npm run lint` before making PR.
- run `npm test` after changing `src/shogi/`, `src/search/`, `src/comments/` or `src/links/`.
- 画面や Obsidian の API に関わる変更は、報告の前に本物の Obsidian で動作を確認する。手順は「本物の Obsidian での動作確認」を参照。

# Obsidian community plugin

## Project overview

- Target: Obsidian Community Plugin (TypeScript → bundled JavaScript).
- Entry point: `main.ts` compiled to `main.js` and loaded by Obsidian.
- Required release artifacts: `main.js`, `manifest.json`, and optional `styles.css`.

## Environment & tooling

- Node.js: use current LTS (20.19 or later; `eslint-plugin-obsidianmd` requires it).
- **Package manager: npm** (required for this sample - `package.json` defines npm scripts and dependencies).
- **Bundler: esbuild** (required for this sample - `esbuild.config.mjs` and build scripts depend on it). Alternative bundlers like Rollup or webpack are acceptable for other projects if they bundle all external dependencies into `main.js`.
- Types: `obsidian` type definitions.

**Note**: This sample project has specific technical dependencies on npm and esbuild. If you're creating a plugin from scratch, you can choose different tools, but you'll need to replace the build configuration accordingly.

### Install

```bash
npm install
```

### Dev (watch)

```bash
npm run dev
```

### Production build

```bash
npm run build
```

## Linting

- `npm run lint` で、公式ディレクトリの自動審査とほぼ同じルール(`eslint-plugin-obsidianmd`)を確認できる。
- 審査の対象から外れるのは、`scripts/`、`tests/` など決まった名前のものだけ。Obsidian の中で動かない開発用のコード(`scripts/preview/` など)はその下に置く。
- 審査は `styles.css` も見る。`!important`、同じプロパティの重複、`column-gap`(`gap` を使う)は指摘される。
- 審査のルールは、手元の版より古いことがある。1.2.2 の審査の警告は、手元の 0.6.0 では出ず、`eslint-plugin-obsidianmd` の 0.4.2 で再現した。審査の画面にだけ出る警告は、別のフォルダーに古い版を入れて調べる。
- `minAppVersion` より新しい API は `requireApiVersion()` で分けて使う。設定画面は `getSettingDefinitions()`(1.13 以降)に書き、それより古い Obsidian では `display()` が同じ内容を表示する。

## File & folder conventions

- **Organize code into multiple files**: Split functionality across separate modules rather than putting everything in `main.ts`.
- Source lives in `src/`. Keep `main.ts` small and focused on plugin lifecycle (loading, unloading, registering commands).
- **Example file structure**:
  ```
  src/
    main.ts           # Plugin entry point, lifecycle management
    settings.ts       # Settings interface and defaults
    commands/         # Command implementations
      command1.ts
      command2.ts
    ui/              # UI components, modals, views
      modal.ts
      view.ts
    utils/           # Utility functions, helpers
      helpers.ts
      constants.ts
    types.ts         # TypeScript interfaces and types
  ```
- **Do not commit build artifacts**: Never commit `node_modules/`, `main.js`, or other generated files to version control.
- Keep the plugin small. Avoid large dependencies. Prefer browser-compatible packages.
- Generated output should be placed at the plugin root or `dist/` depending on your build setup. Release artifacts must end up at the top level of the plugin folder in the vault (`main.js`, `manifest.json`, `styles.css`).

## Manifest rules (`manifest.json`)

- Must include (non-exhaustive):  
  - `id` (plugin ID; for local dev it should match the folder name)  
  - `name`  
  - `version` (Semantic Versioning `x.y.z`)  
  - `minAppVersion`  
  - `description`  
  - `isDesktopOnly` (boolean)  
  - Optional: `author`, `authorUrl`, `fundingUrl` (string or map)
- Never change `id` after release. Treat it as stable API.
- Keep `minAppVersion` accurate when using newer APIs.
- Canonical requirements are coded here: https://github.com/obsidianmd/obsidian-releases/blob/master/.github/workflows/validate-plugin-entry.yml

## Testing

- Manual install for testing: copy `main.js`, `manifest.json`, `styles.css` (if any) to:
  ```
  <Vault>/.obsidian/plugins/<plugin-id>/
  ```
- Reload Obsidian and enable the plugin in **Settings → Community plugins**.

## Commands & settings

- Any user-facing commands should be added via `this.addCommand(...)`.
- If the plugin has configuration, provide a settings tab and sensible defaults.
- Persist settings using `this.loadData()` / `this.saveData()`.
- Use stable command IDs; avoid renaming once released.

## Versioning & releases

- Bump `version` in `manifest.json` (SemVer) and update `versions.json` to map plugin version → minimum app version.
- Release from a working branch, and merge it into the default branch only after the release has its files. Obsidian reads the version from `manifest.json` on the default branch and downloads the release with that number, so installing and updating fail while it is not there.
- The tag must exactly match `manifest.json`'s `version`. Do not use a leading `v`. `.github/workflows/release.yml` runs on the new tag: it builds the plugin, attests `main.js`, `manifest.json` and `styles.css`, and puts them in the release. There are two ways to create the tag:
  - Publish a release without files on GitHub, with the working branch as its target. GitHub creates the tag, and the workflow then adds the files. Cloud sessions can neither push tags nor create releases, so they give the user a link with the fields filled in: `https://github.com/Luis8492/ShogiView/releases/new?tag=…&target=…&title=…&body=…`.
  - Push the tag. The workflow creates the draft with the files, and you publish it.
- Keep the version in the release name, for example `1.2.1: Cleaner view for single positions`.
- Do not attach files built elsewhere: the attestation covers only the files that the workflow built.
- After the initial release, follow the process to add/update your plugin in the community catalog as required.

## Security, privacy, and compliance

Follow Obsidian's **Developer Policies** and **Plugin Guidelines**. In particular:

- Default to local/offline operation. Only make network requests when essential to the feature.
- No hidden telemetry. If you collect optional analytics or call third-party services, require explicit opt-in and document clearly in `README.md` and in settings.
- Never execute remote code, fetch and eval scripts, or auto-update plugin code outside of normal releases.
- Minimize scope: read/write only what's necessary inside the vault. Do not access files outside the vault.
- Clearly disclose any external services used, data sent, and risks.
- Respect user privacy. Do not collect vault contents, filenames, or personal information unless absolutely necessary and explicitly consented.
- Avoid deceptive patterns, ads, or spammy notifications.
- Register and clean up all DOM, app, and interval listeners using the provided `register*` helpers so the plugin unloads safely.

## UX & copy guidelines (for UI text, commands, settings)

- Prefer sentence case for headings, buttons, and titles.
- Use clear, action-oriented imperatives in step-by-step copy.
- Use **bold** to indicate literal UI labels. Prefer "select" for interactions.
- Use arrow notation for navigation: **Settings → Community plugins**.
- Keep in-app strings short, consistent, and free of jargon.

## Performance

- Keep startup light. Defer heavy work until needed.
- Avoid long-running tasks during `onload`; use lazy initialization.
- Batch disk access and avoid excessive vault scans.
- Debounce/throttle expensive operations in response to file system events.

## Coding conventions

- TypeScript with `"strict": true` preferred.
- **Keep `main.ts` minimal**: Focus only on plugin lifecycle (onload, onunload, addCommand calls). Delegate all feature logic to separate modules.
- **Split large files**: If any file exceeds ~200-300 lines, consider breaking it into smaller, focused modules.
- **Use clear module boundaries**: Each file should have a single, well-defined responsibility.
- Bundle everything into `main.js` (no unbundled runtime deps).
- Avoid Node/Electron APIs if you want mobile compatibility; set `isDesktopOnly` accordingly.
- Prefer `async/await` over promise chains; handle errors gracefully.

## Mobile

- Where feasible, test on iOS and Android.
- Don't assume desktop-only behavior unless `isDesktopOnly` is `true`.
- Avoid large in-memory structures; be mindful of memory and storage constraints.

## Agent do/don't

**Do**
- Add commands with stable IDs (don't rename once released).
- Provide defaults and validation in settings.
- Write idempotent code paths so reload/unload doesn't leak listeners or intervals.
- Use `this.register*` helpers for everything that needs cleanup.

**Don't**
- Introduce network calls without an obvious user-facing reason and documentation.
- Ship features that require cloud services without clear disclosure and explicit opt-in.
- Store or transmit vault contents unless essential and consented.

## Common tasks

### Organize code across multiple files

**main.ts** (minimal, lifecycle only):
```ts
import { Plugin } from "obsidian";
import { MySettings, DEFAULT_SETTINGS } from "./settings";
import { registerCommands } from "./commands";

export default class MyPlugin extends Plugin {
  settings: MySettings;

  async onload() {
    this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
    registerCommands(this);
  }
}
```

**settings.ts**:
```ts
export interface MySettings {
  enabled: boolean;
  apiKey: string;
}

export const DEFAULT_SETTINGS: MySettings = {
  enabled: true,
  apiKey: "",
};
```

**commands/index.ts**:
```ts
import { Plugin } from "obsidian";
import { doSomething } from "./my-command";

export function registerCommands(plugin: Plugin) {
  plugin.addCommand({
    id: "do-something",
    name: "Do something",
    callback: () => doSomething(plugin),
  });
}
```

### Add a command

```ts
this.addCommand({
  id: "your-command-id",
  name: "Do the thing",
  callback: () => this.doTheThing(),
});
```

### Persist settings

```ts
interface MySettings { enabled: boolean }
const DEFAULT_SETTINGS: MySettings = { enabled: true };

async onload() {
  this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
  await this.saveData(this.settings);
}
```

### Register listeners safely

```ts
this.registerEvent(this.app.workspace.on("file-open", f => { /* ... */ }));
this.registerDomEvent(window, "resize", () => { /* ... */ });
this.registerInterval(window.setInterval(() => { /* ... */ }, 1000));
```

## Troubleshooting

- Plugin doesn't load after build: ensure `main.js` and `manifest.json` are at the top level of the plugin folder under `<Vault>/.obsidian/plugins/<plugin-id>/`. 
- Build issues: if `main.js` is missing, run `npm run build` or `npm run dev` to compile your TypeScript source code.
- Commands not appearing: verify `addCommand` runs after `onload` and IDs are unique.
- Settings not persisting: ensure `loadData`/`saveData` are awaited and you re-render the UI after changes.
- Mobile-only issues: confirm you're not using desktop-only APIs; check `isDesktopOnly` and adjust.

## Codex UI checks

- Codex 環境ではブラウザツールを使ってスクリーンショットを取得する。
- スクリーンショットのファイル（png など）はリポジトリに含めない。

## 本物の Obsidian での動作確認

クラウドのコンテナ(Linux、画面なし)でも、公式リリースの Obsidian を仮想ディスプレイで起動し、Playwright から操作できる。ホットキーの横取り、ライブプレビューの挙動、ビューアの作り直しなどは、`scripts/preview/` やモックでは再現できない。

1. Obsidian と、プラグインを入れたテスト用 Vault を用意する。`OBS` はリポジトリの外の作業用ディレクトリにする。

   ```bash
   export OBS=/tmp/obsidian-test
   npm run build
   PLUGIN=$OBS/vault/.obsidian/plugins/shogi-kif-viewer
   mkdir -p $OBS/app $OBS/home/.config/obsidian $PLUGIN
   V=$(curl -sSfL https://raw.githubusercontent.com/obsidianmd/obsidian-releases/HEAD/desktop-releases.json | node -p 'JSON.parse(require("fs").readFileSync(0)).latestVersion')
   curl -sSfL https://github.com/obsidianmd/obsidian-releases/releases/download/v$V/obsidian-$V.tar.gz | tar xz -C $OBS/app --strip-components=1
   cp main.js manifest.json styles.css $PLUGIN/
   echo '["shogi-kif-viewer"]' > $OBS/vault/.obsidian/community-plugins.json
   echo '{"vaults":{"0123456789abcdef":{"path":"'$OBS'/vault","ts":1,"open":true}}}' > $OBS/home/.config/obsidian/obsidian.json
   printf '# Test\n\n```kif\n1 ７六歩(77)\n2 ３四歩(33)\n```\n' > $OBS/vault/test.md
   ```

2. 起動する。終わるまで動き続けるので、バックグラウンドで実行する。

   ```bash
   HOME=$OBS/home XDG_CONFIG_HOME=$OBS/home/.config xvfb-run -a -s "-screen 0 1500x1100x24" $OBS/app/obsidian --no-sandbox --disable-gpu --remote-debugging-port=9333 > $OBS/log.txt 2>&1
   ```

3. Playwright でつなぐ。初回は Vault を信頼するか尋ねるダイアログが出て操作をふさぐので、最後のボタン(信頼してプラグインを有効化)を押す。

   ```bash
   cat > $OBS/check.js <<'EOF_CHECK'
   const { chromium } = require('playwright');
   (async () => {
     const browser = await chromium.connectOverCDP('http://127.0.0.1:9333');
     const page = browser.contexts()[0].pages().find((p) => p.url().includes('index.html'));
     page.setDefaultTimeout(5000);
     await page.waitForFunction(() => window.app?.workspace?.layoutReady);
     const trust = page.locator('.mod-trust-folder button').last();
     if (await trust.waitFor({ timeout: 3000 }).then(() => true, () => false)) {
       await trust.click();
       // 続けて設定画面が別ウィンドウで開く。残すとそちらがアクティブ扱いになり、通知(Notice)もそちらに出る。
       await page.waitForFunction(() => activeDocument !== document, null, { timeout: 3000 }).catch(() => {});
       await page.evaluate(() => app.setting.close());
     }
     await page.waitForFunction(() => app.plugins.plugins['shogi-kif-viewer']);
     // mode: 'preview' は閲覧モード、'source' はライブプレビュー
     await page.evaluate(() => app.workspace.getLeaf(false).openFile(app.vault.getFileByPath('test.md'), { state: { mode: 'preview', source: false } }));
     const viewer = page.locator('.workspace-leaf.mod-active .markdown-reading-view .shogi-kif').first();
     await viewer.getByText('Forward').click();
     console.log(await viewer.locator('.tree-node.is-current').textContent());
     await page.screenshot({ path: `${__dirname}/check.png` });
     await browser.close(); // 接続を切るだけで、Obsidian は終了しない
   })().catch((error) => { console.error(error); process.exit(1); });
   EOF_CHECK
   node $OBS/check.js
   ```

補足:
- ビルドし直したら `main.js` と `styles.css` をコピーし、`page.evaluate` で `app.plugins.disablePlugin('shogi-kif-viewer')`、`app.plugins.enablePlugin('shogi-kif-viewer')` の順に呼ぶと、再起動せずに反映される。
- 閲覧モードと編集モードの DOM は同時に存在し、片方は隠れている。要素は `.markdown-reading-view` か `.markdown-source-view`(ライブプレビュー)の中から探す。
- 閲覧モードとライブプレビューの両方で確認する。コールアウト内、埋め込み(`![[note]]`)、別ウィンドウ(`app.workspace.moveLeafToPopout`)も挙動が違う。
- ファイルの中身は `app.vault.adapter.read(path)` で確かめる。ライブプレビューでの変更は、保存まで約2秒かかる。
- 日本語入力は CDP の `Input.imeSetComposition` と `Input.insertText` で再現できる。
- `app.emulateMobile(true)` でモバイル表示になる(画面が再読み込みされる)。実際のスマホでの確認の代わりにはならない。
- 失敗を待ち続けないよう、Playwright の待ち時間は短くする。終わったら、起動した Obsidian を止める。

## References

- Obsidian sample plugin: https://github.com/obsidianmd/obsidian-sample-plugin
- API documentation: https://docs.obsidian.md
  - Source of the same pages, for environments that cannot reach the site: https://github.com/obsidianmd/obsidian-developer-docs (clone it and search under `en/`)
  - Latest type definitions: https://github.com/obsidianmd/obsidian-api/blob/master/obsidian.d.ts
- Developer policies: https://docs.obsidian.md/Developer+policies
- Plugin guidelines: https://docs.obsidian.md/Plugins/Releasing/Plugin+guidelines
- Style guide: https://help.obsidian.md/style-guide
