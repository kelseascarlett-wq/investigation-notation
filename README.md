# Investigation Notation

[View the live visualization](https://kelseascarlett-wq.github.io/investigation-notation/)

A small time-based visualization of a corporate-entity verification process, updated through November 30, 2026.

## Encodings

- Horizontal position represents actual elapsed time from 6:30 AM to 11:58 AM.
- Vertical position and stable color represent an analytical emotion category.
- Circle size represents the recorded intensity from 1 to 5.
- Redirect and completion decisions are annotated separately.
- The decision path follows the source and scope changes through the notebook audit and deferred Rotenberg case.
- The verification-episode scatterplot uses recorded active minutes on the x-axis and resolved identity claims on the y-axis. It includes the completed Bahamas and United Kingdom tasks; New York is excluded because no verification test was conducted.

The emotion categories organize the original descriptions for visualization; they are not additional observations. The animation continuously interpolates through elapsed time rather than revealing events at fixed intervals.

## Files

- `data.csv` — source records exported from the research log
- `index.html` — semantic page structure
- `styles.css` — visual presentation
- `app.js` — CSV loading, time calculation, SVG rendering, and playback

Serve the folder over HTTP for local testing because the browser loads `data.csv` with `fetch()`.
