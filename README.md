# Symphony Hero

Play your viola part along with a real orchestra on YouTube, with an animated orchestra playing the same score around you.

## Run it

In Terminal, from this folder:

    python3 -m http.server 8000

Then open http://localhost:8000. Opening index.html by double-clicking will not work, because YouTube only plays inside a page with a web address.

The live site is on Vercel, which redeploys on every push to `main`. There is no build step.

## Keys

| Key | Does |
| --- | --- |
| Space | Play or pause. While syncing, tap |
| Left, Right | Back or forward one bar |
| V | Switch between Scroll and Page |
| O | Show or hide the orchestra |
| C | Change camera: Auto, Hall, Your seat |
| [ and ] | Move the notes 0.05 seconds earlier or later |
| L | Loop the current section |
| F | Full screen |
| / | Find a piece |

Click any bar to jump to it. Click one bar, then shift-click another, to loop just those bars.

## Files

- `library.js`: the 90 movements, the built-in recordings and the section names
- `scores/`: Jupiter, which is not in the OpenScore Orchestra collection, with hand-made melody marks
- `score.js`: pulls the viola part out of the full score and works out repeats
- `band.js`: reads every other part, so the players know their notes and bow strokes
- `stage.js`: the 3D orchestra
- `sync.js`: matches video time to bars
- `views.js`: draws and scrolls the music
- `app.js`: everything on screen

Syncs, added recordings and settings are saved in your browser.

## Credits

Scores: OpenScore Orchestra (CC0). Melody markings and performance timings: the Hauptstimme project, https://github.com/MarkGotham/Hauptstimme (annotations CC BY-SA 4.0). Jupiter: OpenScore Transcriptions (CC0), https://musescore.com/openscore-transcriptions/scores/5190607, transcribed by Douglas Robb; melody marks made for this app. Engraving: Verovio (LGPL). Unzipping: fflate (MIT). 3D: three.js (MIT).
