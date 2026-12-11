# Request from For the Glory: export (and import) the campaign's homemade list

Written 2026-12-02 for the user to build in cc (For the Glory never changes cc). Glory imports cc character files
(`character-creator/character`) into its Hero Hall; a character naming a homemade feat or background (`source:
"Homemade"`) carries only the name. Glory keeps such entries in its own "Homemade" book, and needs their definitions.

## What to add in cc

On the **Homemade** page (DM only): an **Export** button that downloads the campaign's homemade feats and backgrounds
as one JSON file (all of them, shown and hidden, with the `shown` flag), and optionally an **Import** button that reads
the same file back (merge by kind + name; preview first, like the character import).

## File format (suggested)

```json
{
  "format": "character-creator/homemade",
  "version": 1,
  "exportedAt": "2026-12-02T12:00:00.000Z",
  "app": "Character Creator <version>",
  "campaign": {"id": "<campaign id>", "name": "<campaign name>"},
  "feats": [
    {"name": "Lamplighter's Vigil", "category": "O", "prerequisite": "", "minLevel": 1,
     "abilityIncrease": [], "repeatable": false, "benefits": "...", "shown": true, "updatedAt": "..."}
  ],
  "backgrounds": [
    {"name": "Lamplighter", "abilities": ["dex", "wis", "cha"], "skills": ["Perception", "Stealth"],
     "feat": {"name": "Lamplighter's Vigil", "source": "Homemade"}, "tool": "Tinker's Tools",
     "equipment": "...", "description": "...", "shown": true, "updatedAt": "..."}
  ]
}
```

The fields are exactly those `cleanHomebrew` (`server/routes/homebrew.js`) stores, plus `shown` and `updatedAt`, so
the export is the rows' `data_json` as they are. Skills by their display names (as cc stores them); abilities as
`str`...`cha`; categories `O`, `G`, `FS`, `EB`.

## Nice to have
- The character export (`GET /api/characters/:id/export`) could add a `homemade` block with only the homemade feats
  and background that character uses, in the same shapes, so one character file is complete on its own.
