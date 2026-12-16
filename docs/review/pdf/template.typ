// Pandoc template for the game review method (docs/review/game-review-method*.md), built by
// build.sh with pandoc and Typst. Metadata comes from the Markdown's front matter: title,
// subtitle, project, kind, docid, version, method, date, status, audience, lang.

#let lang = "$if(lang)$$lang$$else$en$endif$"
#let fr = lang == "fr"
#let say(en, french) = if fr { french } else { en }

#let ink = rgb("#1b1b1b")
#let muted = rgb("#5e5e5e")
#let hair = rgb("#c8c8c8")
#let mark = rgb("#8a1c1c")

// What pandoc's Typst writer expects.
#let horizontalrule = line(length: 100%, stroke: 0.5pt + hair)
#let horizontalRule = horizontalrule
#let divider = horizontalrule
#set terms(hanging-indent: 1.5em)
$if(highlighting-definitions)$
$highlighting-definitions$
$endif$

#set document(title: [$title$], author: "$project$")
#set page(
  paper: "a4",
  margin: (x: 2.4cm, top: 2.7cm, bottom: 2.5cm),
  header: context {
    if here().page() > 1 {
      set text(size: 8.5pt, fill: muted)
      grid(columns: (1fr, auto), [$project$ · $title$], [$docid$ · v$version$])
      v(-5pt)
      line(length: 100%, stroke: 0.4pt + hair)
    }
  },
  footer: context {
    if here().page() > 1 {
      set text(size: 8.5pt, fill: muted)
      align(center, [#counter(page).display() / #counter(page).final().first()])
    }
  },
)
#set text(font: "Libertinus Serif", size: 10.5pt, lang: lang, fill: ink, hyphenate: true)
#set par(justify: true, leading: 0.62em, spacing: 0.95em)
#show math.equation: set text(font: "New Computer Modern Math")
#show raw: set text(font: "DejaVu Sans Mono", size: 0.8em)
#show raw.where(block: true): it => block(
  width: 100%,
  fill: luma(245),
  inset: (x: 9pt, y: 8pt),
  radius: 2pt,
  stroke: (left: 1.5pt + hair),
  it,
)
#show link: set text(fill: rgb("#1f3f6e"))
#set list(indent: 0.6em, body-indent: 0.5em)
#set enum(indent: 0.6em, body-indent: 0.5em)

// Sections: each top-level one opens a page, under a rule.
#show heading: set par(justify: false)
#show heading.where(level: 1): it => {
  pagebreak(weak: true)
  v(0.4em)
  block(below: 0.35em, text(size: 18pt, weight: "bold", it.body))
  line(length: 100%, stroke: 1.2pt + ink)
  v(0.9em)
}
#show heading.where(level: 2): it => block(above: 1.6em, below: 0.8em, text(size: 12.5pt, weight: "bold", it.body))
#show heading.where(level: 3): it => block(above: 1.2em, below: 0.6em, text(size: 11pt, style: "italic", it.body))

// Tables: a heavy rule on top, a rule under the header, hairlines between rows; they may cross pages.
#show figure: set block(breakable: true, above: 1.2em, below: 1.2em)
#set table(
  inset: (x: 6pt, y: 5pt),
  stroke: (x, y) => (top: if y == 0 { 1pt + ink } else { 0.3pt + hair }, bottom: 0.3pt + hair),
)
#set table.hline(stroke: 0.7pt + ink)
#show table: set text(size: 9.3pt)
#show table: set align(start)
#show table: set par(justify: false, leading: 0.5em)
#show table.cell.where(y: 0): set text(weight: "bold")

// Title page.
#page(header: none, footer: none)[
  #set par(justify: false)
  #text(size: 9.5pt, weight: "bold", tracking: 0.14em)[#upper[$project$]]
  #h(1fr)
  #text(size: 9.5pt, fill: muted, tracking: 0.08em)[#upper[$kind$]]
  #v(0.3cm)
  #line(length: 100%, stroke: 0.6pt + ink)
  #v(1fr)
  #text(size: 9.5pt, fill: mark, weight: "bold", tracking: 0.1em)[$docid$]
  #v(0.25cm)
  #text(size: 32pt, weight: "bold")[$title$]
  #v(0.2cm)
  #text(size: 15pt, style: "italic", fill: muted)[$subtitle$]
  #v(0.7cm)
  #line(length: 100%, stroke: 2pt + ink)
  #v(1fr)
  #set text(size: 10pt)
  #grid(
    columns: (auto, 1fr),
    column-gutter: 1.4em,
    row-gutter: 0.75em,
    text(fill: muted, say("Document", "Document")), [$docid$],
    text(fill: muted, say("Version", "Version")), [$version$],
    text(fill: muted, say("Method", "Méthode")), raw("$method$"),
    text(fill: muted, say("Date", "Date")), [$date$],
    text(fill: muted, say("Status", "Statut")), [$status$],
    text(fill: muted, say("Audience", "Public")), [$audience$],
  )
  #v(1.2cm)
  #line(length: 100%, stroke: 0.4pt + hair)
  #v(0.2cm)
  #text(size: 8.5pt, fill: muted)[#say(
    "Built from the Markdown source in the project repository with pandoc and Typst; the source is the reference.",
    "Produit à partir de la source Markdown du dépôt du projet avec pandoc et Typst ; la source fait foi.",
  )]
]

// Contents.
#show outline.entry.where(level: 1): set text(weight: "bold")
#show outline.entry.where(level: 1): set block(above: 0.9em)
#outline(title: say("Contents", "Sommaire"), depth: 2, indent: 1.4em)

$body$
