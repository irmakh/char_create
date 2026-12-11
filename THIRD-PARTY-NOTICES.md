# Third-party notices

Character Creator (cc) is licensed under the Business Source License 1.1 (see [LICENSE](LICENSE)).
The components below are **not** covered by that license. Each is the work of its own
authors and is used under the license named here.

## Fonts — SIL Open Font License 1.1

Self-hosted in `public/fonts/` (declared in `public/css/fonts.css`) so the app keeps its
typography offline. The font files are unmodified.

| Font | Files | Copyright |
|---|---|---|
| Atkinson Hyperlegible Next | `atkinson-latin.woff2`, `atkinson-latin-ext.woff2` | Copyright 2020-2024 The Atkinson Hyperlegible Next Project Authors (https://github.com/googlefonts/atkinson-hyperlegible-next) |
| Fraunces | `fraunces-latin.woff2`, `fraunces-latin-ext.woff2` | Copyright 2018 The Fraunces Project Authors (https://github.com/undercasetype/Fraunces) |

The license text, which applies to both:

```
This Font Software is licensed under the SIL Open Font License, Version 1.1.
This license is copied below, and is also available with a FAQ at:
https://openfontlicense.org


-----------------------------------------------------------
SIL OPEN FONT LICENSE Version 1.1 - 26 February 2007
-----------------------------------------------------------

PREAMBLE
The goals of the Open Font License (OFL) are to stimulate worldwide
development of collaborative font projects, to support the font creation
efforts of academic and linguistic communities, and to provide a free and
open framework in which fonts may be shared and improved in partnership
with others.

The OFL allows the licensed fonts to be used, studied, modified and
redistributed freely as long as they are not sold by themselves. The
fonts, including any derivative works, can be bundled, embedded, 
redistributed and/or sold with any software provided that any reserved
names are not used by derivative works. The fonts and derivatives,
however, cannot be released under any other type of license. The
requirement for fonts to remain under this license does not apply
to any document created using the fonts or their derivatives.

DEFINITIONS
"Font Software" refers to the set of files released by the Copyright
Holder(s) under this license and clearly marked as such. This may
include source files, build scripts and documentation.

"Reserved Font Name" refers to any names specified as such after the
copyright statement(s).

"Original Version" refers to the collection of Font Software components as
distributed by the Copyright Holder(s).

"Modified Version" refers to any derivative made by adding to, deleting,
or substituting -- in part or in whole -- any of the components of the
Original Version, by changing formats or by porting the Font Software to a
new environment.

"Author" refers to any designer, engineer, programmer, technical
writer or other person who contributed to the Font Software.

PERMISSION & CONDITIONS
Permission is hereby granted, free of charge, to any person obtaining
a copy of the Font Software, to use, study, copy, merge, embed, modify,
redistribute, and sell modified and unmodified copies of the Font
Software, subject to the following conditions:

1) Neither the Font Software nor any of its individual components,
in Original or Modified Versions, may be sold by itself.

2) Original or Modified Versions of the Font Software may be bundled,
redistributed and/or sold with any software, provided that each copy
contains the above copyright notice and this license. These can be
included either as stand-alone text files, human-readable headers or
in the appropriate machine-readable metadata fields within text or
binary files as long as those fields can be easily viewed by the user.

3) No Modified Version of the Font Software may use the Reserved Font
Name(s) unless explicit written permission is granted by the corresponding
Copyright Holder. This restriction only applies to the primary font name as
presented to the users.

4) The name(s) of the Copyright Holder(s) or the Author(s) of the Font
Software shall not be used to promote, endorse or advertise any
Modified Version, except to acknowledge the contribution(s) of the
Copyright Holder(s) and the Author(s) or with their explicit written
permission.

5) The Font Software, modified or unmodified, in part or in whole,
must be distributed entirely under this license, and must not be
distributed under any other license. The requirement for fonts to
remain under this license does not apply to any document created
using the Font Software.

TERMINATION
This license becomes null and void if any of the above conditions are
not met.

DISCLAIMER
THE FONT SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO ANY WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT
OF COPYRIGHT, PATENT, TRADEMARK, OR OTHER RIGHT. IN NO EVENT SHALL THE
COPYRIGHT HOLDER BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY,
INCLUDING ANY GENERAL, SPECIAL, INDIRECT, INCIDENTAL, OR CONSEQUENTIAL
DAMAGES, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
FROM, OUT OF THE USE OR INABILITY TO USE THE FONT SOFTWARE OR FROM
OTHER DEALINGS IN THE FONT SOFTWARE.
```

## npm dependencies

The server's dependencies are not stored in this repository; `npm ci` fetches them, and
each package carries its own license file in `node_modules/`. At the time of writing the
runtime tree is 111 packages, all under MIT, ISC, BSD-2/3-Clause or Apache-2.0 (some
dual-licensed with one of these).

`better-sqlite3` (MIT) bundles the **SQLite** library, which is in the public domain
(https://sqlite.org/copyright.html).

## Development tools

Not part of the app and not shipped with it: the dev container (`docker/dev/`) uses the
official Node.js Docker image, and the memory tools in `tools/` install Python packages
from `tools/requirements.txt` (each under its own license) and download the
`BAAI/bge-small-en-v1.5` embedding model (MIT) at first use.

## Rules data (5etools)

No rules data is stored in this repository. When a DM imports a book, cc reads it from the
public 5etools repositories (`5etools-mirror-3/5etools-src` and
`TheGiddyLimit/unearthed-arcana`) and stores it only in that installation's own database.
That data remains the property of its owners; cc is for private, non-commercial use.

## Game rules

The rules the app works with (abilities, skills, classes, species, backgrounds, feats,
spells, level advancement) are those of the fifth-edition System Reference Document.

This work includes material from the System Reference Document 5.2 ("SRD 5.2") by Wizards
of the Coast LLC, available at https://www.dndbeyond.com/srd. The SRD 5.2 is licensed under
the Creative Commons Attribution 4.0 International License, available at
https://creativecommons.org/licenses/by/4.0/legalcode.

This project is not affiliated with, endorsed, sponsored or approved by Wizards of the
Coast. Dungeons & Dragons, D&D and D&D Beyond are trademarks of Wizards of the Coast LLC,
named here only to describe compatibility.
