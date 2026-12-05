# SPL team logos

Transparent PNG assets extracted from the supplied `each team image.jpeg` poster with the imagegen skill. The poster is preserved in the workspace root.

| Team ID | Poster logo | Asset |
| --- | --- | --- |
| t1 | Prakash Enterprises | t1-prakash-enterprises.png |
| t2 | Shoyeb XI Banka | t2-shoyeb-xi-banka.png |
| t3 | Alka XI | t3-alka-xi.png |
| t4 | Tiger XI Badwatola | t4-tiger-xi-badwatola.png |
| t5 | NYCC Anarkali | t5-nycc-anarkali.png |
| t6 | Janeradhar — supplied replacement | t6-janeradhar-fighters-v2.jpeg |
| t7 | NCC Warriors | t7-ncc-warriors.png |

Existing team names are retained. Logo paths are supplied by the backend's `src/team-logos.js`; old records gain the appropriate default path without reseeding. The shared `TeamLogo` component uses initials if an image is unavailable.

The Janeradhar logo now uses the supplied `janeradharLogo.jpeg` image directly. The earlier extracted PNG is preserved as a previous version. Janeradhar is displayed first without changing team IDs or auction data.
