import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { resolveTextDirection } from "../ipc/persianLocal";
import type { TitlePage } from "../ipc/types";
import { MESSAGES, type Locale } from "../i18n/messages";
import { StudioDialog } from "./StudioDialog";

export interface TitlePageModalProps {
  open: boolean;
  titlePage: TitlePage;
  locale: Locale;
  dir: "rtl" | "ltr";
  onSave: (next: TitlePage) => Promise<void>;
  onClose: () => void;
}

function emptyToNull(raw: string): string | null {
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function TitlePageModal({
  open,
  titlePage,
  locale,
  dir,
  onSave,
  onClose,
}: TitlePageModalProps) {
  const titleInputRef = useRef<HTMLInputElement | null>(null);
  const t = MESSAGES[locale];

  const [title, setTitle] = useState(titlePage.title);
  const [subtitle, setSubtitle] = useState(titlePage.subtitle ?? "");
  const [author, setAuthor] = useState(titlePage.author);
  const [adaptor, setAdaptor] = useState(titlePage.adaptor_or_translator ?? "");
  const [draftDate, setDraftDate] = useState(titlePage.draft_date ?? "");
  const [contact, setContact] = useState(titlePage.contact ?? "");
  const [copyrightNote, setCopyrightNote] = useState(titlePage.copyright_note ?? "");
  const [castList, setCastList] = useState(titlePage.cast_list ?? "");
  const [notes, setNotes] = useState(titlePage.notes ?? "");
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setTitle(titlePage.title);
      setSubtitle(titlePage.subtitle ?? "");
      setAuthor(titlePage.author);
      setAdaptor(titlePage.adaptor_or_translator ?? "");
      setDraftDate(titlePage.draft_date ?? "");
      setContact(titlePage.contact ?? "");
      setCopyrightNote(titlePage.copyright_note ?? "");
      setCastList(titlePage.cast_list ?? "");
      setNotes(titlePage.notes ?? "");
      setErrors([]);
    }
  }, [open, titlePage]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const nextErrors: string[] = [];
    if (!title.trim()) {
      nextErrors.push(t.tpTitleRequired);
    }
    if (nextErrors.length > 0) {
      setErrors(nextErrors);
      titleInputRef.current?.focus();
      return;
    }

    setErrors([]);
    setSaving(true);
    try {
      await onSave({
        title: title.trim(),
        subtitle: emptyToNull(subtitle),
        author: author.trim(),
        adaptor_or_translator: emptyToNull(adaptor),
        draft_date: emptyToNull(draftDate),
        contact: emptyToNull(contact),
        copyright_note: emptyToNull(copyrightNote),
        cast_list: emptyToNull(castList),
        notes: emptyToNull(notes),
      });
      onClose();
    } catch (err) {
      setErrors([err instanceof Error ? err.message : String(err)]);
    } finally {
      setSaving(false);
    }
  };

  return (
    <StudioDialog
      open={open}
      className="studio-dialog"
      dir={dir}
      lang={locale}
      ariaLabelledBy="title-page-heading"
      onClose={onClose}
    >
      <form onSubmit={(e) => void handleSubmit(e)} noValidate>
        <div className="dialog-header">
          <h2 id="title-page-heading" className="dialog-title">
            {t.titlePageHeading}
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
          {errors.length > 0 && (
            <div className="error-summary" role="alert" aria-labelledby="tp-error-summary">
              <strong id="tp-error-summary">{t.errorSummaryHeading}</strong>
              <ul className="error-summary-list">
                {errors.map((msg) => (
                  <li key={msg}>
                    <a
                      href="#tp-title"
                      onClick={(e) => {
                        e.preventDefault();
                        titleInputRef.current?.focus();
                      }}
                    >
                      {msg}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <fieldset className="form-fieldset">
            <legend className="form-legend">{t.titlePageIdentityGroup}</legend>

            <label className="form-field" htmlFor="tp-title">
              <span className="form-label">{t.tpTitle} *</span>
              <input
                ref={titleInputRef}
                id="tp-title"
                type="text"
                dir={resolveTextDirection(title, dir)}
                className="form-input"
                value={title}
                aria-invalid={errors.includes(t.tpTitleRequired)}
                onChange={(e) => setTitle(e.target.value)}
              />
              {errors.includes(t.tpTitleRequired) && (
                <span className="field-error">{t.tpTitleRequired}</span>
              )}
            </label>

            <label className="form-field" htmlFor="tp-subtitle">
              <span className="form-label">{t.tpSubtitle}</span>
              <input
                id="tp-subtitle"
                type="text"
                dir={resolveTextDirection(subtitle, dir)}
                className="form-input"
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
              />
            </label>

            <div className="form-two-col">
              <label className="form-field" htmlFor="tp-author">
                <span className="form-label">{t.tpAuthor}</span>
                <input
                  id="tp-author"
                  type="text"
                  dir={resolveTextDirection(author, dir)}
                  className="form-input"
                  value={author}
                  onChange={(e) => setAuthor(e.target.value)}
                />
              </label>

              <label className="form-field" htmlFor="tp-adaptor">
                <span className="form-label">{t.tpAdaptor}</span>
                <input
                  id="tp-adaptor"
                  type="text"
                  dir={resolveTextDirection(adaptor, dir)}
                  className="form-input"
                  value={adaptor}
                  onChange={(e) => setAdaptor(e.target.value)}
                />
              </label>
            </div>
          </fieldset>

          <fieldset className="form-fieldset">
            <legend className="form-legend">{t.titlePageDraftGroup}</legend>

            <div className="form-two-col">
              <label className="form-field" htmlFor="tp-draft-date">
                <span className="form-label">{t.tpDraftDate}</span>
                <input
                  id="tp-draft-date"
                  type="text"
                  dir={resolveTextDirection(draftDate, dir)}
                  className="form-input"
                  value={draftDate}
                  onChange={(e) => setDraftDate(e.target.value)}
                />
              </label>

              <label className="form-field" htmlFor="tp-contact">
                <span className="form-label">{t.tpContact}</span>
                <input
                  id="tp-contact"
                  type="text"
                  dir={resolveTextDirection(contact, dir)}
                  className="form-input"
                  value={contact}
                  onChange={(e) => setContact(e.target.value)}
                />
              </label>
            </div>

            <label className="form-field" htmlFor="tp-copyright">
              <span className="form-label">{t.tpCopyright}</span>
              <input
                id="tp-copyright"
                type="text"
                dir={resolveTextDirection(copyrightNote, dir)}
                className="form-input"
                value={copyrightNote}
                onChange={(e) => setCopyrightNote(e.target.value)}
              />
            </label>

            <label className="form-field" htmlFor="tp-cast-list">
              <span className="form-label">{t.tpCastList}</span>
              <textarea
                id="tp-cast-list"
                rows={3}
                dir={resolveTextDirection(castList, dir)}
                className="form-textarea"
                value={castList}
                onChange={(e) => setCastList(e.target.value)}
              />
            </label>

            <label className="form-field" htmlFor="tp-notes">
              <span className="form-label">{t.tpNotes}</span>
              <textarea
                id="tp-notes"
                rows={2}
                dir={resolveTextDirection(notes, dir)}
                className="form-textarea"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </label>
          </fieldset>
        </div>

        <div className="dialog-footer">
          <button type="button" className="modal-btn" onClick={onClose}>
            {t.cancel}
          </button>
          <button type="submit" className="modal-btn modal-btn--primary" aria-busy={saving}>
            {t.saveChanges}
          </button>
        </div>
      </form>
    </StudioDialog>
  );
}
