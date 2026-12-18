import { useEffect, useMemo, useRef, useState } from "react";
import {
  BlockNoteSchema,
  createCodeBlockSpec,
  defaultBlockSpecs,
  defaultStyleSpecs,
  filterSuggestionItems,
  type Block,
  type BlockNoteEditor,
} from "@blocknote/core";
import { codeBlockOptions, syntaxHighlighter } from "@blocknote/code-block";
import { BlockNoteView } from "@blocknote/mantine";
import {
  AddBlockButton,
  BasicTextStyleButton,
  BlockTypeSelect,
  ColorStyleButton,
  CreateLinkButton,
  DragHandleButton,
  DragHandleMenu,
  FileCaptionButton,
  FileReplaceButton,
  FormattingToolbar,
  FormattingToolbarController,
  getDefaultReactSlashMenuItems,
  NestBlockButton,
  RemoveBlockItem,
  SideMenu,
  SideMenuController,
  SuggestionMenuController,
  TextAlignButton,
  UnnestBlockButton,
  useBlockNoteEditor,
  useComponentsContext,
  useCreateBlockNote,
  useExtensionState,
} from "@blocknote/react";
import { SideMenuExtension } from "@blocknote/core/extensions";
import type { DragEvent, ReactNode } from "react";
import "@blocknote/core/fonts/inter.css";
import "@blocknote/mantine/style.css";
import type { UiTheme } from "../lib/theme";
import { detectCodeLanguage } from "../lib/detectCodeLang";
import { mediaUrlsForDisplay } from "../lib/mediaUrl";
import { isImagePath, uploadLocalFile, uploadLocalPath } from "../lib/uploads";
import {
  FILES_PICK_EVENT,
  fileUrl,
  isImageFile as isLibraryImage,
  type FileEntry,
  type FilePickRequest,
} from "../lib/files";
import { callout } from "./callout";
import { Font, SetFontStyleButton } from "./fontStyle";
import { AiTextButton, buildAiSlashItems } from "./aiActions";
import { FindInPage } from "./FindInPage";
import { loadAiSettings } from "../lib/ai";
import {
  CROP_EVENT,
  ImageCropButton,
  ImageCropDialog,
  type CropRequest,
} from "./ImageCrop";
import { pageLink } from "./pageLink";
import { tableOfContents } from "./toc";
import type { Page, PageSummary } from "../lib/api";
import { displayTitle } from "../lib/pages";

const { codeBlock: _ignoredCodeBlock, ...restDefaults } = defaultBlockSpecs;

const schema = BlockNoteSchema.create({
  styleSpecs: {
    ...defaultStyleSpecs,
    font: Font,
  },
  blockSpecs: {
    ...restDefaults,
    codeBlock: createCodeBlockSpec({
      ...codeBlockOptions,
      defaultLanguage: "text",
    }),
    pageLink: pageLink(),
    callout: callout(),
    tableOfContents: tableOfContents(),
  },
});

function CustomFormattingToolbar() {
  return (
    <FormattingToolbar>
      <BlockTypeSelect key="blockTypeSelect" />
      <FileCaptionButton key="fileCaptionButton" />
      <FileReplaceButton key="replaceFileButton" />
      <ImageCropButton key="imageCropButton" />
      <BasicTextStyleButton basicTextStyle="bold" key="boldStyleButton" />
      <BasicTextStyleButton basicTextStyle="italic" key="italicStyleButton" />
      <BasicTextStyleButton
        basicTextStyle="underline"
        key="underlineStyleButton"
      />
      <BasicTextStyleButton basicTextStyle="strike" key="strikeStyleButton" />
      <SetFontStyleButton key="fontStyleButton" />
      <AiTextButton key="aiTextButton" />
      <TextAlignButton textAlignment="left" key="textAlignLeftButton" />
      <TextAlignButton textAlignment="center" key="textAlignCenterButton" />
      <TextAlignButton textAlignment="right" key="textAlignRightButton" />
      <ColorStyleButton key="colorStyleButton" />
      <NestBlockButton key="nestBlockButton" />
      <UnnestBlockButton key="unnestBlockButton" />
      <CreateLinkButton key="createLinkButton" />
    </FormattingToolbar>
  );
}

type Props = {
  pageId: string;
  initialContent: string;
  pages: PageSummary[];
  uiTheme: UiTheme;
  fontStyle: string;
  onChange: (blocks: Block[], editor: BlockNoteEditor) => void;
  onCreatePage?: () => Promise<Page>;
};

function parseBlocks(raw: string): Block[] | undefined {
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      // Paths in SQLite → fresh asset:// URLs for this session.
      return mediaUrlsForDisplay(parsed as Block[]);
    }
  } catch {
    // ignore
  }
  return undefined;
}

function isImageFile(file: File): boolean {
  if (file.type.startsWith("image/")) return true;
  return /\.(png|jpe?g|gif|webp|bmp|svg|heic|heif|avif|tiff?)$/i.test(
    file.name || "",
  );
}

function isBlockDrag(dt: DataTransfer | null): boolean {
  if (!dt) return false;
  return Array.from(dt.types).includes("blocknote/html");
}

function insertPageLink(
  editor: ReturnType<typeof useCreateBlockNote>,
  page: { id: string; title: string; icon: string },
) {
  const current = editor.getTextCursorPosition().block;
  editor.insertBlocks(
    [
      {
        type: "pageLink",
        props: {
          pageId: page.id,
          title: page.title || "Untitled",
          icon: page.icon || "📄",
        },
      },
    ] as unknown as Block[],
    current,
    "after",
  );
}

function MoveBlockItem({
  direction,
  children,
}: {
  direction: "up" | "down";
  children: ReactNode;
}) {
  const Components = useComponentsContext()!;
  const editor = useBlockNoteEditor<any, any, any>();
  const block = useExtensionState(SideMenuExtension, {
    editor,
    selector: (state) => state?.block,
  });
  if (!block) return null;
  return (
    <Components.Generic.Menu.Item
      className="bn-menu-item"
      onClick={() => {
        if (direction === "up") editor.moveBlocksUp(block);
        else editor.moveBlocksDown(block);
      }}
    >
      {children}
    </Components.Generic.Menu.Item>
  );
}

function plainCodeFromBlock(block: Block): string {
  const content = (block as { content?: unknown }).content;
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .map((n) =>
      n && typeof n === "object" && "text" in n
        ? String((n as { text?: string }).text || "")
        : "",
    )
    .join("");
}

export function Editor({
  pageId,
  initialContent,
  pages,
  uiTheme,
  fontStyle,
  onChange,
  onCreatePage,
}: Props) {
  const ready = useRef(false);
  const pagesRef = useRef(pages);
  pagesRef.current = pages;
  const createPageRef = useRef(onCreatePage);
  createPageRef.current = onCreatePage;
  const detectTimer = useRef<number | null>(null);
  const [cropReq, setCropReq] = useState<CropRequest | null>(null);

  const initial = useMemo(
    () => parseBlocks(initialContent),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pageId],
  );

  const editor = useCreateBlockNote({
    schema,
    initialContent: initial,
    uploadFile: uploadLocalFile,
    trailingBlock: true,
    extensions: [syntaxHighlighter],
  });

  useEffect(() => {
    ready.current = false;
    const t = window.setTimeout(() => {
      ready.current = true;
      onChange(editor.document as Block[], editor as unknown as BlockNoteEditor);
    }, 120);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageId, editor]);

  useEffect(() => {
    const onCrop = (e: Event) =>
      setCropReq((e as CustomEvent<CropRequest>).detail);
    window.addEventListener(CROP_EVENT, onCrop);
    return () => window.removeEventListener(CROP_EVENT, onCrop);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.altKey || e.metaKey) || e.shiftKey) return;
      if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
      const target = e.target as HTMLElement | null;
      if (!target?.closest?.(".bn-editor")) return;
      e.preventDefault();
      if (e.key === "ArrowUp") editor.moveBlocksUp();
      else editor.moveBlocksDown();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editor]);

  function autoDetectLanguages(doc: Block[]) {
    for (const block of doc) {
      if (block.type !== "codeBlock") continue;
      const lang = String(
        (block.props as { language?: string } | undefined)?.language || "text",
      );
      if (lang && lang !== "text" && lang !== "plain") continue;
      const code = plainCodeFromBlock(block);
      const detected = detectCodeLanguage(code);
      if (!detected || detected === lang) continue;
      try {
        editor.updateBlock(block, {
          type: "codeBlock",
          props: { language: detected },
        } as never);
      } catch {
        // ignore
      }
    }
  }

  function referenceBlock(near?: { id: string }): { id: string } {
    if (near?.id) return near;
    try {
      return editor.getTextCursorPosition().block;
    } catch {
      return editor.document[editor.document.length - 1];
    }
  }

  async function insertImageUrls(
    items: { url: string; name: string }[],
    near?: { id: string },
  ) {
    if (!items.length) return;
    let cursor = referenceBlock(near);
    for (const item of items) {
      editor.insertBlocks(
        [
          {
            type: "image",
            props: {
              url: item.url,
              name: item.name,
              caption: "",
              showPreview: true,
            },
          },
        ] as never,
        cursor,
        "after",
      );
      const inserted = editor.document.find(
        (b) =>
          b.type === "image" &&
          (b.props as { url?: string })?.url === item.url,
      );
      if (inserted) cursor = inserted;
    }
  }

  async function insertImageFiles(
    files: FileList | File[],
    near?: { id: string },
  ) {
    const images = Array.from(files).filter(isImageFile);
    if (!images.length) return;
    const uploaded: { url: string; name: string }[] = [];
    for (const file of images) {
      try {
        const url = await uploadLocalFile(file);
        uploaded.push({ url, name: file.name || "image" });
      } catch (err) {
        console.error("image upload failed", err);
      }
    }
    await insertImageUrls(uploaded, near);
  }

  async function insertImagePaths(paths: string[], near?: { id: string }) {
    const images = paths.filter(isImagePath);
    if (!images.length) return;
    const uploaded: { url: string; name: string }[] = [];
    for (const path of images) {
      try {
        const url = await uploadLocalPath(path);
        uploaded.push({
          url,
          name: path.split(/[/\\]/).pop() || "image",
        });
      } catch (err) {
        console.error("image path upload failed", err);
      }
    }
    await insertImageUrls(uploaded, near);
  }

  function blockNearPoint(
    clientX: number,
    clientY: number,
  ): { id: string } | undefined {
    const els = document.elementsFromPoint(clientX, clientY);
    for (const el of els) {
      const node = el.closest?.("[data-id]") as HTMLElement | null;
      const id = node?.getAttribute("data-id");
      if (!id) continue;
      try {
        const block = editor.getBlock(id);
        if (block) return block;
      } catch {
        // continue
      }
    }
    return undefined;
  }

  function handleFileDragOver(e: DragEvent) {
    if (isBlockDrag(e.dataTransfer)) return;
    const types = Array.from(e.dataTransfer.types || []);
    if (!types.includes("Files") && !types.includes("public.file-url")) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = "copy";
  }

  function handleFileDrop(e: DragEvent) {
    if (isBlockDrag(e.dataTransfer)) return;
    const files = e.dataTransfer.files;
    const near = blockNearPoint(e.clientX, e.clientY);

    // HTML5 FileList (works when dragDropEnabled=false)
    if (files?.length && Array.from(files).some(isImageFile)) {
      e.preventDefault();
      e.stopPropagation();
      void insertImageFiles(files, near);
      return;
    }

    // Fallback: URI list from some macOS drags
    const uriList = e.dataTransfer.getData("text/uri-list");
    if (uriList) {
      const paths = uriList
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => line && !line.startsWith("#"))
        .map((uri) => {
          try {
            const u = new URL(uri);
            if (u.protocol === "file:") {
              return decodeURIComponent(u.pathname);
            }
          } catch {
            // ignore
          }
          return "";
        })
        .filter(Boolean);
      if (paths.some(isImagePath)) {
        e.preventDefault();
        e.stopPropagation();
        void insertImagePaths(paths, near);
      }
    }
  }

  return (
    <div
      className={`editor-font-wrap font-${fontStyle || "default"}`}
      onDragEnter={handleFileDragOver}
      onDragOver={handleFileDragOver}
      onDrop={handleFileDrop}
      onPaste={(e) => {
        const files = e.clipboardData?.files;
        if (!files?.length) return;
        if (!Array.from(files).some(isImageFile)) return;
        e.preventDefault();
        void insertImageFiles(files);
      }}
    >
      <BlockNoteView
        editor={editor}
        theme={uiTheme}
        slashMenu={false}
        sideMenu={false}
        formattingToolbar={false}
        onChange={() => {
          if (!ready.current) return;
          const doc = editor.document as Block[];
          onChange(doc, editor as unknown as BlockNoteEditor);
          if (detectTimer.current) window.clearTimeout(detectTimer.current);
          detectTimer.current = window.setTimeout(() => {
            autoDetectLanguages(doc);
          }, 450);
        }}
      >
        <FormattingToolbarController
          formattingToolbar={CustomFormattingToolbar}
        />
        <SideMenuController
          sideMenu={(props) => (
            <SideMenu {...props}>
              <AddBlockButton />
              <DragHandleButton
                {...props}
                dragHandleMenu={() => (
                  <DragHandleMenu>
                    <MoveBlockItem direction="up">Move up</MoveBlockItem>
                    <MoveBlockItem direction="down">Move down</MoveBlockItem>
                    <RemoveBlockItem>Delete</RemoveBlockItem>
                  </DragHandleMenu>
                )}
              />
            </SideMenu>
          )}
        />
        <SuggestionMenuController
          triggerCharacter="/"
          getItems={async (query) => {
            const defaults = getDefaultReactSlashMenuItems(editor);
            const callouts = (
              [
                ["idea", "Callout · Idea"],
                ["info", "Callout · Info"],
                ["warning", "Callout · Warning"],
                ["success", "Callout · Success"],
                ["danger", "Callout · Danger"],
              ] as const
            ).map(([tone, title]) => ({
              title,
              subtext: "Highlight block",
              group: "Callout",
              aliases: ["callout", "alert", tone],
              onItemClick: () => {
                const current = editor.getTextCursorPosition().block;
                editor.insertBlocks(
                  [{ type: "callout", props: { tone } }] as unknown as Block[],
                  current,
                  "after",
                );
              },
            }));

            const tocItem = {
              title: "Table of Contents",
              subtext: "Auto list of headings",
              group: "Other",
              aliases: ["toc", "contents", "daftar isi", "table of contents"],
              onItemClick: () => {
                const current = editor.getTextCursorPosition().block;
                editor.insertBlocks(
                  [{ type: "tableOfContents" }] as unknown as Block[],
                  current,
                  "after",
                );
              },
            };

            const newPageItem = {
              title: "Page",
              subtext: "Create a new sub-page",
              group: "Pages",
              aliases: ["page", "newpage", "subpage", "halaman"],
              onItemClick: () => {
                const create = createPageRef.current;
                if (!create) return;
                void create().then((created) => {
                  insertPageLink(editor, created);
                });
              },
            };

            const linkItems = pagesRef.current
              .filter((p) => p.id !== pageId)
              .map((p) => ({
                title: `${p.icon} ${displayTitle(p.title)}`,
                subtext: "Link to existing page",
                group: "Pages",
                aliases: ["page", "link", "halaman", p.title.toLowerCase()],
                onItemClick: () => insertPageLink(editor, p),
              }));

            const libraryItem = {
              title: "File from Files",
              subtext: "Pick from your file library",
              group: "Media",
              aliases: ["file", "files", "image", "gambar", "drive", "upload"],
              onItemClick: () => {
                const request: FilePickRequest = {
                  onPick: (file: FileEntry) => {
                    const isImg = isLibraryImage(file);
                    editor.insertBlocks(
                      [
                        {
                          type: isImg ? "image" : "file",
                          props: {
                            url: fileUrl(file),
                            name: file.name,
                            caption: file.caption,
                            ...(isImg ? { showPreview: true, previewWidth: 560 } : {}),
                          },
                        },
                      ] as never,
                      referenceBlock(),
                      "after",
                    );
                  },
                };
                window.dispatchEvent(
                  new CustomEvent(FILES_PICK_EVENT, { detail: request }),
                );
              },
            };
            const aiItems = loadAiSettings().enabled
              ? buildAiSlashItems(editor as never, () => "Untitled")
              : [];

            return filterSuggestionItems(
              [
                ...defaults,
                ...callouts,
                tocItem,
                newPageItem,
                libraryItem,
                ...aiItems,
                ...linkItems,
              ],
              query,
            );
          }}
        />
      </BlockNoteView>
      <FindInPage
        pageId={pageId}
        onDocChange={(cb) => {
          const off = editor.onChange(() => cb());
          return typeof off === "function" ? off : () => undefined;
        }}
      />
      {cropReq ? (
        <ImageCropDialog
          request={cropReq}
          onClose={() => setCropReq(null)}
          onApply={async (blob, mime) => {
            const ext = mime === "image/jpeg" ? "jpg" : "png";
            const base = cropReq.name.replace(/\.[^.]+$/, "") || "image";
            const url = await uploadLocalFile(
              new File([blob], `${base}-crop.${ext}`, { type: mime }),
            );
            editor.updateBlock(cropReq.blockId, {
              type: "image",
              props: { url },
            } as never);
            setCropReq(null);
          }}
        />
      ) : null}
    </div>
  );
}
