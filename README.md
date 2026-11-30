# NudiCare
Voice-first visit logging and follow-up reminders for ASHA workers, starting with Kannada.
It structures what the worker says and sets reminders. It never diagnoses or advises treatment.

**Live demo (works in Chrome):** https://tanushri-0407.github.io/NudiCare/

## Run
    docker compose up
Open http://localhost:3000 in Chrome. No keys or .env needed.

## Notes
- Speech uses the browser Web Speech API (kn-IN). Recognition needs internet; saving works offline and syncs later (simulated).
- Extraction is rule-based, so it works with no AI key.
- Data is stored in the browser's localStorage. Follow-ups start with mock data.
