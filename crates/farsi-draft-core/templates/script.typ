#import sys: inputs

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
    right: inputs.margin_inline_start_mm * 1mm,
    left: inputs.margin_inline_end_mm * 1mm,
  ),
  background: watermark,
)

#set text(
  lang: "fa",
  region: "IR",
  dir: rtl,
  font: (inputs.font_primary, "IBM Plex Sans"),
  size: inputs.body_font_pt * 1pt,
)

#set par(
  leading: (inputs.line_height_ratio - 1.0) * 1em,
  spacing: 0.6em,
  justify: false,
)

#let render_dual_column(lines) = {
  stack(
    dir: ttb,
    spacing: 0.25em,
    ..lines.map(ln => {
      if ln.kind == "character" {
        align(center)[#strong(ln.text)]
      } else if ln.kind == "parenthetical" {
        pad(right: 4mm, left: 4mm)[#text(size: inputs.body_font_pt * 0.92 * 1pt, ln.text)]
      } else {
        align(right)[#ln.text]
      }
    }),
  )
}

#let render_item(item) = {
  let k = item.kind
  if k == "act_heading" {
    block(above: 1.2em, below: 0.8em, width: 100%)[
      #align(center)[#strong(underline(item.text))]
    ]
  } else if k == "scene_heading" {
    block(above: 1.0em, below: 0.45em, width: 100%)[
      #if inputs.include_scene_numbers and item.scene_number != "" {
        place(right, dx: 12mm)[#strong(item.scene_number)]
        place(left, dx: -12mm)[#strong(item.scene_number)]
      }
      #strong(item.text)
    ]
  } else if k == "shot" {
    block(above: 0.8em, below: 0.4em, width: 100%)[#strong(item.text)]
  } else if k == "action" {
    block(above: 0.35em, below: 0.55em, width: 100%)[#item.text]
  } else if k == "stage_direction" {
    block(above: 0.35em, below: 0.55em, width: 100%)[
      #pad(right: inputs.stage_start_mm * 1mm, left: inputs.stage_end_mm * 1mm)[
        #emph(item.text)
      ]
    ]
  } else if k == "transition" {
    block(above: 0.6em, below: 0.8em, width: 100%)[#align(left)[#strong(item.text)]]
  } else if k == "dual_dialogue" {
    block(above: 0.55em, below: 0.7em, width: 100%)[
      #grid(
        columns: (1fr, 1fr),
        column-gutter: 6mm,
        render_dual_column(item.dual_col_start),
        render_dual_column(item.dual_col_end),
      )
    ]
  } else if item.is_more_marker {
    block(above: 0.3em, below: 0.3em, width: 100%)[#align(center)[#emph(item.text)]]
  } else if k == "character" {
    block(above: 0.75em, below: 0.15em, width: 100%)[
      #pad(right: inputs.char_start_mm * 1mm, left: inputs.char_end_mm * 1mm)[
        #align(center)[#strong(item.text)]
      ]
    ]
  } else if k == "parenthetical" {
    block(above: 0.1em, below: 0.1em, width: 100%)[
      #pad(right: inputs.paren_start_mm * 1mm, left: inputs.paren_end_mm * 1mm)[
        #item.text
      ]
    ]
  } else {
    block(above: 0.15em, below: 0.45em, width: 100%)[
      #pad(right: inputs.dial_start_mm * 1mm, left: inputs.dial_end_mm * 1mm)[
        #item.text
      ]
    ]
  }
}

#let render_page_items(items) = {
  if inputs.style_key == "iranian_classic_inline" {
    let i = 0
    while i < items.len() {
      let item = items.at(i)
      if item.kind == "character" {
        let speaker = item.text
        let replies = ()
        let j = i + 1
        while j < items.len() {
          let next_item = items.at(j)
          if (next_item.kind == "parenthetical" or next_item.kind == "dialogue") and not next_item.is_more_marker {
            replies.push(next_item.text)
            j += 1
          } else {
            break
          }
        }
        if replies.len() > 0 {
          block(above: 0.55em, below: 0.45em, width: 100%)[
            #grid(
              columns: (inputs.speaker_col_mm * 1mm, 1fr),
              column-gutter: inputs.speaker_gutter_mm * 1mm,
              align(right)[#strong(speaker)],
              stack(dir: ttb, spacing: 0.25em, ..replies.map(r => align(right)[#r])),
            )
          ]
        } else {
          block(above: 0.55em, below: 0.2em, width: 100%)[#align(right)[#strong(speaker)]]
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
  let tp = inputs.title_page
  v(1fr)
  align(center)[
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
  v(1fr)
  align(right)[
    #if tp.contact != "" [#text(size: 10pt, tp.contact)\ ]
    #if tp.draft_date != "" [#text(size: 10pt, tp.draft_date)\ ]
    #if tp.copyright_note != "" [#text(size: 10pt, tp.copyright_note)]
  ]
  pagebreak()
}

#for (idx, pg) in inputs.pages.enumerate() {
  if idx > 0 {
    pagebreak()
  }
  place(top + left, dy: -11mm)[
    #text(size: 10pt, pg.page_num_fa)
  ]
  render_page_items(pg.items)
}
