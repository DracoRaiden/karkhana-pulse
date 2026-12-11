# Synthetic Media Fixtures (Manual Capture Guide)

> [!IMPORTANT]
> **Hackathon Compliance (Rule 4):** Every photo and audio clip placed in this directory MUST be synthetic/staged test media containing zero real customer branding, real personal data, or identifiable faces.

Add the following **6 local fixture files** into `agents/fixtures/media/` before running live multimodal tests in Phases 2–3:

## 1. Sample Defect & Document Images (`.jpg`)

| Filename | Purpose | Suggested Staged Shot |
| --- | --- | --- |
| `oil_stain_polo.jpg` | **Scenario 1 (Hero Disruption):** Oil stain on Navy cotton polo shirts (`ORD-402`) triggering `SCRAP` classification + `MAT-01` fabric reorder. | Close-up photo of a dark blue/navy polo shirt or cotton cloth with a clearly visible dark cooking-oil / grease spot on the chest area. |
| `torn_seam_hoodie.jpg` | **Secondary Defect Test:** Reworkable seam tear on grey fleece (`ORD-401`). | Close-up photo of a grey fabric seam or folded sweatshirt edge with a loose thread or small unstitched gap. |
| `handwritten_parchi.jpg` | **Day-0 Bootstrap OCR Test:** Handwritten Urdu/English workshop order slip (*parchi*) for Bedrock multimodal extraction. | Clean photo of a handwritten notebook page listing 2–3 synthetic order codes (`ORD-401`, `ORD-402`), quantities, and deadlines. |

## 2. Sample Urdu / Roman-Urdu Voice Clips (`.webm`, 4–8 seconds each)

| Filename | Scenario | Spoken Urdu Script to Record |
| --- | --- | --- |
| `scenario1_stain.webm` | Scenario 1 (Hero Disruption) | *"Master Tariq ki machine jam ho gayi hai, Order 402 ke pandrah pieces pe oil stain aa gaya hai."* |
| `scenario2_batch_done.webm` | Scenario 2 (Piece-Rate Credit) | *"Order 401 ke chalis hoodies ki stitching Bilal ne complete kar di hai, QC bhej rahe hain."* |
| `scenario3_absent.webm` | Scenario 3 (Worker Absence) | *"Kamran ko tez bukhar hai aaj shift pe nahi aaya, cutting line slow ho gayi hai."* |

### Quick Recording Tip (Windows / Browser)
Record directly via browser `MediaRecorder` (`audio/webm;codecs=opus`) or convert `.m4a`/`.wav` recordings with `ffmpeg`:
```powershell
ffmpeg -i input.m4a -c:a libopus scenario1_stain.webm
```
