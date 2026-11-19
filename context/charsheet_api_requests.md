# char-sheet API requests

> Changes cc needs on the char-sheet side (`F:\proj\char_sheet`). The **user** makes them in the char-sheet project;
> cc never changes char-sheet itself.
>
> When a new request is added here, also note it in char-sheet's memory with its own tool (run on the host, from
> `F:\proj\char_sheet`, inside its dev container `char_sheet_dev`), e.g.
> `memory_write.py --content "cc needs: <change>; details in E:\cc\context\charsheet_api_requests.md" --type task`.
> Check char-sheet's CLAUDE.md for the exact command first, and ask the user before writing there.

Status tags: **[needed]** (not yet in char-sheet), **[done]** (available in char-sheet, with its version).

## Known char-sheet facts (from its notes, 2026-11-19)

- Logins issue `rpgs_` session tokens; passwords are checked only at login (char-sheet v226).
- Login forms have an in-house maths captcha and a login lockout (v226). An API login from cc has to work with that.

## Requests

*(none yet: added when the cc design needs them)*
