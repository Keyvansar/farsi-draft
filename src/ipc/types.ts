// 1:1 TypeScript mirror of Rust serde schemas in `crates/farsi-draft-core` and `src-tauri/src/commands.rs`.

export type ScriptMode = "screenplay" | "stage_play";

export type LayoutStyle = "final_draft_rtl_block" | "iranian_classic_inline";

export type PaperSize = "a4" | "letter";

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
  | "shot";

export type TextAlign = "start" | "center" | "end";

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
}

export interface SyncResponseDto {
  pagination: PaginationMap;
  preset: LayoutPreset;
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

export type ExportFormat = "pdf" | "fdx" | "docx" | "fountain" | "md";
export type ImportFormat = "fdx" | "fountain" | "docx" | "md";
export type ProjectTemplate = "blank" | "sample_screenplay" | "sample_stage_play";
