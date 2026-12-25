#import sys: inputs

#let is_doc_rtl = inputs.default_dir == "rtl"

#let to_fa_digits(n) = {
  let map = ("0": "۰", "1": "۱", "2": "۲", "3": "۳", "4": "۴", "5": "۵", "6": "۶", "7": "۷", "8": "۸", "9": "۹")
  str(n).clusters().map(c => map.at(c, default: c)).join()
}

#let watermark = if inputs.watermark_text != "" {
  rotate(
    -35deg,
    text(
      size: 42pt,
      weight: "bold",
      fill: rgb(120, 120, 120, 42),
      inputs.watermark_text,
    ),
  )
} else {
  none
}

#set page(
  width: inputs.page_width_mm * 1mm,
  height: inputs.page_height_mm * 1mm,
  margin: (
    top: inputs.margin_top_mm * 1mm,
    bottom: inputs.margin_bottom_mm * 1mm,
    right: if is_doc_rtl { inputs.margin_inline_start_mm * 1mm } else { inputs.margin_inline_end_mm * 1mm },
    left: if is_doc_rtl { inputs.margin_inline_end_mm * 1mm } else { inputs.margin_inline_start_mm * 1mm },
  ),
  header-ascent: 11mm,
  header: context {
    let p = counter(page).get().first()
    if p >= 1 {
      let label = if is_doc_rtl { to_fa_digits(p) } else { str(p) }
      align(if is_doc_rtl { left } else { right })[
        #text(size: 10pt, label)
      ]
    }
  },
  background: watermark,
)

#set text(
  lang: if is_doc_rtl { "fa" } else { "en" },
  region: if is_doc_rtl { "IR" } else { "US" },
  dir: if is_doc_rtl { rtl } else { ltr },
  font: (inputs.default_font, inputs.default_latin_font, "Vazirmatn", "IBM Plex Sans"),
  size: 12pt,
)

#set par(
  leading: 0.75em,
  spacing: 0.5em,
  justify: false,
)

#let style_for(kind) = {
  inputs.styles.at(kind, default: inputs.styles.at("dialogue"))
}

#let typo_align(align_str, dir_str) = {
  if align_str == "center" {
    center
  } else if align_str == "end" {
    if dir_str == "rtl" { left } else { right }
  } else {
    if dir_str == "rtl" { right } else { left }
  }
}

#let render_spans(item, base_style) = {
  let base_fonts = (base_style.font, base_style.latin_font, "Vazirmatn", "IBM Plex Sans")
  let base_fill = if base_style.muted { luma(95) } else { black }
  if item.spans.len() > 0 {
    let ip = inputs.styles.at("inline_parenthetical")
    let ip_fonts = (ip.font, ip.latin_font, "Vazirmatn", "IBM Plex Sans")
    for sp in item.spans {
      let is_ip = sp.inline_parenthetical
      let sz = if is_ip { ip.size_pt * 1pt } else { base_style.size_pt * 1pt }
      let is_bold = base_style.bold or sp.bold
      let is_italic = base_style.italic or sp.italic or (is_ip and ip.italic)
      let is_underline = base_style.underline or sp.underline
      let fill_c = if is_ip and ip.muted { luma(95) } else { base_fill }
      let fnt = if is_ip { ip_fonts } else { base_fonts }
      let t = text(
        font: fnt,
        size: sz,
        weight: if is_bold { "bold" } else { "regular" },
        style: if is_italic { "italic" } else { "normal" },
        fill: fill_c,
        sp.text,
      )
      let u = if is_underline { underline(t) } else { t }
      if sp.highlight { highlight(u) } else { u }
    }
  } else {
    let t = text(
      font: base_fonts,
      size: base_style.size_pt * 1pt,
      weight: if base_style.bold { "bold" } else { "regular" },
      style: if base_style.italic { "italic" } else { "normal" },
      fill: base_fill,
      item.text,
    )
    if base_style.underline { underline(t) } else { t }
  }
}

#let render_dual_column(lines) = {
  stack(
    dir: ttb,
    spacing: 0.25em,
    ..lines.map(ln => {
      let st = style_for(ln.kind)
      let ln_rtl = ln.dir == "rtl"
      [
        #set text(
          lang: if ln_rtl { "fa" } else { "en" },
          region: if ln_rtl { "IR" } else { "US" },
          dir: if ln_rtl { rtl } else { ltr },
        )
        #if ln.kind == "character" {
          align(center)[#render_spans(ln, st)]
        } else if ln.kind == "parenthetical" {
          pad(right: 4mm, left: 4mm)[#render_spans(ln, st)]
        } else {
          align(typo_align("start", ln.dir))[#render_spans(ln, st)]
        }
      ]
    }),
  )
}

#let render_item(item) = {
  let k = item.kind
  let st = style_for(k)
  let item_rtl = item.dir == "rtl"
  let pad_right = if item_rtl { st.indent_start_mm * 1mm } else { st.indent_end_mm * 1mm }
  let pad_left = if item_rtl { st.indent_end_mm * 1mm } else { st.indent_start_mm * 1mm }

  if k == "dual_dialogue" {
    block(above: 0.55em, below: 0.7em, width: 100%, breakable: false)[
      #grid(
        columns: (1fr, 1fr),
        column-gutter: 6mm,
        render_dual_column(item.dual_col_start),
        render_dual_column(item.dual_col_end),
      )
    ]
  } else if item.is_more_marker {
    block(above: 0.3em, below: 0.3em, width: 100%)[
      #align(center)[#emph(item.text)]
    ]
  } else if k == "ghost_beat" {
    block(
      above: 0.35em,
      below: 0.45em,
      width: 100%,
      inset: (x: 6pt, y: 4pt),
      fill: luma(246),
      stroke: if item_rtl { (right: 1.5pt + luma(160)) } else { (left: 1.5pt + luma(160)) },
    )[
      #set text(
        lang: if item_rtl { "fa" } else { "en" },
        region: if item_rtl { "IR" } else { "US" },
        dir: if item_rtl { rtl } else { ltr },
        size: 9.5pt,
        style: "italic",
        fill: luma(95),
      )
      #align(typo_align("start", item.dir))[#item.text]
    ]
  } else {
    let is_sticky = k == "act_heading" or k == "scene_heading" or k == "character" or k == "parenthetical"
    block(
      above: st.space_before_pt * 1pt,
      below: st.space_after_pt * 1pt,
      width: 100%,
      sticky: is_sticky,
    )[
      #set text(
        lang: if item_rtl { "fa" } else { "en" },
        region: if item_rtl { "IR" } else { "US" },
        dir: if item_rtl { rtl } else { ltr },
      )
      #set par(
        leading: calc.max(0.2, st.line_height_ratio - 1.0) * 1em,
        justify: st.align == "justify",
      )
      #if k == "scene_heading" and inputs.include_scene_numbers and item.scene_number != "" {
        place(right, dx: 12mm)[#strong(item.scene_number)]
        place(left, dx: -12mm)[#strong(item.scene_number)]
      }
      #pad(right: pad_right, left: pad_left)[
        #align(typo_align(st.align, item.dir))[#render_spans(item, st)]
      ]
    ]
  }
}

#let render_page_items(items) = {
  if inputs.dialogue_layout == "inline_hanging_column" {
    let char_st = style_for("character")
    let dial_st = style_for("dialogue")
    let i = 0
    while i < items.len() {
      let item = items.at(i)
      if item.kind == "character" and not item.is_continuation_header {
        let speaker_text = if inputs.speaker_suffix != "" and not item.text.ends-with(inputs.speaker_suffix) {
          item.text + inputs.speaker_suffix
        } else {
          item.text
        }
        let replies = ()
        let j = i + 1
        while j < items.len() {
          let next_item = items.at(j)
          if (next_item.kind == "parenthetical" or next_item.kind == "dialogue") and not next_item.is_more_marker {
            replies.push(next_item)
            j += 1
          } else {
            break
          }
        }
        if replies.len() > 0 {
          let row_dir = replies.at(0).dir
          let row_rtl = row_dir == "rtl"
          let speaker_item = (
            text: speaker_text,
            spans: if inputs.speaker_suffix != "" { () } else { item.spans },
          )
          block(
            above: calc.max(char_st.space_before_pt, dial_st.space_before_pt) * 1pt,
            below: dial_st.space_after_pt * 1pt,
            width: 100%,
          )[
            #set text(
              lang: if row_rtl { "fa" } else { "en" },
              region: if row_rtl { "IR" } else { "US" },
              dir: if row_rtl { rtl } else { ltr },
            )
            #grid(
              columns: (inputs.speaker_col_mm * 1mm, 1fr),
              column-gutter: inputs.speaker_gutter_mm * 1mm,
              align: top,
              [
                #set par(leading: calc.max(0.2, dial_st.line_height_ratio - 1.0) * 1em)
                #align(typo_align(char_st.align, row_dir))[#render_spans(speaker_item, char_st)]
              ],
              stack(
                dir: ttb,
                spacing: 0.25em,
                ..replies.map(r => {
                  let rst = style_for(r.kind)
                  let r_rtl = r.dir == "rtl"
                  [
                    #set text(
                      lang: if r_rtl { "fa" } else { "en" },
                      region: if r_rtl { "IR" } else { "US" },
                      dir: if r_rtl { rtl } else { ltr },
                    )
                    #set par(
                      leading: calc.max(0.2, rst.line_height_ratio - 1.0) * 1em,
                      justify: rst.align == "justify",
                    )
                    #align(typo_align(rst.align, r.dir))[#render_spans(r, rst)]
                  ]
                }),
              ),
            )
          ]
        } else {
          render_item(item)
        }
        i = j
      } else {
        render_item(item)
        i += 1
      }
    }
  } else {
    for item in items {
      render_item(item)
    }
  }
}

#if inputs.has_title_page {
  page(header: none)[
    #let tp = inputs.title_page
    #v(1fr)
    #align(center)[
      #if tp.title != "" [
        #text(size: 24pt, weight: "bold", tp.title)
      ]
      #if tp.subtitle != "" [
        #v(0.8em)
        #text(size: 14pt, tp.subtitle)
      ]
      #if tp.author != "" [
        #v(2em)
        #text(size: 13pt, tp.author)
      ]
      #if tp.adaptor_or_translator != "" [
        #v(0.6em)
        #text(size: 11pt, tp.adaptor_or_translator)
      ]
    ]
    #if tp.cast_list != "" {
      v(1.8em)
      block(width: 100%)[
        #align(if is_doc_rtl { right } else { left })[
          #strong(if is_doc_rtl { "شخصیت‌ها:" } else { "Cast:" })\
          #text(size: 11pt, tp.cast_list)
        ]
      ]
    }
    #if tp.notes != "" {
      v(1.0em)
      block(width: 100%)[
        #align(if is_doc_rtl { right } else { left })[
          #text(size: 10.5pt, fill: luma(80), tp.notes)
        ]
      ]
    }
    #v(1fr)
    #align(if is_doc_rtl { right } else { left })[
      #if tp.contact != "" [#text(size: 10pt, tp.contact)\ ]
      #if tp.draft_date != "" [#text(size: 10pt, tp.draft_date)\ ]
      #if tp.copyright_note != "" [#text(size: 10pt, tp.copyright_note)]
    ]
    #counter(page).update(0)
  ]
}

#render_page_items(inputs.items)
