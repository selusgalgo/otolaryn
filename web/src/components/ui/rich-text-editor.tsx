"use client";

import { useEffect, useRef, useState } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Placeholder from "@tiptap/extension-placeholder";
import { ListBulletIcon, NumberedListIcon } from "@heroicons/react/24/outline";
import { HeadingMenu } from "@/components/ui/heading-menu";
import { cn } from "@/lib/utils";

// Matches the backend's own allowlist exactly (see rich-text.util.ts) —
// disabling everything StarterKit offers beyond bold/italic/headings/
// lists/blockquote here means what the toolbar can produce and what the
// server accepts never drift apart.
function useRichTextEditor(
  value: string,
  onChange: (html: string) => void,
  disabled?: boolean,
  placeholder?: string,
  labelledBy?: string,
  autoFocus?: boolean,
) {
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        strike: false,
        code: false,
        codeBlock: false,
        horizontalRule: false,
        heading: { levels: [1, 2, 3] },
      }),
      Placeholder.configure({ placeholder: placeholder ?? "" }),
    ],
    content: value,
    editable: !disabled,
    // Al final del texto: al abrir una consulta se empieza a escribir sin
    // buscar dónde (ver ClinicalEntryForm).
    autofocus: autoFocus ? "end" : false,
    immediatelyRender: false,
    // Sin esto Tiptap 3 no repinta al mover el cursor, y el estado "pulsado" de
    // los botones de la barra (negrita, listas, el menú Encabezados...) se
    // quedaba desfasado hasta la siguiente tecla.
    shouldRerenderOnTransaction: true,
    onUpdate: ({ editor: e }) => onChange(e.getHTML()),
    editorProps: {
      attributes: {
        class: "rich-text-content min-h-16 px-3 pt-2 pb-1 text-sm outline-none",
        // Un campo de texto con el nombre de su etiqueta, para quien usa un
        // lector de pantalla (antes no tenía ninguno).
        role: "textbox",
        "aria-multiline": "true",
        ...(labelledBy ? { "aria-labelledby": labelledBy } : {}),
      },
    },
  });

  // Keeps the editor in sync when `value` changes from outside (e.g. a
  // Cancelar that resets to the saved value) without fighting the
  // editor's own state on every keystroke — only resets when the two
  // have actually diverged. Sin avisar (emitUpdate: false): un campo vacío se
  // convierte en "<p></p>" al montarse y parecía un cambio sin guardar.
  useEffect(() => {
    if (editor && value !== editor.getHTML()) {
      editor.commands.setContent(value, { emitUpdate: false });
    }
  }, [value, editor]);

  useEffect(() => {
    editor?.setEditable(!disabled, false);
  }, [disabled, editor]);

  return editor;
}

function ToolbarButton({
  active,
  disabled,
  onClick,
  label,
  tabIndex,
  onFocus,
  children,
}: {
  active: boolean;
  disabled?: boolean;
  onClick: () => void;
  label: string;
  tabIndex: number;
  onFocus: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      disabled={disabled}
      tabIndex={tabIndex}
      onFocus={onFocus}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={cn(
        "flex size-7 items-center justify-center rounded-md text-sm text-muted-foreground hover:bg-accent hover:text-accent-foreground disabled:pointer-events-none disabled:opacity-50",
        active && "bg-accent text-accent-foreground",
      )}
    >
      {children}
    </button>
  );
}

interface RichTextEditorProps {
  value: string;
  onChange: (html: string) => void;
  disabled?: boolean;
  placeholder?: string;
  // id de la etiqueta visible del campo: es el nombre del texto.
  labelledBy?: string;
  // Poner el cursor en el texto al montarse.
  autoFocus?: boolean;
}

// Teclas de la barra de formato (patrón «toolbar» de WAI-ARIA): las flechas
// pasan de un botón a otro, Inicio y Fin van al primero y al último.
function nextToolbarIndex(key: string, index: number, count: number) {
  if (key === "ArrowRight") return (index + 1) % count;
  if (key === "ArrowLeft") return (index - 1 + count) % count;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return null;
}

// A minimal Tiptap editor limited to exactly the formatting the backend
// keeps (see rich-text.util.ts): bold, italic, headings 1-3, bullet/
// numbered lists, blockquote. `value`/`onChange` carry plain HTML — the
// caller is responsible for putting that HTML into the form (a hidden
// input), since Tiptap has no native form field of its own.
export function RichTextEditor({
  value,
  onChange,
  disabled,
  placeholder,
  labelledBy,
  autoFocus,
}: RichTextEditorProps) {
  const editor = useRichTextEditor(
    value,
    onChange,
    disabled,
    placeholder,
    labelledBy,
    autoFocus,
  );
  // La barra va detrás del texto y es una sola parada del tabulador: solo el
  // último botón usado está en el orden de tabulación y los demás se alcanzan
  // con las flechas.
  const [current, setCurrent] = useState(0);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const stop = (index: number) => ({
    tabIndex: index === current ? 0 : -1,
    onFocus: () => setCurrent(index),
  });

  function handleToolbarKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    const buttons = Array.from(
      toolbarRef.current?.querySelectorAll<HTMLButtonElement>(
        "button:not(:disabled)",
      ) ?? [],
    );
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (index === -1) return;
    const next = nextToolbarIndex(event.key, index, buttons.length);
    if (next === null) return;
    event.preventDefault();
    buttons[next].focus();
  }

  return (
    <div
      className={cn(
        // El mismo anillo que Input y Textarea mientras se escribe en el texto
        // (no al recorrer la barra, cuyos botones tienen el suyo).
        "group/editor cursor-text rounded-lg border border-input bg-background transition-colors has-[[role=textbox]:focus]:border-ring has-[[role=textbox]:focus]:ring-3 has-[[role=textbox]:focus]:ring-ring/50",
        disabled && "opacity-50",
      )}
      // El hueco de la barra oculta también es parte del campo.
      onMouseDown={(event) => {
        if (event.target !== event.currentTarget || disabled) return;
        event.preventDefault();
        editor?.commands.focus("end");
      }}
    >
      <EditorContent editor={editor} />
      <div
        ref={toolbarRef}
        role="toolbar"
        aria-label="Formato del texto"
        onKeyDown={handleToolbarKeyDown}
        // Solo se ve en el campo donde se escribe (o con su menú abierto), pero
        // su sitio está siempre reservado: si apareciera de golpe, el texto se
        // movería bajo el ratón al pulsar. Oculta tampoco para el tabulador.
        className="invisible flex items-center gap-1 p-1 group-focus-within/editor:visible has-[[aria-expanded=true]]:visible"
      >
        <ToolbarButton
          label="Negrita"
          active={!!editor?.isActive("bold")}
          disabled={disabled}
          onClick={() => editor?.chain().focus().toggleBold().run()}
          {...stop(0)}
        >
          <span className="font-bold">B</span>
        </ToolbarButton>
        <ToolbarButton
          label="Cursiva"
          active={!!editor?.isActive("italic")}
          disabled={disabled}
          onClick={() => editor?.chain().focus().toggleItalic().run()}
          {...stop(1)}
        >
          <span className="italic">I</span>
        </ToolbarButton>
        <div aria-hidden className="mx-1 h-4 w-px bg-border" />
        <HeadingMenu editor={editor} disabled={disabled} {...stop(2)} />
        <div aria-hidden className="mx-1 h-4 w-px bg-border" />
        <ToolbarButton
          label="Lista con viñetas"
          active={!!editor?.isActive("bulletList")}
          disabled={disabled}
          onClick={() => editor?.chain().focus().toggleBulletList().run()}
          {...stop(3)}
        >
          <ListBulletIcon className="size-4" />
        </ToolbarButton>
        <ToolbarButton
          label="Lista numerada"
          active={!!editor?.isActive("orderedList")}
          disabled={disabled}
          onClick={() => editor?.chain().focus().toggleOrderedList().run()}
          {...stop(4)}
        >
          <NumberedListIcon className="size-4" />
        </ToolbarButton>
        <ToolbarButton
          label="Cita"
          active={!!editor?.isActive("blockquote")}
          disabled={disabled}
          onClick={() => editor?.chain().focus().toggleBlockquote().run()}
          {...stop(5)}
        >
          {/* Comillas tipográficas: es lo que se reconoce como "cita"; el icono de
              líneas que había no decía nada. */}
          <span aria-hidden className="font-serif text-lg leading-none">
            “
          </span>
        </ToolbarButton>
      </div>
    </div>
  );
}
