# Changelog

All releases, newest first. Each entry is dated and numbered by `version` in `args/app.yaml`.

## 0.9.2 (2026-12-11)

- Fixed: players saw the DM's "+ Character slot" button on the Characters page, and on phones the "Add a character slot" form showed open below the list. Both are for the DM only again, and a closed window never shows on phones any more.

## 0.9.1 (2026-12-11)

- Phones: in Books, the list of books to import no longer draws entries on top of each other.
- Phones: the Books and Campaign logins tables show each row as a small card, so the buttons are no longer cut off.
- Drop-down lists show their text centred instead of at the top of the box.
- Phones: the level up bottom bar stays on one line and only says how many choices are left; the choices-left button at the top still jumps to the first one.

## 0.9.0 (2026-12-11)

- **New look (design A, "Lamplit") on every screen except the print sheet.** Deep ink background, amber for choices and actions, a left sidebar on computers (Characters, and for the DM Books, Homemade, Campaign settings, plus Campaign logins for the admin) with the account menu at the bottom, and a bottom tab bar on phones. Theme and size are in the account menu. All 21 themes and 6 sizes still work.
- **Characters:** a banner says how many characters need you, with filters (needs you, ready to level up, empty slots) and search. Each card shows one status pill and the one next step ("Level up to 5", "Review and send"…).
- **Creation wizard:** a step rail shows which steps are done, need a choice, or no longer fit after a change, for example skills from the old class after a class change. An "Issues to fix" list jumps straight to the field and highlights it; J and K move between issues. Option cards can be filtered and searched, and up to three compared side by side, with a details panel showing what the choice puts on your sheet. The draft is kept on the device, with "Start from the saved build" or "Start again". Save is enabled once nothing is missing.
- **Level up:** choose the class at the top, with "+ Another class" for multiclassing. "You get automatically" lists hit points and new features. Each choice is a panel marked done or still to choose. A side panel shows before → after, and the bottom bar shows how many choices are left, with "Review level N".
- **Character screen:** a new header with "Level up to N" and "Send to char-sheet". Tabs: Sheet, Changes (with a count), In char-sheet, Backups, Pictures. The Send confirmation shows a "In char-sheet now → After sending" table and that a full backup is made first.
- **Books:** imported books as a table. The admin checks 5etools, ticks several books and imports them in one go, with a progress card.
- **Campaign settings:** hit points as a segmented choice, ability methods and books as check chips, options as switches. The save bar names what changed; "Review and save" shows each change before saving.
- **Homemade:** three panes: the list, with items that still need details marked; the editor; and "How players see it". Missing fields are named before saving.
- **Sign-in:** a new split page; Player, DM and Admin, the quick check and the first-password form work as before. **Campaign logins** is now a table.
- **A confirmation window now appears before every change** that did not have one, or that used the browser's own box: importing or removing a book, saving campaign settings, adding, saving or deleting homemade items, opening or closing campaign logins, and confirming a character downloaded from char-sheet.
- Fixed: "null" could appear as text on the screen that confirms a character downloaded from char-sheet.
- Server: a new check of a wizard draft that saves nothing, sidebar counts for Books and Homemade, and more class and species details for the option cards.

## 0.8.0 (2026-12-11)

- **Level 1 class features are now written on new characters.** Before, the creation wizard left them out, for example the Sorcerer's Innate Sorcery or the Wizard's Arcane Recovery. They now appear like the features of later levels ("Sorcerer 1: Innate Sorcery"), and Send puts them on the char-sheet sheet.
- **New wizard step "Class features"** right after Class. It lists what your class gives at level 1, with the rules text, and asks for the choices those features need: the Cleric's Divine Order (Protector or Thaumaturge), the Druid's Primal Order (Magician or Warden), and the Warlock's first Eldritch Invocation (only the ones a level 1 Warlock can take). Fighting Style and Weapon Mastery moved to this step. The choice is written on the feature ("Cleric 1: Divine Order (Protector)"). Protector and Warden add their armor and weapon training. Thaumaturge and Magician allow one more cantrip in the Spells step.
- **Add missing features** for characters built before this. The character screen shows the class features a character should have but doesn't. If a choice is still open (such as Divine Order), it asks for it, including the extra cantrip for Thaumaturge or Magician. A confirmation window shows the changes first. Only Character Creator's copy changes; Send then puts the features on the sheet. Characters downloaded from char-sheet are left alone, because their earlier features are in the sheet's own text.
- Level-ups no longer write a feature's options as features of their own. They now follow the class's own feature list.

## 0.7.0 (2026-12-08)

- **Start over from level 1.** A character's ⋯ menu on the Characters page has a new item, "Start over from level 1". It builds a new level 1 character in the same slot with the creation wizard, starting from an empty draft. Before saving, Character Creator takes a full backup of the old character: its own copy, the char-sheet sheet and the pictures. The DM can restore that backup from Backups on the character screen. The next Send to char-sheet replaces the old character there. Class, level, scores, max HP, skills, feats, features and spells become the new ones, and current HP is lowered to the new max HP if it was higher. Items, coins, notes and pictures stay as they are.
- The DM can always start a character over. A new campaign setting, "Players may start over from level 1" (off by default), lets players start their own characters over too.

## 0.6.0 (2026-12-06)

- Unearthed Arcana playtests can now be imported. On the Books page, "Check 5etools for books" also lists the 2024-rules Unearthed Arcana documents, marked "Unearthed Arcana (playtest)", for example *Unearthed Arcana 2026: Villainous Options Update* with the Demonic Sorcery sorcerer subclass. Import one like a book, then allow it in Campaign settings. Its subclasses, feats, species and spells then show up in creation and level-up.
- Playtest material may change or never be printed.

## 0.5.0 (2026-11-21)

- Character Creator can now be installed as an app from the browser. On Android and desktop Chrome or Edge, use "Install app"; on iPhone and iPad, Safari's Share → Add to Home Screen. It opens in its own window with the Character Creator icon (the die from the header). Nothing is kept on the device: it needs a connection, as in the browser.
- Browser tabs now show the same die icon.

## 0.4.0 (2026-11-21)

- Languages are now chosen, not typed:
  - **Creation:** Common plus two standard languages. A new campaign setting, "Rare languages at creation" (off by default), lets players pick rare ones too.
  - **Classes:** Rogues learn Thieves' Cant plus one language of their choice. Druids learn Druidic. Rangers choose two languages at level 2. Both also apply when multiclassing into the class.
  - **Feats:** Cult of the Dragon Initiate gives Draconic, or another language if you know it already. Harper Agent gives Thieves' Cant.
  - Every language choice is required.
- Confirm screen for characters downloaded from char-sheet: a new Languages panel shows the sheet's languages matched to the books. Languages the books don't have stay as written. You can remove or add languages before confirming.
- Feats that change numbers on the sheet now apply:
  - **Armor and weapon training:** Lightly, Moderately and Heavily Armored add armor training, and the feats that need it are then offered. Martial Weapon Training adds Martial weapons and Tavern Brawler adds improvised weapons.
  - **Speed:** Speedy +10 ft, Boon of Speed +30 ft, Transmuted Anatomy +5 ft.
  - **Hit points:** Boon of Fortitude +40.
  - **Weapon Master:** asks for one more kind of weapon to master, from the weapons you are proficient with.
  - **Boon of Terror:** proficiency and Expertise in Intimidation.
  - **Adept feats (Abjuration, Evocation, Illusion Adept…):** their spells are always prepared once you have spell slots of that level. Later level ups add the rest.
- The level-up preview also lists new languages, armor training and weapon proficiencies.
- Choice chips on the level-up page now have spacing between them.

## 0.3.0 (2026-11-21)

- Level up: every choice is now required, new cantrips and spells included. Apply level up stays off until all of them are made. If the class list has fewer spells left than the level gives, choosing those is enough.
- Spell picker: with no level filter, spells are listed under a heading for each level, highest level first and cantrips last.
- Undo level up: the last level up can be undone. This works while it is not sent to char-sheet and the character has not changed since. The button is in the message after the level up and on the character screen, and it can go back one level at a time. char-sheet is not touched.

## 0.2.3 (2026-11-20)

- Fixed: a blank spell row on a char-sheet sheet (a spell with no name yet) broke things. Character Creator read it as a spell with no name, so level up showed an empty spell, Send failed, and the changes listed "Spell: undefined → not in Character Creator". Blank rows are now left to char-sheet: never read, compared or removed by a Send. Copies that already hold such a spell are cleaned at the next sync.

## 0.2.2 (2026-11-20)

- Print is back on phones: on the character screen it is in the account menu (the round button at the top right).

## 0.2.1 (2026-11-20)

- Confirming a character downloaded from char-sheet (before its first level up) now includes the species: choose the lineage (the sheet's, such as "Elf (Wood Elf)", is preselected and its wording kept) and check the speed (the sheet's, or the lineage's own, such as 35 ft for a Wood Elf). A species with lineages needs one chosen before confirming.
- Fixed: a Send could drop a species lineage and its speed. A character downloaded before Character Creator read lineages ("Elf (Wood Elf)") had only "Elf" in Character Creator, so Send would have written "Elf" and 30 ft over char-sheet's "Elf (Wood Elf)" and 35 ft. Character Creator now fills in the lineage from char-sheet when its copy has none (at the next sync, also when there are unsent changes) and never overwrites it.
- Fixed: lineages that set their own speed now get it. A 2024 Wood Elf has 35 ft (from the book data), in the creation wizard and for existing characters whose speed was still the species' 30 ft (plus Monk or Barbarian speed). Such a corrected speed shows as a change to send.

## 0.2.0 (2026-11-20)

- Made for phones first. On a phone the header is one line (the page's name, the theme button and a round account button with Sign out), and the DM's pages are a tab bar at the bottom of the screen: Characters, Books, Homemade, Settings. Wider screens keep the header as it was.
- Character screen: four tabs that stay at the top while you scroll (Character, char-sheet, Backups, Pictures), with the **Send** button at their end whenever there is something to send. The changes panel lists the first five changes (Show all for the rest) with a "Send 4 changes" button; the separate Send section is gone. Backups moved into their own tab. Send, Restore and Delete open a confirmation window that rises from the bottom on a phone.
- Level up: a bar at the bottom of the screen shows the result (level, class, HP) and what is still to choose, and Apply level up works only once every choice is made.
- Creation wizard on a phone: one line with the step and a thin progress bar instead of the ten-step list ("All steps" opens it), and Back / Next stay at the bottom.
- Campaign settings: switches for on/off settings, round buttons for the HP method, and a Save bar that appears only when something changed (with Undo). Leaving with unsaved changes asks first.
- Characters list: chips count what needs attention ("1 not sent", "2 different from char-sheet") and show only those characters when tapped. Each card has one main button and Level up; rarer actions (Download from char-sheet, Backups, Edit the build, Upload a backup file) are under ⋯. Empty slots show a + instead of a dash.
- Results show as a short message at the bottom of the screen ("Saved", "Sent to char-sheet"), and an error scrolls into view, so a tap never seems to do nothing.
- Sign-in: the theme button no longer covers the form, the captcha answer sits next to its picture with the number keypad, and the last campaign, role and character are remembered on this device (never the password).
- Shorter help texts, with "How this works" for the details. Fixed: at the largest UI sizes, character cards and option lists no longer push the page wider than a phone screen.

## 0.1.0 (2026-11-20)

- 2026-11-20: More 2024 rules worked out. Tough (+2 HP per level), Dwarven Toughness (+1 per level) and Draconic Sorcery (+1 per Sorcerer level) add their hit points, also on later levels; Alert adds the proficiency bonus to initiative; Monk and Barbarian speed rises with their levels. Fighters (and other classes with it) choose a **Fighting Style** and their **Weapon Mastery** weapons in the creation wizard and on level up; the weapons and their mastery property go to the sheet's features. Level up offers only feats the character qualifies for (level, ability scores, spellcasting, armor training, features), adds Origin and Fighting Style feats at ASI levels and the Epic Boon at 19, gives a new class's armor and weapon training when multiclassing, and lets you **replace a cantrip or a spell** you know. Subclasses in multiclass sheets are matched by name. The level-up preview lists the new weapons, replaced spells, speed and initiative.

- 2026-11-20: Pictures come straight from char-sheet. The character screen shows them from char-sheet's own files; Character Creator no longer copies or stores pictures. Backups list a character's pictures but do not hold them, restoring or uploading a backup no longer changes char-sheet's pictures, and backup files carry no pictures (an older file's pictures are ignored). Needs `CHARSHEET_PUBLIC_URL` (production: https://dnd.kimse.me) in the server's .env.
- 2026-11-20: Books are imported and removed by the admin only (a book is shared by every campaign); DMs see the list and choose in Campaign settings which books their campaign allows. A removed book also leaves every campaign's settings, so they can still be saved.
- 2026-11-20: Smaller fixes. Save buttons work once per tap (no duplicate character slots, homemade items or settings saves). The confirm window starts on Cancel. "Download backup file" shows an error instead of saving one as the file. The after-restore note shows once, and the page no longer jumps on live updates. Level up shows an error with Try again when spells cannot load. When char-sheet ends a session (a restart), Character Creator signs the person out with a message. A cookie from another kimse.me site can no longer break every page. A damaged backup file is refused, and a damaged stored copy no longer breaks the Characters list. Rules: Eldritch Knight and Arcane Trickster get the right spell levels (2nd at 7, 3rd at 13, 4th at 19); a score above 20 no longer blocks raising other scores; Resilient makes its saving throw proficient. Updated packages with security fixes (compression 1.8.2, qs), and Node 22.12 or newer is required.
- 2026-11-20: Data safety. Changes to one character now happen one at a time, so a Send, a level up or an update from char-sheet can no longer undo each other, and a second tap on Apply level up no longer adds a second level. When char-sheet shows another level, class or subclass, Character Creator keeps a backup of its own copy before taking char-sheet's (and changes nothing when that backup cannot be taken). Reading a char-sheet sheet now keeps speed ("35 ft"), multiclass hit dice, initiative bonuses, the species version ("Elf (Wood Lineage)") and the armor, weapon and tool lists. Save and skill numbers that differ from the rules (feats, items, Jack of All Trades) are kept as bonuses, so they stay the same after a Send and move with the proficiency bonus. Updates from char-sheet take every value that is compared, so a Send no longer reverts them. Send plans from the backup it takes, links spells to char-sheet's library only after that backup, refuses a download whose details are not confirmed yet, and notices a player's edit made during a Send. The backup a restore is waiting to send cannot be deleted. Character Creator copies its database before an upgrade (the last five copies are kept).
- 2026-11-20: Fixed values shown as different although they are the same: speed "30 ft" and 30, an empty base speed in char-sheet, Windows line breaks or spaces at line ends in text, a typographic minus (−1), and differently spaced lists ("Light,Medium"). A speed that really differs is written in the sheet's own style ("35 ft"). The Character Creator tab now uses exactly the same layout as the char-sheet sheet tab (Character Creator's values as a Send would write them), and every value that differs is marked on both tabs; level ups and the raw data follow below.
- 2026-11-20: Hit points: only max HP is compared and sent. Current HP is char-sheet's alone (it changes in play): a Send never changes it (it is only filled in on an empty sheet), and the Character Creator tab shows Max HP.
- 2026-11-20: "In sync" now means really the same. Character Creator compares every value it holds with the char-sheet sheet: name, class, level, species, background, ability scores, max HP, proficiency bonus, hit dice, speed, initiative, saves, skills and expertise (with their numbers), proficiencies, feats, features, spells and their prepared boxes, and the story. It says **In sync** only when nothing differs; otherwise **Changed here · not sent yet** or **Different from char-sheet**, with how many values differ, and the character screen lists each one (char-sheet now → Character Creator). **Send to char-sheet** now writes Character Creator's values exactly instead of adding level-up gains on top of what the sheet had, so afterwards both are the same (this also goes for an uploaded backup file, once sent). char-sheet's own things (current and temporary HP, items, coins, notes, armor class) are not Character Creator's and stay as they are. An initiative bonus such as Alert's, taken from the sheet, is kept through level ups.
- 2026-11-20: Fixed: the Level up page (and the creation wizard) showed only an empty page after the previous update, because of a typing error in the page's script. A new check now tests that every page script loads.
- 2026-11-20: Redesigned character screen, made for phones first. A header card (portrait, name, summary, status, last sent and downloaded) is followed by a **Not sent to char-sheet yet** panel listing every change value by value (Level 1 → 2, Max HP 8 → 14, new feats, features, spells, skills), with what Send will write. Stats and ability scores are tiles (three across on a phone, six on a wider screen) instead of wide tables; changed values are marked with an accent and "was …"; new feats, features, spells, skills and level ups are marked "not sent". Skills and spells are chips, items and feats are stacked rows, and the tabs stay at the top while you scroll. Nothing scrolls sideways on a phone.
- 2026-11-20: Campaign logins for the admin. Sign in as **Admin** with char-sheet's admin password, then **Campaign logins** lists every campaign with how many people are signed in. **Close logins** signs the campaign's DM and players out at once (their open pages go to the sign-in page with the reason) and refuses their sign-ins until you **Open logins** again; the sign-in page marks the campaign "(logins closed)". The admin can still sign in to a closed campaign and work in it freely, and can move between campaigns. char-sheet itself is not affected.
- 2026-11-20: Fewer, clearer backups. A backup is now taken automatically **only before a Send to char-sheet** (and the DM can still take one by hand). Building, levelling up, confirming details, downloading, updates from char-sheet, restoring and uploading no longer take one. Instead, Download from char-sheet, Restore and Upload backup file say plainly when changes not sent to char-sheet will be lost, before anything changes. Everything about backups is now in one **Backups** section on the character screen: the list of backups (View, Restore, Delete, Take a backup now) and **Download backup file** / **Upload backup file** (formerly Export / Import). The separate History page is gone (old links open the Backups section), and cards keep only View, Edit, Level up and Download from char-sheet. Backups taken automatically before this change are kept and marked "older automatic".
- 2026-11-20: The **Send to char-sheet** button now lives only on the character screen, below the character; character cards no longer have it. A card with unsent changes shows **View & send**, and the character screen has a "Go to Send to char-sheet" shortcut at the top.
- 2026-11-20: char-sheet changes only with the **Send to char-sheet** button. Building, levelling up, restoring a version and importing a file now change only Character Creator. The wizard's "Save and send" and level up's "Apply and update char-sheet" are gone, and so is History's "Restore everything": a restore (or an import) is now followed by Send to char-sheet, which puts the whole sheet and pictures of that moment back. Every character card shows when it was last sent to char-sheet and last downloaded from it (by the button, or automatically when char-sheet changed).
- 2026-11-20: New character screen (**View** on a card, **View whole character** in History). It shows the whole character now or as any History version saved it, in three tabs: the Character Creator copy (classes, scores, proficiencies, feats, features, spells, level ups, story and all raw data), the char-sheet sheet (stats, skills, items, spells, text and every field) and the pictures, portrait included. The DM can switch between now and any version.
- 2026-11-20: Live sync with char-sheet. The Character Creator server now stays connected to char-sheet's live channel for every campaign someone is signed in to. When a character is changed in char-sheet, Character Creator updates its copy straight away (backup first), and open pages update by themselves: the characters list reloads, and a character's page shows a notice with a Reload button, so choices you are making are never lost. Changes Character Creator writes itself are not pulled back.
- 2026-11-20: Complete backups only. Every version now holds the Character Creator copy and the whole char-sheet record: the character's name, every sheet field and its pictures and portrait. Pictures are stored once, however many versions have them. If char-sheet cannot be read completely, the change is refused with a message ("could not take a complete backup… nothing was changed") instead of saving half a backup. "Restore everything" and the send after a copy-only restore also put the pictures back. Exports include the pictures, and importing such a file brings them back. Versions saved before this are kept, labelled "Incomplete", and can only restore the Character Creator copy.
- 2026-11-20: Feat descriptions while choosing. The chosen feat's rules text (or a homemade feat's Benefits) shows under the feat list in the creation wizard (species origin feat, and the background's feat) and in level up. A "Read all feats" list lets you open any feat on offer to read it and choose it from there.
- 2026-11-20: Creation wizard: a new "Origin feat" step for the choices a background or origin feat asks for. That covers tools (Crafter, Musician, a background's artisan tool, instrument or gaming set), Skilled's three skills or tools, and Magic Initiate's spell list, spellcasting ability, two cantrips and one level 1 spell. Rogues choose their two level-1 Expertise skills in the Skills step. Level up: a feat's tools (Chef, Poisoner) and spells (Fey-Touched, Telekinetic…) are added too. Feat spells go to char-sheet always prepared with the feat as their source; a spell the feat lets you cast without a slot gets one use per Long Rest. New tools are added to the sheet's tool text.
- 2026-11-20: Sends to char-sheet now write only the changed fields, using char-sheet's partial save. char-sheet then tells every open copy of the sheet which fields changed, and those copies reload them straight away, so an open sheet no longer saves its old values back over cc's change.

- 2026-11-20: Spells sent to char-sheet are built and linked with char-sheet's own spell code: linked spells take the library's name, book, text, casting time, range, components and duration like char-sheet's own linking; prepared, notes and source stay; spells on the class list get the class as source, subclass spells the subclass (always prepared).
- 2026-11-19: First working version: sign-in with char-sheet passwords, characters list and DM character slots,
  2024 book import from 5etools, campaign settings, homemade feats and backgrounds, the creation wizard, level up,
  sending characters to and downloading them from char-sheet, and char-sheet's theme and size picker.
- 2026-11-19: Project initialized (GOTCHA framework layout, dev container, memory tools). No app yet.
