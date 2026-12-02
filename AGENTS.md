# Instructions for AI agents

These rules are mandatory for every agent working in this repository, whatever tool it runs in.

1. **Before anything else, read [docs/HANDOVER.md](docs/HANDOVER.md) in full.** It maps the whole
   system: what it is, where everything lives, the rules that are fixed and what is still open.
   Do not start by reading the code.

2. **Update `docs/HANDOVER.md` in the same change as the code.** If you change the structure, a rule,
   a flow, a command, a term or the project status, edit the matching section and add a line to its
   change log. Work that changed the code but not the handover file is not finished.

3. **Keep the handover file and the code comments in step.** They share one vocabulary (section 6 of
   the handover file), in English and in Hebrew. Use those terms; do not invent synonyms. A renamed
   concept is renamed in the code, in the comments and in the handover file together.

4. **Write every code comment in two languages**: English first, then Hebrew starting with `עברית:`.
   The exact format is in section 11 of the handover file. When you edit a comment, edit both parts.
   `npm run lint` fails on a comment without a Hebrew part.

5. **Before you say the work is done**, run from `src/`: `npm run lint`, `npm test`, and the build of
   what you touched. Report what you did not verify.

The code is in `src/` (an Nx workspace). Run every command from there.
