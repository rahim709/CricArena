# Player photo assets

- `bowler/`: provided bowler portraits, assigned by exact player name and ID.
- `bowler/unmatched/`: eight original photos whose player identity requires confirmation.
- `batsman/`: reserved for batsman portraits.
- `AR/`: reserved for all-rounder portraits.
- `default-player.svg`: circular cricket-player placeholder for missing photos.

Original image bytes are preserved. Next.js optimizes the portraits when displaying them. Source files originally attached in the workspace root have also been kept.

Player associations are managed in `backend/assets/player-photos.json`. Unmatched photos are not guessed or attached to differently named players. Supabase credentials live only in the ignored backend `.env`.
