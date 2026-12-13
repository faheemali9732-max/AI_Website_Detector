# AI Website Detector — Browser Extension (Chrome & Edge Manifest V3)

Official companion extension for **AI Website Detector** (*Detect. Verify. Protect.*).

## Privacy & Minimal Permissions
- Uses only `activeTab` (inspects the active tab URL when clicked) and `storage` (saves local API preferences).
- Never intercepts browsing history or injects scripts into arbitrary pages.
- Offline structural checks run locally in the browser popup; external deep scans run only after explicit checkbox consent.

## Installation (Google Chrome & Microsoft Edge)
1. Start AI Website Detector locally (`start-project.bat` or backend on `http://localhost:5000` and frontend on `http://localhost:5173`) and sign into your account.
2. Open **Google Chrome** (`chrome://extensions`) or **Microsoft Edge** (`edge://extensions`).
3. Enable **Developer mode**.
4. Click **Load unpacked** and select `D:\Projects\AI_Website_Detector\extension`.
5. Pin **AI Website Detector** to the toolbar and click it on any website tab.
