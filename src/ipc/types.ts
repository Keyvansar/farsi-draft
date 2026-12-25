// 1:1 TypeScript mirror of Rust serde schemas in `crates/farsi-draft-core` and `src-tauri/src/commands.rs`.

export type ScriptMode = "screenplay" | "stage_play";

export type LayoutStyle = "final_draft_rtl_block" | "iranian_classic_inline";

export type PaperSize = "a4" | "letter";

export type ScriptDirection = "rtl" | "ltr";

export type BlockDirection = "auto" | "rtl" | "ltr";

export type InlineMark =
  | "bold"
  | "italic"
  | "underline"
  | "highlight"
  | "inline_parenthetical";

export interface TextSpan {
  text: string;
  marks?: InlineMark[];
}

export type DialogueLayout = "stacked_block" | "inline_hanging_column";

export type ElementKind =
  | "act_heading"
  | "scene_heading"
  | "action"
  | "character"
  | "parenthetical"
  | "dialogue"
  | "dual_dialogue"
  | "stage_direction"
  | "transition"
  | "shot"
  | "ghost_beat";

export type TextAlign = "start" | "center" | "end" | "justify";

export interface ElementStyleSpec {
  font_family?: string | null;
  latin_font_family?: string | null;
  font_size_pt: number;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  align: TextAlign;
  indent_start_mm: number;
  indent_end_mm: number;
  space_before_pt: number;
  space_after_pt: number;
  line_height_ratio: number;
  keep_with_next: boolean;
  muted: boolean;
}

export interface TemplateDefinition {
  id: string;
  name_fa: string;
  name_en: string;
  is_builtin: boolean;
  base_mode: ScriptMode;
  paper_size: PaperSize;
  default_direction: ScriptDirection;
  per_block_auto_dir: boolean;
  page_width_mm: number;
  page_height_mm: number;
  margin_top_mm: number;
  margin_bottom_mm: number;
  margin_inline_start_mm: number;
  margin_inline_end_mm: number;
  default_font_family: string;
  default_latin_font_family: string;
  dialogue_layout: DialogueLayout;
  speaker_column_mm: number;
  speaker_gutter_mm: number;
  speaker_suffix: string;
  auto_inline_parenthetical: boolean;
  act_heading: ElementStyleSpec;
  scene_heading: ElementStyleSpec;
  action: ElementStyleSpec;
  character: ElementStyleSpec;
  parenthetical: ElementStyleSpec;
  inline_parenthetical: ElementStyleSpec;
  dialogue: ElementStyleSpec;
  stage_direction: ElementStyleSpec;
  transition: ElementStyleSpec;
  shot: ElementStyleSpec;
}

export interface FontCatalogEntry {
  family: string;
  is_bundled: boolean;
  has_bold: boolean;
  has_italic: boolean;
}

export interface ElementGeometry {
  inset_start_mm: number;
  inset_end_mm: number;
  width_mm: number;
  align: TextAlign;
  bold: boolean;
}

export interface LayoutPreset {
  style: LayoutStyle;
  paper_size: PaperSize;
  page_width_mm: number;
  page_height_mm: number;
  margin_top_mm: number;
  margin_bottom_mm: number;
  margin_inline_start_mm: number;
  margin_inline_end_mm: number;
  printable_width_mm: number;
  body_font_pt: number;
  line_height_ratio: number;
  line_height_mm: number;
  lines_per_page: number;
  keep_with_next_min_lines: number;
  speaker_column_mm: number | null;
  speaker_gutter_mm: number | null;
  scene_heading: ElementGeometry;
  action: ElementGeometry;
  character: ElementGeometry;
  parenthetical: ElementGeometry;
  dialogue: ElementGeometry;
  stage_direction: ElementGeometry;
  transition: ElementGeometry;
}

export interface ScriptBlock {
  id: string;
  kind: ElementKind;
  text: string;
  scene_number: string | null;
  synopsis: string | null;
  color_tag: string | null;
  dual_columns: [ScriptBlock[], ScriptBlock[]] | null;
  dir?: BlockDirection | null;
  spans?: TextSpan[] | null;
  omitted?: boolean;
  revision_id?: string | null;
  alternates?: string[] | null;
  active_alternate_index?: number | null;
  cheat_level?: number | null;
  bookmark_label?: string | null;
}

export type TagColorId =
  | "amber"
  | "cobalt"
  | "crimson"
  | "emerald"
  | "violet"
  | "slate"
  | "teal";

export interface TagCategory {
  id: string;
  name_fa: string;
  name_en: string;
  color: TagColorId;
  scope: "both" | "stage_play" | "screenplay";
}

export interface ProductionTag {
  id: string;
  block_id: string;
  category_id: string;
  label: string;
  start_char: number;
  end_char: number;
}

export interface ContinuationConfig {
  more_label_fa: string;
  contd_label_fa: string;
  more_label_en: string;
  contd_label_en: string;
  auto_contd_after_action: boolean;
  show_scene_continued: boolean;
}

export interface ScriptNote {
  id: string;
  block_id: string;
  body: string;
  color: "brass" | "crimson" | "slate" | "sage";
  resolved: boolean;
  created_at_utc: string;
}

export type RevisionColorId = "blue" | "pink" | "yellow" | "green" | "goldenrod" | "buff";

export interface RevisionSet {
  id: string;
  name: string;
  color: RevisionColorId;
  date_label: string;
}

export interface BeatCard {
  id: string;
  title: string;
  body: string;
  act_lane: number;
  x: number;
  y: number;
  color: string;
  linked_scene_id: string | null;
}

export interface TitlePage {
  title: string;
  subtitle: string | null;
  author: string;
  adaptor_or_translator: string | null;
  contact: string | null;
  draft_date: string | null;
  copyright_note: string | null;
  cast_list?: string | null;
  notes?: string | null;
}

export interface ScriptDocument {
  id: string;
  mode: ScriptMode;
  layout_style: LayoutStyle;
  font_preset: string;
  paper_size: PaperSize;
  watermark_text: string | null;
  title_page: TitlePage;
  blocks: ScriptBlock[];
  beats: BeatCard[];
  custom_smart_type: [string, string][];
  script_direction?: ScriptDirection;
  template_id?: string;
  custom_template?: TemplateDefinition | null;
  notes?: ScriptNote[];
  revisions?: RevisionSet[];
  active_revision_id?: string | null;
  scenes_locked?: boolean;
  tags?: ProductionTag[];
  tag_categories?: TagCategory[] | null;
  continuation_config?: ContinuationConfig | null;
}

export interface RenderedPageItem {
  block_id: string;
  kind: ElementKind;
  text: string;
  line_start: number;
  line_count: number;
  is_continuation_header: boolean;
  is_more_marker: boolean;
}

export interface PageSlice {
  page_number: number;
  items: RenderedPageItem[];
}

export interface BlockPageSpan {
  block_id: string;
  start_page: number;
  end_page: number;
  start_line: number;
  line_count: number;
}

export interface PaginationMap {
  pages: PageSlice[];
  total_pages: number;
  block_locations: BlockPageSpan[];
}

export interface CharacterReport {
  name: string;
  dialogue_blocks: number;
  word_count: number;
  speaking_seconds: number;
  scene_indices: number[];
  dialogue_share_percent: number;
  longest_monologue_words: number;
}

export interface LocationStat {
  name: string;
  scene_count: number;
}

export interface ScriptAnalytics {
  paper_size: PaperSize;
  total_seconds: number;
  formatted_duration_latin: string;
  formatted_duration_fa: string;
  total_pages: number;
  page_eighths_whole: number;
  page_eighths_rem: number;
  formatted_page_eighths_fa: string;
  dialogue_words: number;
  action_words: number;
  total_scenes: number;
  interior_count: number;
  exterior_count: number;
  int_ext_count: number;
  day_count: number;
  night_count: number;
  other_time_count: number;
  characters: CharacterReport[];
  locations: LocationStat[];
}

export interface ZwnjSuggestion {
  start_char: number;
  end_char: number;
  replacement: string;
  rule: "mi_prefix" | "ha_plural" | "tar_comparative" | "heh_ey" | string;
}

export interface HygieneReport {
  yeh_kaf_normalized: number;
  guillemets_converted: number;
  zwnj_inserted: number;
  duplicate_zwnj_collapsed: number;
}

export interface SnapshotMeta {
  id: string;
  label: string;
  created_at_utc: string;
}

export interface PdfExportOptions {
  include_title_page: boolean;
  include_scene_numbers: boolean;
  include_ghost_beats?: boolean;
  batch_recipients?: string[];
}

export type SmartTypeCategory =
  | "scene_intro"
  | "location"
  | "time_of_day"
  | "character"
  | "transition";

export interface ProjectStateDto {
  document: ScriptDocument;
  pagination: PaginationMap;
  preset: LayoutPreset;
  template?: TemplateDefinition;
  file_path: string | null;
  dirty: boolean;
}

export interface DocumentMetaPatch {
  mode?: ScriptMode;
  layout_style?: LayoutStyle;
  font_preset?: string;
  paper_size?: PaperSize;
  title_page?: TitlePage;
  watermark_text?: string | null;
  custom_smart_type?: [string, string][];
  script_direction?: ScriptDirection;
  template_id?: string;
  custom_template?: TemplateDefinition | null;
  notes?: ScriptNote[];
  revisions?: RevisionSet[];
  active_revision_id?: string | null;
  scenes_locked?: boolean;
  tags?: ProductionTag[];
  tag_categories?: TagCategory[] | null;
  continuation_config?: ContinuationConfig | null;
}

export interface SyncResponseDto {
  pagination: PaginationMap;
  preset: LayoutPreset;
  template?: TemplateDefinition;
  dirty: boolean;
}

export interface HygieneResponseDto {
  document: ScriptDocument;
  pagination: PaginationMap;
  preset: LayoutPreset;
  report: HygieneReport;
  dirty: boolean;
}

export interface ExportResultDto {
  path: string;
  byte_len: number;
}

export type DiffStatus = "unchanged" | "added" | "removed" | "modified";

export interface DiffEntry {
  status: DiffStatus;
  kind: ElementKind;
  old_text: string | null;
  new_text: string | null;
  block_id: string | null;
}

export interface DiffReport {
  entries: DiffEntry[];
  added_count: number;
  removed_count: number;
  modified_count: number;
  unchanged_count: number;
}

export interface ZwnjLexiconConfig {
  deny_words: string[];
  custom_joins: string[];
}

export interface FontDiagnosticItem {
  family: string;
  role: "persian" | "latin" | string;
  fallback: string;
}

export interface FontDiagnostics {
  checked_families: string[];
  missing_fonts: FontDiagnosticItem[];
  all_available: boolean;
}

export interface PagePreviewSvg {
  page_index: number;
  total_pages: number;
  width_pt: number;
  height_pt: number;
  svg: string;
}

export interface AutosavePolicy {
  enabled: boolean;
  debounce_ms: number;
  auto_snapshot_interval_min: number;
  max_snapshots: number;
}

export type ShortcutActionId =
  | "commandPalette"
  | "findReplace"
  | "toggleInspector"
  | "addNote"
  | "toggleTypewriter"
  | "runHygiene"
  | "openSettings"
  | "quickPdf"
  | "storeAlternate"
  | "toggleBookmark"
  | "toggleSplitPane"
  | "toggleStoryMap"
  | "openFormatAssistant";

export type SplitPaneMode = "none" | "beat_board" | "index_cards";

export interface AppSettings {
  schema_version: number;
  locale: "fa" | "en";
  theme: "light" | "dark";
  zoom_percent: number;
  show_zwnj_dots: boolean;
  auto_zwnj_enabled: boolean;
  normalize_enabled: boolean;
  typewriter_scroll: boolean;
  daily_word_goal: number;
  default_sprint_minutes: number;
  story_map_open: boolean;
  split_pane_mode: SplitPaneMode;
  split_ratio: number;
  zwnj_lexicon: ZwnjLexiconConfig;
  autosave: AutosavePolicy;
  keybindings: Record<ShortcutActionId, string>;
}

export type FormatIssueSeverity = "warning" | "info";

export interface FormatIssue {
  id: string;
  code:
    | "orphan_character"
    | "empty_scene_heading"
    | "persian_hygiene"
    | "unclosed_parenthetical"
    | "character_spelling_drift"
    | "dense_action_block";
  severity: FormatIssueSeverity;
  block_id: string;
  scene_label: string;
  title_fa: string;
  title_en: string;
  detail_fa: string;
  detail_en: string;
  auto_fixable: boolean;
  suggested_text?: string;
}

export interface FormatLintReport {
  issues: FormatIssue[];
  warning_count: number;
  info_count: number;
  auto_fixable_count: number;
}

export interface DialogueTunerCue {
  block_id: string;
  character_block_id: string;
  scene_heading: string;
  scene_number: string | null;
  page_number: number;
  parenthetical: string | null;
  text: string;
  word_count: number;
}

export interface StoryMapSegment {
  scene_block_id: string;
  scene_index: number;
  scene_number: string | null;
  heading: string;
  act_title: string | null;
  starts_new_act: boolean;
  start_page: number;
  end_page: number;
  line_count: number;
  eighths: number;
  color_tag: string | null;
  omitted: boolean;
}

export interface BreakdownItemSummary {
  label: string;
  category_id: string;
  count: number;
  scenes: string[];
}

export interface BreakdownSceneSummary {
  scene_block_id: string;
  scene_number: string | null;
  scene_heading: string;
  tags: ProductionTag[];
}

export interface BreakdownReport {
  categories: TagCategory[];
  total_tags: number;
  by_scene: BreakdownSceneSummary[];
  by_category: Record<string, BreakdownItemSummary[]>;
}

export type ExportFormat = "pdf" | "fdx" | "docx" | "fountain" | "md";
export type ImportFormat = "fdx" | "fountain" | "docx" | "md";
export type ProjectTemplate = "blank" | "sample_screenplay" | "sample_stage_play";

export interface RecoverySlotInfo {
  slot_id: string;
  file_name: string;
  doc_id: string;
  title: string;
  source_path: string | null;
  saved_at_utc: string;
  block_count: number;
}
