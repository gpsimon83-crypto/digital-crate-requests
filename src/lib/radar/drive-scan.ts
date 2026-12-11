/**
 * Read-only drive scan for DJ Drive Radar, in the browser on the DJ's own
 * computer. Reuses Music & Crates' folder walker and ID3 reader (only the
 * first ~256 KB of each file is read). Nothing is renamed, retagged, moved or
 * uploaded: only artist, title, version, BPM and the file's path go to the app.
 */

import { readId3Tags } from "@/lib/browser-id3";
import { resolveArtistTitle } from "@/lib/energy-heuristic";
import { AUDIO_EXT, walkAudioFiles } from "@/lib/browser-serato";
import { peekHandle, saveHandle } from "@/lib/handle-store";
import type { LibraryRow } from "./csv";

const KEY = "radarDriveRoot";
/** This visit's folder, for browsers that can't save the handle between visits. */
let current: FileSystemDirectoryHandle | null = null;

type Picker = (opts: { mode: "read"; id?: string }) => Promise<FileSystemDirectoryHandle>;
export const canPickFolder = () => typeof window !== "undefined" && "showDirectoryPicker" in window;

/** Ask for a folder (read-only) and remember it for rescans and the "drive connected?" check. */
export async function pickDriveFolder(): Promise<FileSystemDirectoryHandle> {
  const pick = (window as unknown as { showDirectoryPicker: Picker }).showDirectoryPicker;
  const handle = await pick({ mode: "read", id: "dj-drive-radar" });
  current = handle;
  await saveHandle(KEY, handle).catch(() => {});
  return handle;
}

export async function savedDriveFolder() {
  return current ?? (await peekHandle(KEY).catch(() => null));
}

/** Is the remembered drive plugged in? Never prompts. */
export async function probeDrive(handle: FileSystemDirectoryHandle | null): Promise<"ok" | "missing" | "no_permission" | "unknown"> {
  if (!handle) return "unknown";
  try {
    const perm = await (handle as unknown as { queryPermission(o: { mode: "read" }): Promise<PermissionState> }).queryPermission({ mode: "read" });
    if (perm !== "granted") return "no_permission";
    for await (const entry of (handle as unknown as { values(): AsyncIterable<unknown> }).values()) {
      void entry;
      break;
    }
    return "ok";
  } catch (e) {
    return (e as { name?: string })?.name === "NotFoundError" ? "missing" : "unknown";
  }
}

/** Ask again for read access to the remembered folder (needs a click). */
export async function regainAccess(handle: FileSystemDirectoryHandle): Promise<boolean> {
  try {
    const h = handle as unknown as { requestPermission(o: { mode: "read" }): Promise<PermissionState> };
    return (await h.requestPermission({ mode: "read" })) === "granted";
  } catch {
    return false;
  }
}

async function rowFor(file: File, path: string): Promise<LibraryRow> {
  const tags = await readId3Tags(file).catch(() => null);
  const { artist, title } = resolveArtistTitle(tags?.artist ?? null, tags?.title ?? null, file.name);
  const bpm = tags?.bpm && tags.bpm >= 40 && tags.bpm <= 250 ? Math.round(tags.bpm * 10) / 10 : null;
  // Version notes usually live in the tag title or the file name ("(Clean Intro)"); the matcher reads both.
  const tagTitle = tags?.title && tags.title !== title ? tags.title : null;
  return { artist: artist || "Unknown artist", title: title || file.name, versionRaw: tagTitle, bpm, filePath: path };
}

async function pool<T, R>(items: T[], n: number, fn: (t: T) => Promise<R>, progress?: (done: number) => void): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  let done = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (i < items.length) {
        const k = i++;
        out[k] = await fn(items[k]);
        if (++done % 100 === 0) progress?.(done);
      }
    })
  );
  progress?.(items.length);
  return out;
}

/** Scan a picked folder (Chrome / Edge). */
export async function scanHandle(handle: FileSystemDirectoryHandle, onProgress?: (msg: string) => void): Promise<LibraryRow[]> {
  onProgress?.("Finding audio files…");
  const files = await walkAudioFiles(handle, (n) => n % 250 === 0 && onProgress?.(`Found ${n.toLocaleString()} audio files…`));
  return pool(files, 16, async (f) => rowFor(await f.handle.getFile(), `/${handle.name}/${f.path.join("/")}`), (d) => onProgress?.(`Reading tags ${d.toLocaleString()} / ${files.length.toLocaleString()}…`));
}

/** Scan files from a folder upload input (any browser). Files are read in place; nothing is uploaded. */
export async function scanFileList(list: FileList | File[], onProgress?: (msg: string) => void): Promise<{ rows: LibraryRow[]; root: string }> {
  const files = [...list].filter((f) => AUDIO_EXT.has(f.name.slice(f.name.lastIndexOf(".")).toLowerCase()));
  const root = ((files[0] as File & { webkitRelativePath?: string })?.webkitRelativePath ?? "").split("/")[0] || "Selected folder";
  const rows = await pool(files, 16, (f) => rowFor(f, `/${(f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name}`), (d) => onProgress?.(`Reading tags ${d.toLocaleString()} / ${files.length.toLocaleString()}…`));
  return { rows, root };
}
