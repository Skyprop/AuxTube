# AuxTube

YouTube's TV interface on your Windows PC, so you can cast music and videos from your phone and play them through whatever is plugged into your PC (an aux cable to the stereo, speakers, an audio interface).

AuxTube is a mod of [VacuumTube](https://github.com/shy1132/VacuumTube) by shy. All the hard work (the Leanback wrapper, ad blocking, casting/DIAL, controller support, settings) is theirs. AuxTube adds a few things on top for using it as a living-room music box.

## What AuxTube adds

- **Control bar** at the top of the window:
  - **← Back** button (and the mouse side button works as back too)
  - **Size − / +**: scale the browse pages down to see more rows of videos (50–100%; playback stays full size)
  - **Audio output picker**: send AuxTube's sound to a specific device without changing the Windows default. The choice is remembered.
  - **Volume slider and mute**. You can also scroll over the bar to change the volume.
- On browse pages the bar has its own strip and the page fills the rest of the window (no black bars). During playback the bar floats over the video and hides after 3 seconds without mouse movement, except in music mode.
- **Better scrolling**: touchpad swipes left/right move through rows (the dominant direction wins), and Shift + mouse wheel scrolls sideways.
- **Free window resizing**: the window is no longer locked to 16:9.

## Install

Download `AuxTube-Setup.exe` from the [latest release](https://github.com/Skyprop/AuxTube/releases/latest) and run it. There is also a portable zip.

The installer isn't code-signed, so Windows SmartScreen may warn you: click **More info → Run anyway**.

AuxTube keeps its own settings and login, separate from VacuumTube, so you can have both installed.

## Casting from your phone

1. Open AuxTube and sign in (scan the QR code with your phone, or go to yt.be/activate and enter the code).
2. In AuxTube, open **Settings → Link with TV code**.
3. In the YouTube app on your phone (on the same Wi-Fi): tap the **cast icon → Link with TV code** and enter the code.

After that, AuxTube shows up as a cast target in YouTube and YouTube Music.

## Building

```
npm ci
npm start                 # run from source
npm test
npm run windows:build     # installer + portable zip in dist/
```

## License

MIT, see [LICENSE](LICENSE). Based on VacuumTube © shy. Not affiliated with or endorsed by YouTube or Google.
