import {
  ipcAddInlineImage,
  ipcAddWebImage,
  ipcAddWebLink,
  ipcUpsertCard,
} from "./ipc";
import type { DrawerCard } from "@/types/card";

export type AdaptedItem =
  | {
      kind: "inline_image";
      dataUrl: string;
      title?: string;
    }
  | {
      kind: "web_image";
      imageUrl: string;
      pageUrl?: string;
      title?: string;
    }
  | {
      kind: "web_link";
      url: string;
      title?: string;
    }
  | {
      kind: "text";
      text: string;
    };

const IMAGE_URL_EXT_RE = /\.(png|jpe?g|webp|gif|bmp|avif|svg|ico)(\?.*)?(#.*)?$/i;
const SINGLE_HTTP_URL_RE = /^https?:\/\/[^\s<>"]+$/i;

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("读取图片失败"));
    };
    reader.onerror = () => reject(new Error("读取图片失败"));
    reader.readAsDataURL(file);
  });
}

function parseHtmlSnippet(html: string): {
  imgSrc?: string;
  imgAlt?: string;
  linkHref?: string;
  linkText?: string;
} {
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, "text/html");
    const img = doc.querySelector("img[src]");
    const anchor = doc.querySelector("a[href]");
    const imgSrc = img?.getAttribute("src")?.trim() || undefined;
    const imgAlt = img?.getAttribute("alt")?.trim() || undefined;
    const linkHref = anchor?.getAttribute("href")?.trim() || undefined;
    const linkText = anchor?.textContent?.trim() || undefined;
    return { imgSrc, imgAlt, linkHref, linkText };
  } catch {
    return {};
  }
}

function isHttpOrDataImage(url: string | undefined): url is string {
  if (!url) return false;
  return (
    url.startsWith("https://") ||
    url.startsWith("http://") ||
    url.startsWith("data:image/")
  );
}

function isHttpUrl(url: string | undefined): url is string {
  if (!url) return false;
  return url.startsWith("https://") || url.startsWith("http://");
}

export interface DataTransferSnapshot {
  files: File[];
  html: string;
  uriList: string;
  plain: string;
}

/**
 * Synchronously captures all relevant fields from a `DataTransfer` before any `await`,
 * because browsers clear `ClipboardEvent.clipboardData` as soon as the event turn yields.
 */
export function snapshotDataTransfer(
  dt: DataTransfer | null,
): DataTransferSnapshot | null {
  if (!dt) return null;
  const files: File[] = [];
  if (dt.files && dt.files.length > 0) {
    files.push(...Array.from(dt.files));
  } else if (dt.items && dt.items.length > 0) {
    for (const item of Array.from(dt.items)) {
      if (item.kind === "file") {
        const f = item.getAsFile();
        if (f) files.push(f);
      }
    }
  }
  return {
    files,
    html: dt.getData("text/html") || "",
    uriList: dt.getData("text/uri-list") || "",
    plain: (dt.getData("text/plain") || "").trim(),
  };
}

/**
 * Universal Item Sniffer for HTML5 Drag-and-Drop and Clipboard Paste events:
 * Priority:
 *  1. Direct image blob/file (WeChat / browser "Copy Image", image drag)
 *  2. HTML <img> element (dragged web thumbnail / image)
 *  3. Direct image URL (.png/.jpg/.webp/.gif/.svg)
 *  4. Web URL / HTML <a href>
 *  5. Plain text snippet -> Note
 */
export async function sniffDataTransferSnapshot(
  snap: DataTransferSnapshot | null,
): Promise<AdaptedItem | null> {
  if (!snap) return null;

  // 1. Direct image file/blob
  for (const file of snap.files) {
    if (file.type.startsWith("image/")) {
      const dataUrl = await readFileAsDataUrl(file);
      const title =
        file.name && file.name !== "image.png" ? file.name : undefined;
      return { kind: "inline_image", dataUrl, title };
    }
  }

  const { html, uriList, plain } = snap;

  const firstUri = uriList
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.length > 0 && !line.startsWith("#"));

  // 2. HTML <img> element (dragged thumbnail/picture from any browser page)
  if (html) {
    const parsed = parseHtmlSnippet(html);
    if (isHttpOrDataImage(parsed.imgSrc)) {
      const pageUrl = isHttpUrl(parsed.linkHref)
        ? parsed.linkHref
        : isHttpUrl(firstUri) && firstUri !== parsed.imgSrc
          ? firstUri
          : undefined;
      return {
        kind: "web_image",
        imageUrl: parsed.imgSrc,
        pageUrl,
        title: parsed.imgAlt || parsed.linkText,
      };
    }
    if (isHttpUrl(parsed.linkHref)) {
      if (IMAGE_URL_EXT_RE.test(parsed.linkHref)) {
        return {
          kind: "web_image",
          imageUrl: parsed.linkHref,
          title: parsed.linkText,
        };
      }
      return {
        kind: "web_link",
        url: parsed.linkHref,
        title: parsed.linkText,
      };
    }
  }

  // 3. Direct URI list or plain single URL
  const candidateUrl = isHttpUrl(firstUri)
    ? firstUri
    : SINGLE_HTTP_URL_RE.test(plain)
      ? plain
      : undefined;

  if (candidateUrl) {
    if (IMAGE_URL_EXT_RE.test(candidateUrl)) {
      return { kind: "web_image", imageUrl: candidateUrl };
    }
    return {
      kind: "web_link",
      url: candidateUrl,
      title: plain && plain !== candidateUrl ? plain.slice(0, 64) : undefined,
    };
  }

  // 4. Plain text snippet
  if (plain.length > 0) {
    return { kind: "text", text: plain };
  }

  return null;
}

export async function sniffDataTransfer(
  dt: DataTransfer | null,
): Promise<AdaptedItem | null> {
  return sniffDataTransferSnapshot(snapshotDataTransfer(dt));
}

/**
 * Executes the appropriate backend adapter for a sniffed item and returns a short status message.
 */
export async function ingestAdaptedItem(
  item: AdaptedItem,
  addTextNote?: (title: string, content: string) => void | Promise<void>,
): Promise<string> {
  switch (item.kind) {
    case "inline_image": {
      await ipcAddInlineImage(item.dataUrl, item.title);
      return "已收纳图片到抽屉";
    }
    case "web_image": {
      await ipcAddWebImage(item.imageUrl, item.pageUrl, item.title);
      return "已加入图片卡片，后台下载中…";
    }
    case "web_link": {
      await ipcAddWebLink(item.url, item.title);
      return "已收纳网页链接到抽屉";
    }
    case "text": {
      const firstLine =
        item.text
          .split(/\r?\n/)
          .map((s) => s.trim())
          .find(Boolean) ?? "文字摘录";
      const title =
        firstLine.length > 18 ? `${firstLine.slice(0, 18)}…` : firstLine;
      if (addTextNote) {
        await addTextNote(title, item.text);
      } else {
        const now = Date.now();
        const card: DrawerCard = {
          id: crypto.randomUUID(),
          title,
          kind: "pin",
          location: "drawer",
          workspace_id: null,
          sort_order: 1,
          pile_x: 36,
          pile_y: 36,
          z_index: 99,
          rotation: 0,
          scale: 1,
          created_at: now,
          updated_at: now,
          is_starred: false,
          expires_at: null,
          payload: {
            type: "pin_note",
            content: item.text,
            language: null,
            desktop_rect: null,
            opacity: 1,
          },
        };
        await ipcUpsertCard(card);
      }
      return "已收纳文字为便签";
    }
  }
}
