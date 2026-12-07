# Notes for AI coding agents

This is the Dal sponsorship proposal tool: an offline Arabic editor that exports A4 sponsorship proposals as PDF through Chrome or Edge.

Before you change anything, read the steering files:

- `.kiro/steering/product.md`: what the tool does, what the team edits, what is locked, the content rules.
- `.kiro/steering/tech.md`: hard constraints (`file://`, no network, classic scripts), fonts, bidi, line spacing, photos, data, tests.
- `.kiro/steering/structure.md`: the folder layout and where to change what.

`README.md` has the maintainer guide and the data schema.

A change is done only when `bash tests/run.sh` exits 0.
