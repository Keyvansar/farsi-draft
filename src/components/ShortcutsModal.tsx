import { X } from "lucide-react";
import { ELEMENT_LABELS, MESSAGES, type Locale } from "../i18n/messages";
import { StudioDialog } from "./StudioDialog";

export interface ShortcutsModalProps {
  open: boolean;
  locale: Locale;
  dir: "rtl" | "ltr";
  onClose: () => void;
}

interface ShortcutRow {
  keys: string;
  label: string;
}

interface ShortcutGroup {
  id: string;
  title: string;
  items: ShortcutRow[];
}

export function ShortcutsModal({ open, locale, dir, onClose }: ShortcutsModalProps) {
  const t = MESSAGES[locale];
  const el = ELEMENT_LABELS[locale];

  const groups: ShortcutGroup[] = [
    {
      id: "file",
      title: t.shortcutsGroupFile,
      items: [
        { keys: "Ctrl+N", label: t.newProject },
        { keys: "Ctrl+O", label: t.openProject },
        { keys: "Ctrl+S", label: t.saveProject },
        { keys: "Ctrl+Shift+S", label: t.saveAs },
        { keys: "Ctrl+P", label: t.quickPdf },
        { keys: "Ctrl+Shift+E", label: t.exportImport },
      ],
    },
    {
      id: "edit",
      title: t.shortcutsGroupEdit,
      items: [
        { keys: "Ctrl+Z", label: t.undo },
        { keys: "Ctrl+Y", label: t.redo },
        { keys: "Ctrl+F", label: t.findAndReplace },
        { keys: "Ctrl+,", label: t.settingsTitle },
      ],
    },
    {
      id: "nav",
      title: t.shortcutsGroupNav,
      items: [
        { keys: "Ctrl+\\", label: t.toggleNavigator },
        { keys: "Ctrl+=", label: t.zoomIn },
        { keys: "Ctrl+-", label: t.zoomOut },
        { keys: "Ctrl+0", label: t.zoomReset },
      ],
    },
    {
      id: "format",
      title: t.shortcutsGroupFormat,
      items: [
        { keys: "Ctrl+B", label: t.bold },
        { keys: "Ctrl+I", label: t.italic },
        { keys: "Ctrl+U", label: t.underline },
        { keys: "Ctrl+Shift+H", label: t.highlight },
        { keys: "Ctrl+D", label: el.dual_dialogue },
      ],
    },
    {
      id: "elements",
      title: t.shortcutsGroupElements,
      items: [
        { keys: "Tab / Shift+Tab", label: t.elementSelectLabel },
        { keys: "Ctrl+1", label: el.scene_heading },
        { keys: "Ctrl+2", label: el.action },
        { keys: "Ctrl+3", label: el.character },
        { keys: "Ctrl+4", label: el.parenthetical },
        { keys: "Ctrl+5", label: el.dialogue },
        { keys: "Ctrl+6", label: el.transition },
        { keys: "Ctrl+7", label: el.shot },
      ],
    },
    {
      id: "direction",
      title: t.shortcutsGroupDirection,
      items: [
        { keys: "Shift+Space", label: t.zwnjDots },
        { keys: "Ctrl+Shift+R", label: `${t.blockDirection}: ${t.dirRtl}` },
        { keys: "Ctrl+Shift+L", label: `${t.blockDirection}: ${t.dirLtr}` },
      ],
    },
  ];

  return (
    <StudioDialog
      open={open}
      className="studio-dialog studio-dialog--wide"
      dir={dir}
      lang={locale}
      ariaLabelledBy="shortcuts-modal-heading"
      onClose={onClose}
    >
      <div className="dialog-header">
        <h2 id="shortcuts-modal-heading" className="dialog-title">
          {t.shortcutsTitle}
        </h2>
        <button
          type="button"
          className="icon-action-btn"
          aria-label={t.close}
          title={t.close}
          onClick={onClose}
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>

      <div className="dialog-body">
        <div className="shortcuts-grid">
          {groups.map((group) => (
            <section key={group.id} className="shortcuts-group" aria-labelledby={`sg-${group.id}`}>
              <h3 id={`sg-${group.id}`} className="analytics-section-title">
                {group.title}
              </h3>
              <ul className="shortcuts-list">
                {group.items.map((item) => (
                  <li key={`${group.id}-${item.keys}`} className="shortcut-row">
                    <span>{item.label}</span>
                    <kbd dir="ltr" className="menu-shortcut">
                      {item.keys}
                    </kbd>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>

        <section className="about-section" aria-labelledby="about-farsi-draft-heading">
          <h3 id="about-farsi-draft-heading" className="analytics-section-title">
            {t.aboutTitle}
          </h3>
          <p className="view-subtitle">{t.aboutDescription}</p>
        </section>
      </div>

      <div className="dialog-footer">
        <button type="button" className="modal-btn modal-btn--primary" onClick={onClose}>
          {t.close}
        </button>
      </div>
    </StudioDialog>
  );
}
