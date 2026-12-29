# v56 interface measurement (390×844, headless Chrome)

Before = main v55 (`175a459`), after = this branch. Empty state,
five screens, screenshots before/after per screen held locally
(PNG cannot go through snapshot push); raw numbers in
`docs/v56-screenshots/before-measure.json` and
`after-measure.json`.

| Condition | Before | After |
|---|---|---|
| Buttons under fixed bars at max scroll (5 screens) | 0 | 0 |
| Bottom padding | fixed 152px | measured from bars: 168px full composer, 152px while question compacts it |
| Composer during question | visible full, covers options | one compact line (52px, textarea/buttons 44px) during question, quick capture works, full 58px returns after |
| Browser confirm/prompt/alert | 9 call sites | 0; internal dialog, cancel/success/failure toast in every path |
| Contrast, every fg/bg pair | min 3.20:1 (faint) | min 5.15:1 |
| Keyboard focus | composer outline removed, summary UA only | 3px solid blue on composer and summary (measured computed style) |
| Horizontal scrollers | chips had edge fade, composer types none | chips + composer types edge fade; no other horizontal overflow found |
| Arabic content font | body 14px, muted 12.5px | body/muted/options/descriptions 15px; labels/meta 13px, dock 11px |
| Tests | 728/728 | 735/735, negation kit 12/12, quarantine guards in suite |
| Console errors | 0 | 0 |

Not measured: real iPhone/Safari, safe-area inset on device,
keyboard-open layout. Version `v56` only in `version.js`;
cache `pli-v56` derived in `sw.js` (unchanged file).
`core.js` and `questions.js` untouched.

Dialog texts, declared in full (vs main v55): dialog messages
themselves unchanged. Added user-facing strings, all required
because a browser dialog brings its own buttons: «تم» (default
confirm label, also delete), «إلغاء» (cancel, every dialog),
«امحُ كل شيء» (reset confirm label; already the reset button's
words), «تصحيح» and «تغيّر حقيقي في حياتك» (correction choice
buttons), and cancel toast «لم يتغير شيء.». Removed one
sentence: «موافق = تصحيح، إلغاء = تغيّر حقيقي في حياتك.»
(the old confirm's explanation of its own buttons, replaced
by the two labelled buttons above). No other user-facing text
added or removed in v56.

Compact-composer re-measure (390×844, headless Chrome, empty
state): five screens with question open on يومي and again with
no question — zero visible buttons under the two bars at max
scroll in both states (closed-fold contents excluded via
checkVisibility). يومي with question: composer block 52px,
top 722, padding-bottom 152px; without question and on the
other four screens: composer 58px, padding 168px. Functional:
typed «جملة قياس وقت السؤال» during the question, sent,
toast «حفظته كما هو…», and the sentence appears in ذاكرتي.
Contrast unchanged (no colour touched): min 5.15:1. Body font
15px, focus outline 3px solid. Screenshots held locally:
after-compact-question.png, after-compact-tools-end.png.
