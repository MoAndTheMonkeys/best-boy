import { useRef } from "react";
import { createPortal } from "react-dom";
import { type Host, useHost } from "../core/host";
import { useLayer } from "../core/layers";
import { onWindows } from "../core/ui";

const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif", "image/heic"];

export const isImage = (path: string) => /\.(png|jpe?g|webp|gif|heic)$/i.test(path);

export async function saveImages(files: File[], save: NonNullable<Host["images"]>["save"]): Promise<string[]> {
  const out: string[] = [];
  for (const f of files.filter((x) => IMAGE_TYPES.includes(x.type))) {
    const bytes = Array.from(new Uint8Array(await f.arrayBuffer()));
    const ext = f.type.split("/")[1].replace("jpeg", "jpg");
    out.push(await save(bytes, ext));
  }
  return out;
}

export function Thumbs({ paths, onOpen }: { paths: string[]; onOpen: (p: string) => void }) {
  const { images } = useHost();
  if (!images || !paths.length) return null;
  if (onWindows) return <p>Image previews unavailable on Windows · {paths.length} attached</p>;
  return (
    <div className={`thumbs n${Math.min(paths.length, 4)}`}>
      {paths.slice(0, 4).map((p, i) => (
        <button key={p} className="thumb" onClick={() => onOpen(p)} aria-label={`Open image ${i + 1}`}>
          <img src={images.src(p)} alt="" loading="lazy" />
          {i === 3 && paths.length > 4 && <span className="more">+{paths.length - 4}</span>}
        </button>
      ))}
    </div>
  );
}

export function Lightbox({ path, onClose }: { path: string | null; onClose: () => void }) {
  return path ? <Shown path={path} onClose={onClose} /> : null;
}

function Shown({ path, onClose }: { path: string; onClose: () => void }) {
  const { images } = useHost();
  const box = useRef<HTMLDivElement>(null);
  useLayer(box, onClose);
  return createPortal(
    <div ref={box} className="lightbox" role="dialog" aria-label="Image" data-companion onClick={onClose}>
      <img src={images?.src(path)} alt="" />
      <div className="lightbox-path">{path}</div>
    </div>,
    document.body,
  );
}
