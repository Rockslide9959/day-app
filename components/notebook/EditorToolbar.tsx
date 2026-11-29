"use client";

import type { ReactNode } from "react";
import { useEditorState, type Editor } from "@tiptap/react";
import { isAllowedLinkHref, normalizeLinkHref } from "@/lib/richText";

type ToolbarButton = {
  key: string;
  icon: ReactNode;
  ariaLabel: string;
  shortcut?: string;
  isActive?: boolean;
  disabled?: boolean;
  onRun: () => void;
};

type BlockStyle = "paragraph" | "h1" | "h2";

// ---------------------------------------------------------------------------
// Icons — small inline SVGs (no icon library in the project). All use
// currentColor so they pick up the button's light/dark/crimson text colour.
// ---------------------------------------------------------------------------

function Svg({ children }: { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 20 20"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {children}
    </svg>
  );
}

const icons = {
  undo: (
    <Svg>
      <path d="M7.5 5 4 8.5 7.5 12" />
      <path d="M4 8.5h8a4 4 0 0 1 0 8h-2" />
    </Svg>
  ),
  redo: (
    <Svg>
      <path d="M12.5 5 16 8.5 12.5 12" />
      <path d="M16 8.5H8a4 4 0 0 0 0 8h2" />
    </Svg>
  ),
  bulletList: (
    <Svg>
      <circle cx="4.5" cy="5.5" r="1" fill="currentColor" stroke="none" />
      <circle cx="4.5" cy="10" r="1" fill="currentColor" stroke="none" />
      <circle cx="4.5" cy="14.5" r="1" fill="currentColor" stroke="none" />
      <path d="M8 5.5h8.5M8 10h8.5M8 14.5h8.5" />
    </Svg>
  ),
  orderedList: (
    <Svg>
      <path d="M8 5.5h8.5M8 10h8.5M8 14.5h8.5" />
      <path d="M3.5 4.2 4.6 3.6v3.6" strokeWidth="1.3" />
      <path d="M3.4 9.1c.3-.5 1.9-.6 1.9.4 0 .8-1.9 1.4-1.9 2.3h2" strokeWidth="1.3" />
      <path d="M3.4 13.4h1.8l-1 1.2c.8 0 1.2.4 1.2.9 0 .9-1.5 1-2 .5" strokeWidth="1.3" />
    </Svg>
  ),
  quote: (
    <Svg>
      <path d="M4 4v12" strokeWidth="2.2" />
      <path d="M8 6h8.5M8 10h8.5M8 14h5.5" />
    </Svg>
  ),
  alignLeft: (
    <Svg>
      <path d="M3.5 5h13M3.5 8.333h8.5M3.5 11.667h13M3.5 15h8.5" />
    </Svg>
  ),
  alignCenter: (
    <Svg>
      <path d="M3.5 5h13M5.75 8.333h8.5M3.5 11.667h13M5.75 15h8.5" />
    </Svg>
  ),
  alignRight: (
    <Svg>
      <path d="M3.5 5h13M8 8.333h8.5M3.5 11.667h13M8 15h8.5" />
    </Svg>
  ),
  link: (
    <Svg>
      <path d="M8.5 11.5a3.2 3.2 0 0 0 4.6.2l2.4-2.4a3.2 3.2 0 0 0-4.6-4.6l-.9.9" />
      <path d="M11.5 8.5a3.2 3.2 0 0 0-4.6-.2l-2.4 2.4a3.2 3.2 0 0 0 4.6 4.6l.9-.9" />
    </Svg>
  ),
};

// Word-style letter glyphs for character formatting: serif, so they read
// like the classic B / I / U / S buttons rather than plain UI text.
function Glyph({ className, children }: { className: string; children: ReactNode }) {
  return (
    <span aria-hidden className={`font-serif text-[17px] leading-none ${className}`}>
      {children}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Layout pieces
// ---------------------------------------------------------------------------

// One ribbon section. The caption under the controls mirrors Word's group
// labels ("Font", "Paragraph", …); it's hidden on small screens to keep the
// toolbar compact on phones.
function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} className="flex shrink-0 flex-col items-center">
      <div className="flex items-center gap-0.5">{children}</div>
      <span className="mt-1 hidden select-none text-[10px] font-medium uppercase tracking-wider text-zinc-400 sm:block dark:text-zinc-500 crimson:text-crimson-text-muted">
        {label}
      </span>
    </div>
  );
}

function Divider() {
  return (
    <div
      aria-hidden
      className="mx-1.5 w-px shrink-0 self-stretch bg-zinc-200 sm:my-0.5 dark:bg-zinc-700/80 crimson:bg-crimson-border"
    />
  );
}

function ToolButton({ btn }: { btn: ToolbarButton }) {
  const title = btn.shortcut ? `${btn.ariaLabel} (${btn.shortcut})` : btn.ariaLabel;
  return (
    <button
      type="button"
      disabled={btn.disabled}
      aria-label={btn.ariaLabel}
      aria-pressed={btn.disabled === undefined ? (btn.isActive ?? false) : undefined}
      title={title}
      // Prevent the button's own mousedown from stealing focus/collapsing
      // the editor's text selection before the click runs the command.
      onMouseDown={(e) => e.preventDefault()}
      onClick={btn.onRun}
      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md transition-colors duration-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400 disabled:cursor-not-allowed disabled:opacity-35 dark:focus-visible:ring-zinc-500 crimson:focus-visible:ring-crimson-accent ${
        btn.isActive
          ? "bg-zinc-200/90 text-zinc-900 ring-1 ring-inset ring-zinc-300 dark:bg-zinc-700 dark:text-white dark:ring-zinc-600 crimson:bg-crimson-accent/15 crimson:text-crimson-highlight crimson:ring-crimson-accent/40"
          : "text-zinc-600 enabled:hover:bg-zinc-100 enabled:hover:text-zinc-900 enabled:active:bg-zinc-200 dark:text-zinc-300 dark:enabled:hover:bg-zinc-800 dark:enabled:hover:text-white dark:enabled:active:bg-zinc-700 crimson:text-crimson-text-secondary crimson:enabled:hover:bg-crimson-raised crimson:enabled:hover:text-crimson-text"
      }`}
    >
      {btn.icon}
    </button>
  );
}

// Presentational toolbar — shares the single Editor instance created by
// useNotebookEditor() (see app/notebook/[id]/page.tsx) with RichTextEditor,
// so both stay in sync with the same document/selection. Active-state and
// undo/redo availability are read via useEditorState, Tiptap v3's
// recommended reactive-selector API — it only re-renders this toolbar
// when the selected values actually change (deep-equal), not on every
// keystroke.
export default function EditorToolbar({ editor }: { editor: Editor | null }) {
  const state = useEditorState({
    editor,
    selector: (ctx) => {
      const e = ctx.editor;
      if (!e) return null;
      return {
        isParagraph: e.isActive("paragraph"),
        isH1: e.isActive("heading", { level: 1 }),
        isH2: e.isActive("heading", { level: 2 }),
        isBold: e.isActive("bold"),
        isUnderline: e.isActive("underline"),
        isItalic: e.isActive("italic"),
        isStrike: e.isActive("strike"),
        isLink: e.isActive("link"),
        isBlockquote: e.isActive("blockquote"),
        isBulletList: e.isActive("bulletList"),
        isOrderedList: e.isActive("orderedList"),
        isAlignLeft: e.isActive({ textAlign: "left" }),
        isAlignCenter: e.isActive({ textAlign: "center" }),
        isAlignRight: e.isActive({ textAlign: "right" }),
        linkHref: e.getAttributes("link").href as string | undefined,
        canUndo: e.can().undo(),
        canRedo: e.can().redo(),
      };
    },
  });

  // Prompts for a URL and applies/updates/removes the link mark on the
  // current selection. window.prompt is a deliberately low-tech choice
  // here — a full inline link-editing popover would be a lot more UI for
  // a feature that's meant to stay simple.
  function runLinkCommand(editor: Editor, currentHref: string | undefined) {
    const input = window.prompt(
      currentHref ? "Edit link URL (leave blank to remove)" : "Enter URL",
      currentHref ?? ""
    );
    if (input === null) return; // cancelled
    const trimmed = input.trim();
    // extendMarkRange only makes sense when editing an existing link — it
    // grows the selection to cover the whole link so the edit applies to
    // all of it, not just the word the cursor happened to be in. Calling
    // it with no link at the selection collapses whatever the user had
    // highlighted (nothing to "extend" to), so a brand-new link must be
    // applied to the selection exactly as the user left it.
    const chain = editor.chain().focus();
    if (currentHref) chain.extendMarkRange("link");
    if (trimmed === "") {
      chain.unsetLink().run();
      return;
    }
    const href = normalizeLinkHref(trimmed);
    if (!isAllowedLinkHref(href)) {
      window.alert("Enter a valid http(s) or mailto link.");
      return;
    }
    chain.setLink({ href }).run();
  }

  if (!editor || !state) {
    return (
      <div
        className="mb-2 h-[58px] rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900 crimson:border-crimson-border crimson:bg-crimson-surface"
        aria-hidden
      />
    );
  }

  const blockStyle: BlockStyle = state.isH1 ? "h1" : state.isH2 ? "h2" : "paragraph";

  function applyBlockStyle(editor: Editor, style: BlockStyle) {
    const chain = editor.chain().focus();
    if (style === "paragraph") chain.setParagraph().run();
    else chain.setHeading({ level: style === "h1" ? 1 : 2 }).run();
  }

  const history: ToolbarButton[] = [
    {
      key: "undo",
      icon: icons.undo,
      ariaLabel: "Undo",
      shortcut: "Ctrl+Z",
      disabled: !state.canUndo,
      onRun: () => editor.chain().focus().undo().run(),
    },
    {
      key: "redo",
      icon: icons.redo,
      ariaLabel: "Redo",
      shortcut: "Ctrl+Y",
      disabled: !state.canRedo,
      onRun: () => editor.chain().focus().redo().run(),
    },
  ];

  const font: ToolbarButton[] = [
    {
      key: "bold",
      icon: <Glyph className="font-bold">B</Glyph>,
      ariaLabel: "Bold",
      shortcut: "Ctrl+B",
      isActive: state.isBold,
      onRun: () => editor.chain().focus().toggleBold().run(),
    },
    {
      key: "italic",
      icon: <Glyph className="italic">I</Glyph>,
      ariaLabel: "Italic",
      shortcut: "Ctrl+I",
      isActive: state.isItalic,
      onRun: () => editor.chain().focus().toggleItalic().run(),
    },
    {
      key: "underline",
      icon: <Glyph className="underline decoration-[1.5px] underline-offset-[3px]">U</Glyph>,
      ariaLabel: "Underline",
      shortcut: "Ctrl+U",
      isActive: state.isUnderline,
      onRun: () => editor.chain().focus().toggleUnderline().run(),
    },
    {
      key: "strike",
      icon: <Glyph className="line-through decoration-[1.5px]">S</Glyph>,
      ariaLabel: "Strikethrough",
      isActive: state.isStrike,
      onRun: () => editor.chain().focus().toggleStrike().run(),
    },
  ];

  const paragraph: ToolbarButton[] = [
    {
      key: "bulletList",
      icon: icons.bulletList,
      ariaLabel: "Bulleted list",
      isActive: state.isBulletList,
      onRun: () => editor.chain().focus().toggleBulletList().run(),
    },
    {
      key: "orderedList",
      icon: icons.orderedList,
      ariaLabel: "Numbered list",
      isActive: state.isOrderedList,
      onRun: () => editor.chain().focus().toggleOrderedList().run(),
    },
    {
      key: "blockquote",
      icon: icons.quote,
      ariaLabel: "Quote",
      isActive: state.isBlockquote,
      onRun: () => editor.chain().focus().toggleBlockquote().run(),
    },
  ];

  const alignment: ToolbarButton[] = [
    {
      key: "alignLeft",
      icon: icons.alignLeft,
      ariaLabel: "Align left",
      shortcut: "Ctrl+Shift+L",
      isActive: state.isAlignLeft,
      onRun: () => editor.chain().focus().setTextAlign("left").run(),
    },
    {
      key: "alignCenter",
      icon: icons.alignCenter,
      ariaLabel: "Align center",
      shortcut: "Ctrl+Shift+E",
      isActive: state.isAlignCenter,
      onRun: () => editor.chain().focus().setTextAlign("center").run(),
    },
    {
      key: "alignRight",
      icon: icons.alignRight,
      ariaLabel: "Align right",
      shortcut: "Ctrl+Shift+R",
      isActive: state.isAlignRight,
      onRun: () => editor.chain().focus().setTextAlign("right").run(),
    },
  ];

  const insert: ToolbarButton[] = [
    {
      key: "link",
      icon: icons.link,
      ariaLabel: state.isLink ? "Edit link" : "Insert link",
      isActive: state.isLink,
      onRun: () => runLinkCommand(editor, state.linkHref),
    },
  ];

  return (
    <div
      role="toolbar"
      aria-label="Formatting"
      className="mb-2 flex items-stretch overflow-x-auto rounded-xl border border-zinc-200 bg-white px-2 py-1.5 shadow-sm [scrollbar-width:none] [&::-webkit-scrollbar]:hidden dark:border-zinc-800 dark:bg-zinc-900 dark:shadow-none crimson:border-crimson-border crimson:bg-crimson-surface"
    >
      <Group label="History">
        {history.map((btn) => (
          <ToolButton key={btn.key} btn={btn} />
        ))}
      </Group>

      <Divider />

      <Group label="Styles">
        <div className="relative">
          <select
            aria-label="Text style"
            title="Text style"
            value={blockStyle}
            onChange={(e) => applyBlockStyle(editor, e.target.value as BlockStyle)}
            className="h-8 w-[8.5rem] cursor-pointer appearance-none rounded-md border border-zinc-200 bg-zinc-50 pl-2.5 pr-7 text-sm text-zinc-800 transition-colors hover:border-zinc-300 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:border-zinc-600 dark:focus-visible:ring-zinc-500 crimson:border-crimson-border crimson:bg-crimson-raised crimson:text-crimson-text crimson:focus-visible:ring-crimson-accent"
          >
            <option value="paragraph">Normal text</option>
            <option value="h1">Heading 1</option>
            <option value="h2">Heading 2</option>
          </select>
          <svg
            viewBox="0 0 20 20"
            width="14"
            height="14"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden
            className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-zinc-400 dark:text-zinc-500 crimson:text-crimson-text-muted"
          >
            <path d="m5.5 8 4.5 4.5L14.5 8" />
          </svg>
        </div>
      </Group>

      <Divider />

      <Group label="Font">
        {font.map((btn) => (
          <ToolButton key={btn.key} btn={btn} />
        ))}
      </Group>

      <Divider />

      <Group label="Paragraph">
        {paragraph.map((btn) => (
          <ToolButton key={btn.key} btn={btn} />
        ))}
        <div
          aria-hidden
          className="mx-1 h-5 w-px shrink-0 bg-zinc-200 dark:bg-zinc-700/80 crimson:bg-crimson-border"
        />
        {alignment.map((btn) => (
          <ToolButton key={btn.key} btn={btn} />
        ))}
      </Group>

      <Divider />

      <Group label="Insert">
        {insert.map((btn) => (
          <ToolButton key={btn.key} btn={btn} />
        ))}
      </Group>
    </div>
  );
}
