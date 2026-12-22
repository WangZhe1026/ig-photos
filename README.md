# IG Photos

A desktop extension for Microsoft Edge and Google Chrome that saves Instagram photos into a separate folder for each profile. It runs locally and has no build step.

## Install

1. Download the source ZIP from **Code → Download ZIP** and extract it to a permanent location.
2. Open `edge://extensions/` or `chrome://extensions/` and enable **Developer mode**.
3. Select **Load unpacked** and choose the directory containing `manifest.json`. Pin **IG Photos** to your toolbar.

**Updating from 1.2** — Close old scan tabs. Copy the new files over the existing extension directory, reload the extension and refresh your Instagram profile tab. Review any new site permissions for image delivery. Earlier files in the Downloads root are left untouched.

## Save a profile

1. Sign in on Instagram, open the profile's Posts grid and wait for the thumbnails to load.
2. Click **IG Photos**, then **Choose folder and start**. Select a parent folder such as `Pictures/IG Photos`. The extension creates the account subfolder itself. If the browser blocks the Downloads root, create a subfolder there and select that instead.
3. Leave the profile, progress tab and temporary post tab open. You can use other tabs. If the browser suspends background work, bring the profile or post tab to the front.

For example, two profiles saved under the same parent produce these paths.

| Content | Path relative to the selected parent |
| --- | --- |
| First profile | `@example/2026-02-12_ABC123_01.jpg` |
| Third carousel item | `@example/2026-02-12_ABC123_03.jpg` |
| Optional grid preview | `@example/previews/undated_DEF456_01.jpg` |
| Another profile | `@another.profile/2026-02-10_GHI789_01.jpg` |

The extension remembers the parent folder on this device. If your browser requires access again, click **Allow folder access**. To switch locations, stop the scan and select **Change folder**. Direct saves do not appear in the browser's downloads list.

## How saving works

- **Choose folder and start** creates an actual directory through the File System Access API. The extension checks existing files in that account folder by post code and carousel position and verifies the size after writing. It does not move or delete misplaced files from earlier versions. A rescan can download new copies to the correct location.
- **Use browser downloads** is an optional compatibility mode. It requests `IG Photos/@username/` under the browser's download location and checks the final path. If another extension or browser setting flattens the path, the scan stops after the first misplaced file. Choose a folder directly to continue. This mode uses browser download history for duplicate detection.
- Photos use the highest resolution found among the available candidates. The date is UTC, or `undated` if unavailable. Videos keep their carousel positions but are skipped, so numbering can have gaps.

## Coverage and troubleshooting

The extension reads the profile grid, scrolls and reuses one muted tab to inspect incomplete posts. It can step through photo carousels. It does not download Stories, Highlights, profile pictures or a separate tagged feed. Grid previews are optional and may show crops or video covers.

**Continue** resumes where the grid stopped. **Retry incomplete posts** retries only unresolved items from the current session. **Scan again** starts at the top. An empty pending list cannot guarantee that Instagram showed every historical post. Layout changes, login checks, access restrictions and rate limits can interrupt a scan. Respect verification and rate-limit prompts.

## Privacy and permissions

The extension uses your existing Instagram session to view posts. It does not ask for passwords, export cookies, or send photos to an external service. Direct image requests to supported Instagram and Meta image hosts omit credentials. The directory handle is stored locally in IndexedDB. Browser download mode stores local post keys and download IDs.

| Permission | Use |
| --- | --- |
| `activeTab`, `scripting` | Read the profile you select and interact with its post carousel |
| Instagram host access | Read the temporary post tab and retrieve images |
| `cdninstagram.com`, `fbcdn.net` | Fetch image data for direct saves |
| `downloads`, `storage` | Verify compatibility-mode downloads and identify previously saved files |

Use only with content you have permission to save and in accordance with platform rules. This independent project is not affiliated with Instagram or Meta.

## Development

Run `npm test` with Node.js 22.7 or newer. No dependency installation is needed. Tests exercise real temporary-directory writes using a file handle adapter, plus simulated browser tabs, profile data, download history, carousel navigation and error handling. They do not sign in or contact Instagram.
