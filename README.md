# RnB Calc (web)

Run & Bun damage calculator with run tracking, plus a standalone frag sheet.
Based on SylmarDev/syl-rnb-calc (MIT, see LICENSE.txt).

- `index.html`: the calculator with the Run, Encounters, Frags, Trainers, Matchups, Pokédex and Notes tabs
- `frags.html`: the frag sheet on its own
- `dex/`: the Run & Bun Pokédex, a copy of [May8th1995/RBDex](https://github.com/May8th1995/RBDex) (AGPL-3.0, see dex/LICENSE).
  The only change is hash routing (`dex/#pokemon/bisharp`), so it runs from a subfolder. See dex/SOURCE.txt.

Everything is saved in the browser you use it in (localStorage). To move to another
browser or device: Notes & data, Backup, then restore it there.

The live mGBA link, auto-sync of the save and the stream overlay need the local
exe (RnB-Calc.exe) and are hidden on the web version.
