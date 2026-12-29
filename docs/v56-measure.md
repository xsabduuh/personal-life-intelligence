# v56 interface measurement (390×844, headless Chrome)

Before = main v55 (`175a459`), after = this branch. Empty state,
five screens, screenshots before/after per screen held locally
(PNG cannot go through snapshot push); raw numbers in
`docs/v56-screenshots/before-measure.json` and
`after-measure.json`.

| Condition | Before | After |
|---|---|---|
| Buttons under fixed bars at max scroll (5 screens) | 0 | 0 |
| Bottom padding | fixed 152px | measured from bars: 168px, 94px while question hides composer |
| Composer during question | visible, covers options | `display:none` during question, returns on other screens |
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
`core.js` and `questions.js` untouched. No user-facing text
changed except dialog button labels reusing existing app words
(تم / إلغاء / امحُ كل شيء / تصحيح / تغيّر حقيقي في حياتك) and
the cancel toast «لم يتغير شيء.».
