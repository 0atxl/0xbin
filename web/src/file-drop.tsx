import { useRef, useState, type DragEvent } from "react";
import { isFileDrag } from "./file-import";

export function useFileDrop({
  enabled,
  onDropFiles,
}: {
  enabled: boolean;
  onDropFiles: (files: FileList) => void;
}) {
  const dragDepth = useRef(0);
  const [draggingFile, setDraggingFile] = useState(false);

  const dragHandlers = {
    onDragEnter(event: DragEvent<HTMLElement>) {
      if (!isFileDrag(event.dataTransfer)) return;
      event.preventDefault();
      dragDepth.current += 1;
      if (enabled) setDraggingFile(true);
    },
    onDragOver(event: DragEvent<HTMLElement>) {
      if (!isFileDrag(event.dataTransfer)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "copy";
    },
    onDragLeave(event: DragEvent<HTMLElement>) {
      if (!isFileDrag(event.dataTransfer)) return;
      dragDepth.current = Math.max(0, dragDepth.current - 1);
      if (dragDepth.current === 0) setDraggingFile(false);
    },
    onDrop(event: DragEvent<HTMLElement>) {
      if (!isFileDrag(event.dataTransfer)) return;
      event.preventDefault();
      dragDepth.current = 0;
      setDraggingFile(false);
      onDropFiles(event.dataTransfer.files);
    },
  };

  return { draggingFile, dragHandlers };
}

export function FileOpenIcon() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true">
      <path d="M2.5 6.5a1.5 1.5 0 0 1 1.5-1.5h3.6l1.7 1.8H16a1.5 1.5 0 0 1 1.5 1.5v6.2A1.5 1.5 0 0 1 16 16H4a1.5 1.5 0 0 1-1.5-1.5V6.5Z" />
    </svg>
  );
}

export function FileImportIcon() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true">
      <path d="M5 3h6.5L15 6.5V16a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z" />
      <path d="M11 3v4h4M9.5 9.5v5M7 12h5" />
    </svg>
  );
}
